import { closeSync, constants, openSync, readSync } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';
import { parse as createCsvParser } from 'csv-parse';
import { parse } from 'csv-parse/sync';
import { CONSENT, ConsentTally, parseConsentYes, type ConsentFacts } from './consent.ts';
import { translate, type Translator } from './i18n/index.ts';
import { normalizePhone } from './phone.ts';
import { cellText, isBlankCell, type Cell, type RowKind, type SourceTable } from './table.ts';
import { terminalSafe, type PhoneNumber } from './types.ts';
import { UserError } from './user-error.ts';

/** One unique input value: a valid number (deduplicated by E.164) or an invalid raw cell. */
export interface InputEntry {
  /** Original cell value, kept verbatim for the report. */
  input: string;
  /** null when the value is not a valid phone number. */
  phone: PhoneNumber | null;
}

export interface ParsedInput {
  /** Unique entries in order of first appearance. */
  entries: InputEntry[];
  /** Header text, or "#<n>" (1-based) for a headerless file. */
  column: string;
  /** 1-based position of that column. */
  columnNumber: number;
  /** 1-based positions of the other columns that hold phone numbers or are titled so; empty when the caller named the column. */
  otherPhoneColumns: number[];
  /** The detected column's title names somebody else than the customer (staff, a relative, ...); false when the caller named it. */
  someoneElse: boolean;
  hasHeader: boolean;
  /** Data rows read, before deduplication. */
  rows: number;
  /** Rows dropped because the same E.164 (or the same invalid text) appeared earlier. */
  duplicates: number;
  /** Title of every column as written in the file, '' for each column of a headerless one: what `column` can name. */
  titles: string[];
  /** Data rows by what they are; they add up to `rows`. */
  kinds: Record<Exclude<RowKind, 'other'>, number>;
  /** Phone cells a workbook stores as numbers, which have no leading 0; always 0 for a CSV. */
  numberCells: number;
  /** The sheet these rows come from, with its 1-based position; absent for a CSV. */
  sheet?: { index: number; name: string };
  /** Present when a consent column was named. */
  consent?: ConsentFacts;
  /**
   * Numbers (E.164) nobody clearly agreed to have looked up, or for which one row says no: never looked up, shown or
   * counted, whatever answers are stored. Present when a consent column was named.
   */
  withheld?: ReadonlySet<string>;
  /** Present when the caller asked for the original rows. */
  table?: SourceTable;
}

/** The numbers that may be looked up. */
export function numbersToCheck(input: Pick<ParsedInput, 'entries' | 'withheld'>): PhoneNumber[] {
  return input.entries.flatMap(({ phone }) => (phone === null || input.withheld?.has(phone.e164) === true ? [] : [phone]));
}

type PhoneColumnProblem = 'errColumnMissing' | 'errColumnNone' | 'errColumnUndecided';

const everyColumn = (titles: readonly string[]): number[] => titles.map((_, index) => index + 1);

/** No phone column was found, or the wanted one does not exist; `titles` lets the caller offer the columns there are. */
export class PhoneColumnError extends UserError<PhoneColumnProblem> {
  readonly titles: string[];
  /** 1-based columns between which only a person can decide; empty when none was found at all. */
  readonly choices: number[];
  constructor(key: PhoneColumnProblem, message: string, titles: string[], choices: number[] = []) {
    super(key, [{ list: describeColumnNumbers(titles, choices.length > 0 ? choices : everyColumn(titles)) }], { message });
    this.name = 'PhoneColumnError';
    this.titles = titles;
    this.choices = choices;
  }
}

export interface ParseOptions {
  /** Header name (case-insensitive) or 1-based column index. Auto-detected when omitted. */
  column?: string | undefined;
  defaultRegion: string;
  /** Title or 1-based index of the column that says who agreed. Without one, nobody is left out. */
  consentColumn?: string | undefined;
  /** Further answers in that column that count as a yes: the text of `--consent-yes`. */
  consentYes?: string | undefined;
  /** Keep every original row, for a result that repeats them. */
  table?: boolean | undefined;
}

/** Title words for a phone number, on lower-cased, accent-stripped text (see `titleHint` for the "ĐT" / "DĐ" abbreviations). */
const PHONE_WORD =
  '(?:mobile phone|cell phone|phone|mobile|telephone|tel|cellphone|cell|msisdn|gsm|sdt|sodt|so dt|so dd|dtdd|dien thoai di dong|dien thoai|di dong|phonenumber|phoneno|mobilenumber|mobileno|sodienthoai|dienthoai|didong|handphone|hp|telepon|telp|telefon|ponsel)';
