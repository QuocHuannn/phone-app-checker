import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import readWorkbook from 'read-excel-file/node';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { numbersToCheck } from '../src/csv.ts';
import { readPhoneFile, SheetError, type ReadOptions } from '../src/input.ts';
import type { Cell } from '../src/table.ts';
import { UserError } from '../src/user-error.ts';
import { workbookOrigin } from '../src/xlsx-read.ts';
import { columnLetters, MAX_CELL_TEXT, toSerial } from '../src/xlsx-write.ts';
import { storedZip } from '../src/zip.ts';
import { Prng } from './helpers/prng.ts';
import { rawWorkbookFiles, readPart, writeRawWorkbook, writeTestWorkbook, type RawWorkbook } from './helpers/workbook.ts';

let dir: string;
let path: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pac-xlsx-'));
  path = join(dir, 'customers.xlsx');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const read = (options: Partial<ReadOptions> = {}, file = path) => readPhoneFile(file, { defaultRegion: 'VN', table: true, ...options });
const numbers = async (options: Partial<ReadOptions> = {}) => numbersToCheck(await read(options)).map(({ e164 }) => e164);
const write = (rows: readonly (readonly (Cell | undefined)[])[], name = 'Sheet1') => writeTestWorkbook(path, [{ name, rows }]);
const failure = async (work: Promise<unknown>): Promise<unknown> => work.then(() => expect.fail('it should have failed'), (error: unknown) => error);

const LONE_SURROGATE = `half \ud83d of a face`;
const TEXTS = [
  'Chị Lan', '=1+1', '+84901234567', '-5%', '@SUM(A1)', "'quoted", '=HYPERLINK("http://x.example","click")', '  blanks around  ', 'line 1\nline 2', 'tab\there', 'cr\r\nlf', '\u0007bell \u0000 nul \u001f',
  '_x0041_ is not A', '<b>&amp;"quotes"</b>', '😀 🇻🇳', LONE_SURROGATE, '\uffff\ufffe', '0901', '00012', '1e5', 'TRUE', 'ngày 24/12', ']]>', '한국어 中文',
];

