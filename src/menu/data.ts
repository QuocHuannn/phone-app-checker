import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { removeAccount, type RemovedAccount } from '../accounts.ts';
import { compareDailyCap, listAccountNames, type Config } from '../config.ts';
import { formatConsentYes, type ConsentFacts } from '../consent.ts';
import { saveAppSettings, type AppSettings } from '../config-write.ts';
import { numbersToCheck, type ParsedInput } from '../csv.ts';
import { openRunHistory, type RunEntry, type RunInput } from '../history.ts';
import { translator, type Lang } from '../i18n/index.ts';
import { listSheets, readColumns, readPhoneFile, type ColumnChoices, type ReadOptions, type SheetChoice } from '../input.ts';
import { acceptedBefore, describeInput, inputState, jobProgress, jobToContinue, movedPart, unfinishedRun, type ListPart } from '../job.ts';
import { acquireRunLock } from '../lock.ts';
import { NumberTrace } from '../number-trace.ts';
import { normalizePhone } from '../phone.ts';
import { planRun, withEmptyStore, type Plan } from '../plan.ts';
import { erasePerson, findOlder, findPerson, isErased, purgeOlder, type CleaningStep, type EraseOutcome, type PurgeOutcome, type Traces } from '../privacy.ts';
import { describeTarget, proposeResult, type TargetFacts } from '../result-target.ts';
import { ensureDataDirectory, refreshDay, Store, usageResetAt } from '../store.ts';
import { parseTrial, readTrialTable, trialScope, writeTrialTemplate, type TrialInput } from '../trial.ts';
import { APPS, terminalSafe, type App, type PhoneNumber } from '../types.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Longest reason (code points) an account view carries. */
const REASON_MAX = 512;

/** One account as the screens show it; every text in it is safe to print. */
export interface AccountView {
  app: App;
  name: string;
  /**
   * `ready` also covers an account that has used up today's cap (`roomToday` 0) or waits out its normal pause.
   * `no_session`: it was used before, but its login is gone.
   */
  state: 'ready' | 'resting' | 'disabled' | 'no_session';
  /** Why the app shut it out, in the words recorded then; only when `disabled`. */
  reason: string | undefined;
  /** When it may work again; only when `resting`. */
  restEndsAt: number | undefined;
  usedToday: number;
  dailyCap: number;
  /** What is left of the cap, whether or not the account can work now. */
  roomToday: number;
  /** When `usedToday` starts over. */
  usageResetsAt: number;
  /** How long its batches took on average and the last time; `null` until one finished. */
  avgBatchMs: number | null;
  lastBatchMs: number | null;
}

/** A phone list and how to read it: everything the input reader can be told, except what the config decides. */
export interface InputChoice extends Omit<ReadOptions, 'defaultRegion' | 'table'> {
  /** Absolute path. */
  path: string;
}

/** An answer of the consent column that is neither a clear yes nor a clear no, and on how many rows it stands. */
export type UnclearAnswer = ConsentFacts['unclear'][number];

/** A list and what the user has said about it. It goes along wherever the list goes, so that nothing has to be said twice or gets lost. */
export interface KnownList {
  input: InputChoice;
  /** What the list looked like when all that was said; absent: nothing was, the file was only named. */
  source: RunInput | undefined;
  /** The unclear answers in `input.consentYes`. */
  accepted?: readonly UnclearAnswer[];
}

export interface PlanRequest extends InputChoice {
  /** Apps to plan for. Ask for all the user can choose from: leaving some out again needs no new plan (`combineEstimates`). */
  apps: readonly App[];
  /** Where the result goes (absolute); absent: `proposeResult`. */
  out?: string;
  /** The job to continue, from `lastJob`; leave it out as soon as the user picks another file, sheet or column. */
  job?: Job;
  /** What the list looked like when the sheet and the columns were chosen. */
  source?: RunInput;
}

/** A plan together with the list it was made from (titles, sheet, consent facts, unusable cells, countries) and where its result goes. */
export interface CheckPlan extends Plan {
  input: ParsedInput;
  target: TargetFacts;
  /** What may not be where it was in `source`: let the user choose it again. */
  moved: ListPart | undefined;
  /** What the list looks like now. */
  source: RunInput | undefined;
}

