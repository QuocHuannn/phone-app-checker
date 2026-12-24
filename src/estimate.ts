import type { AppConfig } from './config.ts';
import { maxParallelBatches } from './scheduler.ts';
import { nextLocalMidnight, refreshDay, roomResetAt, roomToday, settleUsage, type AccountState } from './store.ts';
import type { App } from './types.ts';

/** One account as the estimator sees it. */
export interface AccountWork {
  /** The account as stored. Leave out accounts the run no longer uses; a disabled one is skipped here. */
  state: AccountState;
  /** Its session is already open, so its next batch does not wait for one. */
  sessionOpen?: boolean | undefined;
  /** The batch it has out now; `startedAt` is missing while the session is still opening (nothing is charged yet). */
  running?: { count: number; startedAt: number | undefined } | undefined;
}

/** What one app still has to do. Plain data: the plan screen builds it from the store, a running check reports it. */
export interface AppWork {
  app: App;
  pacing: Pick<AppConfig, 'batchSize' | 'dailyCap' | 'minIntervalMs' | 'jitterMs' | 'maxParallelAccounts'>;
  /** Numbers asked in full batches. */
  together: number;
  /** Numbers asked one by one after the others, because their batch failed before (`Store.failedChecks`). */
  alone: number;
  accounts: readonly AccountWork[];
}

export interface AppEstimate {
  app: App;
  /** Numbers to ask, the ones out right now included. */
  toAsk: number;
  /** How many of them can be asked before the next local midnight. */
  today: number;
  /** When the last answer is in if the run waits through rests and daily caps; `undefined` when no account can work, or not within 1000 years. */
  finishAt: number | undefined;
  /**
   * The same work when each run stops as soon as every account rests or has used its cap, and is started again at
   * the same time of day until nothing is left. `undefined` like `finishAt`.
   */
  stopping: { days: number; firstRun: { numbers: number; endsAt: number } } | undefined;
}

export interface RunEstimate {
  apps: AppEstimate[];
  /** When the slowest app that can finish does, and which one that is; `undefined` when none can. */
  finishAt: number | undefined;
  slowest: App | undefined;
  /** Days needed when stopping at each daily cap (the most any app needs); 0 when no app can work. */
  days: number;
}

const SECOND = 1000;

/**
 * A finish further away than this is none. A long list with a pause of a year, which the config allows, would run
 * past the last date JavaScript can represent, and from there on no midnight ever comes.
 */
const HORIZON_MS = 1000 * 365 * 24 * 60 * 60 * SECOND;

/** An account's own average replaces the default from this many batches on, also for accounts of the app without one. */
const MEASURED_BATCHES = 3;

/**
 * Time to open a session and to answer one batch, until an account has measured its own. These are guesses from
 * what each adapter does (requests per batch, Viber's contact sync), not measurements of the platforms.
 */
const TYPICAL_MS: Record<App, { open: number; batch: number }> = {
  telegram: { open: 3 * SECOND, batch: 3 * SECOND },
  whatsapp: { open: 5 * SECOND, batch: 2 * SECOND },
  zalo: { open: 3 * SECOND, batch: SECOND },
  viber: { open: 20 * SECOND, batch: 180 * SECOND },
  line: { open: 3 * SECOND, batch: SECOND },
  threema: { open: SECOND, batch: SECOND },
  matrix: { open: 2 * SECOND, batch: 2 * SECOND },
};

/**
 * The pause an adapter keeps between two numbers, whatever the config says. A batch cannot be faster than that, even if
 * the account's average says so: up to 0.3.0 Telegram answered a whole batch with one request.
 */
const SPACING_MS: Partial<Record<App, number>> = { telegram: 3 * SECOND };

/** Apps that are sent one request per number (`askOneByOne`). */
const ONE_BY_ONE: readonly App[] = ['telegram', 'zalo', 'line', 'threema'];

