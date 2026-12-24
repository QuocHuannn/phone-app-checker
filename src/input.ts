import {
  looksLikePhone,
  phoneOf,
  PhoneColumnBuilder,
  PhoneColumnError,
  readPhoneCsv,
  safeLabel,
  titleHint,
  type ParsedInput,
  type ParseOptions,
} from './csv.ts';
import { resultColumnTitles } from './result-workbook.ts';
import { safeStat } from './safe-stat.ts';
import { cellText, isBlankCell, type Cell, type ColumnFormats } from './table.ts';
import { UserError } from './user-error.ts';
import { fileContent, Workbook, type FormatUse, type SheetInfo, type SheetRows } from './xlsx-read.ts';

export interface ReadOptions extends ParseOptions {
  /** Name (any letter case) or 1-based position of the sheet; a CSV has none and ignores it. */
  sheet?: string | undefined;
}

/** A sheet to choose from. */
export interface SheetChoice extends SheetInfo {
  /** How many numbers it holds; absent when that is not known. */
  numbers?: number;
}

const MAX_LISTED_SHEETS = 12;

/** `1 "December" (128), 3 "January" (90)`: the sheets by the number that selects them. */
function describeSheets(sheets: readonly SheetChoice[]): string {
  const shown = sheets.slice(0, MAX_LISTED_SHEETS).map(({ index, name, numbers }) => `${index} "${safeLabel(name)}"${numbers === undefined ? '' : ` (${numbers})`}`);
  if (sheets.length > MAX_LISTED_SHEETS) shown.push('...');
  return shown.join(', ');
}

type SheetProblem = 'excelSeveralSheets' | 'excelSheetMissing' | 'excelHiddenSheets';

/** Only a person can say which sheet is meant, or the one that was named is not there. */
export class SheetError extends UserError<SheetProblem> {
  readonly choices: readonly SheetChoice[];
  constructor(key: SheetProblem, sheet: string, choices: readonly SheetChoice[]) {
    super(key, [{ sheet: safeLabel(sheet), list: describeSheets(choices) }]);
    this.name = 'SheetError';
    this.choices = choices;
  }
}

/** Rows with something in them among which the column titles of a workbook are looked for: exports put a title and a date above them. */
const HEADER_ROWS = 10;
/** Rows below the titles that show whether a column holds phone numbers. */
const SAMPLE_ROWS = 200;

/**
 * Which of the filled `rows` (indexes into the sheet) has the column titles; the ones before it are titles of the whole
 * table. 0 as well when there are no titles: the column rules then take the first row for data.
 */