/** A check that is not finished, with what it takes to go on. */
export interface Job {
  id: string;
  /** How the list was read, without the unclear answers that counted as a yes: `source` only recognises them (`acceptedBefore`). */
  input: InputChoice;
  /** What the list looked like then. */
  source: RunInput;
  /** Whether the list is still there, and whether it was changed since. */
  file: 'same' | 'changed' | 'missing';
  /** Rows the list had. */
  rows: number;
  /** The apps that have work left or could have. */
  apps: App[];
  /** Where the result went or was to go. */
  report: string;
  startedAt: number;
  /** When its last run ended; for an interrupted one, when it started. */
  at: number;
  /** The last run ended without a word (closed window, crash, power cut), so its result was not written. */
  interrupted: boolean;
  /** Lookups (one number on one app) without an answer, as the closing screen counts them; 0: only the result file is missing. */
  left: number;
}

/** One app in the settings. */
export interface AppSettingView {
  app: App;
  enabled: boolean;
  dailyCap: number;
  /** The cap a new installation starts with, and whether this one is above it, which makes a blocked account more likely. */
  standardCap: number;
  isAboveStandard: boolean;
  /** Accounts with a session. */
  accounts: number;
}

/** One person, with what is stored about them. */
export interface PersonFound {
  phone: PhoneNumber;
  /** The number as it may stand on the screen. */
  masked: string;
  stored: Traces;
}

export interface PersonErased extends EraseOutcome {
  /** The data folder is free of the number. */
  isErased: boolean;
  masked: string;
  /** Masks the number in a path or name of the outcome. */
  mask: (text: string) => string;
}

/** A trial file that can be used. */
export interface TrialFile extends TrialInput {
  /** The apps it has known answers for, with how many of them the app is asked about. */
  apps: { app: App; known: number; enabled: boolean; accounts: number }[];
}

/**
 * What the menu can ask and do besides running a command. Everything that changes something takes the run lock itself and
 * rejects while a check or a login runs in another window; `errorText` words every error.
 */
export interface HostData {
  /**
   * Every account with a session or a record, by app and then name. Throws when the config cannot be read. A database that
   * cannot be opened counts as empty here: this is asked on every visit of the home screen, and the commands explain it.
   */
  accountViews: () => AccountView[];
  /**
   * What a check would do. Takes no run lock, neither now nor while the user reads, so another window may start a run
   * meanwhile. Rejects with `PhoneColumnError` (`titles`, `choices`) or `SheetError` (`choices`) when a person has to
   * choose, and with any other error of the config, the file or the database.
   */
  plan: (request: PlanRequest) => Promise<CheckPlan>;
  /** What stands at `path` (absolute), for another place to save the result of `input`. */
  target: (path: string, choice: InputChoice, input: ParsedInput) => Promise<TargetFacts>;
  /** The newest job that is not finished; `undefined` when there is none. Rejects when the config cannot be read. */
  lastJob: () => Promise<Job | undefined>;
  /** The list at `path` as its last check read it; `undefined` when none is remembered. */
  lastList: (path: string) => KnownList | undefined;
  /** Give a job up: it is not offered again. Its answers and its line among the saved results stay. */
  dropJob: (id: string) => void;
  /** The sheets of a workbook with how many numbers each holds; none for a CSV. */
  sheets: (path: string) => Promise<SheetChoice[]>;
  /** The columns of a list with masked samples, for the phone and the consent column. Rejects with `SheetError` when the sheet has to be chosen first. */
  columns: (choice: Pick<InputChoice, 'path' | 'sheet'>) => Promise<ColumnChoices>;
  /** What is stored about the person with the number that was typed; `undefined` when that is no valid number. */
  findPerson: (number: string) => Promise<PersonFound | undefined>;
  /** Erase that person for good, then search the data folder. Can be repeated. */
  erasePerson: (phone: PhoneNumber, onStep?: (step: CleaningStep) => void) => Promise<PersonErased>;
  /** What is stored from more than `days` days ago. */
  findOlder: (days: number) => Promise<Traces>;
  purgeOlder: (days: number, onStep?: (step: CleaningStep) => void) => Promise<PurgeOutcome>;
  /** Remove a login from this computer, or the record of one that is gone. */
  removeAccount: (app: App, name: string) => Promise<RemovedAccount>;
  /** Every app as the config has it. For a cap the user is typing: `parseDailyCap` and `compareDailyCap`. */
  appSettings: () => AppSettingView[];
  saveAppSettings: (app: App, settings: AppSettings) => void;
  /** Read a trial file (CSV or workbook) before it is run. */
  readTrial: (choice: InputChoice) => Promise<TrialFile>;
  /** Write an empty trial file (`.xlsx` or `.csv`); never replaces a file. */
  writeTrialTemplate: (path: string, apps: readonly App[]) => void;
}