/** A phone title with nothing more to it, once the words for "customer" are taken out: the column this tool is for. */
const PLAIN_PHONE = new RegExp(`^(?:so |no |nomor |nombor )?${PHONE_WORD}(?: no| number)?(?: 1)?$`);
const ANY_PHONE = new RegExp(`\\b${PHONE_WORD}\\b`);
const CUSTOMER = /\b(?:(?:cua )?(?:khach hang|khach|kh)|customer s|customers?|clients?|pelanggan)\b/g;
const PLAIN_CONTACT = /^(?:so )?(?:lien he|lien lac|contact)(?: no| number)?$/;
/** Weak hints: "contact" is often a name, and an app's column often says yes or no. */
const WEAK_HINT = /\b(?:lien he|lien lac|contact|zalo|whatsapp|viber|threema|matrix)\b/;
/** Words that make it the number of somebody else than the customer, who may never have agreed to be looked up. */
const SOMEONE_ELSE =
  /\b(?:gioi thieu|cua hang|nhan vien|nv|nguoi nhan|nguoi than|nguoi ban|bao lanh|khan|khan cap|tu van|phu trach|quan ly|dai ly|chi nhanh|cong tac vien|ctv|giao hang|cskh|hotline|sales?|reps?|representative|store|shop|refer(?:rer|ral|red|ee|ence)|ref|emergency|guarantor|staff|employee|agent|manager|receiver|recipient|branch|dealer|seller|supplier|relative|spouse|next of kin|support|customer service|shipper|toko|karyawan|darurat|penerima|penjamin|kedai|pekerja|kecemasan|vo|chong|bo|me|cha|ba|con|phu huynh|giam ho|gia dinh|hang xom|ban be|dong nghiep|doi tac|tai xe|lai xe|parents?|mother|father|mom|dad|wife|husband|son|daughter|child|children|brother|sister|family|friend|neighbou?r|colleague|guardian|partner|driver|courier|carrier|vendor|contractor|teacher|doctor|istri|isteri|suami|orang tua|ibu bapa|wali|sopir|supir|pengemudi|pemandu|mitra)\b/;

/** How promising a title is: a lower `rank` is better. `phone`: it names a phone number outright. `other`: somebody else's. */
export interface TitleHint {
  rank: number;
  phone: boolean;
  other: boolean;
}

/** Rows sampled when guessing the phone column from content. */
const SAMPLE_ROWS = 200;

function normalizeHeader(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** `CustomerPhone` and `SĐT1` as separate words. A lone first letter (`iPhone`) and the name `WhatsApp` stay whole. */
function splitWords(title: string): string {
  return title
    .normalize('NFC')
    .replace(/(?<=\p{L}\p{Ll})(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})/gu, ' ')
    .replace(/(?<=\p{L})(?=\p{Nd})|(?<=\p{Nd})(?=\p{L})/gu, ' ')
    .replace(/whats app/gi, 'WhatsApp');
}

export function titleHint(title: string): TitleHint | undefined {
  // "ĐT" is "điện thoại" and "DĐ" is "di động", but without the bar both abbreviate other words too: expand them first.
  const expanded = splitWords(title)
    .replace(/(?<!\p{L})đt(?!\p{L})/giu, 'dien thoai')
    .replace(/(?<!\p{L})dđ(?!\p{L})/giu, 'di dong');
  const text = normalizeHeader(expanded);
  const phone = ANY_PHONE.test(text);
  if (!phone && !WEAK_HINT.test(text)) return undefined;
  if (SOMEONE_ELSE.test(text)) return { rank: 4, phone, other: true };
  if (PLAIN_PHONE.test(text.replace(CUSTOMER, ' ').replace(/ +/g, ' ').trim())) return { rank: 0, phone, other: false };
  if (PLAIN_CONTACT.test(text)) return { rank: 1, phone, other: false };
  return { rank: phone ? 2 : 3, phone, other: false };
}

/** Excel's own first line naming the separator (`sep=;`): an instruction, not a row of the table. */
const SEPARATOR_LINE = /^\uFEFF?"?sep=([^\r\n"])"?[;,\t ]*(?:\r\n|\r|\n|$)/i;

/** The table text and its delimiter: the one a `sep=` line names (the line is dropped), else a sniffed one. */
function splitSeparatorLine(text: string): { text: string; delimiter: string } {
  const line = SEPARATOR_LINE.exec(text);
  if (line === null) return { text, delimiter: sniffDelimiter(text) };
  return { text: text.slice(line[0].length), delimiter: line[1] as string };
}

/** Non-empty lines examined when the first line alone cannot decide the delimiter. */
const SNIFF_LINES = 20;
const DELIMITERS = [',', ';', '\t'] as const;
const DELIMITER_NAMES: Record<string, string> = { ',': 'comma', ';': 'semicolon', '\t': 'tab' };

