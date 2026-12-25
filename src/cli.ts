import { randomUUID } from 'node:crypto';
import { closeSync, constants, existsSync, openSync, readdirSync, unlinkSync, writeSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { Command, InvalidArgumentError, Option } from 'commander';
import { loadAdapter as defaultLoadAdapter } from './adapters/index.ts';
import { clearDiscardedLogins, discardLogin, finishAccountRemovals, LISTS_DEVICES } from './accounts.ts';
import { listDevices } from './android/adb.ts';
import type { RunLog } from './commands/context.ts';
import { registerCommands } from './commands/index.ts';
import {
  accountDirPath,
  assertAccountName,
  configFilePath,
  DISCARDED_LOGIN,
  ensureAccountDir,
  HOME_ENV,
  listAccountNames,
  loadConfig,
  type Config,
} from './config.ts';
import { saveTelegramCredentials, saveTheme as writeThemeToConfig } from './config-write.ts';
import { describePlan } from './commands/plan.ts';
import { formatDoctor, runDoctor } from './doctor.ts';
import { countsOf, openRunHistory, stampOf, type RunEntry } from './history.ts';
import { bootstrapHome, ensureHomeDirectory, packageVersion } from './home.ts';
import { LANG_ENV, resolveLang, translate, translator, type Lang, type MessageKey, type Translator } from './i18n/index.ts';
import { LANG_FILE, readLanguageFile, writeLanguageFile } from './i18n/store.ts';
import { describeColumnNumbers, describeConsent, numbersToCheck, safeLabel, type ParsedInput } from './csv.ts';
import { readPhoneFile } from './input.ts';
import { describeInput, isFinished, jobMaxAge, jobProgress, jobToContinue, movedPart, type ListPart } from './job.ts';
import { acquireLifecycleShared, acquireRunLock, lifecycleDir, type RunLock } from './lock.ts';
import { isInteractive, runMenu, type CommandResult, type MenuHost } from './menu.ts';
import type { LoginRun } from './menu/context.ts';
import { withoutCommands } from './menu/wording.ts';
import { reportBox } from './menu/closing.ts';
import { keepAwake } from './keep-awake.ts';
import { notificationsShown, notifyCheckEnded, watchDisabledAccounts, type CheckOutcome } from './notify.ts';
import { canOpenFiles, openFile, openUrl, revealPath } from './open-url.ts';
import { checkOutcome, rebuildOutcome, type RunOutcome } from './outcome.ts';
import { planRun, storedWithoutConsent, withEmptyStore } from './plan.ts';
import { limitAfterWindowClosed } from './platform.ts';
import { ProgressRenderer, stopLimit, type ProgressEvent } from './progress.ts';
import { PromptCancelled, type PromptIo } from './prompt.ts';
import { prepareConsole } from './raw-mode.ts';
import { isOpenInSpreadsheet } from './replace-file.ts';
import { placeResult } from './result-target.ts';
import { checkWorkbookSize, writeResultWorkbook } from './result-workbook.ts';
import { createUi, displayWidth, formatLocalTime, PLAIN_ENV, PLAIN_UI, resolveTheme, THEME_MODES, type DrawStream, type ResolvedTheme, type ThemeMode, type Ui, type UiStream } from './ui.ts';
import { UserError, userMessage } from './user-error.ts';
import {
  appsWithResults,
  buildReport,
  checkReportFolder,
  checkReportTarget,
  formatSummary,
  freeSibling,
  isPriorReport,
  isWorkbookPath,
  padDisplay,
  ReportTargetError,
  summarize,
  writeReport,
  writeReportFile,
  type ReportRow,
  type ReportSummary,
  type ReportTarget,
  type SummaryExtras,
} from './report.ts';
import { describeRun, runChecks, type AppRunSummary, type SchedulerOptions } from './scheduler.ts';
import type { SingleAnswer } from './single-check.ts';
import { ensureDataDirectory, roomResetAt, roomToday, settleUsage, Store } from './store.ts';
import type { TrialRun } from './trial.ts';
import { APPS, redactPhones, terminalSafe, type Adapter, type App, type LoginMethod } from './types.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Longest path (code points) echoed to the terminal; longer ones are cut with "...". */
const DISPLAY_PATH_MAX = 512;
const STOP_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

/** What the computer offers around a long check. */
export interface RunServices {
  /** Keep the computer from falling asleep; returns what ends it. */
  keepAwake: () => () => void;
  notifyCheckEnded: typeof notifyCheckEnded;
  watchDisabledAccounts: typeof watchDisabledAccounts;
}

/** The real services; each one does nothing where the platform has no counterpart. */
export const RUN_SERVICES: RunServices = { keepAwake, notifyCheckEnded, watchDisabledAccounts };

/** Injection points for tests; production uses the defaults. */
export interface CliDeps {
  loadAdapter?: (app: App) => Promise<Adapter>;
  /** Package-resolution probe `doctor` uses by default (production default: resolve each adapter's package). */
  resolveAdapter?: (app: App) => void;
  now?: () => number;
  sleep?: SchedulerOptions['sleep'];
  random?: () => number;
  /** Progress and warnings (default: stderr). */
  log?: (message: string) => void;
  /** Tables and summaries (default: stdout). */
  print?: (text: string) => void;
  /** Process exit used on forced shutdown (default: process.exit). */
  exit?: (code: number) => void;
  /** Environment (default: process.env); `PHONE_APP_CHECKER_HOME` switches to release mode. */
  env?: NodeJS.ProcessEnv;
  /** `adb devices` used by `doctor` (default: the real adb). */
  listDevices?: typeof listDevices;
  /** Directory of the install/uninstall exclusion protocol (default: derived from `$HOME`, as the scripts do). */
  lifecycleDir?: string;
  /** Terminal the menu talks to when no arguments are given (default: process.stdin / process.stdout). */
  terminal?: PromptIo;
  /**
   * Do not print the "First run: created ..." notice (it points at the `doctor` command, which is for command-line users);
   * the menu sets it for the commands it runs.
   */
  quietFirstRun?: boolean;
  /** Terminal the progress bar, spinner and colours are drawn on (default: stderr, when `log` is not injected). */
  display?: UiStream & DrawStream;
  /** Terminal the result tables are coloured for (default: stdout, when `print` is not injected). */
  printDisplay?: UiStream;
  /** Called each time a command has written a report. */
  onReport?: (info: WrittenReport) => void;
  /** Called at the end of a check or a rebuild, with what `onReport` says and more as plain data. */
  onOutcome?: (outcome: RunOutcome) => void;
  /** Called with the result of `trial`, and of `check-number`. */
  onTrial?: (trial: TrialRun) => void;
  onAnswers?: (answers: SingleAnswer[]) => void;
  /** The commands run from the menu: it shows the result, so the command prints neither box nor banner, nor the tables of a trial or a single number. */
  embedded?: boolean;
  /** For a login that was started from the menu. */
  login?: LoginRun;
  /** Absent: a check runs without them. The program's entry points pass `RUN_SERVICES`. */
  services?: RunServices;
}

/** A report a command has just written. */
export interface WrittenReport {
  /** Absolute path; not always the one asked for (see `cliReportMoved`). */
  path: string;
  /** The CSV with the same answers beside a workbook, when it was asked for (`--with-csv`) and could be written. */
  companion?: string;
  /** Lookups (one number on one app) in it without a fresh yes/not_found. */
  inconclusive: number;
  /** Why they are missing and when to go on, one line each. */
  notes?: string[];
}

interface GlobalOptions {
  config?: string;
  plain?: boolean;
  theme?: ThemeMode;
}

interface ReportOptions {
  out: string;
  apps?: string;
  column?: string;
  sheet?: string;
  consentColumn?: string;
  consentYes?: string;
  force?: boolean;
  maxAge?: number;
  withCsv?: boolean;
}

interface CheckOptions extends ReportOptions {
  wait: boolean;
  progress: 'auto' | 'lines' | 'off';
  resume?: string;
  dryRun?: boolean;
}

/** Why there is nothing to look up. */
function noNumbersMessage(input: ParsedInput, tr: Translator): string {
  const invalid = input.entries.filter(({ phone }) => phone === null).length;
  return invalid === input.entries.length ? tr('cliNoValidNumbers', { invalid }) : tr('consentNobody');
}

/** The choices of the job that `run` belongs to, where the command line does not say otherwise. */
function resumeOptions(run: RunEntry, given: CheckOptions, defaultOut: boolean): CheckOptions {
  const { input } = run;
  return {
    ...given,
    out: defaultOut ? run.report : given.out,
    apps: given.apps ?? run.apps.join(','),
    ...(input === undefined ? {} : { column: given.column ?? String(input.column) }),
    ...(input?.sheet === undefined ? {} : { sheet: given.sheet ?? input.sheet }),
    ...(input?.consentColumn === undefined ? {} : { consentColumn: given.consentColumn ?? String(input.consentColumn) }),
  };
}

function parseNonNegative(value: string): number {
  const n = Number(value);
  if (value.trim() === '' || !Number.isFinite(n) || n < 0) throw new InvalidArgumentError('must be a number >= 0');
  return n;
}

function parseLoginMethod(value: string): LoginMethod {
  const method = value.trim().toLowerCase();
  if (method !== 'qr' && method !== 'code') throw new InvalidArgumentError('must be "qr" or "code"');
  return method;
}

export function parseApp(value: string): App {
  const app = value.trim().toLowerCase();
  if (!(APPS as readonly string[]).includes(app)) {
    throw new Error(`Unknown app "${value}". Choose one of: ${APPS.join(', ')}`);
  }
  return app as App;
}

/** `--apps a,b` -> validated list; defaults to the apps enabled in the config. */
export function resolveApps(config: Config, flag: string | undefined): App[] {
  if (flag !== undefined) {
    const apps = [...new Set(flag.split(',').filter((part) => part.trim() !== '').map(parseApp))];
    if (apps.length === 0) throw new Error('--apps needs at least one app');
    return apps;
  }
  const apps = APPS.filter((app) => config.apps[app].enabled);
  if (apps.length === 0) throw new UserError('errNoAppsOn', [], { message: 'No apps are enabled. Enable some in checker.config.json or pass --apps.' });
  return apps;
}

/**
 * Validate and harden `dataDir` (it holds the lock file), then take the exclusive run lock in it.
 * Everything that touches accounts or sessions holds this lock, so none of them can race.
 */
function lockDataDir(dataDir: string): RunLock {
  ensureDataDirectory(dataDir);
  const lock = acquireRunLock(dataDir);
  clearDiscardedLogins(dataDir);
  return lock;
}

/**
 * Open the database and, when that upgraded it, say where the previous one was kept (once: the next open finds nothing to upgrade).
 * Nearly every command comes here, so this is also where an interrupted `account-remove` is finished.
 */
function openStore(dataDir: string, onUpgrade: (backup: string) => void): Store {
  const store = Store.open(dataDir);
  finishAccountRemovals(dataDir);
  if (store.upgradeBackup !== undefined) onUpgrade(store.upgradeBackup);
  return store;
}

/** Says on `log` that an upgrade kept a copy of the database. `lang`: that of the menu; the command line says it in English. */
const databaseNote =
  (log: (message: string) => void, lang: Lang | undefined) =>
  (backup: string): void => {
    const path = terminalSafe(backup, DISPLAY_PATH_MAX);
    log(lang === undefined ? `Results database upgraded. The previous database was kept at ${path}` : translate(lang, 'dbUpgraded', { path }));
  };

/** The same for the settings file; `undefined` leaves the line of the command line. */
const configNote = (log: (message: string) => void, lang: Lang | undefined): ((backup: string) => void) | undefined =>
  lang === undefined ? undefined : (backup) => log(translate(lang, 'cfgUpgraded', { path: terminalSafe(backup, DISPLAY_PATH_MAX) }));

/** Read from the database without the run lock; `undefined` when there is none: looking must not create it. */
function readExistingStore<T>(dataDir: string, onUpgrade: (backup: string) => void, read: (store: Store) => T): T | undefined {
  if (!existsSync(join(dataDir, 'checker.db'))) return undefined;
  const store = openStore(dataDir, onUpgrade);
  try {
    return read(store);
  } finally {
    store.close();
  }
}

/** `lockDataDir`, then open the database: nothing opens (or creates) the database before it holds the lock. */
function openLockedStore(dataDir: string, onUpgrade: (backup: string) => void): { store: Store; lock: RunLock } {
  const lock = lockDataDir(dataDir);
  try {
    return { store: openStore(dataDir, onUpgrade), lock };
  } catch (error) {
    lock.release();
    throw error;
  }
}

/** Run logs kept in the data directory; older ones are pruned to this many files. */
const RUN_LOG_KEEP = 5;

/**
 * Open the run log of a `check` or a `trial`: `check-<stamp>.log` in the data directory (mode 700, ensured by
 * `openLockedStore`), created mode 600. Batch lines are written here while the dashboard is on
 * screen. Older `check-*.log` files are pruned so only the newest RUN_LOG_KEEP stay.
 */
function openRunLog(command: 'check' | 'trial', dataDir: string, csv: string, count: number): RunLog {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const path = join(dataDir, `check-${stamp}.log`);
  const fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
  writeSync(fd, `# phone-app-checker ${command} — ${new Date().toISOString()} — ${count} numbers — ${terminalSafe(basename(csv), DISPLAY_PATH_MAX)}\n`);
  try {
    const logs = readdirSync(dataDir)
      .filter((name) => /^check-.+\.log$/.test(name))
      .sort();
    for (const stale of logs.slice(0, Math.max(0, logs.length - RUN_LOG_KEEP))) {
      try {
        unlinkSync(join(dataDir, stale));
      } catch {
        /* pruning is best-effort */
      }
    }
  } catch {
    /* listing failed; the log still works */
  }
  return { path, write: (message) => void writeSync(fd, `${message}\n`), close: () => closeSync(fd) };
}

/** How a check ended, for its notification. */
function endState(aborted: boolean, summaries: readonly AppRunSummary[]): CheckOutcome['state'] {
  if (aborted) return 'stopped';
  if (summaries.every((s) => s.inconclusive === 0)) return 'complete';
  return summaries.some((s) => s.blockedBy.includes('daily_cap')) ? 'daily_cap' : 'incomplete';
}

/** Streams that already have the handler below. */
const terminalStreams = new WeakSet<object>();

/**
 * Closing the terminal window makes every later write to it fail with EIO, possibly before SIGHUP arrives. As an
 * unhandled stream error that would end the process before the batch in flight is saved and the report written, so it is
 * ignored: nobody is reading any more. Every other error still ends the process, as without a handler.
 */
function outliveTerminal(...streams: unknown[]): void {
  for (const stream of streams) {
    if (typeof stream !== 'object' || stream === null || !('on' in stream) || typeof stream.on !== 'function' || terminalStreams.has(stream)) continue;
    terminalStreams.add(stream);
    stream.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EIO') throw error;
    });
  }
}

