import { translator, type Lang, type Translator } from './i18n/index.ts';
import { APP_SCOPE } from './adapters/index.ts';
import type { AppConfig, Config } from './config.ts';
import type { AccountWork, AppWork } from './estimate.ts';
import type { AccountProgress, ProgressEvent } from './progress.ts';
import { carryUsage, refreshDay, roomResetAt, roomToday, settleUsage, type AccountState, type Store, type StoredResult } from './store.ts';
import { formatDuration, formatLocalTime } from './ui.ts';
import {
  AccountBanned,
  FailedPartway,
  LookupFailed,
  LookupStopped,
  RateLimited,
  redactPhones,
  terminalSafe,
  type Adapter,
  type App,
  type CheckStatus,
  type PhoneNumber,
  type Session,
} from './types.ts';

/** setTimeout cannot wait longer than a signed 32-bit millisecond count. */
const MAX_TIMER_MS = 2 ** 31 - 1;
/**
 * An account is dropped for the rest of the run after this many unexpected errors in a row, and also after this
 * many parked batches in a row without an answer in between: one bad number is the number's fault, three in a
 * row no longer are, and every one of them costs a lookup and a new connection.
 */
export const MAX_CONSECUTIVE_ERRORS = 3;
/**
 * A batch that keeps failing with an unexpected error although this run already got answers is
 * parked for the rest of the run after this many failures (its numbers stay `unknown`), even when
 * it is the last work left. The parking failure does not put the account on cooldown.
 */
export const MAX_BATCH_FAILURES = 2;
/** A session whose close() does not return this fast is abandoned: it must not keep a finished run from writing its report. */
export const CLOSE_TIMEOUT_MS = 30_000;
/**
 * Long waits look at the clock again this often. One long timer would fire late by however long the computer
 * slept, and would not notice that the clock was corrected.
 */
export const CLOCK_CHECK_MS = 60_000;

const MINUTE = 60_000;

interface CallLimit {
  /** Longest `Adapter.open` may take, in ms. */
  open: (options: Record<string, unknown>) => number;
  /** Longest `Session.check` may take for `count` numbers, in ms. */
  check: (options: Record<string, unknown>, count: number) => number;
}

const duration = (value: unknown, fallback: number): number => (typeof value === 'number' ? value : fallback);

/**
 * How long a call to an adapter may take before the scheduler gives up on it. A limit exists for calls that hang,
 * so each one is several times what a slow but working platform needs: giving up on a batch that was about to
 * answer wastes its share of the daily cap.
 */
const CALL_LIMITS: Record<App, CallLimit> = {
  // One request per number, one after another and 3 s apart, each ended after 30 s by the adapter.
  telegram: { open: () => 3 * MINUTE, check: (_options, count) => (2 + count) * MINUTE },
  // Opening waits `connectTimeoutMs` (one minute unless configured); a batch is one query, which Baileys ends after a minute.
  whatsapp: { open: (options) => duration(options.connectTimeoutMs, MINUTE) + 2 * MINUTE, check: () => 5 * MINUTE },
  // One request per number, one after another, without a limit of its own.
  zalo: { open: () => 3 * MINUTE, check: (_options, count) => (2 + count) * MINUTE },
  // Contacts are written, synced by the app and deleted again on a device. Opening may search every database of the
  // app. A batch gets its sync time (three minutes unless configured), the 9 s per number adb allows for writing
  // the contacts, and 20 minutes for the database copies and clean-ups around them (each bounded by adb).
  viber: {
    open: () => 15 * MINUTE,
    check: (options, count) => duration(options.syncTimeoutMs, 3 * MINUTE) + count * 9_000 + 20 * MINUTE,
  },
  // One request per number, one after another, each ended after 30 s by the adapter or its client.
  line: { open: () => 3 * MINUTE, check: (_options, count) => (2 + count) * MINUTE },
  threema: { open: () => 3 * MINUTE, check: (_options, count) => (2 + count) * MINUTE },
  // A few requests per batch whatever its size, each ended after 30 s by the adapter.
  matrix: { open: () => 3 * MINUTE, check: () => 5 * MINUTE },
};

/** The time limits for one app: `openMs` for opening a session, `checkMs` for a batch of `count` numbers. */
export function callLimits(app: App, config: Pick<AppConfig, 'options'>, count: number): { openMs: number; checkMs: number } {
  const limit = CALL_LIMITS[app];
  return { openMs: limit.open(config.options), checkMs: limit.check(config.options, count) };
}

/** Batches of one app that may be out at the same time. One Android device serves every Viber account, so Viber never runs two. */
export function maxParallelBatches(app: App, config: Pick<AppConfig, 'maxParallelAccounts'>): number {
  const requested = config.maxParallelAccounts;
  return app === 'viber' || !(requested >= 1) ? 1 : Math.floor(requested);
}

export type StopReason =
  /** Nothing left to check for this app. */
  | 'done'
  /** Ctrl-C / abort signal. */
  | 'aborted'
  /** No account directory, or every account is disabled/dropped. */
  | 'no_accounts'
  /** Every usable account is cooling down or at its daily cap and waiting was not allowed. */
  | 'blocked'
  /** The adapter module could not be loaded. */
  | 'adapter_error';

export interface AppRunSummary {
  app: App;
  /** Numbers that needed a check when the run started. */
  needed: number;
  /** Distinct numbers whose lookup was actually sent to the platform in this run (failed lookups included). */
  attempted: number;
  /** Numbers for which an account returned an answer (yes, not_found or unknown) in this run. */
  answered: number;
  /** Numbers newly observed as yes or not_found in this run. */
  conclusive: number;
  /** `needed - conclusive`: numbers that leave this run without a fresh yes/not_found (unknown, failed, not reached, kept stale). */
  inconclusive: number;
  /** Part of `inconclusive`: numbers that still show an older yes/not_found from before this run. */
  retainedStale: number;
  /** Numbers still without any answer when the run stopped. */
  remaining: number;
  /** Batches that failed with an unexpected error (or whose session would not open). */
  errors: number;
  /** Batches given up on for the rest of the run, and the numbers in them. */
  parkedBatches: number;
  parked: number;
  /** Why the run ended blocked: accounts resting after a rate limit / error and/or at their daily cap. */
  blockedBy: ('cooldown' | 'daily_cap')[];
  /** Earliest time (epoch ms) an account is usable again, when the run ended blocked. */
  resumeAt: number | undefined;
  stopped: StopReason;
  /** Every stored result of the app, updated as batches commit: the report reads this once. */
  results: Map<string, StoredResult>;
}

