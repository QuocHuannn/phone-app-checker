import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createProgram } from '../src/cli.ts';
import { CURRENT_CONFIG_VERSION } from '../src/config.ts';
import { openRunHistory, type RunEntry } from '../src/history.ts';
import { inputState, isFinished, isRunning, jobMaxAge, jobProgress, unfinishedRun } from '../src/job.ts';
import { acquireRunLock } from '../src/lock.ts';
import { Store } from '../src/store.ts';
import type { App, CheckStatus, PhoneNumber } from '../src/types.ts';
import { writeTestWorkbook } from './helpers/workbook.ts';

const DAY = 24 * 60 * 60 * 1000;
const START = new Date(2026, 11, 1, 9, 0, 0).getTime();

let dir: string;
let data: string;
let list: string;
let out: string;
let now: number;
let asked: string[];
let logs: string[];
/** What the fake app says; a function may also look at the files while the check runs. */
let answer: (e164: string) => CheckStatus;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pac-job-'));
  data = join(dir, 'data');
  list = join(dir, 'customers.csv');
  out = join(dir, 'report.csv');
  now = START;
  asked = [];
  logs = [];
  answer = () => 'yes';
  configure({ dailyCap: 30 });
  mkdirSync(join(data, 'sessions', 'zalo', 'a'), { recursive: true });
});
afterEach(() => {
  process.exitCode = undefined;
  rmSync(dir, { recursive: true, force: true });
});

function configure(zalo: Record<string, unknown>, maxAgeDays = 30): void {
  const off = { enabled: false };
  const apps = { telegram: off, whatsapp: off, viber: off, line: off, threema: off, matrix: off, zalo: { enabled: true, batchSize: 10, minIntervalMs: 0, jitterMs: 0, ...zalo } };
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ configVersion: CURRENT_CONFIG_VERSION, defaultRegion: 'VN', maxAgeDays, dataDir: data, apps }));
}
const phone = (n: number) => `09${String(10_000_000 + n)}`;
const writeList = (count: number, title = 'phone') => writeFileSync(list, [title, ...Array.from({ length: count }, (_, n) => phone(n))].join('\n'));

async function check(...args: string[]): Promise<number> {
  const before = asked.length;
  await createProgram({
    loadAdapter: async (app) => ({
      app,
      login: async () => {},
      open: async () => ({
        check: async (batch) => {
          asked.push(...batch.map(({ e164 }) => e164));
          return new Map(batch.map(({ e164 }) => [e164, answer(e164)]));
        },
        close: async () => {},
      }),
    }),
    now: () => now,
    lifecycleDir: join(dir, 'lifecycle'),
    env: {},
    log: (message) => logs.push(message),
    print: () => {},
  }).parseAsync(['node', 'x', '--config', join(dir, 'config.json'), 'check', ...(args.includes(list) ? [] : [list]), '--no-wait', '--out', out, ...args]);
  return asked.length - before;
}
const runs = (): RunEntry[] => openRunHistory(data)?.list() ?? [];

