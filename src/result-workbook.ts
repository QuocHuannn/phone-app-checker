import { CONSENT } from './consent.ts';
import type { ParsedInput } from './csv.ts';
import { CATALOGS, LANGS, translator, type Lang } from './i18n/index.ts';
import type { ReportRow, ReportSummary } from './report.ts';
import { cellText, isBlankCell, type Cell, type SourceTable } from './table.ts';
import type { App, Status } from './types.ts';
import { UserError } from './user-error.ts';
import { MAX_COLUMNS, MAX_ROWS } from './xlsx-read.ts';
import { columnWidths, writeWorkbook, type CellStyle, type SheetContent, type StyledCell } from './xlsx-write.ts';

/** The apps by the names people know them by. */
export const APP_NAMES: Record<App, string> = {
  telegram: 'Telegram',
  whatsapp: 'WhatsApp',
  zalo: 'Zalo',
  viber: 'Viber',
  line: 'LINE',
  threema: 'Threema',
  matrix: 'Matrix',
};

/** Rows whose texts decide how wide the columns are. */
const WIDTH_SAMPLE = 200;
/** A cell above the titles makes its column no wider than this: the table below is what the sheet is for. */
const MAX_TITLE_WIDTH = 30;
const DATE_FORMATS: Record<Lang, string> = {
  en: 'yyyy-mm-dd hh:mm',
  vi: 'dd/mm/yyyy hh:mm',
  id: 'dd/mm/yyyy hh:mm',
  ms: 'dd/mm/yyyy hh:mm',
  ko: 'yyyy-mm-dd hh:mm',
  zh: 'yyyy-mm-dd hh:mm',
};
const TITLE: CellStyle = { font: 'bold', fill: 'header' };
const ADDED_TITLE: CellStyle = { font: 'bold', fill: 'addedHeader' };
const ADDED: CellStyle = { fill: 'added' };
const NOTE: CellStyle = { font: 'muted' };

export interface ResultWorkbook {
  /** Read with `table: true`. */
  input: ParsedInput;
  /** One per entry of `input`, in the same order. */
  rows: readonly ReportRow[];
  summary: ReportSummary;
  /** The apps that get a column and a sheet. */
  apps: readonly App[];
  lang: Lang;
  /** Name of the file the numbers came from. */
  file: string;
  now: number;
}

/** The titles of the columns this program adds: the first, the last and all of them, in every language they may have been written in. */
export function resultTitles(): Record<'first' | 'last' | 'all', ReadonlySet<string>> {
  const titles = (key: 'xlsxNumber' | 'xlsxConsent' | 'xlsxCheckedAt'): string[] => LANGS.map((lang) => CATALOGS[lang][key]);
  const first = titles('xlsxNumber');
  const last = titles('xlsxCheckedAt');
  return { first: new Set(first), last: new Set(last), all: new Set([...first, ...titles('xlsxConsent'), ...Object.values(APP_NAMES), ...last]) };
}

function tableOf(input: ParsedInput): SourceTable {
  if (input.table === undefined) throw new Error('the original rows were not kept: read the input with `table: true`');
  return input.table;
}

/** Columns after the customer's own: number, consent when it is asked for, one per app, time. */
const addedColumns = (input: ParsedInput, apps: readonly App[]): number => 2 + apps.length + (input.consent === undefined ? 0 : 1);

/** Refuse a table Excel cannot hold. Asked before the check starts, because the workbook is written at its very end. */
export function checkWorkbookSize(input: ParsedInput, apps: readonly App[]): void {
  const table = tableOf(input);
  const rows = table.rows.length + (table.headerIndex < 0 ? 1 : 0);
  const columns = table.width + addedColumns(input, apps);
  if (rows > MAX_ROWS || columns > MAX_COLUMNS) throw new UserError('excelTooManyRows', [{ rows, columns, maxRows: MAX_ROWS, maxColumns: MAX_COLUMNS }]);
}

/** Epoch time as a date whose UTC fields are the local clock: a workbook knows no time zones. */
function wallClock(at: number): Date {
  return new Date(at - new Date(at).getTimezoneOffset() * 60_000);
}

/**
 * The result as a workbook: every original row and column with the answers beside them, one sheet per app with the rows
 * that have it, and a summary. Returns how many cells were cut because they are longer than Excel allows.
 */