/**
 * Pick the delimiter that occurs most (outside quotes) on the first non-empty line. When two
 * delimiters tie there (e.g. `Phone;Name,Note` or `0912345678,0987654321;x`), the first line
 * cannot decide: choose the candidate whose first-line count repeats on most of the following
 * non-empty lines (a real delimiter is as frequent on every row). If the rows cannot separate
 * them either, refuse with a re-save instruction rather than guess a column layout, which would
 * turn a customer file into an all-invalid run.
 */
function sniffDelimiter(text: string): string {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r\n|\r|\n/)
    .filter((l) => l.trim() !== '')
    .slice(0, SNIFF_LINES)
    .map((l) => l.replace(/"[^"]*"/g, ''));
  const first = lines[0] ?? '';
  const count = (line: string, delimiter: string) => line.split(delimiter).length - 1;
  let bestCount = 0;
  for (const delimiter of DELIMITERS) bestCount = Math.max(bestCount, count(first, delimiter));
  if (bestCount === 0) return ',';
  const tied = DELIMITERS.filter((delimiter) => count(first, delimiter) === bestCount);
  const [only, ...rivals] = tied;
  if (only === undefined) return ',';
  if (rivals.length === 0) return only;
  const agreeing = (delimiter: string) => lines.filter((line) => count(line, delimiter) === bestCount).length;
  const scored = tied.map((delimiter) => ({ delimiter, score: agreeing(delimiter) })).sort((a, b) => b.score - a.score);
  const top = scored[0];
  const next = scored[1];
  if (top !== undefined && next !== undefined && top.score > next.score) return top.delimiter;
  throw new UserError('errListFormat', [], {
    message:
      `Cannot tell how the columns are separated: the first line has the same number of ` +
      `${tied.map((delimiter) => DELIMITER_NAMES[delimiter]).join(' and ')} separators, and the other rows do not settle it. ` +
      'Re-save the file as "CSV UTF-8 (Comma delimited)" with only the phone column or with clean column titles, then try again.',
  });
}

/** The phone number in a cell; a date or a tick box is none, whatever digits it is written with. */
export function phoneOf(cell: Cell | undefined, defaultRegion: string): PhoneNumber | null {
  return typeof cell === 'string' || typeof cell === 'number' ? normalizePhone(String(cell), defaultRegion) : null;
}

/** Digits and phone punctuation only, 7+ digits: a customer entry (maybe invalid), not a column title. */
export function looksLikePhone(cell: Cell | undefined): boolean {
  if (typeof cell !== 'string' && typeof cell !== 'number') return false;
  const text = String(cell).trim();
  return /^\+?[\d\s().-]+$/.test(text) && text.replace(/\D/g, '').length >= 7 && !DATE_SHAPED.test(text);
}

/** Per column, how many cells of the sampled rows parse as valid phones (absent = none). */
function countPhones(rows: Cell[][], defaultRegion: string): number[] {
  const counts: number[] = [];
  for (const row of rows.slice(0, SAMPLE_ROWS)) {
    row.forEach((cell, index) => {
      if (phoneOf(cell, defaultRegion) !== null) counts[index] = (counts[index] ?? 0) + 1;
    });
  }
  return counts;
}

/** Index of the highest score above zero (the first one on a tie), or -1. */
function bestIndex(scores: number[]): number {
  let best = -1;
  let bestScore = 0;
  scores.forEach((score, index) => {
    if (score > bestScore) {
      best = index;
      bestScore = score;
    }
  });
  return best;
}

/** A column with fewer valid cells than one row in this many holds something else (blanks, yes/no, codes). */
const MIN_FILLED = 10;

/** Columns (0-based, in file order) that hold phone numbers in the sampled rows, whatever their title. */
function filledColumns(counts: number[], rows: number): number[] {
  return counts.flatMap((count, index) => (count > 0 && count * MIN_FILLED >= rows ? [index] : []));
}

interface ColumnChoice {
  /** 0-based; -1 when no column can be the phone column. */
  index: number;
  /** Other columns with phone numbers, or titled so. */
  others: number[];
  someoneElse: boolean;
  /** Columns between which only a person can decide; the choice above then does not count. */
  ambiguous: number[];
}

/**
 * The phone column of a file with a title row. The title decides and the cells only choose within one title class: a
 * customer column that is nearly empty, or empty in the sampled rows, must never lose to a full one with the numbers of
 * relatives or staff, because that looks up people who did not agree to it. A column titled as a phone number therefore
 * stays the answer even without a valid cell (its bad cells must be reported); a "contact" or app column has to hold
 * numbers. Somebody else's column is used only when no other title fits - and not even then when an unmarked column is
 * full of numbers too, which may well be the customers. Without any promising title the cells alone decide.
 */
