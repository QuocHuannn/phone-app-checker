import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_APPS, type AppConfig, type Config } from '../src/config.ts';
import { combineEstimates, estimateApp, estimateRun, type AppWork } from '../src/estimate.ts';
import type { ProgressEvent } from '../src/progress.ts';
import { runChecks, type AppRunSummary } from '../src/scheduler.ts';
import { localDay, Store, type AccountState } from '../src/store.ts';
import type { Adapter, App, PhoneNumber } from '../src/types.ts';
import { Prng } from './helpers/prng.ts';
import { VirtualClock } from './helpers/virtual-clock.ts';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NINE = new Date(2026, 11, 7, 9, 0, 0).getTime();
const LATE = new Date(2026, 11, 7, 23, 50, 0).getTime();
const MIDNIGHT = new Date(2026, 11, 8).getTime();
const SEEDS = [1, 2, 3, 4, 5, 6, 7];

const numbers = (count: number): PhoneNumber[] =>
  Array.from({ length: count }, (_, i) => ({ e164: `+8490${String(1_000_000 + i)}`, country: 'VN' }));

interface Scenario {
  app: App;
  count: number;
  accounts?: number;
  start?: number;
  /** What a batch and a session opening really take. */
  latencyMs?: number;
  openMs?: number;
  pacing?: Partial<AppConfig>;
  /** The last `failed` numbers failed in an earlier run. */
  failed?: number;
  /** State of account a before the run. */
  first?: Partial<AccountState>;
  timeZone?: string;
}

const configFor = (scenario: Scenario): Config => {
  const apps = structuredClone(DEFAULT_APPS);
  Object.assign(apps[scenario.app], scenario.pacing ?? {});
  return { defaultRegion: 'VN', dataDir: '/unused', maxAgeDays: 365, theme: 'auto', apps };
};

function prepare(scenario: Scenario) {
  const { app, count, failed = 0, start = NINE } = scenario;
  const store = new Store(':memory:');
  const names = ['a', 'b', 'c'].slice(0, scenario.accounts ?? 1);
  if (scenario.first !== undefined) store.saveAccount({ ...store.getAccount(app, 'a'), day: localDay(start), ...scenario.first });
  if (failed > 0) store.recordFailedChecks(app, numbers(count).slice(count - failed).map((n) => n.e164), start - DAY);
  const work: AppWork = {
    app,
    pacing: configFor(scenario).apps[app],
    together: count - failed,
    alone: failed,
    accounts: names.map((name) => ({ state: store.getAccount(app, name) })),
  };
  return { store, names, work };
}

/** Run the real scheduler on a virtual clock. */
async function simulate(
  scenario: Scenario,
  seed: number,
  options: { store: Store; names: string[]; clock: VirtualClock; wait?: boolean; onProgress?: (event: ProgressEvent) => void },
): Promise<AppRunSummary> {
  const { clock, store, names } = options;
  const random = new Prng(seed);
  const adapter: Adapter = {
    app: scenario.app,
    async login() {},
    async open() {
      // Telegram is asked for one number at a time, at least 3 seconds after the last one and after the session was opened.
      let nextLookupAt = clock.now() + 3 * SECOND;
      await clock.sleep(scenario.openMs ?? 2 * SECOND);
      return {
        async check(batch) {
          const latency = scenario.latencyMs ?? 1500;
          if (scenario.app !== 'telegram') await clock.sleep(latency);
          else {
            for (const _ of batch) {
              await clock.sleep(nextLookupAt - clock.now());
              await clock.sleep(latency / batch.length);
              nextLookupAt = clock.now() + 3 * SECOND;
            }
          }
          return new Map(batch.map((n) => [n.e164, 'yes' as const]));
        },
        async close() {},
      };
    },
  };
  const [summary] = await clock.drive(
    runChecks({
      store,
      config: configFor(scenario),
      numbers: numbers(scenario.count),
      apps: [scenario.app],
      maxAgeMs: 365 * DAY,
      wait: options.wait ?? true,
      loadAdapter: async () => adapter,
      listAccounts: () => names,
      accountDir: (app, name) => `/unused/${app}/${name}`,
      now: clock.now,
      sleep: clock.sleep,
      callTimer: clock.sleep,
      random: () => random.next(),
      ...(options.onProgress === undefined ? {} : { onProgress: options.onProgress }),
    }),
  );
  if (summary === undefined) throw new Error('no summary');
  return summary;
}

