import { mkdirSync, mkdtempSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough, Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { menuHost } from '../src/cli.ts';
import { openRunHistory, readReportRows } from '../src/history.ts';
import { translate } from '../src/i18n/index.ts';
import { runMenu } from '../src/menu.ts';
import { localDay, Store } from '../src/store.ts';
import { APPS, type App, type CheckStatus } from '../src/types.ts';
import { writeTestWorkbook } from './helpers/workbook.ts';

/*
 * Every way into a check, a rebuilt result and a trial, over one list with a consent column. Whatever way is taken: nobody
 * without a clear yes is asked, shown in a result or counted.
 */

const DAY = 24 * 60 * 60 * 1000;
const START = new Date(2026, 11, 1, 9, 0, 0).getTime();

/** Name, number, answer. `ky roi` is unclear, and the user takes it for a yes. */
const AN = '+84901234567';
const DUNG = '+84934567890';
const REFUSED = ['+84912345678', '+84987654321', '+84934567892'];
const ANSWERS: Record<string, string> = { [AN]: 'yes', '+84912345678': 'no', '+84987654321': '', [DUNG]: 'ky roi', '+84934567892': 'maybe' };
/** Not a title the program would recognise: only the user knows what it means. */
const TITLE = 'Cho phep';

let dir: string;
let home: string;
let dataDir: string;
let list: string;
let time: number;
let asked: string[];

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'pac-consent-')));
  home = join(dir, 'home');
  dataDir = join(home, 'data');
  list = join(dir, 'list.csv');
  time = START;
  asked = [];
  mkdirSync(join(dataDir, 'sessions', 'zalo', 'z'), { recursive: true });
  // One person a day: every check of the list is left unfinished.
  writeFileSync(join(home, 'checker.config.json'), JSON.stringify({ configVersion: 3, dataDir: 'data', apps: { telegram: { enabled: false }, zalo: { enabled: true, minIntervalMs: 0, jitterMs: 0, batchSize: 1, dailyCap: 1 } } }));
  // Everybody was checked once, before anybody was asked: the answers are there to be shown by mistake.
  const store = Store.open(dataDir);
  store.saveResults('telegram', new Map(Object.keys(ANSWERS).map((e164): [string, CheckStatus] => [e164, 'yes'])), START - DAY);
  store.close();
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

interface Look {
  title?: string;
  /** Columns in front of the consent column. */
  before?: readonly (readonly [title: string, value: string])[];
  answers?: Record<string, string>;
}

/** The rows of the list: name, phone, whatever stands before the consent column, the consent column. */
const rowsOf = ({ title = TITLE, before = [], answers = ANSWERS }: Look = {}): string[][] => [
  ['name', 'phone', ...before.map(([name]) => name), title],
  ...Object.entries(answers).map(([e164, answer], n) => [`Khach ${n}`, `0${e164.slice(3)}`, ...before.map(([, value]) => value), answer]),
];
const write = (look: Look = {}, path = list): void => writeFileSync(path, `${rowsOf(look).map((row) => row.join(',')).join('\n')}\n`);

/** What the person at the keyboard does: a label is looked up in the choices on the screen, `>text` is typed as it is, a function happens in between. */
type Step = string | (() => void);

/** Questions about the list may come up anywhere: this person always gives the right answer. */
const RIGHT: readonly (readonly [question: string, answer: string])[] = [
  [translate('en', 'agreeTitle'), 'Cho phep|d[ao] dong y|dong y|\\*{5}'],
  [translate('en', 'unclearTitle'), 'ky roi'],
  [translate('en', 'sheetTitle'), 'Thang 12|\\*{5}'],
  [translate('en', 'columnTitle'), 'phone'],
  [translate('en', 'placeTitle'), 'Save as'],
];

