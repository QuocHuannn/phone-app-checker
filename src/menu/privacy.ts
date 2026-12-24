import { describeTraces } from '../commands/traces.ts';
import { translator, type MessageKey, type Translator } from '../i18n/index.ts';
import type { CleaningStep, PurgeOutcome, Traces } from '../privacy.ts';
import { APPS, type App } from '../types.ts';
import type { Ui } from '../ui.ts';
import { UserError } from '../user-error.ts';
import { configOrReport, errorText, shown, t, type MenuContext } from './context.ts';
import type { PersonErased, PersonFound } from './data.ts';
import { back, go, type Nav } from './nav.ts';
import { askText, confirm } from './prompts.ts';
import { panelLines, showPanel, type Panel, type Text } from './widgets.ts';

/** Why the data file could not be cleaned, in words: SQLite only says it in English. */
function databaseReason({ databaseTrouble: trouble }: Pick<PurgeOutcome, 'databaseTrouble'>, tr: Translator): string {
  return tr(trouble === undefined ? 'errReasonUnknown' : ({ busy: 'errReasonBusy', space: 'errReasonSpace', access: 'errReasonAccess' } as const)[trouble]);
}

/** Ages offered for the clean-up, in days. */
const AGES = [90, 180, 365] as const;

const STEP_LABEL: Record<CleaningStep, MessageKey & `privStep${string}`> = {
  answers: 'privStepAnswers',
  database: 'privStepDatabase',
  backups: 'privStepBackups',
  logs: 'privStepLogs',
  history: 'privStepHistory',
  search: 'privStepSearch',
};
const ERASE_STEPS: readonly CleaningStep[] = ['answers', 'database', 'backups', 'logs', 'history', 'search'];
/** A clean-up is about no number, so there is nothing to search for. */
const PURGE_STEPS = ERASE_STEPS.filter((step) => step !== 'search');

/** How a flow ended: another screen, `done`, or `cancelled` with nothing changed. */
type Ending = Nav | 'done' | 'cancelled';

/** What the program keeps and where, and what can be done about it. */
export function privacyPanel(dataDir: string, tr: Translator, said?: string): Panel<'erase' | 'tidy'> {
  return {
    title: tr('privTitle'),
    body: [tr('privKeeps', { path: shown(dataDir) })],
    notes: said === undefined ? [] : [said],
    actions: [
      { value: 'erase', key: '1', label: tr('privEraseOne'), detail: [tr('privEraseOneWhy')] },
      { value: 'tidy', key: '2', label: tr('privTidy'), detail: [tr('privTidyWhy')] },
    ],
  };
}

/** What is stored about a person, what of it goes, and what no erasing can reach. `apps`: those with a saved answer. */
export function personPanel({ masked: number, stored }: PersonFound, apps: readonly App[], tr: Translator): Panel<never> {
  // The saved answers are the first line when there are any: the apps they came from belong to it.
  const [first, ...others] = describeTraces(stored, tr, { people: false });
  const from = apps.length === 0 ? [] : [`    ${tr('privCheckedOn', { apps: apps.join(', ') })}`];
  return {
    title: tr('privEraseOne'),
    body: [
      ...(first === undefined ? [tr('privNothingHere', { number })] : [tr('privFound', { number }), first, ...from, ...others, tr('privForGood')]),
      '',
      tr('privOwnFilesLater'),
      tr('privElsewhere'),
      tr('privLookedUpAgain'),
    ],
  };
}

export type AfterErasing = 'done' | 'again' | 'accounts';

