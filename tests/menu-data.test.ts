import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { menuHost } from '../src/cli.ts';
import { PhoneColumnError } from '../src/csv.ts';
import { acquireRunLock } from '../src/lock.ts';
import { hostData, type HostData } from '../src/menu/data.ts';
import { localDay, nextLocalMidnight, Store, type AccountState } from '../src/store.ts';
import type { Adapter, App, CheckStatus } from '../src/types.ts';
import { scriptedTerminal } from './helpers/menu-io.ts';

const HOUR = 60 * 60 * 1000;
const NOW = new Date(2026, 11, 7, 9, 0, 0).getTime();

let dir: string;
let dataDir: string;
let csv: string;
let time: number;
/** What the fake platforms answer; may also do something during the lookup. */
let answer: (app: App, e164: string) => CheckStatus;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pac-menu-data-'));
  dataDir = join(dir, 'home', 'data');
  csv = join(dir, 'list.csv');
  writeFileSync(csv, 'name,phone\nAn,0901234567\nBinh,0912345678\nChi,0987654321\nAn,+84901234567\nDung,abc\n');
  time = NOW;
  // The clock of the tests is not that of the file system.
  utimesSync(csv, NOW / 1000 - 60, NOW / 1000 - 60);
  answer = () => 'yes';
  mkdirSync(join(dir, 'home'), { recursive: true });
  configure({});
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function configure(zalo: object): void {
  const pacing = { minIntervalMs: 0, jitterMs: 0, batchSize: 1 };
  writeFileSync(join(dir, 'home', 'checker.config.json'), JSON.stringify({ configVersion: 3, dataDir: 'data', apps: { telegram: pacing, zalo: { ...pacing, ...zalo } } }));
}

const adapter = (app: App): Adapter => ({
  app,
  async login() {},
  async open() {
    return {
      async check(batch) {
        return new Map(batch.map(({ e164 }) => [e164, answer(app, e164)]));
      },
      async close() {},
    };
  },
});

/** The host the program really gives the menu, over a home in the test folder. */
function realHost() {
  return menuHost(
    scriptedTerminal([]).io,
    {
      env: { PHONE_APP_CHECKER_HOME: join(dir, 'home') },
      lifecycleDir: join(dir, 'lifecycle'),
      loadAdapter: async (app) => adapter(app),
      now: () => time,
      sleep: async () => {},
      random: () => 0,
      log: () => {},
      print: () => {},
      exit: () => {},
    },
    {},
  );
}

const data = (): HostData => hostData(realHost());

function session(app: App, name: string): void {
  mkdirSync(join(dataDir, 'sessions', app, name), { recursive: true });
}

function record(app: App, name: string, state: Partial<AccountState>): void {
  const store = Store.open(dataDir);
  store.saveAccount({ ...store.getAccount(app, name), day: localDay(NOW), ...state });
  store.close();
}

const check = (...args: string[]) => realHost().run(['check', '--out', join(dir, 'out.csv'), ...args, '--', csv], 'en');

