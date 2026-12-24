import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_APPS, type AppConfig, type Config } from '../src/config.ts';
import type { ProgressEvent } from '../src/progress.ts';
import { buildReport } from '../src/report.ts';
import { callLimits, CLOCK_CHECK_MS, isFresh, MAX_CONSECUTIVE_ERRORS, runChecks, type AppRunSummary } from '../src/scheduler.ts';
import { localDay, nextLocalMidnight, Store, type AccountState } from '../src/store.ts';
import { askOneByOne } from '../src/adapters/one-by-one.ts';
import { AccountBanned, APPS, FailedPartway, RateLimited, type App, type CheckStatus, type PhoneNumber, type Session } from '../src/types.ts';
import { VirtualClock } from './helpers/virtual-clock.ts';

/*
 * What keeps an account from being banned: every lookup counts and paces, whatever becomes of it, and a rest is
 * never cut short. Adapter doubles on a virtual clock; nothing waits in real time or touches a platform.
 */

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOON = new Date(2026, 9, 8, 12, 0, 0).getTime();
const INTERVAL = 2 * MINUTE;

const stores: Store[] = [];
afterEach(() => {
  for (const store of stores.splice(0)) store.close();
});

const numbers = (count: number): PhoneNumber[] =>
  Array.from({ length: count }, (_, i) => ({ e164: `+8490100${String(i).padStart(4, '0')}`, country: 'VN' }));
const yes = (batch: readonly PhoneNumber[]) => new Map<string, CheckStatus>(batch.map((n) => [n.e164, 'yes']));
const never = <T>() => new Promise<T>(() => {});

function configWith(pacing: Partial<AppConfig> = {}): Config {
  const apps = structuredClone(DEFAULT_APPS);
  for (const app of APPS) {
    Object.assign(
      apps[app],
      { batchSize: 2, dailyCap: 100, minIntervalMs: INTERVAL, jitterMs: 0, rateLimitCooldownMs: 6 * HOUR, errorCooldownMs: 10 * MINUTE, options: {} },
      pacing,
    );
  }
  return { defaultRegion: 'VN', dataDir: '/unused', maxAgeDays: 30, theme: 'auto', apps };
}

interface Lookup {
  account: string;
  at: number;
  e164s: string[];
}

interface RigOptions {
  pacing?: Partial<AppConfig>;
  app?: App;
  accounts?: string[];
  store?: Store;
  start?: number;
  random?: () => number;
  /** Runs before a session opens. */
  open?: (account: string, attempt: number) => void | Promise<void>;
  /** The platform (default: every number is `yes`). `call` counts from 1 over all accounts. */
  check?: (batch: PhoneNumber[], call: number, account: string) => Map<string, CheckStatus> | Promise<Map<string, CheckStatus>>;
  close?: Session['close'];
}

/** One database and one platform; every `run` is a process start. */
function rig(options: RigOptions = {}) {
  const app = options.app ?? 'telegram';
  const store = options.store ?? new Store(':memory:');
  if (options.store === undefined) stores.push(store);
  const clock = new VirtualClock(options.start ?? NOON);
  const lookups: Lookup[] = [];
  const opens: { account: string; at: number }[] = [];
  const closed: string[] = [];
  const sleeps: number[] = [];
  const logs: string[] = [];
  const events: ProgressEvent[] = [];

  /** Not driven: the caller decides whether time passes. */
  const start = (count: number, run: { wait?: boolean; maxAgeMs?: number; signal?: AbortSignal; sleep?: (ms: number, signal?: AbortSignal) => Promise<void> } = {}) =>
    runChecks({
      store,
      config: configWith(options.pacing),
      numbers: numbers(count),
      apps: [app],
      maxAgeMs: run.maxAgeMs ?? 30 * DAY,
      wait: run.wait ?? true,
      signal: run.signal,
      loadAdapter: async () => ({
        app,
        async login() {},
        async open(ctx) {
          opens.push({ account: ctx.account, at: clock.now() });
          await options.open?.(ctx.account, opens.length);
          return {
            async check(batch) {
              lookups.push({ account: ctx.account, at: clock.now(), e164s: batch.map((n) => n.e164) });
              return options.check === undefined ? yes(batch) : options.check(batch, lookups.length, ctx.account);
            },
            async close() {
              closed.push(ctx.account);
              await options.close?.();
            },
          };
        },
      }),
      listAccounts: () => options.accounts ?? ['a'],
      accountDir: () => '/unused',
      now: clock.now,
      sleep: (ms, signal) => {
        sleeps.push(ms);
        return (run.sleep ?? clock.sleep)(ms, signal);
      },
      callTimer: clock.sleep,
      random: options.random ?? (() => 0),
      log: (message) => logs.push(message),
      onProgress: (event) => events.push(structuredClone(event)),
    });
  const run = async (...given: Parameters<typeof start>): Promise<AppRunSummary> => (await clock.drive(start(...given)))[0]!;

  return {
    app, store, clock, lookups, opens, closed, sleeps, logs, events, start, run,
    account: (name = 'a') => store.getAccount(app, name),
    /** Seconds from the start of the scenario to every lookup. */
    seconds: () => lookups.map((lookup) => (lookup.at - (options.start ?? NOON)) / SECOND),
  };
}

const accountState = (overrides: Partial<AccountState> = {}): AccountState => ({
  app: 'telegram',
  name: 'a',
  cooldownUntil: 0,
  disabledReason: null,
  day: localDay(NOON),
  usedToday: 0,
  nextAllowedAt: 0,
  lastBatchMs: null,
  avgBatchMs: null,
  batchesDone: 0,
  ...overrides,
});