function findHeader(rows: Cell[][], filled: readonly number[], options: ParseOptions): number {
  const candidates = filled.slice(0, HEADER_ROWS).map((row) => rows[row] as Cell[]);
  const wanted = options.column?.trim().toLowerCase();
  // A number names a position; as text it could be found in the first rows of any list with an id column.
  if (wanted !== undefined && wanted !== '' && !/^\d+$/.test(wanted)) {
    const named = candidates.findIndex((row) => row.some((cell) => cellText(cell).trim().toLowerCase() === wanted));
    if (named >= 0) return named;
  }
  const isPhone = (cell: Cell | undefined): boolean => phoneOf(cell, options.defaultRegion) !== null;
  const hasPhone = candidates.map((row) => row.some((cell) => isPhone(cell) || looksLikePhone(cell)));

  // A phone title counts when numbers follow in its column. The plainest one wins, then the one nearest to the numbers:
  // above it can stand "List of phone numbers", below it a remark such as "wrong phone number".
  const sample = filled.slice(0, HEADER_ROWS + SAMPLE_ROWS).map((row) => rows[row] as Cell[]);
  // A number above the titles can be the shop's own, but not when its column goes on below: then it is a customer.
  const isCustomerAbove = (row: number): boolean =>
    candidates.slice(0, row).some((above) => above.some((cell, column) => isPhone(cell) && sample.slice(row).some((record) => isPhone(record[column]))));
  let best: { row: number; rank: number } | undefined;
  candidates.forEach((cells, row) => {
    if (hasPhone[row] === true || isCustomerAbove(row)) return;
    cells.forEach((cell, column) => {
      const hint = typeof cell === 'string' ? titleHint(cell) : undefined;
      if (hint?.phone !== true || (best !== undefined && hint.rank > best.rank)) return;
      const first = sample.findIndex((record) => isPhone(record[column]));
      if (first > row) best = { row, rank: hint.rank };
    });
  });
  if (best !== undefined) return best.row;

  // No phone title: the last row above the first number, but not a lone cell when a real row of titles stands there too.
  const firstNumber = hasPhone.indexOf(true);
  const above = candidates.slice(0, firstNumber < 0 ? candidates.length : firstNumber);
  const wide = above.map((row) => row.filter((cell) => !isBlankCell(cell)).length > 1);
  if (firstNumber < 0) {
    const titled = above.map((row) => row.some((cell) => typeof cell === 'string' && titleHint(cell)?.phone === true));
    return Math.max(0, titled.findIndex((phone, row) => phone && wide[row] === true), wide.includes(true) ? 0 : titled.indexOf(true));
  }
  return Math.max(0, wide.includes(true) ? wide.lastIndexOf(true) : above.length - 1);
}

/** Per column and kind, the format of the first cell below the titles, or above them when no other has one. */
function columnFormats(uses: readonly FormatUse[], rows: Cell[][], headerIndex: number, width: number): ColumnFormats[] {
  const formats = Array.from({ length: width }, (): ColumnFormats => ({}));
  const data = uses.filter((use) => use.row > headerIndex);
  for (const { row, column, text, format } of [...data, ...uses.filter((use) => use.row <= headerIndex)]) {
    const formatsOfColumn = formats[column];
    if (formatsOfColumn === undefined) continue;
    const kind = text ? 'text' : rows[row]?.[column] instanceof Date ? 'date' : 'number';
    formatsOfColumn[kind] ??= format;
  }
  return formats;
}

/** Drop our own columns when a result of this program is the input: they would come back a second time. */
function sourceRows(rows: Cell[][], sourceColumns: number | undefined): Cell[][] {
  if (sourceColumns === undefined) return rows;
  // The customer may have added or removed columns since, so our first title says where ours start.
  const titles = resultColumnTitles();
  const isOurs = (cell: Cell | undefined): boolean => typeof cell === 'string' && titles.has(cell);
  const header = rows.slice(0, SAMPLE_ROWS).find((row) => row.some(isOurs));
  const width = header === undefined || isOurs(header[sourceColumns]) ? sourceColumns : header.findLastIndex(isOurs);
  return rows.map((row) => row.slice(0, width));
}

function parseSheet({ sheet, rows, formats }: SheetRows, options: ReadOptions): ParsedInput {
  const filled = rows.flatMap((row, index) => (row.every(isBlankCell) ? [] : [index]));
  if (filled.length === 0) throw new UserError('excelSheetEmpty', [{ sheet: safeLabel(sheet.name) }]);
  const dataRows = filled.slice(findHeader(rows, filled, options));
  const builder = new PhoneColumnBuilder(options);
  for (const row of dataRows) builder.add(rows[row] as Cell[]);
  const input = builder.finish();
  input.sheet = { index: sheet.index, name: sheet.name };
  if (options.table === true) {
    const table = builder.table('xlsx', rows, dataRows);
    // Titles above the table can be wider than it.
    table.width = rows.reduce((width, row) => Math.max(width, row.findLastIndex((cell) => !isBlankCell(cell)) + 1), 0);
    table.columnFormats = columnFormats(formats, rows, table.headerIndex, table.width);
    input.table = table;
  }
  return input;
}

