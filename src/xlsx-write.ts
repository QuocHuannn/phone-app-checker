import type { Cell, NumberFormat } from './table.ts';
import { displayWidth } from './ui.ts';
import { APPLICATION, SOURCE_COLUMNS_PROPERTY } from './xlsx-read.ts';
import { ZipWriter } from './zip.ts';

/** Longest text Excel accepts in one cell, in UTF-16 units. */
export const MAX_CELL_TEXT = 32_767;

export type FontName = 'plain' | 'bold' | 'title' | 'yes' | 'unknown' | 'invalid' | 'muted';
export type FillName = 'none' | 'header' | 'added' | 'addedHeader' | 'yes' | 'notFound' | 'unknown' | 'invalid';

/** How a cell looks. What it means is always in its text; colour only helps the eye. */
export interface CellStyle {
  font?: FontName;
  fill?: FillName;
  format?: NumberFormat | undefined;
  wrap?: boolean;
}

export interface StyledCell {
  value: Cell;
  style?: CellStyle;
}

/** One sheet, written row by row. Give the rows as a generator, so that a large table is not in memory twice. */
export interface SheetContent {
  /** At most 31 characters, none of `[]:*?/\`. */
  name: string;
  rows: () => Iterable<readonly (StyledCell | undefined)[]>;
  /** Column widths in characters. */
  widths: readonly number[];
  /** The titles: this row and those above it stay in view, and the rows from here to the last (`rows`) get filter buttons. */
  table?: { headerRow: number; columns: number; rows: number };
  /** 1-based columns of the table with phone numbers as text. Excel is told not to offer to turn them into numbers, which would lose the + or the first 0. */
  phoneColumns?: readonly number[];
}

const FONTS: Record<FontName, string> = {
  plain: '<sz val="11"/><color rgb="FF1D2421"/>',
  bold: '<b/><sz val="11"/><color rgb="FF1D2421"/>',
  title: '<b/><sz val="14"/><color rgb="FF0F6B63"/>',
  yes: '<b/><sz val="11"/><color rgb="FF1C7A4A"/>',
  unknown: '<sz val="11"/><color rgb="FF8A5800"/>',
  invalid: '<sz val="11"/><color rgb="FFB3362C"/>',
  muted: '<sz val="11"/><color rgb="FF5B6661"/>',
};
/** Excel keeps the first two for itself, whatever they say. */
const FILLS: Record<Exclude<FillName, 'none'>, string> = {
  header: 'ECEEED',
  added: 'EEF7F5',
  addedHeader: 'CFE8E4',
  yes: 'DFF3E6',
  notFound: 'ECEEED',
  unknown: 'FDF0D2',
  invalid: 'FBE0DD',
};
const FONT_NAMES = Object.keys(FONTS) as FontName[];
const FILL_NAMES = Object.keys(FILLS) as (keyof typeof FILLS)[];
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RELATIONS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
/** The number of the first format that is not built in. */
const FIRST_FORMAT = 164;