describe('every lookup is charged to the daily cap and paces the account', () => {
  const TOOK = 5 * SECOND;
  it.each<[string, (batch: PhoneNumber[]) => Map<string, CheckStatus> | Promise<Map<string, CheckStatus>>, number]>([
    ['answers', yes, TOOK],
    ['fails with an unexpected error', () => Promise.reject(new Error('connection lost')), TOOK],
    ['is throttled after one answer', (batch) => Promise.reject(new RateLimited('slow down', SECOND, yes(batch.slice(0, 1)))), TOOK],
    ['is throttled without an answer', () => Promise.reject(new RateLimited('slow down')), TOOK],
    ['finds the account banned', () => Promise.reject(new AccountBanned('logged out')), TOOK],
    ['never answers', () => never(), TOOK + callLimits('telegram', { options: {} }, 2).checkMs - TOOK],
  ])('a batch that %s', async (_name, outcome, took) => {
    const r = rig({
      pacing: { jitterMs: MINUTE },
      random: () => 0.5,
      check: async (batch) => {
        await r.clock.sleep(TOOK);
        return outcome(batch);
      },
    });
    await r.run(2, { wait: false });
    expect(r.lookups).toHaveLength(1);
    expect(r.account()).toMatchObject({ usedToday: 2, nextAllowedAt: NOON + took + INTERVAL + MINUTE / 2 });
  });

  it('numbers that failed in an earlier run are paced and charged, and three parked in a row drop the account', async () => {
    const r = rig({
      pacing: { batchSize: 1, dailyCap: 10 },
      check: (batch, call) => (call === 1 ? yes(batch) : Promise.reject(new Error('response not understood'))),
    });
    r.store.recordFailedChecks('telegram', numbers(41).slice(1).map((n) => n.e164), NOON - DAY);

    const summary = await r.run(41);
    // 0.3.0 sent the 40 failed numbers in the same second and charged one.
    expect(r.seconds()).toEqual([0, 120, 240, 360]);
    expect(r.account().usedToday).toBe(4);
    expect(summary).toMatchObject({ answered: 1, parkedBatches: 3, parked: 3, remaining: 40, stopped: 'no_accounts' });
    expect(r.logs.join('\n')).toContain('a: dropped for the rest of this run');
    // Not banned: the next run may use it again.
    expect(r.account().disabledReason).toBeNull();
  });

  it('an answer between parked batches keeps the account, and the daily cap still ends the day', async () => {
    const r = rig({
      pacing: { batchSize: 1, dailyCap: 10 },
      check: (batch, call) => (call % 3 === 1 ? yes(batch) : Promise.reject(new Error('response not understood'))),
    });
    r.store.recordFailedChecks('telegram', numbers(41).slice(1).map((n) => n.e164), NOON - DAY);

    const summary = await r.run(41, { wait: false });
    expect(r.seconds()).toEqual([0, 120, 240, 360, 480, 600, 720, 840, 960, 1080]);
    expect(r.account().usedToday).toBe(10);
    expect(summary).toMatchObject({ answered: 4, parked: 6, remaining: 37, stopped: 'blocked', blockedBy: ['daily_cap'] });
  });

  it('is on disk before the platform is asked, so a crash gives neither free nor unpaced lookups', async () => {
    const asked = Promise.withResolvers<AccountState>();
    const first = rig({
      pacing: { dailyCap: 3 },
      check: () => {
        asked.resolve(first.account());
        return never();
      },
    });
    // The process dies inside the lookup: nothing of this run ever continues.
    void first.start(6);
    expect(await asked.promise).toMatchObject({ day: localDay(NOON), usedToday: 2, nextAllowedAt: NOON + INTERVAL });

    const second = rig({ pacing: { dailyCap: 3 }, store: first.store, start: NOON + SECOND });
    const summary = await second.run(6, { wait: false });
    expect(second.lookups.map(({ at, e164s }) => [at, e164s.length])).toEqual([[NOON + INTERVAL, 1]]);
    expect(summary).toMatchObject({ answered: 1, stopped: 'blocked', blockedBy: ['daily_cap'] });
    expect(second.account().usedToday).toBe(3);
  });

  it('stores answers, usage and the rest before it closes the session', async () => {
    let stored: unknown;
    const r = rig({
      check: (batch) => Promise.reject(new RateLimited('slow down', 7 * HOUR, yes(batch))),
      close: async () => {
        // A force-quit while this hangs finds everything in place.
        stored ??= { answers: r.store.allResults('telegram').size, ...r.account() };
        await never();
      },
    });
    await r.run(2, { wait: false });
    expect(stored).toMatchObject({ answers: 2, usedToday: 2, cooldownUntil: NOON + 7 * HOUR });
    expect(r.logs.join('\n')).toContain('did not close within 30000 ms');
  });

  it('stores the answers of one account while the session of another is still closing', async () => {
    const late: { stored: number; opens: number }[] = [];
    const r = rig({
      accounts: ['a', 'b'],
      pacing: { maxParallelAccounts: 2, minIntervalMs: SECOND, errorCooldownMs: SECOND },
      check: async (batch, call, account) => {
        if (account === 'a' && call <= 2) throw new Error('connection lost');
        await r.clock.sleep(2 * SECOND);
        return yes(batch);
      },
      close: async () => {
        // A force-quit 5 s later must find what b was answered in the meantime.
        await r.clock.sleep(5 * SECOND);
        late.push({ stored: r.store.allResults('telegram').size, opens: r.opens.filter(({ account }) => account === 'a').length });
      },
    });
    expect(await r.run(4)).toMatchObject({ answered: 4, stopped: 'done' });
    // And a's next session waits until this one is closed: two at once can cost the account its login.
    expect(late[0]).toEqual({ stored: 2, opens: 1 });
  });
});

