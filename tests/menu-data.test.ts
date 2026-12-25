import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { menuHost } from '../src/cli.ts';
import { PhoneColumnError } from '../src/csv.ts';
import { openRunHistory } from '../src/history.ts';
import type { Lang } from '../src/i18n/index.ts';
import { SheetError } from '../src/input.ts';
import { acquireRunLock } from '../src/lock.ts';
import { hostData, type HostData } from '../src/menu/data.ts';
import { appChoice } from '../src/menu/lookup.ts';
import { localDay, nextLocalMidnight, Store, type AccountState } from '../src/store.ts';
import type { Adapter, App, CheckStatus } from '../src/types.ts';
import { scriptedTerminal } from './helpers/menu-io.ts';
import { rawWorkbookFiles, writeTestWorkbook } from './helpers/workbook.ts';
import { storedZip } from '../src/zip.ts';

const HOUR = 60 * 60 * 1000;
const NOW = new Date(2026, 11, 7, 9, 0, 0).getTime();

let dir: string;
let dataDir: string;
let csv: string;
let time: number;
/** What the fake platforms answer; may also do something during the lookup. */
let answer: (app: App, e164: string) => CheckStatus;
let asked: string[];
let printed: string[];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pac-menu-data-'));
  dataDir = join(dir, 'home', 'data');
  csv = join(dir, 'list.csv');
  writeFileSync(csv, 'name,phone\nAn,0901234567\nBinh,0912345678\nChi,0987654321\nAn,+84901234567\nDung,abc\n');
  time = NOW;
  // The clock of the tests is not that of the file system.
  utimesSync(csv, NOW / 1000 - 60, NOW / 1000 - 60);
  answer = () => 'yes';
  asked = [];
  printed = [];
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
        asked.push(...batch.map(({ e164 }) => e164));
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
      print: (text) => printed.push(text),
      exit: () => {},
    },
    {},
  );
}

