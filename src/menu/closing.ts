import type { ParsedInput } from '../csv.ts';
import { translate, translator, type Lang, type Translator } from '../i18n/index.ts';
import type { AppOutcome, LeftReason, RunOutcome } from '../outcome.ts';
import { IS_WINDOWS } from '../platform.ts';
import { terminalSafe, type App } from '../types.ts';
import { box, displayWidth, formatDuration, formatLocalTime, truncatePath, type BoxLine, type Ui } from '../ui.ts';
import { shown, type CommandResult, type MenuContext } from './context.ts';
import type { AccountView, Job, KnownList } from './data.ts';
import { back, go, replace, type Nav } from './nav.ts';
import { showPanel, type Panel, type PanelAction, type PanelColumn, type PanelRow, type Text } from './widgets.ts';

/** Widest a box is; kept in step with `box` in ui.ts (rules are at most 72 columns, 2 of them the bar). */
const BOX_INNER_MAX = 70;

/** `'path'` made safe to paste after a command in a shell. */
function shellQuote(path: string): string {
  return `'${path.replace(/'/g, `'\\''`)}'`;
}

export interface ReportBoxOptions {
  /** Absolute path of the report (made terminal-safe here). */
  path: string;
  /** Lookups (one number on one app) still without a fresh answer; > 0 turns the box into an INCOMPLETE warning. */
  inconclusive?: number;
  /** Why the lookups are missing and when to go on, one line each; shown under the warning. */
  notes?: readonly string[];
}

/**
 * How a check or a rebuild ends on the command line: `Report saved to <path>` (a long path is cut from the left), what to
 * do next (Excel / Numbers, `open -R` to reveal it in Finder) and, when the run left work undone, a prominent INCOMPLETE warning.
 * The command is there to be copied, so it only appears when it fits on one line whole; otherwise the whole path does.
 */
export function reportBox(ui: Ui, lang: Lang, options: ReportBoxOptions): string[] {
  const path = terminalSafe(options.path, 1024);
  const inner = Math.max(20, Math.min(ui.columns - 1, BOX_INNER_MAX + 2) - 2);
  const room = (text: string): number => Math.max(8, inner - displayWidth(text));
  const title = translate(lang, 'reportSavedTo', {
    path: truncatePath(path, room(translate(lang, 'reportSavedTo', { path: '' })) - 4, ui.icons.ellipsis),
  });
  const finder = translate(lang, 'finalNextFinder', { command: `open -R ${shellQuote(path)}` });
  const lines: (string | BoxLine)[] = [];
  const incomplete = options.inconclusive ?? 0;
  if (incomplete > 0) {
    const warn = (text: string): BoxLine => ({ text, paint: (part) => ui.red(ui.bold(part)) });
    lines.push(warn(`${ui.icons.warn} ${translate(lang, 'finalIncomplete', { count: incomplete })}`), ...(options.notes ?? []), warn(translate(lang, 'finalIncompleteNext')), '');
  }
  if (IS_WINDOWS) lines.push(translate(lang, 'finalNextOpenExcel'), path);
  else lines.push(translate(lang, 'finalNextOpen'), path === options.path && displayWidth(finder) <= inner ? finder : path);
  return box(ui, title, lines, incomplete > 0 ? 'warn' : 'ok');
}

/** What a run says about one app, in numbers; `why` something is missing, in words. */
export interface AppResult extends Pick<AppOutcome, 'app' | 'yes' | 'notFound' | 'unknown' | 'skipped' | 'stale'> {
  why?: string;
}

/** Lookups (one number on one app) with a recent answer, and all of them. */
export function progressOf(apps: readonly AppResult[]): { done: number; total: number } {
  const sum = (count: (app: AppResult) => number): number => apps.reduce((total, app) => total + count(app), 0);
  return { done: sum(({ yes, notFound, stale }) => yes + notFound - stale), total: sum(({ yes, notFound, unknown }) => yes + notFound + unknown) };
}

/** The table of every screen that shows a result: per app who was found, who was not, who is missing and why. */
export function resultTable(apps: readonly AppResult[], ui: Ui, tr: Translator): { columns: PanelColumn[]; rows: PanelRow<never>[] } {
  const hasReasons = apps.some(({ why }) => why !== undefined);
  return {
    columns: [
      { title: tr('dashColApp') },
      { title: tr('dashColYes'), align: 'right' },
      { title: tr('dashColNotFound'), align: 'right' },
      { title: tr('closeColMissing'), align: 'right' },
      ...(hasReasons ? [{ title: tr('closeColWhy') }] : []),
    ],
    rows: apps.map(({ app, yes, notFound, unknown, why }) => ({
      cells: [
        app,
        { text: String(yes), paint: yes > 0 ? ui.green : ui.dim },
        String(notFound),
        { text: String(unknown), paint: unknown > 0 ? ui.yellow : ui.dim },
        ...(hasReasons ? [why === undefined ? '' : { text: why, paint: ui.yellow }] : []),
      ],
    })),
  };
}

/** What has to be known to read the table right. `withheld`: numbers left out for want of consent; `undefined` when that is not known. */
export function tableNotes(apps: readonly AppResult[], withheld: number | undefined, ui: Ui, tr: Translator): Text[] {
  const notes = apps.some(({ notFound }) => notFound > 0) ? [tr('closeNotFoundNote')] : [];
  const stale = apps.reduce((sum, app) => sum + app.stale, 0);
  if (stale > 0) notes.push(tr('closeOld', { count: stale }));
  const notAsked = apps.map(({ app, skipped }) => ({ app, count: skipped - (withheld ?? 0) })).filter(({ count }) => count > 0);
  if (notAsked.length > 0) {
    notes.push(tr(withheld === undefined ? 'closeNotAsked' : 'closeOutOfScope', { list: notAsked.map(({ app, count }) => `${app} ${count}`).join(', ') }));
  }
  return notes.map((text) => ({ text, paint: ui.dim }));
}

export type FileAction = 'open' | 'reveal';

/** What this computer can do with a result file. */
export function fileActions({ host }: Pick<MenuContext, 'host'>): FileAction[] {
  return [...(host.openFile === undefined ? [] : ['open' as const]), ...(host.revealPath === undefined ? [] : ['reveal' as const])];
}

export function fileChoices(files: readonly FileAction[], tr: Translator): PanelAction<FileAction>[] {
  const choices = { open: { key: 'O', label: tr('closeOpen') }, reveal: { key: 'F', label: tr('closeReveal') } };
  return files.map((value) => ({ value, ...choices[value] }));
}

/** Open a file or show it in its folder; what came of it, for the panel that is drawn again. */
export async function useFile({ host, ui, lang }: MenuContext, action: FileAction, path: string): Promise<Text> {
  const isDone = await (action === 'open' ? host.openFile?.(path) : host.revealPath?.(path));
  if (isDone !== true) return { text: `${ui.icons.warn} ${translate(lang, 'closeOpenFailed')}`, paint: ui.yellow };
  return { text: `${ui.icons.ok} ${translate(lang, action === 'open' ? 'closeOpened' : 'closeRevealed')}`, paint: ui.green };
}

/** The accounts as they are now; `undefined` when that cannot be told. */
type Accounts = readonly AccountView[] | undefined;

/** Accounts of these apps that need the user before they can be used again. */
const blockedOf = (accounts: Accounts, apps: readonly App[]): AccountView[] =>
  (accounts ?? []).filter(({ app, state }) => apps.includes(app) && (state === 'disabled' || state === 'no_session'));

const hasNoAccount = (accounts: Accounts, app: App): boolean => accounts !== undefined && !accounts.some((account) => account.app === app);

/** The first app with work left that has no account to do it. */
const appToLogIn = (accounts: Accounts, apps: readonly AppOutcome[]): App | undefined =>
  apps.find(({ app, left }) => left > 0 && hasNoAccount(accounts, app))?.app;

/** Why numbers of one app are missing, as one short text for the table. */
function whyLeft({ app, reasons, resumeAt }: AppOutcome, accounts: Accounts, tr: Translator, now: number): string | undefined {
  const time = resumeAt === undefined ? undefined : formatLocalTime(resumeAt, tr, now);
  const isBoth = reasons.some(({ kind }) => kind === 'resting') && reasons.some(({ kind }) => kind === 'daily_cap');
  const wordFor = (reason: LeftReason): string | undefined => {
    switch (reason.kind) {
      case 'no_accounts': {
        if (hasNoAccount(accounts, app)) return tr('closeWhyNoAccount');
        const blocked = blockedOf(accounts, [app]).map(({ name }) => shown(name));
        return blocked.length === 0 ? tr('closeWhyAccountsFail') : tr('closeWhyBlocked', { names: blocked.join(', ') });
      }
      case 'adapter_error':
        return tr('closeWhyNoConnection');
      case 'stopped':
        return tr('closeWhyStopped');
      case 'resting':
        // With both, some accounts wait for tomorrow and others rest: only the time that comes first is known.
        if (time === undefined) return tr('closeWhyResting');
        return isBoth ? tr('closeWhyRestingOrCap', { time }) : tr('closeWhyRestingUntil', { time });
      case 'daily_cap':
        return isBoth && time !== undefined ? undefined : tr('closeWhyCap');
      case 'errors':
        return tr('closeWhyErrors', { count: reason.batches });
      case 'given_up':
        return tr('closeWhyGivenUp', { count: reason.numbers });
      case 'unclear':
        return tr('closeWhyUnclear', { count: reason.numbers });
      case 'not_reached':
        return tr('closeWhyNotReached');
    }
  };
  const words = reasons.map(wordFor).filter((word) => word !== undefined);
  return words.length === 0 ? undefined : words.join('; ');
}

/** The phone list of a run, as the user chose it. */
export interface RunList {
  known: KnownList;
  parsed: Pick<ParsedInput, 'rows' | 'kinds' | 'withheld' | 'consent'>;
}

export interface ClosingFacts {
  isCheck: boolean;
  outcome: RunOutcome;
  /** Where the user wanted the result; it goes beside a file that is in use or was changed meanwhile. */
  asked: string;
  list: RunList | undefined;
  accounts: Accounts;
  /** The rest of this check waits behind `C` of the main menu. */
  canContinue: boolean;
  files: readonly FileAction[];
  /** What came of the last action. */
  notice?: Text | undefined;
}

export type ClosingAction = FileAction | 'accounts' | 'login' | 'continue' | 'missing' | 'close';

function closingTitle({ isCheck, outcome: { state, apps, durationMs } }: ClosingFacts, tr: Translator): Pick<Panel<never>, 'title' | 'tone'> {
  const { done, total } = progressOf(apps);
  const left = total - done;
  const warn = (title: string): Pick<Panel<never>, 'title' | 'tone'> => ({ title, tone: 'warn' });
  if (total === 0) return warn(tr('closeTitleNoNumbers'));
  if (!isCheck) return left === 0 ? { title: tr('closeTitleRebuilt'), tone: 'ok' } : warn(tr('closeTitleRebuiltPartly', { left, total }));
  if (left === 0) return { title: tr('closeTitleDone', { total, time: formatDuration(durationMs ?? 0, tr) }), tone: 'ok' };
  if (state === 'stopped') return warn(tr('closeTitleStopped', { done, total }));
  if (apps.every(({ asked }) => asked === 0)) return warn(tr('closeTitleNothing'));
  if (state === 'daily_cap') return warn(tr('closeTitleToday', { done, total }));
  const isAllAsked = apps.every(({ reasons }) => reasons.every(({ kind }) => kind === 'unclear' || kind === 'given_up'));
  return warn(isAllAsked ? tr('closeTitleUnclear', { left }) : tr('closeTitlePartly', { done, total }));
}

/** Accounts that only failed too often are ready again in the next run; the accounts of these apps need the user first. */
const lockedApps = (apps: readonly AppOutcome[], accounts: Accounts): App[] =>
  apps
    .filter(({ app, reasons }) => reasons.some(({ kind }) => kind === 'no_accounts') && (hasNoAccount(accounts, app) || blockedOf(accounts, [app]).length > 0))
    .map(({ app }) => app);

/** When going on makes sense again; `undefined`: now, because an app with work left does not have to wait. */
function laterFrom(apps: readonly AppOutcome[], accounts: Accounts, now: number): number | undefined {
  const locked = lockedApps(apps, accounts);
  const times = apps.filter(({ app, left }) => left > 0 && !locked.includes(app)).map(({ resumeAt = now }) => resumeAt);
  const earliest = Math.min(...times);
  return times.length > 0 && earliest > now ? earliest : undefined;
}

/** What the user can do about what is missing, and when. */
function nextSteps({ isCheck, outcome: { apps }, accounts, canContinue }: ClosingFacts, tr: Translator, now: number): string[] {
  if (apps.every(({ left }) => left === 0)) return apps.some(({ asked }) => asked > 0) || !isCheck ? [] : [tr('closeAllSaved')];
  if (!isCheck) return [tr('closeNextMissing')];
  const locked = lockedApps(apps, accounts);
  const steps = locked.length === 0 ? [] : [tr('closeNextAccounts', { apps: locked.join(', ') })];
  if (!canContinue) return [...steps, tr('closeNextAgain')];
  const later = laterFrom(apps, accounts, now);
  return [...steps, later === undefined ? tr('closeNextAnyTime') : tr('closeNextLater', { time: formatLocalTime(later, tr, now) })];
}

/** `Of 128 rows: 5 repeat a number, 4 without consent (not looked up).`; nothing to say when every row was looked up. */
function leftOut({ rows, kinds }: RunList['parsed'], tr: Translator): string[] {
  const parts = [
    ...(kinds.duplicate > 0 ? [tr('closeRowsRepeated', { count: kinds.duplicate })] : []),
    ...(kinds.invalid > 0 ? [tr('closeRowsInvalid', { count: kinds.invalid })] : []),
    ...(kinds.no_consent > 0 ? [tr('closeRowsNoConsent', { count: kinds.no_consent })] : []),
  ];
  return parts.length === 0 ? [] : [tr('closeRows', { rows, list: parts.join(', ') })];
}

/** How a check or a rebuild ended: the one screen for a finished, limited, stopped or empty run. */
export function closingPanel(facts: ClosingFacts, ui: Ui, tr: Translator, now: number): Panel<ClosingAction> {
  const { isCheck, outcome, asked, list, accounts, canContinue, files, notice } = facts;
  const { state, apps, reports } = outcome;
  const [report = asked] = reports;
  const blocked = isCheck ? blockedOf(accounts, apps.map(({ app }) => app)) : [];
  const toLogIn = isCheck ? appToLogIn(accounts, apps) : undefined;
  const missing = apps.filter(({ left }) => left > 0);
  const locked = lockedApps(apps, accounts);
  const path = shown(report);
  return {
    ...closingTitle(facts, tr),
    ...(notice === undefined ? {} : { body: [notice] }),
    ...resultTable(apps.map((app) => ({ ...app, why: whyLeft(app, accounts, tr, now) })), ui, tr),
    // The most important first: a low window hides the end.
    notes: [
      ...nextSteps(facts, tr, now),
      ...(list === undefined ? [] : leftOut(list.parsed, tr)),
      ...tableNotes(apps, list === undefined ? undefined : (list.parsed.withheld?.size ?? 0), ui, tr),
      reports.length > 1 ? tr('closeFileAndCsv', { path }) : tr('closeFile', { path }),
      ...(report === asked ? [] : [{ text: `${ui.icons.warn} ${tr('closeMoved')}`, paint: ui.yellow }]),
    ],
    actions: [
      ...fileChoices(files, tr),
      ...(blocked.length > 0
        ? [{ value: 'accounts' as const, key: '3', label: tr('closeHandleAccount', { names: blocked.map(({ app, name }) => `${app} ${shown(name)}`).join(', ') }) }]
        : toLogIn === undefined
          ? []
          : [{ value: 'login' as const, key: '3', label: tr('closeLogIn', { app: toLogIn }) }]),
      // After a stop nothing has to be waited for, unless every account that is needed has to be seen to first.
      ...(canContinue && state === 'stopped' && missing.some(({ app }) => !locked.includes(app)) && laterFrom(apps, accounts, now) === undefined
        ? [{ value: 'continue' as const, key: 'C', label: tr('closeContinueNow') }]
        : []),
      ...(!isCheck && missing.length > 0 ? [{ value: 'missing' as const, key: '1', label: tr('closeCheckMissing') }] : []),
      { value: 'close', key: '0', label: tr(isCheck ? 'closeToMenu' : 'closeBack') },
    ],
  };
}

/** A command that ended without a result, and why. */
export function failedPanel(isCheck: boolean, error: string, tr: Translator): Panel<ClosingAction> {
  return {
    title: tr(isCheck ? 'closeTitleFailed' : 'closeTitleRebuildFailed'),
    tone: 'error',
    body: [tr('commandError', { error })],
    actions: [{ value: 'close', key: '0', label: tr(isCheck ? 'closeToMenu' : 'closeBack') }],
  };
}

/** What became of the accounts, and the job that `C` of the main menu goes on with when it is this run. */
async function afterRun(menu: MenuContext, report: string): Promise<{ accounts: Accounts; job: Job | undefined }> {
  try {
    const job = await menu.data.lastJob();
    return { accounts: menu.data.accountViews(), job: job?.report === report ? job : undefined };
  } catch {
    // The config was broken while the check ran, which can take days: the result is still worth showing.
    return { accounts: undefined, job: undefined };
  }
}

/**
 * The end of a check (`isCheck`) or a rebuild: one screen with what was found, what is missing and why, and what can be
 * done now. Shows nothing else. `asked` is where the result was to go. Returns where the user wants to go from there.
 */
export async function closeRun(menu: MenuContext, asked: string, result: CommandResult, isCheck: boolean, list?: RunList): Promise<Nav> {
  const tr = translator(menu.lang);
  const { outcome, error } = result;
  if (outcome === undefined) {
    if (error !== undefined) await showPanel(menu, failedPanel(isCheck, error, tr));
    return back;
  }
  const [report = asked] = outcome.reports;
  const { accounts, job } = isCheck ? await afterRun(menu, report) : { accounts: undefined, job: undefined };
  const facts = { isCheck, outcome, asked, list, accounts, canContinue: job !== undefined, files: fileActions(menu) };
  let notice: Text | undefined;
  let focus: ClosingAction | undefined;
  for (;;) {
    const picked = await showPanel(menu, closingPanel({ ...facts, notice }, menu.ui, tr, menu.now()), focus === undefined ? {} : { focus });
    focus = picked?.value;
    switch (focus) {
      case 'open':
      case 'reveal':
        notice = await useFile(menu, focus, report);
        break;
      case 'accounts':
        return replace(go('accounts'));
      case 'login':
        return replace(go('login', { app: appToLogIn(accounts, outcome.apps) }));
      case 'continue':
        return replace(go('check', { job }));
      case 'missing':
        return replace(go('check', { ...(list === undefined ? {} : { list: list.known }) }));
      default:
        return back;
    }
  }
}