/** The menu over a person who reads the screen; gives everything that was on it. */
async function walk(steps: readonly Step[]): Promise<string> {
  const todo = [...steps];
  let screen = '';
  let seen = 0;
  const typed = (): string | undefined => {
    const fresh = screen.slice(seen);
    seen = screen.length;
    const choices = [...fresh.matchAll(/^ *(\S{1,2})\. +(?:\[[ x]\] )?(.*)$/gm)].map(([, key = '', label = '']) => ({ key, label }));
    const numberOf = (label: string): string | undefined => choices.findLast((choice) => new RegExp(`^"?(?:${label})`).test(choice.label))?.key;
    const question = RIGHT.find(([text]) => fresh.includes(text));
    if (question !== undefined) {
      const answer = numberOf(question[1]);
      if (answer === undefined) throw new Error(`no "${question[1]}" among the choices:\n${fresh}`);
      return answer;
    }
    while (typeof todo[0] === 'function') (todo.shift() as () => void)();
    const step = todo.shift() as string | undefined;
    if (step === undefined || step.startsWith('>')) return step?.slice(1);
    const key = numberOf(step.replace(/[.*+?^${}()[\]\\]/g, '\\$&'));
    if (key === undefined) throw new Error(`no "${step}" among the choices:\n${fresh}`);
    return key;
  };
  let failure: unknown;
  const input = new Readable({
    read() {
      const answer = (): void => {
        // Reading ahead, before anything new was asked.
        if (!screen.slice(seen).endsWith(': ')) return void setImmediate(answer);
        try {
          const next = typed();
          this.push(next === undefined ? null : `${next}\n`);
        } catch (error) {
          failure = error;
          this.push(null);
        }
      };
      setImmediate(answer);
    },
  });
  const output = Object.assign(new PassThrough(), { columns: 4000 });
  output.on('data', (chunk: Buffer) => (screen += chunk.toString('utf8')));
  const host = menuHost(
    { input, output },
    {
      env: { PHONE_APP_CHECKER_HOME: home },
      lifecycleDir: join(dir, 'lifecycle'),
      loadAdapter: async (app: App) => ({
        app,
        login: async ({ accountDir }) => void mkdirSync(accountDir, { recursive: true }),
        open: async () => ({
          check: async (batch) => {
            asked.push(...batch.map(({ e164 }) => e164));
            return new Map(batch.map(({ e164 }) => [e164, 'yes' as const]));
          },
          close: async () => {},
        }),
      }),
      now: () => time,
      sleep: async (ms) => void (time += ms),
      random: () => 0,
      log: () => {},
      print: () => {},
      exit: () => {},
    },
    {},
  );
  expect(await runMenu({ ...host, cwd: dir, homeDir: dir })).toBe(0);
  if (failure !== undefined) throw failure;
  expect(todo, screen.slice(-1500)).toEqual([]);
  return screen;
}

const NEXT_DAY = (): void => void (time += DAY);
const QUIT = '>0';
const CLOSE = '>0';
/** The first day: the user says which column it is and that `ky roi` is a yes; one of the two who agreed is asked. */
const firstDay = (path = list): Step[] => ['>1', `>${path}`, 'Choose the consent column', 'Start, and stop', CLOSE];

function expectNobodyWithoutConsent(refused: readonly string[] = REFUSED): void {
  expect(asked.filter((e164) => refused.includes(e164))).toEqual([]);
  const results = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((name) => /-result.*\.csv$/.test(name));
  expect(results.length).toBeGreaterThan(0);
  for (const name of results) {
    for (const { e164, statuses } of readReportRows(join(dir, name))) {
      if (refused.includes(e164)) expect(APPS.map((app) => statuses[app]), `${e164} in ${name}`).toEqual(APPS.map(() => 'skipped'));
    }
  }
  for (const { counts } of openRunHistory(dataDir)?.list() ?? []) {
    for (const [app, totals] of Object.entries(counts?.apps ?? {})) expect(totals.yes + totals.not_found + totals.unknown, app).toBeLessThanOrEqual(Object.keys(ANSWERS).length - refused.length);
  }
}