export interface SchedulerOptions {
  store: Store;
  config: Config;
  /** Unique valid numbers, in the order they should be checked. */
  numbers: PhoneNumber[];
  /** Apps to check. */
  apps: App[];
  /** yes/not_found results younger than this are reused. */
  maxAgeMs: number;
  /** Sleep through cooldowns and daily caps. When false, stop instead. Short pacing delays are always honoured. */
  wait: boolean;
  signal?: AbortSignal | undefined;
  /** Adapter factory — the test seam; production passes adapters/index.ts loadAdapter. */
  loadAdapter: (app: App) => Promise<Adapter>;
  /** Account names available for an app. */
  listAccounts: (app: App) => string[];
  accountDir: (app: App, name: string) => string;
  /** Overrides APP_SCOPE. */
  inScope?: (app: App, number: PhoneNumber) => boolean;
  now?: () => number;
  /** Resolves after `ms`, or early when `signal` aborts. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  random?: () => number;
  log?: (message: string) => void;
  /** Called with each app's progress after every change (start, each batch, every wait); never affects the run. */
  onProgress?: (event: ProgressEvent) => void;
  /** Milliseconds a session may take to close (default CLOSE_TIMEOUT_MS). */
  closeTimeoutMs?: number;
  /**
   * Timer behind the limits on open(), check() and close() (default: real time, because these are real calls even
   * when `now` and `sleep` are simulated). Same contract as `sleep`; tests pass a virtual clock.
   */
  callTimer?: (ms: number, signal: AbortSignal) => Promise<void>;
  /**
   * Where routine per-batch detail goes instead of `log` (the CLI routes it to the run log file while
   * the dashboard is on screen). Defaults to `log`, so other tiers keep seeing it.
   */
  logDetail?: (message: string) => void;
  /** Message lookup for run log lines and `describeRun` (default: English). */
  tr?: Translator;
  /** Language of the reasons an adapter gives for a throttled or disabled account (default: English). */
  lang?: Lang;
}

/**
 * Whether a stored result can be reused instead of checking again. The age must be non-negative: a
 * result stamped in the future (clock moved backwards) is never fresh, even with a max age of 0.
 * Neither is one an upgrade marked for a re-check.
 */
export function isFresh(result: StoredResult | undefined, now: number, maxAgeMs: number): boolean {
  if (!result || result.status === 'unknown' || result.needsRecheck === true) return false;
  const age = now - result.checkedAt;
  return age >= 0 && age < maxAgeMs;
}

export function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve();
  const { promise, resolve } = Promise.withResolvers<void>();
  const timer = setTimeout(() => {
    signal?.removeEventListener('abort', onAbort);
    resolve();
  }, Math.min(Math.max(ms, 0), MAX_TIMER_MS));
  function onAbort(): void {
    clearTimeout(timer);
    resolve();
  }
  signal?.addEventListener('abort', onAbort, { once: true });
  return promise;
}

interface Slot {
  session: Session | undefined;
  /** Settles when the account's last session is closed or given up on. */
  closing: Promise<void> | undefined;
  /** Unexpected errors in a row that count against the account. */
  consecutiveErrors: number;
  /** Batches parked in a row on this account, without an answer in between. */
  consecutiveParked: number;
  dropped: boolean;
  /** How long the account rested after its last throttle in this run (0 before the first): the next one is longer. */
  throttleRestMs: number;
  /** End of the rest the platform asked for (0: none). Any other cooldown is our own rest after an error. */
  limitedUntil: number;
  /** When a run that goes on waiting may try again after a wait no longer than a normal pause; the stored rest is longer. */
  shortRestUntil: number | undefined;
  /** Last account state as stored; the dispatcher keeps it current. */
  state: AccountState;
  /** True from handing a batch to this account until its outcome is dealt with. */
  busy: boolean;
  /** Wall time of the last batch that finished this run. */
  lastBatchMs: number | undefined;
  /** Numbers this account answered in this run, per status (for the per-account progress rows). */
  counts: Record<CheckStatus, number>;
}

/** A batch sent to an account's session, awaiting its outcome in `completions`. */
interface InFlight {
  slot: Slot;
  name: string;
  /** Numbers actually sent to the adapter. */
  batch: PhoneNumber[];
  /** The retry-queue entry this batch belongs to (its numbers may exceed `batch`: the tail was not sent yet). */
  retry: RetryBatch | undefined;
  dispatchedAt: number;
  /** True once the batch was charged and handed to Session.check; a session that would not open sent nothing. */
  checked: boolean;
  /** When Session.check was called: batch latency is measured from here, not from session opening. */
  checkStartedAt: number | undefined;
  finishedAt: number;
  failed: boolean;
  failure: unknown;
  /** What the store had noted about these numbers before this batch, for those that turn out not to have been asked. */
  notesBefore: Map<string, number>;
  /** `failure` came from our own database, not from the platform: it ends the run. */
  storeFailed: boolean;
  answers: Map<string, CheckStatus>;
  /** The run was interrupted, or the clock changed, before the batch was sent: it goes back to its queue uncharged. */
  unsent: boolean;
}

/** A batch that failed with an unexpected error or was throttled, waiting behind the fresh numbers for a retry. */
interface RetryBatch {
  numbers: PhoneNumber[];
  failures: number;
  /** Error cooldowns this batch's failures put on accounts, so parking it can lift them again. */
  cooldowns: { account: string; set: number; previous: number }[];
}

function isCheckStatus(value: unknown): value is CheckStatus {
  return value === 'yes' || value === 'not_found' || value === 'unknown';
}

/**
 * Text from an adapter for the screen, the run log and the database. A server can put anything in an error code,
 * escape sequences included. Phone numbers are masked last, so that none hides behind a character that is removed.
 */
function safeText(text: string): string {
  return redactPhones(terminalSafe(text, 500));
}

function describeError(error: unknown): string {
  return safeText(error instanceof Error ? error.message : String(error));
}