describe('accountViews', () => {
  it('tells the four states apart, with what each one needs, in app and name order', () => {
    configure({ dailyCap: 30 });
    for (const name of ['b', 'a', 'c']) session('zalo', name);
    session('telegram', 't');
    record('zalo', 'a', { usedToday: 12, avgBatchMs: 1500, lastBatchMs: 900, batchesDone: 4 });
    record('zalo', 'b', { cooldownUntil: NOW + HOUR, usedToday: 30 });
    record('zalo', 'c', { disabledReason: 'logged\u001b[31m out', cooldownUntil: NOW + HOUR });
    record('zalo', 'gone', { disabledReason: 'banned' });
    const views = data().accountViews();
    expect(views.map(({ app, name, state, reason, restEndsAt }) => ({ app, name, state, reason, restEndsAt }))).toEqual([
      { app: 'telegram', name: 't', state: 'ready', reason: undefined, restEndsAt: undefined },
      { app: 'zalo', name: 'a', state: 'ready', reason: undefined, restEndsAt: undefined },
      { app: 'zalo', name: 'b', state: 'resting', reason: undefined, restEndsAt: NOW + HOUR },
      { app: 'zalo', name: 'c', state: 'disabled', reason: expect.not.stringContaining('\u001b'), restEndsAt: undefined },
      { app: 'zalo', name: 'gone', state: 'no_session', reason: undefined, restEndsAt: undefined },
    ]);
    expect(views[1]).toMatchObject({ usedToday: 12, dailyCap: 30, roomToday: 18, usageResetsAt: nextLocalMidnight(NOW), avgBatchMs: 1500, lastBatchMs: 900 });
    expect(views[2]?.roomToday).toBe(0);
  });

  it('starts today\'s usage and an ended rest over without anything being written', () => {
    session('zalo', 'z');
    record('zalo', 'z', { usedToday: 30, cooldownUntil: NOW + HOUR });
    time = NOW + 24 * HOUR;
    expect(data().accountViews()).toMatchObject([{ state: 'ready', usedToday: 0 }]);
  });

  it('looking never creates the database', () => {
    session('zalo', 'z');
    expect(data().accountViews()).toMatchObject([{ app: 'zalo', name: 'z', state: 'ready', usedToday: 0 }]);
    expect(existsSync(join(dataDir, 'checker.db'))).toBe(false);
  });
});

describe('plan', () => {
  it('says what the check then does', async () => {
    configure({ dailyCap: 2 });
    session('zalo', 'z');
    session('telegram', 't');
    const host = realHost();
    await check('--apps', 'telegram');
    const plan = await hostData(host).plan({ path: csv, apps: ['telegram', 'zalo'] });
    expect(plan.counts).toEqual({ rows: 5, numbers: 3, duplicates: 1, invalid: 1 });
    expect(plan.input.titles).toEqual(['name', 'phone']);
    expect(plan.apps).toMatchObject([
      { app: 'telegram', toAsk: 0, reused: 3 },
      { app: 'zalo', toAsk: 3, reused: 0, roomToday: 2, estimate: { stopping: { days: 2 } } },
    ]);
    const { outcome } = await check('--apps', 'telegram,zalo', '--no-wait');
    expect(outcome?.apps).toMatchObject([
      { app: 'telegram', asked: 0, left: 0 },
      { app: 'zalo', asked: 2, left: 1 },
    ]);
  });

  it('needs no run lock and leaves none: another window may be checking, or start while the user reads', async () => {
    session('zalo', 'z');
    const other = acquireRunLock(dataDir);
    try {
      expect((await data().plan({ path: csv, apps: ['zalo'] })).apps[0]?.toAsk).toBe(3);
    } finally {
      other.release();
    }
    const plan = await data().plan({ path: csv, apps: ['zalo'] });
    acquireRunLock(dataDir).release();
    expect(plan.apps[0]?.toAsk).toBe(3);
    expect(existsSync(join(dataDir, 'checker.db'))).toBe(false);
  });

  it('uses the column asked for, the list it was handed and the max age of the job', async () => {
    session('zalo', 'z');
    await check('--apps', 'zalo');
    writeFileSync(csv, 'phone,mobile\n0901234567,0934567890\n0912345678,0934567891\n');
    time = NOW + 40 * 24 * HOUR;
    const first = await data().plan({ path: csv, column: '1', apps: ['zalo'] });
    expect(first.apps[0]).toMatchObject({ toAsk: 2, reused: 0 });
    rmSync(csv);
    const continued = await data().plan({ path: csv, column: '1', apps: ['zalo'], parsed: first.input, maxAgeDays: 41 });
    expect(continued.apps[0]).toMatchObject({ toAsk: 0, reused: 2 });
  });

  it('rejects when only a person can choose the column, and when stored answers cannot be read instead of calling them absent', async () => {
    session('zalo', 'z');
    writeFileSync(csv, 'a,b\nx,y\n');
    await expect(data().plan({ path: csv, apps: ['zalo'] })).rejects.toBeInstanceOf(PhoneColumnError);
    writeFileSync(csv, 'phone\n0901234567\n');
    writeFileSync(join(dataDir, 'checker.db'), 'this is no database, only text that is long enough to be read as one'.repeat(20));
    await expect(data().plan({ path: csv, apps: ['zalo'] })).rejects.toThrow('results database');
    // The home screen still opens.
    expect(data().accountViews()).toMatchObject([{ name: 'z', state: 'ready' }]);
  });
});

