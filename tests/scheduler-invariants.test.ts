import { describe, expect, it } from 'vitest';
import { askOneByOne } from '../src/adapters/one-by-one.ts';
import { DEFAULT_APPS, type Config } from '../src/config.ts';
import { callLimits, MAX_BATCH_FAILURES, MAX_CONSECUTIVE_ERRORS, runChecks, type AppRunSummary } from '../src/scheduler.ts';
import { localDay, nextLocalMidnight, Store } from '../src/store.ts';
import { AccountBanned, LookupFailed, LookupStopped, RateLimited, type Adapter, type CheckStatus, type PhoneNumber, type Session } from '../src/types.ts';
import { Prng } from './helpers/prng.ts';
import { VirtualClock } from './helpers/virtual-clock.ts';

/*
 * The two promises of the program, checked from the platform's side over random lives of one list: up to seven process
 * starts, most of them shortly before midnight, with throttles, errors, bans, hung calls, kills, Ctrl-C and clock
 * changes, on a platform that is asked number by number or about a whole batch at once.
 *
 * Paced and capped, for every account:
 *   - a batch starts at least `minIntervalMs` after the last one ended (after it started, if the program was killed),
 *   - after a throttle not before the configured rest, or the longer wait the platform named; only a run that goes on
 *     waiting may try again earlier, once, after a wait no longer than the normal pause; after an error not before
 *     `errorCooldownMs`, unless the number turned out to be to blame,
 *   - on no day on the computer's clock are more than `dailyCap` numbers asked,
 *   - nothing is asked after a ban, no batch starts after Ctrl-C, and asked number by number no number is either.
 * Nothing lost, nothing asked needlessly:
 *   - every answer handed over is stored, and every other number is reported as unfinished,
 *   - no number is asked again after its answer, or in the same run after it was given up on,
 *   - no number is asked a second time in a run before all others had their first turn,
 *   - no account is dropped while it still brings answers,
 *   - once the trouble is over, every number the platform answers gets its answer, whatever the others do.
 *
 * The oracle sits in the adapter double and reads no scheduler state. Two things are left out because nothing can be
 * promised there: a clock that goes back while a batch is out, and one that goes back after a kill, before the next start.
 */

/** More cases than the default: SCHEDULER_CASES=5000 npx vitest run tests/scheduler-invariants.test.ts --testTimeout=0 */
const CASES = Number(process.env.SCHEDULER_CASES ?? 400);
const FIRST_SEED = Number(process.env.SCHEDULER_SEED ?? 1);

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MAX_AGE = 30 * DAY;
const EVENING = new Date(2026, 9, 8, 20, 0, 0).getTime();

const never = <T>() => new Promise<T>(() => {});
const conclusive = (status: CheckStatus | undefined): boolean => status === 'yes' || status === 'not_found';

/** What is counted, so that a pass is never an empty one. */
const EVENTS = [
  'runs', 'batches', 'asked', 'throttles', 'errors', 'bans', 'hangs', 'kills', 'killsPastMidnight', 'interrupts', 'stoppedPartway',
  'clockAhead', 'clockBack', 'pastMidnight', 'fullDays', 'partial', 'givenUp', 'calmRuns',
] as const;
type Counts = Record<(typeof EVENTS)[number], number>;

/** What one account did, as its platform sees it, over all process starts. Times are `World.elapsed`. */
interface Ledger {
  lastStart: number;
  lastEnd: number;
  /** Earliest next batch after a throttle. */
  restUntil: number;
  /** The same for the next run, until another batch of this one came back. */
  fullRestUntil: number;
  /** Earliest next batch after an error, as long as no number was given up on since. */
  errorRest: { until: number; givenUp: number };
  /** A batch that never returns ends at this time. */
  hangsUntil: number | undefined;
  asked: Map<string, number>;
  /** Errors in a row in this run, without an answer in between. */
  trouble: number;
  banned: boolean;
}

class World {
  readonly prng: Prng;
  readonly store = new Store(':memory:');
  readonly violations: string[] = [];
  readonly single: boolean;
  readonly config: Config;
  readonly numbers: PhoneNumber[];
  readonly accounts: string[];
  /** Numbers that never get an answer: the platform always throttles or always fails at them. */
  readonly stubborn = new Map<string, 'throttled' | 'rejected'>();
  readonly ledgers: Map<string, Ledger>;
  /** When the last yes/not_found was handed over, on the computer's clock. */
  readonly known = new Map<string, number>();
  readonly seed: number;
  readonly counts: Counts;
  /** Time that really passed; `offset` is what the computer's clock adds to it, `ahead` the jumps forward alone. */
  time = EVENING;
  offset = 0;
  ahead = 0;
  latest = 0;
  calm = false;

