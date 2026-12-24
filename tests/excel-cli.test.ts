import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import readWorkbook from 'read-excel-file/node';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createProgram, type WrittenReport } from '../src/cli.ts';
import { CURRENT_CONFIG_VERSION } from '../src/config.ts';
import { openRunHistory } from '../src/history.ts';
import { CATALOGS, LANGS, type Lang } from '../src/i18n/index.ts';
import { APP_NAMES } from '../src/result-workbook.ts';
import { Store } from '../src/store.ts';
import type { Cell } from '../src/table.ts';
import { APPS, type Adapter, type App, type CheckStatus } from '../src/types.ts';
import { storedZip } from '../src/zip.ts';
import { rawWorkbookFiles, writeTestWorkbook } from './helpers/workbook.ts';

/* The check and report commands with a workbook in or out, end to end with a fake adapter. */

const NOW = Date.UTC(2026, 11, 24, 4, 2, 0);
let dir: string;
let data: string;
let out: string;
let list: string;
let logs: string[];
let asked: string[];
let answers: Record<string, CheckStatus>;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pac-excel-'));
  data = join(dir, 'data');
  out = join(dir, 'result.xlsx');
  list = join(dir, 'customers.xlsx');
  logs = [];
  asked = [];
  answers = {};
  const quick = { enabled: true, batchSize: 5, minIntervalMs: 0, jitterMs: 0 };
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ configVersion: CURRENT_CONFIG_VERSION, defaultRegion: 'VN', dataDir: data, apps: { telegram: quick, zalo: quick, whatsapp: { enabled: false } } }));
  for (const app of ['telegram', 'zalo', 'whatsapp']) mkdirSync(join(data, 'sessions', app, 'a'), { recursive: true });
});
afterEach(() => {
  process.exitCode = undefined;
  rmSync(dir, { recursive: true, force: true });
});

const adapter = (app: App): Adapter => ({
  app,
  login: async () => {},
  open: async () => ({
    check: async (batch) => {
      asked.push(...batch.map(({ e164 }) => `${app} ${e164}`));
      return new Map(batch.map(({ e164 }) => [e164, answers[`${app} ${e164}`] ?? 'yes']));
    },
    close: async () => {},
  }),
});

async function run(args: string[], { lang = 'en' as Lang, at = NOW } = {}): Promise<WrittenReport | undefined> {
  let written: WrittenReport | undefined;
  const program = createProgram({
    loadAdapter: async (app) => adapter(app),
    now: () => at,
    env: { PHONE_APP_CHECKER_LANG: lang },
    lifecycleDir: join(dir, 'lifecycle'),
    log: (message) => logs.push(message),
    print: () => {},
    onReport: (report) => (written = report),
  });
  await program.parseAsync(['node', 'x', '--config', join(dir, 'config.json'), ...args]);
  return written;
}

const customers = (rows: (Cell | undefined)[][], name = 'Tháng 12') => writeTestWorkbook(list, [{ name, rows, formats: { 0: '000000' } }]);
const sheets = async (path = out): Promise<Record<string, unknown[][]>> => Object.fromEntries((await readWorkbook(path, { trim: false })).map(({ sheet, data: rows }) => [sheet, rows]));
/** Local time as the workbook shows it. */
const wall = (at: number) => new Date(at - new Date(at).getTimezoneOffset() * 60_000);

