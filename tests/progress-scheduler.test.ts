import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_APPS, type AppConfig, type Config } from '../src/config.ts';
import type { AccountProgress, ProgressEvent } from '../src/progress.ts';
import { callLimits, runChecks } from '../src/scheduler.ts';
import { localDay, Store, type AccountState } from '../src/store.ts';
import { RateLimited, type CheckStatus, type PhoneNumber } from '../src/types.ts';
import { VirtualClock } from './helpers/virtual-clock.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOON = new Date(2026, 11, 24, 12, 0, 0).getTime();
const MIDNIGHT = new Date(2026, 11, 25).getTime();

const stores: Store[] = [];
afterEach(() => {
  for (const store of stores.splice(0)) store.close();
});

/** Every wait the real scheduler reports for its account, in order and without repeats. */
async function waits(given: {
  count: number;
  pacing?: Partial<AppConfig>;
  state?: Partial<AccountState>;
  check?: (call: number) => Error | undefined;
  /** How long opening a session takes. */
  openMs?: number;
}): Promise<{ events: ProgressEvent[]; reasons: string[] }> {
  const store = new Store(':memory:');
  stores.push(store);
  if (given.state !== undefined) store.saveAccount({ ...store.getAccount('telegram', 'a'), day: localDay(NOON), ...given.state });
  const apps = structuredClone(DEFAULT_APPS);
  Object.assign(apps.telegram, { batchSize: 2, minIntervalMs: 2 * MINUTE, jitterMs: 0, errorCooldownMs: 10 * MINUTE, ...given.pacing });
  const config: Config = { defaultRegion: 'VN', dataDir: '/unused', maxAgeDays: 30, theme: 'auto', apps };
  const clock = new VirtualClock(NOON);
  const events: ProgressEvent[] = [];
  const reasons: string[] = [];
  let calls = 0;
  await clock.drive(
    runChecks({
      store,
      config,
      numbers: Array.from({ length: given.count }, (_, i): PhoneNumber => ({ e164: `+8490123${String(4000 + i)}`, country: 'VN' })),
      apps: ['telegram'],
      maxAgeMs: 24 * HOUR,
      wait: true,
      loadAdapter: async () => ({
        app: 'telegram',
        async login() {},
        async open() {
          if (given.openMs !== undefined) await clock.sleep(given.openMs);
          return {
            async check(batch) {
              const failure = given.check?.((calls += 1));
              if (failure !== undefined) throw failure;
              return new Map(batch.map((n) => [n.e164, 'yes' as CheckStatus]));
            },
            async close() {},
          };
        },
      }),
      listAccounts: () => ['a'],
      accountDir: () => '/unused',
      now: clock.now,
      sleep: clock.sleep,
      callTimer: clock.sleep,
      random: () => 0,
      onProgress: (event) => {
        events.push(event);
        const row = event.accounts?.[0] as AccountProgress;
        if (row.waitingFor === undefined) return;
        const text = `${row.waitingFor} until ${((row.waitingUntil ?? 0) - NOON) / MINUTE} min`;
        if (reasons.at(-1) !== text) reasons.push(text);
      },
    }),
  );
  return { events, reasons };
}

describe('why an account waits, as the scheduler reports it', () => {
  it('an ordinary pause is pacing', async () => {
    expect((await waits({ count: 4 })).reasons).toEqual(['pacing until 2 min']);
  });

  it('a throttle is a limit of the app, an unexpected error a rest of our own', async () => {
    expect((await waits({ count: 2, check: (call) => (call === 1 ? new RateLimited('slow down', 7 * HOUR) : undefined) })).reasons).toEqual(['limit until 420 min']);
    // A wait shorter than the normal pause belongs to the pacing of the app, for a run that goes on.
    expect((await waits({ count: 2, check: (call) => (call === 1 ? new RateLimited('slow down', 3000) : undefined) })).reasons).toEqual(['limit until 2 min']);
    expect((await waits({ count: 2, check: (call) => (call === 1 ? new Error('connection lost') : undefined) })).reasons).toEqual(['error until 10 min']);
  });

  it('a long rest left by an earlier run is a limit, and known from the first report on', async () => {
    const { events, reasons } = await waits({ count: 2, state: { cooldownUntil: NOON + 6 * HOUR } });
    expect(reasons).toEqual(['limit until 360 min']);
    expect(events[0]?.accounts?.[0]).toMatchObject({ state: 'cooldown', waitingFor: 'limit' });
  });

  it('a used-up cap waits for midnight, with no room left until then', async () => {
    const { events, reasons } = await waits({ count: 4, pacing: { dailyCap: 2 } });
    expect(reasons).toEqual([`daily_cap until ${(MIDNIGHT - NOON) / MINUTE} min`]);
    const rooms = events.map((event) => event.accounts?.[0]?.roomToday);
    expect(rooms[0]).toBe(2);
    expect(rooms).toContain(0);
  });

  it('a disabled account has no room and is shown as disabled from the first report on', async () => {
    const { events } = await waits({ count: 2, state: { disabledReason: 'logged out' } });
    expect(events[0]?.accounts?.[0]).toMatchObject({ state: 'disabled', roomToday: 0 });
  });
});

describe('how long a run that is stopped has to wait at most', () => {
  it('is the time limit of the session while it opens, then that of the batch, and nothing when no batch is out', async () => {
    const { events } = await waits({ count: 2, openMs: MINUTE });
    const { openMs, checkMs } = callLimits('telegram', DEFAULT_APPS.telegram, 2);
    expect(events.map(({ batchesEndBy }) => batchesEndBy)).toEqual([undefined, NOON + openMs, NOON + MINUTE + checkMs, undefined]);
  });
});