/** Where those answers come from. */
export interface DataSource {
  cwd: string;
  /** Fresh config read (bootstraps the app home like any command); throws on a broken config. */
  loadConfig: () => Config;
  /** Path of the config file. */
  configFile: () => string;
  /** Clock for account rests and plans (default: the real one). */
  now?: () => number;
  /**
   * Read from the results database without the run lock; `undefined` when there is none yet, throws when it cannot be opened.
   * Absent: the menu knows accounts by their session folders only.
   */
  readStore?: <T>(cfg: Config, read: (store: Store) => T) => T | undefined;
  /** Run `work` so that no install or uninstall overlaps it (default: just run it). */
  guarded?: <T>(work: () => T | Promise<T>) => Promise<T>;
  /** Open the database for a change; the caller holds the run lock (default: `Store.open`). */
  openStore?: (dataDir: string) => Store;
  /** Let `write` change the config file under the same protection (default: just let it). */
  writeConfig?: (write: (file: string) => void) => void;
}

/** Apps that have at least one logged-in account, each with its account names. */
export function loggedInApps(cfg: Config): Map<App, string[]> {
  const found = new Map<App, string[]>();
  for (const app of APPS) {
    const names = listAccountNames(cfg, app);
    if (names.length > 0) found.set(app, names);
  }
  return found;
}

/** How a remembered run read its list. */
export const choiceOf = (path: string, { column, sheet, consentColumn }: RunInput): InputChoice => ({
  path,
  column: String(column),
  ...(sheet === undefined ? {} : { sheet }),
  ...(consentColumn === undefined ? {} : { consentColumn: String(consentColumn) }),
});

/** The one place where the menu reads a phone list. */
export function readInput({ path, column, sheet, consentColumn, consentYes }: InputChoice, cfg: Config): Promise<ParsedInput> {
  // With the original rows, which the result repeats: the check then finds the workbook already read.
  return readPhoneFile(path, { column, sheet, consentColumn, consentYes, defaultRegion: cfg.defaultRegion, table: true });
}

function viewAccounts(cfg: Config, store: Store, now: number): AccountView[] {
  const recorded = store.listAccounts();
  return APPS.flatMap((app) => {
    const { dailyCap } = cfg.apps[app];
    const sessions = listAccountNames(cfg, app);
    const names = new Set([...sessions, ...recorded.filter((account) => account.app === app).map((account) => account.name)]);
    return [...names].sort().map((name): AccountView => {
      const account = refreshDay(store.getAccount(app, name), now);
      let state: AccountView['state'] = 'ready';
      if (!sessions.includes(name)) state = 'no_session';
      else if (account.disabledReason !== null) state = 'disabled';
      else if (account.cooldownUntil > now) state = 'resting';
      return {
        app,
        name,
        state,
        reason: state === 'disabled' ? terminalSafe(account.disabledReason ?? '', REASON_MAX) : undefined,
        restEndsAt: state === 'resting' ? account.cooldownUntil : undefined,
        usedToday: account.usedToday,
        dailyCap,
        roomToday: Math.max(0, dailyCap - account.usedToday),
        usageResetsAt: usageResetAt(account, now),
        avgBatchMs: account.avgBatchMs,
        lastBatchMs: account.lastBatchMs,
      };
    });
  });
}