export function createProgram(deps: CliDeps = {}): Command {
  const loadAdapter = deps.loadAdapter ?? defaultLoadAdapter;
  const now = deps.now ?? Date.now;
  const log = deps.log ?? ((message: string) => console.error(message));
  const print = deps.print ?? ((text: string) => console.log(text));
  const exit = deps.exit ?? ((code: number) => process.exit(code));
  const env = deps.env ?? process.env;
  const adbDevices = deps.listDevices ?? listDevices;
  // Colour, the dashboard and the closing box exist only on a real terminal and only on the default sinks: an injected `log` / `print` stays plain.
  const display = deps.display ?? (deps.log === undefined ? process.stderr : undefined);
  // Built lazily: --plain is parsed inside the action and must be honoured before the first draw.
  let uiCache: Ui | undefined;
  const getUi = (cfg: Config): Ui => (uiCache ??= display === undefined ? PLAIN_UI : createUi(display, env, resolvedTheme(cfg)));
  let printUiCache: Ui | undefined;
  const getPrintUi = (cfg: Config): Ui =>
    (printUiCache ??= deps.printDisplay !== undefined
      ? createUi(deps.printDisplay, env, resolvedTheme(cfg))
      : deps.print === undefined
        ? createUi(process.stdout, env, resolvedTheme(cfg))
        : PLAIN_UI);

  const program = new Command();
  program
    .name('phone-app-checker')
    .description('Check which messaging apps a list of phone numbers is registered on.')
    .option('--config <path>', 'config file (default: ./checker.config.json, or $PHONE_APP_CHECKER_HOME/checker.config.json when set)')
    .version(packageVersion(), '-V, --version')
    .option('--plain', 'plain output tier: no colour, no cursor movement (also NO_COLOR, TERM=dumb or PHONE_APP_CHECKER_PLAIN)')
    .addOption(new Option('--theme <mode>', 'theme: auto (detect the terminal background via COLORFGBG), dark, light or high-contrast').choices(THEME_MODES as string[]))
    // One error style for everything the command line says: commander's "error: ..." becomes "Error: ...".
    .configureOutput({ outputError: (message, write) => write(message.replace(/^error: /, 'Error: ')) })
    .addHelpText('after', `\nRun with no arguments in a terminal to open an interactive menu: no commands to remember. English by default; press L in the menu to switch language (saved), or set ${LANG_ENV}=<en|vi|id|ms|ko|zh>.`);

  const home = env[HOME_ENV] || undefined;

  /**
   * Every command that can touch the app home, the config or the data holds a shared lifecycle
   * registration for its whole run (see lock.ts). install.sh / uninstall.sh hold it exclusively, so
   * none of them overlaps a command, whichever home, --config or dataDir the command uses. It is taken
   * before the app home is bootstrapped or any database is opened. The hidden `data-dir` command is
   * exempt: install.sh calls it while it holds the exclusive side.
   */
  const lifecycle = deps.lifecycleDir ?? lifecycleDir(env.HOME || undefined);
  function guarded<A extends unknown[]>(body: (...args: A) => Promise<void>): (...args: A) => Promise<void> {
    return async (...args: A) => {
      // --plain is a global flag: force the plain tier before any output of this command.
      if (program.opts<GlobalOptions>().plain === true) env[PLAIN_ENV] = '1';
      const hold = acquireLifecycleShared(lifecycle);
      try {
        await body(...args);
      } finally {
        hold.release();
      }
    };
  }

  /** Release mode: make sure the app home and its config exist before the first config read. */
  function prepareHome(): void {
    if (home !== undefined && program.opts<GlobalOptions>().config === undefined) bootstrapHome(home, deps.quietFirstRun ? () => {} : log);
  }

  const config = () => {
    prepareHome();
    return loadConfig(program.opts<GlobalOptions>().config, home, configNote(log, embeddedLang()));
  };

  /** The language of the menu, when that runs the command. */
  const embeddedLang = (): Lang | undefined => (deps.embedded === true ? loginLanguage(undefined) : undefined);
  const noteUpgrade = (backup: string): void => databaseNote(log, embeddedLang())(backup);
  /** Why something failed: in the language of the menu there, in English on the command line. */
  const reasonOf = (error: unknown): string => {
    const lang = embeddedLang();
    return lang === undefined ? (error instanceof Error ? error.message : String(error)) : userMessage(error, lang);
  };

  /** --theme beats the config's theme, which defaults to `auto`; the resolved theme never re-reads the file. */
  const resolvedTheme = (cfg: Config): ResolvedTheme => resolveTheme(program.opts<GlobalOptions>().theme ?? cfg.theme, env);

  /** A path from the command line or the customer's file system can hold ESC/CR/LF/bidi: print a bounded, control-stripped copy; file operations keep the original. */
  const shownPath = (path: string): string => terminalSafe(path, DISPLAY_PATH_MAX);

  async function readInput(csv: string, options: ReportOptions, cfg: Config, tr: Translator): Promise<ParsedInput> {
    const { column, sheet, consentColumn, consentYes } = options;
    const input = await readPhoneFile(csv, { column, sheet, consentColumn, consentYes, defaultRegion: cfg.defaultRegion, table: isWorkbookPath(options.out) });
    // The menu has shown what it read, and asked about it, before the command.
    if (deps.embedded === true) return input;
    // The title comes from the customer's file: print a bounded, control-stripped, digit-masked form only.
    const labelled = input.hasHeader ? tr('cliCsvColumn', { name: safeLabel(input.column) }) : tr('cliCsvColumnIndex', { index: input.column });
    log(
      tr('cliCsvRead', {
        file: input.sheet === undefined ? shownPath(csv) : tr('excelFileSheet', { file: shownPath(csv), sheet: safeLabel(input.sheet.name) }),
        labelled,
        rows: input.rows,
        unique: input.entries.length,
        invalid: input.entries.filter((e) => e.phone === null).length,
        duplicates: input.duplicates,
      }),
    );
    if (input.someoneElse) log(tr('csvSomeoneElse', { name: safeLabel(input.column) }));
    const others = describeColumnNumbers(input.titles, input.otherPhoneColumns);
    if (others !== '') log(tr('cliOtherPhones', { list: others }));
    const { consent } = input;
    if (consent !== undefined) for (const line of describeConsent(consent, tr)) log(line);
    return input;
  }

  /** Answers saved for people without consent are neither shown nor removed: one wrong column choice would lose good data. */
  function mentionWithheldAnswers(store: Store, input: ParsedInput, tr: Translator): void {
    const count = storedWithoutConsent(store, input);
    if (count > 0) log(tr('consentStored', { count }));
  }

  /**
   * Apps the report covers. A new file has the apps asked for. Updating an earlier report must not turn answers it had into
   * `skipped`, so it also keeps every app with saved results for these numbers. A workbook always has them: it only names
   * the apps it covers, so a missing one would look as if nothing were known.
   */
  function reportApps(store: Store, input: ParsedInput, asked: App[], out: string): App[] {
    if (!isWorkbookPath(out) && !isPriorReport(out)) return asked;
    const saved = appsWithResults(store, numbersToCheck(input));
    return APPS.filter((app) => asked.includes(app) || saved.includes(app));
  }

  /** Print the summary of a report that was just written, for the apps in `extras.apps`. The menu shows its own, so there it only goes `toLog`. */
  function printSummary(cfg: Config, summary: ReportSummary, extras: SummaryExtras, toLog?: (text: string) => void): void {
    const text = (ui: Ui): string => formatSummary(summary, ui, { tr: translator(loginLanguage(undefined)), ...extras });
    if (deps.embedded === true) toLog?.(text(PLAIN_UI));
    else print(text(getPrintUi(cfg)));
  }

  /** A finished report: a workbook or a CSV, whichever the name of the file says. */
  interface Result {
    input: ParsedInput;
    rows: ReportRow[];
    summary: ReportSummary;
    apps: App[];
    csv: string;
  }

  /** So that the file can be replaced next time, and named when a person is erased. */
  function recordResult(dataDir: string, path: string, { csv, input }: Pick<Result, 'csv' | 'input'>): void {
    openRunHistory(dataDir)?.wrote({ path, at: now(), csv, column: input.columnNumber, ...(input.sheet === undefined ? {} : { sheet: input.sheet.index }) });
  }

  /**
   * Write the report and return where it went. A result of another list, or one that somebody changed, is left alone unless
   * --force says otherwise, and so is a file that another program has open: the report then goes beside it.
   */
  function writeResult(asked: string, { input, rows, summary, apps, csv }: Result, target: ReportTarget, dataDir: string, tr: Translator): string {
    const out = target.force === true ? asked : placeResult(asked, { path: csv, input, dataDir });
    if (out !== asked) log(tr('reportKept', { path: shownPath(resolve(asked)), moved: shownPath(out) }));
    let cutCells = 0;
    const written = isWorkbookPath(out)
      ? writeReportFile(
          out,
          (fd) => {
            ({ cutCells } = writeResultWorkbook(fd, { input, rows, summary, apps, lang: loginLanguage(undefined), file: basename(csv), now: now() }));
          },
          target,
        )
      : writeReport(out, rows, target);
    if (cutCells > 0) log(tr('excelCutCells', { count: cutCells }));
    if (written !== resolve(out)) log(tr('excelOpenMoved', { path: shownPath(resolve(out)), moved: shownPath(written) }));
    recordResult(dataDir, written, { csv, input });
    return written;
  }

  /**
   * Write the report of a finished check and return where it went. The answers took hours to get and the target was free
   * when the check started, so a file that changed since is left alone and the report goes beside it. Any other failure
   * says that the answers themselves are safe.
   */
  function writeCheckedReport(out: string, result: Result, target: ReportTarget, dataDir: string, tr: Translator): string {
    try {
      try {
        return writeResult(out, result, target, dataDir, tr);
      } catch (error) {
        if (!(error instanceof ReportTargetError)) throw error;
        const moved = writeResult(freeSibling(out), result, { ...target, force: false }, dataDir, tr);
        log(tr('cliReportMoved', { path: shownPath(resolve(out)), moved: shownPath(resolve(moved)) }));
        return moved;
      }
    } catch (error) {
      throw new Error(tr('cliReportNotWritten', { reason: reasonOf(error) }), { cause: error });
    }
  }

  /** The same answers as a CSV beside the workbook, for other programs. The workbook is the result, so a failure here is only said. */
  function writeCompanion(workbook: string, { input, rows, csv }: Pick<Result, 'input' | 'rows' | 'csv'>, target: ReportTarget & { isNew: boolean }, dataDir: string, tr: Translator): string | undefined {
    const path = `${workbook.slice(0, -'.xlsx'.length)}.csv`;
    try {
      let written: string;
      try {
        // Even with --force: that was about the workbook.
        written = writeReport(placeResult(path, { path: csv, input, dataDir }, { isCompanion: target.isNew }), rows, { ...target, force: false });
      } catch (error) {
        if (!(error instanceof ReportTargetError)) throw error;
        written = writeReport(freeSibling(path), rows, { ...target, force: false });
      }
      if (written !== path) log(tr('reportKept', { path: shownPath(path), moved: shownPath(written) }));
      recordResult(dataDir, written, { csv, input });
      return written;
    } catch (error) {
      log(tr('excelCompanionFailed', { path: shownPath(path), reason: terminalSafe(reasonOf(error), 300) }));
      return undefined;
    }
  }

  /** Whether a closing box follows (drawn here on a rich terminal, or the menu's own message): then nothing else closes the run. */
  const hasClosing = (cfg: Config): boolean => deps.embedded === true || getUi(cfg).rich;

  /** Say where the report is, tell the caller and, on a rich terminal, close with the "Report saved to ..." box. */
  function announceReport(cfg: Config, info: WrittenReport): void {
    deps.onReport?.(info);
    if (deps.embedded) return;
    log(translate(loginLanguage(undefined), 'cliReportWritten', { path: shownPath(info.path) }));
    const ui = getUi(cfg);
    if (ui.rich) for (const line of reportBox(ui, loginLanguage(undefined), info)) log(line);
  }

  /** Output safety rules: never the input CSV, never inside the data directory, no silent overwrite. */
  function reportTarget(cfg: Config, csv: string, options: ReportOptions): ReportTarget {
    return { force: options.force, protectedFiles: [csv], protectedDirs: [cfg.dataDir] };
  }

  /** Language of login instructions: `--lang`, then the environment, then the saved menu choice, then English. */
  function loginLanguage(flag: string | undefined): Lang {
    const languageFile = home === undefined ? undefined : join(resolve(home), LANG_FILE);
    return resolveLang({ flag, env, stored: languageFile === undefined ? undefined : readLanguageFile(languageFile) });
  }

  program
    .command('login <app>')
    .description('Log an account in to an app (OTP / QR) and store its session under data/sessions')
    .option('--account <name>', 'account name', 'default')
    .option(
      '--method <method>',
      'how to log in: "qr" (scan a QR code) or "code" (WhatsApp: pairing code, needs --phone, the recommended way; Telegram: phone number + login code). Telegram default: code; WhatsApp default: QR unless apps.whatsapp.options.pairingPhone is set',
      parseLoginMethod,
    )
    .option('--phone <number>', 'WhatsApp pairing code: phone number of the account being linked, with country code (+84901234567)')
    .addOption(new Option('--lang <code>', 'language of the login instructions (en, vi, id, ms, ko, zh)').hideHelp())
    .action(guarded(async (appName: string, options: { account: string; method?: LoginMethod; phone?: string; lang?: string }) => {
      const app = parseApp(appName);
      assertAccountName(options.account);
      const cfg = config();
      // Exclusive with `check`, `account-reset` and other logins: a second session on the same account
      // (or a re-pair under a running check) would get it logged out or banned. The data directory is
      // validated and hardened first (lock file and session directories live in it).
      const lock = lockDataDir(cfg.dataDir);
      try {
        const adapter = await loadAdapter(app);
        const accountDir = accountDirPath(cfg, app, options.account);
        // `lockDataDir` could not delete it, and the next command that can would take the new login for the old one.
        if (existsSync(join(accountDir, DISCARDED_LOGIN))) throw new UserError('acctLoginBusy', [{ app, account: options.account }]);
        const isNew = !existsSync(accountDir);
        ensureAccountDir(cfg, app, options.account);
        // A half-created directory would otherwise show up as an account that cannot open.
        const discardNewDir = () => {
          if (isNew) discardLogin(accountDir);
        };
        const { stop, options: tried, onShown } = deps.login ?? {};
        const onInterrupt = (signal: NodeJS.Signals) => {
          if (signal === 'SIGINT' && stop !== undefined) {
            stop.abort();
            return;
          }
          discardNewDir();
          const lang = loginLanguage(options.lang);
          log(translate(lang, 'loginInterrupted'));
          // The app may have linked this computer just before: only its own list can tell, and end it.
          if (LISTS_DEVICES.includes(app)) log(translate(lang, 'loginCheckDevices', { app }));
          lock.release();
          exit(130);
        };
        for (const signal of STOP_SIGNALS) process.on(signal, onInterrupt);
        try {
          await adapter.login({
            app,
            account: options.account,
            accountDir,
            pacing: cfg.apps[app],
            options: { ...cfg.apps[app].options, ...tried },
            // Login output carries no customer numbers but does carry QR codes, URLs and pairing
            // codes the operator must read verbatim, so it is deliberately not phone-redacted.
            log:
              deps.embedded === true
                ? (message) => {
                    onShown?.();
                    log(withoutCommands(message));
                  }
                : log,
            ...(stop === undefined ? {} : { signal: stop.signal }),
            lang: loginLanguage(options.lang),
            loginChoice: { method: options.method, phone: options.phone },
          });
        } catch (error) {
          discardNewDir();
          throw error;
        } finally {
          for (const signal of STOP_SIGNALS) process.off(signal, onInterrupt);
        }
        // Account state is touched only after a successful login.
        const store = openStore(cfg.dataDir, noteUpgrade);
        let restsUntil: number;
        try {
          store.recordLogin(app, options.account);
          restsUntil = store.getAccount(app, options.account).cooldownUntil;
        } finally {
          store.close();
        }
        // The menu says both on its own screen.
        if (deps.embedded === true) return;
        const lang = loginLanguage(options.lang);
        log(translate(lang, 'loginDone', { app, account: options.account }));
        if (restsUntil > now()) log(translate(lang, 'acctLoginResting', { time: formatLocalTime(restsUntil, translator(lang), now()) }));
      } finally {
        lock.release();
      }
    }));

  program
    .command('check <file>')
    .description('Check every number in a CSV or Excel (.xlsx) file and write the report (resumable; results are cached)')
    .option('--out <file>', 'report file: .xlsx for a workbook with all original columns, any other name for a CSV', 'report.csv')
    .option('--force', 'overwrite --out even when it exists and is not a report written by this tool')
    .option('--apps <list>', `comma-separated apps to check (${APPS.join(',')}); default: enabled apps in config`)
    .option('--column <name|index>', 'phone column header or 1-based index (default: auto-detect)')
    .option('--sheet <name|index>', 'sheet of an Excel file (default: the only one with phone numbers)')
    .option('--consent-column <name|index>', 'column that says who agreed; only numbers with a clear yes are looked up and shown')
    .option('--consent-yes <values>', 'more answers in that column that mean yes, separated by commas')
    .option('--max-age <days>', 'reuse yes/not_found results younger than this (default: config maxAgeDays)', parseNonNegative)
    .option('--no-wait', 'stop instead of sleeping when every account is cooling down or at its daily cap')
    .addOption(
      new Option('--progress <mode>', 'progress display: auto (a bar on a terminal, nothing extra otherwise), lines (plain progress lines, for logs) or off')
        .choices(['auto', 'lines', 'off'])
        .default('auto'),
    )
    .option('--dry-run', 'show what the check would do and how long it would take, without asking any app')
    // For the menu: continue a job from runs.json, and write the CSV beside the workbook as well.
    .addOption(new Option('--resume <id>', 'continue this job').hideHelp())
    .addOption(new Option('--with-csv', 'also write the CSV beside an .xlsx report').hideHelp())
    .action(guarded(async (csv: string, given: CheckOptions, command: Command) => {
      const cfg = config();
      const resumed = given.resume === undefined ? undefined : openRunHistory(cfg.dataDir)?.list().find((run) => run.id === given.resume);
      if (given.resume !== undefined && resumed === undefined) throw new UserError('jobGone', []);
      const options = resumed === undefined ? given : resumeOptions(resumed, given, command.getOptionValueSource('out') === 'default');
      const target = reportTarget(cfg, csv, options);
      if (options.dryRun !== true) {
        checkReportTarget(options.out, target);
        checkReportFolder(options.out);
      }
      const apps = resolveApps(cfg, options.apps);
      const tr = translator(loginLanguage(undefined));
      const input = await readInput(csv, options, cfg, tr);
      const numbers = numbersToCheck(input);
      if (numbers.length === 0) throw new Error(noNumbersMessage(input, tr));
      if (resumed?.input !== undefined) {
        const optionOf = { sheet: '--sheet', phone: '--column', consent: '--consent-column' } as const satisfies Record<ListPart, string>;
        const chosen = { sheet: given.sheet, phone: given.column, consent: given.consentColumn };
        const moved = movedPart({ csv, input: resumed.input }, input, (['sheet', 'phone', 'consent'] as const).filter((part) => chosen[part] !== undefined));
        if (moved !== undefined) throw new UserError('jobListChanged', [{ option: optionOf[moved] }]);
      }
      const maxAgeDays = options.maxAge ?? cfg.maxAgeDays;
      const maxAgeMs = maxAgeDays * DAY_MS;
      const source = describeInput(csv, input, options.consentYes);
      /** Running the same command again continues the job, unless the user says how old answers may be. */
      const jobAt = (at: number, runs: readonly RunEntry[] = []): RunEntry | undefined =>
        resumed ?? (options.maxAge === undefined ? jobToContinue(runs, { csv, input: source, apps, maxAgeMs, now: at }) : undefined);
      if (options.dryRun === true) {
        const at = now();
        const runs = existsSync(join(cfg.dataDir, 'runs.json')) ? openRunHistory(cfg.dataDir)?.list() : [];
        const plan = (store: Store): string => describePlan(planRun({ config: cfg, input, apps, store, now: at, maxAgeDays, startedAt: jobAt(at, runs)?.startedAt }), tr);
        print(readExistingStore(cfg.dataDir, noteUpgrade, plan) ?? withEmptyStore(plan));
        return;
      }
      if (isOpenInSpreadsheet(resolve(options.out))) log(tr('excelOpenBefore', { path: shownPath(options.out) }));

      const { store, lock } = openLockedStore(cfg.dataDir, noteUpgrade);
      const abort = new AbortController();
      let runLog: RunLog | undefined;
      let progress: ProgressRenderer | undefined;
      const fileLine = (message: string): void => runLog?.write(message);
      const screenAndFile = (message: string): void => {
        fileLine(message);
        // The menu's own screens say all this in other words: the dashboard during the run, its closing screen after it.
        if (deps.embedded !== true || runLog === undefined) log(message);
      };
      // State changes and warnings go to the screen and the run log; routine per-batch lines go to the
      // file alone while the dashboard is up (and to the screen as before on every other tier).
      let say = screenAndFile;
      const stopGently = () => {
        if (abort.signal.aborted) return;
        const parallel = apps.some((app) => cfg.apps[app].maxParallelAccounts > 1);
        say(parallel ? tr('cliInterruptOnceParallel') : tr('cliInterruptOnce'));
        abort.abort();
        if (progress !== undefined) return progress.stopping();
        const limit = stopLimit(reported.values(), now(), tr);
        if (limit !== undefined) say(limit);
      };
      let asked = false;
      const onInterrupt = () => {
        if (asked) {
          say(tr('cliInterruptTwice'));
          exit(130);
          return;
        }
        asked = true;
        stopGently();
      };
      // Closing the window can send SIGHUP more than once (zsh passes it on again), so it never counts as a second Ctrl-C.
      let callOff: (() => void) | undefined;
      const onWindowClosed = () => {
        stopGently();
        // Every answer is stored as it comes, the lock goes with the process, and the record still says `running`: the menu
        // offers to go on with such a run.
        callOff ??= limitAfterWindowClosed(() => exit(129));
      };
      const handlers = { SIGINT: onInterrupt, SIGTERM: onInterrupt, SIGHUP: onWindowClosed };
      const accountsUsed = new Map<App, Set<string>>();
      const reported = new Map<App, ProgressEvent>();
      const recordAccounts = (event: ProgressEvent): void => {
        reported.set(event.app, event);
        for (const row of event.accounts ?? []) {
          if (row.done === 0 && row.state !== 'working') continue;
          let names = accountsUsed.get(event.app);
          if (names === undefined) accountsUsed.set(event.app, (names = new Set()));
          names.add(row.account);
        }
      };
      const watchAccounts = deps.services?.watchDisabledAccounts(tr);
      const letSleep = deps.services?.keepAwake();
      const history = openRunHistory(cfg.dataDir);
      let entry: RunEntry | undefined;
      try {
        mentionWithheldAnswers(store, input, tr);
        const covered = reportApps(store, input, apps, options.out);
        if (isWorkbookPath(options.out)) checkWorkbookSize(input, covered);
        const ui = getUi(cfg);
        const bar = options.progress === 'auto' && ui.rich && display !== undefined;
        if (bar || deps.embedded === true) runLog = openRunLog('check', cfg.dataDir, csv, numbers.length);
        progress =
          options.progress === 'lines'
            ? new ProgressRenderer({ mode: 'lines', ui, stream: { write: () => undefined }, line: log, now, tr })
            : bar
              ? new ProgressRenderer({
                  mode: 'bar',
                  ui,
                  stream: display as DrawStream,
                  line: log,
                  now,
                  tr,
                  title: tr('dashTitle', { file: shownPath(basename(csv)), numbers: numbers.length }),
                  ...(runLog === undefined ? {} : { logPath: runLog.path }),
                })
              : display !== undefined && display.isTTY === true
                ? new ProgressRenderer({ mode: 'plain', ui, stream: { write: () => undefined }, line: log, now, tr })
                : undefined;
        if (progress !== undefined) say = progress.wrapLog(screenAndFile);
        outliveTerminal(process.stdout, process.stderr, display);
        for (const signal of STOP_SIGNALS) process.on(signal, handlers[signal]);
        const startedAt = now();
        const job = jobAt(startedAt, history?.list());
        const jobStartedAt = job?.startedAt ?? startedAt;
        if (job !== undefined && jobStartedAt < startedAt) say(tr('jobContinued', { time: formatLocalTime(jobStartedAt, tr, startedAt) }));
        const progressNow = (): RunEntry['progress'] => jobProgress(store, apps, numbers, { startedAt: jobStartedAt, maxAgeMs, now: now() });
        // Written before the first lookup: a closed window or a power cut must not leave the job without a way to continue it.
        entry = {
          at: startedAt,
          csv,
          apps,
          rows: input.rows,
          report: options.out,
          log: runLog?.path ?? '',
          column: input.columnNumber,
          ...(source === undefined ? {} : { id: job?.id ?? randomUUID(), startedAt: jobStartedAt, state: 'running', pid: process.pid, input: source }),
          progress: progressNow(),
        };
        history?.add(entry);
        const summaries = await runChecks({
          store,
          config: cfg,
          numbers,
          apps,
          maxAgeMs: jobMaxAge(maxAgeMs, jobStartedAt, startedAt),
          wait: options.wait,
          signal: abort.signal,
          loadAdapter,
          listAccounts: (app) => listAccountNames(cfg, app),
          accountDir: (app, name) => accountDirPath(cfg, app, name),
          now,
          sleep: deps.sleep,
          random: deps.random,
          // The menu says in its own words how a run ended and why; a line above that would only be in the way.
          log: deps.embedded === true ? fileLine : say,
          ...(runLog === undefined ? {} : { logDetail: fileLine }),
          tr,
          lang: loginLanguage(undefined),
          onProgress: (event) => {
            recordAccounts(event);
            watchAccounts?.(event);
            progress?.update(event);
          },
        });
        // The dashboard is gone from here on: write below it, never through it.
        progress?.finish();
        say = screenAndFile;
        const run = describeRun(summaries, tr, now());
        for (const line of run.lines) (runLog === undefined ? say : fileLine)(line);
        const rows = buildReport(
          store,
          input.entries,
          covered,
          { now: now(), maxAgeMs, runStartedAt: jobStartedAt },
          Object.fromEntries(summaries.map((s) => [s.app, s.results])),
          input.withheld,
        );
        const summary = summarize(rows);
        const hadReport = existsSync(options.out);
        const report = resolve(writeCheckedReport(options.out, { input, rows, summary, apps: covered, csv }, target, cfg.dataDir, tr));
        const companion = options.withCsv === true && isWorkbookPath(report) ? writeCompanion(report, { input, rows, csv }, { ...target, isNew: !hadReport || resolve(report) !== resolve(options.out) }, cfg.dataDir, tr) : undefined;
        const kept = covered.filter((app) => !apps.includes(app));
        if (kept.length > 0) say(tr('cliKeptApps', { apps: kept.join(', ') }));
        printSummary(cfg, summary, {
          apps,
          durationMs: now() - startedAt,
          accountsUsed: Object.fromEntries([...accountsUsed].map(([app, names]) => [app, [...names].sort()])),
        }, fileLine);
        const reportStamp = stampOf(report);
        const progressed = progressNow() ?? {};
        const finished = isFinished(progressed, apps.filter((app) => listAccountNames(cfg, app).length > 0));
        const { pid: _done, ...recorded } = entry;
        entry = {
          ...recorded,
          at: now(),
          report,
          counts: countsOf(summary, apps),
          ...(reportStamp === undefined ? {} : { reportStamp }),
          ...(recorded.id === undefined ? {} : { state: finished ? 'finished' : 'stopped' }),
          progress: progressed,
        };
        history?.add(entry);
        // The banner's own lines are its frame and advice; the indented ones are the reasons, app by app.
        const inconclusive = summaries.reduce((total, s) => total + s.inconclusive, 0);
        const total = summaries.reduce((sum, s) => sum + s.needed, 0);
        const state = endState(abort.signal.aborted, summaries);
        deps.services?.notifyCheckEnded({ state, done: total - inconclusive, total }, tr);
        deps.onOutcome?.(checkOutcome(summaries, summary, { state, reports: companion === undefined ? [report] : [report, companion], durationMs: now() - startedAt }));
        const notes = run.banner.filter((line) => line.startsWith('  ')).map((line) => line.slice(2));
        if (run.resumeAt !== undefined) notes.push(tr('finalResumeAt', { time: formatLocalTime(run.resumeAt, tr, now()) }));
        announceReport(cfg, {
          path: report,
          inconclusive,
          ...(companion === undefined ? {} : { companion }),
          ...(notes.length === 0 ? {} : { notes }),
        });
        // Exit code is unchanged (0 = the command produced its report); the last message is the warning.
        for (const line of run.banner) {
          if (hasClosing(cfg)) fileLine(line);
          else say(line);
        }
        if (abort.signal.aborted) process.exitCode = 130;
      } catch (error) {
        // The process goes on (the menu), so the record must not say that this run still does.
        if (entry?.state === 'running') history?.add({ ...entry, at: now(), state: 'stopped' });
        throw error;
      } finally {
        callOff?.();
        letSleep?.();
        progress?.finish();
        runLog?.close();
        for (const signal of STOP_SIGNALS) process.off(signal, handlers[signal]);
        store.close();
        lock.release();
      }
    }));

  program
    .command('report <file>')
    .description('Rebuild the report from stored results without checking anything')
    .option('--out <file>', 'report file: .xlsx for a workbook with all original columns, any other name for a CSV', 'report.csv')
    .option('--force', 'overwrite --out even when it exists and is not a report written by this tool')
    .option('--apps <list>', `comma-separated apps to include (${APPS.join(',')}); default: enabled apps in config`)
    .option('--column <name|index>', 'phone column header or 1-based index (default: auto-detect)')
    .option('--sheet <name|index>', 'sheet of an Excel file (default: the only one with phone numbers)')
    .option('--consent-column <name|index>', 'column that says who agreed; only numbers with a clear yes are looked up and shown')
    .option('--consent-yes <values>', 'more answers in that column that mean yes, separated by commas')
    .option('--max-age <days>', 'mark yes/not_found results older than this as stale (default: config maxAgeDays)', parseNonNegative)
    .addOption(new Option('--with-csv', 'also write the CSV beside an .xlsx report').hideHelp())
    .action(guarded(async (csv: string, options: ReportOptions) => {
      const cfg = config();
      const target = reportTarget(cfg, csv, options);
      checkReportTarget(options.out, target);
      checkReportFolder(options.out);
      const apps = resolveApps(cfg, options.apps);
      const tr = translator(loginLanguage(undefined));
      const input = await readInput(csv, options, cfg, tr);
      const maxAgeMs = (options.maxAge ?? cfg.maxAgeDays) * DAY_MS;
      const store = openStore(cfg.dataDir, noteUpgrade);
      try {
        mentionWithheldAnswers(store, input, tr);
        const covered = reportApps(store, input, apps, options.out);
        if (isWorkbookPath(options.out)) checkWorkbookSize(input, covered);
        const rows = buildReport(store, input.entries, covered, { now: now(), maxAgeMs }, undefined, input.withheld);
        const summary = summarize(rows);
        const hadReport = existsSync(options.out);
        const report = writeResult(options.out, { input, rows, summary, apps: covered, csv }, target, cfg.dataDir, tr);
        const companion = options.withCsv === true && isWorkbookPath(report) ? writeCompanion(report, { input, rows, csv }, { ...target, isNew: !hadReport || resolve(report) !== resolve(options.out) }, cfg.dataDir, tr) : undefined;
        printSummary(cfg, summary, { apps: covered });
        deps.onOutcome?.(rebuildOutcome(summary, covered, companion === undefined ? [report] : [report, companion]));
        announceReport(cfg, {
          path: report,
          ...(companion === undefined ? {} : { companion }),
          inconclusive: covered.reduce((total, app) => total + summary.perApp[app].unknown + summary.stale[app], 0),
        });
        // The report is still written (its invalid rows show what went wrong), but an input without a
        // single valid number must not look like a successful report: same failure as `check`.
        if (numbersToCheck(input).length === 0) {
          log(tr('cliWarnNoValid', { reason: noNumbersMessage(input, tr) }));
          process.exitCode = 1;
        }
      } finally {
        store.close();
      }
    }));

  program
    .command('accounts')
    .description('List accounts with cooldown, ban state and today\'s usage')
    .action(guarded(async () => {
      const cfg = config();
      const store = openStore(cfg.dataDir, noteUpgrade);
      try {
        const tr = translator(loginLanguage(undefined));
        const header = [tr('cliColApp'), tr('cliColAccount'), tr('cliColState'), tr('cliColUsedToday'), tr('cliColBatchTime')];
        const lines: string[][] = [];
        const recorded = store.listAccounts();
        for (const app of APPS) {
          const withSession = listAccountNames(cfg, app);
          const names = new Set([
            ...withSession,
            ...recorded.filter((a) => a.app === app).map((a) => a.name),
          ]);
          for (const name of [...names].sort()) {
            const { dailyCap } = cfg.apps[app];
            const state = settleUsage(store.getAccount(app, name), cfg.apps[app].batchSize, now());
            // The clock shows a day before the one its usage counts for.
            const waitsUntil = roomToday(state, now(), dailyCap) <= 0 && state.usedToday < dailyCap ? roomResetAt(state, now(), dailyCap) : 0;
            let status = tr('cliAccountReady');
            if (!withSession.includes(name)) status = tr('cliAccountNoSession');
            else if (state.disabledReason !== null) status = tr('cliAccountDisabled', { reason: terminalSafe(state.disabledReason, 300) });
            else if (waitsUntil > state.cooldownUntil) status = tr('cliAccountWaits', { time: formatLocalTime(waitsUntil, tr, now()) });
            else if (state.cooldownUntil > now()) status = tr('cliAccountCooling', { time: formatLocalTime(state.cooldownUntil, tr, now()) });
            const took = (ms: number | null) => (ms === null ? '-' : `${(ms / 1000).toFixed(1)}s`);
            lines.push([app, name, status, `${state.usedToday}/${dailyCap}`, `${took(state.avgBatchMs)} / ${took(state.lastBatchMs)}`]);
          }
        }
        if (lines.length === 0) {
          print(tr('cliNoAccounts'));
          return;
        }
        lines.unshift(header);
        const widths = header.map((_, i) => Math.max(...lines.map((row) => displayWidth(row[i] ?? ''))));
        print(lines.map((row) => row.map((cell, i) => padDisplay(cell, widths[i] ?? 0)).join('  ').trimEnd()).join('\n'));
      } finally {
        store.close();
      }
    }));

  program
    .command('account-reset <app> <account>')
    .description('Clear cooldown / disabled flag of an account (today\'s usage is kept)')
    .action(guarded(async (appName: string, account: string) => {
      const app = parseApp(appName);
      assertAccountName(account);
      const cfg = config();
      // Same exclusive lock as `check`/`login`: a reset must not change account state under a running check.
      const { store, lock } = openLockedStore(cfg.dataDir, noteUpgrade);
      try {
        if (!store.resetAccount(app, account)) {
          log(translator(loginLanguage(undefined))('cliNoResetState', { app, account }));
          return;
        }
      } finally {
        store.close();
        lock.release();
      }
      // The menu says it in its own list.
      if (deps.embedded !== true) log(translator(loginLanguage(undefined))('cliResetDone', { app, account }));
    }));

  program
    .command('doctor')
    .description('Check runtime, config, data directory and adapters; exit 1 when a check reports FAIL')
    .option('--deep', 'load every adapter module as well (default only resolves each adapter package)')
    .action(guarded(async (options: { deep?: boolean }) => {
      const explicit = program.opts<GlobalOptions>().config;
      let setupError: unknown;
      try {
        prepareHome();
      } catch (error) {
        // Reported as a failing `config` check below instead of aborting the whole report.
        setupError = error;
      }
      const configFile = configFilePath(explicit, home);
      const checks = await runDoctor({
        home,
        configFile,
        configExists: existsSync(configFile),
        loadConfig: () => {
          if (setupError !== undefined) throw setupError;
          return loadConfig(explicit, home);
        },
        loadAdapter,
        resolveAdapter: deps.resolveAdapter,
        deep: options.deep === true,
        listDevices: adbDevices,
        openStore: (dataDir) => openStore(dataDir, noteUpgrade),
        env,
      });
      print(formatDoctor(checks));
      if (checks.some((check) => check.level === 'fail')) process.exitCode = 1;
    }));

  registerCommands(program, {
    guarded,
    config,
    lang: () => loginLanguage(undefined),
    log,
    print,
    exit,
    now,
    sleep: deps.sleep,
    random: deps.random,
    loadAdapter,
    services: deps.services,
    embedded: deps.embedded === true,
    onTrial: deps.onTrial,
    onAnswers: deps.onAnswers,
    terminal: deps.terminal ?? { input: process.stdin, output: process.stdout },
    ui: getUi,
    display,
    openStore: (dataDir) => openStore(dataDir, noteUpgrade),
    openLockedStore: (dataDir) => openLockedStore(dataDir, noteUpgrade),
    openRunLog,
    endState,
    outliveTerminal: () => outliveTerminal(process.stdout, process.stderr, display),
    parseApp,
    resolveApps,
    parseNonNegative,
    shownPath,
  });

  // Internal: lets install.sh / uninstall.sh find the run lock the same way every other command does.
  // Reads the config but never creates the app home or the config file.
  program
    .command('data-dir', { hidden: true })
    .description('Print the absolute data directory (internal, used by install.sh and uninstall.sh)')
    .action(() => {
      print(loadConfig(program.opts<GlobalOptions>().config, home).dataDir);
    });

  return program;
}