  constructor(seed: number, counts: Counts) {
    this.seed = seed;
    this.counts = counts;
    const prng = (this.prng = new Prng(seed * 6007));
    this.single = prng.chance(0.65);
    const apps = structuredClone(DEFAULT_APPS);
    Object.assign(apps.telegram, {
      batchSize: prng.range(1, 10),
      dailyCap: prng.range(2, 20),
      minIntervalMs: prng.pick([30 * SECOND, 2 * MINUTE, 10 * MINUTE]),
      jitterMs: prng.pick([0, MINUTE]),
      rateLimitCooldownMs: prng.pick([MINUTE, HOUR, 3 * HOUR]),
      errorCooldownMs: prng.pick([0, MINUTE, 10 * MINUTE]),
      maxParallelAccounts: prng.range(1, 3),
    });
    this.config = { defaultRegion: 'VN', dataDir: '/unused', maxAgeDays: 30, theme: 'auto', apps };
    this.numbers = Array.from({ length: prng.range(1, 30) }, (_, i) => ({ e164: `+8490500${String(i).padStart(4, '0')}`, country: 'VN' }));
    for (const { e164 } of this.numbers) {
      // Asked about a whole batch, a platform that throttles does not say because of whom.
      if (prng.chance(0.08)) this.stubborn.set(e164, this.single && prng.chance(0.5) ? 'throttled' : 'rejected');
    }
    this.accounts = ['a', 'b', 'c'].slice(0, prng.range(1, 3));
    this.ledgers = new Map(
      this.accounts.map((name) => [
        name,
        { lastStart: -Infinity, lastEnd: -Infinity, restUntil: -Infinity, fullRestUntil: -Infinity, errorRest: { until: -Infinity, givenUp: 0 }, hangsUntil: undefined, asked: new Map(), trouble: 0, banned: false },
      ]),
    );
  }

  get pacing() {
    return this.config.apps.telegram;
  }

  violation(what: string): void {
    this.violations.push(`seed ${this.seed}: ${what}`);
  }

  /** What the computer's clock shows. */
  wall(time = this.time): number {
    const wall = time + this.offset;
    this.latest = Math.max(this.latest, wall);
    return wall;
  }

  /** Time as the program can know it: a clock that jumps ahead looks the same as a computer that slept. */
  elapsed(time = this.time): number {
    return time + this.ahead;
  }

  jumpAhead(): void {
    const by = this.prng.pick([MINUTE, HOUR, 9 * HOUR, 30 * HOUR]);
    this.offset += by;
    this.ahead += by;
    this.counts.clockAhead += 1;
  }

  /** At most as far as between the two ends of the world's time zones, counted from the latest time it ever showed. */
  jumpBack(): void {
    const by = Math.min(this.prng.pick([MINUTE, HOUR, 9 * HOUR, 26 * HOUR]), this.wall() - (this.latest - 26 * HOUR));
    if (by <= 0) return;
    this.offset -= by;
    this.counts.clockBack += 1;
  }
}