describe('throttling', () => {
  it('a short throttle never brings the next batch forward, and repeated ones rest longer and longer', async () => {
    const r = rig({
      pacing: { batchSize: 10, dailyCap: 200 },
      check: (batch, call) => (call <= 5 ? Promise.reject(new RateLimited('FLOOD_WAIT 3s', 3 * SECOND)) : yes(batch)),
    });
    const summary = await r.run(30);
    // 0.3.0: 0, 3, 6, 9, 12, 15, 135, 255.
    expect(r.seconds()).toEqual([0, 120, 360, 840, 1800, 3720, 3840, 3960]);
    expect(summary).toMatchObject({ answered: 30, remaining: 0, stopped: 'done' });
    expect(r.account().usedToday).toBe(80);
  });

  it('numbers of a throttled batch use up the daily cap', async () => {
    const pacing = { dailyCap: 5, rateLimitCooldownMs: MINUTE };
    const r = rig({ pacing, check: () => Promise.reject(new RateLimited('slow down', MINUTE)) });
    const summary = await r.run(20, { wait: false });
    expect(summary).toMatchObject({ stopped: 'blocked', blockedBy: ['cooldown'] });
    const later = rig({ pacing, store: r.store, start: NOON + HOUR, check: () => Promise.reject(new RateLimited('slow down', MINUTE)) });
    await later.run(20, { wait: false });
    const last = rig({ pacing, store: r.store, start: NOON + 2 * HOUR, check: () => Promise.reject(new RateLimited('slow down', MINUTE)) });
    await last.run(20, { wait: false });
    expect(await last.run(20, { wait: false })).toMatchObject({ stopped: 'blocked', blockedBy: ['daily_cap'], attempted: 0 });
    expect([r, later, last].flatMap((x) => x.lookups).map((x) => x.e164s.length)).toEqual([2, 2, 1]);
    expect(r.account().usedToday).toBe(5);
  });

  it('honours a longer wait than the configured cooldown, and lengthens short ones only up to that cooldown', async () => {
    const asked = [10 * HOUR, SECOND, SECOND, 8 * HOUR];
    const r = rig({
      pacing: { rateLimitCooldownMs: 6 * HOUR },
      check: (batch, call) => (call <= asked.length ? Promise.reject(new RateLimited('slow down', asked[call - 1])) : yes(batch)),
    });
    await r.run(2);
    expect(r.lookups.map((lookup) => (lookup.at - NOON) / HOUR)).toEqual([0, 10, 16, 22, 30]);
  });

  it('a short wait named by the platform never replaces the configured rest: a run minutes later sends nothing', async () => {
    const throttled = { check: () => Promise.reject(new RateLimited('FLOOD_WAIT 3s', 3 * SECOND)) };
    const first = rig(throttled);
    expect(await first.run(4, { wait: false })).toMatchObject({ stopped: 'blocked', blockedBy: ['cooldown'], resumeAt: NOON + 6 * HOUR });
    const later = rig({ store: first.store, start: NOON + 5 * MINUTE });
    expect(await later.run(4, { wait: false })).toMatchObject({ attempted: 0, resumeAt: NOON + 6 * HOUR });
    expect(later.lookups).toEqual([]);
  });

  it('a wait longer than a normal pause but shorter than the configured rest is not taken either, even by a run that waits', async () => {
    const r = rig({ check: (batch, call) => (call === 1 ? Promise.reject(new RateLimited('slow down', HOUR)) : yes(batch)) });
    await r.run(2);
    expect(r.lookups.map((lookup) => (lookup.at - NOON) / HOUR)).toEqual([0, 6]);
  });

  it('a run that waits may try again after a short wait, but once it is stopped the next run takes the full rest', async () => {
    const stop = new AbortController();
    const r = rig({ check: () => Promise.reject(new RateLimited('FLOOD_WAIT 3s', 3 * SECOND)) });
    const summary = await r.run(4, {
      signal: stop.signal,
      sleep: async (ms, signal) => {
        if (r.lookups.length === 2) stop.abort();
        await r.clock.sleep(ms, signal);
      },
    });
    expect(r.seconds()).toEqual([0, 120]);
    expect(r.account().cooldownUntil).toBe(NOON + 120 * SECOND + 6 * HOUR);
    expect(summary).toMatchObject({ stopped: 'aborted', resumeAt: NOON + 120 * SECOND + 6 * HOUR });
    const later = rig({ store: r.store, start: NOON + 10 * MINUTE });
    await later.run(4, { wait: false });
    expect(later.lookups).toEqual([]);
  });

  it('the full rest is still stored while the lookup after a short one is out, and gone once that is answered', async () => {
    const full = NOON + 6 * HOUR;
    let stored: number | undefined;
    const r = rig({
      check: (batch, call) => {
        if (call === 1) return Promise.reject(new RateLimited('FLOOD_WAIT 3s', 3 * SECOND));
        // Killed here, the program leaves this behind.
        stored ??= r.account().cooldownUntil;
        return yes(batch);
      },
    });
    expect(await r.run(4)).toMatchObject({ stopped: 'done', remaining: 0 });
    expect(stored).toBe(full);
    expect(r.seconds()).toEqual([0, 120, 240]);
    expect(r.account().cooldownUntil).toBeLessThan(r.clock.now());
  });

  it('the full rest stays when Ctrl+C comes before that lookup leaves', async () => {
    const stop = new AbortController();
    const r = rig({
      check: async (batch, call) => {
        if (call === 1) throw new RateLimited('FLOOD_WAIT 3s', 3 * SECOND);
        stop.abort();
        return askOneByOne(batch, { stop: stop.signal, ask: async () => 'yes' });
      },
    });
    expect(await r.run(4, { signal: stop.signal })).toMatchObject({ stopped: 'aborted', resumeAt: NOON + 6 * HOUR });
    expect(r.account().cooldownUntil).toBe(NOON + 6 * HOUR);
  });

  it('the full rest also stays when the run ends while the session opens again after a short one', async () => {
    const stop = new AbortController();
    const full = NOON + 6 * HOUR;
    const r = rig({
      check: () => Promise.reject(new RateLimited('FLOOD_WAIT 3s', 3 * SECOND)),
      open: async (_account, attempt) => {
        if (attempt === 1) return;
        // Killed here, the program leaves this behind.
        expect(r.account().cooldownUntil).toBe(full);
        if (attempt === 2) throw new Error('cannot reach the server');
        stop.abort();
      },
    });
    const summary = await r.run(4, { signal: stop.signal });
    // The run itself went on after two minutes, and after the rest that follows an error.
    expect(r.opens.map(({ at }) => (at - NOON) / MINUTE)).toEqual([0, 2, 12]);
    expect(r.account().cooldownUntil).toBe(full);
    expect(summary).toMatchObject({ stopped: 'aborted', resumeAt: full });
  });

  it('a failure that hands over answers rests as long as the adapter says, not as after a throttle', async () => {
    const r = rig({ check: (batch) => Promise.reject(new FailedPartway('server error', 10 * MINUTE, yes(batch.slice(0, 1)))) });
    await r.run(4, { wait: false });
    expect(r.account().cooldownUntil).toBe(NOON + 10 * MINUTE);
  });
});