const data = (lang: Lang = 'en'): HostData => hostData(realHost(), () => lang);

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

  it('counts what a killed run may have asked after midnight, as the next check will', () => {
    configure({ dailyCap: 30, batchSize: 10 });
    session('zalo', 'z');
    record('zalo', 'z', { usedToday: 25, batchOut: true });
    time = NOW + 24 * HOUR;
    expect(data().accountViews()).toMatchObject([{ usedToday: 10, roomToday: 20, usageResetsAt: nextLocalMidnight(time) }]);
  });

  it('gives an account no room while the clock shows a day before the one it counts, and says when it has some', () => {
    configure({ dailyCap: 30 });
    session('zalo', 'z');
    record('zalo', 'z', { usedToday: 12 });
    time = NOW - 24 * HOUR;
    const views = data().accountViews();
    expect(views).toMatchObject([{ state: 'ready', usedToday: 12, roomToday: 0, usageResetsAt: nextLocalMidnight(time) }]);
    // The screens that offer a check go by that.
    expect(appChoice('zalo', true, views)).toMatchObject({ state: 'used_up', again: nextLocalMidnight(time) });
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
    const plan = await hostData(host, () => 'en').plan({ path: csv, apps: ['telegram', 'zalo'] });
    expect(plan.counts).toEqual({ rows: 5, check: 3, duplicate: 1, invalid: 1, noConsent: 0 });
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

  it('uses the column asked for, and the answers of the job it continues however old they are', async () => {
    configure({ dailyCap: 2 });
    session('zalo', 'z');
    await check('--apps', 'zalo', '--no-wait');
    const job = await data().lastJob();
    time = NOW + 40 * 24 * HOUR;
    expect((await data().plan({ path: csv, column: '2', apps: ['zalo'] })).apps[0]).toMatchObject({ toAsk: 3, reused: 0 });
    const continued = await data().plan({ path: csv, column: '2', apps: ['zalo'], ...(job === undefined ? {} : { job, source: job.source }) });
    expect(continued).toMatchObject({ apps: [{ toAsk: 1, reused: 2 }], moved: undefined });
    writeFileSync(csv, 'phone,mobile\n0901234567,0934567890\n0912345678,0934567891\n');
    expect((await data().plan({ path: csv, column: '2', apps: ['zalo'], ...(job === undefined ? {} : { job, source: job.source }) })).moved).toBe('phone');
  });

  it('a workbook with a consent column: nobody without a clear yes is planned, looked up or counted', async () => {
    session('telegram', 't');
    const book = join(dir, 'khách.xlsx');
    writeTestWorkbook(book, [
      {
        name: 'Tháng 12',
        rows: [
          ['Tên', 'SĐT', 'Đồng ý'],
          ['An', '0901234567', 'có'],
          ['An', '0901234567', 'có'],
          ['Bình', '0912345678', 'không'],
          ['Chi', '0987654321', 'chờ gọi lại'],
          ['Dũng', '0934567890', ''],
          ['Em', '12', 'có'],
        ],
      },
    ]);
    // Bình was looked up before he said no.
    await realHost().run(['check', '--out', join(dir, 'old.csv'), '--apps', 'telegram', '--', csv], 'en');
    asked = [];
    const choice = { path: book, consentColumn: 'Đồng ý' };
    const plan = await data('vi').plan({ ...choice, apps: ['telegram'] });
    expect(plan.counts).toEqual({ rows: 6, check: 1, duplicate: 1, invalid: 1, noConsent: 3 });
    expect(plan.apps).toMatchObject([{ toAsk: 0, reused: 1 }]);
    expect(plan).toMatchObject({ storedWithoutConsent: 2, workbookProblem: undefined, target: { path: join(dir, 'khách-ket-qua.xlsx'), state: 'new', isOpen: false } });
    expect(plan.input.consent).toMatchObject({ rows: { yes: 3, no: 1, empty: 1, unclear: 1 }, unclear: [{ text: 'chờ gọi lại', rows: 1 }] });
    // The user accepts that answer for this run.
    const accepted = await data('vi').plan({ ...choice, consentYes: 'chờ gọi lại', apps: ['telegram'] });
    expect(accepted.counts).toMatchObject({ check: 2, noConsent: 2 });
    expect(asked).toEqual([]);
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
    expect(await data().lastJob()).toBeUndefined();
    await check('--apps', 'zalo', '--no-wait');
    expect(await data().lastJob()).toMatchObject({
      input: { path: csv, column: '2' },
      source: { format: 'csv', columnTitle: 'phone' },
      file: 'same',
      rows: 5,
      apps: ['zalo'],
      report: join(dir, 'out.csv'),
      startedAt: NOW,
      at: NOW,
      interrupted: false,
      left: 1,
    });
    // A finished check of something else does not hide it.
    session('telegram', 't');
    await check('--apps', 'telegram');
    expect(await data().lastJob()).toMatchObject({ apps: ['zalo'], left: 1 });
    time = NOW + 24 * HOUR;
    await check('--apps', 'zalo', '--no-wait');
    expect(await data().lastJob()).toBeUndefined();
  });

  it('counts what has no answer, asked or not, as the closing screen does', async () => {
    configure({ dailyCap: 1 });
    session('zalo', 'z');
    answer = () => 'unknown';
    const closing = await check('--apps', 'zalo', '--no-wait');
    expect(closing.outcome?.apps).toMatchObject([{ app: 'zalo', left: 3 }]);
    expect(await data().lastJob()).toMatchObject({ left: 3 });
  });

  it('says when the list was changed since, or is gone', async () => {
    configure({ dailyCap: 1 });
    session('zalo', 'z');
    await check('--apps', 'zalo', '--no-wait');
    utimesSync(csv, NOW / 1000 + 60, NOW / 1000 + 60);
    expect((await data().lastJob())?.file).toBe('changed');
    rmSync(csv);
    expect((await data().lastJob())?.file).toBe('missing');
  });
});

describe('an interrupted job', () => {
  /** What a crash leaves: the record of a run that is still "running", as it was at its start, by a process that is gone. */
  function crash(): void {
    const runs = openRunHistory(dataDir);
    const run = runs?.list()[0];
    if (run?.progress === undefined) throw new Error('no run');
    const progress = Object.fromEntries(Object.entries(run.progress).map(([app, counts]) => [app, { ...counts, tried: 0 }]));
    runs?.add({ ...run, state: 'running', pid: process.pid, progress });
  }

  it('is offered with what the database says is left, also when only its result is missing', async () => {
    configure({ dailyCap: 2 });
    session('zalo', 'z');
    await check('--apps', 'zalo', '--no-wait');
    crash();
    expect(await data().lastJob()).toMatchObject({ interrupted: true, left: 1 });
    configure({ dailyCap: 30 });
    await check('--apps', 'zalo');
    crash();
    expect(await data().lastJob()).toMatchObject({ interrupted: true, left: 0 });
  });

  it('numbers that always come back unknown do not keep a job open', async () => {
    session('zalo', 'z');
    answer = () => 'unknown';
    await check('--apps', 'zalo');
    expect(await data().lastJob()).toBeUndefined();
  });

  it('continues under its id, and is then finished', async () => {
    configure({ dailyCap: 2 });
    session('zalo', 'z');
    await check('--apps', 'zalo', '--no-wait');
    const job = await data().lastJob();
    time = NOW + 24 * HOUR;
    asked = [];
    expect(await check(`--resume=${job?.id}`)).toMatchObject({ code: 0, outcome: { state: 'complete' } });
    expect(asked).toHaveLength(1);
    expect(await data().lastJob()).toBeUndefined();
  });
});

