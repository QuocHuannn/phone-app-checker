import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { carryUsage, localDay, nextLocalMidnight, refreshDay, roomResetAt, roomToday, settleUsage, Store, type AccountState } from '../src/store.ts';
import type { CheckStatus } from '../src/types.ts';

const dirs: string[] = [];
const open: Store[] = [];

afterEach(() => {
  for (const store of open.splice(0)) {
    try {
      store.close();
    } catch {
      // closed by the test
    }
  }
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function memory(): Store {
  const store = new Store(':memory:');
  open.push(store);
  return store;
}

const account = (overrides: Partial<AccountState> = {}): AccountState => ({
  app: 'telegram',
  name: 'a',
  cooldownUntil: 0,
  disabledReason: null,
  day: '2026-10-08',
  usedToday: 0,
  nextAllowedAt: 0,
  lastBatchMs: null,
  avgBatchMs: null,
  batchesDone: 0,
  ...overrides,
});

const results = (entries: [string, CheckStatus][]) => new Map<string, CheckStatus>(entries);

describe('Store results', () => {
  it('upserts results per (number, app)', () => {
    const store = memory();
    store.saveResults('telegram', results([['+84901234567', 'unknown']]), 1);
    store.saveResults('telegram', results([['+84901234567', 'yes']]), 2);
    store.saveResults('whatsapp', results([['+84901234567', 'not_found']]), 3);
    expect(store.getResult('+84901234567', 'telegram')).toEqual({ status: 'yes', checkedAt: 2 });
    expect(store.getResult('+84901234567', 'whatsapp')).toEqual({ status: 'not_found', checkedAt: 3 });
    expect(store.getResult('+84901234567', 'zalo')).toBeUndefined();
    expect([...store.allResults('telegram').keys()]).toEqual(['+84901234567']);
  });

  it('persists across reopen and creates a private data directory and database', () => {
    const base = mkdtempSync(join(tmpdir(), 'checker-store-'));
    dirs.push(base);
    const dataDir = join(base, 'nested', 'data');

    const first = Store.open(dataDir);
    first.saveResults('zalo', results([['+84901234567', 'yes']]), 5);
    first.saveAccount(account({ name: 'z', app: 'zalo', usedToday: 7 }));
    first.close();

    const second = Store.open(dataDir);
    open.push(second);
    expect(second.getResult('+84901234567', 'zalo')).toEqual({ status: 'yes', checkedAt: 5 });
    expect(second.getAccount('zalo', 'z').usedToday).toBe(7);
    expect(statSync(dataDir).mode & 0o077).toBe(0);
    expect(statSync(join(dataDir, 'checker.db')).mode & 0o077).toBe(0);
  });
});

describe('Store transactions', () => {
  it('rolls everything back when the callback throws', () => {
    const store = memory();
    expect(() =>
      store.transaction(() => {
        store.saveResults('telegram', results([['+1', 'yes']]), 1);
        store.saveAccount(account({ usedToday: 9 }));
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(store.getResult('+1', 'telegram')).toBeUndefined();
    expect(store.getAccount('telegram', 'a').usedToday).toBe(0);
  });

  it('joins nested transactions instead of failing', () => {
    const store = memory();
    store.transaction(() => {
      store.saveResults('telegram', results([['+1', 'yes']]), 1);
      store.transaction(() => store.saveResults('telegram', results([['+2', 'not_found']]), 1));
    });
    expect(store.allResults('telegram').size).toBe(2);
    // a new transaction can start afterwards
    store.transaction(() => store.saveResults('telegram', results([['+3', 'yes']]), 1));
    expect(store.allResults('telegram').size).toBe(3);
  });
});

describe('Store accounts', () => {
  it('returns a blank state for unknown accounts and lists recorded ones in order', () => {
    const store = memory();
    expect(store.getAccount('line', 'x')).toEqual(account({ app: 'line', name: 'x', day: '' }));
    store.saveAccount(account({ app: 'zalo', name: 'b' }));
    store.saveAccount(account({ app: 'telegram', name: 'z' }));
    store.saveAccount(account({ app: 'telegram', name: 'a' }));
    expect(store.listAccounts().map((a) => `${a.app}/${a.name}`)).toEqual(['telegram/a', 'telegram/z', 'zalo/b']);
  });

  it('reset clears cooldown and ban but keeps today\'s usage', () => {
    const store = memory();
    store.saveAccount(account({ cooldownUntil: 99, disabledReason: 'banned', usedToday: 4, nextAllowedAt: 50 }));
    expect(store.resetAccount('telegram', 'a')).toBe(true);
    expect(store.getAccount('telegram', 'a')).toEqual(account({ usedToday: 4 }));
    expect(store.resetAccount('telegram', 'missing')).toBe(false);
  });

  it('a new login clears only the ban: the rest, the pause and today\'s usage stay', () => {
    const store = memory();
    store.saveAccount(account({ cooldownUntil: 99, disabledReason: 'banned', usedToday: 4, nextAllowedAt: 50 }));
    store.recordLogin('telegram', 'a');
    expect(store.getAccount('telegram', 'a')).toEqual(account({ cooldownUntil: 99, usedToday: 4, nextAllowedAt: 50 }));
  });
});

describe('local calendar helpers', () => {
  it('formats the local day and finds the next local midnight', () => {
    const ms = new Date(2026, 9, 8, 23, 59, 30).getTime();
    expect(localDay(ms)).toBe('2026-10-08');
    expect(nextLocalMidnight(ms)).toBe(new Date(2026, 9, 9, 0, 0, 0).getTime());
    expect(localDay(nextLocalMidnight(ms))).toBe('2026-10-09');
  });
});

describe('a batch that is out', () => {
  it.each([null, 0, 1, 2500])('is marked without losing the last batch time (%s)', (lastBatchMs) => {
    const store = new Store(':memory:');
    store.saveAccount(account({ lastBatchMs, batchOut: true }));
    expect(store.getAccount('telegram', 'a')).toEqual(account({ lastBatchMs, batchOut: true }));
    store.saveAccount(account({ lastBatchMs, batchOut: false }));
    expect(store.getAccount('telegram', 'a')).toEqual(account({ lastBatchMs }));
    store.close();
  });
});

describe('daily usage', () => {
  const noon = (day: number) => new Date(2026, 9, day, 12, 0, 0).getTime();
  const midnight = (day: number) => new Date(2026, 9, day, 0, 0, 0).getTime();

  it('starts over when the local day moves forward, across months and years too', () => {
    expect(refreshDay(account({ usedToday: 7 }), noon(9))).toEqual(account({ day: '2026-10-09', usedToday: 0 }));
    expect(refreshDay(account({ day: '2026-09-30', usedToday: 7 }), noon(1))).toMatchObject({ day: '2026-10-01', usedToday: 0 });
    expect(refreshDay(account({ day: '2025-12-31', usedToday: 7 }), noon(1))).toMatchObject({ usedToday: 0 });
    // An account that was never used has no day yet.
    expect(refreshDay(account({ day: '' }), noon(8))).toEqual(account());
  });

  it('is kept, on its own day, while the day is the same or looks up to two days earlier (a time zone change)', () => {
    const used = account({ usedToday: 7 });
    for (const day of [8, 7, 6]) expect(refreshDay(used, noon(day))).toEqual(used);
    expect(refreshDay(used, noon(9)).usedToday).toBe(0);
  });

  it('counts for today when it was stored on a day no time zone explains, so a wrong clock cannot block an account for months', () => {
    expect(refreshDay(account({ day: '2027-03-01', usedToday: 7 }), noon(8))).toEqual(account({ usedToday: 7 }));
  });

  it('leaves room up to the cap on its own day, and none while the clock shows an earlier one', () => {
    const used = account({ usedToday: 7 });
    expect(roomToday(used, noon(8), 10)).toBe(3);
    expect(roomToday(used, noon(9), 10)).toBe(10);
    for (const day of [7, 6]) expect(roomToday(used, noon(day), 10)).toBe(0);
    expect(roomToday(account({ day: '2027-03-01', usedToday: 7 }), noon(8), 10)).toBe(3);
  });

  it('leaves room again at the first midnight after its own day, or at the one that starts it', () => {
    const full = account({ usedToday: 10 });
    expect(roomResetAt(full, noon(8), 10)).toBe(midnight(9));
    expect(roomResetAt(full, noon(6), 10)).toBe(midnight(9));
    expect(roomResetAt(account({ usedToday: 7 }), noon(6), 10)).toBe(midnight(8));
    expect(roomResetAt(account({ day: '2026-10-01', usedToday: 10 }), noon(8), 10)).toBe(midnight(9));
    expect(roomResetAt(account({ day: '2027-03-01', usedToday: 10 }), noon(8), 10)).toBe(midnight(9));
    // No day has room with a cap of nothing: the next one is the answer, not a search without end.
    expect(roomResetAt(account({ usedToday: 0 }), noon(8), 0)).toBe(midnight(9));
  });

  it('counts a batch for the new day too when midnight passed while it was out', () => {
    const charged = account({ usedToday: 7 });
    expect(carryUsage(charged, 3, noon(8))).toEqual(charged);
    expect(carryUsage(charged, 3, noon(9))).toEqual(account({ day: '2026-10-09', usedToday: 3 }));
    // The clock went back: the day it was charged to goes on counting.
    expect(carryUsage(charged, 3, noon(7))).toEqual(charged);
    expect(carryUsage(account({ day: '2027-03-01', usedToday: 7 }), 3, noon(8))).toEqual(charged);
  });

  it('counts the batch a killed run left out for the day it may have reached, once and never more than was charged', () => {
    const killed = account({ usedToday: 7, batchOut: true });
    // On the same day it is charged already.
    expect(settleUsage(killed, 3, noon(8))).toMatchObject({ day: '2026-10-08', usedToday: 7, batchOut: false });
    const next = settleUsage(killed, 3, noon(9));
    expect(next).toMatchObject({ day: '2026-10-09', usedToday: 3, batchOut: false });
    expect(settleUsage(next, 3, noon(9))).toMatchObject({ usedToday: 3 });
    expect(settleUsage(killed, 10, noon(9)).usedToday).toBe(7);
    // The price of never going above the cap: killed on Thursday, the next day it is used, Sunday, starts with one batch
    // less, because a computer that slept can have gone on with it at any time. The day after that is whole again.
    const sunday = settleUsage(killed, 3, noon(11));
    expect(sunday).toMatchObject({ day: '2026-10-11', usedToday: 3, batchOut: false });
    expect(settleUsage(sunday, 3, noon(12)).usedToday).toBe(0);
    // Nothing was out: the new day starts empty.
    expect(settleUsage(account({ usedToday: 7 }), 3, noon(9)).usedToday).toBe(0);
  });
});

describe('answers that could not be refreshed', () => {
  it('remember the last attempt until a real answer arrives, without changing the kept answer', () => {
    const store = memory();
    store.saveResults('telegram', results([['+1', 'yes'], ['+2', 'unknown']]), 10);
    expect(store.unansweredSince('telegram').size).toBe(0);
    store.saveResults('telegram', results([['+1', 'unknown'], ['+2', 'unknown']]), 20);
    // A stored `unknown` is an answer of its own and carries its time.
    expect([...store.unansweredSince('telegram')]).toEqual([['+1', 20]]);
    expect(store.getResult('+1', 'telegram')).toEqual({ status: 'yes', checkedAt: 10 });
    expect(store.getResult('+2', 'telegram')).toEqual({ status: 'unknown', checkedAt: 20 });
    expect(store.unansweredSince('zalo').size).toBe(0);
    store.saveResults('telegram', results([['+1', 'not_found']]), 30);
    expect(store.unansweredSince('telegram').size).toBe(0);
  });

  it('are noted when they are sent, without becoming a result', () => {
    const store = memory();
    store.recordSent('telegram', ['+1', '+2'], 10);
    store.recordSent('telegram', ['+1'], 20);
    expect([...store.unansweredSince('telegram')].sort()).toEqual([['+1', 20], ['+2', 10]]);
    expect(store.allResults('telegram').size).toBe(0);
    store.saveResults('telegram', results([['+1', 'unknown']]), 30);
    expect([...store.unansweredSince('telegram').keys()]).toEqual(['+2']);
  });
});