export function writeResultWorkbook(fd: number, { input, rows, summary, apps, lang, file, now }: ResultWorkbook): { cutCells: number } {
  const table = tableOf(input);
  const { width, headerIndex, entryOf, consentOf } = table;
  const tr = translator(lang);
  const time: CellStyle = { fill: 'added', format: DATE_FORMATS[lang] };
  const STATUS: Record<Status, StyledCell> = {
    yes: { value: tr('xlsxYes'), style: { font: 'yes', fill: 'yes' } },
    not_found: { value: tr('xlsxNotFound'), style: { fill: 'notFound' } },
    unknown: { value: tr('xlsxUnknown'), style: { font: 'unknown', fill: 'unknown' } },
    skipped: { value: tr('xlsxNotApplicable'), style: { font: 'muted' } },
    invalid: { value: tr('xlsxInvalid'), style: { font: 'invalid', fill: 'invalid' } },
  };
  const allowed: StyledCell = { value: tr('consentGiven'), style: { font: 'yes', fill: 'yes' } };
  const notAllowed: StyledCell = { value: tr('consentNotGiven'), style: { font: 'unknown', fill: 'unknown' } };
  const conflict: StyledCell = { value: tr('consentConflict'), style: { font: 'invalid', fill: 'invalid' } };
  const nothing: StyledCell = { value: null };

  const original = (cells: readonly Cell[]): (StyledCell | undefined)[] =>
    Array.from({ length: width }, (_, column) => {
      const value = cells[column] ?? null;
      if (value === null) return undefined;
      const formats = table.columnFormats[column];
      const format = value instanceof Date ? formats?.date : typeof value === 'number' ? formats?.number : typeof value === 'string' ? formats?.text : undefined;
      return format === undefined ? { value } : { value, style: { format } };
    });
  // A list without titles gets some: the added columns would be a riddle otherwise, and the filter buttons need a row.
  const sourceTitles = headerIndex < 0 ? Array.from({ length: width }, (_, column) => (column === table.phoneColumn ? tr('xlsxPhone') : tr('xlsxColumn', { n: column + 1 }))) : (table.rows[headerIndex] ?? []);
  const titles = (added: readonly string[]): StyledCell[] => [
    ...Array.from({ length: width }, (_, column) => ({ value: sourceTitles[column] ?? null, style: TITLE })),
    ...added.map((value) => ({ value, style: ADDED_TITLE })),
  ];
  const consentCell = (entry: number, row: number): StyledCell => {
    const phone = input.entries[entry]?.phone;
    const agreed = consentOf?.[row] === CONSENT.yes;
    if (phone && agreed && input.withheld?.has(phone.e164) === true) return conflict;
    return agreed ? allowed : notAllowed;
  };
  /** Whether the answers for the number may stand in this row. */
  const shows = (row: number): boolean => {
    const phone = input.entries[entryOf[row] ?? -1]?.phone;
    return !!phone && input.withheld?.has(phone.e164) !== true && (consentOf === undefined || consentOf[row] === CONSENT.yes);
  };
  const checkedAt = (report: ReportRow | undefined): StyledCell => ({ value: report?.lastCheckedAt === undefined ? null : wallClock(report.lastCheckedAt), style: time });

  function* allRows(): Generator<(StyledCell | undefined)[]> {
    const added = titles([tr('xlsxNumber'), ...(consentOf === undefined ? [] : [tr('xlsxConsent')]), ...apps.map((app) => APP_NAMES[app]), tr('xlsxCheckedAt')]);
    if (headerIndex < 0) yield added;
    for (let row = 0; row < table.rows.length; row += 1) {
      if (row === headerIndex) {
        yield added;
        continue;
      }
      const cells = original(table.rows[row] as Cell[]);
      const entry = entryOf[row] ?? -1;
      if (entry >= 0) {
        const report = rows[entry];
        const invalid = input.entries[entry]?.phone === null;
        cells.push({ value: report?.e164 ?? null, style: ADDED });
        if (consentOf !== undefined) cells.push(consentCell(entry, row));
        for (const app of apps) cells.push(report !== undefined && (invalid || shows(row)) ? STATUS[report.statuses[app]] : nothing);
        cells.push(shows(row) ? checkedAt(report) : { value: null, style: ADDED });
      }
      yield cells;
    }
  }

  function* rowsWith(app: App): Generator<(StyledCell | undefined)[]> {
    yield titles([tr('xlsxNumber'), tr('xlsxCheckedAt')]);
    for (let row = 0; row < table.rows.length; row += 1) {
      const report = rows[entryOf[row] ?? -1];
      if (report?.statuses[app] !== 'yes' || !shows(row)) continue;
      // The time of this app's own answer: another app can have been asked later.
      const at = report.observations[app]?.checkedAt;
      yield [...original(table.rows[row] as Cell[]), { value: report.e164, style: ADDED }, { value: at === undefined ? null : wallClock(at), style: time }];
    }
  }

  const summaryRows = (): (StyledCell | undefined)[][] => {
    const fact = (label: string, value: Cell, style?: CellStyle): StyledCell[] => [{ value: label }, style === undefined ? { value } : { value, style }];
    const old = apps.some((app) => summary.stale[app] > 0);
    const columns: { title: string; count: (app: App) => number }[] = [
      { title: tr('xlsxYes'), count: (app) => summary.perApp[app].yes },
      { title: tr('xlsxNotFound'), count: (app) => summary.perApp[app].not_found },
      { title: tr('xlsxUnknown'), count: (app) => summary.perApp[app].unknown },
      // `skipped` also counts the numbers without consent, which have a line of their own above.
      { title: tr('xlsxNotApplicable'), count: (app) => summary.perApp[app].skipped - (input.withheld?.size ?? 0) },
      ...(old ? [{ title: tr('xlsxOldAnswers'), count: (app: App) => summary.stale[app] }] : []),
    ];
    return [
      [{ value: tr('xlsxSheetSummary'), style: { font: 'title' } }],
      [],
      fact(tr('xlsxFile'), file),
      ...(input.sheet === undefined ? [] : [fact(tr('xlsxSourceSheet'), input.sheet.name)]),
      fact(tr('xlsxWrittenAt'), wallClock(now), { format: DATE_FORMATS[lang] }),
      [],
      fact(tr('xlsxRowsTotal'), input.rows),
      fact(tr('xlsxRowsCheck'), input.kinds.check),
      fact(tr('xlsxRowsDuplicate'), input.kinds.duplicate),
      fact(tr('xlsxRowsInvalid'), input.kinds.invalid),
      ...(input.consent === undefined ? [] : [fact(tr('xlsxRowsNoConsent'), input.kinds.no_consent)]),
      [],
      [{ value: tr('xlsxApp'), style: TITLE }, ...columns.map(({ title }) => ({ value: title, style: TITLE }))],
      ...apps.map((app) => [{ value: APP_NAMES[app] }, ...columns.map(({ count }) => ({ value: count(app) }))]),
      [],
      [{ value: tr('xlsxNoteNotFound'), style: NOTE }],
      [{ value: tr('xlsxNoteUnknown'), style: NOTE }],
      ...(old ? [[{ value: tr('xlsxNoteOld'), style: NOTE }]] : []),
    ];
  };

  const shown = (cell: Cell, column: number): string => {
    if (!(cell instanceof Date)) return cellText(cell);
    // Excel shows #### for a date that does not fit, so names of days and months count with their full length.
    const format = table.columnFormats[column]?.date;
    return typeof format === 'string' ? format.replace(/d{4}/i, 'Wednesday').replace(/m{4}/i, 'September') : DATE_FORMATS[lang];
  };
  const sample = function* (): Generator<string[]> {
    yield titles([]).map(({ value }) => cellText(value));
    let taken = 0;
    for (let row = headerIndex + 1; row < table.rows.length && taken < WIDTH_SAMPLE; row += 1, taken += 1) {
      yield (table.rows[row] as Cell[]).slice(0, width).map(shown);
    }
  };
  const sourceWidths = columnWidths(width, sample());
  // Text above the titles runs on over empty cells beside it, so it only needs room when the next cell is filled.
  const titleWidths = columnWidths(
    width,
    table.rows.slice(0, Math.max(headerIndex, 0)).map((row) => row.slice(0, width).map((cell, column) => (typeof cell === 'string' && isBlankCell(row[column + 1]) ? '' : shown(cell, column)))),
  );
  const addedWidths = (added: readonly string[]): number[] => columnWidths(added.length, [added]);
  const number = '+84901234567 ';
  const statusWidth = Object.values(STATUS).reduce((longest, { value }) => (cellText(value).length > longest.length ? cellText(value) : longest), '');
  const allTitles = [number, ...(consentOf === undefined ? [] : [tr('consentConflict')]), ...apps.map((app) => (APP_NAMES[app].length > statusWidth.length ? APP_NAMES[app] : statusWidth)), DATE_FORMATS[lang]];
  const withApp = new Map(apps.map((app) => [app, 0]));
  for (let row = 0; row < table.rows.length; row += 1) {
    const report = rows[entryOf[row] ?? -1];
    if (report === undefined || !shows(row)) continue;
    for (const app of apps) if (report.statuses[app] === 'yes') withApp.set(app, (withApp.get(app) ?? 0) + 1);
  }
  const lines = summaryRows();
  const phoneColumns = [table.phoneColumn + 1, width + 1];
  const sheets: SheetContent[] = [
    {
      name: tr('xlsxSheetAll'),
      rows: allRows,
      widths: [...sourceWidths.map((own, column) => Math.max(own, Math.min(titleWidths[column] ?? 0, MAX_TITLE_WIDTH))), ...addedWidths(allTitles)],
      phoneColumns,
      table: { headerRow: Math.max(headerIndex, 0) + 1, columns: width + addedColumns(input, apps), rows: table.rows.length + (headerIndex < 0 ? 1 : 0) },
    },
    ...apps.map((app): SheetContent => ({
      name: tr('xlsxSheetApp', { app: APP_NAMES[app] }),
      rows: () => rowsWith(app),
      widths: [...sourceWidths, ...addedWidths([number, DATE_FORMATS[lang]])],
      phoneColumns,
      table: { headerRow: 1, columns: width + 2, rows: 1 + (withApp.get(app) ?? 0) },
    })),
    { name: tr('xlsxSheetSummary'), rows: () => lines, widths: columnWidths(6, lines.filter((line) => line.length > 1).map((line) => line.map((cell) => cellText(cell?.value)))) },
  ];
  return writeWorkbook(fd, sheets, width);
}