describe('a list longer than the daily limit', () => {
  it('1,200 numbers at 30 a day finish on day 40, each looked up once, although answers count as old after 30 days', async () => {
    writeList(1200);
    const finishedOn: number[] = [];
    for (let day = 1; day <= 40; day += 1) {
      now = START + (day - 1) * DAY;
      const count = await check();
      expect(count, `day ${day}`).toBe(30);
      if (runs()[0]?.state === 'finished') finishedOn.push(day);
    }
    expect(finishedOn).toEqual([40]);
    expect(asked).toHaveLength(1200);
    expect(new Set(asked).size).toBe(1200);
    // One job, one line in the history.
    expect(runs()).toHaveLength(1);
    // Checking the finished list again is a new job, and that one refreshes the answers that are old by now.
    now += DAY;
    await check();
    expect(runs()[0]?.startedAt).toBe(now);
  });

  it('without a job to continue the same list would start over: that is what the pinned age prevents', () => {
    expect(jobMaxAge(30 * DAY, START, START + 39 * DAY)).toBeGreaterThan(39 * DAY);
    expect(jobMaxAge(30 * DAY, START, START + 5 * DAY)).toBe(30 * DAY);
    // "Check everything again" does so in its first run, and keeps what that run fetched in the ones after it.
    expect(jobMaxAge(0, START, START)).toBe(0);
    expect(jobMaxAge(0, START, START + DAY)).toBeGreaterThan(DAY);
  });

  it('is finished when every number was tried once: those that stay unknown do not keep it open', async () => {
    writeList(60);
    answer = (e164) => (e164.endsWith('3') ? 'unknown' : 'yes');
    await check();
    expect(runs()[0]).toMatchObject({ state: 'stopped', progress: { zalo: { needed: 60, tried: 30 } } });
    now += DAY;
    await check();
    expect(runs()[0]).toMatchObject({ state: 'finished', progress: { zalo: { needed: 60, tried: 60, yes: 54, notFound: 0, unknown: 6 } } });
    expect(unfinishedRun(data)).toBeUndefined();
  });

  it('starts over after a longer pause, for another file and when the user says how old answers may be', async () => {
    writeList(60);
    await check();
    const first = runs()[0]?.id;
    now += 31 * DAY;
    await check();
    expect(runs()[0]?.id).not.toBe(first);
    const second = runs()[0]?.id;
    now += DAY;
    await check('--max-age', '30');
    expect(runs()[0]?.id).not.toBe(second);
    const third = runs()[0]?.id;
    writeList(61);
    now += DAY;
    await check();
    expect(runs()[0]?.id).not.toBe(third);
  });
});