interface Lane {
  usedToday: number;
  /** The midnight at which `usedToday` becomes `usedAfterReset`. */
  resetAt: number;
  /** 0, unless the clock shows an earlier day than the one the account's usage counts for. */
  usedAfterReset: number;
  cooldownUntil: number;
  nextAllowedAt: number;
  batchMs: number;
  /** `batchMs` is an average of real batches, not the guess in `TYPICAL_MS`. */
  isMeasured: boolean;
  sessionOpen: boolean;
  /** When its batch is answered; Infinity while it has none out. */
  returnsAt: number;
  /** The numbers in that batch. */
  out: number;
}

interface Simulation {
  finishAt: number;
  /** Numbers asked before the first local midnight. */
  today: number;
  runs: number;
  firstRun: { numbers: number; endsAt: number };
}

/** The first moment after `t` with the time of day of `start`. */
function sameTimeAfter(start: number, t: number): number {
  const from = new Date(start);
  const at = new Date(t);
  at.setHours(from.getHours(), from.getMinutes(), from.getSeconds(), from.getMilliseconds());
  if (at.getTime() <= t) at.setDate(at.getDate() + 1);
  return at.getTime();
}

/**
 * Step through the batches the way the scheduler's dispatcher does, with half the jitter in every pause. A closed
 * formula misses the daily caps, the midnights and the pause that does not follow the last batch.
 */
function simulate(work: AppWork, now: number, stopWhenBlocked: boolean): Simulation | undefined {
  const { app, pacing } = work;
  const { batchSize, dailyCap } = pacing;
  const typical = TYPICAL_MS[app];
  const fullBatch = Math.min(batchSize, dailyCap);
  /** The average is that of full batches: a small one takes its share where the numbers are asked one after another. */
  const takes = (lane: Lane, count: number): number => {
    const share = lane.isMeasured && ONE_BY_ONE.includes(app) ? Math.min(1, count / fullBatch) : 1;
    return Math.max(lane.batchMs * share, (count - 1) * (SPACING_MS[app] ?? 0));
  };
  const pause = Math.max(pacing.minIntervalMs + pacing.jitterMs / 2, SPACING_MS[app] ?? 0);
  const parallel = maxParallelBatches(app, pacing);
  const midnight = nextLocalMidnight(now);
  let { together, alone } = work;
  let today = 0;
  let asked = 0;
  let out = 0;

  // Equal usage is decided by name, as in the scheduler.
  const usable = work.accounts
    .filter(({ state }) => state.disabledReason === null)
    .sort((a, b) => a.state.name.localeCompare(b.state.name));
  if (usable.length === 0) return undefined;
  const measured = ({ avgBatchMs, batchesDone }: AccountState): number | undefined =>
    batchesDone >= MEASURED_BATCHES && avgBatchMs !== null ? avgBatchMs : undefined;
  let average: number | undefined;
  for (const { state } of usable) average = measured(state) ?? average;
  const lanes = usable.map(({ state: stored, sessionOpen, running }): Lane => {
    const state = running === undefined ? settleUsage(stored, batchSize, now) : stored;
    const usedAt = (at: number): number => (roomToday(state, at, dailyCap) <= 0 ? dailyCap : refreshDay(state, at).usedToday);
    const resetAt = roomResetAt(state, now, dailyCap);
    const lane: Lane = {
      usedToday: usedAt(now),
      resetAt,
      usedAfterReset: usedAt(resetAt),
      cooldownUntil: state.cooldownUntil,
      // The scheduler cuts back a pause that only a wrong clock can have written.
      nextAllowedAt: Math.min(state.nextAllowedAt, now + pacing.minIntervalMs + pacing.jitterMs),
      batchMs: measured(state) ?? average ?? typical.batch,
      isMeasured: average !== undefined,
      sessionOpen: sessionOpen === true,
      returnsAt: Infinity,
      out: 0,
    };
    if (running !== undefined) {
      lane.out = running.count;
      if (running.startedAt === undefined) lane.usedToday += running.count;
      lane.returnsAt = Math.max(now, (running.startedAt ?? now + typical.open) + takes(lane, running.count));
      lane.sessionOpen = true;
      out += 1;
      today += running.count;
      asked += running.count;
    }
    return lane;
  });

  let t = now;
  let runs = 1;
  let firstRun: Simulation['firstRun'] | undefined;
  while (t - now < HORIZON_MS) {
    let nextReturn = Infinity;
    let pacingEnds = Infinity;
    let blockEnds = Infinity;
    let ready: Lane | undefined;
    for (const lane of lanes) {
      if (lane.returnsAt <= t) {
        // A batch that was out at midnight counts for the new day too.
        if (lane.returnsAt >= lane.resetAt) {
          lane.usedToday = lane.out;
          lane.resetAt = nextLocalMidnight(lane.returnsAt);
        }
        lane.nextAllowedAt = lane.returnsAt + pause;
        lane.returnsAt = Infinity;
        out -= 1;
      }
      if (lane.returnsAt !== Infinity) {
        nextReturn = Math.min(nextReturn, lane.returnsAt);
        continue;
      }
      if (t >= lane.resetAt) {
        lane.usedToday = lane.usedAfterReset;
        lane.usedAfterReset = 0;
        lane.resetAt = nextLocalMidnight(t);
      }
      if (lane.usedToday >= dailyCap) blockEnds = Math.min(blockEnds, Math.max(lane.cooldownUntil, lane.resetAt));
      else if (lane.cooldownUntil > t) blockEnds = Math.min(blockEnds, Math.max(lane.cooldownUntil, lane.nextAllowedAt));
      else if (lane.nextAllowedAt > t) pacingEnds = Math.min(pacingEnds, lane.nextAllowedAt);
      else if (ready === undefined || lane.usedToday < ready.usedToday) ready = lane;
    }

    if (together + alone === 0) {
      if (out === 0) return { finishAt: t, today, runs, firstRun: firstRun ?? { numbers: asked, endsAt: t } };
      t = nextReturn;
    } else if (out >= parallel) {
      t = nextReturn;
    } else if (ready !== undefined) {
      const count = together > 0 ? Math.min(batchSize, dailyCap - ready.usedToday, together) : 1;
      if (together > 0) together -= count;
      else alone -= 1;
      ready.usedToday += count;
      ready.out = count;
      ready.returnsAt = t + (ready.sessionOpen ? 0 : typical.open) + takes(ready, count);
      ready.sessionOpen = true;
      out += 1;
      asked += count;
      if (t < midnight) today += count;
    } else if (out > 0) {
      t = Math.min(nextReturn, pacingEnds, stopWhenBlocked ? Infinity : blockEnds);
    } else if (pacingEnds !== Infinity) {
      t = pacingEnds;
    } else if (stopWhenBlocked) {
      firstRun ??= { numbers: asked, endsAt: t };
      runs += 1;
      t = sameTimeAfter(now, t);
      for (const lane of lanes) lane.sessionOpen = false;
    } else {
      t = blockEnds;
    }
  }
  return undefined;
}

