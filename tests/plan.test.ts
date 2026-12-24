import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_APPS, listAccountNames, type AppConfig, type Config } from '../src/config.ts';
import { numbersToCheck, parsePhoneCsv, type ParsedInput } from '../src/csv.ts';
import { planRun, withEmptyStore, type Plan } from '../src/plan.ts';
import { runChecks, selectPending } from '../src/scheduler.ts';
import { localDay, Store } from '../src/store.ts';
import type { App } from '../src/types.ts';
import { VirtualClock } from './helpers/virtual-clock.ts';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 7, 9, 0, 0).getTime();

let dataDir: string;
let store: Store;

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'pac-plan-'));
  store = new Store(':memory:');
});

afterEach(() => {
  store.close();
  rmSync(dataDir, { recursive: true, force: true });
});

const session = (app: App, ...names: string[]): void => {
  for (const name of names) mkdirSync(join(dataDir, 'sessions', app, name), { recursive: true });
};

function config(app: App = 'zalo', pacing: Partial<AppConfig> = {}): Config {
  const apps = structuredClone(DEFAULT_APPS);
  Object.assign(apps[app], pacing);
  return { defaultRegion: 'VN', dataDir, maxAgeDays: 30, theme: 'auto', apps };
}

const list = (...cells: string[]): ParsedInput => parsePhoneCsv(['phone', ...cells, ''].join('\n'), { defaultRegion: 'VN' });
const vietnamese = (count: number): string[] => Array.from({ length: count }, (_, i) => `09${String(10_000_000 + i)}`);

const plan = (input: ParsedInput, apps: App[], cfg = config(), maxAgeDays = 30): Plan => planRun({ config: cfg, input, apps, store, now: NOW, maxAgeDays });