const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] as number;

/** By name: Windows does not go back to the zone of the system when `TZ` is deleted. */
const originalZone = process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
afterEach(() => {
  process.env.TZ = originalZone;
});

describe('the finish time against the real scheduler', () => {
  it.each<[string, Scenario]>([
    ['telegram, 20 numbers', { app: 'telegram', count: 20 }],
    ['telegram, 116 numbers', { app: 'telegram', count: 116 }],
    ['telegram, 1000 numbers on two accounts', { app: 'telegram', count: 1000, accounts: 2 }],
    ['telegram, 200 numbers, the account rests for 6 hours', { app: 'telegram', count: 200, first: { cooldownUntil: NINE + 6 * HOUR } }],
    ['telegram, two accounts and one of them rests for 3 hours', { app: 'telegram', count: 300, accounts: 2, first: { cooldownUntil: NINE + 3 * HOUR } }],
    [
      'telegram, 116 numbers on an account whose average is from the time of one request per batch',
      { app: 'telegram', count: 116, first: { avgBatchMs: SECOND, batchesDone: 100 } },
    ],
    ['telegram, most of the cap is used', { app: 'telegram', count: 150, first: { usedToday: 170 } }],
    ['whatsapp, 1000 numbers', { app: 'whatsapp', count: 1000 }],
    ['whatsapp, 60 numbers of which 40 failed before', { app: 'whatsapp', count: 60, failed: 40 }],
    ['zalo, 116 numbers over several days from 09:00', { app: 'zalo', count: 116 }],
    ['zalo, 116 numbers from 23:50', { app: 'zalo', count: 116, start: LATE }],
    ['zalo, 400 numbers on three accounts', { app: 'zalo', count: 400, accounts: 3 }],
    [
      'zalo, 60 numbers on three accounts, 20 s per answer as one of them measured',
      { app: 'zalo', count: 60, accounts: 3, latencyMs: 20 * SECOND, first: { avgBatchMs: 20 * SECOND, batchesDone: 50 } },
    ],
    ['telegram, slow answers on two accounts at once', { app: 'telegram', count: 300, accounts: 2, latencyMs: 8 * SECOND, pacing: { maxParallelAccounts: 2 } }],
    ['viber, 250 numbers', { app: 'viber', count: 250, latencyMs: 4 * MINUTE, openMs: 40 * SECOND }],
    // The first batch is out at midnight and counts for both days, so ten numbers are left for the day after.
    ['telegram, 210 numbers from ten seconds before midnight', { app: 'telegram', count: 210, start: MIDNIGHT - 10 * SECOND }],
    ['viber, 1050 numbers from two minutes before midnight', { app: 'viber', count: 1050, start: MIDNIGHT - 2 * MINUTE, latencyMs: 4 * MINUTE, openMs: 40 * SECOND }],
    [
      'telegram, 195 numbers after a run that was killed the day before with a batch out',
      { app: 'telegram', count: 195, first: { day: localDay(NINE - DAY), usedToday: 120, batchOut: true } },
    ],
    [
      'zalo, 60 numbers while the clock shows the day before the one the account counts',
      { app: 'zalo', count: 60, first: { day: localDay(NINE + DAY), usedToday: 12 } },
    ],
    ['telegram, a pause in the config that is shorter than Telegram allows', { app: 'telegram', count: 190, latencyMs: 3 * SECOND, pacing: { batchSize: 1, minIntervalMs: 0, jitterMs: 0 } }],
    ['zalo, over the night the clocks go back', { app: 'zalo', count: 100, timeZone: 'Europe/Berlin' }],
  ])('%s', async (_name, given) => {
    const scenario = { ...given };
    if (scenario.timeZone !== undefined) {
      process.env.TZ = scenario.timeZone;
      scenario.start = new Date(2026, 9, 24, 9, 0, 0).getTime();
    }
    const start = scenario.start ?? NINE;
    const { work } = prepare(scenario);
    const estimate = estimateApp(work, start);

    const durations: number[] = [];
    const today: number[] = [];
    for (const seed of SEEDS) {
      const { store, names } = prepare(scenario);
      const clock = new VirtualClock(start);
      const answeredBy = new Map<string, number>();
      const summary = await simulate(scenario, seed, {
        store,
        names,
        clock,
        onProgress: (event) => {
          const day = localDay(clock.t);
          answeredBy.set(day, event.needed - event.remaining);
        },
      });
      expect(summary).toMatchObject({ stopped: 'done', remaining: 0 });
      durations.push(clock.t - start);
      today.push(answeredBy.get(localDay(start)) ?? 0);
      store.close();
    }

    const actual = median(durations);
    const { jitterMs, batchSize } = work.pacing;
    expect(estimate.toAsk).toBe(scenario.count);
    expect(Math.abs((estimate.finishAt as number) - start - actual), `estimated ${((estimate.finishAt as number) - start) / MINUTE} min, took ${actual / MINUTE} min`).toBeLessThanOrEqual(
      Math.max(0.1 * actual, jitterMs),
    );
    // One batch may fall on either side of midnight.
    expect(Math.abs(estimate.today - median(today))).toBeLessThanOrEqual(Math.max(batchSize, 0.1 * median(today)));
  });

  it('counts the days of a run that stops at each daily cap and is started again at the same time', async () => {
    for (const [scenario, days] of [
      [{ app: 'zalo', count: 116 }, 4],
      // Started at 23:50 a run uses two days' caps, so the next evening there is nothing left before midnight.
      [{ app: 'zalo', count: 116, start: LATE }, 5],
      [{ app: 'telegram', count: 390, accounts: 2 }, 1],
      [{ app: 'zalo', count: 31 }, 2],
    ] as const satisfies readonly (readonly [Scenario, number])[]) {
      const start = 'start' in scenario ? scenario.start : NINE;
      const { store, names, work } = prepare(scenario);
      const clock = new VirtualClock(start);
      let runs = 0;
      let first: { numbers: number; endsAt: number } | undefined;
      for (let remaining: number = scenario.count; remaining > 0; ) {
        clock.t = Math.max(clock.t, start + runs * DAY);
        const summary = await simulate(scenario, 11 + runs, { store, names, clock, wait: false });
        runs += 1;
        remaining = summary.remaining;
        first ??= { numbers: summary.answered, endsAt: clock.t };
      }
      const { stopping } = estimateApp(work, start);
      expect(runs).toBe(days);
      expect(stopping?.days).toBe(days);
      expect(Math.abs((stopping?.firstRun.numbers ?? 0) - (first?.numbers ?? 0))).toBeLessThanOrEqual(2);
      expect(Math.abs((stopping?.firstRun.endsAt ?? 0) - (first?.endsAt ?? 0))).toBeLessThanOrEqual(
        Math.max(0.1 * ((first?.endsAt ?? 0) - start), work.pacing.jitterMs),
      );
      store.close();
    }
  });

  it.each<[string, Scenario]>([
    ['zalo, stopped at the cap', { app: 'zalo', count: 75 }],
    ['telegram on two accounts, stopped at the cap', { app: 'telegram', count: 750, accounts: 2 }],
    ['telegram, whose last batch of the day is out at midnight', { app: 'telegram', count: 405, start: MIDNIGHT - 58 * MINUTE }],
  ])('for a job that goes on the next day: %s', async (_name, scenario) => {
    const start = scenario.start ?? NINE;
    const durations: number[] = [];
    const errors: number[] = [];
    for (const seed of SEEDS) {
      const { store, names, work } = prepare(scenario);
      const clock = new VirtualClock(start);
      const first = await simulate(scenario, seed, { store, names, clock, wait: false });
      expect(first.remaining).toBeGreaterThan(0);

      clock.t = Math.max(clock.t, NINE + DAY);
      const resumedAt = clock.t;
      const accounts = names.map((name) => ({ state: store.getAccount(scenario.app, name) }));
      const estimate = estimateApp({ ...work, together: first.remaining, accounts }, resumedAt);
      expect(estimate.toAsk).toBe(first.remaining);
      expect(await simulate(scenario, seed + 100, { store, names, clock })).toMatchObject({ stopped: 'done', remaining: 0 });
      durations.push(clock.t - resumedAt);
      errors.push(Math.abs((estimate.finishAt as number) - clock.t));
      store.close();
    }
    expect(median(errors)).toBeLessThanOrEqual(Math.max(0.1 * median(durations), configFor(scenario).apps[scenario.app].jitterMs));
  });

  it('stays right while the run goes on, from what the scheduler reports', async () => {
    const scenario: Scenario = { app: 'zalo', count: 70, accounts: 2, failed: 5 };
    const { store, names, work } = prepare(scenario);
    const clock = new VirtualClock(NINE);
    const seen: { at: number; finishAt: number; toAsk: number; remaining: number }[] = [];
    await simulate(scenario, 3, {
      store,
      names,
      clock,
      onProgress: (event) => {
        if (event.work === undefined) throw new Error('the scheduler reported no work');
        const { finishAt, toAsk } = estimateApp(event.work, clock.t);
        seen.push({ at: clock.t, finishAt: finishAt as number, toAsk, remaining: event.remaining });
      },
    });
    const end = seen.at(-1)?.at as number;
    expect(seen.length).toBeGreaterThan(100);
    for (const { at, finishAt, toAsk, remaining } of seen) {
      expect(toAsk).toBe(remaining);
      expect(Math.abs(finishAt - end), `${(at - NINE) / MINUTE} min into the run`).toBeLessThanOrEqual(Math.max(0.1 * (end - at), 3 * work.pacing.jitterMs));
    }
    store.close();
  });
});