function choosePhoneColumn(titles: string[], sample: Cell[][], counts: number[]): ColumnChoice {
  const filled = new Set(filledColumns(counts, sample.length));
  const hints = titles.map(titleHint);
  const holds = (index: number): boolean => (counts[index] ?? 0) > 0;
  const hinted = hints.flatMap((hint, index) => (hint === undefined ? [] : [{ index, ...hint }])).sort((a, b) => a.rank - b.rank || a.index - b.index);
  const own = hinted.filter((column) => !column.other);
  const leader = own.find((column) => column.phone || filled.has(column.index)) ?? own.find((column) => holds(column.index)) ?? hinted.find((column) => column.other);
  const peers = hinted.filter((column) => column.rank === leader?.rank);
  const best = leader === undefined ? undefined : (peers.find((column) => filled.has(column.index)) ?? peers.find((column) => holds(column.index)) ?? leader);
  const index = best?.index ?? bestIndex(counts);
  const someoneElse = best?.other === true;

  const others = titles.flatMap((_, column) => {
    if (column === index) return [];
    // A titled column counts even when nearly empty, or empty so far; one that holds other things ("Phone type") does not.
    const empty = sample.every((row) => isBlankCell(row[column]));
    const titled = hints[column]?.rank === 0 || (hints[column] !== undefined && holds(column)) || (hints[column]?.phone === true && empty);
    return titled || filled.has(column) ? [column] : [];
  });
  const unmarked = titles.flatMap((_, column) => (hints[column] === undefined && holds(column) && (counts[column] ?? 0) * 2 >= sample.length ? [column] : []));
  const ambiguous = someoneElse && unmarked.length > 0 ? [index, ...unmarked].sort((a, b) => a - b) : [];
  return { index, others, someoneElse, ambiguous };
}

/** Digits and separators shaped like a calendar date (`2026-10-01`, `01/10/2026`): a common column title in exports. */
const DATE_SHAPED = /^(?:(?:19|20)\d{2}[-./ ]\d{1,2}[-./ ]\d{1,2}|\d{1,2}[-./ ]\d{1,2}[-./ ](?:19|20)\d{2})$/;

/** Columns shown in an error message; a binary file or a huge cell must not flood or garble the terminal. */
const MAX_DESCRIBED_COLUMNS = 12;
const MAX_DESCRIBED_CELL = 40;
/** A cell with this many digits (any script) could be a phone number or other customer data: never echoed. */
const MASKED_DIGIT_COUNT = 5;

/**
 * A customer-controlled string (a column title) made safe to print: terminalSafe (escape sequences,
 * control and bidi characters removed, capped), and digit-heavy text hidden because it may be customer
 * data when the first row is not a header.
 */
export function safeLabel(text: string): string {
  // Escape sequences first: their parameters ("[2K") are digits that are not customer data.
  const clean = terminalSafe(text, Number.POSITIVE_INFINITY);
  if ((clean.match(/\p{Nd}/gu)?.length ?? 0) >= MASKED_DIGIT_COUNT) return '*****';
  return terminalSafe(clean, MAX_DESCRIBED_CELL);
}

/** What was found in the consent column, a line each. */
export function describeConsent({ title, column, rows, unclear, unclearKinds, conflicts }: ConsentFacts, tr: Translator): string[] {
  const lines = [tr('consentRead', { column: title === '' ? `#${column}` : safeLabel(title), ...rows })];
  if (unclearKinds > 0) {
    const list = unclear.slice(0, 5).map(({ text }) => `"${safeLabel(text)}"`);
    lines.push(tr('consentUnclear', { list: `${list.join(', ')}${unclearKinds > list.length ? ', ...' : ''}` }));
  }
  if (conflicts > 0) lines.push(tr('consentConflicts', { count: conflicts }));
  return lines;
}

/** `2 "Store phone", 3 "Referrer phone"`: columns by the number that selects them; '' for none. */
export function describeColumnNumbers(titles: readonly string[], columns: readonly number[]): string {
  const label = (column: number): string => {
    const title = safeLabel(titles[column - 1] ?? '');
    return title === '' ? `#${column}` : `${column} "${title}"`;
  };
  const shown = columns.slice(0, MAX_DESCRIBED_COLUMNS).map(label);
  if (columns.length > MAX_DESCRIBED_COLUMNS) shown.push('...');
  return shown.join(', ');
}

function describeColumns(header: string[]): string {
  const shown = header.slice(0, MAX_DESCRIBED_COLUMNS).map((cell, i) => `${i + 1}:"${safeLabel(cell)}"`);
  if (header.length > MAX_DESCRIBED_COLUMNS) shown.push(`... (${header.length - MAX_DESCRIBED_COLUMNS} more)`);
  return shown.join(', ');
}

/**
 * Turns parsed CSV records into the deduplicated entry list. Records arrive one at a time (the
 * whole-file parser feeds the same builder), so a file never needs all its rows in memory: the
 * first row plus at most SAMPLE_ROWS more are held until the phone column is known, after that a
 * record is reduced to one entry and dropped.
 */