describe('lastJob', () => {
  it('offers the run that stopped at the daily cap until a later one finishes it', async () => {
    configure({ dailyCap: 2 });
    session('zalo', 'z');
    expect(data().lastJob()).toBeUndefined();
    await check('--apps', 'zalo', '--no-wait');
    expect(data().lastJob()).toEqual({
      input: { path: csv, column: '2' },
      file: 'same',
      rows: 5,
      apps: ['zalo'],
      report: join(dir, 'out.csv'),
      at: NOW,
      left: 1,
    });
    // A finished check of something else does not hide it.
    session('telegram', 't');
    await check('--apps', 'telegram');
    expect(data().lastJob()).toMatchObject({ apps: ['zalo'], left: 1 });
    time = NOW + 24 * HOUR;
    await check('--apps', 'zalo', '--no-wait');
    expect(data().lastJob()).toBeUndefined();
  });

  it('says when the list was changed since, or is gone', async () => {
    configure({ dailyCap: 1 });
    session('zalo', 'z');
    await check('--apps', 'zalo', '--no-wait');
    utimesSync(csv, NOW / 1000 + 60, NOW / 1000 + 60);
    expect(data().lastJob()?.file).toBe('changed');
    rmSync(csv);
    expect(data().lastJob()?.file).toBe('missing');
  });
});

describe('the outcome of run()', () => {
  it('a check stopped by the daily cap: counts, the reason as a code, when to go on, and the file', async () => {
    configure({ dailyCap: 2 });
    session('zalo', 'z');
    session('telegram', 't');
    answer = (app, e164) => (app === 'telegram' && e164 === '+84912345678' ? 'unknown' : app === 'telegram' ? 'not_found' : 'yes');
    const { code, outcome } = await check('--apps', 'telegram,zalo', '--no-wait');
    expect(code).toBe(0);
    expect(outcome).toEqual({
      state: 'daily_cap',
      reports: [join(dir, 'out.csv')],
      apps: [
        { app: 'telegram', yes: 0, notFound: 2, unknown: 1, skipped: 0, stale: 0, asked: 3, left: 1, reasons: [{ kind: 'unclear', numbers: 1 }], resumeAt: undefined },
        { app: 'zalo', yes: 2, notFound: 0, unknown: 1, skipped: 0, stale: 0, asked: 2, left: 1, reasons: [{ kind: 'daily_cap' }], resumeAt: nextLocalMidnight(NOW) },
      ],
      resumeAt: nextLocalMidnight(NOW),
      durationMs: 0,
    });
  });

  it('a check stopped with Ctrl+C, and the rebuild of its report', async () => {
    session('zalo', 'z');
    answer = () => {
      process.emit('SIGINT');
      return 'yes';
    };
    const stopped = await check('--apps', 'zalo');
    expect(stopped).toMatchObject({ code: 130, outcome: { state: 'stopped', apps: [{ yes: 1, asked: 1, left: 2, reasons: [{ kind: 'stopped' }] }] } });
    const again = join(dir, 'again.csv');
    const rebuilt = await realHost().run(['report', '--out', again, '--apps', 'zalo', '--', csv], 'en');
    expect(rebuilt).toMatchObject({ code: 0, outcome: { state: 'incomplete', reports: [again], apps: [{ yes: 1, unknown: 2, asked: 0, left: 2, reasons: [] }] } });
  });

  it('a command that fails has none', async () => {
    expect(await check('--apps', 'nonsense')).toEqual({ code: 1, error: expect.stringContaining('nonsense') });
  });
});
