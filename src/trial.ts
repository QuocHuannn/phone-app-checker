import { closeSync, constants, openSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { parse } from 'csv-parse/sync';
import { stringify } from 'csv-stringify/sync';
import { APP_SCOPE } from './adapters/index.ts';
import type { ConsentFacts } from './consent.ts';
import { decodeCsvBytes, readPhoneCsv, type ParsedInput, type ParseOptions } from './csv.ts';
import { readPhoneFile, type ReadOptions } from './input.ts';
import type { Translator } from './i18n/index.ts';
import { currentAnswer } from './lookup-run.ts';
import type { LeftReason } from './outcome.ts';
import { normalizePhone } from './phone.ts';
import type { AppRunSummary } from './scheduler.ts';
import { APPS, type App, type PhoneNumber } from './types.ts';
import { isPossibleFileName } from './platform.ts';
import { refuseProgramFolder } from './report.ts';
import { UserError } from './user-error.ts';
import { fileContent } from './xlsx-read.ts';
import { columnWidths, writeWorkbook } from './xlsx-write.ts';

type Answer = 'yes' | 'not_found';

/** The cells of a trial file. */
export interface TrialTable {
  /** Every row in file order: `rows[n - 1]` is what a spreadsheet shows as row n. */
  rows: readonly (readonly unknown[])[];
  /** The row with the column titles. */
  headerIndex: number;
  /** 0-based. */
  phoneColumn: number;
  /** Present when a consent column was named: what it says, and the numbers (E.164) that may not be looked up. */
  consent?: ConsentFacts;
  withheld?: ReadonlySet<string>;
}

/** One person of the trial, with the answers that are known. */
export interface TrialPerson {
  /** Row number as a spreadsheet shows it; the first one when the number is in the file twice. */
  row: number;
  phone: PhoneNumber;
  expected: Partial<Record<App, Answer>>;
}

export interface TrialInput {
  people: TrialPerson[];
  /** Rows with something in them but no valid phone number. */
  invalidRows: number[];
}

/** Lower case, without accents and surrounding blanks, so `Có`, `CO` and `co ` are the same word. */
const fold = (text: string): string => text.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');

const YES: ReadonlySet<string> = new Set(['co', 'c', 'x', 'v', '✓', '✔', 'dung', 'da dang ky', 'co tai khoan', 'yes', 'y', 'true', '1', 'registered']);
const NO: ReadonlySet<string> = new Set([
  'khong', 'k', 'ko', 'khong co', 'chua', 'chua dang ky', 'khong thay', 'sai', '✗', '-', 'no', 'n', 'false', '0', 'not_found', 'not found', 'not registered',
]);
/** An answer nobody knows, like an empty cell. */
const UNKNOWN: ReadonlySet<string> = new Set(['', '?', 'unknown', 'khong ro', 'chua ro', 'khong biet']);

const appOfTitle = (title: unknown): App | undefined => {
  const name = fold(String(title ?? '')).replace(/[^a-z]/g, '');
  return APPS.find((app) => app === name);
};

const DELIMITERS = [',', ';', '\t'] as const;

const consentOf = ({ consent, withheld }: ParsedInput): Pick<TrialTable, 'consent' | 'withheld'> => ({
  ...(consent === undefined ? {} : { consent }),
  ...(withheld === undefined ? {} : { withheld }),
});

/** Read a trial CSV with every row in its place, blank ones included. */
export function readTrialFile(path: string, options: ParseOptions): TrialTable {
  const input = readPhoneCsv(path, options);
  // Excel hides its own "sep=;" line, so it does not count as a row.
  const text = decodeCsvBytes(readFileSync(path), path).replace(/^\uFEFF?(?:sep=.\r?\n)?/i, '');
  const header = text.split(/\r?\n/).find((line) => line.trim() !== '') ?? '';
  // The columns this file is about are named after apps, so the character that separates those is the right one.
  const appsWith = (delimiter: string): number => header.split(delimiter).filter((title) => appOfTitle(title.replaceAll('"', '')) !== undefined).length;
  const delimiter = DELIMITERS.reduce((best, candidate) => (appsWith(candidate) > appsWith(best) ? candidate : best));
  const rows = parse(text, { delimiter, relax_column_count: true, relax_quotes: true, skip_empty_lines: false }) as string[][];
  const headerIndex = rows.findIndex((cells) => cells.some((cell) => cell.trim() !== ''));
  return { rows, headerIndex, phoneColumn: input.columnNumber - 1, ...consentOf(input) };
}

/** The same for a CSV or a workbook. */
export async function readTrialTable(path: string, options: ReadOptions): Promise<TrialTable> {
  if (fileContent(path) === 'other') return readTrialFile(path, options);
  const input = await readPhoneFile(path, { ...options, table: true });
  const { rows, headerIndex, phoneColumn } = input.table ?? { rows: [], headerIndex: -1, phoneColumn: 0 };
  return { rows, headerIndex, phoneColumn, ...consentOf(input) };
}

/**
 * The people of a trial file and their known answers. Whatever is neither a yes, a no nor empty is refused before
 * anything is asked: a misread answer would count a correct app as wrong. Messages name rows, never numbers.
 */
export function parseTrial(table: TrialTable, defaultRegion: string, tr: Translator): TrialInput {
  const columns = (table.rows[table.headerIndex] ?? []).flatMap((title, index) => {
    const app = appOfTitle(title);
    return app === undefined ? [] : [{ app, index }];
  });
  if (columns.length === 0) throw new UserError('trialNoColumns', [{ apps: APPS.join(', ') }]);

  const people = new Map<string, TrialPerson>();
  const invalidRows: number[] = [];
  const unclear: string[] = [];
  const conflicts: string[] = [];
  let isAnyoneWithheld = false;
  for (const [index, cells] of table.rows.entries()) {
    if (index <= table.headerIndex || cells.every((cell) => String(cell ?? '').trim() === '')) continue;
    const row = index + 1;
    const phone = normalizePhone(String(cells[table.phoneColumn] ?? ''), defaultRegion);
    if (phone === null) {
      invalidRows.push(row);
      continue;
    }
    if (table.withheld?.has(phone.e164) === true) {
      isAnyoneWithheld = true;
      continue;
    }
    let person = people.get(phone.e164);
    if (person === undefined) people.set(phone.e164, (person = { row, phone, expected: {} }));
    for (const { app, index: column } of columns) {
      const word = fold(String(cells[column] ?? ''));
      if (UNKNOWN.has(word)) continue;
      const answer = YES.has(word) ? 'yes' : NO.has(word) ? 'not_found' : undefined;
      const place = tr('trialPlace', { row, app });
      if (answer === undefined) unclear.push(place);
      else if (person.expected[app] !== undefined && person.expected[app] !== answer) conflicts.push(place);
      else person.expected[app] = answer;
    }
  }
  if (unclear.length > 0) throw new UserError('trialUnclear', [{ places: shortList(unclear) }]);
  if (conflicts.length > 0) throw new UserError('trialConflict', [{ places: shortList(conflicts) }]);
  // Nobody may be asked, which is not the same as a file without known answers.
  if (people.size === 0 && isAnyoneWithheld) throw new UserError('consentNobody', []);
  return { people: [...people.values()], invalidRows };
}

/** At most ten items; a file read the wrong way would name every row. */
function shortList(items: readonly string[]): string {
  return items.length <= 10 ? items.join(', ') : `${items.slice(0, 10).join(', ')}, ...`;
}

/** Whether the trial asks an app about a number: only where the right answer is known, so that no lookup is wasted. */
export function trialScope({ people }: TrialInput): (app: App, phone: PhoneNumber) => boolean {
  const expected = new Map(people.map((person) => [person.phone.e164, person.expected]));
  return (app, phone) => APP_SCOPE[app](phone) && expected.get(phone.e164)?.[app] !== undefined;
}

/** A trial needs this many answers, and this many of each kind, before "no wrong answer" says anything. */
export const TRIAL_MIN_ANSWERS = 10;
export const TRIAL_MIN_EACH = 3;

/**
 * - `wrong`: at least one wrong answer; look at the rows before using the app's results.
 * - `right`: enough answers of both kinds, all of them right.
 * - `too_few`: nothing wrong, but too few answers to tell.
 * - `no_answer`: the app answered for nobody.
 */
export type TrialVerdict = 'wrong' | 'right' | 'too_few' | 'no_answer';

export interface TrialScore {
  app: App;
  /** People with a known answer that this app is checked for: `judged` plus `unknown`. */
  asked: number;
  /** Those the app gave a yes or not_found for. */
  judged: number;
  agree: number;
  /** Rows where the app said yes to somebody known not to have it. */
  wrongYes: number[];
  /** Rows where the app did not find somebody known to have it. */
  wrongNotFound: number[];
  /** Rows without an answer. */
  unknown: number[];
  /** Rows with a known answer that this app is never asked about (numbers of other countries). */
  outOfScope: number[];
  /** How many of the judged answers were stored before this run. */
  saved: number;
  verdict: TrialVerdict;
}

/** Compare what the apps answered with what is known, app by app. */
export function scoreTrial({ people }: TrialInput, summaries: readonly AppRunSummary[], run: { startedAt: number; now: number; maxAgeMs: number }): TrialScore[] {
  return summaries.map(({ app, results }): TrialScore => {
    const score: TrialScore = { app, asked: 0, judged: 0, agree: 0, wrongYes: [], wrongNotFound: [], unknown: [], outOfScope: [], saved: 0, verdict: 'no_answer' };
    const known = { yes: 0, not_found: 0 };
    for (const { row, phone, expected } of people) {
      const right = expected[app];
      if (right === undefined) continue;
      if (!APP_SCOPE[app](phone)) {
        score.outOfScope.push(row);
        continue;
      }
      score.asked += 1;
      const answer = currentAnswer(results.get(phone.e164), run);
      if (answer === undefined) {
        score.unknown.push(row);
        continue;
      }
      score.judged += 1;
      if (answer.saved) score.saved += 1;
      known[right] += 1;
      if (answer.status === right) score.agree += 1;
      else (answer.status === 'yes' ? score.wrongYes : score.wrongNotFound).push(row);
    }
    if (score.agree < score.judged) score.verdict = 'wrong';
    else if (score.judged >= TRIAL_MIN_ANSWERS && Math.min(known.yes, known.not_found) >= TRIAL_MIN_EACH) score.verdict = 'right';
    else if (score.judged > 0) score.verdict = 'too_few';
    return score;
  });
}

/** Writes the rows of an empty template to a new file; fails with EEXIST rather than replace one. */
export type TemplateWriter = (path: string, rows: string[][]) => void;

/** By file ending. */
export const TEMPLATE_WRITERS: Readonly<Record<string, TemplateWriter>> = {
  '.csv': (path, rows) => {
    const fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
    try {
      // Without the byte order mark Excel would garble the accents of the titles.
      writeFileSync(fd, `\uFEFF${stringify(rows, { record_delimiter: 'windows' })}`);
    } finally {
      closeSync(fd);
    }
  },
  '.xlsx': (path, rows) => {
    const fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
    try {
      const titles = rows[0] ?? [];
      // It is not a result, so no column of it is marked as the customer's: the person may add some, and they are read back too.
      const cells = rows.map((row, n) => row.map((value) => ({ value, ...(n === 0 ? { style: { font: 'bold', fill: 'header' } as const } : {}) })));
      writeWorkbook(fd, [{ name: 'Trial', rows: () => cells, widths: columnWidths(titles.length, [titles.map((title) => `${title}      `)]) }], 0);
    } finally {
      closeSync(fd);
    }
  },
};

/** What a finished trial says. */
export interface TrialRun {
  scores: TrialScore[];
  /** Per app that left people without an answer: why. */
  left: { app: App; reasons: LeftReason[] }[];
  /** Ctrl+C. */
  stopped: boolean;
  /** When more can be asked, for a trial that had to stop. */
  resumeAt: number | undefined;
}

/** Write an empty trial file: the title of the phone column in the person's language, then one column per app. */
export function writeTrialTemplate(path: string, apps: readonly App[], tr: Translator, writers = TEMPLATE_WRITERS): void {
  refuseProgramFolder(path);
  if (!isPossibleFileName(basename(path))) throw new UserError('errFileName', []);
  const writer = writers[extname(path).toLowerCase()];
  if (writer === undefined) throw new UserError('trialTemplateEnding', [{ endings: Object.keys(writers).join(', ') }]);
  try {
    writer(path, [[tr('trialColPhone'), ...apps]]);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    throw new UserError('trialTemplateExists', [{ path }], { cause: error });
  }
}
