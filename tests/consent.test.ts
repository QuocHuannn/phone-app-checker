import { describe, expect, it } from 'vitest';
import { CONSENT, formatConsentYes, parseConsentYes, readConsent } from '../src/consent.ts';
import { numbersToCheck, parsePhoneCsv } from '../src/csv.ts';
import type { Cell } from '../src/table.ts';

const none: ReadonlySet<string> = new Set();
const read = (cell: Cell) => readConsent(cell, none);

describe('what a consent cell says', () => {
  it.each(['Có', 'có', 'CO', ' c ', 'x', 'X', 'v', '✓', '✔️', 'ok', 'Đồng ý', 'đã đồng ý', 'ĐÃ  ĐỒNG Ý', 'y', 'Yes', 'TRUE', 'agreed', 'consented', '1', 1, true, new Date(0), '24/12/2026', '12/24/2026', '2026-12-24', '2026-12-24T09:00:00.000Z'])(
    '%s is a yes',
    (cell) => expect(read(cell)).toBe(CONSENT.yes),
  );
  // "đồng ý" typed as separate accents, the way a Mac file name or some exports hold it.
  it('decomposed accents are the same word', () => expect(read('đồng ý'.normalize('NFD'))).toBe(CONSENT.yes));

  it.each(['Không', 'không đồng ý', 'KHÔNG, đừng gọi', 'k', 'ko', 'chưa', 'chưa đồng ý', 'từ chối', 'Từ chối nhận tin', 'hủy', 'rút lại', 'n', 'No', 'not yet', 'none', 'N/A', 'false', 'declined', 'withdrawn 3 May', '0', 0, '-', '✗', '❌', false])(
    '%s is a no',
    (cell) => expect(read(cell)).toBe(CONSENT.no),
  );

  it.each([null, '', '   ', '\u00a0', '\u200b'])('a blank cell (%j) is empty', (cell) => expect(read(cell)).toBe(CONSENT.empty));

  it.each(['chờ gọi lại', 'phiếu 12', 'có, đã rút', 'có thể', 'yes but not by phone', 'kha', 'notary', 'cô Hoa', 2, 45, '-5', '13/13/2026', '?', 'đang hỏi'])(
    '%s is unclear',
    (cell) => expect(read(cell)).toBe(CONSENT.unclear),
  );
});

describe('--consent-yes', () => {
  it('accepts more answers whatever their case and accents, a comma in quotes included', () => {
    const accepted = parseConsentYes('Phiếu 12, "có, gọi buổi sáng"');
    expect(readConsent('phiếu 12', accepted)).toBe(CONSENT.yes);
    expect(readConsent('PHIEU 12', accepted)).toBe(CONSENT.yes);
    expect(readConsent('Có, gọi buổi sáng', accepted)).toBe(CONSENT.yes);
    expect(readConsent('phiếu 13', accepted)).toBe(CONSENT.unclear);
  });

  it('refuses an answer that means no', () => {
    expect(() => parseConsentYes('chờ, không đồng ý')).toThrow('"không đồng ý" means no');
  });

  it('takes back what formatConsentYes writes', () => {
    const answers = ['có, gọi sáng', 'nói "được"', 'dòng 1\ndòng 2', 'phiếu 12'];
    const accepted = parseConsentYes(formatConsentYes(answers));
    expect(accepted.size).toBe(answers.length);
    for (const answer of answers) expect(readConsent(answer, accepted)).toBe(CONSENT.yes);
  });
});

describe('consent per number', () => {
  const csv = (...rows: string[]) => ['phone,agreed', ...rows].join('\n');
  const parse = (text: string, extra = {}) => parsePhoneCsv(text, { defaultRegion: 'VN', consentColumn: 'agreed', table: true, ...extra });
  const checked = (text: string, extra = {}) => numbersToCheck(parse(text, extra)).map(({ e164 }) => e164);

  it('without a consent column everybody is in, and nothing else changes', () => {
    const input = parsePhoneCsv(csv('0901234567,no'), { defaultRegion: 'VN' });
    expect(numbersToCheck(input)).toHaveLength(1);
    expect(input).not.toHaveProperty('withheld');
    expect(input).not.toHaveProperty('consent');
  });

  it('only a clear yes is looked up', () => {
    expect(checked(csv('0901234567,yes', '0901234568,no', '0901234569,', '0901234560,call back'))).toEqual(['+84901234567']);
  });

  it.each([
    ['yes and yes', 'yes', 'yes', true],
    ['yes and empty', 'yes', '', true],
    ['empty and yes', '', 'yes', true],
    ['yes and unclear', 'yes', 'maybe', true],
    ['yes and no', 'yes', 'no', false],
    ['no and yes', 'no', 'yes', false],
    ['unclear and unclear', 'maybe', 'maybe', false],
  ])('a number on two rows: %s', (_name, first, second, looked) => {
    // The second row writes the same number in another way.
    expect(checked(csv(`0901234567,${first}`, `+84 90 123 45 67,${second}`))).toEqual(looked ? ['+84901234567'] : []);
  });

  it('one no blocks a number however far apart the rows are', () => {
    const rows = Array.from({ length: 500 }, (_, n) => `09${String(10_000_000 + n)},yes`);
    expect(checked(csv('0901234567,yes', ...rows, '0901234567,no'))).not.toContain('+84901234567');
  });

  it('counts rows by what they are, so that a plan adds up, and names the unclear answers', () => {
    const input = parse(csv('0901234567,', '0901234567,yes', '0901234567,yes', '0901234568,yes', '0901234568,no', 'abc,yes', '0901234569,later', '0901234560,LATER', '0901234561,x'));
    expect(input.kinds).toEqual({ check: 2, duplicate: 1, invalid: 1, no_consent: 5 });
    expect(Object.values(input.kinds).reduce((sum, n) => sum + n)).toBe(input.rows);
    expect(input.consent).toMatchObject({ column: 2, title: 'agreed', rows: { yes: 5, no: 1, empty: 1, unclear: 2 }, conflicts: 1, unclear: [{ text: 'later', rows: 2 }], unclearKinds: 1 });
    expect([...(input.withheld ?? [])]).toEqual(['+84901234568', '+84901234569', '+84901234560']);
    expect([...(input.table?.consentOf ?? [])]).toEqual([0, 3, 1, 1, 1, 2, 1, 4, 4, 1]);
  });

  it('takes the column by number, and in a file without titles only that way', () => {
    expect(checked('0901234567,yes\n0901234568,no', { consentColumn: '2' })).toEqual(['+84901234567']);
    expect(() => checked('0901234567,yes\n0901234568,no')).toThrow('Consent column "agreed" not found');
  });

  it('never guesses: a missing column or the phone column itself is an error', () => {
    expect(() => parse(csv('0901234567,yes'), { consentColumn: 'consent' })).toThrow('Consent column "consent" not found. Columns: 1:"phone", 2:"agreed"');
    expect(() => parse(csv('0901234567,yes'), { consentColumn: '3' })).toThrow('Consent column "3" not found');
    expect(() => parse(csv('0901234567,yes'), { consentColumn: 'phone' })).toThrow('the same');
  });
});