describe('a platform that is asked one number at a time', () => {
  /** `trouble` throws for the numbers that never get an answer. */
  const asking = (trouble: (index: number) => void, asked: number[]) => (batch: PhoneNumber[]) =>
    askOneByOne(batch, {
      ask: async (e164) => {
        const index = Number(e164.slice(-4));
        asked.push(index);
        trouble(index);
        return 'yes';
      },
    });
  const rejects = (...bad: number[]) => (index: number) => {
    if (bad.includes(index)) throw new Error('response not understood');
  };
  const count = (asked: number[], index: number) => asked.filter((i) => i === index).length;

  it('one bad number in each batch neither drops the account nor keeps the others from their answers', async () => {
    const asked: number[] = [];
    const bad = [0, 5, 12, 19, 25];
    const r = rig({ pacing: { batchSize: 10, dailyCap: 1000 }, check: asking(rejects(...bad), asked) });
    const summary = await r.run(200);
    expect(summary).toMatchObject({ answered: 195, remaining: 5 });
    for (let i = 0; i < 200; i += 1) expect(count(asked, i), `number ${i}`).toBeLessThanOrEqual(bad.includes(i) ? 2 : 1);
  });

  it.each([1, 2, 3])('a bad number at place %i of the only batch is parked after two tries', async (place) => {
    const asked: number[] = [];
    const r = rig({ pacing: { batchSize: 3 }, check: asking(rejects(place - 1), asked) });
    expect(await r.run(3)).toMatchObject({ answered: 2, parked: 1, stopped: 'done' });
    expect(count(asked, place - 1)).toBe(2);
    // The rests its failures caused are lifted.
    expect(r.account().cooldownUntil).toBe(0);
  });

  it('a retried batch gives up only on the number that fails again, not on those after it', async () => {
    const asked: number[] = [];
    let down = true;
    const r = rig({
      pacing: { batchSize: 4 },
      check: async (batch) => {
        if (batch.length === 4 && batch[0]!.e164 === numbers(1)[0]!.e164 && down) {
          down = false;
          throw new Error('connection lost');
        }
        return asking(rejects(1), asked)(batch);
      },
    });
    expect(await r.run(8)).toMatchObject({ answered: 7, parked: 1, stopped: 'done' });
    for (let i = 0; i < 8; i += 1) expect(count(asked, i), `number ${i}`).toBe(1);
  });

  it('a number that is always throttled is asked behind the numbers of its batch that were not', async () => {
    const asked: number[] = [];
    const stop = new AbortController();
    const r = rig({
      pacing: { batchSize: 10 },
      check: asking((index) => {
        if (index === 0) throw new RateLimited('slow down', HOUR);
      }, asked),
    });
    const summary = await r.run(20, {
      signal: stop.signal,
      sleep: (ms, signal) => {
        if (r.clock.now() > NOON + 3 * DAY) stop.abort();
        return r.clock.sleep(ms, signal);
      },
    });
    expect(summary).toMatchObject({ stopped: 'aborted', answered: 19, remaining: 1 });
    expect(asked.slice(0, 21)).toEqual([0, ...Array.from({ length: 19 }, (_, i) => i + 1), 0]);
  });
});

describe('a batch that is out at midnight', () => {
  const midnight = nextLocalMidnight(NOON);
  const eve = midnight - MINUTE;

  it('counts for both days, because nobody knows how much of it was asked on which', async () => {
    const r = rig({
      pacing: { batchSize: 3, dailyCap: 5 },
      start: eve,
      check: async (batch) => {
        await r.clock.sleep(2 * MINUTE);
        return yes(batch);
      },
    });
    expect(await r.run(20, { wait: false })).toMatchObject({ answered: 5, stopped: 'blocked', blockedBy: ['daily_cap'] });
    expect(r.lookups.map(({ e164s }) => e164s.length)).toEqual([3, 2]);
    expect(r.account()).toMatchObject({ day: localDay(midnight), usedToday: 5 });
  });

  it('is not taken for one that is still out when the clock was set back while it was', async () => {
    const r = rig({
      check: async (batch) => {
        r.clock.advance(-5 * MINUTE);
        return yes(batch);
      },
    });
    await r.run(2, { wait: false });
    expect(r.account()).toMatchObject({ usedToday: 2, lastBatchMs: 0 });
  });

  it.each([
    ['fails', () => new Error('connection lost')],
    ['is throttled', () => new RateLimited('slow down', MINUTE)],
  ])('counts for both days when it %s', async (_name, error) => {
    const r = rig({
      start: eve,
      check: async () => {
        await r.clock.sleep(2 * MINUTE);
        throw error();
      },
    });
    await r.run(2, { wait: false });
    expect(r.account()).toMatchObject({ day: localDay(midnight), usedToday: 2 });
  });

  it.each([
    ['at once', MINUTE],
    // The computer slept while the batch was out.
    ['in the morning', 9 * HOUR],
  ])('counts for the new day when the program was killed and is started again %s', async (_name, later) => {
    const asked = Promise.withResolvers<void>();
    const killed = rig({
      start: eve,
      check: () => {
        asked.resolve();
        return never();
      },
    });
    for (const name of ['a', 'b']) killed.store.saveAccount(accountState({ usedToday: 7, lastBatchMs: SECOND, name }));
    void killed.start(2);
    await asked.promise;

    // Stopped before it asks anything, so that only the count of the killed run shows.
    const stop = new AbortController();
    stop.abort();
    const next = (start: number) => rig({ store: killed.store, start, accounts: ['a', 'b'] }).run(2, { signal: stop.signal });
    await next(midnight + later);
    expect(killed.account()).toMatchObject({ day: localDay(midnight), usedToday: 2, lastBatchMs: SECOND });
    // It was not this account's batch.
    expect(killed.account('b')).toEqual(accountState({ usedToday: 7, lastBatchMs: SECOND, name: 'b' }));
    // Once: neither the next run of that day nor the one a day later adds anything.
    await next(midnight + later + HOUR);
    expect(killed.account().usedToday).toBe(2);
    const dayAfter = rig({ store: killed.store, start: midnight + later + DAY, pacing: { dailyCap: 2 } });
    expect(await dayAfter.run(2)).toMatchObject({ answered: 2 });
    expect(dayAfter.lookups[0]?.at).toBe(midnight + later + DAY);
  });

  it('counts for its own day only when it ended before midnight, answered or not', async () => {
    const down = rig({ start: eve - MINUTE, check: () => Promise.reject(new Error('connection lost')) });
    await down.run(2, { wait: false });
    expect(down.account()).toMatchObject({ day: localDay(NOON), usedToday: 2 });
    const next = rig({ store: down.store, start: midnight + HOUR });
    await next.run(2);
    expect(next.account()).toMatchObject({ day: localDay(midnight), usedToday: 2 });
  });
});