describe('planRun', () => {
  it('accounts for every row and, per app, for every number', () => {
    const input = list('0901234567', '+84901234567', '0912345678', '+65 9123 4567', 'abc', 'abc', '0987654321', '0934567890');
    store.saveResults('zalo', new Map([['+84901234567', 'yes']]), NOW - DAY);
    store.saveResults('zalo', new Map([['+84912345678', 'not_found']]), NOW - 31 * DAY);
    store.saveResults('zalo', new Map([['+84987654321', 'unknown']]), NOW - DAY);
    const { counts, apps } = plan(input, ['telegram', 'zalo']);
    expect(counts).toEqual({ rows: 8, check: 5, duplicate: 1, invalid: 2, noConsent: 0 });
    expect(apps.map(({ app, toAsk, reused, outOfScope }) => ({ app, toAsk, reused, outOfScope }))).toEqual([
      { app: 'telegram', toAsk: 5, reused: 0, outOfScope: 0 },
      // The old answer, the one without a result and the one never asked; Singapore is not Zalo's.
      { app: 'zalo', toAsk: 3, reused: 1, outOfScope: 1 },
    ]);
  });

  it('asks for exactly the numbers the scheduler would select, for any max age', () => {
    const input = list(...vietnamese(30), '+65 9123 4567');
    const numbers = numbersToCheck(input);
    numbers.forEach(({ e164 }, i) => {
      if (i % 3 === 0) store.saveResults('zalo', new Map([[e164, i % 2 === 0 ? 'yes' : 'unknown']]), NOW - i * DAY);
      if (i % 7 === 0) store.recordFailedChecks('zalo', [e164], NOW - DAY);
    });
    for (const days of [0, 5, 20, 365]) {
      const [zalo] = plan(input, ['zalo'], config(), days).apps;
      expect(zalo?.toAsk, `${days} days`).toBe(selectPending({ store, numbers, maxAgeMs: days * DAY }, 'zalo', NOW).length);
    }
  });

  it('counts the room of the accounts that can be used: not a disabled one, and yesterday\'s usage no longer', () => {
    session('zalo', 'banned', 'fresh', 'half', 'yesterday');
    const set = (name: string, state: object): void => store.saveAccount({ ...store.getAccount('zalo', name), day: localDay(NOW), ...state });
    set('banned', { disabledReason: 'logged out' });
    set('half', { usedToday: 12 });
    set('yesterday', { usedToday: 30, day: localDay(NOW - DAY) });
    // Its session is gone: it cannot be used either.
    set('gone', {});
    const [zalo] = plan(list(...vietnamese(5)), ['zalo'], config('zalo', { dailyCap: 30 })).apps;
    expect(zalo).toMatchObject({ accounts: 3, dailyCap: 90, roomToday: 30 + 18 + 30 });
    // Killed yesterday with a batch out, which can have gone on past midnight; and one that already counts tomorrow.
    set('yesterday', { usedToday: 30, day: localDay(NOW - DAY), batchOut: true });
    set('half', { usedToday: 12, day: localDay(NOW + DAY) });
    const [later] = plan(list(...vietnamese(100)), ['zalo'], config('zalo', { dailyCap: 30, batchSize: 10 })).apps;
    expect(later).toMatchObject({ accounts: 3, roomToday: 30 + 0 + 20, estimate: { today: 50 } });
  });

  it('says how many days it takes when stopping at each daily cap, and that nothing finishes without an account', () => {
    session('zalo', 'z');
    const { apps, estimate } = plan(list(...vietnamese(100)), ['telegram', 'zalo'], config('zalo', { dailyCap: 30 }));
    expect(apps[1]?.estimate).toMatchObject({ toAsk: 100, today: 30, stopping: { days: 4, firstRun: { numbers: 30 } } });
    expect(apps[0]).toMatchObject({ accounts: 0, roomToday: 0, estimate: { toAsk: 100, finishAt: undefined, stopping: undefined } });
    expect(estimate).toMatchObject({ slowest: 'zalo', days: 4 });
  });

  it('works before anything was stored', () => {
    session('telegram', 't');
    const input = list(...vietnamese(3));
    const [telegram] = withEmptyStore((empty) => planRun({ config: config(), input, apps: ['telegram'], store: empty, now: NOW, maxAgeDays: 30 })).apps;
    expect(telegram).toMatchObject({ toAsk: 3, reused: 0, accounts: 1 });
  });

  it('finishes when the real run does, with stored answers, an account that has worked today and numbers that failed before', async () => {
    session('telegram', 'a', 'b');
    const cfg = config('telegram');
    const input = list(...vietnamese(300));
    const numbers = numbersToCheck(input);
    store.saveResults('telegram', new Map(numbers.slice(0, 40).map(({ e164 }) => [e164, 'yes'])), NOW - DAY);
    store.recordFailedChecks('telegram', numbers.slice(295).map(({ e164 }) => e164), NOW - DAY);
    store.saveAccount({ ...store.getAccount('telegram', 'a'), day: localDay(NOW), usedToday: 150 });
    const { finishAt, toAsk } = plan(input, ['telegram'], cfg).apps[0]?.estimate ?? {};
    expect(toAsk).toBe(260);

    const clock = new VirtualClock(NOW);
    const [run] = await clock.drive(
      runChecks({
        store,
        config: cfg,
        numbers,
        apps: ['telegram'],
        maxAgeMs: 30 * DAY,
        wait: true,
        loadAdapter: async (app) => ({
          app,
          async login() {},
          async open() {
            await clock.sleep(2000);
            return {
              async check(batch) {
                await clock.sleep(2000);
                return new Map(batch.map(({ e164 }) => [e164, 'yes' as const]));
              },
              async close() {},
            };
          },
        }),
        listAccounts: (app) => listAccountNames(cfg, app),
        accountDir: () => '/unused',
        now: clock.now,
        sleep: clock.sleep,
        callTimer: clock.sleep,
        random: () => 0.5,
      }),
    );
    expect(run).toMatchObject({ needed: toAsk, inconclusive: 0 });
    const took = clock.t - NOW;
    expect(Math.abs((finishAt ?? 0) - clock.t)).toBeLessThan(took / 10);
  });
});
