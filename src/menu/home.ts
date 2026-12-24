import { existsSync, mkdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { Config } from '../config.ts';
import { LANGUAGE_LABEL, LANGUAGE_NAMES, translator, type Lang, type Translator } from '../i18n/index.ts';
import { writePrivateFileAtomic } from '../private-file.ts';
import { canSelect } from '../select.ts';
import { APPS, terminalSafe, type App } from '../types.ts';
import { formatLocalTime, truncate, truncatePath, type Ui } from '../ui.ts';
import { errorText, shown, t, type MenuContext } from './context.ts';
import { loggedInApps, type AccountView, type Job } from './data.ts';
import { askFirstLanguage, isLanguageGiven } from './language.ts';
import { back, go, quit, type Nav, type Target } from './nav.ts';
import { showPanel, type Panel, type PanelAction, type PanelRow, type Text } from './widgets.ts';

/** The welcome flag file inside the data directory (mode 600); its existence means that the first start is over. */
const WELCOMED_FILE = 'welcomed.json';
/** Longest account name, file name and folder (columns) shown on the home screen. */
const NAME_MAX = 24;
const FILE_MAX = 40;
const FOLDER_MAX = 60;
/** Below this height the end of the menu may be scrolled out, so the hint line names the language key as well. */
const FULL_ROWS = 24;

type Destination = 'check' | 'single' | 'accounts' | 'history' | 'trial' | 'privacy' | 'settings' | 'guide' | 'language';
export type HomeChoice = Destination | 'continue' | 'retry' | 'reveal' | 'quit';

export interface HomeFacts {
  version: string;
  lang: Lang;
  now: number;
  accounts: readonly AccountView[];
  /** The last run that is not finished; `reading` while its list is still being read. */
  job: Job | 'reading' | undefined;
}

const titleOf = (version: string): string => `Phone App Checker ${terminalSafe(version, 40)}`;

/** Never with a session: a run cannot use it before somebody logs in again. */
const isStuck = ({ state }: AccountView): boolean => state === 'disabled' || state === 'no_session';

/** When an account that cannot be used now can be used again, and why it has to wait. */
function waitOf({ roomToday, restEndsAt = 0, usageResetsAt }: AccountView): { until: number; key: 'homeUsedUp' | 'homeLimited' } {
  return roomToday === 0 && usageResetsAt >= restEndsAt ? { until: usageResetsAt, key: 'homeUsedUp' } : { until: restEndsAt, key: 'homeLimited' };
}

/** One app with all its accounts: what it can still do today, else when it can go on, else what the user has to do. */
function appRow(app: App, own: readonly AccountView[], ui: Ui, tr: Translator, now: number): PanelRow<HomeChoice> {
  const { icons } = ui;
  const names = own.length > 2 ? tr('accountsWord', { count: own.length }) : own.map(({ name }) => truncate(name, NAME_MAX, icons.ellipsis)).join(', ');
  const ready = own.filter(({ state }) => state === 'ready');
  const left = ready.reduce((sum, { roomToday }) => sum + roomToday, 0);
  const stuck = own.filter(isStuck).length;
  const others = stuck === 0 ? [] : [tr('homeAttention', { count: stuck })];
  if (left > 0) {
    const cap = ready.reduce((sum, { dailyCap }) => sum + dailyCap, 0);
    const limited = own.length - ready.length - stuck;
    if (limited > 0) others.unshift(tr('homeSomeLimited', { count: limited }));
    return { cells: [{ text: `${icons.ready} ${app}`, paint: ui.green }, names, [tr('homeLeftToday', { left, cap }), ...others].join(' · ')] };
  }
  const [soonest] = own.filter((account) => !isStuck(account)).map(waitOf).sort((a, b) => a.until - b.until);
  if (soonest !== undefined) {
    const text = [tr(soonest.key, { time: formatLocalTime(soonest.until, tr, now) }), ...others].join(' · ');
    return { cells: [{ text: `${icons.waiting} ${app}`, paint: ui.yellow }, names, { text, paint: ui.yellow }] };
  }
  const text = tr(own.every(({ state }) => state === 'no_session') ? 'homeLoggedOut' : 'homeBlocked');
  return { cells: [{ text: `${icons.fail} ${app}`, paint: ui.red }, names, { text, paint: ui.red }] };
}

/** `C`, or a note in its place when the list is gone: there is nothing to go on with until it is back. */
function jobParts(job: Job | 'reading' | undefined, ui: Ui, tr: Translator): { actions: PanelAction<HomeChoice>[]; notes: Text[] } {
  if (job === undefined) return { actions: [], notes: [] };
  if (job === 'reading') return { actions: [{ value: 'continue', key: 'C', label: tr('homeJobReading') }], notes: [] };
  const { icons } = ui;
  const file = truncate(shown(basename(job.input.path)), FILE_MAX, icons.ellipsis);
  const left = job.left === 0 ? tr('homeJobWrite') : tr('homeJobLeft', { count: job.left });
  if (job.file === 'missing') {
    const folder = truncatePath(shown(dirname(job.input.path)), FOLDER_MAX, icons.ellipsis);
    return { actions: [], notes: [{ text: `${icons.warn} ${tr('homeJobMissing', { file, folder, left })}`, paint: ui.yellow }] };
  }
  const isChanged = job.file === 'changed';
  const label = `${tr('homeContinue', { file })} (${[left, ...(isChanged ? [tr('homeJobChanged')] : [])].join(', ')})`;
  return { actions: [{ value: 'continue', key: 'C', label, ...(isChanged ? { detail: [tr('homeJobChangedMore')] } : {}) }], notes: [] };
}

/** The rows that work whatever state the program is in. The language stands in every language: it has to be found by somebody who cannot read the menu. */
const lastActions = (lang: Lang, tr: Translator): PanelAction<HomeChoice>[] => [
  { value: 'guide', key: 'H', label: tr('menuGuide') },
  { value: 'language', key: 'L', label: `${LANGUAGE_LABEL}: ${LANGUAGE_NAMES[lang]}` },
  { value: 'quit', key: '0', label: tr('menuQuit') },
];

/** The way out on single keys. */
const quitHint = (ui: Ui, tr: Translator): string => (ui.rows < FULL_ROWS ? `L Language · ${tr('keyHintQuit')}` : tr('keyHintQuit'));

/** For a terminal where every choice is typed `q` and Esc mean nothing here, so the hint names the row that ends the program. */
const forTyping = <V>(menu: MenuContext, panel: Panel<V>): Panel<V> => ({ ...panel, backHint: `0 = ${t(menu, 'menuQuit')}` });

/** What every account can do now, and everything the program does. */
export function homePanel({ version, lang, now, accounts, job }: HomeFacts, ui: Ui): Panel<HomeChoice> {
  const tr = translator(lang);
  const own = APPS.map((app) => ({ app, accounts: accounts.filter((account) => account.app === app) }));
  const used = own.filter((entry) => entry.accounts.length > 0);
  const unused = own.filter((entry) => entry.accounts.length === 0).map(({ app }) => app);
  const stuck = accounts.filter(isStuck).length;
  const { actions, notes } = jobParts(job, ui, tr);
  if (used.length > 0 && unused.length > 0) notes.unshift({ text: `${ui.icons.empty} ${tr('homeNotSetUp', { apps: unused.join(', ') })}`, paint: ui.dim });
  return {
    title: titleOf(version),
    body: used.length === 0 ? [tr('homeNoAccount'), tr('homeNoAccountNext')] : [],
    rows: used.map((entry) => appRow(entry.app, entry.accounts, ui, tr, now)),
    notes,
    actions: [
      ...actions,
      { value: 'check', key: '1', label: tr('menuCheck') },
      { value: 'single', key: '2', label: tr('menuSingle') },
      { value: 'accounts', key: '3', label: stuck === 0 ? tr('menuAccounts') : `${tr('menuAccounts')} (${tr('homeAttention', { count: stuck })})` },
      { value: 'history', key: '4', label: tr('menuHistory') },
      { value: 'trial', key: '5', label: tr('menuTrial') },
      { value: 'privacy', key: '6', label: tr('menuPrivacy') },
      { value: 'settings', key: '7', label: tr('menuSettings') },
      ...lastActions(lang, tr),
    ],
    backHint: quitHint(ui, tr),
  };
}

export interface ProblemFacts {
  version: string;
  lang: Lang;
  /** Safe to print. */
  reason: string;
  file: string;
  /** The program can show the file in its folder. */
  canReveal: boolean;
}

/** The home screen while the settings cannot be read: why, and what to do. Nothing else on the menu would work, so it is not offered. */
export function problemPanel({ version, lang, reason, file, canReveal }: ProblemFacts, ui: Ui): Panel<HomeChoice> {
  const tr = translator(lang);
  const retry = tr('homeConfigRetry');
  return {
    title: titleOf(version),
    tone: 'error',
    body: [tr('homeConfigProblem'), { text: reason, paint: ui.red }, tr('homeConfigFix', { file }), tr('homeConfigReset', { retry })],
    actions: [{ value: 'retry', key: '1', label: retry }, ...(canReveal ? [{ value: 'reveal' as const, key: '2', label: tr('homeConfigShow') }] : []), ...lastActions(lang, tr)],
    backHint: quitHint(ui, tr),
  };
}

/**
 * Shows the home screen at once and adds the unfinished run when it is known: finding out what is left of an interrupted
 * one takes as long as reading its list.
 */
async function askHome(menu: MenuContext, accounts: readonly AccountView[]): Promise<{ choice: HomeChoice | undefined; job: Promise<Job | undefined> }> {
  const { host, ui, lang } = menu;
  const facts: HomeFacts = { version: host.version, lang, now: menu.now(), accounts, job: undefined };
  const panel = homePanel(facts, ui);
  const hasSession = accounts.some(({ state }) => state !== 'no_session');
  let isOpen = false;
  const update = (job: HomeFacts['job']): void => {
    facts.job = job;
    Object.assign(panel, homePanel(facts, ui));
    // An open panel looks at its data again whenever the window changes, and this is the only way to tell it to.
    if (isOpen) host.io.output.emit('resize');
  };
  const readJob = (): { job: Promise<Job | undefined>; known: Promise<void> } => {
    // Without a login there is nothing to go on with. A run that cannot be read is no reason to have no home screen.
    const job = hasSession ? menu.data.lastJob().catch(() => undefined) : Promise.resolve(undefined);
    let isKnown = false;
    const found = job.then((value) => {
      isKnown = true;
      if (value !== undefined) update(value);
    });
    // Whatever needs no reading is there before the next turn of the event loop. The row then keeps its place.
    const waited = new Promise((resolve) => setImmediate(resolve)).then(() => {
      if (!isKnown) update('reading');
    });
    return { job, known: Promise.race([found, waited]) };
  };

  if (!canSelect(host.io, ui)) {
    const { job, known } = readJob();
    await known;
    return { choice: (await showPanel(menu, forTyping(menu, panel)))?.value, job };
  }
  menu.say();
  const focus: HomeChoice = hasSession ? 'check' : 'accounts';
  const answer = showPanel(menu, panel, { focus });
  isOpen = true;
  const { job } = readJob();
  try {
    return { choice: (await answer)?.value, job };
  } finally {
    isOpen = false;
  }
}

async function askProblem(menu: MenuContext, error: unknown): Promise<{ choice: HomeChoice | undefined }> {
  const { host, ui, lang } = menu;
  const panel = problemPanel({ version: host.version, lang, reason: errorText(menu, error), file: shown(host.configFile()), canReveal: host.revealPath !== undefined }, ui);
  if (!canSelect(host.io, ui)) return { choice: (await showPanel(menu, forTyping(menu, panel)))?.value };
  menu.say();
  return { choice: (await showPanel(menu, panel))?.value };
}

/** The main menu. `back` runs it again: nothing is behind it. */
export async function homeScreen(menu: MenuContext): Promise<Nav> {
  const { host, ui } = menu;
  let ask: () => Promise<{ choice: HomeChoice | undefined; job?: Promise<Job | undefined> }>;
  try {
    const accounts = menu.data.accountViews();
    ask = () => askHome(menu, accounts);
  } catch (error) {
    ask = () => askProblem(menu, error);
  }
  const { choice, job } = await ask();
  switch (choice) {
    case undefined:
      // On single keys the hint says that this ends the program; a typed `b` is somebody looking for the way back.
      return canSelect(host.io, ui) ? quit : back;
    case 'quit':
      return quit;
    case 'continue': {
      const found = await job;
      return found === undefined ? back : { to: 'check', params: { job: found } };
    }
    case 'retry':
      return back;
    case 'reveal':
      if ((await host.revealPath?.(host.configFile())) !== true) menu.say(t(menu, 'homeConfigShowFailed'));
      return back;
    default:
      return { to: choice, params: undefined };
  }
}

type WelcomeChoice = 'login' | 'guide' | 'home';

/** What the program does and the two ways to begin. */
export function welcomePanel(tr: Translator): Panel<WelcomeChoice> {
  return {
    title: tr('welcomeTitle'),
    body: [tr('welcomeWhat'), '', tr('welcomeStepLogin'), tr('welcomeStepFile'), tr('welcomeStepResult'), '', tr('welcomeOnlyAsks')],
    actions: [
      { value: 'login', key: '1', label: tr('welcomeLogin') },
      { value: 'guide', key: '2', label: tr('welcomeGuide') },
      { value: 'home', key: '0', label: tr('welcomeMenu') },
    ],
    backHint: tr('welcomeKeyMenu'),
  };
}

/**
 * The first start of an installed program: the language, unless somebody has already chosen one, then a welcome, once.
 * Gives the screens to open on top of the main menu. A program that was used before is recognised by an account or its
 * database. A source checkout (nowhere to save a language) belongs to a developer, who gets the menu right away.
 */
export async function firstStart(menu: MenuContext, cfg: Config | undefined): Promise<Target[]> {
  if (cfg === undefined || menu.host.saveLanguage === undefined) return [];
  const flag = join(cfg.dataDir, WELCOMED_FILE);
  if (existsSync(flag) || existsSync(join(cfg.dataDir, 'checker.db')) || loggedInApps(cfg).size > 0) return [];
  if (!isLanguageGiven(menu.host)) await askFirstLanguage(menu);
  try {
    mkdirSync(cfg.dataDir, { recursive: true, mode: 0o700 });
    writePrivateFileAtomic(flag, '{"welcomed":true}\n');
  } catch {
    // Nothing is recorded: the welcome shows again on the next start.
  }
  const choice = (await showPanel(menu, welcomePanel(translator(menu.lang))))?.value;
  if (choice === 'login') return [go('login', {})];
  return choice === 'guide' ? [go('guide')] : [];
}