describe('an account that cannot open a session', () => {
  it.each([2, 3, 6, 8, 20])('leaves its numbers to a healthy account (%i new numbers, 10 that failed before)', async (fresh) => {
    const r = rig({
      pacing: { batchSize: 1 },
      accounts: ['a', 'b'],
      open: (account) => {
        if (account === 'a') throw new Error('cannot reach the server');
      },
    });
    r.store.recordFailedChecks('telegram', numbers(fresh + 10).slice(fresh).map((n) => n.e164), NOON - DAY);
    const summary = await r.run(fresh + 10);
    expect(summary).toMatchObject({ answered: fresh + 10, remaining: 0, parkedBatches: 0, stopped: 'done' });
    expect(new Set(r.lookups.map((lookup) => lookup.account))).toEqual(new Set(['b']));
    expect(r.account('a').usedToday).toBe(0);
    // It says nothing about the numbers, so none is remembered as failed.
    expect(r.store.failedChecks('telegram').size).toBe(0);
  });

  it.each([
    ['fails', () => new Error('cannot reach the server')],
    ['is throttled', () => new RateLimited('slow down', 1)],
  ])('is not charged, and not opened again and again, when opening %s', async (_name, error) => {
    const stop = new AbortController();
    const r = rig({
      pacing: { errorCooldownMs: 0 },
      open: (_account, attempt) => {
        if (attempt === 3) stop.abort();
        throw error();
      },
    });
    await r.run(4, { signal: stop.signal });
    expect(r.opens).toHaveLength(3);
    for (const [i, { at }] of r.opens.entries()) if (i > 0) expect(at - r.opens[i - 1]!.at).toBeGreaterThanOrEqual(INTERVAL);
    expect(r.lookups).toEqual([]);
    expect(r.account().usedToday).toBe(0);
  });

  it('is dropped after three failures in a row, with every number left unfinished', async () => {
    const r = rig({ open: () => Promise.reject(new Error('cannot reach the server')) });
    expect(await r.run(4)).toMatchObject({ stopped: 'no_accounts', errors: MAX_CONSECUTIVE_ERRORS, attempted: 0, parked: 0, remaining: 4 });
    expect(r.opens).toHaveLength(MAX_CONSECUTIVE_ERRORS);
  });
});

describe('time limits on adapter calls', () => {
  const { openMs, checkMs } = callLimits('telegram', { options: {} }, 2);

  it('a lookup that never returns ends as an unexpected error; its session is closed and its late answer ignored', async () => {
    const late = Promise.withResolvers<Map<string, CheckStatus>>();
    const r = rig({ check: (batch, call) => (call === 1 ? late.promise : yes(batch)) });
    const summary = await r.run(4);
    expect(r.lookups.map(({ at }) => at)).toEqual([NOON, NOON + checkMs + 10 * MINUTE, NOON + checkMs + 10 * MINUTE + INTERVAL]);
    expect(r.logs.join('\n')).toContain('a: error (1/3): no answer within 4 min');
    expect(r.closed).toHaveLength(2);
    expect(summary).toMatchObject({ answered: 4, errors: 1, stopped: 'done' });
    expect(r.account().usedToday).toBe(6);

    late.resolve(new Map(numbers(2).map((n) => [n.e164, 'not_found'])));
    await late.promise;
    for (const n of numbers(4)) expect(r.store.getResult(n.e164, 'telegram')?.status).toBe('yes');
  });

  it('a session that never opens is an error of the account, sends nothing, and is closed if it opens after all', async () => {
    const late = Promise.withResolvers<void>();
    const r = rig({ open: (_account, attempt) => (attempt === 1 ? late.promise : undefined) });
    const summary = await r.run(2);
    expect(r.lookups.map(({ at }) => at)).toEqual([NOON + openMs + 10 * MINUTE]);
    expect(r.logs.join('\n')).toContain('a: error (1/3): the session did not open within 3 min');
    expect(summary).toMatchObject({ answered: 2, errors: 1, stopped: 'done' });
    expect(r.account().usedToday).toBe(2);
    expect(r.closed).toHaveLength(1);

    late.resolve();
    await new Promise((resolve) => setImmediate(resolve));
    expect(r.closed).toHaveLength(2);
  });

  it('bounds the wait after one Ctrl-C', async () => {
    const stop = new AbortController();
    const r = rig({
      check: () => {
        stop.abort();
        return never();
      },
    });
    expect(await r.run(4, { signal: stop.signal })).toMatchObject({ stopped: 'aborted', answered: 0, remaining: 4 });
    expect(r.clock.now()).toBe(NOON + checkMs);
  });

  it('gives a Viber batch the time its options and size ask for', async () => {
    const viber = (syncTimeoutMs?: number, count = 100) => callLimits('viber', { options: syncTimeoutMs === undefined ? {} : { syncTimeoutMs } }, count).checkMs;
    expect(viber()).toBeGreaterThan(30 * MINUTE);
    expect(viber(HOUR) - viber()).toBe(57 * MINUTE);
    expect(viber(undefined, 200)).toBeGreaterThan(viber());
    // A batch that takes most of it is answered, not cut off.
    const r = rig({
      app: 'viber',
      check: async (batch) => {
        await r.clock.sleep(viber(undefined, 2) - SECOND);
        return yes(batch);
      },
    });
    expect(await r.run(2)).toMatchObject({ answered: 2, errors: 0 });
  });

  it('lets WhatsApp use the whole configured connection time', () => {
    const open = (options: Record<string, unknown>) => callLimits('whatsapp', { options }, 0).openMs;
    expect(open({ connectTimeoutMs: 15 * MINUTE })).toBeGreaterThan(15 * MINUTE);
    expect(open({})).toBeGreaterThan(MINUTE);
  });

  it('Ctrl-C while the session is opening sends nothing, charges nothing and blames nobody', async () => {
    const stop = new AbortController();
    const r = rig({
      open: async () => {
        stop.abort();
        await r.clock.sleep(SECOND);
      },
    });
    expect(await r.run(4, { signal: stop.signal })).toMatchObject({ stopped: 'aborted', attempted: 0, errors: 0, remaining: 4 });
    expect(r.lookups).toEqual([]);
    expect(r.closed).toEqual(['a']);
    expect(r.account()).toMatchObject({ usedToday: 0, nextAllowedAt: 0, cooldownUntil: 0 });
    expect(r.store.unansweredSince('telegram').size).toBe(0);
  });

  it('a session that still does not open after Ctrl-C is given up on, and sends nothing when it opens after all', async () => {
    const stop = new AbortController();
    const slow = Promise.withResolvers<void>();
    const r = rig({
      pacing: { maxParallelAccounts: 2 },
      open: () => {
        stop.abort();
        return slow.promise;
      },
    });
    expect(await r.run(2, { signal: stop.signal })).toMatchObject({ stopped: 'aborted', attempted: 0, remaining: 2 });
    slow.resolve();
    await new Promise((resolve) => setImmediate(resolve));
    expect(r.lookups).toEqual([]);
    expect(r.closed).toEqual(['a']);
    expect(r.account().usedToday).toBe(0);
  });
});

