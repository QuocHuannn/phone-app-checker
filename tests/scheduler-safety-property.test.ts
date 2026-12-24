import { describe, expect, it } from 'vitest';
import { DEFAULT_APPS, type Config } from '../src/config.ts';
import { callLimits, describeRun, runChecks, type AppRunSummary } from '../src/scheduler.ts';
import { localDay, Store } from '../src/store.ts';
import { AccountBanned, RateLimited, type Adapter, type CheckStatus, type PhoneNumber } from '../src/types.ts';
import { Prng } from './helpers/prng.ts';
import { VirtualClock } from './helpers/virtual-clock.ts';

/*
 * Property, for one app, on a clock that only moves forward and with a pacing configuration that does not change.
 * Whatever the platform and the person at the keyboard do, for every account
 *   (a) a lookup starts at least `minIntervalMs` after the last one started, and, unless the process was killed in
 *       between, at least that long after the last one ended or was given up on (time limit, Ctrl-C),
 *   (b) the numbers sent in one local day never exceed `dailyCap`,
 *   (c) nothing is sent after a ban or after Ctrl-C,
 * and after every run that was not killed
 *   (d) every number is either answered or counted as unfinished.
 * Jitter, throttle rests, clock changes and the order of the numbers have tests of their own. The oracle sits in the
 * adapter double: it counts what a platform would count and reads no scheduler state.
 */

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MAX_AGE = 30 * DAY;
const START = new Date(2026, 9, 8, 21, 0, 0).getTime();
const GRACE = 2 * MINUTE;
const SCENARIOS = 250;

const never = <T>() => new Promise<T>(() => {});
const conclusive = (status: string | undefined) => status === 'yes' || status === 'not_found';

/** How often each kind of trouble really happened, so that a pass is never an empty one. */
interface Seen {
  lookups: number;
  throttles: number;
  errors: number;
  hangs: number;
  abandoned: number;
  openFailures: number;
  kills: number;
  aborts: number;
  parked: number;
  capped: number;
}

/** What one account has done, as its platform sees it, across every process start. */
interface Ledger {
  lastStart: number;
  lastEnd: number;
  /** Set while a lookup hangs: when it started and how many numbers it has. */
  hung: { at: number; limit: number } | undefined;
  sentOn: Map<string, number>;
  banned: boolean;
}