describe('a workbook as the result', () => {
  it('keeps every row and column, adds the answers, and lists who is on which app', async () => {
    const born = new Date('1990-05-17T00:00:00.000Z');
    customers([
      ['KHÁCH HÀNG'],
      [],
      ['Mã', 'Tên', 'SĐT', 'Sinh'],
      [123, 'Chị Lan', '0901 234 567', born],
      [124, 'Anh Minh', 912345678, null],
      [],
      [123, 'Chị Lan', '+84901234567', null],
      [125, 'Cô Hoa', '09012', null],
      [126, 'Dì Sáu', '+65 9123 4567', null],
    ]);
    answers = { 'zalo +84912345678': 'unknown', 'telegram +84901234567': 'not_found' };
    expect(await run(['check', list, '--out', out], { lang: 'vi' })).toMatchObject({ path: out });
    const at = wall(NOW);
    const book = await sheets();
    expect(Object.keys(book)).toEqual(['Tất cả', 'Có Telegram', 'Có Zalo', 'Tổng kết']);
    expect(book['Tất cả']).toEqual([
      ['KHÁCH HÀNG', ...Array.from({ length: 7 }, () => null)],
      Array.from({ length: 8 }, () => null),
      ['Mã', 'Tên', 'SĐT', 'Sinh', 'Số chuẩn', 'Telegram', 'Zalo', 'Kiểm lúc'],
      [123, 'Chị Lan', '0901 234 567', born, '+84901234567', 'Không thấy', 'Có', at],
      [124, 'Anh Minh', 912345678, null, '+84912345678', 'Có', 'Chưa rõ', at],
      Array.from({ length: 8 }, () => null),
      [123, 'Chị Lan', '+84901234567', null, '+84901234567', 'Không thấy', 'Có', at],
      [125, 'Cô Hoa', '09012', null, null, 'Sai số', 'Sai số', null],
      [126, 'Dì Sáu', '+65 9123 4567', null, '+6591234567', 'Có', 'Không áp dụng', at],
    ]);
    expect(book['Có Zalo']).toEqual([
      ['Mã', 'Tên', 'SĐT', 'Sinh', 'Số chuẩn', 'Kiểm lúc'],
      [123, 'Chị Lan', '0901 234 567', born, '+84901234567', at],
      [123, 'Chị Lan', '+84901234567', null, '+84901234567', at],
    ]);
    const summary = book['Tổng kết'] ?? [];
    expect(summary).toContainEqual(['Telegram', 2, 1, 0, 0]);
    expect(summary).toContainEqual(['Zalo', 1, 0, 1, 1]);
    expect(summary).toContainEqual(['Dòng trùng số', 1, null, null, null]);
    expect(JSON.stringify(summary)).toContain('ẩn số khỏi tìm kiếm');
    // Each number once, although it stands on two rows.
    expect(asked.filter((entry) => entry === 'zalo +84901234567')).toHaveLength(1);
  });

  it('keeps the titles in view, filters the rows and leaves the number formats as they were', async () => {
    customers([['Danh sách'], ['Mã', 'SĐT'], [123, '0901234567'], [124, '0912345678']]);
    await run(['check', list, '--out', out, '--apps', 'telegram']);
    const part = (name: string) => execFileSync('unzip', ['-p', out, name], { encoding: 'utf8' });
    expect(part('xl/worksheets/sheet1.xml')).toMatch(/<pane ySplit="2" topLeftCell="A3".*<autoFilter ref="A2:E4"\/>/s);
    expect(part('xl/worksheets/sheet2.xml')).toContain('<autoFilter ref="A1:D3"/>');
    expect(part('xl/styles.xml')).toContain('formatCode="000000"');
    // No green corner that offers to turn the numbers into numbers without + and 0.
    expect(part('xl/worksheets/sheet1.xml')).toContain('</sheetData><autoFilter ref="A2:E4"/><ignoredErrors><ignoredError sqref="B3:B4 C3:C4" numberStoredAsText="1"/></ignoredErrors></worksheet>');
    expect(part('xl/worksheets/sheet2.xml')).toContain('sqref="B2:B3 C2:C3"');
  });

  it('gives a date above the titles the room it needs, and a long title no more than it should have', async () => {
    customers([['Báo cáo khách hàng của tất cả các chi nhánh trong cả năm nay'], ['Xuất:', new Date(0), 'x'.repeat(100), 'y'], ['Mã', 'Tên', 'SĐT', 'N'], [1, 'An', '0901234567', 'z']]);
    await run(['check', list, '--out', out, '--apps', 'telegram']);
    const xml = execFileSync('unzip', ['-p', out, 'xl/worksheets/sheet1.xml'], { encoding: 'utf8' });
    const widths = Array.from(xml.matchAll(/<col [^>]* width="(\d+)"/g), (match) => Number(match[1]));
    expect(widths[0]).toBeLessThan(15);
    expect(widths[1]).toBeGreaterThanOrEqual('yyyy-mm-dd hh:mm'.length + 2);
    expect(widths[2]).toBe(30);
  });

  it('from a CSV without titles gives the columns names, and keeps text that looks like a formula or a number', async () => {
    const csv = join(dir, 'list.csv');
    writeFileSync(csv, 'An,0901234567,=1+1\nBình,0912345678,00012\n');
    await run(['check', csv, '--out', out, '--apps', 'telegram']);
    expect((await sheets()).All).toEqual([
      ['Column 1', 'Phone', 'Column 3', 'Standard number', 'Telegram', 'Checked at'],
      ['An', '0901234567', '=1+1', '+84901234567', 'Yes', wall(NOW)],
      ['Bình', '0912345678', '00012', '+84912345678', 'Yes', wall(NOW)],
    ]);
  });

  it('has a column for every app with saved answers, checked this time or not', async () => {
    customers([['SĐT'], ['0901234567']]);
    await run(['check', list, '--out', join(dir, 'first.csv'), '--apps', 'whatsapp']);
    await run(['check', list, '--out', out, '--apps', 'telegram']);
    expect((await sheets()).All?.[0]).toEqual(['SĐT', 'Standard number', 'Telegram', 'WhatsApp', 'Checked at']);
  });

  it('marks answers from an earlier check in the summary only when there are some', async () => {
    customers([['SĐT'], ['0901234567']]);
    await run(['check', list, '--out', out, '--apps', 'telegram']);
    expect((await sheets()).Summary?.flat()).not.toContain('Of these, old answers');
    await run(['report', list, '--out', out, '--apps', 'telegram'], { at: NOW + 100 * 86_400_000 });
    expect((await sheets()).Summary?.flat()).toContain('Of these, old answers');
  });

  it('can be checked again: the customer sees one set of result columns, not two', async () => {
    customers([['Tên', 'SĐT'], ['An', '0901234567']]);
    await run(['check', list, '--out', out]);
    const again = join(dir, 'again.xlsx');
    await run(['check', out, '--out', again], { lang: 'vi' });
    expect((await sheets(again))['Tất cả']?.[0]).toEqual(['Tên', 'SĐT', 'Số chuẩn', 'Telegram', 'Zalo', 'Kiểm lúc']);
  });

  it('a CSV result from a workbook is the CSV it always was', async () => {
    customers([['SĐT'], ['0901234567']]);
    const report = join(dir, 'report.csv');
    await run(['check', list, '--out', report, '--apps', 'telegram']);
    const csv = join(dir, 'same.csv');
    writeFileSync(csv, 'SĐT\n0901234567\n');
    const other = join(dir, 'other.csv');
    await run(['check', csv, '--out', other, '--apps', 'telegram']);
    expect(readFileSync(report, 'utf8')).toBe(readFileSync(other, 'utf8'));
  });

  it.each(LANGS)('has sheet names Excel accepts in %s, all different', (lang) => {
    const { xlsxSheetAll, xlsxSheetApp, xlsxSheetSummary } = CATALOGS[lang];
    const names = [xlsxSheetAll, xlsxSheetSummary, ...APPS.map((app) => xlsxSheetApp({ app: APP_NAMES[app] }))];
    for (const name of names) expect(name).toMatch(/^(?!')[^[\]:*?/\\]{1,31}(?<!')$/);
    expect(new Set(names.map((name) => name.toLowerCase())).size).toBe(names.length);
  });
});

