import { closeSync, openSync, readSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { maskPhone, type PhoneNumber } from './types.ts';

/** Loaded on first use, like in src/phone.ts: `--help` and friends must not pay for it. */
type Lib = { parsePhoneNumberFromString: typeof parsePhoneNumberFromString };
let lib: Lib | undefined;
const lp = (): Lib => (lib ??= createRequire(import.meta.url)('libphonenumber-js/max') as Lib);

/** What people and exports put between the digits of a number: `0901 234 567`, `+84 (0)90-123.4567`. */
const GAP = String.raw`[\s()._-]{0,3}`;

/** A national number this short is everywhere (years, prices, ids): it only counts together with its country code. */
const SHORT_NATIONAL = 7;

const CHUNK_BYTES = 1024 * 1024;
/** Longer than any spelling of a number, so that one cut in two by a chunk is seen whole in the next. */
const OVERLAP = 128;

/** Finds one person's number in the ways it can be written: with and without country code, spaced, or masked as in logs. */
export class NumberTrace {
  readonly masked: string;
  private readonly spelled: RegExp;
  private readonly masks: readonly string[];

  constructor(phone: PhoneNumber) {
    this.masked = maskPhone(phone.e164);
    const parsed = lp().parsePhoneNumberFromString(phone.e164);
    const national = parsed?.nationalNumber ?? phone.e164.slice(1);
    const code = parsed?.countryCallingCode ?? '';
    // The digits before the national number must be a prefix it is really written with. Any other digit there makes
    // it somebody else's number: +1 990 123 4567 ends in the digits of +84 90 123 4567.
    const withCode = String.raw`(?:\+|00|011)?${GAP}${code}${GAP}0?`;
    const prefix = national.length < SHORT_NATIONAL ? withCode : `(?:${withCode}|0|8)?`;
    this.spelled = new RegExp(String.raw`(?<!\d)${prefix}${GAP}${[...national].join(GAP)}(?!\d)`, 'g');
    this.masks = [`+${code}${national}`, `00${code}${national}`, `${code}${national}`, `0${national}`, national].map((spelling) => maskPhone(spelling));
  }

  /** Whether `text`, a piece of something longer unless told otherwise, holds the number. */
  private found(text: string, atStart = true, atEnd = true): boolean {
    for (const match of text.matchAll(this.spelled)) {
      // A digit beyond the edge of the piece would make it another number; the next piece shows this place whole.
      if ((match.index > 0 || atStart) && (match.index + match[0].length < text.length || atEnd)) return true;
    }
    return false;
  }

  inText(text: string): boolean {
    return this.found(text);
  }

  /** Also true for the masked form. Some other numbers have the same mask: only for files that nobody misses. */
  inLog(text: string): boolean {
    return this.found(text) || this.masks.some((mask) => text.includes(mask));
  }

  /** Whether the bytes of a file, whatever its format, hold the number as text. Throws when it cannot be read. */
  inFile(path: string): boolean {
    const fd = openSync(path, 'r');
    try {
      const buffer = Buffer.allocUnsafe(CHUNK_BYTES);
      let text = '';
      let position = 0;
      for (;;) {
        const read = readSync(fd, buffer, 0, CHUNK_BYTES, null);
        position += read;
        text = text.slice(-OVERLAP) + buffer.toString('latin1', 0, read);
        const atStart = position === text.length;
        const atEnd = read === 0;
        if (this.found(text, atStart, atEnd)) return true;
        // Excel's "Unicode Text" is UTF-16: every ASCII character has a zero byte beside it.
        if (text.includes('\0') && this.found(text.replaceAll('\0', ''), atStart, atEnd)) return true;
        if (atEnd) return false;
      }
    } finally {
      closeSync(fd);
    }
  }

  /** `text` with the number masked, wherever it is in it. */
  mask(text: string): string {
    return text.replace(this.spelled, (spelling) => maskPhone(spelling.replace(/[^\d+]/g, '')));
  }
}