describe('waiting and a clock that is not steady', () => {
  it('looks at the clock at least once a minute during a long rest, without reporting every look', async () => {
    const r = rig({ check: (batch, call) => (call === 1 ? Promise.reject(new RateLimited('slow down', 7 * HOUR)) : yes(batch)) });
    await r.run(2);
    expect(r.lookups.map(({ at }) => at)).toEqual([NOON, NOON + 7 * HOUR]);
    expect(Math.max(...r.sleeps)).toBeLessThanOrEqual(CLOCK_CHECK_MS);
    expect(r.events.filter((event) => event.waiting !== undefined)).toHaveLength(1);
    expect(r.logs.filter((line) => line.includes('all accounts are resting'))).toHaveLength(1);
  });

  it('resumes at once when the computer slept past the end of the rest', async () => {
    let slept = false;
    const r = rig({ check: (batch, call) => (call === 1 ? Promise.reject(new RateLimited('slow down', 5 * HOUR)) : yes(batch)) });
    await r.run(2, {
      sleep: (ms, signal) => {
        if (!slept) r.clock.advance(9 * HOUR);
        slept = true;
        return r.clock.sleep(ms, signal);
      },
    });
    expect(r.lookups[1]?.at).toBe(NOON + 9 * HOUR + CLOCK_CHECK_MS);
  });

  it('cuts back a pause that a wrong clock left far in the future', async () => {
    const r = rig({ pacing: { jitterMs: MINUTE } });
    r.store.saveAccount(accountState({ nextAllowedAt: NOON + 30 * DAY }));
    expect(await r.run(2, { wait: false })).toMatchObject({ answered: 2 });
    expect(r.lookups.map(({ at }) => at)).toEqual([NOON + INTERVAL + MINUTE]);
  });

  it('does the same when the clock is corrected backwards during the pause', async () => {
    let corrected = false;
    const r = rig();
    await r.run(4, {
      sleep: (ms, signal) => {
        if (!corrected) r.clock.t -= 30 * DAY;
        corrected = true;
        return r.clock.sleep(ms, signal);
      },
    });
    expect(r.lookups).toHaveLength(2);
    expect(r.lookups[1]!.at).toBeLessThanOrEqual(NOON - 30 * DAY + CLOCK_CHECK_MS + INTERVAL);
    expect(r.lookups[1]!.at).toBeGreaterThanOrEqual(NOON - 30 * DAY + INTERVAL);
  });

  it('starts a new allowance at local midnight, and only then', async () => {
    const stop = new AbortController();
    const start = nextLocalMidnight(NOON) - 10 * MINUTE;
    // Stops a run that would never get its new allowance, so the test fails instead of hanging.
    const r = rig({ pacing: { dailyCap: 2 }, start });
    await r.run(6, {
      signal: stop.signal,
      sleep: (ms, signal) => {
        if (r.clock.now() > start + 3 * DAY) stop.abort();
        return r.clock.sleep(ms, signal);
      },
    });
    const midnight = nextLocalMidnight(NOON);
    expect(r.lookups.map(({ at }) => at)).toEqual([start, midnight, nextLocalMidnight(midnight)]);
    expect(r.account()).toMatchObject({ day: localDay(nextLocalMidnight(midnight)), usedToday: 2 });
  });

  it('keeps today\'s usage when a time zone change makes the day look earlier', async () => {
    const r = rig({ pacing: { dailyCap: 2 } });
    const tomorrow = nextLocalMidnight(NOON);
    r.store.saveAccount(accountState({ day: localDay(tomorrow), usedToday: 2 }));
    expect(await r.run(2, { wait: false })).toMatchObject({
      attempted: 0,
      stopped: 'blocked',
      blockedBy: ['daily_cap'],
      // The usage belongs to the later day, so it stops counting when that day is over.
      resumeAt: nextLocalMidnight(tomorrow),
    });
  });
});

describe('a clock that goes back to the day before', () => {
  const midnight = nextLocalMidnight(NOON);

  it.each([
    ['between two runs', false],
    ['during a batch', true],
  ])('%s: the account waits for the day it already counts, because the usage of the other one is forgotten', async (_name, during) => {
    const start = midnight - 80 * MINUTE;
    const r = rig({
      pacing: { batchSize: 1, dailyCap: 3, minIntervalMs: 30 * MINUTE },
      start,
      check: (batch, call) => {
        // The fourth lookup is the first one after midnight.
        if (during && call === 4) r.clock.t -= 3 * HOUR;
        return yes(batch);
      },
    });
    const stop = new AbortController();
    await r.run(20, {
      signal: stop.signal,
      sleep: (ms, signal) => {
        if (r.lookups.length === 4) stop.abort();
        return r.clock.sleep(ms, signal);
      },
    });
    expect(r.lookups).toHaveLength(4);
    if (!during) r.clock.t -= 3 * HOUR;
    r.lookups.length = 0;
    expect(await r.run(20, { wait: false })).toMatchObject({ stopped: 'blocked', blockedBy: ['daily_cap'], resumeAt: midnight, attempted: 0 });
    // A run that waits goes on at midnight, with what is left of that day.
    await r.run(6);
    expect(r.lookups[0]?.at).toBe(midnight);
    expect(r.lookups.filter(({ at }) => localDay(at) === localDay(midnight))).toHaveLength(2);
  });
});