/** How long one app needs from `now` on. Throttles, errors and bans cannot be foreseen, so this is the earliest it can be. */
export function estimateApp(work: AppWork, now: number): AppEstimate {
  const toAsk = work.together + work.alone + work.accounts.reduce((sum, account) => sum + (account.running?.count ?? 0), 0);
  const waiting = simulate(work, now, false);
  const stopping = simulate(work, now, true);
  return {
    app: work.app,
    toAsk,
    today: waiting?.today ?? 0,
    finishAt: waiting?.finishAt,
    stopping: stopping === undefined ? undefined : { days: toAsk === 0 ? 0 : stopping.runs, firstRun: stopping.firstRun },
  };
}

/** The whole run: apps are checked side by side, so it lasts as long as its slowest app. */
export function combineEstimates(apps: AppEstimate[]): RunEstimate {
  let finishAt: number | undefined;
  let slowest: App | undefined;
  let days = 0;
  for (const app of apps) {
    days = Math.max(days, app.stopping?.days ?? 0);
    if (app.toAsk === 0 || app.finishAt === undefined || (finishAt !== undefined && app.finishAt <= finishAt)) continue;
    finishAt = app.finishAt;
    slowest = app.app;
  }
  return { apps, finishAt, slowest, days };
}

export function estimateRun(work: readonly AppWork[], now: number): RunEstimate {
  return combineEstimates(work.map((app) => estimateApp(app, now)));
}