export class PhoneColumnBuilder {
  private readonly wanted: string | undefined;
  private readonly defaultRegion: string;
  private readonly wantedConsent: string | undefined;
  private readonly consent: ConsentTally | undefined;
  private consentCol = -1;
  private buffered: Cell[][] = [];
  private firstRow: string[] | undefined;
  private col = -1;
  private others: number[] = [];
  private someoneElse = false;
  private hasHeader = false;
  private decided = false;
  private atEnd = false;
  /** `--column <index>` validity needs the widest row in the file, so its failure waits for EOF. */
  private numericWanted: { text: string; value: number } | undefined;
  /** An error the batch parse would report; held so the empty-file check keeps its precedence. */
  private pendingError: Error | undefined;
  private sawCell = false;
  private maxWidth = 0;
  private rows = 0;
  /** Phone number, or `invalid:` and the text, to its index in `entries`. */
  private readonly seen = new Map<string, number>();
  private readonly entries: InputEntry[] = [];
  private duplicates = 0;
  private numberCells = 0;
  /** Per data row: its entry, and what its consent cell says. */
  private readonly entryOf: number[] = [];
  private readonly consentOf: number[] = [];

  constructor(options: ParseOptions) {
    const wanted = options.column?.trim();
    this.wanted = wanted === '' ? undefined : wanted;
    this.defaultRegion = options.defaultRegion;
    const consent = options.consentColumn?.trim();
    this.wantedConsent = consent === '' ? undefined : consent;
    if (this.wantedConsent !== undefined) this.consent = new ConsentTally(parseConsentYes(options.consentYes));
  }

  add(record: Cell[]): void {
    this.firstRow ??= record.map(cellText);
    this.maxWidth = Math.max(this.maxWidth, record.length);
    if (!this.sawCell && !record.every(isBlankCell)) this.sawCell = true;
    if (this.pendingError !== undefined) return;
    if (this.decided) {
      this.consume(record);
      return;
    }
    this.buffered.push(record);
    this.tryDecide();
  }

  /** Resolve the phone column as soon as the buffered records allow it; later rows stream through. */
  private tryDecide(): void {
    const cells = this.buffered[0];
    const first = this.firstRow;
    if (cells === undefined || first === undefined) return;
    const wanted = this.wanted;
    if (wanted !== undefined) {
      const byName = first.findIndex((h) => h.trim().toLowerCase() === wanted.toLowerCase());
      if (byName >= 0) {
        this.col = byName;
        this.hasHeader = true;
        this.decideDone();
        return;
      }
      if (/^\d+$/.test(wanted) && Number(wanted) >= 1) {
        this.col = Number(wanted) - 1;
        this.numericWanted = { text: wanted, value: Number(wanted) };
        this.hasHeader = phoneOf(cells[this.col], this.defaultRegion) === null && !looksLikePhone(cells[this.col]);
        this.decideDone();
        return;
      }
      this.pendingError = new PhoneColumnError('errColumnMissing', `Column "${wanted}" not found. Columns: ${describeColumns(first)}`, first);
      return;
    }
    // Digits that are no valid number do not make a row of titles data when another cell is titled "phone".
    const titled = first.some((cell) => titleHint(cell)?.phone === true);
    if (cells.some((cell) => phoneOf(cell, this.defaultRegion) !== null) || (!titled && cells.some(looksLikePhone))) {
      // The cells of the first SAMPLE_ROWS rows decide; wait until that many are seen or the file ends.
      if (!this.atEnd && this.buffered.length < SAMPLE_ROWS) return;
      this.hasHeader = false;
      const counts = countPhones(this.buffered, this.defaultRegion);
      this.col = bestIndex(counts);
      if (this.col < 0) this.col = cells.findIndex(looksLikePhone);
      this.others = filledColumns(counts, Math.min(this.buffered.length, SAMPLE_ROWS)).filter((index) => index !== this.col);
      this.decideDone();
      return;
    }
    // The choice samples the first SAMPLE_ROWS data rows: the header row plus that many buffered.
    if (!this.atEnd && this.buffered.length < SAMPLE_ROWS + 1) return;
    this.hasHeader = true;
    const sample = this.buffered.slice(1, SAMPLE_ROWS + 1);
    const counts = countPhones(sample, this.defaultRegion);
    const choice = choosePhoneColumn(first, sample, counts);
    this.col = choice.index;
    this.others = choice.others;
    this.someoneElse = choice.someoneElse;
    if (choice.ambiguous.length > 0) {
      const columns = choice.ambiguous.map((index) => index + 1);
      this.pendingError = new PhoneColumnError(
        'errColumnUndecided',
        `Cannot tell which column holds the numbers of the people to check: the one titled as a phone number looks like somebody else's, ` +
          `and another column holds phone numbers too: ${describeColumnNumbers(first, columns)}. Name the right one with --column <number>.`,
        first,
        columns,
      );
      return;
    }
    if (this.col < 0) {
      this.pendingError = new PhoneColumnError(
        'errColumnNone',
        `Cannot find a phone column. Name its header "phone" (or use --column). Columns: ${describeColumns(first)}`,
        first,
      );
      return;
    }
    this.decideDone();
  }

