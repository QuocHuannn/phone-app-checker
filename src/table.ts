/** One cell of the customer's table. A CSV only has text; an empty cell of a workbook is null. */
export type Cell = string | number | boolean | Date | null;

/** How a workbook shows a value: the text of a custom format (`000000`), or the number of one that Excel has built in (9 = `0%`). */
export type NumberFormat = string | number;

/** The formats of one column, each taken from the first cell of that kind below the titles. */
export interface ColumnFormats {
  number?: NumberFormat;
  date?: NumberFormat;
  text?: NumberFormat;
}

/** Every row of the file the numbers came from, for a result that keeps them all. `ParsedInput.entries` stays the list of what to look up. */
export interface SourceTable {
  format: 'csv' | 'xlsx';
  /** Every row in file order. For a workbook `rows[n - 1]` is row n of the sheet, blank rows included. */
  rows: Cell[][];
  /** Index of the row with the column titles; -1 when there is none. The rows above it are titles of the whole table. */
  headerIndex: number;
  /** Columns of the widest row; the columns of the result start here. */
  width: number;
  /** 0-based. */
  phoneColumn: number;
  columnFormats: ColumnFormats[];
  /** Per row: index into `entries`, or -1 for a title, the column titles or a blank row. */
  entryOf: Int32Array;
  /** Per row, what its consent cell says (see `CONSENT`); absent when no consent column was named. */
  consentOf?: Uint8Array;
}

/** What a row is to the person who reads the plan or the result. The kinds are exclusive, so they add up to the rows with data. */
export type RowKind = 'check' | 'duplicate' | 'invalid' | 'no_consent' | 'other';

/** A cell as text, the way the phone column is read. A date gets a form no phone number has. */
export function cellText(cell: Cell | undefined): string {
  if (cell === null || cell === undefined) return '';
  if (typeof cell === 'string') return cell;
  return cell instanceof Date ? cell.toISOString() : String(cell);
}

export function isBlankCell(cell: Cell | undefined): boolean {
  return cell === null || cell === undefined || (typeof cell === 'string' && cell.trim() === '');
}