describe('answers an upgrade marked for a re-check', () => {
  /** A schema-3 not_found from an hour ago, as the upgrade leaves it. */
  function marked(check?: RigOptions['check']) {
    const r = rig({ app: 'whatsapp', ...(check === undefined ? {} : { check }) });
    const e164 = numbers(1)[0]!.e164;
    r.store.saveResults('whatsapp', new Map([[e164, 'not_found']]), NOON - HOUR);
    r.store.db.exec('UPDATE results SET needs_recheck = 1');
    return { ...r, e164 };
  }

  it('are never fresh, however young, and are reported as the old answer, stale', () => {
    expect(isFresh({ status: 'not_found', checkedAt: NOON }, NOON, DAY)).toBe(true);
    expect(isFresh({ status: 'not_found', checkedAt: NOON, needsRecheck: true }, NOON, DAY)).toBe(false);

    const r = marked();
    const entries = numbers(1).map((phone) => ({ input: phone.e164, phone }));
    const [row] = buildReport(r.store, entries, ['whatsapp'], { now: NOON, maxAgeMs: 30 * DAY });
    expect(row?.statuses.whatsapp).toBe('not_found');
    expect(row?.observations.whatsapp).toEqual({ checkedAt: NOON - HOUR, stale: true });
  });

  it('are asked again by the next run, once', async () => {
    const r = marked();
    const summary = await r.run(1);
    expect(summary).toMatchObject({ needed: 1, conclusive: 1, retainedStale: 0 });
    expect(r.store.getResult(r.e164, 'whatsapp')).toEqual({ status: 'yes', checkedAt: NOON });
    expect(summary.results.get(r.e164)).toEqual({ status: 'yes', checkedAt: NOON });
    expect(await r.run(1)).toMatchObject({ needed: 0 });
    expect(r.lookups).toHaveLength(1);
  });

  it.each([
    ['fails', () => Promise.reject(new Error('connection lost'))],
    ['brings no answer', () => new Map<string, CheckStatus>()],
  ])('stay, still marked, when the lookup %s', async (_name, check) => {
    const r = marked(check);
    const summary = await r.run(1, { wait: false });
    expect(summary).toMatchObject({ conclusive: 0, retainedStale: 1 });
    const kept = { status: 'not_found', checkedAt: NOON - HOUR, needsRecheck: true };
    expect(r.store.getResult(r.e164, 'whatsapp')).toEqual(kept);
    expect(summary.results.get(r.e164)).toEqual(kept);
  });
});

describe('a long list, run once a day up to the daily cap', () => {
  const total = 100;
  const silent = new Set(numbers(40).map((n) => n.e164));
  /** The first 40 numbers never get an answer. */
  const check = (batch: PhoneNumber[]) => new Map<string, CheckStatus>(batch.map((n) => [n.e164, silent.has(n.e164) ? 'unknown' : 'yes']));

  interface Daily {
    clock: VirtualClock;
    lookups: Lookup[];
    run(count: number, options: { wait: boolean; maxAgeMs: number }): Promise<AppRunSummary>;
  }

  /** Distinct numbers sent in the first `days` runs, one run a day. */
  async function triedAfter(r: Daily, days: number, maxAgeMs = 30 * DAY): Promise<number> {
    for (let day = 0; day < days; day += 1) {
      await r.run(total, { wait: false, maxAgeMs });
      r.clock.advance(DAY);
    }
    return new Set(r.lookups.flatMap((lookup) => lookup.e164s)).size;
  }

  it('tries every number, although the first ones stay unknown', async () => {
    const r = rig({ pacing: { batchSize: 10, dailyCap: 30 }, check });
    expect(await triedAfter(r, 4)).toBe(total);
    // Then the unknown ones again, longest ago first.
    r.lookups.length = 0;
    await triedAfter(r, 1);
    expect(r.lookups.flatMap((lookup) => lookup.e164s)).toEqual(numbers(40).slice(20).map((n) => n.e164).concat(numbers(10).map((n) => n.e164)));
  });

  it('tries every number, although the first answers go stale before the last ones are in', async () => {
    const r = rig({ pacing: { batchSize: 10, dailyCap: 20 } });
    expect(await triedAfter(r, 5, 3 * DAY - HOUR)).toBe(total);
  });

  it('tries every number, although the batch with the first one is always throttled', async () => {
    const first = numbers(1)[0]!.e164;
    const r = rig({
      pacing: { batchSize: 10, dailyCap: 20 },
      check: (batch) => (batch.some((n) => n.e164 === first) ? Promise.reject(new RateLimited('slow down', HOUR)) : yes(batch)),
    });
    expect(await triedAfter(r, 7)).toBe(total);
    // An attempt is not an answer.
    expect(r.store.getResult(first, 'telegram')).toBeUndefined();
    expect(r.store.unansweredSince('telegram').has(first)).toBe(true);
    expect(r.store.unansweredSince('telegram').has(numbers(20)[19]!.e164)).toBe(false);
  });

  it.each([
    ['numbers that failed once in an outage', [1, 1]],
    ['numbers that failed more often', [2, 3]],
  ])('a number that is always throttled does not hold up %s', async (_name, failures) => {
    const throttled = numbers(3)[2]!.e164;
    const r = rig({
      pacing: { batchSize: 1 },
      check: (batch) => (batch[0]!.e164 === throttled ? Promise.reject(new RateLimited('slow down', HOUR)) : yes(batch)),
    });
    r.store.saveResults('telegram', yes(numbers(2)), NOON);
    r.store.recordSent('telegram', [throttled], NOON - 3 * DAY);
    r.store.recordFailedChecks('telegram', [throttled], NOON - 3 * DAY);
    for (const [i, count] of failures.entries()) {
      for (let n = 0; n < count; n += 1) r.store.recordFailedChecks('telegram', [numbers(5)[3 + i]!.e164], NOON - 2 * DAY);
    }
    for (let day = 0; day < 3; day += 1) {
      await r.run(5, { wait: false });
      r.clock.advance(DAY);
    }
    // One throttle ends a run without waiting, so the first day goes to the number tried longest ago.
    expect(r.lookups.slice(0, 3).flatMap((lookup) => lookup.e164s)).toEqual([2, 3, 4].map((i) => numbers(5)[i]!.e164));
    expect(r.store.allResults('telegram').size).toBe(4);
  });

  it('a number the platform rejects is still sent alone, so its neighbours get their answers', async () => {
    const bad = numbers(1)[0]!.e164;
    const r = rig({
      pacing: { batchSize: 4 },
      check: (batch) => (batch.some((n) => n.e164 === bad) ? Promise.reject(new Error('response not understood')) : yes(batch)),
    });
    for (let day = 0; day < 4; day += 1) {
      await r.run(8, { wait: false });
      r.clock.advance(DAY);
    }
    expect(r.store.allResults('telegram').size).toBe(7);
    // Its first batch had neighbours; from then on it never has any again.
    expect(r.lookups.filter((lookup) => lookup.e164s.includes(bad)).slice(1).every((lookup) => lookup.e164s.length === 1)).toBe(true);
  });

  it('one run that waits gets to every other number too, those that failed before included', async () => {
    const first = numbers(1)[0]!.e164;
    const stop = new AbortController();
    const r = rig({
      pacing: { batchSize: 10, dailyCap: 20 },
      check: (batch) => (batch.some((n) => n.e164 === first) ? Promise.reject(new RateLimited('slow down', HOUR)) : yes(batch)),
    });
    r.store.recordFailedChecks('telegram', numbers(total).slice(95).map((n) => n.e164), NOON - DAY);
    const summary = await r.run(total, {
      signal: stop.signal,
      sleep: (ms, signal) => {
        if (r.clock.now() > NOON + 14 * DAY) stop.abort();
        return r.clock.sleep(ms, signal);
      },
    });
    // Only the ten numbers of the batch that is always throttled are left.
    expect(summary).toMatchObject({ stopped: 'aborted', answered: 90, remaining: 10 });
    expect(r.lookups.slice(1, 9).flatMap((lookup) => lookup.e164s)).not.toContain(first);
  });

  it('starts the next run with other numbers after a crash inside a lookup', async () => {
    const asked = Promise.withResolvers<void>();
    const crashed = rig({ check: () => {
      asked.resolve();
      return never();
    } });
    void crashed.start(6);
    await asked.promise;
    const next = rig({ store: crashed.store, start: NOON + DAY });
    await next.run(6);
    expect(next.lookups.flatMap((lookup) => lookup.e164s)).toEqual([2, 3, 4, 5, 0, 1].map((i) => numbers(6)[i]!.e164));
    expect(next.store.unansweredSince('telegram').size).toBe(0);
  });

  it('tries every number, although old answers in front cannot be refreshed', async () => {
    const r = rig({ app: 'whatsapp', pacing: { batchSize: 10, dailyCap: 30 }, check });
    // What an upgrade from 0.3.0 leaves: every answer marked for a re-check, the silent numbers with the oldest ones.
    for (const [i, n] of numbers(total).entries()) r.store.saveResults('whatsapp', new Map([[n.e164, 'not_found']]), NOON - 10 * DAY + i);
    r.store.db.exec('UPDATE results SET needs_recheck = 1');
    expect(await triedAfter(r, 4)).toBe(total);
    expect(r.store.getResult(numbers(1)[0]!.e164, 'whatsapp')).toEqual({ status: 'not_found', checkedAt: NOON - 10 * DAY, needsRecheck: true });
  });
});