describe('the record of a run', () => {
  it('is there from before the first lookup, says how to read the list again, and holds no number', async () => {
    const book = join(dir, 'list.xlsx');
    writeTestWorkbook(book, [{ name: 'Tháng 12', rows: [['Tên', 'SĐT', 'Đồng ý'], ['An', '0901234567', 'có'], ['Chi', '0912345678', 'không']] }]);
    list = book;
    let during = '';
    answer = () => {
      during = readFileSync(join(data, 'runs.json'), 'utf8');
      expect(isRunning(runs()[0] as RunEntry, data)).toBe(true);
      expect(unfinishedRun(data)).toBeUndefined();
      return 'yes';
    };
    await check('--consent-column', 'Đồng ý');
    const [entry] = (JSON.parse(during) as { runs: RunEntry[] }).runs;
    expect(entry).toMatchObject({
      state: 'running',
      pid: process.pid,
      startedAt: START,
      csv: book,
      report: out,
      rows: 2,
      input: { format: 'xlsx', sheet: 'Tháng 12', width: 3, column: 2, columnTitle: 'SĐT', consentColumn: 3, consentTitle: 'Đồng ý' },
      progress: { zalo: { needed: 1, tried: 0 } },
    });
    const after = readFileSync(join(data, 'runs.json'), 'utf8');
    for (const text of [during, after]) expect(text).not.toMatch(/901234567|912345678|"An"/);
    expect(runs()[0]).toMatchObject({ state: 'finished' });
    expect(runs()[0]).not.toHaveProperty('pid');
  });

  it('does not remember a title that is a phone number', async () => {
    writeFileSync(list, '0901234567,Hotline 0283 822 1234\n0912345678,x\n');
    await check();
    expect(runs()[0]?.input).toMatchObject({ column: 1 });
    writeFileSync(list, 'Hotline 0283 822 1234,n\n0912345678,x\n');
    await check('--column', '1');
    // Longer than three digits, which a time or a random ID can have by chance.
    expect(readFileSync(join(data, 'runs.json'), 'utf8')).not.toMatch(/Hotline|283\D?822|822\D?1234/);
    // Not as a hash either: all the numbers there are could be tried against one.
    expect(runs()[0]?.input).not.toHaveProperty('titleMark');
    // The shortest numbers in use have five digits.
    writeFileSync(list, 'Tổng đài 19 001,n\n0912345678,x\n');
    await check('--column', '1');
    expect(runs()[0]?.input).not.toHaveProperty('titleMark');
    // Any other title that is not kept as text has a hash, with a salt of its own each time.
    writeFileSync(list, `${'Số điện thoại của khách hàng thân thiết năm nay'},n\n0912345678,x\n`);
    await check('--column', '1');
    const first = runs()[0]?.input?.titleMark;
    now += DAY;
    await check('--column', '1', '--max-age', '0');
    expect(first).toMatch(/^[\w-]{16}:[\w-]{22}$/);
    expect(runs()[0]?.input?.titleMark).not.toBe(first);
    expect(readFileSync(join(data, 'runs.json'), 'utf8')).not.toContain('thân thiết');
  });

  it('left running by a process that is gone is an interrupted run', async () => {
    writeList(60);
    await check();
    const history = openRunHistory(data);
    const run = runs()[0] as RunEntry;
    history?.add({ ...run, state: 'running', pid: process.pid });
    expect(unfinishedRun(data)).toMatchObject({ interrupted: true, run: { id: run.id } });
    // The same record while its process holds the lock.
    const lock = acquireRunLock(data);
    expect(unfinishedRun(data)).toBeUndefined();
    lock.release();
    // Another command has the lock: that is not this run.
    writeFileSync(join(data, 'check.lock'), JSON.stringify({ pid: process.ppid }));
    expect(unfinishedRun(data)?.interrupted).toBe(true);
  });

  it('does not claim to run after an error ended it', async () => {
    writeList(5);
    await expect(check('--out', join(dir, 'missing', 'x.csv'))).rejects.toThrow('does not exist');
    expect(runs()).toEqual([]);
    answer = () => {
      // The place for the report disappears while the check runs.
      renameSync(join(dir, 'reports'), join(dir, 'gone'));
      answer = () => 'yes';
      return 'yes';
    };
    mkdirSync(join(dir, 'reports'));
    await expect(check('--out', join(dir, 'reports', 'x.csv'))).rejects.toThrow('The report could not be written');
    expect(runs()[0]?.state).toBe('stopped');
  });

  it('of an older version still loads, and cannot be continued', () => {
    mkdirSync(data, { recursive: true });
    const old = { at: 5, csv: list, apps: ['zalo'], rows: 3, report: out, log: '' };
    writeFileSync(join(data, 'runs.json'), JSON.stringify({ runs: [{ ...old, id: 'x', state: 'paused' }, { ...old, id: 'y', startedAt: 1, state: 'stopped', input: { format: 'xls' } }, old] }));
    expect(runs()).toEqual([old, old, old]);
    expect(unfinishedRun(data)).toBeUndefined();
  });

  it('is not offered again when the same list was started anew later', async () => {
    writeList(60);
    await check();
    now += DAY;
    configure({ dailyCap: 1000 });
    await check('--max-age', '0');
    expect(runs().map(({ state }) => state)).toEqual(['finished', 'stopped']);
    expect(unfinishedRun(data)).toBeUndefined();
  });

  it('is not offered again when the list was checked later with a consent column: going on would ask who said no', async () => {
    writeFileSync(list, ['phone,agreed', `${phone(1)},yes`, `${phone(2)},no`, `${phone(3)},yes`].join('\n'));
    configure({ dailyCap: 1 });
    await check();
    configure({ dailyCap: 1000 });
    await check('--consent-column', 'agreed');
    expect(runs().map(({ state }) => state)).toEqual(['finished', 'stopped']);
    expect(unfinishedRun(data)).toBeUndefined();
  });

  it('is not offered for the apps either that the later check with a consent column left out', async () => {
    writeFileSync(list, ['phone,agreed', `${phone(1)},yes`, `${phone(2)},no`, `${phone(3)},yes`].join('\n'));
    mkdirSync(join(data, 'sessions', 'telegram', 'a'), { recursive: true });
    configure({ dailyCap: 1 });
    await check('--apps', 'telegram,zalo');
    expect(unfinishedRun(data)?.apps).toEqual(['telegram', 'zalo']);
    await check('--apps', 'telegram', '--consent-column', 'agreed');
    expect(unfinishedRun(data)).toBeUndefined();
  });

  it('is not offered either when it counted an unclear answer as a yes and the list was checked again since, maybe without it', async () => {
    writeFileSync(list, ['phone,agreed', `${phone(1)},yes`, `${phone(2)},maybe`, `${phone(3)},yes`].join('\n'));
    mkdirSync(join(data, 'sessions', 'telegram', 'a'), { recursive: true });
    configure({ dailyCap: 1 });
    await check('--apps', 'telegram,zalo', '--consent-column', 'agreed', '--consent-yes', 'maybe');
    expect(unfinishedRun(data)?.apps).toEqual(['telegram', 'zalo']);
    await check('--apps', 'telegram', '--consent-column', 'agreed');
    expect(unfinishedRun(data)).toBeUndefined();
  });

  it.each([
    ['copied', 0],
    ['renamed', 0],
    ['out of a zip file, which rounds the date', 1.9],
  ])('is not offered either when the list was checked again under another name, %s, with a consent column', async (how, rounded) => {
    writeFileSync(list, ['phone,agreed', `${phone(1)},yes`, `${phone(2)},no`, `${phone(3)},yes`].join('\n'));
    utimesSync(list, 1_700_000_000, 1_700_000_000);
    configure({ dailyCap: 1 });
    await check();
    expect(unfinishedRun(data)).toBeDefined();
    const [first, other] = [list, join(dir, 'other name.csv')];
    copyFileSync(first, other);
    utimesSync(other, 1_700_000_000, 1_700_000_000 - rounded);
    if (how === 'renamed') rmSync(first);
    configure({ dailyCap: 1000 });
    list = other;
    await check('--consent-column', 'agreed');
    expect(unfinishedRun(data)).toBeUndefined();
  });

  it('that the user gives up is not offered again and keeps its place', async () => {
    writeList(60);
    await check();
    const given = runs()[0]?.id ?? '';
    const history = openRunHistory(data);
    history?.add({ at: now + DAY, csv: join(dir, 'other.csv'), apps: ['zalo'], rows: 1, report: join(dir, 'other-result.csv'), log: '' });
    history?.finish(given);
    expect(runs().find(({ id }) => id === given)?.state).toBe('finished');
    expect(runs().at(-1)?.id).toBe(given);
    expect(unfinishedRun(data)?.run.id).not.toBe(given);
  });
});

