import { listAccountNames, type Config } from '../config.ts';
import { readPhoneCsv, type ParsedInput, type ParseOptions } from '../csv.ts';
import { openRunHistory, type RunEntry } from '../history.ts';
import { planRun, withEmptyStore, type Plan } from '../plan.ts';
import { safeStat } from '../safe-stat.ts';
import { refreshDay, usageResetAt, type Store } from '../store.ts';
import { APPS, terminalSafe, type App } from '../types.ts';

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
export interface InputChoice extends Omit<ParseOptions, 'defaultRegion'> {
  /** Absolute path. */
  path: string;
}

export interface PlanRequest extends InputChoice {
  /** Apps to plan for. Ask for all the user can choose from: leaving some out again needs no new plan (`combineEstimates`). */
  apps: readonly App[];
  /** Absent: the config's. A job that is continued passes at least the days since it began, or it would never end. */
  maxAgeDays?: number;
  /** The list as an earlier plan of the same choice read it, so that the file is not read again. */
  parsed?: ParsedInput;
}

/** A plan together with the list it was made from (column titles, unusable cells, countries). */
export interface CheckPlan extends Plan {
  input: ParsedInput;
}

/** A check that left lookups without an answer, with what it takes to go on. */
export interface Job {
  input: InputChoice;
  /** Whether the list is still there, and whether it was changed after the run. */
  file: 'same' | 'changed' | 'missing';
  /** Rows the list had. */
  rows: number;
  apps: App[];
  report: string;
  /** When the run ended. */
  at: number;
  /** Lookups (one number on one app) without a fresh answer. */
  left: number;
}

/** What the menu can ask about the program's state. Only `run` changes anything. */
export interface HostData {
  /**
   * Every account with a session or a record, by app and then name. Throws when the config cannot be read. A database that
   * cannot be opened counts as empty here: this is asked on every visit of the home screen, and the commands explain it.
   */
  accountViews: () => AccountView[];
  /**
   * What a check would do. Takes no run lock, neither now nor while the user reads, so another window may start a run
   * meanwhile. Rejects with `PhoneColumnError` when the column has to be chosen, and with any other error of the config, the
   * file or the database; `errorText` words all of them.
   */
  plan: (request: PlanRequest) => Promise<CheckPlan>;
  /** The latest run that is not finished; `undefined` when there is none. Throws when the config cannot be read. */
  lastJob: () => Job | undefined;
}

/** Where those answers come from. */
export interface DataSource {
  /** Fresh config read (bootstraps the app home like any command); throws on a broken config. */
  loadConfig: () => Config;
  /** Clock for account rests and plans (default: the real one). */
  now?: () => number;
  /**
   * Read from the results database without the run lock; `undefined` when there is none yet, throws when it cannot be opened.
   * Absent: the menu knows accounts by their session folders only.
   */
  readStore?: <T>(cfg: Config, read: (store: Store) => T) => T | undefined;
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

/** The one place where the menu reads a phone list. */
export async function readInput({ path, ...options }: InputChoice, cfg: Config): Promise<ParsedInput> {
  return readPhoneCsv(path, { ...options, defaultRegion: cfg.defaultRegion });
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

/**
 * The newest of `runs` (newest first) that left work behind. For each app only the newest run of a list counts, so a job
 * that was finished later is not offered again. A run from before 0.4.0 has no counts and cannot be judged.
 */
function unfinishedJob(runs: readonly RunEntry[]): Job | undefined {
  const seen = new Set<string>();
  for (const { csv, column, counts, apps, rows, report, at } of runs) {
    if (column === undefined || counts === undefined) continue;
    let left = 0;
    for (const app of apps) {
      const key = JSON.stringify([csv, column, app]);
      if (seen.has(key)) continue;
      seen.add(key);
      left += (counts.apps[app]?.unknown ?? 0) + (counts.stale[app] ?? 0);
    }
    if (left === 0) continue;
    const stat = safeStat(csv);
    const file = stat?.isFile() !== true ? 'missing' : stat.mtimeMs > at ? 'changed' : 'same';
    return { input: { path: csv, column: String(column) }, file, rows, apps, report, at, left };
  }
  return undefined;
}

export function hostData(source: DataSource): HostData {
  const now = source.now ?? Date.now;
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
    plan: async ({ apps, maxAgeDays, parsed, ...choice }) => {
      const cfg = source.loadConfig();
      const input = parsed ?? (await readInput(choice, cfg));
      const compute = (store: Store): Plan => planRun({ config: cfg, input, apps, store, now: now(), maxAgeDays: maxAgeDays ?? cfg.maxAgeDays });
      return { ...(source.readStore?.(cfg, compute) ?? withEmptyStore(compute)), input };
    },
    lastJob: () => unfinishedJob(openRunHistory(source.loadConfig().dataDir)?.list() ?? []),
  };
}
