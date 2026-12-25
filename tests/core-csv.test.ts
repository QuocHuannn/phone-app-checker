import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { parsePhoneCsv, readPhoneCsv } from '../src/csv.ts';

const opts = { defaultRegion: 'VN' };
const e164s = (text: string, column?: string) =>
  parsePhoneCsv(text, { ...opts, column }).entries.map((e) => e.phone?.e164 ?? null);

describe('parsePhoneCsv column detection', () => {
  it('finds the phone column from an English header', () => {
    const result = parsePhoneCsv('name,phone,city\nAn,0901234567,HCM\nBinh,0912345678,HN\n', opts);
    expect(result).toMatchObject({ column: 'phone', hasHeader: true, rows: 2, duplicates: 0 });
    expect(result.entries.map((e) => e.phone?.e164)).toEqual(['+84901234567', '+84912345678']);
  });

  it('finds Vietnamese headers regardless of accents and case', () => {
    expect(e164s('Họ tên,Số điện thoại\nAn,0901234567\n')).toEqual(['+84901234567']);
    expect(e164s('ten,SĐT\nAn,0901234567\n')).toEqual(['+84901234567']);
    expect(e164s('ten,Điện Thoại di động\nAn,0901234567\n')).toEqual(['+84901234567']);
  });

  it('falls back to the column that holds phone numbers when no header matches', () => {
    const result = parsePhoneCsv('a,b,c\nx,0901234567,y\nx,0912345678,y\n', opts);
    expect(result).toMatchObject({ column: 'b', hasHeader: true });
    expect(result.entries).toHaveLength(2);
  });

  it('treats a file without header row as data', () => {
    const result = parsePhoneCsv('An,0901234567\nBinh,0912345678\n', opts);
    expect(result).toMatchObject({ column: '#2', hasHeader: false, rows: 2 });
  });

  it('honours --column by name (case-insensitive) and by 1-based index', () => {
    const text = 'phone,alt_phone\n0901234567,0912345678\n';
    expect(e164s(text)).toEqual(['+84901234567']);
    expect(e164s(text, 'ALT_PHONE')).toEqual(['+84912345678']);
    expect(e164s(text, '2')).toEqual(['+84912345678']);
  });

  it('reports available columns when --column does not exist', () => {
    expect(() => parsePhoneCsv('a,b\n1,2\n', { ...opts, column: 'phone' })).toThrow(/Column "phone" not found.*1:"a"/);
  });

  it('refuses to guess when no column holds phone numbers', () => {
    expect(() => parsePhoneCsv('a,b\nx,y\n', opts)).toThrow(/--column/);
  });

  it('rejects an empty file', () => {
    expect(() => parsePhoneCsv('\n\n', opts)).toThrow(/empty/);
  });
});

describe('parsePhoneCsv formats', () => {
  it('handles BOM, CRLF, quoted fields and semicolon or tab delimiters', () => {
    expect(e164s('\uFEFFname,phone\r\n"An, Nguyen",0901234567\r\n')).toEqual(['+84901234567']);
    expect(e164s('name;phone\nAn;0901234567\n')).toEqual(['+84901234567']);
    expect(e164s('name\tphone\nAn\t0901234567\n')).toEqual(['+84901234567']);
  });

  it('tolerates ragged rows', () => {
    expect(e164s('name,phone,note\nAn,0901234567\nBinh,0912345678,x,y\n')).toEqual(['+84901234567', '+84912345678']);
  });
});

describe('parsePhoneCsv invalid rows and deduplication', () => {
  const text = [
    'name,phone',
    'An,0901234567',
    'Binh,+84 90 123 4567', // same number, other spelling
    'Chi,not a phone',
    'Dung,',
    'Em,not a phone',
    'Giang,+65 9123 4567',
    'Hoa,0901234567',
  ].join('\n');

  it('keeps the original input value and merges duplicates by E.164', () => {
    const result = parsePhoneCsv(text, opts);
    expect(result.rows).toBe(7);
    expect(result.duplicates).toBe(3);
    expect(result.entries.map((e) => [e.input, e.phone?.e164 ?? null])).toEqual([
      ['0901234567', '+84901234567'],
      ['not a phone', null],
      ['', null],
      ['+65 9123 4567', '+6591234567'],
    ]);
  });

  it('records the country of each valid number', () => {
    const result = parsePhoneCsv(text, opts);
    expect(result.entries.map((e) => e.phone?.country)).toEqual(['VN', undefined, undefined, 'SG']);
  });
});