describe('going on with a job', () => {
  const resume = (...args: string[]) => check('--resume', runs()[0]?.id ?? '', ...args);

  it('reads the list the same way without being told again, and keeps the job', async () => {
    const book = join(dir, 'list.xlsx');
    const rows = [['Mã', 'Số A', 'Số B', 'OK'], ...Array.from({ length: 40 }, (_, n) => [n, phone(n), phone(1000 + n), n % 2 === 0 ? 'x' : ''])];
    writeTestWorkbook(book, [{ name: 'Một', rows }, { name: 'Hai', rows }]);
    list = book;
    configure({ dailyCap: 15 });
    await check('--sheet', 'Hai', '--column', '3', '--consent-column', 'OK');
    const first = runs()[0];
    now += DAY;
    expect(await resume()).toBe(5);
    expect(runs()).toHaveLength(1);
    expect(runs()[0]).toMatchObject({ id: first?.id, startedAt: START, state: 'finished', input: first?.input });
    expect(asked.every((e164) => e164.startsWith('+8491000'))).toBe(true);
  });

  it('stops when the column is not where it was: nothing is guessed', async () => {
    writeFileSync(list, `name,phone\n${Array.from({ length: 40 }, (_, n) => `A,${phone(n)}`).join('\n')}`);
    await check();
    writeFileSync(list, `phone,old phone\n${Array.from({ length: 40 }, (_, n) => `${phone(n)},${phone(500 + n)}`).join('\n')}`);
    asked = [];
    now += DAY;
    await expect(resume()).rejects.toMatchObject({ key: 'jobListChanged', args: [{ option: '--column' }] });
    expect(asked).toEqual([]);
    // Saying which one it is settles it.
    expect(await resume('--column', 'phone')).toBe(10);
  });

  const people = [['Lan', 'yes'], ['Minh', 'no'], ['Hoa', 'yes']];
  const withConsent = (title: string, front: readonly string[] = []): void =>
    writeFileSync(list, [['name', 'phone', ...front, title], ...people.map(([name = '', answer = ''], n) => [name, phone(n), ...front.map(() => 'yes'), answer])].map((row) => row.join(',')).join('\n'));

  it.each([
    ['a plain one', 'Consent', []],
    ['one with a date in it', 'Dong y tu 01/12/2026', []],
    ['a long one', 'Khach dong y cho kiem tra ung dung nhan tin', []],
    ['none', '', []],
  ])('never takes another column for the consent, whatever its title is: %s', async (_name, title, front) => {
    configure({ dailyCap: 1 });
    withConsent(title, front);
    await check('--column', '2', '--consent-column', '3');
    withConsent(title, ['VIP']);
    now += DAY;
    asked = [];
    await expect(resume()).rejects.toMatchObject({ key: 'jobListChanged', args: [{ option: '--consent-column' }] });
    expect(asked).toEqual([]);
    expect(await resume('--consent-column', '4')).toBe(1);
    expect(asked).toEqual([`+84${phone(2).slice(1)}`]);
  });

  it('goes on without a question when a long title proves that the changed list is the same', async () => {
    configure({ dailyCap: 1 });
    withConsent('Khach dong y cho kiem tra ung dung nhan tin');
    await check('--consent-column', '3');
    const before = readFileSync(list, 'utf8');
    writeFileSync(list, `${before}\nChi,${phone(9)},yes`);
    now += DAY;
    expect(await resume()).toBe(1);
  });

  it('stops when the sheets of a workbook changed places', async () => {
    list = join(dir, 'list.xlsx');
    const sheet = (name: string, from: number) => ({ name, rows: [['SĐT'], ...Array.from({ length: 3 }, (_, n) => [phone(from + n)])] });
    const december = sheet('Tháng 12-2026', 0);
    const refused = sheet('Không đồng ý', 100);
    configure({ dailyCap: 1 });
    writeTestWorkbook(list, [december, refused]);
    await check('--sheet', '1');
    writeTestWorkbook(list, [refused, december]);
    now += DAY;
    await expect(resume()).rejects.toMatchObject({ key: 'jobListChanged', args: [{ option: '--sheet' }] });
    expect(await resume('--sheet', 'Tháng 12-2026')).toBe(1);
  });

  it('goes on with a changed list whose columns are the same', async () => {
    writeList(40);
    await check();
    writeList(50);
    now += DAY;
    expect(await resume()).toBe(20);
    expect(runs()[0]).toMatchObject({ rows: 50, startedAt: START, state: 'finished' });
  });

  it('says so when the job is no longer in the history', async () => {
    writeList(5);
    await expect(check('--resume', 'nothing')).rejects.toMatchObject({ key: 'jobGone' });
  });
});