/** Run one command line; never throws. `error` (terminal-safe) carries the message of a failure: in `lang` for the menu, else that of the command line. */
async function execute(argv: string[], deps: CliDeps, lang?: Lang): Promise<Pick<CommandResult, 'code' | 'error' | 'errorKey'>> {
  try {
    await createProgram(deps).parseAsync(argv, { from: 'node' });
    return { code: process.exitCode === undefined ? 0 : Number(process.exitCode) };
  } catch (error) {
    // Ctrl+C, Esc or `b` at a question of the command: the person asked for it, so it is not a failure.
    if (error instanceof PromptCancelled) return { code: 130 };
    // Messages can quote customer-controlled text (a CSV title or record): no escape sequences or bidi controls reach the terminal.
    const text = lang !== undefined ? withoutCommands(userMessage(error, lang)) : error instanceof Error ? error.message : String(error);
    return { code: 1, error: redactPhones(terminalSafe(text, 4000, true)), ...(error instanceof UserError ? { errorKey: error.key as MessageKey } : {}) };
  }
}

/**
 * The menu's view of this CLI: each action is an ordinary command run, so locks and lifecycle registration are per action.
 * `langFlag` is the value of `--lang`. In release mode the language choice lives in the app home; without one
 * (a source checkout) there is nowhere private to keep it, so a choice only lasts for the session.
 */