/**
 * Numbers that still need a check for one app: in scope and without a fresh yes/not_found. Least recently tried
 * first: never-tried numbers in input order, then the others by their last attempt, answered or not. In input order,
 * numbers that stay `unknown`, go stale, are always throttled or always rejected would use up every day's cap
 * before the rest of a long list is reached.
 */
export function selectPending(
  options: Pick<SchedulerOptions, 'store' | 'numbers' | 'maxAgeMs' | 'inScope'> & { stored?: Map<string, StoredResult> },
  app: App,
  now: number,
): PhoneNumber[] {
  const inScope = options.inScope ?? ((a: App, n: PhoneNumber) => APP_SCOPE[a](n));
  const stored = options.stored ?? options.store.allResults(app);
  const unanswered = options.store.unansweredSince(app);
  const failures = options.store.failedChecks(app);
  const pending: PhoneNumber[] = [];
  const tried: { number: PhoneNumber; at: number }[] = [];
  for (const number of options.numbers) {
    const result = stored.get(number.e164);
    if (!inScope(app, number) || isFresh(result, now, options.maxAgeMs)) continue;
    const at = unanswered.get(number.e164) ?? result?.checkedAt;
    if (at === undefined) pending.push(number);
    else tried.push({ number, at });
  }
  // Numbers of one batch share their time: those that failed least often come first among them.
  const failed = ({ number }: { number: PhoneNumber }): number => failures.get(number.e164) ?? 0;
  tried.sort((a, b) => a.at - b.at || failed(a) - failed(b));
  for (const { number } of tried) pending.push(number);
  return pending;
}

/**
 * Check every needed number for the selected apps. Apps run concurrently (they never share
 * accounts); within an app a dispatcher hands batches to accounts that are ready now, at most one
 * batch in flight per account and at most `maxParallelAccounts` in flight per app (default 1, the
 * historical serial behaviour). A batch is charged to the daily cap and paces its account before it
 * is sent, whatever becomes of it, so neither a failure nor a crash can hide a lookup.
 */
export async function runChecks(options: SchedulerOptions): Promise<AppRunSummary[]> {
  const log = options.log ?? (() => {});
  // One app failing unexpectedly (e.g. database error) stops the others gracefully.
  const stop = new AbortController();
  if (options.signal?.aborted) stop.abort();
  options.signal?.addEventListener('abort', () => stop.abort(), { once: true });
  const shared = { ...options, signal: stop.signal };

  const settled = await Promise.allSettled(
    options.apps.map(async (app): Promise<AppRunSummary> => {
      try {
        return await runApp(shared, app);
      } catch (error) {
        log(`${app}: ${(options.tr ?? translator())('schStoppedByError', { reason: describeError(error) })}`);
        stop.abort();
        throw error;
      }
    }),
  );
  const summaries: AppRunSummary[] = [];
  for (const result of settled) {
    if (result.status === 'rejected') throw result.reason;
    summaries.push(result.value);
  }
  return summaries;
}