/** One process start. Returns undefined when it was killed. */
async function run(world: World, wait: boolean, stopAfter: number): Promise<AppRunSummary | undefined> {
  const { prng, store, counts, pacing, calm } = world;
  // Every process has timers of its own: once it is killed, nothing it was waiting for ever happens.
  const clock = new VirtualClock(world.time);
  const wall = (): number => {
    world.time = clock.now();
    return world.wall();
  };
  const elapsed = (): number => world.elapsed(clock.now());
  const trouble = (p: number): boolean => !calm && prng.chance(p);
  const stop = new AbortController();
  const killed = Promise.withResolvers<never>();
  const kill = <T>(): Promise<T> => {
    counts.kills += 1;
    killed.reject(new Error('killed'));
    return never<T>();
  };
  const interrupt = (): void => {
    if (!stop.signal.aborted) counts.interrupts += 1;
    stop.abort();
  };
  /** Batches out right now. */
  let out = 0;
  /** Numbers given up on, as the log says it. */
  let givenUp = 0;
  const answered = new Map<string, CheckStatus>();
  /** Without a fresh answer. One from a time that the clock has not reached yet is not trusted. */
  const needed = new Set<string>();
  const startedAt = wall();
  for (const { e164 } of world.numbers) {
    const age = startedAt - (world.known.get(e164) ?? -Infinity);
    if (age < 0 || age >= MAX_AGE) needed.add(e164);
  }
  const failures = new Map<string, number>();
  const hadTurn = new Set<string>();
  const finished = new Set<string>();

  const adapter: Adapter = {
    app: 'telegram',
    async login() {},
    async open({ account }) {
      const ledger = world.ledgers.get(account)!;
      if (ledger.banned) world.violation(`${account} was opened after its ban`);
      if (trouble(0.02)) interrupt();
      await clock.sleep(prng.range(0, 20) * SECOND);
      if (trouble(0.05) && out === 0) world.jumpBack();
      if (trouble(0.01)) return kill();
      if (trouble(0.06)) {
        ledger.trouble += 1;
        if (prng.chance(0.2)) return never();
        throw new Error('cannot reach the server');
      }
      return { check: (batch, signal) => check(account, ledger, batch, signal), close: () => (trouble(0.03) ? never() : Promise.resolve()) } satisfies Session;
    },
  };

  async function check(account: string, ledger: Ledger, batch: PhoneNumber[], signal: AbortSignal | undefined): Promise<Map<string, CheckStatus>> {
    const startDay = localDay(wall());
    const start = elapsed();
    if (ledger.hangsUntil !== undefined) {
      ledger.lastEnd = ledger.hangsUntil;
      ledger.fullRestUntil = -Infinity;
    }
    ledger.hangsUntil = undefined;
    const sooner = (what: string, since: number, rest: number) => {
      if (start < since + rest) world.violation(`${account} was asked ${start - since} ms after ${what}, not ${rest}`);
    };
    sooner('its last batch began', ledger.lastStart, pacing.minIntervalMs);
    sooner('its last batch ended', ledger.lastEnd, pacing.minIntervalMs);
    sooner('the end of its rest', ledger.restUntil, 0);
    if (givenUp === ledger.errorRest.givenUp) sooner('the end of its rest after an error', ledger.errorRest.until, 0);
    if (ledger.banned) world.violation(`${account} was asked after its ban`);
    if (stop.signal.aborted) world.violation(`${account} was sent a batch after Ctrl-C`);
    if (batch.length === 0 || batch.length > pacing.batchSize) world.violation(`a batch of ${batch.length}`);
    ledger.lastStart = start;
    counts.batches += 1;
    out += 1;

    const ask = (e164: string): void => {
      if (stop.signal.aborted) world.violation(`${e164} was asked after Ctrl-C`);
      const at = wall();
      const day = localDay(at);
      const total = (ledger.asked.get(day) ?? 0) + 1;
      ledger.asked.set(day, total);
      counts.asked += 1;
      if (day !== startDay) counts.pastMidnight += 1;
      if (total === pacing.dailyCap) counts.fullDays += 1;
      if (total > pacing.dailyCap) world.violation(`${account} was asked about ${total} numbers on ${day}, the cap is ${pacing.dailyCap}`);
      if (finished.has(e164)) world.violation(`${e164} was asked again in the same run after it was answered or given up on`);
      if (!needed.has(e164)) world.violation(`${e164} was asked again after its answer`);
      // With several accounts at work, the others can be in a batch that is still waiting for its session.
      const passedOver = hadTurn.has(e164) && pacing.maxParallelAccounts === 1 ? [...needed].find((other) => !hadTurn.has(other)) : undefined;
      if (passedOver !== undefined) world.violation(`${e164} was asked again before ${passedOver} was asked at all`);
      hadTurn.add(e164);
    };
    const hang = <T>(): Promise<T> => {
      counts.hangs += 1;
      ledger.trouble += 1;
      // Nobody can say how far a batch got that never returns: all of it counts as asked.
      for (const { e164 } of batch) hadTurn.add(e164);
      ledger.hangsUntil = start + callLimits('telegram', pacing, batch.length).checkMs;
      // Whoever watches a run that hangs tends to press Ctrl-C.
      if (prng.chance(0.5)) void clock.sleep(prng.range(1, 60) * SECOND).then(interrupt);
      return never<T>();
    };
    const answer = (): CheckStatus => (!calm && prng.chance(0.1) ? 'unknown' : prng.pick(['yes', 'not_found']));
    /** One request, about one number or the whole batch: what can happen while it is on its way. */
    const request = async (p: number, about: PhoneNumber[]): Promise<void> => {
      for (const { e164 } of about) ask(e164);
      if (trouble(0.02 * p)) return hang();
      if (trouble(0.03 * p)) interrupt();
      await clock.sleep(prng.range(0, prng.chance(0.1) ? 50 : 5) * SECOND);
      if (trouble(0.03 * p)) world.jumpAhead();
      const pastMidnight = localDay(wall()) !== startDay;
      if (trouble((pastMidnight ? 0.8 : 0.03) * p)) {
        if (pastMidnight) counts.killsPastMidnight += 1;
        return kill();
      }
      const kinds = about.map((n) => world.stubborn.get(n.e164));
      if (kinds.includes('throttled') || trouble(0.06 * p)) throw new RateLimited('slow down', prng.pick([undefined, SECOND, 5 * MINUTE, 4 * HOUR]));
      if (trouble(0.02 * p)) throw new AccountBanned('logged out');
      if (kinds.includes('rejected') || trouble(0.08 * p)) throw new Error('response not understood');
    };

    let result: Map<string, CheckStatus> | undefined;
    let failure: unknown;
    try {
      if (world.single) {
        let first = true;
        result = await askOneByOne(batch, {
          stop: signal,
          turn: () => (first ? Promise.resolve() : clock.sleep(3 * SECOND)),
          ask: async (e164) => {
            first = false;
            await request(0.4, batch.filter((n) => n.e164 === e164));
            return answer();
          },
          // As the adapters do: what they throw has the answers so far.
          explain: (error, _e164, answers) => {
            if (error instanceof RateLimited) return new RateLimited(error.message, error.retryAfterMs, answers);
            return error instanceof AccountBanned ? new AccountBanned(error.message, answers) : error;
          },
        });
      } else {
        await request(1, batch);
        // A number that is left out is unknown.
        result = new Map(batch.filter(() => calm || prng.chance(0.9)).map((n) => [n.e164, answer()]));
      }
    } catch (error) {
      failure = error;
    }

    // From here on the program knows: the outcome goes into the books.
    out -= 1;
    const end = elapsed();
    ledger.lastEnd = end;
    const partway = failure instanceof RateLimited || failure instanceof AccountBanned || failure instanceof LookupFailed ? failure : undefined;
    const given = new Map(result === undefined ? partway?.partial : batch.map((n) => [n.e164, result.get(n.e164) ?? 'unknown']));
    for (const [e164, status] of given) {
      answered.set(e164, status);
      finished.add(e164);
      if (conclusive(status)) world.known.set(e164, wall());
    }
    if (given.size > 0) ledger.trouble = 0;
    // Stopped before anybody was asked, the batch says nothing about the rest before it.
    if (!(failure instanceof LookupStopped) || given.size > 0) ledger.fullRestUntil = -Infinity;
    if (failure === undefined) return result!;
    if (given.size > 0) counts.partial += 1;
    if (failure instanceof LookupStopped) {
      counts.stoppedPartway += 1;
    } else if (failure instanceof RateLimited) {
      counts.throttles += 1;
      const named = failure.retryAfterMs ?? pacing.rateLimitCooldownMs;
      ledger.fullRestUntil = end + Math.max(named, pacing.rateLimitCooldownMs);
      ledger.restUntil = wait && named <= pacing.minIntervalMs + pacing.jitterMs ? end + named : ledger.fullRestUntil;
    } else if (failure instanceof AccountBanned) {
      counts.bans += 1;
      ledger.banned = true;
      // The next account goes on where this one stopped.
      for (const { e164 } of batch) if (!given.has(e164)) hadTurn.delete(e164);
    } else {
      counts.errors += 1;
      ledger.trouble += 1;
      ledger.errorRest = { until: end + pacing.errorCooldownMs, givenUp };
      for (const { e164 } of batch) {
        if (given.has(e164) || partway?.unasked.includes(e164) === true) continue;
        const times = (failures.get(e164) ?? 0) + 1;
        failures.set(e164, times);
        if (times >= MAX_BATCH_FAILURES && answered.size > 0) finished.add(e164);
      }
    }
    throw failure;
  }

  counts.runs += 1;
  for (const ledger of world.ledgers.values()) {
    ledger.trouble = 0;
    ledger.restUntil = Math.max(ledger.restUntil, ledger.fullRestUntil);
  }
  void clock.sleep(stopAfter).then(interrupt);
  let summary: AppRunSummary | undefined;
  try {
    const running = runChecks({
      store,
      config: world.config,
      numbers: world.numbers,
      apps: ['telegram'],
      maxAgeMs: MAX_AGE,
      wait,
      signal: stop.signal,
      loadAdapter: async () => adapter,
      listAccounts: () => world.accounts,
      accountDir: () => '/unused',
      now: wall,
      sleep: (ms, signal) => {
        if (trouble(0.0005)) return kill();
        if (trouble(0.0005)) interrupt();
        if (trouble(0.002)) world.jumpAhead();
        if (trouble(0.002) && out === 0) world.jumpBack();
        return clock.sleep(ms, signal);
      },
      callTimer: clock.sleep,
      random: () => prng.next(),
      log: (message) => {
        if (message.includes('leaving them unknown')) givenUp += 1;
      },
    });
    [summary] = await clock.drive(Promise.race([running, killed.promise]));
  } catch (error) {
    if ((error as Error).message !== 'killed') throw error;
  }
  world.time = clock.now();
  counts.givenUp += givenUp;
  for (const ledger of world.ledgers.values()) {
    if (summary !== undefined && ledger.hangsUntil !== undefined) {
      ledger.lastEnd = ledger.hangsUntil;
      ledger.fullRestUntil = -Infinity;
    }
    ledger.hangsUntil = undefined;
    // Whether a number was given up on is only known within a run.
    ledger.errorRest = { until: -Infinity, givenUp: 0 };
  }
  if (summary === undefined) return undefined;

  const unfinished = [...needed].filter((e164) => !answered.has(e164));
  if (summary.remaining !== unfinished.length) world.violation(`${summary.remaining} numbers left, but ${unfinished.length} have no answer (${summary.stopped})`);
  if (summary.answered !== answered.size) world.violation(`${summary.answered} answers, not ${answered.size}`);
  if (summary.stopped === 'done' && summary.parked !== unfinished.length) world.violation(`done with ${unfinished.length} unfinished, ${summary.parked} given up on`);
  if (summary.stopped === 'no_accounts') {
    for (const [name, { trouble, banned }] of world.ledgers) {
      if (!banned && trouble < MAX_CONSECUTIVE_ERRORS) world.violation(`${name} was dropped after ${trouble} errors in a row`);
    }
  }
  for (const [e164, status] of answered) {
    const now = store.getResult(e164, 'telegram')?.status;
    if (conclusive(status) ? now !== status : now === undefined) world.violation(`the answer about ${e164} was lost`);
  }
  return summary;
}