describe('a workbook comes back as it was written', () => {
  it('text of every kind stays the same text, and none of it is a formula or a link', async () => {
    write([['phone', 'text'], ...TEXTS.map((text, n) => [`09012345${String(n).padStart(2, '0')}`, text])]);
    const { table } = await read();
    expect(table?.rows.slice(1).map((row) => row[1])).toEqual(TEXTS);
    // The library a stranger would use agrees.
    const [sheet] = await readWorkbook(path, { trim: false });
    expect(sheet?.data.slice(1).map((row) => row[1])).toEqual(TEXTS);
    const xml = readPart(path, 'xl/worksheets/sheet1.xml');
    expect(xml).not.toMatch(/<f[ >]|hyperlink /i);
  });

  it('numbers, dates, times and yes/no keep their type and value', async () => {
    const values: Cell[] = [0, -0.5, 1e21, 0.1 + 0.2, 84901234567, true, false, new Date('2026-12-24T11:02:03.000Z'), new Date('1900-01-05T00:00:00.000Z'), new Date('1899-12-31T06:30:00.000Z'), new Date('9999-12-31T00:00:00.000Z')];
    write([['phone', 'value'], ...values.map((value, n) => [`09012345${String(n).padStart(2, '0')}`, value])]);
    const { table } = await read();
    expect(table?.rows.slice(1).map((row) => row[1])).toEqual(values);
  });

  it('counts days as Excel does, on both sides of its 29 February 1900', () => {
    expect(toSerial(new Date('1900-01-01T00:00:00Z'))).toBe(1);
    expect(toSerial(new Date('1900-02-28T00:00:00Z'))).toBe(59);
    expect(toSerial(new Date('1900-03-01T00:00:00Z'))).toBe(61);
    expect(toSerial(new Date('2026-12-24T12:00:00Z'))).toBe(46380.5);
    // A time without a date.
    expect(toSerial(new Date('1899-12-31T06:00:00Z'))).toBe(0.25);
  });

  it('a cell over the limit of Excel is cut, and never through the middle of a character', async () => {
    const long = `${'x'.repeat(MAX_CELL_TEXT - 1)}😀 and more`;
    write([['phone', 'note'], ['0901234567', long], ['0901234568', 'y'.repeat(MAX_CELL_TEXT)]]);
    const { table } = await read();
    expect(table?.rows[1]?.[1]).toBe('x'.repeat(MAX_CELL_TEXT - 1));
    expect(table?.rows[2]?.[1]).toBe('y'.repeat(MAX_CELL_TEXT));
  });

  it('number formats are kept per column and kind, in the numbers other programs give them', async () => {
    writeRawWorkbook(path, {
      styles: [0, [164, '000000'], 9, [170, 'dd/mm/yyyy;@'], 49, [165, 'General']],
      sheets: [{
        name: 'S',
        data:
          '<row r="1"><c r="A1" t="inlineStr" s="1"><is><t>Code</t></is></c><c r="B1" t="inlineStr"><is><t>SĐT</t></is></c><c r="C1" t="inlineStr"><is><t>%</t></is></c><c r="D1" t="inlineStr"><is><t>Ngày</t></is></c></row>' +
          '<row r="2"><c r="A2" s="1"><v>123</v></c><c r="B2" s="4" t="inlineStr"><is><t>0901234567</t></is></c><c r="C2" s="2"><v>0.15</v></c><c r="D2" s="3"><v>46380</v></c><c r="E2" s="5"><v>7</v></c></row>',
      }],
    });
    const { table } = await read();
    expect(table?.rows[1]).toEqual([123, '0901234567', 0.15, new Date('2026-12-24T00:00:00.000Z'), 7]);
    expect(table?.columnFormats.map((formats) => formats.number ?? formats.date ?? formats.text)).toEqual(['000000', 49, 9, 'dd/mm/yyyy;@', undefined]);
  });

  it('a failed formula keeps the text it shows, also in the last row and column', async () => {
    writeRawWorkbook(path, {
      sheets: [{
        name: 'S',
        data:
          '<row r="1"><c r="A1" t="inlineStr"><is><t>phone</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>0901234567</t></is></c><c r="B2" t="e"><f>VLOOKUP(1,X:X,1)</f><v>#N/A</v></c></row>' +
          '<row r="4"><c r="C4" t="e"><v>#DIV/0!</v></c></row>',
      }],
    });
    const { table } = await read();
    expect(table?.rows).toEqual([['phone'], ['0901234567', '#N/A'], [], [null, null, '#DIV/0!']].map((row) => expect.arrayContaining(row)));
    expect(table?.rows[1]?.[1]).toBe('#N/A');
    expect(table?.rows[3]?.[2]).toBe('#DIV/0!');
  });

  it('reads the other date system some old Mac workbooks use', async () => {
    writeRawWorkbook(path, {
      date1904: true,
      styles: [0, 14],
      sheets: [{ name: 'S', data: '<row r="1"><c r="A1" t="inlineStr"><is><t>0901234567</t></is></c><c r="B1" s="1"><v>44918</v></c></row>' }],
    });
    expect((await read()).table?.rows[0]?.[1]).toEqual(new Date('2026-12-24T00:00:00.000Z'));
  });

  it('names columns like Excel', () => {
    expect([1, 26, 27, 52, 703, 16_384].map(columnLetters)).toEqual(['A', 'Z', 'AA', 'AZ', 'AAA', 'XFD']);
  });
});