/** How erasing a person ended: first what is left and what to do about it, then what was deleted. */
export function erasedPanel(outcome: PersonErased, ui: Ui, tr: Translator): Panel<AfterErasing> {
  const { isErased, masked: number, mask, left, removed, databaseProblem } = outcome;
  const pathOf = (path: string): string => mask(shown(path));
  const strong = (text: string): Text => ({ text, paint: ui.bold });
  const body: Text[] = [];
  if (isErased) body.push(tr('privErasedProof'));
  if (databaseProblem !== undefined) body.push(tr('privDatabaseLeft', { reason: databaseReason(outcome, tr) }));
  if (left.accounts.length + left.files.length > 0) {
    body.push(strong(tr('privStillIn')));
    for (const { app, name } of left.accounts) body.push(`  ${tr('privLeftInLogin', { app, account: mask(shown(name)) })}`);
    for (const file of left.files) body.push(`  ${pathOf(file)}`);
    if (left.files.length > 0) body.push(tr('privLeftFilesHow'));
  }

  const toOpen = outcome.userFiles.filter(({ contains }) => contains !== false);
  if (toOpen.length > 0) {
    body.push('', strong(tr('privOwnFiles')));
    for (const { path, contains } of toOpen) body.push(`  ${tr(contains === true ? 'privFileContains' : 'privFileUnsearched', { path: pathOf(path) })}`);
  }
  const clean = outcome.userFiles.length - toOpen.length;
  if (clean > 0) body.push(tr('privFilesClean', { count: clean }));

  const gone = describeTraces(removed, tr, { people: false });
  if (gone.length > 0) body.push('', tr('privRemoved'), ...gone);
  body.push('', tr('privElsewhere'), tr('privLookedUpAgain'));
  return {
    title: tr(isErased ? 'privErasedTitle' : 'privNotErasedTitle', { number }),
    tone: isErased ? 'ok' : 'warn',
    body,
    actions: [
      // Trying again does not help where only removing the account does.
      ...(left.accounts.length === 0 ? [] : [{ value: 'accounts' as const, label: tr('privOpenAccounts') }]),
      ...(isErased ? [] : [{ value: 'again' as const, label: tr('privTryAgain') }]),
      { value: 'done', label: tr('privDone') },
    ],
  };
}

/** The ages to choose from; `other` for one to type. */
export function agePanel(tr: Translator, said?: string): Panel<number | 'other'> {
  return {
    title: tr('privTidy'),
    body: [tr('privAgeWhat'), tr('privAgeAgain')],
    notes: said === undefined ? [] : [said],
    actions: [...AGES.map((days) => ({ value: days, label: tr('privAgeOption', { days }) })), { value: 'other', label: tr('privAgeOther') }],
  };
}

/** What is older than `days` days, all of which goes. */
export function olderPanel(days: number, found: readonly string[], tr: Translator): Panel<never> {
  return { title: tr('privTidy'), body: [tr('privFoundOlder', { days }), ...found, tr('privForGood'), '', tr('privFilesStay')] };
}

/** How a clean-up ended. */
export function tidiedPanel(outcome: PurgeOutcome, ui: Ui, tr: Translator): Panel<'done' | 'again'> {
  const { removed, databaseProblem, notDeleted, userFiles } = outcome;
  const isDone = databaseProblem === undefined && notDeleted.length === 0;
  return {
    title: tr(isDone ? 'privTidiedTitle' : 'privNotTidiedTitle'),
    tone: isDone ? 'ok' : 'warn',
    body: [
      ...(databaseProblem === undefined ? [] : [tr('privDatabaseLeft', { reason: databaseReason(outcome, tr) })]),
      ...notDeleted.map((path) => tr('privNotDeleted', { path: shown(path) })),
      { text: tr('privRemoved'), paint: ui.bold },
      ...describeTraces(removed, tr, { people: true }),
      ...(userFiles.length === 0 ? [] : ['', tr('privForgottenFiles'), ...userFiles.map((path) => `  ${shown(path)}`)]),
    ],
    actions: [...(isDone ? [] : [{ value: 'again' as const, label: tr('privTryAgain') }]), { value: 'done', label: tr('privDone') }],
  };
}

/** Why something could not be done. A check in another window is no failure, and nothing was touched then. */
export function problemPanel(error: unknown, reason: string, tr: Translator): Panel<'again'> {
  const isBusy = error instanceof UserError && error.key === 'lockBusy';
  return {
    title: tr(isBusy ? 'privBusyTitle' : 'privFailedTitle'),
    tone: 'warn',
    body: [reason, tr(isBusy ? 'privCancelled' : 'privAgainIsSafe')],
    actions: [{ value: 'again', label: tr('privTryAgain') }],
  };
}

/** Do `work`, again as often as the user wants to after it failed; `undefined` when they give up. */
async function attempt<T>(menu: MenuContext, work: () => Promise<T>): Promise<T | undefined> {
  for (;;) {
    try {
      return await work();
    } catch (error) {
      if ((await showPanel(menu, problemPanel(error, errorText(menu, error), translator(menu.lang)))) === undefined) return undefined;
    }
  }
}

/** Print the facts a question is about, whole: in a low window they scroll up like any text instead of hiding below its edge. */
function printFacts(menu: MenuContext, panel: Panel<never>): void {
  for (const line of panelLines({ ...panel, backHint: '' }, { ...menu.ui, rows: Number.MAX_SAFE_INTEGER }, translator(menu.lang))) menu.say(line);
}