describe('accounts that are out', () => {
  it('a banned account is never used again', async () => {
    const stop = new AbortController();
    let banned = false;
    const r = rig({
      accounts: ['a', 'b'],
      check: (batch, _call, account) => {
        if (account === 'b') return yes(batch);
        // Asked a second time: end the run, so that the assertion below fails instead of the run never ending.
        if (banned) stop.abort();
        banned = true;
        throw new AccountBanned('logged out');
      },
    });
    await r.run(8, { signal: stop.signal });
    expect(r.lookups.filter(({ account }) => account === 'a')).toHaveLength(1);
    expect(r.lookups.filter(({ account }) => account === 'b')).toHaveLength(4);
    expect(r.opens.filter(({ account }) => account === 'a')).toHaveLength(1);
  });

  it('a run that ends because no account is usable reports them as disabled', async () => {
    const r = rig();
    r.store.saveAccount(accountState({ disabledReason: 'logged out' }));
    expect(await r.run(4)).toMatchObject({ stopped: 'no_accounts', attempted: 0 });
    expect(r.events.at(-1)).toMatchObject({ remaining: 4, accounts: [{ account: 'a', state: 'disabled' }] });
  });
});

describe('text from a server', () => {
  const HOSTILE = `M_BAD\u001b[2J\u001b]0;title\u0007\u202e\r\nfor +8490\u001b[0m1234567 ${'x'.repeat(2000)}`;

  it.each([
    ['an error', () => new Error(HOSTILE)],
    ['a ban', () => new AccountBanned(HOSTILE)],
  ])('in %s reaches the log and the database as one plain, bounded, masked line', async (_name, error) => {
    const r = rig({ check: () => Promise.reject(error()) });
    await r.run(1, { wait: false });
    const texts = [...r.logs, r.account().disabledReason ?? ''];
    expect(texts.join('')).toContain('M_BAD');
    for (const text of texts) {
      expect(text).not.toMatch(/[\p{Cc}\p{Cf}]/u);
      expect(text).not.toMatch(/1234567|title/);
      expect(text.length).toBeLessThan(700);
    }
  });
});

describe('adapter log lines', () => {
  it('reach the log with every phone number masked', async () => {
    const logs: string[] = [];
    const store = new Store(':memory:');
    stores.push(store);
    await runChecks({
      store,
      config: configWith(),
      numbers: numbers(1),
      apps: ['telegram'],
      maxAgeMs: DAY,
      wait: false,
      loadAdapter: async (app) => ({
        app,
        async login() {},
        async open(ctx) {
          ctx.log('restored\u001b[2J the session of +84901234567');
          return {
            async check(batch) {
              ctx.log('could not delete the contact 0912 345 678');
              return yes(batch);
            },
            async close() {},
          };
        },
      }),
      listAccounts: () => ['a'],
      accountDir: () => '/unused',
      log: (message) => logs.push(message),
    });
    const text = logs.join('\n');
    expect(text).toContain('telegram: a: restored  the session of +8490****567');
    expect(text).toContain('telegram: a: could not delete the contact 09123****678');
    expect(text).not.toMatch(/901234567|0912 345 678|0912345678/);
  });
});
