import { accessSync, constants, existsSync, statSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import type { Config } from '../config.ts';
import type { ConsentFacts } from '../consent.ts';
import type { RunInput } from '../history.ts';
import { translator, type Translator } from '../i18n/index.ts';
import type { LeftReason } from '../outcome.ts';
import { freeSibling } from '../report.ts';
import { TRIAL_MIN_ANSWERS, TRIAL_MIN_EACH, type TrialRun, type TrialScore, type TrialVerdict } from '../trial.ts';
import { APPS, type App } from '../types.ts';
import { formatLocalTime, type Paint, type Ui } from '../ui.ts';
import { UserError } from '../user-error.ts';
import { columnLabel } from './columns.ts';
import { configOrReport, errorText, recentsFor, shown, type MenuContext } from './context.ts';
import type { InputChoice, KnownList, TrialFile } from './data.ts';
import { normalizeDroppedPath } from './input.ts';
import { isChanged, pickList, type ChosenList } from './list-plan.ts';
import { appChoice, appChoices, roomCell, shouldRetry, whyNotAsked, type AppChoice } from './lookup.ts';
import { back, go, replace, type Nav, type ScreenParams } from './nav.ts';
import { askText } from './prompts.ts';
import { runTrial } from './run.ts';
import { pickMany, showPanel, type Panel, type PanelAction, type PanelRow, type Text } from './widgets.ts';

/** Row numbers named in one line; the user can sort the rest out from the file. */
const SHOWN_ROWS = 12;

/** `3, 9, 14`, and `… (+5)` for more than fit. */
function rowList(rows: readonly number[], ui: Ui): string {
  const list = rows.slice(0, SHOWN_ROWS).join(', ');
  return rows.length > SHOWN_ROWS ? `${list}, ${ui.icons.ellipsis} (+${rows.length - SHOWN_ROWS})` : list;
}

/** Why a trial, and how to begin one. */
export function trialStartPanel(choices: readonly AppChoice[], tr: Translator): Panel<'make' | 'use'> {
  const left = choices.filter(({ state }) => state === 'ready').map(({ app, room }) => `${app} ${room}`);
  return {
    title: tr('trialTitle'),
    body: [tr('trialWhy'), '', tr('trialShared'), ...(left.length > 0 ? [tr('dashRoom', { list: left.join(' · ') })] : [])],
    actions: [
      { value: 'make', key: '1', label: tr('trialMake') },
      { value: 'use', key: '2', label: tr('trialUse') },
    ],
  };
}

/** The empty file is there: how to fill it. `notice`: what came of opening it. */
export function trialTemplatePanel(path: string, { canOpen, notice }: { canOpen: boolean; notice?: string }, tr: Translator): Panel<'open' | 'filled'> {
  return {
    title: tr('trialMadeTitle'),
    tone: 'ok',
    body: [shown(path), '', tr('trialTemplateHow'), tr('trialHowMany')],
    ...(notice === undefined ? {} : { notes: [notice] }),
    actions: [...(canOpen ? [{ value: 'open' as const, label: tr('trialOpen') }] : []), { value: 'filled', label: tr('trialFilled') }],
  };
}

/** A file that cannot be used for a trial, and how to fill it. */
export function trialProblemPanel(path: string, reason: string, invalidRows: readonly number[], ui: Ui, tr: Translator): Panel<'again' | 'other'> {
  return {
    title: tr('trialProblemTitle'),
    tone: 'warn',
    body: [shown(basename(path)), reason, ...(invalidRows.length > 0 ? [tr('trialInvalidRows', { rows: rowList(invalidRows, ui) })] : []), '', tr('trialTemplateHow')],
    actions: [
      { value: 'again', label: tr('trialReadAgain') },
      { value: 'other', label: tr('trialOther') },
    ],
  };
}

/** An app the file has known answers for, and what it can still be asked. */
export type TrialApp = AppChoice & { known: number };

const whyOff = (app: TrialApp, tr: Translator): string | undefined => (app.known === 0 ? tr('trialNoneInScope') : whyNotAsked(app, tr));

/** What the trial will ask, app by app; Enter starts it with the ticked ones. */
export function trialPlanPanel(
  { path, people, invalidRows, consent, withheld = 0, apps, ticked }: { path: string; people: number; invalidRows: readonly number[]; consent?: Pick<ConsentFacts, 'title' | 'column'> | undefined; withheld?: number; apps: readonly TrialApp[]; ticked: readonly App[] },
  ui: Ui,
  tr: Translator,
  now: number,
): Panel<App> {
  const short = apps.filter(({ app, state, room, known }) => ticked.includes(app) && state === 'ready' && room < known);
  return {
    title: tr('trialPlanTitle', { file: shown(basename(path)) }),
    body: [
      tr('trialPeople', { count: people }),
      ...(consent === undefined ? [] : [`${tr('planLabelAgree')}: ${tr('planAgreeLeftOut', { title: columnLabel(tr, consent.title, consent.column), count: withheld })}`]),
      ...(invalidRows.length > 0 ? [tr('trialInvalidRows', { rows: rowList(invalidRows, ui) })] : []),
    ],
    columns: [{ title: tr('dashColApp') }, { title: tr('trialColKnown'), align: 'right' }, { title: tr('oneColRoom') }],
    rows: apps.map((app): PanelRow<App> => {
      const off = whyOff(app, tr);
      return { value: app.app, cells: [app.app, String(app.known), off ?? roomCell(app, ui, tr, now)], ...(off === undefined ? {} : { off }) };
    }),
    notes: [
      ...short.map(({ app, room }) => tr('trialShort', { app, room })),
      tr('trialShared'),
      { text: `${ui.icons.warn} ${tr('trialConsent')}`, paint: ui.yellow },
      // A numbered list has no hint line that says what Enter does.
      ...(ui.rich ? [] : [tr('trialStartsNext')]),
    ],
    ...(ui.rich ? { enterLabel: tr('trialStart') } : {}),
  };
}

const WHY_LEFT = {
  no_accounts: 'oneWhyAccount',
  adapter_error: 'oneWhyFailed',
  stopped: 'oneWhyStopped',
  resting: 'oneWhyResting',
  daily_cap: 'oneWhyUsedUp',
  errors: 'oneWhyFailed',
  given_up: 'oneWhyFailed',
  unclear: 'oneWhyFailed',
  not_reached: 'oneWhyFailed',
} as const satisfies Record<LeftReason['kind'], string>;

type AfterTrial = 'done' | 'continue' | 'again' | 'accounts' | 'other';

/** The figures, then in words what they mean, what went wrong first. A trial shows that an app works here, never how sure its answers are. */
export function trialResultPanel({ scores, left, resumeAt }: TrialRun, ui: Ui, tr: Translator, now: number): Panel<AfterTrial> {
  // An app that was not asked everything has a line that says so; "too few answers" would only repeat it.
  const isLeft = (app: App): boolean => left.some((unfinished) => unfinished.app === app);
  const having = (verdict: TrialVerdict): TrialScore[] =>
    scores.filter((score) => score.verdict === verdict && !((verdict === 'too_few' || verdict === 'no_answer') && isLeft(score.app)));
  const names = (some: readonly TrialScore[]): string => some.map(({ app }) => app).join(', ');
  const wrong = having('wrong');
  const about = (verdict: TrialVerdict, say: (apps: string) => string): string[] => (having(verdict).length === 0 ? [] : [say(names(having(verdict)))]);
  const kinds = left.map(({ reasons }) => reasons.map(({ kind }) => kind));
  const noAccount = kinds.some((of) => of.includes('no_accounts'));
  // Waiting for a limit, or for a login, cannot be hurried by running again now.
  const canGoOn = kinds.some((of) => !of.some((kind) => kind === 'no_accounts' || kind === 'resting' || kind === 'daily_cap'));
  const waiting = left.filter((_, i) => kinds[i]?.some((kind) => kind === 'resting' || kind === 'daily_cap')).map(({ app }) => app);
  const saved = scores.reduce((sum, score) => sum + score.saved, 0);
  const count = (value: number, paint: Paint): Text => (value === 0 ? '0' : { text: String(value), paint });

  const actions: PanelAction<AfterTrial>[] = [
    // First, so that Enter alone asks nobody.
    { value: 'done', label: tr('oneDone') },
    ...(canGoOn ? [{ value: 'continue' as const, label: tr('trialContinue') }] : []),
    ...(noAccount ? [{ value: 'accounts' as const, label: tr('oneSeeAccounts') }] : []),
    ...(saved > 0 && left.length === 0 ? [{ value: 'again' as const, label: tr('trialAskAgain') }] : []),
    { value: 'other', label: tr('trialOther') },
  ];
  return {
    title: tr(wrong.length > 0 ? 'trialWrongTitle' : left.length > 0 ? 'trialLeftTitle' : 'trialDoneTitle'),
    tone: wrong.length > 0 || left.length > 0 ? 'warn' : 'ok',
    columns: [
      { title: tr('dashColApp') },
      { title: tr('trialHeadAsked'), align: 'right' },
      { title: tr('trialHeadRight'), align: 'right' },
      { title: tr('trialHeadWrongYes'), align: 'right' },
      { title: tr('trialHeadWrongNo'), align: 'right' },
      { title: tr('dashColUnknown'), align: 'right' },
    ],
    rows: scores.map(({ app, asked, agree, wrongYes, wrongNotFound, unknown }) => ({
      cells: [app, String(asked), String(agree), count(wrongYes.length, ui.red), count(wrongNotFound.length, ui.red), count(unknown.length, ui.yellow)],
    })),
    notes: [
      // The rows come before what they mean: in a low window the end of the notes has to be scrolled to.
      ...wrong.flatMap(({ app, wrongYes, wrongNotFound }) => [
        ...(wrongNotFound.length > 0 ? [`${app}: ${tr('trialRowsWrongNotFound', { rows: rowList(wrongNotFound, ui) })}`] : []),
        ...(wrongYes.length > 0 ? [`${app}: ${tr('trialRowsWrongYes', { rows: rowList(wrongYes, ui) })}`] : []),
      ]),
      ...about('wrong', (apps) => tr('trialMeansWrong', { apps })),
      ...left.map(({ app }, i) => tr('trialLeft', { app, why: [...new Set((kinds[i] ?? []).map((kind) => tr(WHY_LEFT[kind])))].join(', ') })),
      ...(waiting.length > 0 && resumeAt !== undefined
        ? [tr('trialGoOnFrom', { apps: waiting.join(', '), time: formatLocalTime(resumeAt, tr, now) })]
        : left.length > 0
          ? [tr('trialGoOn')]
          : []),
      ...about('no_answer', (apps) => tr('trialMeansNothing', { apps })),
      ...about('too_few', (apps) => tr('trialMeansFew', { apps, least: TRIAL_MIN_ANSWERS, each: TRIAL_MIN_EACH })),
      ...about('right', (apps) => tr('trialMeansRight', { apps })),
      ...scores.flatMap(({ app, outOfScope }) => (outOfScope.length > 0 ? [`${app}: ${tr('trialRowsOutOfScope', { rows: rowList(outOfScope, ui) })}`] : [])),
      ...(saved > 0 ? [tr('trialFromBefore', { count: saved })] : []),
    ],
    actions,
  };
}

/** Beside the list used last, where the user keeps such files; else where the program was started, or the home folder. */
function templateFolder(menu: MenuContext, cfg: Config): string {
  const lists = recentsFor(menu, cfg)?.listWithMissing() ?? [];
  const folders = [...lists.slice(0, 1).map(({ path }) => dirname(path)), menu.host.cwd];
  const writable = folders.find((folder) => {
    try {
      accessSync(folder, constants.W_OK);
      return true;
    } catch {
      return false;
    }
  });
  return writable ?? menu.host.homeDir;
}

/** What was typed as the name of the empty file: a folder gets the usual name, a name without an ending becomes a workbook. */
function templatePath(typed: string, usual: string): string {
  if (statSync(typed, { throwIfNoEntry: false })?.isDirectory() === true) return join(typed, basename(usual));
  return extname(typed) === '' ? `${typed}.xlsx` : typed;
}

/** Make the empty file, then stay beside it until it is filled. `undefined`: back to the start of the trial. */
async function makeTemplate(menu: MenuContext, cfg: Config): Promise<Nav | undefined> {
  const { host, data, ui } = menu;
  const tr = translator(menu.lang);
  const apps = appChoices(data).map(({ app }) => app);
  let path: string | undefined;
  while (path === undefined) {
    const wanted = join(templateFolder(menu, cfg), `${tr('trialFileName')}.xlsx`);
    const usual = existsSync(wanted) ? freeSibling(wanted) : wanted;
    const typed = await askText(menu, { question: tr('trialWhere'), fallback: usual });
    if (typed === undefined) return undefined;
    const target = typed === usual ? usual : templatePath(normalizeDroppedPath(typed, host.homeDir, host.cwd) ?? usual, usual);
    try {
      data.writeTrialTemplate(target, apps.length > 0 ? apps : APPS);
      path = target;
    } catch (error) {
      const reason = error instanceof UserError ? errorText(menu, error) : tr('trialNotSaved', { folder: shown(dirname(target)) });
      menu.say(`${ui.yellow(ui.icons.warn)} ${reason}`);
    }
  }
  let notice: string | undefined;
  for (;;) {
    const panel = trialTemplatePanel(path, { canOpen: host.openFile !== undefined, ...(notice === undefined ? {} : { notice }) }, tr);
    const result = await showPanel(menu, panel, notice === undefined ? {} : { focus: 'filled' });
    if (result === undefined) return undefined;
    if (result.value === 'filled') return tryTemplate(menu, cfg, path);
    notice = tr((await host.openFile?.(path)) === true ? 'trialOpened' : 'trialOpenFailed');
  }
}

/** Let the user pick a filled file, or go on with the one that is `known`, asking only what is not certain about it. */
async function pickFile(menu: MenuContext, cfg: Config, known?: KnownList): Promise<Nav | undefined> {
  const chosen = await pickList(menu, cfg, { known, purpose: translator(menu.lang)('trialNeedsAnswers') });
  return chosen === undefined ? undefined : tryFile(menu, cfg, chosen);
}

/** The empty file, once the user says that it is filled in. */
async function tryTemplate(menu: MenuContext, cfg: Config, path: string): Promise<Nav | undefined> {
  const known: KnownList = { input: { path }, source: undefined };
  // Without an answer in it there is nothing to ask about its columns yet.
  const next = await untilReadable(menu, known.input);
  if (next === undefined) return undefined;
  return pickFile(menu, cfg, next === 'other' ? undefined : known);
}

/** Read the file as a trial, or say why it cannot be one, to a person who fills it in a spreadsheet. */
async function readFile(menu: MenuContext, choice: InputChoice): Promise<TrialFile | { reason: string; invalidRows: number[] }> {
  const tr = translator(menu.lang);
  try {
    const trial = await menu.data.readTrial(choice);
    return trial.apps.length > 0 ? trial : { reason: tr('trialNothingKnown'), invalidRows: trial.invalidRows };
  } catch (error) {
    // Its own text sends the reader to an option of the command line.
    const isNoColumn = error instanceof UserError && error.key === 'trialNoColumns';
    return { reason: isNoColumn ? tr('trialNoAppColumn', { apps: APPS.join(', ') }) : errorText(menu, error), invalidRows: [] };
  }
}

/** Without an app that could be asked: say why for each, and lead to the login. */
async function showNoneToAsk(menu: MenuContext, cfg: Config, panel: Panel<App>, apps: readonly TrialApp[], list: KnownList): Promise<Nav | undefined> {
  const tr = translator(menu.lang);
  const needsLogin = apps.some(({ known }) => known > 0);
  const result = await showPanel<'login' | 'other'>(menu, {
    title: panel.title,
    tone: 'warn',
    body: panel.body,
    columns: panel.columns,
    rows: panel.rows?.map(({ cells }) => ({ cells })),
    notes: [tr('trialNoneToAsk')],
    actions: [...(needsLogin ? [{ value: 'login' as const, label: tr('oneLogIn') }] : []), { value: 'other', label: tr('trialOther') }],
  });
  if (result === undefined) return undefined;
  return result.value === 'other' ? pickFile(menu, cfg) : replace(go('login', { then: go('trial', { list }) }));
}

/** The trial in a file, while the user corrects it in a spreadsheet; `other`: another file, `undefined`: back. */
async function untilReadable(menu: MenuContext, choice: InputChoice, source?: RunInput): Promise<TrialFile | 'other' | 'changed' | undefined> {
  for (;;) {
    const trial = await readFile(menu, choice);
    if (!('reason' in trial)) return trial;
    const next = await showPanel(menu, trialProblemPanel(choice.path, trial.reason, trial.invalidRows, menu.ui, translator(menu.lang)));
    if (next === undefined) return undefined;
    if (next.value === 'other') return 'other';
    if (source !== undefined && isChanged(choice.path, source)) return 'changed';
  }
}

/** From a file to its result. `undefined`: back to the start of the trial. */
async function tryFile(menu: MenuContext, cfg: Config, list: ChosenList): Promise<Nav | undefined> {
  const { ui, data } = menu;
  const tr = translator(menu.lang);
  const { input: choice, source, parsed } = list;
  const trial = await untilReadable(menu, choice, source);
  if (trial === undefined) return undefined;
  if (trial === 'other' || trial === 'changed') return pickFile(menu, cfg, trial === 'changed' ? list : undefined);
  const { people, invalidRows } = trial;
  // It is needed again to go on another day.
  recentsFor(menu, cfg)?.add(choice.path);

  const accounts = data.accountViews();
  const apps = trial.apps.map(({ app, known, enabled }): TrialApp => ({ ...appChoice(app, enabled, accounts), known }));
  const panelOf = (ticked: readonly App[]): Panel<App> => trialPlanPanel({ path: choice.path, people: people.length, invalidRows, consent: parsed.consent, withheld: parsed.kinds.no_consent, apps, ticked }, ui, tr, menu.now());
  const usable = apps.filter((app) => whyOff(app, tr) === undefined);
  if (usable.length === 0) return showNoneToAsk(menu, cfg, panelOf([]), apps, list);
  const picked = await pickMany(menu, panelOf, { ticked: usable.filter(({ enabled }) => enabled).map(({ app }) => app), required: tr('appsPickNone'), unhurried: true });
  if (picked === undefined) return undefined;

  let askAgain = false;
  for (;;) {
    // The columns may stand elsewhere by now.
    if (isChanged(choice.path, source)) return pickFile(menu, cfg, list);
    const result = await runTrial(menu, { input: choice, apps: picked, askAgain, wait: false });
    if (result.trial === undefined) {
      if (await shouldRetry(menu, result)) continue;
      return undefined;
    }
    const next = await showPanel(menu, trialResultPanel(result.trial, ui, tr, menu.now()));
    if (next === undefined || next.value === 'done') return back;
    if (next.value === 'accounts') return go('accounts');
    if (next.value === 'other') return pickFile(menu, cfg);
    askAgain = next.value === 'again';
  }
}

/** "5 Trial run": an empty file to fill or a filled one, what it will ask, and how the answers compare with the known ones. */
export async function trialScreen(menu: MenuContext, params: ScreenParams['trial']): Promise<Nav> {
  const cfg = configOrReport(menu);
  if (cfg === undefined) return back;
  if (params !== undefined) {
    const nav = await pickFile(menu, cfg, params.list);
    if (nav !== undefined) return nav;
  }
  for (;;) {
    const start = await showPanel(menu, trialStartPanel(appChoices(menu.data), translator(menu.lang)));
    if (start === undefined) return back;
    const nav = start.value === 'make' ? await makeTemplate(menu, cfg) : await pickFile(menu, cfg);
    if (nav !== undefined) return nav;
  }
}