describe('finding the numbers in a workbook', () => {
  it('reads numbers stored as numbers, and says how many', async () => {
    write([['Tên', 'SĐT'], ['An', 901234567], ['Bình', 84912345678], ['Chi', '0987654321']]);
    const input = await read();
    expect(input.entries.map(({ phone }) => phone?.e164)).toEqual(['+84901234567', '+84912345678', '+84987654321']);
    expect(input.numberCells).toBe(2);
  });

  it('a date is never a phone number, not even where its digits would be one', async () => {
    write([['phone'], [new Date('2026-10-01T00:00:00Z')], [true]]);
    expect(await numbers({ defaultRegion: 'DK' })).toEqual([]);
  });

  it.each<[string, (Cell | undefined)[][], number]>([
    ['the first row', [['Tên', 'SĐT']], 0],
    ['below a title and an export date', [['DANH SÁCH KHÁCH HÀNG'], ['Ngày xuất:', new Date(0)], [], ['Tên', 'SĐT']], 3],
    ['below a title that itself names phone numbers', [['Danh sách số điện thoại khách hàng'], ['Tên', 'SĐT']], 1],
    ['below the same words in the phone column', [[undefined, 'DANH SÁCH SĐT'], ['Tên', 'SĐT']], 1],
    ["below the shop's own number", [['Cửa hàng ABC'], ['Điện thoại: 0283 822 1234'], ['Tên', 'Điện thoại']], 2],
    ['without a phone word', [['Báo cáo'], ['Họ tên', 'Số']], 1],
    ['below group titles', [['Khách', undefined], ['Tên', 'SĐT']], 1],
  ])('finds the column titles: %s', async (_name, above, headerIndex) => {
    write([...above, ['An', '0901234567'], ['Bình', ''], ['Chi', '0912345678']]);
    const input = await read();
    expect(input.table?.headerIndex).toBe(headerIndex);
    expect(input.entries.map(({ phone }) => phone?.e164)).toEqual(['+84901234567', undefined, '+84912345678']);
    expect([...(input.table?.entryOf ?? [])]).toEqual([...above.map(() => -1), 0, 1, 2]);
  });

  it('a remark about phones among the customers is not taken for the titles, which would drop everyone above it', async () => {
    write([['Tên', 'Số', 'Ghi chú'], ['An', '0901234567', ''], ['Bình', '0912345678', ''], ['Chi', '', 'điện thoại'], ['Dung', '0987654321', '0987654322'], ['E', '', 'SĐT']]);
    expect(await numbers({ column: '2' })).toEqual(['+84901234567', '+84912345678', '+84987654321']);
    expect((await read({ column: '2' })).table?.headerIndex).toBe(0);
    write([['Tên', 'Số', 'Ghi chú'], ['An', '0901234567', ''], ['Bình', '', 'điện thoại'], ['Dung', '0987654321', '0987654322']]);
    expect((await read({ column: '2' })).table?.headerIndex).toBe(0);
  });

  it('a list without titles starts at its first row', async () => {
    write([['An', '0901234567'], ['Bình', '0912345678']]);
    const input = await read();
    expect(input.hasHeader).toBe(false);
    expect(input.table).toMatchObject({ headerIndex: -1, phoneColumn: 1, width: 2 });
  });

  it('keeps blank rows, repeated and wrong numbers in their place', async () => {
    write([['phone', 'n'], ['0901234567', 1], [], ['+84901234567', 2], ['abc', 3], ['ABC ', 4], [' ', undefined], ['0912345678', 5]]);
    const input = await read();
    expect([...(input.table?.entryOf ?? [])]).toEqual([-1, 0, -1, 0, 1, 2, -1, 3]);
    expect(input).toMatchObject({ rows: 5, duplicates: 1, kinds: { check: 2, duplicate: 1, invalid: 2, no_consent: 0 } });
  });

  it('uses the column rules of a CSV: the customer before anybody else, and no guess between two', async () => {
    write([['SĐT người giới thiệu', 'SĐT khách'], ['0901234567', '0912345678']]);
    const input = await read();
    expect(input.columnNumber).toBe(2);
    expect(input.otherPhoneColumns).toEqual([1]);
    write([['SĐT người giới thiệu', 'Mã'], ['0901234567', '0912345678']]);
    await expect(read()).rejects.toThrow('Cannot tell which column');
    expect(await numbers({ column: 'mã' })).toEqual(['+84912345678']);
  });
});

describe('several sheets', () => {
  const list = (name: string, ...phones: string[]) => ({ name, rows: [['phone'], ...phones.map((phone) => [phone])] });

  it('takes the only sheet with phone numbers', async () => {
    writeTestWorkbook(path, [{ name: 'Hướng dẫn', rows: [['Đọc kỹ trước khi dùng']] }, list('Khách', '0901234567'), { name: 'Trống', rows: [] }]);
    const input = await read();
    expect(input.sheet).toEqual({ index: 2, name: 'Khách' });
    expect(numbersToCheck(input)).toHaveLength(1);
  });

  it('asks when several have some, and hands over the choices', async () => {
    writeTestWorkbook(path, [list('Tháng 11', '0901234567'), { name: 'Ghi chú', rows: [['x']] }, list('Tháng 12', '0912345678', '0912345679')]);
    const error = await failure(read());
    expect(error).toBeInstanceOf(SheetError);
    expect((error as SheetError).choices).toEqual([{ index: 1, name: 'Tháng 11', hidden: false, numbers: 1 }, { index: 3, name: 'Tháng 12', hidden: false, numbers: 2 }]);
    expect((error as SheetError).message).toContain('1 "Tháng 11" (1), 3 "Tháng 12" (2)');
    expect(await numbers({ sheet: 'tháng 11 ' })).toEqual(['+84901234567']);
    expect(await numbers({ sheet: 'THÁNG 12'.normalize('NFD') })).toHaveLength(2);
    expect(await numbers({ sheet: '3' })).toHaveLength(2);
  });

  it('a sheet called like a number is found by its name first', async () => {
    writeTestWorkbook(path, [list('2', '0901234567'), list('1', '0912345678')]);
    expect(await numbers({ sheet: '1' })).toEqual(['+84912345678']);
  });

  it('lists the sheets when the wanted one is not there, without showing a name that is a phone number', async () => {
    writeTestWorkbook(path, [list('0901234567', '0901234567'), list('B', '0912345678')]);
    const error = await failure(read({ sheet: 'C' }));
    expect((error as Error).message).toBe('There is no sheet "C" in this file. Its sheets: 1 "*****", 2 "B"');
  });

  it('never reads a hidden sheet unless it is named', async () => {
    const data = (phone: string) => `<row r="1"><c r="A1" t="inlineStr"><is><t>${phone}</t></is></c></row>`;
    writeRawWorkbook(path, { sheets: [{ name: 'Old', state: 'hidden', data: data('0901234567') }, { name: 'New', data: data('0912345678') }] });
    expect(await numbers()).toEqual(['+84912345678']);
    writeRawWorkbook(path, { sheets: [{ name: 'Old', state: 'veryHidden', data: data('0901234567') }, { name: 'Empty', data: '' }] });
    await expect(read()).rejects.toThrow('Only a hidden sheet');
    expect(await numbers({ sheet: 'Old' })).toEqual(['+84901234567']);
  });
});

