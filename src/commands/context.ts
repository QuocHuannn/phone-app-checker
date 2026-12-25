import type { Config } from '../config.ts';
import type { Lang } from '../i18n/index.ts';
import type { RunLock } from '../lock.ts';
import type { CheckOutcome } from '../notify.ts';
import type { PromptIo } from '../prompt.ts';
import type { AppRunSummary, SchedulerOptions } from '../scheduler.ts';
import type { SingleAnswer } from '../single-check.ts';
import type { Store } from '../store.ts';
import type { TrialRun } from '../trial.ts';
import type { Adapter, App } from '../types.ts';
import type { DrawStream, Ui } from '../ui.ts';
import type { RunServices } from '../cli.ts';

/** The lines of one run in a private file of the data directory. */
export interface RunLog {
  path: string;
  write(message: string): void;
  close(): void;
}

/** What `createProgram` shares with the commands that live in files of their own. */
export interface CommandContext extends Pick<SchedulerOptions, 'sleep' | 'random'> {
  /** Wraps an action so that it cannot overlap an install or uninstall. */
  guarded: <A extends unknown[]>(body: (...args: A) => Promise<void>) => (...args: A) => Promise<void>;
  config: () => Config;
  /** Language of what the command says. */
  lang: () => Lang;
  /** Progress and warnings. */
  log: (message: string) => void;
  /** Results. */
  print: (text: string) => void;
  exit: (code: number) => void;
  now: () => number;
  loadAdapter: (app: App) => Promise<Adapter>;
  services: RunServices | undefined;
  /** Run from the menu, which shows the result itself: hand it to the hook below instead of printing it. */
  embedded: boolean;
  onTrial: ((trial: TrialRun) => void) | undefined;
  onAnswers: ((answers: SingleAnswer[]) => void) | undefined;
  /** Where questions are asked. */
  terminal: PromptIo;
  ui: (config: Config) => Ui;
  /** Where the dashboard is drawn; `undefined` when messages do not go to a screen. */
  display: (DrawStream & { isTTY?: boolean }) | undefined;
  /** Opens the database and says so when that upgraded it. */
  openStore: (dataDir: string) => Store;
  /** The same under the run lock, which is taken first. */
  openLockedStore: (dataDir: string) => { store: Store; lock: RunLock };
  /** Starts the run log of `command`; only the newest few are kept. The caller holds the run lock. */
  openRunLog: (command: 'check' | 'trial', dataDir: string, list: string, count: number) => RunLog;
  /** How a run ended, for its notification. */
  endState: (stopped: boolean, summaries: readonly AppRunSummary[]) => CheckOutcome['state'];
  /** Lets a run outlive the terminal window it was started in. */
  outliveTerminal: () => void;
  parseApp: (value: string) => App;
  /** The apps of `--apps`, or the enabled ones. */
  resolveApps: (config: Config, flag: string | undefined) => App[];
  /** Option parser: a number of 0 or more. */
  parseNonNegative: (value: string) => number;
  /** A path as it can be shown. */
  shownPath: (path: string) => string;
}