async function runApp(options: SchedulerOptions, app: App): Promise<AppRunSummary> {
  const { store, config, signal } = options;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? defaultSleep;
  const callTimer = options.callTimer ?? defaultSleep;
  const random = options.random ?? Math.random;
  const log = (message: string) => (options.log ?? (() => {}))(`${app}: ${message}`);
  // Routine per-batch lines go to `logDetail` when the CLI shows the dashboard (it routes them to the
  // run log file); on every other tier they are ordinary log lines.
  const detail = (message: string) => (options.logDetail ?? options.log ?? (() => {}))(`${app}: ${message}`);
  const tr = options.tr ?? translator();
  const pacing = config.apps[app];

  // The app's results table is read once and shared by the pending selection and the stale-result
  // bookkeeping below; the same scan used to run three times per app per run.
  const storedBefore = options.store.allResults(app);
  const needed = selectPending({ ...options, stored: storedBefore }, app, now());
  // Numbers that already hold an older yes/not_found: if this run cannot refresh them, they keep it.
  const staleBefore = new Set(
    needed.filter((n) => storedBefore.get(n.e164)?.status !== undefined && storedBefore.get(n.e164)?.status !== 'unknown').map((n) => n.e164),
  );
  const summary: AppRunSummary = {
    app,
    needed: needed.length,
    attempted: 0,
    answered: 0,
    conclusive: 0,
    inconclusive: needed.length,
    retainedStale: staleBefore.size,
    remaining: needed.length,
    errors: 0,
    parkedBatches: 0,
    parked: 0,
    blockedBy: [],
    resumeAt: undefined,
    stopped: 'done',
    results: storedBefore,
  };
  if (needed.length === 0) return summary;
  const attempted = new Set<string>();
  const refreshed = new Set<string>();

  const names = options.listAccounts(app);
  if (names.length === 0) {
    log(tr('schNoAccounts', { numbers: needed.length, app }));
    summary.stopped = 'no_accounts';
    return summary;
  }

  let adapter: Adapter;
  try {
    adapter = await options.loadAdapter(app);
  } catch (error) {
    log(describeError(error));
    summary.stopped = 'adapter_error';
    return summary;
  }

  const slots = new Map<string, Slot>(
    names.map((name) => {
      const t = now();
      const stored = store.getAccount(app, name);
      const state = settleUsage(stored, pacing.batchSize, t);
      if (stored.batchOut === true) store.saveAccount(state);
      const slot: Slot = {
        session: undefined,
        closing: undefined,
        consecutiveErrors: 0,
        consecutiveParked: 0,
        dropped: false,
        throttleRestMs: 0,
        // The store does not say why an account rests, but no error rest is longer than `errorCooldownMs`.
        limitedUntil: state.cooldownUntil - t > pacing.errorCooldownMs ? state.cooldownUntil : 0,
        shortRestUntil: undefined,
        state,
        busy: false,
        lastBatchMs: undefined,
        counts: { yes: 0, not_found: 0, unknown: 0 },
      };
      return [name, slot];
    }),
  );
  detail(tr('schToCheck', { numbers: needed.length, accounts: names.length }));

  // Batches that failed with an unexpected error, or were throttled, wait here (behind all fresh numbers) for a retry.
  const retries: RetryBatch[] = [];
  // Numbers whose batch failed in an earlier run and were never answered since ("suspects") are sent one by one:
  // the healthy neighbours of a number the platform keeps rejecting are answered and only it stays unknown; one
  // more failure in a run that works parks it at once. They take their turn by last attempt like every other
  // number, behind the never-tried ones, so neither they nor the numbers around them wait for ever. Everything
  // before the first suspect is `pending`; from there on the order is kept in entries of the retry queue.
  const failedBefore = store.failedChecks(app);
  const firstSuspect = needed.findIndex((n) => failedBefore.has(n.e164));
  const pending = firstSuspect < 0 ? needed : needed.slice(0, firstSuspect);
  if (firstSuspect >= 0) {
    let group: PhoneNumber[] = [];
    let suspects = 0;
    for (const n of needed.slice(firstSuspect)) {
      if (failedBefore.has(n.e164)) {
        suspects += 1;
        retries.push({ numbers: [n], failures: MAX_BATCH_FAILURES - 1, cooldowns: [] });
        continue;
      }
      // Full batches of the others: each one stands where its oldest number does.
      if (group.length === 0 || group.length >= pacing.batchSize) {
        group = [];
        retries.push({ numbers: group, failures: 0, cooldowns: [] });
      }
      group.push(n);
    }
    detail(tr('schFailedBefore', { count: suspects }));
  }

  let successes = 0;
  let quarantined = 0;
  /** Batches handed to a session and not yet committed: their numbers are off the queues but still unanswered. */
  const jobs = new Set<InFlight>();
  /** Batches whose session call returned (or failed), waiting to be committed by the dispatcher. */
  const completions: InFlight[] = [];
  const queued = () => {
    let total = pending.length;
    for (const entry of retries) total += entry.numbers.length;
    for (const job of jobs) total += job.retry === undefined ? job.batch.length : job.retry.numbers.length;
    return total;
  };
  const accountRows = (): AccountProgress[] => {
    const t = now();
    const idle = queued() === 0;
    const rows: AccountProgress[] = [];
    for (const [name, slot] of slots) {
      const state = refreshDay(slot.state, t);
      const row: AccountProgress = {
        account: name,
        state: 'waiting',
        roomToday: Math.max(0, roomToday(state, t, pacing.dailyCap)),
        counts: { ...slot.counts },
        done: slot.counts.yes + slot.counts.not_found + slot.counts.unknown,
      };
      if (slot.lastBatchMs !== undefined) row.lastBatchMs = slot.lastBatchMs;
      const resting = state.cooldownUntil === slot.limitedUntil ? 'limit' : 'error';
      if (slot.dropped || state.disabledReason !== null) {
        row.state = 'disabled';
        row.roomToday = 0;
      } else if (slot.busy) {
        row.state = 'working';
      } else if (idle) {
        row.state = 'done';
      } else if (row.roomToday === 0) {
        const resetAt = roomResetAt(state, t, pacing.dailyCap);
        row.state = 'cooldown';
        row.waitingUntil = Math.max(state.cooldownUntil, resetAt);
        row.waitingFor = state.cooldownUntil > resetAt ? resting : 'daily_cap';
      } else if (state.cooldownUntil > t) {
        row.state = 'cooldown';
        row.waitingUntil = state.cooldownUntil;
        row.waitingFor = resting;
      } else if (state.nextAllowedAt > t) {
        row.waitingUntil = state.nextAllowedAt;
        row.waitingFor = 'pacing';
      }
      rows.push(row);
    }
    return rows;
  };
  const { batchSize, dailyCap, minIntervalMs, jitterMs, maxParallelAccounts } = pacing;
  /** What is left, as plain data for the estimator. The app's options stay out of it: they can hold API secrets. */
  const workLeft = (): AppWork => {
    let together = pending.length;
    let alone = 0;
    for (const { numbers } of retries) {
      if (numbers.length === 1) alone += 1;
      else together += numbers.length;
    }
    const running = new Map<Slot, AccountWork['running']>();
    for (const job of jobs) {
      running.set(job.slot, { count: job.batch.length, startedAt: job.checkStartedAt });
      if (job.retry !== undefined) together += job.retry.numbers.length - job.batch.length;
    }
    const accounts: AccountWork[] = [];
    for (const slot of slots.values()) {
      if (!slot.dropped) accounts.push({ state: slot.state, sessionOpen: slot.session !== undefined, running: running.get(slot) });
    }
    return { app, pacing: { batchSize, dailyCap, minIntervalMs, jitterMs, maxParallelAccounts }, together, alone, accounts };
  };
  /** When the batches that are out are over at the latest, each by its own time limit. */
  const batchesEndBy = (): number | undefined => {
    let latest: number | undefined;
    for (const { batch, checkStartedAt, dispatchedAt } of jobs) {
      const { openMs, checkMs } = callLimits(app, pacing, batch.length);
      latest = Math.max(latest ?? 0, checkStartedAt === undefined ? dispatchedAt + openMs : checkStartedAt + checkMs);
    }
    return latest;
  };
  const progress = (waiting?: ProgressEvent['waiting']): void => {
    if (options.onProgress === undefined) return;
    const endBy = batchesEndBy();
    options.onProgress({
      app,
      needed: summary.needed,
      remaining: queued() + quarantined,
      ...(waiting === undefined ? {} : { waiting }),
      accounts: accountRows(),
      work: workLeft(),
      waitsWhenBlocked: options.wait,
      ...(endBy === undefined ? {} : { batchesEndBy: endBy }),
    });
  };
  progress();

  /** `work`, or an error saying `message` once `ms` passed. Whatever `work` does after that is ignored. */
  const within = async <T>(work: Promise<T>, ms: number, message: string): Promise<T> => {
    const timer = new AbortController();
    try {
      return await Promise.race([
        work,
        callTimer(ms, timer.signal).then((): never => {
          throw new Error(message);
        }),
      ]);
    } finally {
      timer.abort();
    }
  };

  const closeSession = async (name: string, session: Session | undefined): Promise<void> => {
    if (session === undefined) return;
    const limit = options.closeTimeoutMs ?? CLOSE_TIMEOUT_MS;
    try {
      await within(session.close(), limit, `did not close within ${limit} ms; abandoned`);
    } catch (error) {
      log(tr('schCloseError', { account: name, reason: describeError(error) }));
    }
  };

  const openSession = async (name: string): Promise<Session> => {
    // Two sessions of one account at once can cost it its login.
    await slots.get(name)?.closing;
    const { openMs } = callLimits(app, pacing, 0);
    const opening = adapter.open({
      app,
      account: name,
      accountDir: options.accountDir(app, name),
      pacing,
      options: pacing.options,
      log: (message) => log(`${name}: ${safeText(message)}`),
      lang: options.lang,
    });
    try {
      return await within(opening, openMs, `the session did not open within ${formatDuration(openMs, translator())}`);
    } catch (error) {
      // A session that still opens after its limit is nobody's: close it instead of leaving it connected.
      void opening.then((session) => closeSession(name, session), () => {});
      throw error;
    }
  };

  /** The pause between two batches of an account. */
  const pause = (): number => pacing.minIntervalMs + Math.floor(random() * pacing.jitterMs);

  /** The account as stored, as of `t`: usage of a past day no longer counts, and an impossible pause is cut back. */
  const currentState = (name: string, t: number): AccountState => {
    const state = refreshDay(store.getAccount(app, name), t);
    const latest = t + pacing.minIntervalMs + pacing.jitterMs;
    if (state.nextAllowedAt <= latest) return state;
    // Only a wrong clock (or a longer interval, since shortened) wrote this. The cut is stored: computed anew on
    // every look, it would keep moving ahead of the clock.
    const cut = { ...state, nextAllowedAt: latest };
    store.saveAccount(cut);
    return cut;
  };

  /** The stored state as this run acts on it: with the short rest instead of the full one. */
  const asRested = (slot: Slot, state: AccountState): AccountState =>
    slot.shortRestUntil === undefined ? state : { ...state, cooldownUntil: slot.shortRestUntil };

  /** When an account that is not disabled can be asked next, as the next run will see it. */
  const nextRunAt = ({ dropped }: Slot, state: AccountState, t: number): number => {
    if (dropped || state.disabledReason !== null) return Infinity;
    const wake = Math.max(state.cooldownUntil, state.nextAllowedAt);
    return roomToday(state, t, pacing.dailyCap) <= 0 ? Math.max(wake, roomResetAt(state, t, pacing.dailyCap)) : wake;
  };

  // Dispatcher: at most one batch in flight per account and `maxParallel` per app. A worker writes
  // only its own account's charge, right before it sends its batch; otherwise it fills its own job and
  // pushes it to `completions`. The queues and every outcome are handled by this coroutine alone, so
  // each change happens synchronously between awaits and one Store connection is enough.
  const maxParallel = maxParallelBatches(app, pacing);
  let onArrival: (() => void) | undefined;

  /**
   * Resolves when a batch returned, the run was aborted, or the clock reached `until` (when given). Also when
   * the clock went backwards: `until` was then computed from a time that no longer holds.
   */
  const wait = async (until?: number): Promise<void> => {
    const woken = Promise.withResolvers<void>();
    const timer = new AbortController();
    const onAbort = () => woken.resolve();
    onArrival = woken.resolve;
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      let last = now();
      while (completions.length === 0 && !signal?.aborted) {
        if (until === undefined) {
          await woken.promise;
          continue;
        }
        const t = now();
        if (t >= until || t < last) return;
        last = t;
        await Promise.race([woken.promise, sleep(Math.min(until - t, CLOCK_CHECK_MS), timer.signal)]);
      }
    } finally {
      onArrival = undefined;
      signal?.removeEventListener('abort', onAbort);
      timer.abort();
    }
  };

  /**
   * Store the whole batch as used and sent, and the earliest next start, before anything is sent. The platform counts a
   * lookup when it arrives, so a crash or a force-quit in the middle must not leave it uncounted here. Opening the
   * session can take minutes: when the clock went back to an earlier day in between, the batch goes back unsent.
   */
  const charge = (job: InFlight): void => {
    const t = now();
    const state = refreshDay(store.getAccount(app, job.name), t);
    if (roomToday(state, t, pacing.dailyCap) < job.batch.length) {
      job.unsent = true;
      return;
    }
    const next = {
      ...state,
      usedToday: state.usedToday + job.batch.length,
      nextAllowedAt: t + pacing.minIntervalMs,
      batchOut: true,
    };
    try {
      const sent = job.batch.map((n) => n.e164);
      job.notesBefore = store.sentNotes(app, sent);
      store.transaction(() => {
        store.saveAccount(next);
        store.recordSent(app, sent, t);
      });
    } catch (error) {
      job.storeFailed = true;
      throw error;
    }
    // After a short rest the full one stays stored until this batch is back: a program that is killed meanwhile must not lose it.
    job.slot.state = asRested(job.slot, next);
    job.checked = true;
    job.checkStartedAt = t;
  };

  const runJob = async (job: InFlight): Promise<void> => {
    const { slot, name, batch } = job;
    try {
      const wasOpen = slot.session !== undefined;
      const session = (slot.session ??= await openSession(name));
      // Ctrl-C while the session was opening: the batch goes back unsent.
      if (signal?.aborted) job.unsent = true;
      else charge(job);
      if (job.checked) {
        // The last report said that the session was opening, which has another time limit.
        if (!wasOpen) progress();
        const { checkMs } = callLimits(app, pacing, batch.length);
        const result = await within(session.check(batch, signal), checkMs, `no answer within ${formatDuration(checkMs, translator())}`);
        if (!(result instanceof Map)) throw new TypeError('the adapter returned no result map');
        job.answers = result;
      }
    } catch (error) {
      // `failed` rather than `failure !== undefined`: a rejected promise may carry no reason at all.
      job.failed = true;
      job.failure = error;
    }
    job.finishedAt = now();
    completions.push(job);
    onArrival?.();
  };

  /** Take the next batch, at most `room` numbers, off the queues and start it on the account. */
  const dispatch = (name: string, slot: Slot, room: number): void => {
    const retry = pending.length === 0 ? retries.shift() : undefined;
    const size = Math.min(pacing.batchSize, room);
    const batch = retry === undefined ? pending.splice(0, size) : retry.numbers.slice(0, size);
    const job: InFlight = {
      slot,
      name,
      batch,
      retry,
      dispatchedAt: now(),
      checked: false,
      checkStartedAt: undefined,
      finishedAt: 0,
      failed: false,
      failure: undefined,
      notesBefore: new Map(),
      storeFailed: false,
      unsent: false,
      answers: new Map(),
    };
    slot.busy = true;
    jobs.add(job);
    void runJob(job);
  };

  /** Put numbers that were not asked back in front of the queue their batch came from, with its earlier failures. */
  const requeue = ({ retry }: InFlight, numbers: PhoneNumber[]): void => {
    if (numbers.length === 0) return;
    if (retry === undefined) pending.unshift(...numbers);
    else retries.unshift({ ...retry, numbers });
  };

  /** Commit one finished batch: store the outcome, requeue what was not answered, close a session that failed. */
  const complete = async (job: InFlight): Promise<void> => {
    if (job.storeFailed) throw job.failure;
    const { slot, name, batch, retry } = job;
    jobs.delete(job);
    slot.busy = false;
    // Everything the batch was taken from: of a retry-queue entry the tail may not have been sent.
    const taken = retry?.numbers ?? batch;
    if (job.unsent) {
      requeue(job, taken);
      progress();
      return;
    }
    const finished = job.finishedAt;
    const wanted = new Set(batch.map((n) => n.e164));
    let answers = job.answers;
    // Re-read: another completion may have lifted this account's cooldown while the batch ran. The batch was
    // charged when it was sent. Whatever its outcome, the pause before the next one counts from here; a session
    // that would not open pauses the account too, so it is not opened again and again.
    let base = store.getAccount(app, name);
    // Asked again after a short rest: from here on what became of this batch decides how long the account rests.
    const askedNobody = job.failure instanceof LookupStopped && job.failure.partial.size === 0;
    if (job.checked && !askedNobody && slot.shortRestUntil !== undefined) {
      base = { ...base, cooldownUntil: slot.shortRestUntil };
      slot.shortRestUntil = undefined;
    }
    const rest = pause();
    const next: AccountState = {
      ...(job.checked ? carryUsage(base, batch.length, finished) : base),
      nextAllowedAt: finished + rest,
      batchOut: false,
    };
    const lifted: AccountState[] = [];
    let failedNumbers: string[] = [];
    // Numbers of a batch that ended part-way and never left. They stay as if this batch had not been tried; only the
    // daily cap keeps counting them, which errs on the careful side.
    let unasked = new Set<string>();

    if (!job.failed) {
      // Numbers the adapter did not answer for are unknown; they are retried on the next run.
      const filled = new Map<string, CheckStatus>();
      for (const n of batch) {
        const value = answers.get(n.e164);
        filled.set(n.e164, isCheckStatus(value) ? value : 'unknown');
      }
      answers = filled;
      // Never negative, which marks a batch that is out: the clock can be set back meanwhile.
      const took = Math.max(0, finished - (job.checkStartedAt ?? finished));
      slot.lastBatchMs = took;
      next.lastBatchMs = took;
      next.avgBatchMs = ((base.avgBatchMs ?? 0) * base.batchesDone + took) / (base.batchesDone + 1);
      next.batchesDone = base.batchesDone + 1;
    } else {
      const { failure } = job;
      answers = new Map();
      if (failure instanceof RateLimited || failure instanceof AccountBanned || failure instanceof LookupFailed) {
        for (const [e164, status] of failure.partial) {
          if (wanted.has(e164) && isCheckStatus(status)) answers.set(e164, status);
        }
        unasked = new Set(failure.unasked.filter((e164) => wanted.has(e164) && !answers.has(e164)));
      }
    }
    // An answer proves that the account and the platform work, also when the batch ended with an error after it.
    if (answers.size > 0) {
      successes += 1;
      slot.consecutiveErrors = 0;
      slot.consecutiveParked = 0;
    }
    // What was asked in vain, and what still waits for its turn.
    const failed = job.checked ? batch.filter((n) => !answers.has(n.e164) && !unasked.has(n.e164)) : [];
    const waiting = taken.filter((n) => !answers.has(n.e164) && !failed.includes(n));

    if (job.failed) {
      const { failure } = job;
      if (failure instanceof LookupStopped) {
        // Nothing went wrong, so neither the numbers nor the account are blamed.
      } else if (failure instanceof RateLimited) {
        const { retryAfterMs } = failure;
        const named = retryAfterMs !== undefined && Number.isFinite(retryAfterMs) && retryAfterMs > 0 ? retryAfterMs : pacing.rateLimitCooldownMs;
        // Never sooner than the normal pause, and at least twice as long as after the last throttle of this run,
        // up to the configured cooldown: being throttled again means the last rest was too short.
        const short = Math.max(named, rest, Math.min(2 * slot.throttleRestMs, pacing.rateLimitCooldownMs));
        // The configured cooldown is the shortest rest after a throttle. A wait no longer than the normal pause belongs to the
        // platform's pacing, so a run that goes on may try again after it: it remembers the throttle and rests longer after
        // the next one. The store always has the full rest, because the next run knows nothing of this one.
        const full = failure instanceof FailedPartway ? short : Math.max(short, pacing.rateLimitCooldownMs);
        const isPacing = options.wait && named <= rest;
        slot.throttleRestMs = isPacing ? short : full;
        next.cooldownUntil = finished + full;
        slot.shortRestUntil = slot.throttleRestMs < full ? finished + slot.throttleRestMs : undefined;
        slot.limitedUntil = finished + slot.throttleRestMs;
        log(tr('schRateLimited', { account: name, time: formatLocalTime(slot.limitedUntil, tr, finished) }));
      } else if (failure instanceof AccountBanned) {
        next.disabledReason = describeError(failure);
        log(tr('schBanned', { account: name, reason: next.disabledReason ?? '', app }));
      } else {
        // Only a failed lookup says something about its numbers. A session that would not open is the account's
        // problem alone.
        let entry: RetryBatch | undefined;
        if (failed.length > 0) {
          failedNumbers = failed.map((n) => n.e164);
          entry = { numbers: failed, failures: (retry?.failures ?? 0) + 1, cooldowns: [...(retry?.cooldowns ?? [])] };
        }
        // The same batch failing repeatedly although this run already got answers points at the
        // batch (e.g. one number the platform rejects), not at the account: park it so later
        // numbers still run, even when it is the last work left. Without any success yet the
        // failure is indistinguishable from an outage, so the account-level handling applies.
        const park = entry !== undefined && entry.failures >= MAX_BATCH_FAILURES && successes > 0;
        const inARow = park ? (slot.consecutiveParked += 1) : (slot.consecutiveErrors += 1);
        summary.errors += 1;
        log(tr('schBatchError', { account: name, errors: inARow, max: MAX_CONSECUTIVE_ERRORS, reason: describeError(failure) }));
        if (entry !== undefined && park) {
          quarantined += entry.numbers.length;
          summary.parkedBatches += 1;
          // The cooldowns this batch's earlier failures caused blamed the accounts for it: lift them.
          for (const cooled of entry.cooldowns) {
            if (cooled.account === name) {
              if (next.cooldownUntil === cooled.set) next.cooldownUntil = cooled.previous;
            } else {
              const state = store.getAccount(app, cooled.account);
              if (state.cooldownUntil === cooled.set) lifted.push({ ...state, cooldownUntil: cooled.previous });
            }
          }
          log(tr('schParked', { count: entry.numbers.length, failures: entry.failures }));
        } else {
          if (entry !== undefined) {
            retries.push(entry);
            entry.cooldowns.push({ account: name, set: finished + pacing.errorCooldownMs, previous: next.cooldownUntil });
          }
          const until = finished + pacing.errorCooldownMs;
          // A session that did not open after a short rest: nothing was sent, so the next run still takes the full one.
          next.cooldownUntil = slot.shortRestUntil === undefined ? until : Math.max(next.cooldownUntil, until);
          if (slot.shortRestUntil !== undefined) slot.shortRestUntil = until;
        }
        if (inARow >= MAX_CONSECUTIVE_ERRORS) {
          slot.dropped = true;
          log(tr('schDropped', { account: name }));
        }
      }
    }
    if (job.checked) {
      for (const e164 of wanted) if (!unasked.has(e164)) attempted.add(e164);
    }

    store.transaction(() => {
      if (failedNumbers.length > 0) store.recordFailedChecks(app, failedNumbers, finished);
      if (unasked.size > 0) store.restoreSent(app, unasked, job.notesBefore);
      store.saveResults(app, answers, finished);
      store.saveAccount(next);
      for (const state of lifted) store.saveAccount(state);
    });
    slot.state = asRested(slot, next);
    // Mirror the store's upsert rule (an unknown never replaces a yes/not_found) so the report can reuse this map.
    for (const [e164, status] of answers) {
      const current = summary.results.get(e164);
      if (current === undefined || status !== 'unknown' || current.status === 'unknown') {
        summary.results.set(e164, { status, checkedAt: finished });
      }
    }
    // Numbers that still wait for their turn go before the one that was throttled: if it is that number the platform
    // always throttles, a run that waits for days must still get to all others, failed batches included.
    if (job.failure instanceof RateLimited && failed.length > 0) {
      retries.push({ numbers: failed, failures: retry?.failures ?? 0, cooldowns: retry?.cooldowns ?? [] });
    }
    requeue(job, job.failure instanceof AccountBanned ? taken.filter((n) => !answers.has(n.e164)) : waiting);
    summary.answered += answers.size;
    for (const [e164, status] of answers) {
      if (status !== 'unknown') refreshed.add(e164);
      slot.counts[status] += 1;
    }
    if (answers.size > 0) detail(tr('schChecked', { account: name, count: answers.size, left: queued() }));
    progress();
    // Last, because closing can take a while: a force-quit in the meantime finds everything above stored. For the same
    // reason it is not waited for while other batches are out: nothing they answer is stored before this returns.
    if (job.failed) {
      slot.closing = closeSession(name, slot.session);
      slot.session = undefined;
      if (jobs.size === 0) await slot.closing;
    }
  };

  /**
   * After an interrupt: let the batches in flight return and commit. Each one is waited for up to its own time limit,
   * because cutting it off would lose the answers it already has. (A second Ctrl-C force-quits.)
   */
  const drain = async (): Promise<void> => {
    while (jobs.size > 0) {
      if (completions.length === 0) {
        const woken = Promise.withResolvers<void>();
        onArrival = woken.resolve;
        await woken.promise;
        onArrival = undefined;
      }
      while (completions.length > 0) await complete(completions.shift() as InFlight);
    }
  };

  try {
    for (;;) {
      while (completions.length > 0) await complete(completions.shift() as InFlight);
      if (queued() === 0) break;
      if (signal?.aborted) {
        summary.stopped = 'aborted';
        await drain();
        break;
      }
      // Nothing to hand out right now: every worker slot is busy, or what is left is in flight.
      if (jobs.size >= maxParallel || (pending.length === 0 && retries.length === 0)) {
        await wait();
        continue;
      }
      const t = now();

      // Classify accounts: ready now, waiting out the pacing interval, or blocked (cooldown / cap).
      const ready: { name: string; slot: Slot; state: AccountState; room: number }[] = [];
      let intervalWake = Infinity;
      let blockedWake = Infinity;
      let usable = 0;
      let capped = false;
      let cooling = false;
      for (const [name, slot] of slots) {
        if (slot.dropped) continue;
        const state = asRested(slot, currentState(name, t));
        slot.state = state;
        if (state.disabledReason !== null) continue;
        usable += 1;
        // One batch at a time per account: pacing starts when its batch returns.
        if (slot.busy) continue;
        const room = roomToday(state, t, pacing.dailyCap);
        if (room <= 0) {
          capped = true;
          blockedWake = Math.min(blockedWake, Math.max(state.cooldownUntil, roomResetAt(state, t, pacing.dailyCap)));
        } else if (state.cooldownUntil > t) {
          cooling = true;
          blockedWake = Math.min(blockedWake, Math.max(state.cooldownUntil, state.nextAllowedAt));
        } else if (state.nextAllowedAt > t) {
          intervalWake = Math.min(intervalWake, state.nextAllowedAt);
        } else {
          ready.push({ name, slot, state, room });
        }
      }

      if (usable === 0) {
        log(tr('schNoUsable', { count: queued() + quarantined }));
        summary.stopped = 'no_accounts';
        summary.blockedBy = [];
        summary.resumeAt = undefined;
        // The account rows were last reported before their state was known: show them as disabled.
        progress();
        break;
      }

      if (ready.length === 0) {
        if (jobs.size > 0) {
          // Others are still working: wake for the next account that becomes ready, or for a returning batch.
          const wake = Math.min(intervalWake, options.wait ? blockedWake : Infinity);
          await wait(Number.isFinite(wake) ? wake : undefined);
          continue;
        }
        if (intervalWake !== Infinity) {
          progress({ until: intervalWake, kind: 'pacing' });
          await wait(intervalWake);
          progress();
          continue;
        }
        const blockedBy: AppRunSummary['blockedBy'] = [];
        if (cooling) blockedBy.push('cooldown');
        if (capped) blockedBy.push('daily_cap');
        summary.blockedBy = blockedBy;
        summary.resumeAt = blockedWake;
        if (!options.wait) {
          log(tr('schAllBlockedNowait', { count: queued() }));
          summary.stopped = 'blocked';
          break;
        }
        log(tr('schAllResting', { time: formatLocalTime(blockedWake, tr, t), count: queued() }));
        progress({ until: blockedWake, kind: 'cooldown' });
        await wait(blockedWake);
        progress();
        continue;
      }
      summary.blockedBy = [];
      summary.resumeAt = undefined;

      // Least-used account first; hand out batches until the app's worker limit or the queue is exhausted.
      ready.sort((a, b) => a.state.usedToday - b.state.usedToday || a.name.localeCompare(b.name));
      for (const candidate of ready) {
        if (jobs.size >= maxParallel || (pending.length === 0 && retries.length === 0)) break;
        dispatch(candidate.name, candidate.slot, candidate.room);
      }
      progress();
    }
  } finally {
    for (const [name, slot] of slots) {
      await slot.closing;
      await closeSession(name, slot.session);
    }
  }

  // Stopped during a short rest, or while a session opened after one: the time to go on is that of the next run, which
  // takes the full rest.
  if ((summary.resumeAt !== undefined || summary.stopped === 'aborted') && [...slots.values()].some((slot) => slot.shortRestUntil !== undefined)) {
    const t = now();
    const at = Math.min(...[...slots].map(([name, slot]) => nextRunAt(slot, refreshDay(store.getAccount(app, name), t), t)));
    if (summary.resumeAt !== undefined || at > t) summary.resumeAt = at;
  }
  summary.remaining = queued() + quarantined;
  summary.attempted = attempted.size;
  summary.conclusive = refreshed.size;
  summary.inconclusive = summary.needed - refreshed.size;
  summary.retainedStale = [...staleBefore].filter((e164) => !refreshed.has(e164)).length;
  summary.parked = quarantined;
  return summary;
}