describe('files that are not a readable workbook', () => {
  it('is told apart by content, not by name', async () => {
    const csv = join(dir, 'really-a-csv.xlsx');
    writeFileSync(csv, 'phone\n0901234567\n');
    expect(numbersToCheck(await read({}, csv))).toHaveLength(1);
    const workbook = join(dir, 'really-a-workbook.csv');
    writeTestWorkbook(workbook, [{ name: 'S', rows: [['phone'], ['0901234567']] }]);
    expect(numbersToCheck(await read({}, workbook))).toHaveLength(1);
  });

  it('an old .xls and a file with a password get one message that names both', async () => {
    writeFileSync(path, Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(600)]));
    await expect(read()).rejects.toMatchObject({ key: 'excelLegacy', message: expect.stringMatching(/\.xls.*password/) });
  });

  it.each<[string, () => Buffer | string]>([
    ['a Word document', () => storedZip([['word/document.xml', Buffer.from('<x/>')]])],
    ['an HTML table a web shop calls .xls', () => '<html><table><tr><td>0901234567</td></tr></table></html>'],
    ['a workbook without sheets', () => storedZip(rawWorkbookFiles({ sheets: [] }))],
  ])('%s is no workbook', async (_name, content) => {
    writeFileSync(path, content());
    await expect(read()).rejects.toMatchObject({ key: 'excelNotWorkbook' });
  });

  it('says so when the sheet is empty or the file is cut off', async () => {
    write([[], [' ']]);
    await expect(read()).rejects.toMatchObject({ key: 'excelSheetEmpty' });
    write([['phone'], ['0901234567']]);
    writeFileSync(path, readFileSync(path).subarray(0, 900));
    await expect(read()).rejects.toMatchObject({ key: 'excelDamaged' });
  });

  it('refuses what would unpack to more than 200 MB, by looking at the directory only', async () => {
    write([['phone'], ['0901234567']]);
    const bytes = readFileSync(path);
    const name = bytes.lastIndexOf('xl/worksheets/sheet1.xml');
    bytes.writeUInt32LE(300 * 1024 * 1024, name - 46 + 24);
    writeFileSync(path, bytes);
    await expect(read()).rejects.toMatchObject({ key: 'excelTooBig', message: expect.stringMatching(/30\d MB/) });
  });

  it.each([
    ['a row number no sheet has', '<row r="1"><c r="A1"><v>1</v></c></row><row r="99999999999"><c><v>2</v></c></row>', 'excelDamaged'],
    ['a row number behind an odd attribute', `<row x=">" r="99999999999"><c><v>2</v></c></row>`, 'excelDamaged'],
    ['a cell address no sheet has', '<row><c r="A99999999999"><v>1</v></c></row>', 'excelDamaged'],
    ['a stray cell in the far corner', '<row r="1"><c r="A1"><v>1</v></c></row><row r="1048576"><c r="XFD1048576"><v>2</v></c></row>', 'excelTooSpread'],
  ])('%s is an error at once, not hours of filling gaps', async (_name, data, key) => {
    writeRawWorkbook(path, { sheets: [{ name: 'S', data }] });
    await expect(read()).rejects.toMatchObject({ key });
  });

  it('empty cells with a style far away do not count: whole formatted columns are common', async () => {
    writeRawWorkbook(path, {
      styles: [0, 9],
      sheets: [{ name: 'S', data: '<row r="1"><c r="A1" t="inlineStr"><is><t>0901234567</t></is></c><c r="XFD1" s="1"/></row><row r="1048576"><c r="A1048576" s="1"/></row>' }],
    });
    expect((await read()).table?.rows).toEqual([['0901234567']]);
  });

  it('a damaged workbook is an error with advice, or readable: never a crash, a hang or anything else', { timeout: 120_000 }, async () => {
    const phones = Array.from({ length: 30 }, (_, n) => `<row r="${n + 2}"><c r="A${n + 2}" t="s"><v>${n % 3}</v></c><c r="B${n + 2}" s="1"><v>${n}</v></c><c r="C${n + 2}" t="e"><v>#N/A</v></c></row>`);
    const parts: RawWorkbook = {
      sharedStrings: ['0901234567', 'Lan &amp; An', '0912345678'],
      styles: [0, [164, '0000']],
      sheets: [{ name: 'S', data: `<row r="1"><c r="A1" t="inlineStr"><is><t>phone</t></is></c></row>${phones.join('')}` }, { name: 'T', data: '' }],
    };
    let readable = 0;
    for (let seed = 0; seed < 1500; seed += 1) {
      const random = new Prng(seed);
      const files = rawWorkbookFiles(parts);
      // Damage inside a file, so that it gets past the checksums of the archive.
      const [, content] = random.pick(files);
      for (let n = random.range(1, 4); n > 0; n -= 1) {
        const at = random.int(content.length);
        if (random.chance(0.5)) content[at] = random.pick([0x3c, 0x3e, 0x22, 0x2f, 0x39, 0x20, 0x26, 0x00, 0xff]);
        else content.copy(content, at, random.int(content.length), random.int(content.length));
      }
      writeFileSync(path, storedZip(files));
      try {
        await read();
        readable += 1;
      } catch (error) {
        const expected = error instanceof UserError || (error instanceof Error && /column|phone/i.test(error.message));
        if (!expected) throw new Error(`seed ${seed}`, { cause: error });
      }
    }
    expect(readable).toBeGreaterThan(50);
  });
});