describe('where a result goes', () => {
  it('tells an earlier result of the same list from one of another list, one somebody saved again and a foreign file', async () => {
    session('zalo', 'z');
    const out = join(dir, 'list-result.xlsx');
    const target = async (path = out) => (await data().plan({ path: csv, apps: ['zalo'], out: path })).target;
    expect(await target()).toMatchObject({ state: 'new' });
    const { outcome } = await realHost().run(['check', '--out', out, '--with-csv', '--apps', 'zalo', '--', csv], 'en');
    expect(outcome?.reports).toEqual([out, join(dir, 'list-result.csv')]);
    expect(await target()).toMatchObject({ state: 'update', free: join(dir, 'list-result-2.xlsx') });

    writeFileSync(join(dir, '~$list-result.xlsx'), '');
    expect((await target()).isOpen).toBe(true);

    // The list lost a number that is in the result.
    const list = readFileSync(csv, 'utf8');
    writeFileSync(csv, 'name,phone\nAn,0901234567\n');
    expect((await target()).state).toBe('other_list');
    writeFileSync(csv, `${list}Em,0934567890\n`);
    expect((await target()).state).toBe('update');

    // Another program keeps our property and writes its own name.
    const custom = Buffer.from('<Properties><property name="PhoneAppCheckerColumns"><vt:i4>2</vt:i4></property></Properties>');
    writeFileSync(out, storedZip([...rawWorkbookFiles({ sheets: [{ name: 'S', data: '' }] }), ['docProps/app.xml', Buffer.from('<Application>Microsoft Excel</Application>')], ['docProps/custom.xml', custom]]));
    expect((await target()).state).toBe('edited');

    const foreign = join(dir, 'notes.xlsx');
    writeFileSync(foreign, 'mine');
    expect(await target(foreign)).toMatchObject({ state: 'foreign', free: join(dir, 'notes-2.xlsx') });
    expect(await target(csv)).toMatchObject({ state: 'blocked', problem: 'input' });
    expect(await target(join(dataDir, 'x.xlsx'))).toMatchObject({ state: 'blocked', problem: 'data' });
    expect(await target(join(dir, 'missing', 'x.xlsx'))).toMatchObject({ state: 'blocked', problem: 'no_folder' });
  });
});

describe('choosing a sheet and a column', () => {
  it('counts the numbers of each sheet and asks for one when several have some', async () => {
    const book = join(dir, 'book.xlsx');
    writeTestWorkbook(book, [
      { name: 'Một', rows: [['Tên', 'SĐT'], ['An', '0901234567'], ['Bình', '0912345678']] },
      { name: 'Ghi chú', rows: [['x', 'y'], ['a', 'b']] },
      { name: 'Hai', rows: [['SĐT'], ['0987654321']] },
    ]);
    expect(await data().sheets(book)).toMatchObject([
      { index: 1, name: 'Một', hidden: false, numbers: 2 },
      { index: 2, name: 'Ghi chú' },
      { index: 3, name: 'Hai', numbers: 1 },
    ]);
    await expect(data().plan({ path: book, apps: ['zalo'] })).rejects.toBeInstanceOf(SheetError);
    await expect(data().columns({ path: book })).rejects.toBeInstanceOf(SheetError);
    expect(await data().columns({ path: book, sheet: 'Một' })).toMatchObject({ sheet: { index: 1, name: 'Một' }, rows: 2, columns: [{ title: 'Tên', phones: 0 }, { title: 'SĐT', phones: 2 }] });
    expect(await data().sheets(csv)).toEqual([]);
  });

  it('shows samples without a readable number, and what each column would be good for', async () => {
    writeFileSync(csv, 'name,phone,agreed\nAn,0901234567,yes\nBinh,0912345678,no\nChi,,x\n');
    const { rows, columns } = await data().columns({ path: csv });
    expect(rows).toBe(3);
    expect(columns.map(({ index, title, filled, phones, agreed }) => [index, title, filled, phones, agreed])).toEqual([
      [1, 'name', 3, 0, 0],
      [2, 'phone', 2, 2, 0],
      [3, 'agreed', 3, 0, 2],
    ]);
    expect(columns[0]?.samples).toEqual(['An', 'Binh', 'Chi']);
    expect(JSON.stringify(columns)).not.toMatch(/901234567|912345678/);
    expect(columns[1]?.samples).toHaveLength(2);
    // Without titles the first row is a person.
    writeFileSync(csv, 'An,0901234567\nBinh,0912345678\n');
    expect(await data().columns({ path: csv })).toMatchObject({ rows: 2, columns: [{ title: '', samples: ['An', 'Binh'] }, { title: '', phones: 2 }] });
  });
});

