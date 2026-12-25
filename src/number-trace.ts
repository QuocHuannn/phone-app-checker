import { closeSync, openSync, readSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { parseDigits, parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { normalizePhone } from './phone.ts';
import { maskPhone, type PhoneNumber } from './types.ts';

/** Loaded on first use, like in src/phone.ts: `--help` and friends must not pay for it. */
type Lib = { parseDigits: typeof parseDigits; parsePhoneNumberFromString: typeof parsePhoneNumberFromString };
let lib: Lib | undefined;
const lp = (): Lib => (lib ??= createRequire(import.meta.url)('libphonenumber-js/max') as Lib);

/**
 * What can stand between the digits of a number, any number of times: `0901 234 567`, `+84 (0)90-123.4567`. A pattern stays
 * fast with it as long as a digit comes before and after each one.
 */
const GAP = String.raw`[\s()._-]*`;
/** `normalizePhone` skips nearly everything between the digits of a number with its country code: `84,901,234,567`. */
const WIDE_GAP = String.raw`[^\d\p{L}#;*]*`;
/** It does so for numbers with at least this many digits. */
const WIDE_DIGITS = 8;
/** A longer row of separators is made short, so that a number cut in two by a chunk is seen whole in the next. */
const LONG_GAP = /[^\d\p{L}#;*+]{8,}/gu;
const shortGaps = (text: string): string => text.replace(LONG_GAP, (gap) => (/[^\s()._-]/.test(gap) ? ',' : ' '));

/** A national number this short is everywhere (years, prices, ids): it only counts together with its country code. */
const SHORT_NATIONAL = 7;

const CHUNK_BYTES = 1024 * 1024;
/** Longer than any spelling of a number with short gaps, and as far as the start of one is looked for. */
const OVERLAP = 256;
/** The last digits of a number: the same in every national way to write it. */
const LAST_DIGITS = 6;

/**
 * `text` with everything that `normalizePhone` takes for a digit or for a separator in its plain form: digits of other
 * scripts and full-width ones, no-break spaces, all dashes, slashes and brackets; invisible marks are dropped.
 */
function plainNumbers(text: string): string {
  // Most text is plain already, and an erasure reads whole files.
  if (!/[^\x20-\x2e\x30-\x5a\x5c\x5e-\x7d\n]/.test(text)) return text;
  return text
    .replace(/\p{Cf}/gu, '')
    .replace(/(?![0-9])\p{Nd}/gu, (digit) => lp().parseDigits(digit))
    .replace(/\uFF0B/g, '+')
    .replace(/[\p{Pd}\u2212\u30FC/\uFF0F~\u2053\u223C\uFF5E[\]\uFF3B\uFF3D\uFF08\uFF09\uFF0E]/gu, '-')
    .replace(/\s+/g, ' ');
}

/** Use the content of a file piece by piece. */
function withChunks<T>(path: string, use: (chunks: Iterable<Buffer>) => T): T {
  const fd = openSync(path, 'r');
  try {
    return use(
      (function* () {
        for (;;) {
          const buffer = Buffer.allocUnsafe(CHUNK_BYTES);
          const read = readSync(fd, buffer, 0, CHUNK_BYTES, null);
          if (read === 0) return;
          yield buffer.subarray(0, read);
        }
      })(),
    );
  } finally {
    closeSync(fd);
  }
}

function* mapped(chunks: Iterable<Buffer>, text: (chunk: Buffer) => string): Generator<string> {
  for (const chunk of chunks) yield text(chunk);
}

/** The text of a file in UTF-8, or in UTF-16 when its first bytes say so. A `TypeError` when it is neither. */
function* decoded(chunks: Iterable<Buffer>): Generator<string> {
  let decoder: TextDecoder | undefined;
  for (const chunk of chunks) {
    const mark = chunk.length < 2 ? 0 : chunk.readUInt16BE(0);
    decoder ??= new TextDecoder(mark === 0xfffe ? 'utf-16le' : mark === 0xfeff ? 'utf-16be' : 'utf-8', { fatal: true });
    const text = decoder.decode(chunk, { stream: true });
    // Zero bytes: a binary file, or UTF-16 that does not say so.
    if (text.includes('\0')) throw new TypeError('not a text file');
    yield text;
  }
  yield decoder?.decode() ?? '';
}

/** Finds one person's number in the ways it can be written: with and without country code, spaced, or masked as in logs. */
export class NumberTrace {
  readonly masked: string;
  private readonly spelled: RegExp;
  private readonly ending: RegExp | undefined;
  private readonly phone: PhoneNumber;
  private readonly masks: readonly string[];

  constructor(phone: PhoneNumber) {
    this.phone = phone;
    this.masked = maskPhone(phone.e164);
    const parsed = lp().parsePhoneNumberFromString(phone.e164);
    const national = parsed?.nationalNumber ?? phone.e164.slice(1);
    const code = parsed?.countryCallingCode ?? '';
    // The digits before the national number must be a prefix it is really written with. Any other digit there makes
    // it somebody else's number: +1 990 123 4567 ends in the digits of +84 90 123 4567.
    const digits = [...code].join(GAP);
    const withCode = String.raw`(?:(?:\+|0${GAP}0|0${GAP}1${GAP}1)${GAP})?${digits}${GAP}(?:0${GAP})?`;
    const isShort = national.length < SHORT_NATIONAL;
    const prefix = isShort ? withCode : `(?:${withCode}|[08]${GAP})?`;
    const wide = code.length + national.length < WIDE_DIGITS ? '' : `|${[...code, ...national].join(WIDE_GAP)}`;
    this.spelled = new RegExp(String.raw`(?<!\d)(?:${prefix}${[...national].join(GAP)}${wide})(?!\d)`, 'gu');
    this.ending = isShort || phone.country === '' ? undefined : new RegExp(String.raw`${[...national.slice(-LAST_DIGITS)].join(GAP)}(?!\d)`, 'gu');
    this.masks = [`+${code}${national}`, `00${code}${national}`, `${code}${national}`, `0${national}`, national].map((spelling) => maskPhone(spelling));
  }

  /** Whether `text`, a piece of something longer unless told otherwise, holds the number. */
  private found(text: string, atStart = true, atEnd = true): boolean {
    for (const [start, end] of this.places(text)) {
      // A digit beyond the edge of the piece would make it another number; the next piece shows this place whole.
      if ((start > 0 || atStart) && (end < text.length || atEnd)) return true;
    }
    return false;
  }

  /** Where the number is in `text`, from and to. */
  private *places(text: string): Generator<[start: number, end: number]> {
    for (const { index, 0: spelling } of text.matchAll(this.spelled)) yield [index, index + spelling.length];
    // Prefixes that only one country has, like 06 in Hungary, or a digit in the middle as in Argentina: the parser knows them.
    if (this.ending === undefined) return;
    for (const { index, 0: ending } of text.matchAll(this.ending)) {
      const end = index + ending.length;
      const from = Math.max(0, index - OVERLAP);
      const before = /[+\d\s()._-]*$/.exec(text.slice(from, index))?.[0].length ?? 0;
      for (let start = index - before; start < index; start += 1) {
        if (!/[+\d]/.test(text[start] as string) || (start > 0 && /[+\d]/.test(text[start - 1] as string))) continue;
        if (normalizePhone(text.slice(start, end), this.phone.country)?.e164 !== this.phone.e164) continue;
        yield [start, end];
        break;
      }
    }
  }

  inText(text: string): boolean {
    return this.found(plainNumbers(text));
  }

  /** Also true for the masked form. Some other numbers have the same mask: only for files that nobody misses. */
  inLog(text: string): boolean {
    return this.inText(text) || this.masks.some((mask) => text.includes(mask));
  }

  /** Whether the text that comes in these pieces holds the number, also where it is cut in two. */
  inPieces(pieces: Iterable<string>): boolean {
    let text = '';
    let atStart = true;
    for (const piece of pieces) {
      text = shortGaps(text + plainNumbers(piece));
      if (this.found(text, atStart, false)) return true;
      if (text.length <= OVERLAP) continue;
      text = text.slice(-OVERLAP);
      atStart = false;
    }
    return this.found(text, atStart, true);
  }

  /** Whether the bytes of a file, whatever its format, hold the number as text. Throws when it cannot be read. */
  inFile(path: string): boolean {
    const latin1 = (chunk: Buffer): string => chunk.toString('latin1');
    // Excel's "Unicode Text" is UTF-16: every ASCII character has a zero byte beside it.
    return withChunks(path, (chunks) => this.inPieces(mapped(chunks, latin1))) || withChunks(path, (chunks) => this.inPieces(mapped(chunks, (chunk) => latin1(chunk).replaceAll('\0', ''))));
  }

  /**
   * Whether a text file of the user holds the number, in any way `normalizePhone` would read it. `undefined`: it is not there
   * as plain text, but the file is no Unicode text, so it cannot be ruled out. Throws when it cannot be read.
   */
  inTextFile(path: string): boolean | undefined {
    try {
      return withChunks(path, (chunks) => this.inPieces(decoded(chunks)));
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      return this.inFile(path) || undefined;
    }
  }

  /** `text` with the number masked, wherever it is in it. */
  mask(text: string): string {
    // Only a text that spells the number in an unusual way is changed as a whole: a path keeps its slashes.
    const plain = plainNumbers(text);
    const found = [...this.places(text)];
    const foundPlain = [...this.places(plain)];
    const [source, places] = foundPlain.length > found.length ? [plain, foundPlain] : [text, found];
    let masked = '';
    let at = 0;
    for (const [start, end] of places.sort(([a], [b]) => a - b)) {
      if (end <= at) continue; // The same place, found in two ways.
      masked += source.slice(at, Math.max(at, start)) + maskPhone(source.slice(Math.max(at, start), end).replace(/[^\d+]/g, ''));
      at = end;
    }
    return masked + source.slice(at);
  }
}