function escapeXml(text: string): string {
  return /[&<>"]/.test(text) ? text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;') : text;
}

/** Characters XML cannot hold, half a surrogate pair included, and text that looks like the code Excel has for them. */
const NEEDS_CODE = /[\u0000-\u0008\u000B-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]|_(?=x[0-9a-fA-F]{4}_)/g;

function escapeText(text: string): string {
  return escapeXml(text).replace(NEEDS_CODE, (char) => `_x${char.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}_`);
}

/** The text cut to what a cell can hold, without splitting a character in two. */
function cutText(text: string): string {
  const last = text.charCodeAt(MAX_CELL_TEXT - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? MAX_CELL_TEXT - 1 : MAX_CELL_TEXT);
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Excel counts 29 February 1900, which never was: from March 1900 on, its day numbers are one higher. */
const DAYS_TO_1970 = 25_568;
const FIRST_SHIFTED_DAY = 60;

/** The day number of Excel for a date whose UTC fields are what the clock on the wall shows, the way the reader returns them. */
export function toSerial(date: Date): number {
  const days = date.getTime() / DAY_MS + DAYS_TO_1970;
  return days >= FIRST_SHIFTED_DAY ? days + 1 : days;
}

export function columnLetters(column: number): string {
  let letters = '';
  for (let n = column; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters;
}

/** Text a person who opens the cell and presses Enter would turn into a formula or a number: Excel is told that it is text. */
const LOOKS_LIKE_VALUE = /^\s*[=+\-@\d.']/;
const DEFAULT_DATE_FORMAT = 'yyyy-mm-dd hh:mm';

/** Collects the looks in use; Excel wants each combination listed once and named by its position. */
class StyleSheet {
  private readonly formats = new Map<string, number>();
  private readonly styles = new Map<string, number>();

  constructor() {
    this.index({}, false);
  }

  index({ font = 'plain', fill = 'none', format = 0, wrap = false }: CellStyle, quoted: boolean): number {
    let formatId: number;
    if (typeof format === 'number') formatId = format;
    else {
      formatId = this.formats.get(format) ?? FIRST_FORMAT + this.formats.size;
      this.formats.set(format, formatId);
    }
    const fillId = fill === 'none' ? 0 : FILL_NAMES.indexOf(fill) + 2;
    const xml =
      `<xf numFmtId="${formatId}" fontId="${FONT_NAMES.indexOf(font)}" fillId="${fillId}" borderId="0" xfId="0"` +
      `${formatId === 0 ? '' : ' applyNumberFormat="1"'}${font === 'plain' ? '' : ' applyFont="1"'}${fillId === 0 ? '' : ' applyFill="1"'}${quoted ? ' quotePrefix="1"' : ''}` +
      `${wrap ? ' applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' : '/>'}`;
    let index = this.styles.get(xml);
    if (index === undefined) {
      index = this.styles.size;
      this.styles.set(xml, index);
    }
    return index;
  }

  xml(): string {
    const list = (tag: string, items: readonly string[]): string => `<${tag} count="${items.length}">${items.join('')}</${tag}>`;
    const formats = [...this.formats].map(([format, id]) => `<numFmt numFmtId="${id}" formatCode="${escapeText(format)}"/>`);
    return (
      `${XML}<styleSheet xmlns="${MAIN}">` +
      (formats.length === 0 ? '' : list('numFmts', formats)) +
      list('fonts', FONT_NAMES.map((name) => `<font>${FONTS[name]}<name val="Calibri"/><family val="2"/></font>`)) +
      list('fills', [
        '<fill><patternFill patternType="none"/></fill>',
        '<fill><patternFill patternType="gray125"/></fill>',
        ...FILL_NAMES.map((name) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${FILLS[name]}"/><bgColor indexed="64"/></patternFill></fill>`),
      ]) +
      list('borders', ['<border><left/><right/><top/><bottom/><diagonal/></border>']) +
      list('cellStyleXfs', ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>']) +
      list('cellXfs', [...this.styles.keys()]) +
      list('cellStyles', ['<cellStyle name="Normal" xfId="0" builtinId="0"/>']) +
      '</styleSheet>'
    );
  }
}

/** Widths that show most of the content, from the texts of the first rows. */
export function columnWidths(columns: number, samples: Iterable<readonly string[]>): number[] {
  const widths = Array.from({ length: columns }, () => 8);
  for (const row of samples) {
    row.forEach((text, column) => {
      // A few hundred characters settle it: no column gets wider than the limit below.
      const longest = Math.max(...text.slice(0, 200).split('\n').map(displayWidth));
      if (longest + 3 > (widths[column] ?? Infinity)) widths[column] = longest + 3;
    });
  }
  return widths.map((width) => Math.min(width, 48));
}

/**
 * Write a workbook into an empty file. Text is always text: nothing becomes a formula or a link. `sourceColumns` is
 * remembered so that the file can be read again as input (see `SOURCE_COLUMNS_PROPERTY`). Returns how many cells were too
 * long for Excel and were cut.
 */
export function writeWorkbook(fd: number, sheets: readonly SheetContent[], sourceColumns: number): { cutCells: number } {
  const zip = new ZipWriter(fd);
  const styles = new StyleSheet();
  let cutCells = 0;

  const cellXml = (address: string, { value, style = {} }: StyledCell): string => {
    if (value === null || value === '' || (value instanceof Date && Number.isNaN(value.getTime()))) {
      return style.fill === undefined ? '' : `<c r="${address}" s="${styles.index(style, false)}"/>`;
    }
    const plain = (quoted = false): string => {
      const index = styles.index(style, quoted);
      return index === 0 ? '' : ` s="${index}"`;
    };
    if (typeof value === 'number') return `<c r="${address}"${plain()}><v>${value}</v></c>`;
    if (typeof value === 'boolean') return `<c r="${address}"${plain()} t="b"><v>${value ? 1 : 0}</v></c>`;
    if (value instanceof Date) {
      const dated = style.format === undefined ? { ...style, format: DEFAULT_DATE_FORMAT } : style;
      return `<c r="${address}" s="${styles.index(dated, false)}"><v>${toSerial(value)}</v></c>`;
    }
    let text = value;
    if (text.length > MAX_CELL_TEXT) {
      text = cutText(text);
      cutCells += 1;
    }
    return `<c r="${address}"${plain(LOOKS_LIKE_VALUE.test(text))} t="inlineStr"><is><t xml:space="preserve">${escapeText(text)}</t></is></c>`;
  };

  function* sheetXml(sheet: SheetContent, first: boolean): Generator<string> {
    const { table } = sheet;
    const frozen = table === undefined ? '' : `<pane ySplit="${table.headerRow}" topLeftCell="A${table.headerRow + 1}" activePane="bottomLeft" state="frozen"/>`;
    yield `${XML}<worksheet xmlns="${MAIN}"><sheetViews><sheetView${first ? ' tabSelected="1"' : ''} workbookViewId="0">${frozen}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>`;
    yield `<cols>${sheet.widths.map((width, n) => `<col min="${n + 1}" max="${n + 1}" width="${width}" customWidth="1"/>`).join('')}</cols><sheetData>`;
    const letters = sheet.widths.map((_, n) => columnLetters(n + 1));
    let number = 0;
    for (const row of sheet.rows()) {
      number += 1;
      let xml = '';
      for (let n = 0; n < row.length; n += 1) {
        const cell = row[n];
        if (cell !== undefined) xml += cellXml(`${letters[n] ?? columnLetters(n + 1)}${number}`, cell);
      }
      if (xml !== '') yield `<row r="${number}">${xml}</row>`;
    }
    yield `</sheetData>${table !== undefined && hasFilter(table) ? `<autoFilter ref="${filterRange(table)}"/>${ignoredErrors(table, sheet.phoneColumns)}` : ''}</worksheet>`;
  }

  // First, as Office does: some programs tell the kind of file by it.
  const type = 'application/vnd.openxmlformats-officedocument';
  const part = (name: string, content: string): string => `<Override PartName="/${name}" ContentType="${type}.${content}+xml"/>`;
  zip.add('[Content_Types].xml', [
    `${XML}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`,
    '<Default Extension="xml" ContentType="application/xml"/>',
    part('xl/workbook.xml', 'spreadsheetml.sheet.main'),
    ...sheets.map((_, n) => part(`xl/worksheets/sheet${n + 1}.xml`, 'spreadsheetml.worksheet')),
    part('xl/styles.xml', 'spreadsheetml.styles'),
    part('docProps/app.xml', 'extended-properties'),
    part('docProps/custom.xml', 'custom-properties'),
    '</Types>',
  ]);

  const relation = (id: number, type: string, target: string): string => `<Relationship Id="rId${id}" Type="${type}" Target="${target}"/>`;
  // Excel expects this name to go with filter buttons; without it other programs show none.
  const filters = sheets.flatMap(({ name, table }, n) =>
    table === undefined || !hasFilter(table)
      ? []
      : [`<definedName name="_xlnm._FilterDatabase" localSheetId="${n}" hidden="1">'${escapeXml(name.replaceAll("'", "''"))}'!${filterRange(table, '$')}</definedName>`],
  );
  zip.add('xl/workbook.xml', [
    `${XML}<workbook xmlns="${MAIN}" xmlns:r="${RELATIONS}"><bookViews><workbookView/></bookViews><sheets>`,
    ...sheets.map(({ name }, n) => `<sheet name="${escapeXml(name)}" sheetId="${n + 1}" r:id="rId${n + 1}"/>`),
    `</sheets>${filters.length === 0 ? '' : `<definedNames>${filters.join('')}</definedNames>`}</workbook>`,
  ]);
  zip.add('xl/_rels/workbook.xml.rels', [
    `${XML}<Relationships xmlns="${PACKAGE}/relationships">`,
    ...sheets.map((_, n) => relation(n + 1, `${RELATIONS}/worksheet`, `worksheets/sheet${n + 1}.xml`)),
    relation(sheets.length + 1, `${RELATIONS}/styles`, 'styles.xml'),
    '</Relationships>',
  ]);
  zip.add('docProps/app.xml', [
    `${XML}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>${APPLICATION}</Application></Properties>`,
  ]);
  zip.add('docProps/custom.xml', [
    `${XML}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">` +
      `<property fmtid="{D5CDD505-2E9C-101B-9397-08002B2CF9AE}" pid="2" name="${SOURCE_COLUMNS_PROPERTY}"><vt:i4>${sourceColumns}</vt:i4></property></Properties>`,
  ]);
  zip.add('_rels/.rels', [
    `${XML}<Relationships xmlns="${PACKAGE}/relationships">`,
    relation(1, `${RELATIONS}/officeDocument`, 'xl/workbook.xml'),
    relation(2, `${RELATIONS}/extended-properties`, 'docProps/app.xml'),
    relation(3, `${RELATIONS}/custom-properties`, 'docProps/custom.xml'),
    '</Relationships>',
  ]);
  sheets.forEach((sheet, n) => zip.add(`xl/worksheets/sheet${n + 1}.xml`, sheetXml(sheet, n === 0)));
  // Last, because the sheets decide which looks exist.
  zip.add('xl/styles.xml', [styles.xml()]);
  zip.finish();
  return { cutCells };
}

type SheetTable = NonNullable<SheetContent['table']>;

/** Titles alone have nothing to filter. */
const hasFilter = ({ headerRow, rows }: SheetTable): boolean => rows > headerRow;

function ignoredErrors({ headerRow, rows }: SheetTable, columns: readonly number[] = []): string {
  const ranges = columns.map((column) => `${columnLetters(column)}${headerRow + 1}:${columnLetters(column)}${rows}`);
  return ranges.length === 0 ? '' : `<ignoredErrors><ignoredError sqref="${ranges.join(' ')}" numberStoredAsText="1"/></ignoredErrors>`;
}

function filterRange({ headerRow, columns, rows }: SheetTable, fixed: '' | '$' = ''): string {
  return `${fixed}A${fixed}${headerRow}:${fixed}${columnLetters(columns)}${fixed}${rows}`;
}