/** What the job of `run` still has to do per app, looked up in the database: an interrupted run did not write it down. */
async function progressOf(run: RunEntry, choice: InputChoice, startedAt: number, cfg: Config, source: DataSource): Promise<RunEntry['progress']> {
  try {
    let input = await readInput(choice, cfg);
    const accepted = acceptedBefore(run.input, input.consent?.unclear ?? []);
    if (accepted.length > 0) input = await readInput({ ...choice, consentYes: formatConsentYes(accepted.map(({ text }) => text)) }, cfg);
    const numbers = numbersToCheck(input);
    const now = (source.now ?? Date.now)();
    return source.readStore?.(cfg, (store) => jobProgress(store, run.apps, numbers, { startedAt, maxAgeMs: cfg.maxAgeDays * DAY_MS, now })) ?? run.progress;
  } catch {
    // The list cannot be read the same way any more: the plan says so when the user goes on with the job.
    return run.progress;
  }
}

/** `lang`: the language the menu is in at that moment, for the name of the result and the titles of a trial file. */
export function hostData(source: DataSource, lang: () => Lang): HostData {
  const now = source.now ?? Date.now;
  const guarded = source.guarded ?? (async <T>(work: () => T | Promise<T>): Promise<T> => work());
  const openStore = source.openStore ?? Store.open;
  const hasAccount = (cfg: Config, app: App): boolean => listAccountNames(cfg, app).length > 0;
  /** Looking must not create the database. */
  const openToLook = (dataDir: string): Store => (existsSync(join(dataDir, 'checker.db')) ? openStore(dataDir) : new Store(':memory:'));
  const target = (path: string, choice: InputChoice, input: ParsedInput, cfg: Config): Promise<TargetFacts> =>
    describeTarget(path, { path: choice.path, input, dataDir: cfg.dataDir, defaultRegion: cfg.defaultRegion });
  /** What an interrupted job got done, so that the home screen reads its list only once. */
  let counted: { key: string; progress: RunEntry['progress'] } | undefined;

  return {
    accountViews: () => {
      const cfg = source.loadConfig();
      const read = (store: Store): AccountView[] => viewAccounts(cfg, store, now());
      let views: AccountView[] | undefined;
      try {
        views = source.readStore?.(cfg, read);
      } catch {
        // See `HostData.accountViews`.
      }
      return views ?? withEmptyStore(read);
    },
    plan: async ({ apps, out, job, source: was, ...choice }) => {
      const cfg = source.loadConfig();
      const input = await readInput(choice, cfg);
      const at = now();
      const looks = describeInput(choice.path, input, choice.consentYes);
      const continued = job ?? jobToContinue(openRunHistory(cfg.dataDir)?.list() ?? [], {
        csv: choice.path,
        input: looks,
        apps,
        maxAgeMs: cfg.maxAgeDays * DAY_MS,
        now: at,
      });
      const compute = (store: Store): Plan => planRun({ config: cfg, input, apps, store, now: at, maxAgeDays: cfg.maxAgeDays, startedAt: continued?.startedAt });
      const plan = source.readStore?.(cfg, compute) ?? withEmptyStore(compute);
      return {
        ...plan,
        input,
        target: await target(out ?? proposeResult(choice.path, lang(), source.cwd), choice, input, cfg),
        moved: was === undefined ? undefined : movedPart({ csv: choice.path, input: was }, input),
        source: looks,
      };
    },
    target: (path, choice, input) => target(path, choice, input, source.loadConfig()),
    lastJob: async () => {
      const cfg = source.loadConfig();
      const found = unfinishedRun(cfg.dataDir, (app) => hasAccount(cfg, app));
      if (found === undefined) return undefined;
      const { run, interrupted, apps } = found;
      const { id, startedAt, input: described } = run;
      if (id === undefined || startedAt === undefined || described === undefined) return undefined;
      const choice = choiceOf(run.csv, described);
      const file = inputState(run);
      let { progress } = run;
      if (interrupted && file === 'same') {
        const key = `${id} ${run.at}`;
        if (counted?.key !== key) counted = { key, progress: await progressOf(run, choice, startedAt, cfg, source) };
        progress = counted.progress;
      }
      const left = apps.reduce((sum, app) => {
        const { needed = 0, yes = 0, notFound = 0 } = progress?.[app] ?? {};
        return sum + needed - yes - notFound;
      }, 0);
      return { id, input: choice, source: described, file, rows: run.rows, apps, report: run.report, startedAt, at: run.at, interrupted, left };
    },
    lastList: (path) => {
      const run = openRunHistory(source.loadConfig().dataDir)?.list().find(({ csv }) => csv === path);
      return run?.input === undefined ? undefined : { input: choiceOf(path, run.input), source: run.input };
    },
    dropJob: (id) => {
      const history = openRunHistory(source.loadConfig().dataDir);
      const run = history?.list().find((entry) => entry.id === id);
      if (run !== undefined) history?.add({ ...run, state: 'finished' });
    },
    sheets: async (path) => listSheets(path, source.loadConfig().defaultRegion),
    columns: async ({ path, sheet }) => readColumns(path, { sheet, defaultRegion: source.loadConfig().defaultRegion }),
    findPerson: async (number) => {
      const { dataDir, defaultRegion } = source.loadConfig();
      const phone = normalizePhone(number, defaultRegion);
      if (phone === null) return undefined;
      return guarded(() => {
        ensureDataDirectory(dataDir);
        return { phone, masked: new NumberTrace(phone).masked, stored: findPerson(dataDir, phone, openToLook) };
      });
    },
    erasePerson: async (phone, onStep) => {
      const { dataDir } = source.loadConfig();
      const outcome = await guarded(() => erasePerson(dataDir, phone, { openStore, ...(onStep === undefined ? {} : { onStep }) }));
      const trace = new NumberTrace(phone);
      return { ...outcome, isErased: isErased(outcome), masked: trace.masked, mask: (text) => trace.mask(text) };
    },
    findOlder: async (days) => {
      const { dataDir } = source.loadConfig();
      return guarded(() => {
        ensureDataDirectory(dataDir);
        return findOlder(dataDir, now() - days * DAY_MS, openToLook);
      });
    },
    purgeOlder: async (days, onStep) => {
      const { dataDir } = source.loadConfig();
      return guarded(() => purgeOlder(dataDir, now() - days * DAY_MS, { openStore, ...(onStep === undefined ? {} : { onStep }) }));
    },
    removeAccount: async (app, name) => {
      const config = source.loadConfig();
      return guarded(async () => {
        ensureDataDirectory(config.dataDir);
        const lock = acquireRunLock(config.dataDir);
        try {
          const store = openStore(config.dataDir);
          try {
            return await removeAccount({ config, store, app, name, now: now() });
          } finally {
            store.close();
          }
        } finally {
          lock.release();
        }
      });
    },
    appSettings: () => {
      const cfg = source.loadConfig();
      return APPS.map((app): AppSettingView => {
        const { enabled, dailyCap } = cfg.apps[app];
        const { standard, above } = compareDailyCap(app, dailyCap);
        return { app, enabled, dailyCap, standardCap: standard, isAboveStandard: above, accounts: listAccountNames(cfg, app).length };
      });
    },
    saveAppSettings: (app, settings) => {
      const write = (file: string): void => saveAppSettings(file, app, settings);
      if (source.writeConfig === undefined) write(source.configFile());
      else source.writeConfig(write);
    },
    readTrial: async ({ path, ...choice }) => {
      const cfg = source.loadConfig();
      const trial = parseTrial(await readTrialTable(path, { ...choice, defaultRegion: cfg.defaultRegion }), cfg.defaultRegion, translator(lang()));
      const inScope = trialScope(trial);
      const apps = APPS.filter((app) => trial.people.some(({ expected }) => expected[app] !== undefined)).map((app) => ({
        app,
        known: trial.people.filter(({ phone }) => inScope(app, phone)).length,
        enabled: cfg.apps[app].enabled,
        accounts: listAccountNames(cfg, app).length,
      }));
      return { ...trial, apps };
    },
    writeTrialTemplate: (path, apps) => writeTrialTemplate(path, apps, translator(lang())),
  };
}