describe('the files around it', () => {
  beforeEach(() => customers([['SĐT'], ['0901234567']]));

  it('replaces its own workbook, but never one that somebody saved or made', async () => {
    await run(['check', list, '--out', out]);
    await run(['check', list, '--out', out]);
    const edited = storedZip(rawWorkbookFiles({ sheets: [{ name: 'Notes', data: '' }] }));
    writeFileSync(out, edited);
    await expect(run(['check', list, '--out', out])).rejects.toMatchObject({ problem: 'foreign', message: expect.stringContaining('--force') });
    await expect(run(['report', list, '--out', out])).rejects.toMatchObject({ problem: 'foreign' });
    expect(readFileSync(out).equals(edited)).toBe(true);
    await run(['report', list, '--out', out, '--force']);
    expect(Object.keys(await sheets())).toContain('All');
  });

  it('says before the check that the file is open, and saves beside it when it still is at the end', async () => {
    await run(['check', list, '--out', out]);
    const before = readFileSync(out);
    writeFileSync(join(dir, '~$result.xlsx'), '');
    logs = [];
    const written = await run(['check', list, '--out', out]);
    expect(logs.filter((line) => line.includes('is open in another program'))).toHaveLength(2);
    expect(written?.path).toBe(join(dir, 'result-2.xlsx'));
    expect(readFileSync(out).equals(before)).toBe(true);
    expect(openRunHistory(data)?.list()[0]?.report).toBe(written?.path);
  });

  it('writes one file, and the CSV beside it only when the menu asks', async () => {
    await run(['check', list, '--out', out]);
    expect(readdirSync(dir).filter((name) => name.startsWith('result'))).toEqual(['result.xlsx']);
    const companion = join(dir, 'result.csv');
    expect(await run(['check', list, '--out', out, '--with-csv'])).toMatchObject({ path: out, companion });
    expect(readFileSync(companion, 'utf8')).toMatch(/^input,e164,country,/);
    // Somebody else's file of that name stays, and the list itself is never replaced.
    writeFileSync(companion, 'my notes');
    expect((await run(['report', list, '--out', out, '--with-csv']))?.companion).toBe(join(dir, 'result-2.csv'));
    expect(readFileSync(companion, 'utf8')).toBe('my notes');
  });

  it('the CSV steps over folders with its name', async () => {
    mkdirSync(join(dir, 'result.csv'));
    mkdirSync(join(dir, 'result-2.csv'));
    expect((await run(['check', list, '--out', out, '--with-csv']))?.companion).toBe(join(dir, 'result-3.csv'));
    expect(existsSync(out)).toBe(true);
  });

  it('is private, like every report', async () => {
    await run(['check', list, '--out', out, '--with-csv']);
    expect(statSync(out).mode & 0o777).toBe(0o600);
    expect(statSync(join(dir, 'result.csv')).mode & 0o777).toBe(0o600);
  });

  it('a table that Excel cannot hold is refused before anybody is asked', async () => {
    writeFileSync(join(dir, 'wide.csv'), `phone${',x'.repeat(16_382)}\n0901234567\n`);
    await expect(run(['check', join(dir, 'wide.csv'), '--out', out])).rejects.toMatchObject({ key: 'excelTooManyRows' });
    expect(asked).toEqual([]);
    expect(existsSync(out)).toBe(false);
  });

  it('several sheets with numbers: the command stops and names them', async () => {
    const rows = [['SĐT'], ['0901234567']];
    writeTestWorkbook(list, [{ name: 'A', rows }, { name: 'B', rows }]);
    await expect(run(['check', list, '--out', out])).rejects.toMatchObject({ key: 'excelSeveralSheets', choices: [{ name: 'A' }, { name: 'B' }] });
    expect(asked).toEqual([]);
    await run(['check', list, '--out', out, '--sheet', 'B']);
    expect(openRunHistory(data)?.list()[0]?.input).toMatchObject({ format: 'xlsx', sheet: 'B' });
  });
});