describe('a result of ours', () => {
  it('is untouched until another program saves it', () => {
    writeTestWorkbook(path, [{ name: 'S', rows: [['phone']] }], 1);
    expect(workbookOrigin(path)).toBe('ours');
    writeRawWorkbook(path, { sheets: [{ name: 'S', data: '' }] });
    expect(workbookOrigin(path)).toBe('foreign');
    writeFileSync(path, 'phone\n');
    expect(workbookOrigin(path)).toBe('foreign');
    expect(workbookOrigin(join(dir, 'missing.xlsx'))).toBe('foreign');
  });

  it('as input gives back the columns of the customer only, wherever they are now', async () => {
    const sheets = (rows: Cell[][]) => [{ name: 'Tất cả', rows }, { name: 'Có Zalo', rows }];
    writeTestWorkbook(path, sheets([['Tên', 'SĐT', 'Số chuẩn', 'Zalo'], ['An', '0901234567', '+84901234567', 'Có']]), 2);
    expect((await read()).titles).toEqual(['Tên', 'SĐT']);
    // A column of notes put between them since.
    writeTestWorkbook(path, sheets([['Tên', 'SĐT', 'Ghi chú', 'Số chuẩn', 'Zalo'], ['An', '0901234567', 'gọi lại', '+84901234567', 'Có']]), 2);
    expect((await read()).table?.rows).toEqual([['Tên', 'SĐT', 'Ghi chú'], ['An', '0901234567', 'gọi lại']]);
  });
});

it('100,000 rows of 10 columns fit in the memory a small computer has', { timeout: 120_000 }, () => {
  const child = fileURLToPath(new URL('./fixtures/large-workbook.ts', import.meta.url));
  // It has to finish within a fixed heap. With the buffers beside the heap and the 80 MB of Node itself that stays below 700 MB.
  // Node 22 has the text of the sheet inside the heap and Node 24 beside it, so 22 needs more heap and fewer buffers.
  const measure = () =>
    JSON.parse(execFileSync(process.execPath, ['--expose-gc', '--max-old-space-size=400', '--disable-warning=ExperimentalWarning', child, dir], { encoding: 'utf8' })) as { rows: number; same: boolean; kept: number; buffers: number };
  let { rows, same, kept, buffers } = measure();
  // Now and then a collection leaves a buffer that nobody uses any more, and one more copy of the sheet is counted. Code that
  // really holds a copy too many holds it every time.
  for (let again = 0; again < 2 && buffers >= 250; again += 1) ({ rows, same, kept, buffers } = measure());
  expect(rows).toBe(100_000);
  expect(same).toBe(true);
  expect(kept).toBeLessThan(200);
  // 0 would mean that the library no longer turns the sheet into text where the child looks.
  expect(buffers).toBeGreaterThan(0);
  expect(buffers).toBeLessThan(250);
});