describe('readPhoneCsv errors', () => {
  it('says a missing file is not found, and a folder is a folder, without system error text', () => {
    const missing = join(tmpdir(), 'pac-csv-missing', 'nope.csv');
    expect(() => readPhoneCsv(missing, opts)).toThrow(`File not found: ${missing}`);
    expect(() => readPhoneCsv(tmpdir(), opts)).toThrow(`${tmpdir()} is a folder, not a CSV file`);
  });

  it('tells a user without a --column option to name the phone header', () => {
    expect(() => parsePhoneCsv('name,city\nAn,HCM\n', opts)).toThrow(/Name its header "phone" \(or use --column\)\. Columns: 1:"name", 2:"city"/);
  });
});

describe('choosing between columns with a promising title', () => {
  const valid = (text: string) => {
    const parsed = parsePhoneCsv(text, opts);
    return [parsed.column, parsed.entries.filter((entry) => entry.phone !== null).length];
  };

  it.each([
    ['an app column that says yes or no', 'Tên,Zalo,Số ĐT\nAn,có,0901234567\nBinh,không,0912345678\n', 'Số ĐT'],
    ['an empty phone column before the used one', 'Name,Tel,Mobile\nAn,,0901234567\nBinh,,0912345678\n', 'Mobile'],
    ['a column about phones', 'Name,Phone type,Phone number\nAn,iPhone,0901234567\nBinh,Nokia,0912345678\n', 'Phone number'],
    ['codes that look like phone numbers', 'Mã,Liên hệ\n0901111111,0901234567\n0902222222,0912345678\n', 'Liên hệ'],
    ['somebody else\'s number in a longer title', 'Số ĐT người giới thiệu,Liên hệ\n0901111111,0901234567\n0901111111,0912345678\n', 'Liên hệ'],
    ['an app column filled a little better than the phone column', 'Phone,Zalo\n0901234567,0901111111\n0912345678,0902222222\n,0903333333\n', 'Phone'],
    ['a date among the titles', 'Name,2026-10-01,Phone\nAn,x,0901234567\nBinh,,0912345678\n', 'Phone'],
    ['a bare abbreviation', 'Tên,ĐT\nAn,0901234567\nBinh,0912345678\n', 'ĐT'],
    ['a contact column with names and an untitled number column', 'Contact,Value\nAn,0901234567\nBinh,0912345678\n', 'Value'],
  ])('%s', (_name, text, column) => {
    expect(valid(text)).toEqual([column, 2]);
  });

  /** `rows` people: the first column has every `blankEvery`-th cell blank, the second is full. */
  const twoColumns = (titles: string, rows: number, blankEvery: number): string =>
    [titles, ...Array.from({ length: rows }, (_, i) => `${i % blankEvery === 0 ? '' : `09012345${10 + i}`},09876543${10 + i}`), ''].join('\n');

  it.each([
    ['SĐT khách hàng', 'SĐT cửa hàng', 10],
    ['Customer phone', 'Sales rep phone', 10],
    ['Điện thoại', 'Điện thoại người nhận', 3],
    ['Phone', 'Referrer phone', 4],
    ['SĐT khách hàng', 'SĐT người giới thiệu', 60],
    ['Mobile', 'Số liên hệ khẩn cấp', 2],
    ['Phone 1', 'Phone 2', 2],
    ['Home phone', 'Zalo nhân viên', 2],
    ['No HP', 'No HP Sales', 4],
  ])('%s with blanks keeps its place before a full "%s" column, which is named', (wanted, other, blankEvery) => {
    const parsed = parsePhoneCsv(twoColumns(`${wanted},${other}`, 60, blankEvery), opts);
    expect(parsed).toMatchObject({ column: wanted, columnNumber: 1, otherPhoneColumns: [2] });
    // The order in the file does not matter either.
    const swapped = parsePhoneCsv(twoColumns(`${wanted},${other}`, 60, blankEvery).replace(/^(.*),(.*)$/gm, '$2,$1'), opts);
    expect(swapped.column).toBe(wanted);
  });

  it('never falls through to somebody else when the customer column is nearly or entirely empty', () => {
    expect(parsePhoneCsv(twoColumns('Phone,Referrer phone', 60, 1), opts).column).toBe('Phone');
    const one = `Phone,Referrer phone\n0901234567,0987654321\n${',0987654322\n'.repeat(40)}`;
    expect(parsePhoneCsv(one, opts).column).toBe('Phone');
    // With no other phone title it is simply the list.
    expect(parsePhoneCsv('Tên,SĐT nhân viên\nAn,0901234567\n', opts)).toMatchObject({ column: 'SĐT nhân viên', otherPhoneColumns: [] });
  });

  it.each(['ĐTDĐ', 'Số DĐ', 'dtdd', 'so dd', 'DĐ'])('%s is a plain phone title', (title) => {
    expect(parsePhoneCsv(twoColumns(`${title},Home phone`, 20, 3), opts).column).toBe(title);
    expect(parsePhoneCsv(twoColumns(`Home phone,${title}`, 20, 3), opts).column).toBe(title);
  });

  it.each(['Parent phone', 'SĐT vợ', 'SĐT phụ huynh', 'Partner phone', 'Driver phone', 'Store phone'])('an almost empty Phone column never loses to a full "%s"', (other) => {
    // One number in 40 rows; and none at all in the sampled rows, only later.
    const sparse = parsePhoneCsv(twoColumns(`Phone,${other}`, 60, 1).replace('\n,', '\n0901234567,'), opts);
    const late = parsePhoneCsv(`Phone,${other}\n${',0987654321\n'.repeat(250)}0901234567,0987654322\n`, opts);
    for (const parsed of [sparse, late]) {
      expect(parsed).toMatchObject({ column: 'Phone', otherPhoneColumns: [2], someoneElse: false });
      expect(parsed.entries.filter((entry) => entry.phone !== null)).toHaveLength(1);
    }
    expect(parsePhoneCsv(`Name,${other}\nAn,0901234567\n`, opts)).toMatchObject({ column: other, someoneElse: true });
  });

  it('an almost empty phone column that loses to its equal is still named, a column about phones is not', () => {
    expect(parsePhoneCsv('Phone,Mobile,Phone type\n,0901234567,Nokia\n,0912345678,iPhone\n', opts)).toMatchObject({ column: 'Mobile', otherPhoneColumns: [1] });
  });

  it.each(['PhoneNumber', 'CustomerPhone', 'MobileNumber', 'Phone1', 'SĐT1', 'SốĐT', 'phonenumber', 'WhatsApp'])('%s, written together, comes before Store phone', (title) => {
    expect(parsePhoneCsv(twoColumns(`Store phone,${title}`, 20, 30).replace(/^,/m, '0911111111,'), opts)).toMatchObject({ column: title, someoneElse: false });
  });

  it.each(['Khách hàng', 'Số KH', 'Numero'])('does not guess between a full "%s" column and one titled as somebody else\'s', (title) => {
    const text = `${title},SĐT nhân viên\n0901234567,0987654321\n0912345678,0987654322\n`;
    expect(() => parsePhoneCsv(text, opts)).toThrow(expect.objectContaining({ name: 'PhoneColumnError', choices: [1, 2] }));
    expect(parsePhoneCsv(text, { ...opts, column: '2' })).toMatchObject({ column: 'SĐT nhân viên', someoneElse: false });
  });

  it('a revenue column called DT does not pass for a phone column', () => {
    expect(parsePhoneCsv('DT,SĐT KH\n901234567,0901234567\n912345678,\n', opts).column).toBe('SĐT KH');
  });

  it('a column the caller named is not questioned', () => {
    expect(parsePhoneCsv(twoColumns('Phone,Mobile', 5, 9), { ...opts, column: '2' })).toMatchObject({ columnNumber: 2, otherPhoneColumns: [] });
  });

  it('reads its own report back: the app columns hold answers, not numbers', () => {
    const report = 'input,e164,country,telegram,whatsapp,zalo\n0901234567,+84901234567,VN,yes,not_found,yes\n';
    expect(valid(report)).toEqual(['input', 1]);
  });

  it('keeps a phone column whose cells are all bad instead of checking some other column of digits', () => {
    const parsed = parsePhoneCsv('Phone,Customer ID\n8.49E+10,0901234567\n8.49E+10,0912345678\n', opts);
    expect(parsed.column).toBe('Phone');
    expect(parsed.entries.every((entry) => entry.phone === null)).toBe(true);
  });

  it('lists every title for a caller that offers another column, and none of the cells of a headerless file', () => {
    expect(parsePhoneCsv('Tên,Số ĐT\nAn,0901234567\n', opts).titles).toEqual(['Tên', 'Số ĐT']);
    expect(parsePhoneCsv('An,0901234567\nBinh,0912345678\n', opts).titles).toEqual(['', '']);
    expect(() => parsePhoneCsv('a,b\nx,y\n', opts)).toThrow(expect.objectContaining({ name: 'PhoneColumnError', titles: ['a', 'b'] }));
  });
});

describe('the sep= line Excel writes first', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pac-csv-sep-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it.each([
    ['semicolon', 'sep=;\nName;Phone,Note\nAn;0901234567\n', 'Phone,Note'],
    ['quoted, with a byte order mark and CRLF', '\uFEFF"sep=;"\r\nName;Phone\r\nAn;0901234567\r\n', 'Phone'],
    ['tab', 'sep=\t\nName\tPhone\nAn\t0901234567\n', 'Phone'],
  ])('%s: skipped, and it names the separator', (_name, text, column) => {
    const file = join(dir, 'in.csv');
    writeFileSync(file, text);
    for (const parsed of [parsePhoneCsv(text, opts), readPhoneCsv(file, opts)]) {
      expect(parsed).toMatchObject({ column, hasHeader: true, rows: 1 });
      expect(parsed.entries.map((entry) => entry.phone?.e164)).toEqual(['+84901234567']);
    }
  });
});