describe('people who did not agree', () => {
  const rows = [
    ['Tên', 'SĐT', 'Đồng ý?'],
    ['An', '0901234567', 'Có'],
    ['Bình', '0912345678', 'không đồng ý'],
    ['Chi', '0912345679', null],
    ['Dung', '0912345670', 'chờ gọi lại'],
    ['An 2', '0901234567', null],
    ['Em', '0912345671', 'x'],
    ['Em 2', '0912345671', 'không'],
  ];
  const consent = ['--consent-column', 'đồng ý?'];

  beforeEach(async () => {
    customers(rows);
    // Everybody was checked once, before the consent column was used.
    await run(['check', list, '--out', join(dir, 'before.csv')]);
    asked = [];
    logs = [];
  });

  const nobodyElse = (text: string) => {
    for (const number of ['912345678', '912345679', '912345670', '912345671']) expect(text).not.toContain(number);
  };

  it('are not looked up, and their saved answers are neither shown nor counted, nor deleted', async () => {
    await run(['check', list, '--out', out, '--with-csv', '--max-age', '0', ...consent], { lang: 'vi' });
    expect(asked.sort()).toEqual(['telegram +84901234567', 'zalo +84901234567']);
    const book = await sheets();
    expect(book['Tất cả']?.map((row) => row.slice(4, 7))).toEqual([
      ['Đồng ý', 'Telegram', 'Zalo'],
      ['Đã đồng ý', 'Có', 'Có'],
      ['Chưa đồng ý', null, null],
      ['Chưa đồng ý', null, null],
      ['Chưa đồng ý', null, null],
      ['Chưa đồng ý', null, null],
      ['Đồng ý không thống nhất', null, null],
      ['Chưa đồng ý', null, null],
    ]);
    // The time of an answer says that there is one.
    expect(book['Tất cả']?.slice(2).map((row) => row[7])).toEqual([null, null, null, null, null, null]);
    expect(book['Có Zalo']).toHaveLength(2);
    expect(book['Tổng kết']).toContainEqual(['Zalo', 1, 0, 0, 0]);
    expect(book['Tổng kết']).toContainEqual(['Dòng chưa đồng ý (không tra)', 6, null, null, null]);
    const csv = readFileSync(join(dir, 'result.csv'), 'utf8').split('\n');
    expect(csv.filter((line) => /yes|2026/.test(line))).toHaveLength(1);
    expect(csv.find((line) => line.includes('+84912345678'))).toMatch(/,VN(,skipped){7},+$/);
    expect(logs.join('\n')).toContain('4 người chưa đồng ý vẫn còn kết quả lưu');
    nobodyElse(logs.join('\n'));
    const store = Store.open(data);
    expect(store.allResults('zalo').size).toBe(5);
    store.close();
  });

  it('stay out of a rebuilt report too, which only reads the database', async () => {
    const report = join(dir, 'rebuilt.csv');
    await run(['report', list, '--out', report, ...consent]);
    expect(readFileSync(report, 'utf8').split('\n').filter((line) => line.includes('yes'))).toHaveLength(1);
    await run(['report', list, '--out', out, ...consent]);
    expect((await sheets())['On Zalo']).toHaveLength(2);
  });

  it('an unclear answer waits until the user says what it means', async () => {
    await run(['check', list, '--out', out, '--max-age', '0', ...consent]);
    expect(logs.join('\n')).toContain('Unclear answers, not looked up: "chờ gọi lại"');
    asked = [];
    await run(['check', list, '--out', out, '--max-age', '0', '--apps', 'zalo', ...consent, '--consent-yes', 'Chờ gọi lại']);
    expect(asked.sort()).toEqual(['zalo +84901234567', 'zalo +84912345670']);
  });

  it('when nobody agreed the check stops, and a rebuilt report says so', async () => {
    customers([['SĐT', 'Đồng ý?'], ['0901234567', 'không']]);
    await expect(run(['check', list, '--out', out, ...consent])).rejects.toThrow('Nobody with a valid number has a clear yes');
    await run(['report', list, '--out', out, ...consent]);
    expect(process.exitCode).toBe(1);
    expect((await sheets())['On Telegram']).toHaveLength(1);
  });

  it('nothing changes for a list whose consent column nobody named', async () => {
    await run(['check', list, '--out', out, '--max-age', '0', '--apps', 'zalo']);
    expect(asked).toHaveLength(5);
    expect((await sheets()).All?.[0]).toEqual(['Tên', 'SĐT', 'Đồng ý?', 'Standard number', 'Telegram', 'Zalo', 'Checked at']);
  });
});