export function menuHost(io: PromptIo, deps: CliDeps, flags: { langFlag?: string; themeFlag?: ThemeMode }): MenuHost {
  const env = deps.env ?? process.env;
  const home = env[HOME_ENV] || undefined;
  const lifecycle = deps.lifecycleDir ?? lifecycleDir(env.HOME || undefined);
  const appHome = home === undefined ? undefined : resolve(home);
  const log = deps.log ?? ((message: string) => console.error(message));
  const languageFile = appHome === undefined ? undefined : join(appHome, LANG_FILE);
  /** The language the menu is in, as far as this host knows, for the notes about an upgrade. */
  let menuLang = resolveLang({ flag: flags.langFlag, env, stored: languageFile === undefined ? undefined : readLanguageFile(languageFile) });
  const noteUpgrade = (backup: string): void => databaseNote(log, menuLang)(backup);
  // Same exclusion and home validation as every other write in the app home.
  const writeConfig = (write: (file: string) => void): void => {
    const hold = acquireLifecycleShared(lifecycle);
    try {
      if (appHome !== undefined) ensureHomeDirectory(appHome);
      write(configFilePath(undefined, home));
    } finally {
      hold.release();
    }
  };
  return {
    io,
    version: packageVersion(),
    cwd: process.cwd(),
    homeDir: homedir(),
    env,
    langFlag: flags.langFlag,
    themeFlag: flags.themeFlag,
    loadConfig: () => {
      // Same exclusion as every command that reads the config or creates the app home (see `guarded`).
      const hold = acquireLifecycleShared(lifecycle);
      try {
        if (home !== undefined) bootstrapHome(home, () => {});
        return loadConfig(undefined, home, configNote(log, menuLang));
      } finally {
        hold.release();
      }
    },
    configFile: () => configFilePath(undefined, home),
    now: deps.now ?? Date.now,
    readStore: (cfg, read) => {
      const hold = acquireLifecycleShared(lifecycle);
      try {
        return readExistingStore(cfg.dataDir, noteUpgrade, read);
      } finally {
        hold.release();
      }
    },
    guarded: async (work) => {
      const hold = acquireLifecycleShared(lifecycle);
      try {
        return await work();
      } finally {
        hold.release();
      }
    },
    openStore: (dataDir) => openStore(dataDir, noteUpgrade),
    writeConfig,
    saveTelegramCredentials: (apiId, apiHash) => writeConfig((file) => saveTelegramCredentials(file, apiId, apiHash)),
    ...(appHome === undefined || languageFile === undefined
      ? {}
      : {
          readLanguage: () => readLanguageFile(languageFile),
          saveLanguage: (lang: Lang) => {
            menuLang = lang;
            // The app home is validated (never `/`, the user's home, a synced or shared folder, a symlink) before
            // anything is written in it, under the same lifecycle exclusion as every other write there.
            const hold = acquireLifecycleShared(lifecycle);
            try {
              ensureHomeDirectory(appHome);
              writeLanguageFile(languageFile, lang);
            } finally {
              hold.release();
            }
          },
          saveTheme: (theme: ThemeMode) => writeConfig((file) => writeThemeToConfig(file, theme)),
        }),
    openUrl: (url) => openUrl(url),
    // Absent where nothing could be opened, so that no screen offers it.
    ...(canOpenFiles() ? { openFile: (path: string) => openFile(path), revealPath: (path: string) => revealPath(path) } : {}),
    run: async (args, lang, piped, login) => {
      menuLang = lang;
      // A previous action's exit code must not leak into this one, nor into the menu's own exit code.
      process.exitCode = undefined;
      let report: CommandResult['report'];
      let outcome: CommandResult['outcome'];
      let trial: CommandResult['trial'];
      let answers: CommandResult['answers'];
      const result = await execute(['node', 'phone-app-checker', ...args], {
        ...deps,
        // The commands speak the language the menu is in, also when it was given with --lang or could not be saved.
        env: { ...env, [LANG_ENV]: lang },
        ...(piped === undefined ? {} : { terminal: { input: Readable.from([`${piped}\n`]), output: io.output } }),
        quietFirstRun: true,
        embedded: true,
        ...(login === undefined ? {} : { login }),
        onReport: (info) => {
          report = info;
          deps.onReport?.(info);
        },
        onOutcome: (ended) => {
          outcome = ended;
          deps.onOutcome?.(ended);
        },
        onTrial: (finished) => {
          trial = finished;
        },
        onAnswers: (given) => {
          answers = given;
        },
      }, lang);
      process.exitCode = undefined;
      return {
        ...result,
        ...(report === undefined ? {} : { report }),
        ...(outcome === undefined ? {} : { outcome }),
        ...(trial === undefined ? {} : { trial }),
        ...(answers === undefined ? {} : { answers }),
      };
    },
  };
}