const STOP_LABEL_KEYS = {
  done: 'runStopDone',
  aborted: 'runStopAborted',
  no_accounts: 'runStopNoAccounts',
  blocked: 'runStopBlocked',
  adapter_error: 'runStopAdapterError',
} as const;

export interface RunDescription {
  /** One line per app: attempted / conclusive / inconclusive counts. Never says `done` for inconclusive work. */
  lines: string[];
  /** True iff some number leaves the run without a fresh yes/not_found (sum of `inconclusive` > 0). */
  incomplete: boolean;
  /** Conspicuous multi-line banner; empty when the run is complete. */
  banner: string[];
  /** Earliest time (epoch ms) some blocked app can continue, when known. */
  resumeAt: number | undefined;
}

/** Why one app's run left work inconclusive (empty when it did not). */
function incompleteReasons(s: AppRunSummary, tr: Translator): string[] {
  if (s.inconclusive === 0) return [];
  const reasons: string[] = [];
  if (s.stopped === 'no_accounts') reasons.push(tr('runReasonNoAccounts', { app: s.app }));
  if (s.stopped === 'adapter_error') reasons.push(tr('runReasonAdapterError', { app: s.app }));
  if (s.stopped === 'aborted') reasons.push(tr('runReasonAborted'));
  if (s.blockedBy.includes('cooldown')) reasons.push(tr('runReasonCooldown'));
  if (s.blockedBy.includes('daily_cap')) reasons.push(tr('runReasonDailyCap'));
  if (s.errors > 0) reasons.push(tr('runReasonErrors', { count: s.errors }));
  if (s.parkedBatches > 0) reasons.push(tr('runReasonParked', { batches: s.parkedBatches, numbers: s.parked }));
  const unknown = s.answered - s.conclusive;
  if (unknown > 0) reasons.push(tr('runReasonUnknown', { count: unknown }));
  if (reasons.length === 0) reasons.push(tr('runReasonNotReached'));
  return reasons;
}