const VIP: Look = { before: [['VIP', 'yes']] };
/** Titles that are not remembered as text: too many digits, or too long. */
const DATED = 'Cho phep tu 01/12/2026';
const LONG = 'Cho phep kiem tra ung dung nhan tin tren so nay';

const book = (path: string, sheets: readonly string[]): void =>
  writeTestWorkbook(path, sheets.map((name) => ({ name, rows: name.startsWith('Thang 12') ? rowsOf() : rowsOf().map((row, n) => (n === 0 ? row : [row[0] ?? '', `09${77_000_000 + n}`, 'yes'])) })));

describe('nobody without consent is asked, shown or counted', () => {
  it.each<[string, () => Step[]]>([
    ['the job goes on the next day', () => [...firstDay(), NEXT_DAY, '>c', 'Start', CLOSE, QUIT]],
    ['the job goes on after a column was put in front of the consent', () => [...firstDay(), NEXT_DAY, () => write(VIP), '>c', 'Start', CLOSE, QUIT]],
    ['a column was put in front, and the title has a date in it', () => [() => write({ title: DATED }), ...firstDay(), NEXT_DAY, () => write({ ...VIP, title: DATED }), '>c', 'Start', CLOSE, QUIT]],
    ['a column was put in front, and the title is long', () => [() => write({ title: LONG }), ...firstDay(), NEXT_DAY, () => write({ ...VIP, title: LONG }), '>c', 'Start', CLOSE, QUIT]],
    ['the title stands twice after a change', () => [...firstDay(), NEXT_DAY, () => write({ before: [[TITLE, 'yes']] }), '>c', 'Start', CLOSE, QUIT]],
    ['the list was moved, and C asks where it is', () => [...firstDay(), NEXT_DAY, () => renameSync(list, join(dir, 'moved.csv')), '>c', '>t', `>${join(dir, 'moved.csv')}`, 'Start', CLOSE, QUIT]],
    ['the list is chosen again from the recent files', () => [...firstDay(), NEXT_DAY, '>1', '>1', 'Start', CLOSE, QUIT]],
    ['chosen again after it was changed', () => [...firstDay(), NEXT_DAY, () => write(VIP), '>1', '>1', 'Start', CLOSE, QUIT]],
    ['the saved result is made again', () => [...firstDay(), '>4', '>1', '>r', 'Write the result file', CLOSE, '>b', QUIT]],
    ['made again from a list that was changed', () => [...firstDay(), () => write(VIP), '>4', '>1', '>r', 'Write the result file', CLOSE, '>b', QUIT]],
    ['made again, then the list is checked for what is missing', () => [...firstDay(), '>4', '>1', '>r', 'Write the result file', NEXT_DAY, 'Check this list', 'Start', CLOSE, '>b', QUIT]],
    ['made again from a list chosen from the recent files', () => [...firstDay(), '>4', '>r', '>1', 'Write the result file', CLOSE, '>b', QUIT]],
    ['made again from a list whose result was moved away with it', () => [...firstDay(), () => renameSync(list, join(dir, 'moved.csv')), '>4', '>1', '>r', '>t', `>${join(dir, 'moved.csv')}`, 'Write the result file', CLOSE, '>b', QUIT]],
    ['the list is changed while its plan is on the screen', () => ['>1', `>${list}`, 'Choose the consent column', () => write(VIP), 'Start', 'Start', CLOSE, QUIT]],
    [
      'every account is shut out: the login leads back to this list',
      () => [
        () => {
          const store = Store.open(dataDir);
          store.saveAccount({ ...store.getAccount('zalo', 'z'), day: localDay(time), disabledReason: 'banned' });
          store.close();
        },
        '>1', `>${list}`, 'Choose the consent column', 'Log in', 'zalo', '>', 'Start', CLOSE, QUIT,
      ],
    ],
    [
      'another list of the same name in another folder',
      () => {
        const other = join(dir, 'other');
        mkdirSync(other);
        write(VIP, join(other, 'list.csv'));
        return [...firstDay(), NEXT_DAY, '>1', '>t', `>${join(other, 'list.csv')}`, 'Choose the consent column', 'Start', CLOSE, QUIT];
      },
    ],
  ])('%s', async (_name, steps) => {
    write();
    await walk(steps());
    expect(asked.length).toBeGreaterThan(0);
    expectNobodyWithoutConsent();
  });

  it('a person who takes the consent back is gone from a result that is made again', async () => {
    write();
    await walk([...firstDay(), () => write({ answers: { ...ANSWERS, [AN]: 'no' } }), '>4', '>1', '>r', 'Write the result file', CLOSE, '>b', QUIT]);
    const [name] = readdirSync(dir).filter((entry) => /-result\.csv$/.test(entry));
    expect(readReportRows(join(dir, name ?? '')).find(({ e164 }) => e164 === AN)?.statuses.telegram).toBe('skipped');
  });

  it.each<[string, readonly string[], readonly string[]]>([
    ['the sheets change places', ['Thang 12-2026', 'Khong dong y'], ['Khong dong y', 'Thang 12-2026']],
    ['a sheet is put in front', ['Thang 12-2026', 'Khong dong y'], ['Moi', 'Thang 12-2026', 'Khong dong y']],
  ])('a workbook: %s', async (_name, before, after) => {
    const path = join(dir, 'book.xlsx');
    book(path, before);
    await walk([...firstDay(path), NEXT_DAY, () => book(path, after), '>c', 'Start', CLOSE, '>4', '>1', '>r', 'Write the result file', CLOSE, '>b', QUIT]);
    expect(asked.toSorted()).toEqual([AN, DUNG]);
    expectNobodyWithoutConsent();
  });

  it('another sheet is chosen in the plan', async () => {
    const path = join(dir, 'book.xlsx');
    writeTestWorkbook(path, [{ name: 'Khac', rows: [['name', 'phone', 'x', TITLE], ['Z', '0977000001', 'yes', 'yes']] }, { name: 'Thang 12', rows: rowsOf() }]);
    // The question about the sheet comes twice: at first and by choice.
    await walk(['>1', `>${path}`, 'Choose the consent column', 'Change the sheet', 'Start', CLOSE, QUIT]);
    expectNobodyWithoutConsent();
  });

  it('a column that is about consent by its title is asked about before the plan, and before a result is made again', async () => {
    write({ title: 'da dong y' });
    const screen = await walk(['>1', `>${list}`, 'Start', CLOSE, '>4', '>r', '>1', 'Write the result file', CLOSE, '>b', QUIT]);
    expect(screen.indexOf(translate('en', 'agreeTitle'))).toBeLessThan(screen.indexOf('What this check will do'));
    expectNobodyWithoutConsent();
  });

  it('a trial asks only those who agreed, also when the file was corrected in between', async () => {
    const trial = (before: Look['before']): void => write({ title: 'dong y', before: [...(before ?? []), ['zalo', 'yes']] });
    trial([]);
    const screen = await walk(['>5', '>2', `>${list}`, '>', () => trial([['VIP', 'yes']]), NEXT_DAY, 'Use another file', '>1', '>', 'Back to the menu', QUIT]);
    expect(screen).toContain('3 rows not looked up');
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.filter((e164) => REFUSED.includes(e164))).toEqual([]);
  });

  it('one number: Enter alone, at every question, asks nobody', async () => {
    await walk(['>2', '>0901234567', '>1', '>1', '>b', QUIT]);
    expect(asked).toEqual([]);
  });

  it('home, the closing screen and the plan of the next day agree on what is left', async () => {
    write();
    const screen = await walk([...firstDay(), NEXT_DAY, '>c', '>b', QUIT]);
    expect(screen).toContain(translate('en', 'homeJobLeft', { count: 1 }));
    expect(screen.slice(screen.indexOf('Continue the unfinished check'))).toMatch(/\[x\] zalo +1 +1 +1 /);
  });
});