describe('estimateApp', () => {
  const work = (given: Partial<AppWork> = {}, account: Partial<AccountState> = {}): AppWork => {
    const { store, work: base } = prepare({ app: 'zalo', count: 40 });
    const state = { ...store.getAccount('zalo', 'a'), day: localDay(NINE), ...account };
    store.close();
    return { ...base, accounts: [{ state }], ...given };
  };

  it('has no finish time when every account is disabled or there is none', () => {
    for (const given of [work({}, { disabledReason: 'logged out' }), work({ accounts: [] })]) {
      expect(estimateApp(given, NINE)).toEqual({ app: 'zalo', toAsk: 40, today: 0, finishAt: undefined, stopping: undefined });
    }
  });

  it('gives a small last batch its share of the average where numbers are asked one after another', () => {
    const measured = { avgBatchMs: 81 * SECOND, batchesDone: 9 };
    const last = (app: App): number => {
      const { store, work: base } = prepare({ app, count: 2, pacing: { batchSize: 27 }, first: measured });
      store.close();
      const [account] = base.accounts;
      return (estimateApp({ ...base, together: 0, accounts: [{ ...account!, sessionOpen: true, running: { count: 2, startedAt: NINE } }] }, NINE).finishAt as number) - NINE;
    };
    expect(last('telegram')).toBe(6 * SECOND);
    // One request for the whole batch takes as long for two numbers as for twenty-seven.
    expect(last('whatsapp')).toBe(81 * SECOND);
  });

  it('has nothing to wait for when nothing is left', () => {
    expect(estimateApp(work({ together: 0 }), NINE)).toMatchObject({ toAsk: 0, today: 0, finishAt: NINE, stopping: { days: 0 } });
  });

  it('allows nothing more today at the cap, and usage of yesterday does not count', () => {
    expect(estimateApp(work({}, { usedToday: 30 }), NINE).today).toBe(0);
    expect(estimateApp(work({}, { usedToday: 30, day: localDay(NINE - DAY) }), NINE).today).toBe(30);
  });

  it('a pause that only a wrong clock can have written does not push the finish into next year', () => {
    const wrong = estimateApp(work({ together: 1 }, { nextAllowedAt: NINE + 365 * DAY }), NINE);
    expect(wrong.finishAt).toBeLessThan(NINE + 2 * MINUTE);
  });

  it('always comes to an end with the extreme settings the config accepts', () => {
    const year = 365 * DAY;
    const extreme = (pacing: Partial<AppWork['pacing']>, given: Partial<AppWork> = {}, account: Partial<AccountState> = {}) => {
      const base = work(given, account);
      return estimateApp({ ...base, pacing: { ...base.pacing, ...pacing } }, NINE);
    };
    // No pause at all, and answers measured at 0 ms: only the caps take time.
    const instant = extreme({ minIntervalMs: 0, jitterMs: 0 }, {}, { avgBatchMs: 0, batchesDone: 9 });
    expect(instant).toMatchObject({ today: 30, stopping: { days: 2 } });
    expect(localDay(instant.finishAt as number)).toBe(localDay(NINE + DAY));
    expect(extreme({ dailyCap: 1 }).stopping?.days).toBe(40);
    expect(extreme({ dailyCap: Number.MAX_VALUE, batchSize: Number.MAX_SAFE_INTEGER }).today).toBe(40);
    // 300,000 pauses of a year end after the last date there is.
    expect(extreme({ minIntervalMs: year, jitterMs: year }, { together: 300_000 })).toMatchObject({ finishAt: undefined, stopping: undefined });
    // The config refuses a cap of 0; plain data from elsewhere must not hang the screen either.
    expect(extreme({ dailyCap: 0 })).toMatchObject({ toAsk: 40, finishAt: undefined, stopping: undefined });
  });

  it('answers in well under a second for 100,000 numbers asked one by one', () => {
    const started = performance.now();
    const estimate = estimateApp(work({ together: 100_000 }), NINE);
    // Milliseconds in practice (docs/performance.md); the limit only catches a rule that made it quadratic.
    expect(performance.now() - started).toBeLessThan(1000);
    expect(estimate.stopping?.days).toBe(3334);
  });
});

describe('the whole run', () => {
  it('lasts as long as its slowest app, and names it', () => {
    const run = estimateRun([prepare({ app: 'telegram', count: 116 }).work, prepare({ app: 'zalo', count: 116 }).work, prepare({ app: 'whatsapp', count: 116 }).work], NINE);
    expect(run.slowest).toBe('zalo');
    expect(run.finishAt).toBe(run.apps[1]?.finishAt);
    expect(run.days).toBe(4);
  });

  it('never names an app that has nothing left or cannot finish', () => {
    const telegram = estimateApp(prepare({ app: 'telegram', count: 20 }).work, NINE);
    const run = combineEstimates([
      { app: 'whatsapp', toAsk: 0, today: 0, finishAt: NINE + DAY, stopping: { days: 0, firstRun: { numbers: 0, endsAt: NINE } } },
      { app: 'zalo', toAsk: 5, today: 0, finishAt: undefined, stopping: undefined },
      telegram,
    ]);
    expect(run).toMatchObject({ slowest: 'telegram', finishAt: telegram.finishAt });
  });
});