  /** The buffered records are reclassified now that the column (and header) is known. */
  private decideDone(): void {
    const buffered = this.buffered;
    this.buffered = [];
    this.pendingError = this.findConsentColumn();
    if (this.pendingError !== undefined) return;
    this.decided = true;
    for (let i = this.hasHeader ? 1 : 0; i < buffered.length; i += 1) this.consume(buffered[i] as Cell[]);
  }

  /** Never guessed: a wrong column would look up people who did not agree. */
  private findConsentColumn(): Error | undefined {
    const wanted = this.wantedConsent;
    if (wanted === undefined) return undefined;
    const titles = this.firstRow ?? [];
    this.consentCol = this.hasHeader ? titles.findIndex((title) => title.trim().toLowerCase() === wanted.toLowerCase()) : -1;
    if (this.consentCol < 0 && /^[1-9]\d*$/.test(wanted)) this.consentCol = Number(wanted) - 1;
    if (this.consentCol < 0) return this.noConsentColumn(wanted);
    return this.consentCol === this.col ? new UserError('consentSameColumn', []) : undefined;
  }

  private noConsentColumn(wanted: string): Error {
    const titles = this.firstRow ?? [];
    const name = safeLabel(wanted);
    return new UserError('consentColumnMissing', [{ name, list: describeColumnNumbers(titles, everyColumn(titles)) }], {
      message: translate('en', 'consentColumnMissing', { name, list: describeColumns(titles) }),
    });
  }

  private consume(record: Cell[]): void {
    this.rows += 1;
    const cell = record[this.col];
    const input = cellText(cell);
    const phone = phoneOf(cell, this.defaultRegion);
    if (typeof cell === 'number' && phone !== null) this.numberCells += 1;
    const key = phone ? phone.e164 : `invalid:${input.trim()}`;
    let entry = this.seen.get(key);
    if (entry === undefined) {
      entry = this.entries.push({ input, phone }) - 1;
      this.seen.set(key, entry);
    } else this.duplicates += 1;
    this.entryOf.push(entry);
    if (this.consent !== undefined) this.consentOf.push(this.consent.add(entry, record[this.consentCol]));
  }

  /** Each row is one thing only, decided in this order: invalid, without consent, a number seen before, a number to check. */
  private countKinds(): ParsedInput['kinds'] {
    const kinds = { check: 0, duplicate: 0, invalid: 0, no_consent: 0 };
    const counted = new Uint8Array(this.entries.length);
    this.entryOf.forEach((entry, row) => {
      if (this.entries[entry]?.phone === null) kinds.invalid += 1;
      else if (this.consent !== undefined && (this.consentOf[row] !== CONSENT.yes || !this.consent.allows(entry))) kinds.no_consent += 1;
      else if (counted[entry] === 1) kinds.duplicate += 1;
      else {
        counted[entry] = 1;
        kinds.check += 1;
      }
    });
    return kinds;
  }

  /** The original rows with what was found in them. `rows` holds every row of the file, `dataRows` the index of each one given to `add`. */
  table(format: SourceTable['format'], rows: Cell[][], dataRows?: readonly number[]): SourceTable {
    const entryOf = new Int32Array(rows.length).fill(-1);
    const consentOf = this.consent === undefined ? undefined : new Uint8Array(rows.length);
    const skipped = this.hasHeader ? 1 : 0;
    this.entryOf.forEach((entry, n) => {
      const row = dataRows === undefined ? n + skipped : (dataRows[n + skipped] as number);
      entryOf[row] = entry;
      if (consentOf !== undefined) consentOf[row] = this.consentOf[n] as number;
    });
    return {
      format,
      rows,
      headerIndex: this.hasHeader ? (dataRows?.[0] ?? 0) : -1,
      width: this.maxWidth,
      phoneColumn: this.col,
      columnFormats: [],
      entryOf,
      ...(consentOf === undefined ? {} : { consentOf }),
    };
  }