describe('looking at the list of a job', () => {
  it('is the same file, a changed one, or gone', async () => {
    writeList(40);
    await check();
    const run = runs()[0] as RunEntry;
    expect(inputState(run)).toBe('same');
    utimesSync(list, new Date(START), new Date(START));
    expect(inputState(run)).toBe('changed');
    rmSync(list);
    expect(inputState(run)).toBe('missing');
    mkdirSync(list);
    expect(inputState(run)).toBe('missing');
  });

  it('counts per app only the numbers that app can have', () => {
    const store = new Store(':memory:');
    const numbers: PhoneNumber[] = [{ e164: '+84901234567', country: 'VN' }, { e164: '+6591234567', country: 'SG' }];
    const clock = { startedAt: START, maxAgeMs: DAY, now: START + 1 };
    const progress = jobProgress(store, ['zalo', 'telegram'] satisfies App[], numbers, clock);
    expect(progress).toMatchObject({ zalo: { needed: 1, tried: 0 }, telegram: { needed: 2, tried: 0 } });
    expect(isFinished(progress, ['zalo'])).toBe(false);
    store.saveResults('zalo', new Map([['+84901234567', 'yes']]), START);
    const later = jobProgress(store, ['zalo', 'telegram'], numbers, clock);
    // Nobody is logged in to Telegram: nothing to go on with there. Without any account nothing is finished either.
    expect(isFinished(later, ['zalo'])).toBe(true);
    expect(isFinished(later, ['zalo', 'telegram'])).toBe(false);
    expect(isFinished(later, [])).toBe(false);
    store.close();
  });
});