/** Says each step as it begins. */
function stepsOf(menu: MenuContext, steps: readonly CleaningStep[]): (step: CleaningStep) => void {
  menu.say(t(menu, 'privWorking'));
  // The list of recent files is about to change on disk; a copy in memory would bring back what was deleted.
  menu.recents = undefined;
  return (step) => menu.say(`  ${t(menu, 'privStep', { n: steps.indexOf(step) + 1, m: steps.length, what: t(menu, STEP_LABEL[step]) })}`);
}

/** The apps with a saved answer about this person. */
function answeredApps({ host }: MenuContext, { phone }: PersonFound): App[] {
  return host.readStore?.(host.loadConfig(), (store) => APPS.filter((app) => store.getResult(phone.e164, app) !== undefined)) ?? [];
}

async function erasePerson(menu: MenuContext): Promise<Ending> {
  let person: PersonFound | undefined;
  while (person === undefined) {
    const number = await askText(menu, { question: t(menu, 'privNumberField') });
    if (number === undefined) return 'cancelled';
    const found = await attempt(menu, async () => ({ person: await menu.data.findPerson(number) }));
    if (found === undefined) return 'cancelled';
    person = found.person;
    if (person === undefined) menu.say(`${menu.ui.yellow(menu.ui.icons.warn)} ${t(menu, 'numberInvalid')}`);
  }
  const { phone, masked: number } = person;
  const about = person;
  const apps = await attempt(menu, async () => answeredApps(menu, about));
  if (apps === undefined) return 'cancelled';
  const tr = translator(menu.lang);
  printFacts(menu, personPanel(person, apps, tr));
  if ((await confirm(menu, t(menu, 'privEraseAsk', { number }), false)) !== true) return 'cancelled';
  for (;;) {
    const outcome = await attempt(menu, () => menu.data.erasePerson(phone, stepsOf(menu, ERASE_STEPS)));
    if (outcome === undefined) return 'done';
    const next = (await showPanel(menu, erasedPanel(outcome, menu.ui, tr)))?.value;
    if (next === 'accounts') return go('accounts');
    if (next !== 'again') return 'done';
  }
}

/** A number of days as it is typed: a whole one, 1 or more. */
const parseDays = (text: string): number | undefined => (/^\d{1,5}$/.test(text) && Number(text) >= 1 ? Number(text) : undefined);

async function tidy(menu: MenuContext): Promise<Ending> {
  const tr = translator(menu.lang);
  let said: string | undefined;
  for (;;) {
    const picked = (await showPanel(menu, agePanel(tr, said)))?.value;
    said = undefined;
    if (picked === undefined) return 'cancelled';
    let days = picked;
    if (days === 'other') {
      const typed = await askText(menu, { question: tr('privAgeField'), problem: (answer) => (parseDays(answer) === undefined ? tr('privAgeInvalid') : undefined) });
      if (typed === undefined) continue;
      days = Number(typed);
    }
    const before = days;
    const older = await attempt(menu, () => menu.data.findOlder(before));
    if (older === undefined) return 'cancelled';
    const found = describeTraces(older, tr, { people: true });
    if (found.length === 0) {
      said = tr('privNothingOlder', { days });
      continue;
    }
    printFacts(menu, olderPanel(days, found, tr));
    if ((await confirm(menu, tr('privPurgeAsk'), false)) !== true) {
      said = tr('privCancelled');
      continue;
    }
    for (;;) {
      const outcome = await attempt(menu, () => menu.data.purgeOlder(before, stepsOf(menu, PURGE_STEPS)));
      if (outcome === undefined || (await showPanel(menu, tidiedPanel(outcome, menu.ui, tr)))?.value !== 'again') return 'done';
    }
  }
}

/** "6 Personal data": erase one person, or clean up what is old. */
export async function privacyScreen(menu: MenuContext): Promise<Nav> {
  let said: string | undefined;
  let focus: 'erase' | 'tidy' | undefined;
  for (;;) {
    const cfg = configOrReport(menu);
    if (cfg === undefined) return back;
    focus = (await showPanel(menu, privacyPanel(cfg.dataDir, translator(menu.lang), said), { focus }))?.value;
    if (focus === undefined) return back;
    const ending = await (focus === 'erase' ? erasePerson(menu) : tidy(menu));
    if (ending !== 'done' && ending !== 'cancelled') return ending;
    said = ending === 'cancelled' ? t(menu, 'privCancelled') : undefined;
  }
}