  /** End of input: the empty-file check runs first, then the deferred `--column <index>` width check. */
  finish(): ParsedInput {
    this.atEnd = true;
    if (!this.decided && this.pendingError === undefined) this.tryDecide();
    if (!this.sawCell) throw new UserError('errListEmpty', [], { message: 'CSV file is empty' });
    if (this.pendingError !== undefined) throw this.pendingError;
    if (this.numericWanted !== undefined && this.numericWanted.value > this.maxWidth) {
      const first = this.firstRow as string[];
      throw new PhoneColumnError('errColumnMissing', `Column "${this.numericWanted.text}" not found. Columns: ${describeColumns(first)}`, first);
    }
    if (this.consentCol >= this.maxWidth) throw this.noConsentColumn(this.wantedConsent ?? '');
    const { consent } = this;
    return {
      entries: this.entries,
      column: this.hasHeader ? (this.firstRow?.[this.col] ?? '').trim() : `#${this.col + 1}`,
      columnNumber: this.col + 1,
      otherPhoneColumns: this.others.map((index) => index + 1),
      someoneElse: this.someoneElse,
      hasHeader: this.hasHeader,
      rows: this.rows,
      duplicates: this.duplicates,
      titles: this.hasHeader ? (this.firstRow ?? []) : Array.from({ length: this.maxWidth }, () => ''),
      kinds: this.countKinds(),
      numberCells: this.numberCells,
      ...(consent === undefined
        ? {}
        : {
            consent: consent.facts(this.consentCol + 1, this.hasHeader ? (this.firstRow?.[this.consentCol] ?? '').trim() : ''),
            withheld: new Set(this.entries.flatMap(({ phone }, entry) => (phone === null || consent.allows(entry) ? [] : [phone.e164]))),
          }),
    };
  }
}

/** Parse CSV text, locate the phone column, normalize to E.164 and deduplicate. */
export function parsePhoneCsv(text: string, options: ParseOptions): ParsedInput {
  let rows: string[][];
  try {
    const table = splitSeparatorLine(text);
    rows = parse(table.text, {
      bom: true,
      delimiter: table.delimiter,
      skip_empty_lines: true,
      relax_column_count: true,
      relax_quotes: true,
    }) as string[][];
  } catch (error) {
    // csv-parse can quote the offending record in its message: keep escape sequences out of the terminal.
    throw new UserError('errListFormat', [], { message: `Cannot parse CSV: ${terminalSafe((error as Error).message, 500)}`, cause: error });
  }
  const builder = new PhoneColumnBuilder(options);
  for (const row of rows) builder.add(row);
  const input = builder.finish();
  if (options.table === true) input.table = builder.table('csv', rows);
  return input;
}

/**
 * Decode the bytes of a CSV file. Excel's "Unicode Text" export is UTF-16 (little endian) with a
 * byte order mark; everything else has to be UTF-8 (a UTF-8 BOM is dropped by the CSV parser). A
 * NUL byte never occurs in a text CSV: it means a binary file (an .xlsx workbook, a PDF) or UTF-16
 * without a byte order mark, and decoding it as UTF-8 would only produce garbage columns.
 */
export function decodeCsvBytes(bytes: Buffer, label = 'The file'): string {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return bytes.subarray(2).toString('utf16le');
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return Buffer.from(bytes.subarray(2)).swap16().toString('utf16le');
  if (bytes.includes(0)) {
    throw notText(label);
  }
  return orEncodingError(() => utf8Decoder().decode(bytes));
}

const utf8Decoder = (): TextDecoder => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/**
 * Bytes that are no UTF-8 are refused. Which older encoding they are cannot be told safely: Windows-1252, Windows-1258 and
 * others give nearly every byte a letter each, so a wrong guess would quietly put wrong names into the result.
 */
function orEncodingError(decode: () => string): string {
  try {
    return decode();
  } catch (error) {
    throw new UserError('listEncoding', [], { cause: error });
  }
}

const notText = (label: string): UserError =>
  new UserError('errListFormat', [], {
    message: `${label} is not a plain-text CSV (it contains binary data, e.g. an .xlsx workbook). In Excel use File > Save As > "CSV UTF-8 (Comma delimited)".`,
  });

/** Bytes pulled from the input file per `readSync`; records and sniff text stay bounded by it. */
const READ_CHUNK = 256 * 1024;

/** csv-parse exposes its incremental record engine as `parser.api.parse`; it is not in the type surface. */
interface CsvParserEngine {
  api: {
    parse: (chunk: Buffer | undefined, end: boolean, push: (record: string[]) => void, close: () => void) => Error | undefined;
  };
}

/** True once the sniffed text holds every line `sniffDelimiter` can look at: the 21st line break ends it. */
function sniffDelimiterReady(text: string): boolean {
  return (text.match(/\r\n|\r|\n/g)?.length ?? 0) > SNIFF_LINES;
}

function newParser(delim: string): CsvParserEngine {
  return createCsvParser({
    bom: true,
    delimiter: delim,
    skip_empty_lines: true,
    relax_column_count: true,
    relax_quotes: true,
  }) as unknown as CsvParserEngine;
}