describe('changing what is stored', () => {
  it('finds, erases and purges, and refuses while another window works', async () => {
    session('zalo', 'z');
    expect(await data().findPerson('abc')).toBeUndefined();
    expect((await data().findPerson('0901234567'))?.stored.answers).toBe(0);
    expect(existsSync(join(dataDir, 'checker.db'))).toBe(false);
    await check('--apps', 'zalo');
    const person = await data().findPerson('0901234567');
    if (person === undefined) throw new Error('not found');
    expect(person).toMatchObject({ phone: { e164: '+84901234567' }, stored: { answers: 1 } });
    expect(person.masked).not.toContain('901234567');

    const other = acquireRunLock(dataDir);
    await expect(data().erasePerson(person.phone)).rejects.toThrow('already running');
    await expect(data().purgeOlder(0)).rejects.toThrow('already running');
    await expect(data().removeAccount('zalo', 'z')).rejects.toThrow('already running');
    other.release();

    const steps: string[] = [];
    const erased = await data().erasePerson(person.phone, (step) => steps.push(step));
    expect(erased).toMatchObject({ isErased: true, removed: { answers: 1 } });
    expect(steps.at(-1)).toBe('search');
    // The user's own list still has the person.
    expect(erased.userFiles).toContainEqual({ path: csv, contains: true });
    time = NOW + 24 * HOUR;
    expect((await data().findOlder(0)).answers).toBe(2);
    expect((await data().purgeOlder(0)).removed.answers).toBe(2);
    expect((await data().findOlder(0)).answers).toBe(0);
  });

  it('removes a login and keeps what it used today', async () => {
    session('zalo', 'z');
    record('zalo', 'z', { usedToday: 7 });
    expect(await data().removeAccount('zalo', 'z')).toEqual({ deleted: true, usedToday: 7, unlink: true });
    expect(data().accountViews().filter(({ state }) => state !== 'no_session')).toEqual([]);
    acquireRunLock(dataDir).release();
  });

  it('saves an app setting and says when a cap is above the standard one', () => {
    data().saveAppSettings('zalo', { enabled: true, dailyCap: 45 });
    expect(data().appSettings().find(({ app }) => app === 'zalo')).toEqual({ app: 'zalo', enabled: true, dailyCap: 45, standardCap: 30, isAboveStandard: true, accounts: 0 });
    expect(() => data().saveAppSettings('zalo', { dailyCap: 0 })).toThrow('whole number');
  });
});

describe('a trial and a single number', () => {
  it('writes an empty workbook, reads it back filled in, and gives the scores as data', async () => {
    session('telegram', 't');
    const path = join(dir, 'trial.xlsx');
    data('vi').writeTrialTemplate(path, ['telegram', 'zalo']);
    expect(() => data('vi').writeTrialTemplate(path, ['telegram'])).toThrow('already exists');
    writeTestWorkbook(path, [{ name: 'Trial', rows: [['Số điện thoại', 'telegram', 'zalo'], ['0901234567', 'có', ''], [], ['0912345678', 'không', 'x'], ['12', 'có', '']] }]);
    const trial = await data('vi').readTrial({ path });
    expect(trial.people.map(({ row }) => row)).toEqual([2, 4]);
    expect(trial).toMatchObject({ invalidRows: [5], apps: [{ app: 'telegram', known: 2, accounts: 1 }, { app: 'zalo', known: 1, accounts: 0 }] });
    const result = await realHost().run(['trial', '--apps', 'telegram', '--no-wait', '--', path], 'vi');
    expect(result).toMatchObject({ code: 0, trial: { stopped: false, left: [], scores: [{ app: 'telegram', judged: 2, agree: 1, wrongYes: [4], verdict: 'wrong' }] } });
    expect(printed).toEqual([]);
  });

  it('looks one number up without naming it on a command line, and gives the answers as data', async () => {
    session('telegram', 't');
    const result = await realHost().run(['check-number', '--consent', '--apps', 'telegram,zalo'], 'en', '+84901234567');
    expect(result).toMatchObject({ code: 0, answers: [{ app: 'telegram', answer: 'yes' }, { app: 'zalo', reason: 'no_account' }] });
    expect(printed).toEqual([]);
    expect(openRunHistory(dataDir)?.list()).toEqual([]);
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