/**
 * Arguments that still mean "open the menu": none at all, or only the hidden `--lang <code>` /
 * `--lang=<code>` (the language the menu starts in) and `--theme <mode>` / `--theme=<mode>`
 * (the theme it draws with), possibly with `--plain`. `undefined` for any other command line —
 * an unknown value then reaches commander's own error for the flag.
 */
function menuArguments(args: string[]): { langFlag?: string; themeFlag?: ThemeMode } | undefined {
  const flags: { langFlag?: string; themeFlag?: ThemeMode } = {};
  const rest = args.filter((arg) => arg !== '--plain');
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index] as string;
    if (arg === '--lang') {
      const value = rest[index + 1];
      if (value === undefined || value.startsWith('--')) return undefined;
      flags.langFlag = value;
      index += 1;
    } else if (arg.startsWith('--lang=')) {
      flags.langFlag = arg.slice('--lang='.length);
    } else if (arg === '--theme') {
      const value = rest[index + 1];
      if (value === undefined || value.startsWith('--')) return undefined;
      if (!(THEME_MODES as readonly string[]).includes(value)) return undefined;
      flags.themeFlag = value as ThemeMode;
      index += 1;
    } else if (arg.startsWith('--theme=')) {
      const value = arg.slice('--theme='.length);
      if (!(THEME_MODES as readonly string[]).includes(value)) return undefined;
      flags.themeFlag = value as ThemeMode;
    } else {
      return undefined;
    }
  }
  return flags;
}

