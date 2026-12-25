import { parse } from 'csv-parse/sync';
import { stringify } from 'csv-stringify/sync';
import type { Cell } from './table.ts';
import { UserError } from './user-error.ts';

/** What a consent cell says. */
export const CONSENT = { yes: 1, no: 2, empty: 3, unclear: 4 } as const;
export type Consent = (typeof CONSENT)[keyof typeof CONSENT];

/** Answers accepted in every language of the menu: the file does not know which one is chosen. All as `foldAnswer` writes them. */
const YES: ReadonlySet<string> = new Set([
  ...['co', 'c', 'x', 'v', '✓', '✔', '☑', '✅', 'ok', 'dong y', 'da dong y'],
  ...['y', 'yes', 'true', 'agree', 'agreed', 'consented', '1'],
]);
/** Each also counts as the first word of a longer answer: `không đồng ý` is a no, whatever follows. */
const NO = ['khong', 'k', 'ko', 'chua', 'tu choi', 'huy', 'rut', 'n', 'no', 'not', 'none', 'n/a', 'false', 'declined', 'withdrawn', '0', '-', '✗', '✘', '❌'];
const NO_ANSWER = new RegExp(`^(?:${NO.join('|')})(?![\\p{L}\\p{N}])`, 'u');
const DAY = '(?:0?[1-9]|[12]\\d|3[01])';
const MONTH = '(?:0?[1-9]|1[0-2])';
const YEAR = '(?:19|20)\\d{2}';
/** A date in the column is the day the person agreed. A CSV has it as text, and so do many workbooks. */
const DATE_TEXT = new RegExp(
  `^(?:${YEAR}([-./])${MONTH}\\1${DAY}|${DAY}([-./])${MONTH}\\2${YEAR}|${MONTH}([-./])${DAY}\\3${YEAR})(?:[ t]\\d{1,2}:\\d{2}(?::\\d{2}(?:\\.\\d+)?)?z?)?$`,
);

/** Lower case, without accents and extra blanks: how two answers are compared. */
export function foldAnswer(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .toLowerCase()
    .replaceAll('đ', 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Only a clear yes is a yes. A no is recognised by its first word, a yes only as the whole cell, so `có, đã rút` is unclear.
 * `accepted` holds the folded answers the user chose to count as a yes; they never turn a clear no around.
 */
export function readConsent(cell: Cell | undefined, accepted: ReadonlySet<string>): Consent {
  if (cell === null || cell === undefined) return CONSENT.empty;
  if (cell instanceof Date) return CONSENT.yes;
  if (typeof cell === 'boolean') return cell ? CONSENT.yes : CONSENT.no;
  const answer = foldAnswer(String(cell));
  if (answer === '') return CONSENT.empty;
  if (NO_ANSWER.test(answer)) return CONSENT.no;
  return YES.has(answer) || DATE_TEXT.test(answer) || accepted.has(answer) ? CONSENT.yes : CONSENT.unclear;
}

/** `--consent-yes <values>`: separated by commas, a value with a comma in it in double quotes. A clear no cannot be named. */
export function parseConsentYes(values: string | undefined): Set<string> {
  const accepted = new Set<string>();
  if (values === undefined) return accepted;
  const records = parse(values, { relax_column_count: true, relax_quotes: true, trim: true }) as string[][];
  for (const value of records.flat()) {
    const answer = foldAnswer(value);
    if (answer === '') continue;
    if (NO_ANSWER.test(answer)) throw new UserError('consentYesIsNo', [{ value }]);
    accepted.add(answer);
  }
  return accepted;
}

/** The value of `--consent-yes` that names exactly these answers. */
export function formatConsentYes(answers: readonly string[]): string {
  return stringify([answers.map((answer) => answer.replace(/\s+/g, ' '))], { record_delimiter: '' });
}

/** Unclear answers remembered with their text; more of them than this is a column that is not about consent. */
const MAX_UNCLEAR = 20;

/** What the consent column says, for the plan. The unclear answers are the customer's text: `safeLabel` them before showing. */
export interface ConsentFacts {
  /** 1-based. */
  column: number;
  /** '' in a file without titles. */
  title: string;
  /** Rows by what their cell says. */
  rows: { yes: number; no: number; empty: number; unclear: number };
  /** Numbers with a yes on one row and a no on another: not looked up. */
  conflicts: number;
  /** The unclear answers that occur most, most frequent first. */
  unclear: { text: string; rows: number }[];
  /** How many different unclear answers there are. */
  unclearKinds: number;
}

/** Collects the consent cells row by row and decides per number: a clear yes is needed, and one clear no blocks it on every row. */
export class ConsentTally {
  private readonly accepted: ReadonlySet<string>;
  private readonly rows = { yes: 0, no: 0, empty: 0, unclear: 0 };
  /** Per entry: 1 = a yes was seen, 2 = a no was seen. */
  private readonly seen: number[] = [];
  private readonly unclear = new Map<string, { text: string; rows: number }>();

  constructor(accepted: ReadonlySet<string>) {
    this.accepted = accepted;
  }

  add(entry: number, cell: Cell | undefined): Consent {
    const consent = readConsent(cell, this.accepted);
    if (consent === CONSENT.yes) {
      this.rows.yes += 1;
      this.seen[entry] = (this.seen[entry] ?? 0) | 1;
    } else if (consent === CONSENT.no) {
      this.rows.no += 1;
      this.seen[entry] = (this.seen[entry] ?? 0) | 2;
    } else if (consent === CONSENT.empty) this.rows.empty += 1;
    else {
      this.rows.unclear += 1;
      const text = String(cell).trim();
      const key = foldAnswer(text);
      const known = this.unclear.get(key);
      if (known === undefined) this.unclear.set(key, { text, rows: 1 });
      else known.rows += 1;
    }
    return consent;
  }

  /** Whether the number of `entry` may be looked up and shown. */
  allows(entry: number): boolean {
    return this.seen[entry] === 1;
  }

  facts(column: number, title: string): ConsentFacts {
    return {
      column,
      title,
      rows: this.rows,
      conflicts: this.seen.filter((flags) => flags === 3).length,
      unclear: [...this.unclear.values()].sort((a, b) => b.rows - a.rows).slice(0, MAX_UNCLEAR),
      unclearKinds: this.unclear.size,
    };
  }
}