/** Per-app counts and, when anything stays inconclusive, an INCOMPLETE banner with the reasons and the next resume time. */
export function describeRun(summaries: readonly AppRunSummary[], tr: Translator = translator(), now?: number): RunDescription {
  const lines: string[] = [];
  const banner: string[] = [];
  let inconclusive = 0;
  let needed = 0;
  let resumeAt: number | undefined;
  for (const s of summaries) {
    inconclusive += s.inconclusive;
    needed += s.needed;
    const complete = s.inconclusive === 0;
    const label =
      s.stopped === 'done' ? (complete ? tr('runComplete') : tr('runNotConclusive')) : tr(STOP_LABEL_KEYS[s.stopped]);
    const kept = s.retainedStale > 0 ? tr('runKept', { count: s.retainedStale }) : '';
    lines.push(
      tr('runLine', {
        app: s.app,
        needed: s.needed,
        attempted: s.attempted,
        conclusive: s.conclusive,
        inconclusive: s.inconclusive,
        kept,
        remaining: s.remaining,
        label,
      }),
    );
    if (!complete && s.resumeAt !== undefined && Number.isFinite(s.resumeAt)) {
      resumeAt = resumeAt === undefined ? s.resumeAt : Math.min(resumeAt, s.resumeAt);
    }
  }
  const incomplete = inconclusive > 0;
  if (incomplete) {
    const bar = '='.repeat(72);
    banner.push(
      bar,
      tr('runIncomplete', { inconclusive, needed }),
      tr('runNotFinal'),
    );
    for (const s of summaries) {
      const reasons = incompleteReasons(s, tr);
      if (reasons.length === 0) continue;
      banner.push(`  ${tr('runAppLine', { app: s.app, inconclusive: s.inconclusive, attempted: s.attempted, conclusive: s.conclusive })}`);
      for (const reason of reasons) banner.push(`    - ${reason}`);
    }
    banner.push(
      resumeAt === undefined ? tr('runResumeHint') : tr('runResumeAt', { time: formatLocalTime(resumeAt, tr, now) }),
      bar,
    );
  }
  return { lines, incomplete, banner, resumeAt };
}