/** Run the CLI; resolves with the process exit code. No arguments (or only `--lang <code>`) on a terminal opens the menu. */
export async function main(argv: string[], deps: CliDeps = {}): Promise<number> {
  if (deps.terminal === undefined) prepareConsole();
  const terminal = deps.terminal ?? { input: process.stdin, output: process.stdout };
  const env = deps.env ?? process.env;
  if (argv.slice(2).includes('--plain')) env[PLAIN_ENV] = '1';
  const menuArgs = menuArguments(argv.slice(2));
  if (menuArgs !== undefined && isInteractive(terminal)) return runMenu(menuHost(terminal, deps, menuArgs));
  const result = await execute(argv, deps);
  if (result.error !== undefined) console.error(`Error: ${result.error}`);
  return result.code;
}


/**
 * End the process once everything written is out. Baileys leaves query timers (60 s) behind when a WhatsApp
 * session is closed right after it opened, which would keep a finished command alive for up to a minute
 * (`login` / `check` that already printed their result); every connection and file is closed by now, so exit.
 */
export async function exitWhenFlushed(
  code: number,
  streams: readonly { write(text: string, callback: () => void): unknown }[] = [process.stdout, process.stderr],
  exit: (code: number) => void = (value) => process.exit(value),
): Promise<void> {
  await Promise.all([...streams.map((stream) => new Promise<void>((resolve) => stream.write('', () => resolve()))), notificationsShown()]);
  exit(code);
}

if (import.meta.main) {
  await exitWhenFlushed(await main(process.argv, { services: RUN_SERVICES }));
}