/**
 * Read a CSV file without holding its bytes or rows: the file is pulled in fixed chunks, decoded
 * incrementally (the UTF-16 byte-order marks of `decodeCsvBytes` are handled the same way), and
 * csv-parse's record engine is fed each chunk so records reach the column builder one at a time.
 */
export function readPhoneCsv(path: string, options: ParseOptions): ParsedInput {
  const describe = (error: unknown): Error => {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') return new UserError('fileNotFound', [{ path }], { message: `File not found: ${path}`, cause: error });
    if (code === 'EISDIR') return new UserError('notAFile', [{ path }], { message: `${path} is a folder, not a CSV file`, cause: error });
    if (code === 'EBUSY') return new UserError('errFileBusy', [{ path }], { message: `Cannot read ${path}: another program has it open`, cause: error });
    return new UserError('errListUnreadable', [{ path }], { message: `Cannot read ${path}: ${(error as Error).message}`, cause: error });
  };
  let fd: number;
  try {
    fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  } catch (error) {
    throw describe(error);
  }
  const builder = new PhoneColumnBuilder(options);
  const rows: string[][] | undefined = options.table === true ? [] : undefined;
  const add = (record: string[]): void => {
    rows?.push(record);
    builder.add(record);
  };
  // Set at the first chunk, once the byte-order mark (or its absence) names the encoding.
  let utf16: 'le' | 'be' | undefined;
  let started = false;
  const utf8 = utf8Decoder();
  const utf16Decoder = new StringDecoder('utf16le');
  // Leftover odd byte of a UTF-16 stream carried into the next chunk; a UTF-16 unit is two bytes.
  let carry = Buffer.alloc(0);
  // Decoded text waiting for the delimiter sniff; cleared as soon as the parser takes over.
  let sniffed = '';
  let parser: CsvParserEngine | undefined;
  /** Errors come back from the engine instead of being thrown; the wording is the batch parser's. */
  const feed = (chunk: Buffer | undefined, end: boolean): void => {
    const error = parser?.api.parse(chunk, end, add, () => {});
    if (error !== undefined) throw new UserError('errListFormat', [], { message: `Cannot parse CSV: ${terminalSafe(error.message, 500)}`, cause: error });
  };
  try {
    for (;;) {
      const buf = Buffer.allocUnsafe(READ_CHUNK);
      let bytesRead: number;
      try {
        bytesRead = readSync(fd, buf, 0, READ_CHUNK, null);
      } catch (error) {
        throw describe(error);
      }
      const eof = bytesRead === 0;
      let chunk = buf.subarray(0, bytesRead);
      if (!started) {
        started = true;
        // First chunk (or an empty file): name the encoding the way decodeCsvBytes does.
        if (chunk.length >= 2 && chunk[0] === 0xff && chunk[1] === 0xfe) utf16 = 'le';
        else if (chunk.length >= 2 && chunk[0] === 0xfe && chunk[1] === 0xff) utf16 = 'be';
        chunk = chunk.subarray(utf16 === undefined ? 0 : 2);
      }
      let text: string;
      if (utf16 === undefined) {
        // A NUL byte never occurs in a text CSV: it means a binary file (an .xlsx workbook, a PDF)
        // or UTF-16 without a byte order mark, and decoding it as UTF-8 would produce garbage.
        if (chunk.includes(0)) throw notText(path);
        // At the end nothing may be left of a character.
        text = orEncodingError(() => (eof ? utf8.decode() : utf8.decode(chunk, { stream: true })));
      } else {
        const pair = Buffer.concat([carry, chunk]);
        const even = pair.length - (pair.length % 2);
        // `pair` is fresh per chunk; keep the odd tail byte for the next pair (BE is swapped into LE).
        carry = Buffer.from(pair.subarray(even));
        text = utf16Decoder.write(utf16 === 'be' ? Buffer.from(pair.subarray(0, even)).swap16() : pair.subarray(0, even));
      }
      if (parser === undefined) {
        sniffed += text;
        if (sniffDelimiterReady(sniffed) || eof) {
          const table = splitSeparatorLine(sniffed);
          parser = newParser(table.delimiter);
          feed(Buffer.from(table.text, 'utf8'), false);
          sniffed = '';
        }
      } else {
        feed(Buffer.from(text, 'utf8'), false);
      }
      if (eof) break;
    }
    // Flush the odd byte of a truncated UTF-16 stream, then the parser's end-of-input state; records reach the builder all along.
    const tail = utf16 === undefined ? '' : utf16Decoder.end(carry);
    if (tail !== '') feed(Buffer.from(tail, 'utf8'), false);
    feed(undefined, true);
  } finally {
    closeSync(fd);
  }
  const input = builder.finish();
  if (rows !== undefined) input.table = builder.table('csv', rows);
  return input;
}