async function life(seed: number, counts: Counts): Promise<string[]> {
  const world = new World(seed, counts);
  const { prng, store } = world;
  for (let left = prng.range(1, 6); left > 0; left -= 1) {
    const summary = await run(world, prng.chance(0.5), prng.range(1, 50) * HOUR);
    if (prng.chance(0.1)) world.jumpAhead();
    // Not after a kill: see the top of this file.
    else if (summary !== undefined && prng.chance(0.1)) world.jumpBack();
    const toMidnight = nextLocalMidnight(world.wall()) - world.wall();
    world.time += prng.pick([0, SECOND, 10 * MINUTE, 5 * HOUR, DAY, ...[1, 2, 3].map(() => Math.max(0, toMidnight - prng.range(5, 90) * SECOND))]);
  }

  // The trouble is over and the person has logged the lost accounts in again, a day later because that ends an account's
  // pause. The app is started once a day.
  world.calm = true;
  world.time += DAY;
  for (const [name, ledger] of world.ledgers) {
    if (ledger.banned) store.resetAccount('telegram', name);
    ledger.banned = false;
  }
  const missing = () => world.numbers.filter(({ e164 }) => !world.stubborn.has(e164) && !conclusive(store.getResult(e164, 'telegram')?.status));
  const limit = 2 * world.numbers.length + 2;
  for (let day = 0; day < limit && missing().length > 0; day += 1) {
    counts.calmRuns += 1;
    await run(world, prng.chance(0.3), 6 * HOUR);
    world.time += DAY;
  }
  for (const { e164 } of missing()) world.violation(`${e164} never got its answer in ${limit} quiet days`);
  store.close();
  return world.violations;
}

describe('whatever happens, over many process starts', () => {
  it(`every account stays paced and below its cap, and every number gets its turn (${CASES} random lives)`, async () => {
    const counts = Object.fromEntries(EVENTS.map((event) => [event, 0])) as Counts;
    const violations: string[] = [];
    for (let seed = FIRST_SEED; seed < FIRST_SEED + CASES; seed += 1) violations.push(...(await life(seed, counts)));
    if (process.env.SCHEDULER_CASES !== undefined) console.log(counts);
    expect(violations.slice(0, 20), `${violations.length} violations`).toEqual([]);
    if (CASES >= 400) for (const [what, count] of Object.entries(counts)) expect(count, what).toBeGreaterThan(5);
  });
});
