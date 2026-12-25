import { CONSENT, readConsent } from './consent.ts';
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
import { resultTitles } from './result-workbook.ts';
import { safeStat } from './safe-stat.ts';
import { cellText, isBlankCell, type Cell, type ColumnFormats, type SourceTable } from './table.ts';
import { maskPhone } from './types.ts';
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

/**
 * Drop our own columns when a result of this program is the input: they would come back a second time. Columns the customer
 * added stay, also between ours and to the right of them.
 */
function withoutOurColumns(sheet: SheetRows, sourceColumns: number | undefined): SheetRows {
  if (sourceColumns === undefined) return sheet;
  const titles = resultTitles();
  const has = (known: ReadonlySet<string>, cell: Cell | undefined): boolean => typeof cell === 'string' && known.has(cell);
  const header = sheet.rows.slice(0, SAMPLE_ROWS).find((row) => row.some((cell) => has(titles.first, cell)));
  // Without our titles nothing says which of the other columns are ours.
  if (header === undefined) return { ...sheet, rows: sheet.rows.map((row) => row.slice(0, sourceColumns)) };
  // The customer may have added or removed columns since, so our first and last titles say where ours are.
  const start = has(titles.first, header[sourceColumns]) ? sourceColumns : header.findLastIndex((cell) => has(titles.first, cell));
  let end = header.findIndex((cell, column) => column > start && has(titles.last, cell));
  if (end < 0) for (end = start; has(titles.all, header[end + 1]); ) end += 1;
  const isOurs = (column: number): boolean => column >= start && column <= end && has(titles.all, header[column]);
  const kept = header.map((_, column) => column).filter((column) => !isOurs(column));
  return {
    ...sheet,
    rows: sheet.rows.map((row) => row.filter((_, column) => !isOurs(column))),
    formats: sheet.formats.filter(({ column }) => !isOurs(column)).map((use) => ({ ...use, column: use.column < header.length ? kept.indexOf(use.column) : use.column - header.length + kept.length })),
  };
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

/** What every sheet of a workbook would give as the list. Of a result of ours only the first counts: the others repeat rows of it. */
function tryCandidates(rows: readonly SheetRows[], options: ReadOptions): SheetResult[] {
  return rows.map((sheet): SheetResult => {
    try {
      const input = parseSheet(sheet, options);
      const numbers = input.entries.filter(({ phone }) => phone !== null).length;
      return { choice: { ...sheet.sheet, numbers }, usable: numbers > 0, input };
    } catch (error) {
      // Two phone columns to choose from are phone numbers too; how many depends on the choice.
      return { choice: sheet.sheet, usable: error instanceof PhoneColumnError && error.choices.length > 0, error };
    }
  });
}

const readRows = async (workbook: Workbook, sheets: readonly SheetInfo[]): Promise<SheetRows[]> =>
  (await workbook.readSheets(sheets)).map((sheet) => withoutOurColumns(sheet, workbook.sourceColumns));

const sheetKey = (name: string): string => name.normalize('NFC').trim().toLowerCase();

async function readWorkbook(path: string, options: ReadOptions): Promise<ParsedInput> {
  return Workbook.read(path, async (workbook) => {
    const wanted = options.sheet?.trim();
    if (wanted !== undefined && wanted !== '') {
      const sheet = workbook.sheets.find(({ name }) => sheetKey(name) === sheetKey(wanted)) ?? workbook.sheets.find(({ index }) => String(index) === wanted);
      if (sheet === undefined) throw new SheetError('excelSheetMissing', wanted, workbook.sheets);
      return parseSheet((await readRows(workbook, [sheet]))[0] as SheetRows, options);
    }
    // In a result of ours every other sheet repeats rows of the first one.
    const [first] = workbook.sheets;
    if (first !== undefined && (workbook.sheets.length === 1 || workbook.sourceColumns !== undefined)) return parseSheet((await readRows(workbook, [first]))[0] as SheetRows, options);

    const results = tryCandidates(await readRows(workbook, workbook.sheets), options);
    const usable = results.filter((result) => result.usable);
    const visible = usable.filter(({ choice }) => !choice.hidden);
    if (visible.length > 1) throw new SheetError('excelSeveralSheets', '', visible.map(({ choice }) => choice));
    // A hidden sheet is one the user may not know of, so it is only read when named.
    if (visible.length === 0 && usable.length > 0) throw new SheetError('excelHiddenSheets', '', usable.map(({ choice }) => choice));
    // No sheet has numbers. What is wrong with the consent column the user named says more than what an unrelated sheet lacks.
    const others = results.filter(({ choice }) => !choice.hidden);
    const only =
      visible[0] ??
      others.find(({ error }) => error instanceof UserError && !(error instanceof PhoneColumnError) && error.key !== 'excelSheetEmpty') ??
      others.find(({ error }) => !(error instanceof UserError) || error instanceof PhoneColumnError) ??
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

/** The sheets of a workbook, for a picker; none for a CSV. `numbers` is absent where there is no single phone column to count in. */
export async function listSheets(path: string, defaultRegion: string): Promise<SheetChoice[]> {
  if (fileContent(path) !== 'workbook') return [];
  return Workbook.read(path, async (workbook) => {
    const sheets = workbook.sourceColumns === undefined ? workbook.sheets : workbook.sheets.slice(0, 1);
    return tryCandidates(await readRows(workbook, sheets), { defaultRegion }).map(({ choice }) => choice);
  });
}

/** Rows looked at for a column picker. */
const COLUMN_ROWS = 500;
const COLUMN_SAMPLES = 3;

/** One column to choose from; every text is safe to show, with the digits of numbers hidden. */
export interface ColumnChoice {
  /** 1-based: what `column` and `consentColumn` take. */
  index: number;
  /** '' for a column without a title. */
  title: string;
  /** The first different cells of it. */
  samples: string[];
  /** Of the rows looked at: cells with something in them, with a valid phone number, and with a clear yes. */
  filled: number;
  phones: number;
  agreed: number;
}

export interface ColumnChoices {
  /** The sheet they are in; absent for a CSV. */
  sheet?: { index: number; name: string };
  /** How many rows the counts cover: the first ones of a long list. */
  rows: number;
  columns: ColumnChoice[];
}

/** A cell for a picker: a phone number masked, other text with many digits not at all. */
function sampleOf(cell: Cell | undefined, defaultRegion: string): string {
  const phone = phoneOf(cell, defaultRegion);
  if (phone !== null) return maskPhone(phone.e164);
  return cell instanceof Date ? cell.toISOString().slice(0, 10) : safeLabel(cellText(cell).trim());
}

/** The columns of a list. Without `sheet`, those of the only sheet with numbers; `SheetError` when there are several. */
export async function readColumns(path: string, { sheet, defaultRegion }: Pick<ReadOptions, 'sheet' | 'defaultRegion'>): Promise<ColumnChoices> {
  let wanted = sheet;
  if (wanted === undefined) {
    const sheets = (await listSheets(path, defaultRegion)).filter(({ hidden }) => !hidden);
    const usable = sheets.filter(({ numbers }) => numbers !== 0);
    if (usable.length > 1) throw new SheetError('excelSeveralSheets', '', usable);
    const only = usable[0] ?? sheets[0];
    if (only !== undefined) wanted = String(only.index);
  }
  // Naming a column keeps the reader from asking which one is meant; the rows are the same whatever its number.
  const input = await readPhoneFile(path, { ...(wanted === undefined ? {} : { sheet: wanted }), column: '1', table: true, defaultRegion });
  const table = input.table as SourceTable;
  const first = table.headerIndex >= 0 ? table.headerIndex : table.entryOf.findIndex((entry) => entry >= 0);
  const top = table.rows[first] ?? [];
  const isData = top.some((cell) => phoneOf(cell, defaultRegion) !== null) || (!top.some((cell) => titleHint(cellText(cell))?.phone === true) && top.some(looksLikePhone));
  const data = table.rows.slice(isData ? first : first + 1).filter((row) => !row.every(isBlankCell)).slice(0, COLUMN_ROWS);
  const noExtraYes = new Set<string>();
  const columns = Array.from({ length: table.width }, (_, column): ColumnChoice => {
    const cells = data.map((row) => row[column]).filter((cell) => !isBlankCell(cell));
    return {
      index: column + 1,
      title: isData ? '' : safeLabel(cellText(top[column]).trim()),
      samples: [...new Set(cells.slice(0, 50).map((cell) => sampleOf(cell, defaultRegion)))].slice(0, COLUMN_SAMPLES),
      filled: cells.length,
      phones: cells.filter((cell) => phoneOf(cell, defaultRegion) !== null).length,
      agreed: cells.filter((cell) => readConsent(cell, noExtraYes) === CONSENT.yes).length,
    };
  });
  return { ...(input.sheet === undefined ? {} : { sheet: input.sheet }), rows: data.length, columns };
}