async function scenario(seed: number, seen: Seen): Promise<string[]> {
  const prng = new Prng(seed * 7919);
  const store = new Store(':memory:');
  const pacing = {
    batchSize: prng.range(1, 4),
    dailyCap: prng.range(2, 14),
    minIntervalMs: prng.pick([30 * SECOND, 2 * MINUTE, 10 * MINUTE]),
    jitterMs: prng.pick([0, MINUTE]),
    rateLimitCooldownMs: prng.pick([MINUTE, HOUR, 6 * HOUR]),
    errorCooldownMs: prng.pick([0, MINUTE, 10 * MINUTE]),
    maxParallelAccounts: prng.range(1, 3),
  };
  const apps = structuredClone(DEFAULT_APPS);
  Object.assign(apps.telegram, pacing);
  const config: Config = { defaultRegion: 'VN', dataDir: '/unused', maxAgeDays: 30, theme: 'auto', apps };
  const accounts = ['a', 'b', 'c'].slice(0, prng.range(1, 3));
  const numbers: PhoneNumber[] = Array.from({ length: prng.range(1, 30) }, (_, i) => ({ e164: `+8490300${String(i).padStart(4, '0')}`, country: 'VN' }));
  // Numbers a platform always rejects, and an account that may never open.
  const poison = new Set(numbers.filter(() => prng.chance(0.1)).map((n) => n.e164));
  const broken = prng.chance(0.2) ? prng.pick(accounts) : undefined;
  const ledgers = new Map(accounts.map((name): [string, Ledger] => [name, { lastStart: -Infinity, lastEnd: -Infinity, hung: undefined, sentOn: new Map(), banned: false }]));
  const violations: string[] = [];
  let at = START;

  for (let run = prng.range(2, 6); run > 0; run -= 1) {
    // Every process has a clock of its own: once one is killed, nothing it was waiting for ever happens.
    const clock = new VirtualClock(at);
    const stop = new AbortController();
    let stoppedAt = Infinity;
    stop.signal.addEventListener('abort', () => (stoppedAt = clock.now()));
    const killed = Promise.withResolvers<never>();
    const kill = <T>(): Promise<T> => {
      seen.kills += 1;
      killed.reject(new Error('killed'));
      return never<T>();
    };
    /** Numbers a platform answered for in this run, with the answer (a number left out of an answer is `unknown`). */
    const answered = new Map<string, CheckStatus>();

    const adapter: Adapter = {
      app: 'telegram',
      async login() {},
      async open({ account }) {
        if (prng.chance(0.03)) stop.abort();
        await clock.sleep(prng.range(0, 20) * SECOND);
        const roll = prng.next();
        if (account === broken || roll < 0.08) {
          seen.openFailures += 1;
          throw new Error('cannot reach the server');
        }
        if (roll < 0.11) throw new RateLimited('slow down', prng.pick([undefined, SECOND]));
        if (roll < 0.13) return never();
        if (roll < 0.15) return kill();
        return {
          async check(batch) {
            const ledger = ledgers.get(account)!;
            const start = clock.now();
            // Still running, so the hung lookup before this one was ended by its time limit.
            if (ledger.hung !== undefined) ledger.lastEnd = ledger.hung.at + ledger.hung.limit;
            ledger.hung = undefined;
            const day = localDay(start);
            const sent = (ledger.sentOn.get(day) ?? 0) + batch.length;
            const where = `seed ${seed}, account ${account}`;
            if (start - ledger.lastStart < pacing.minIntervalMs) violations.push(`${where}: a lookup ${start - ledger.lastStart} ms after the last one`);
            if (start - ledger.lastEnd < pacing.minIntervalMs) violations.push(`${where}: a lookup ${start - ledger.lastEnd} ms after the last one ended`);
            if (sent > pacing.dailyCap) violations.push(`${where}: ${sent} numbers on ${day}, the cap is ${pacing.dailyCap}`);
            if (stop.signal.aborted) violations.push(`${where}: a lookup after Ctrl-C`);
            if (ledger.banned) violations.push(`${where}: used after its ban`);
            ledger.lastStart = start;
            ledger.sentOn.set(day, sent);
            seen.lookups += 1;
            if (sent === pacing.dailyCap) seen.capped += 1;

            const outcome = prng.next();
            if (outcome < 0.04) return kill();
            if (outcome < 0.07) {
              seen.hangs += 1;
              ledger.hung = { at: start, limit: callLimits('telegram', config.apps.telegram, batch.length).checkMs };
              // Whoever watches a run that hangs tends to press Ctrl-C.
              if (prng.chance(0.5)) {
                seen.aborts += 1;
                void clock.sleep(prng.range(1, 60) * SECOND).then(() => stop.abort());
              }
              return never();
            }
            if (outcome < 0.1) {
              seen.aborts += 1;
              stop.abort();
            }
            await clock.sleep(prng.range(0, 90) * SECOND);
            ledger.lastEnd = clock.now();
            if (outcome > 0.85 || batch.some((n) => poison.has(n.e164))) {
              seen.errors += 1;
              throw new Error('response not understood');
            }
            const answers = new Map<string, CheckStatus>();
            for (const n of batch) if (prng.chance(0.9)) answers.set(n.e164, prng.pick<CheckStatus>(['yes', 'not_found', 'not_found', 'unknown']));
            if (outcome > 0.7) {
              seen.throttles += 1;
              for (const [e164, status] of answers) answered.set(e164, status);
              throw new RateLimited('slow down', prng.pick([undefined, SECOND, 5 * MINUTE, 8 * HOUR]), answers);
            }
            if (outcome > 0.68) {
              ledger.banned = true;
              throw new AccountBanned('logged out');
            }
            for (const n of batch) answered.set(n.e164, answers.get(n.e164) ?? 'unknown');
            return answers;
          },
          async close() {
            if (prng.chance(0.05)) await never();
          },
        };
      },
    };

    const before = store.allResults('telegram');
    const needed = numbers.filter((n) => {
      const old = before.get(n.e164);
      return !(old !== undefined && conclusive(old.status) && at - old.checkedAt < MAX_AGE);
    });
    let summary: AppRunSummary | undefined;
    try {
      const running = runChecks({
        store,
        config,
        numbers,
        apps: ['telegram'],
        maxAgeMs: MAX_AGE,
        wait: prng.chance(0.5),
        signal: stop.signal,
        loadAdapter: async () => adapter,
        listAccounts: () => accounts,
        accountDir: () => '/unused',
        now: clock.now,
        sleep: (ms, signal) => (prng.chance(0.0005) ? kill() : clock.sleep(ms, signal)),
        callTimer: clock.sleep,
        // Longer than any lookup that answers, so that after Ctrl-C only the ones that hang are given up on.
        closeTimeoutMs: GRACE,
        random: () => prng.next(),
      });
      [summary] = await clock.drive(Promise.race([running, killed.promise]));
    } catch (error) {
      if ((error as Error).message !== 'killed') throw error;
    }
    for (const ledger of ledgers.values()) {
      if (ledger.hung === undefined) continue;
      if (summary !== undefined) {
        const limit = ledger.hung.at + ledger.hung.limit;
        const givenUp = stoppedAt + GRACE;
        if (pacing.maxParallelAccounts > 1 && givenUp < limit) seen.abandoned += 1;
        ledger.lastEnd = pacing.maxParallelAccounts > 1 ? Math.min(limit, givenUp) : limit;
      }
      ledger.hung = undefined;
    }
    if (summary !== undefined) {
      const unfinished = needed.filter((n) => !answered.has(n.e164));
      const where = `seed ${seed}, ${summary.stopped}`;
      if (summary.needed !== needed.length) violations.push(`${where}: needed ${summary.needed}, not ${needed.length}`);
      if (summary.remaining !== unfinished.length) violations.push(`${where}: ${summary.remaining} left, but ${unfinished.length} have no answer`);
      if (summary.answered !== answered.size) violations.push(`${where}: ${summary.answered} answered, not ${answered.size}`);
      if (summary.stopped === 'done' && summary.parked !== unfinished.length) violations.push(`${where}: finished with ${unfinished.length} unanswered, ${summary.parked} parked`);
      if (unfinished.length > 0 && !describeRun([summary]).incomplete) violations.push(`${where}: unfinished work is not reported`);
      for (const [e164, status] of answered) {
        if (conclusive(status) && store.getResult(e164, 'telegram')?.status !== status) violations.push(`${where}: an answer was lost`);
      }
      seen.parked += summary.parked;
    }
    at = clock.now() + prng.pick([0, SECOND, 10 * MINUTE, 5 * HOUR, DAY]);
  }
  store.close();
  return violations;
}

describe('no account is ever asked too soon or too often', () => {
  it(`holds over ${SCENARIOS} random scenarios with errors, throttles, bans, hung calls, Ctrl-C, kills and restarts`, async () => {
    const seen: Seen = { lookups: 0, throttles: 0, errors: 0, hangs: 0, abandoned: 0, openFailures: 0, kills: 0, aborts: 0, parked: 0, capped: 0 };
    const violations: string[] = [];
    for (let seed = 1; seed <= SCENARIOS; seed += 1) violations.push(...(await scenario(seed, seen)));
    expect(violations.slice(0, 20), `${violations.length} violations`).toEqual([]);
    for (const [kind, count] of Object.entries(seen)) expect(count, kind).toBeGreaterThan(20);
  }, 120_000);
});
