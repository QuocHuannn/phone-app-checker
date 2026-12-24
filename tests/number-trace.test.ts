import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NumberTrace } from '../src/number-trace.ts';
import { redactPhones } from '../src/types.ts';

const trace = new NumberTrace({ e164: '+84901234567', country: 'VN' });

describe('NumberTrace', () => {
  it.each([
    '+84901234567',
    '84901234567',
    '0084901234567',
    '0901234567',
    '901234567',
    'Khách 0901 234 567 (VIP)',
    '090-123-4567',
    '+84 (0)90.123.4567',
    '/Users/lan/khach_0901_234_567.csv',
    'lid-mapping-84901234567_reverse.json',
    '{"phone":"84901234567:3@s.whatsapp.net"}',
  ])('finds the number in %j', (text) => {
    expect(trace.inText(text)).toBe(true);
    expect(trace.mask(text)).not.toMatch(/1234567|123.?4567|234.567/);
  });

  it.each([
    '+84901234568',
    '+19901234567', // Ends in the same nine digits, but belongs to somebody else.
    '09012345678',
    '1901234567000',
    '2026-12-24T09:01:23.456Z',
    '',
  ])('leaves %j to its owner', (text) => {
    expect(trace.inText(text)).toBe(false);
  });

  it('knows how logs mask every spelling of it', () => {
    for (const spelling of ['+84901234567', '84901234567', '0901 234 567', '901234567']) {
      expect(trace.inLog(redactPhones(`a: error at ${spelling}`)), spelling).toBe(true);
    }
    expect(trace.inLog(redactPhones('a: error at +84912345678'))).toBe(false);
  });

  it('needs the country code for a national number so short that it is everywhere', () => {
    const niue = new NumberTrace({ e164: '+6834002', country: 'NU' });
    expect(niue.inText('checked 4002 numbers in 2026')).toBe(false);
    expect(niue.inText('+683 4002')).toBe(true);
  });

  describe('in files', () => {
    let dir: string;
    beforeAll(() => {
      dir = mkdtempSync(join(tmpdir(), 'pac-trace-'));
    });
    afterAll(() => rmSync(dir, { recursive: true, force: true }));

    const inFile = (content: string | Buffer): boolean => {
      const path = join(dir, 'file');
      writeFileSync(path, content);
      return trace.inFile(path);
    };

    it('finds it at the edges, in binary data and in UTF-16', () => {
      expect(inFile('0901234567')).toBe(true);
      expect(inFile(Buffer.concat([Buffer.from([0, 255, 3]), Buffer.from('+84901234567telegram'), Buffer.from([0, 0])]))).toBe(true);
      expect(inFile(Buffer.from('\uFEFFTên\tSĐT\r\nLan\t0901 234 567\r\n', 'utf16le'))).toBe(true);
      expect(inFile('')).toBe(false);
    });

    it('is not fooled by the places where a big file is read in pieces', () => {
      const mib = 1024 * 1024;
      for (const shift of [-14, -7, -1, 0, 1]) {
        const at = mib + shift;
        expect(inFile(`${'x'.repeat(at)}+84901234567 ${'x'.repeat(200)}`), `spelled at ${shift}`).toBe(true);
        expect(inFile(`${'x'.repeat(at)}+19901234567 ${'x'.repeat(200)}`), `another number at ${shift}`).toBe(false);
        expect(inFile(`${'x'.repeat(at)}+849012345678 ${'x'.repeat(200)}`), `a longer number at ${shift}`).toBe(false);
      }
      // The piece that is carried over starts 128 characters before the edge, in the middle of somebody else's number.
      expect(inFile(`${'x'.repeat(mib - 131)}+19901234567${'x'.repeat(300)}`)).toBe(false);
    });
  });
});