interface SheetResult {
  choice: SheetChoice;
  /** It holds phone numbers. */
  usable: boolean;
  input?: ParsedInput;
  error?: unknown;
}

const sheetKey = (name: string): string => name.normalize('NFC').trim().toLowerCase();

async function readWorkbook(path: string, options: ReadOptions): Promise<ParsedInput> {
  return Workbook.read(path, async (workbook) => {
    const read = async (sheets: readonly SheetInfo[]): Promise<SheetRows[]> =>
      (await workbook.readSheets(sheets)).map((sheet) => ({ ...sheet, rows: sourceRows(sheet.rows, workbook.sourceColumns) }));
    const wanted = options.sheet?.trim();
    if (wanted !== undefined && wanted !== '') {
      const sheet = workbook.sheets.find(({ name }) => sheetKey(name) === sheetKey(wanted)) ?? workbook.sheets.find(({ index }) => String(index) === wanted);
      if (sheet === undefined) throw new SheetError('excelSheetMissing', wanted, workbook.sheets);
      return parseSheet((await read([sheet]))[0] as SheetRows, options);
    }
    // In a result of ours every other sheet repeats rows of the first one.
    const [first] = workbook.sheets;
    if (first !== undefined && (workbook.sheets.length === 1 || workbook.sourceColumns !== undefined)) return parseSheet((await read([first]))[0] as SheetRows, options);

    const results = (await read(workbook.sheets)).map((rows): SheetResult => {
      try {
        const input = parseSheet(rows, options);
        const numbers = input.entries.filter(({ phone }) => phone !== null).length;
        return { choice: { ...rows.sheet, numbers }, usable: numbers > 0, input };
      } catch (error) {
        // Two phone columns to choose from are phone numbers too; how many depends on the choice.
        return { choice: rows.sheet, usable: error instanceof PhoneColumnError && error.choices.length > 0, error };
      }
    });
    const usable = results.filter((result) => result.usable);
    const visible = usable.filter(({ choice }) => !choice.hidden);
    if (visible.length > 1) throw new SheetError('excelSeveralSheets', '', visible.map(({ choice }) => choice));
    // A hidden sheet is one the user may not know of, so it is only read when named.
    if (visible.length === 0 && usable.length > 0) throw new SheetError('excelHiddenSheets', '', usable.map(({ choice }) => choice));
    // No sheet has numbers. What is wrong with the consent column the user named says more than what an unrelated sheet lacks.
    const others = results.filter(({ choice }) => !choice.hidden);
    const only =
      visible[0] ??
      others.find(({ error }) => error instanceof UserError && error.key !== 'excelSheetEmpty') ??
      others.find(({ error }) => !(error instanceof UserError)) ??
      results[0];
    if (only?.input === undefined) throw only?.error;
    return only.input;
  });
}

let last: { key: string; input: Promise<ParsedInput> } | undefined;

/**
 * The phone list in a CSV or an Excel workbook, told apart by content. A large workbook takes seconds, and the menu needs it
 * for the plan and again for the check, so the last one is remembered until the file or the choices change.
 */
export async function readPhoneFile(path: string, options: ReadOptions): Promise<ParsedInput> {
  switch (fileContent(path)) {
    case 'old_excel':
      throw new UserError('excelLegacy', []);
    case 'markup':
      if (/\.xl[a-z]*$/i.test(path)) throw new UserError('excelNotWorkbook', []);
      return readPhoneCsv(path, options);
    case 'other':
      return readPhoneCsv(path, options);
    case 'workbook': {
      const stat = safeStat(path);
      const { column, defaultRegion, sheet, consentColumn, consentYes, table } = options;
      const key = JSON.stringify([path, stat?.size, stat?.mtimeMs, column, defaultRegion, sheet, consentColumn, consentYes, table]);
      if (last?.key !== key) last = { key, input: readWorkbook(path, options) };
      return last.input;
    }
  }
}
