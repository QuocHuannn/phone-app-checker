import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';
import { posix } from 'node:path';
import type { Cell, NumberFormat } from './table.ts';
import { UserError } from './user-error.ts';
import { storedZip, ZipError, ZipReader, type ZipEntry } from './zip.ts';

/** Limits of a sheet in Excel itself. */
export const MAX_ROWS = 1_048_576;
export const MAX_COLUMNS = 16_384;
/** Written as the program that made the workbook. A spreadsheet program puts its own name there when it saves, so ours means nobody changed the file. */
export const APPLICATION = 'Phone App Checker';
/** Property of a workbook of ours: how many columns of the main sheet came from the customer. It survives a save in another program. */
export const SOURCE_COLUMNS_PROPERTY = 'PhoneAppCheckerColumns';

/** Unpacked size of the parts that are read. Reading takes about seven times as much memory. */
const MAX_UNPACKED = 200 * 1024 * 1024;
/** Cells of the rectangle that holds all data. One stray cell far to the right would otherwise fill the memory with blanks. */
const MAX_AREA = 20_000_000;
const MEGABYTE = 1024 * 1024;

/** What the first bytes say about a file, whatever its name is. */
export type FileContent = 'workbook' | 'old_excel' | 'markup' | 'other';

/** `other` includes a file that cannot be opened: whoever reads it next says why. */
export function fileContent(path: string): FileContent {
  const head = Buffer.alloc(512);
  let length: number;
  try {
    const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      length = readSync(fd, head, 0, head.length, 0);
    } finally {
      closeSync(fd);
    }
  } catch {
    return 'other';
  }
  if (length >= 4 && head.readUInt16BE(0) === 0x504b && [0x0304, 0x0506].includes(head.readUInt16BE(2))) return 'workbook';
  if (length >= 8 && head.readBigUInt64BE(0) === 0xd0cf11e0a1b11ae1n) return 'old_excel';
  // Web shops export an HTML table under the name `customers.xls`.
  return /^\uFEFF?\s*<(?:!doctype|html|table|\?xml|meta)/i.test(head.toString('utf8', 0, length)) ? 'markup' : 'other';
}

export interface SheetInfo {
  /** 1-based position in the workbook, hidden sheets included. */
  index: number;
  name: string;
  hidden: boolean;
}

/** One number format in use, and the first cell that shows it. */
export interface FormatUse {
  /** 0-based. */
  row: number;
  column: number;
  text: boolean;
  format: NumberFormat;
}

export interface SheetRows {
  sheet: SheetInfo;
  /** Row n of the sheet is `rows[n - 1]`. */
  rows: Cell[][];
  /** In row order; at most one per column, format and kind. */
  formats: FormatUse[];
}

interface SheetPart extends SheetInfo {
  path: string;
}

const PREFIX = '(?:[\\w.-]+:)?';
const ATTRIBUTES = `((?:\\s+[\\w:.-]+\\s*=\\s*(?:"[^"<]*"|'[^'<]*'))*)\\s*`;

/** Attributes of every `<name ...>` in a small part of the workbook, without namespace prefixes. */
function tags(xml: string, name: string): Record<string, string>[] {
  return Array.from(xml.matchAll(new RegExp(`<${PREFIX}${name}${ATTRIBUTES}/?>`, 'g')), (match) => attributesOf(match[1] ?? ''));
}

function attributesOf(text: string): Record<string, string> {
  const attributes: Record<string, string> = Object.create(null) as Record<string, string>;
  // The whole name in one piece: looking for an optional prefix in it takes hours when a name is millions of letters long.
  for (const [, name = '', quoted, single] of text.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attributes[name.slice(name.lastIndexOf(':') + 1)] = decodeXml(quoted ?? single ?? '');
  return attributes;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodeXml(text: string): string {
  return text
    .replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (whole, hex: string | undefined, decimal: string | undefined, name: string | undefined) => {
      if (name !== undefined) return ENTITIES[name] ?? whole;
      const code = hex === undefined ? Number(decimal) : Number.parseInt(hex, 16);
      return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    })
    .replace(/_x([0-9a-f]{4})_/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
}

/** The number format of each cell style, by the index cells refer to it with; undefined = shown as it is. */
function readFormats(xml: string): (NumberFormat | undefined)[] {
  const custom = new Map(tags(xml, 'numFmt').map(({ numFmtId, formatCode }) => [Number(numFmtId), formatCode ?? '']));
  const start = xml.search(/<(?:[\w.-]+:)?cellXfs[\s>]/);
  const length = xml.slice(Math.max(0, start)).search(/<\/(?:[\w.-]+:)?cellXfs\s*>/);
  if (start < 0 || length < 0) return [];
  return tags(xml.slice(start, start + length), 'xf').map(({ numFmtId }) => {
    const id = Number(numFmtId ?? 0);
    const code = custom.get(id);
    // LibreOffice lists "General", which means none, among the custom ones.
    if (code !== undefined) return code === '' || code.toLowerCase() === 'general' ? undefined : code;
    return id > 0 && id < 164 ? id : undefined;
  });
}

interface SheetScan {
  /** Rows and columns up to the last cell with something in it. */
  rows: number;
  columns: number;
  uses: { row: number; column: number; style: number; text: boolean }[];
  /** Cells whose formula failed: the library gives them back empty. */
  errors: { row: number; column: number; text: string }[];
}

const TAG_START = /<(?:[\w.-]+:)?(row|c)(?=[\s/>])/g;
/** The form Excel, LibreOffice and most other programs write; any other is taken apart attribute by attribute. */
const PLAIN_CELL = /\s+r="([A-Z]{1,3})([1-9]\d{0,6})"(?:\s+s="(\d{1,6})")?(?:\s+t="(\w+)")?\s*(\/?)>/y;
const ANY_TAG = new RegExp(`${ATTRIBUTES}(/?)>`, 'y');
const TEXT_TYPES = ['s', 'str', 'inlineStr'];

/**
 * Walk over the cells of a sheet before the library does. It fills every gap between row and column numbers with blanks, so
 * a damaged or stray number could keep it busy for hours; and it drops number formats and the text of error cells.
 */
function scanSheet(content: Buffer): SheetScan {
  const scan: SheetScan = { rows: 0, columns: 0, uses: [], errors: [] };
  const used = new Set<string>();
  let row = 0;
  let rowKnown = false;
  let column = 0;
  for (const { start, end } of pieces(content)) {
    // One byte per character: all tags are ASCII, and the other text is not looked at.
    const xml = content.toString('latin1', start, end);
    TAG_START.lastIndex = 0;
    for (let tag = TAG_START.exec(xml); tag !== null; tag = TAG_START.exec(xml)) {
      let style = 0;
      let type = 'n';
      let empty: boolean;
      PLAIN_CELL.lastIndex = TAG_START.lastIndex;
      const plain = tag[1] === 'c' ? PLAIN_CELL.exec(xml) : null;
      if (plain !== null) {
        column = columnNumber(plain[1] as string);
        if (!rowKnown) row = Number(plain[2]);
        if (plain[3] !== undefined) style = Number(plain[3]);
        if (plain[4] !== undefined) type = plain[4];
        empty = plain[5] === '/';
        TAG_START.lastIndex = PLAIN_CELL.lastIndex;
      } else {
        ANY_TAG.lastIndex = TAG_START.lastIndex;
        const any = ANY_TAG.exec(xml);
        if (any === null) throw new ZipError('a cell of the sheet is damaged');
        TAG_START.lastIndex = ANY_TAG.lastIndex;
        const attributes = attributesOf(any[1] ?? '');
        if (tag[1] === 'row') {
          rowKnown = attributes.r !== undefined;
          if (attributes.r !== undefined && !/^[1-9]\d{0,6}$/.test(attributes.r)) throw new ZipError('a row number of the sheet is damaged');
          row = attributes.r === undefined ? row + 1 : Number(attributes.r);
          column = 0;
          if (row > MAX_ROWS) throw new ZipError('a row number of the sheet is damaged');
          continue;
        }
        const address = attributes.r === undefined ? undefined : /^([A-Z]{1,3})([1-9]\d{0,6})$/.exec(attributes.r);
        if (address === null) throw new ZipError('a cell address of the sheet is damaged');
        column = address === undefined ? column + 1 : columnNumber(address[1] as string);
        if (address !== undefined && !rowKnown) row = Number(address[2]);
        style = Number(attributes.s ?? 0);
        type = attributes.t ?? 'n';
        empty = any[2] === '/';
      }
      if (row > MAX_ROWS || column > MAX_COLUMNS) throw new ZipError('a cell address of the sheet is damaged');
      if (empty) continue;
      if (row > scan.rows) scan.rows = row;
      if (column > scan.columns) scan.columns = column;
      const text = TEXT_TYPES.includes(type);
      if (type === 'e') scan.errors.push({ row, column, text: errorText(content, start + TAG_START.lastIndex) });
      else if (style > 0 && (text || type === 'n' || type === 'd')) {
        const use = `${column} ${style} ${text ? 't' : 'n'}`;
        if (!used.has(use)) {
          used.add(use);
          scan.uses.push({ row, column, style, text });
        }
      }
    }
  }
  return scan;
}

const PIECE = 4 * MEGABYTE;
const LESS_THAN = 0x3c;

/** Where to cut XML in front of a tag every few megabytes, so that it is not in memory a second time as text. */
function* pieces(content: Buffer): Generator<{ start: number; end: number }> {
  for (let start = 0; start < content.length; ) {
    let end = start + PIECE;
    if (end < content.length) {
      end = content.lastIndexOf(LESS_THAN, end);
      if (end <= start) end = content.indexOf(LESS_THAN, start + PIECE);
    }
    if (end < 0 || end > content.length) end = content.length;
    yield { start, end };
    start = end;
  }
}

function columnNumber(letters: string): number {
  let number = 0;
  for (let i = 0; i < letters.length; i += 1) number = number * 26 + letters.charCodeAt(i) - 64;
  return number;
}

/** From the end of a cell's tag to its value, over the formula in between. */
const ERROR_VALUE = /^(?:(?!<\/(?:[\w.-]+:)?c>)[\s\S])*?<(?:[\w.-]+:)?v\s*>([^<]*)</;
const MAX_ERROR_CELL = 10_000;

function errorText(content: Buffer, at: number): string {
  return ERROR_VALUE.exec(content.toString('latin1', at, at + MAX_ERROR_CELL))?.[1]?.trim() || '#ERROR!';
}

/** A copy of `text` that stands alone: a piece cut from the XML keeps all of it in memory, twice the size of the sheet. */
const detach = (text: string): string => ` ${text}`.slice(1);

/** Who wrote a workbook: `ours` = this program, and nobody saved it since; `edited` = ours, saved by another program since. */
export type WorkbookOrigin = 'ours' | 'edited' | 'foreign';

/** `foreign` as well for anything that cannot be read. */
export function workbookOrigin(path: string): WorkbookOrigin {
  try {
    const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      const zip = new ZipReader(fd, fstatSync(fd).size);
      const holds = (part: string, text: string): boolean => {
        const entry = zip.entry(part);
        return entry !== undefined && entry.size < MEGABYTE && zip.read(entry).toString('utf8').includes(text);
      };
      if (holds('docProps/app.xml', `<Application>${APPLICATION}</Application>`)) return 'ours';
      return holds('docProps/custom.xml', `name="${SOURCE_COLUMNS_PROPERTY}"`) ? 'edited' : 'foreign';
    } finally {
      closeSync(fd);
    }
  } catch {
    return 'foreign';
  }
}

/** The end of a cell, a shared text, a value or a formula: what follows belongs to something else. */
const CELL_END = /<\/(?:[\w.-]+:)?(?:c|si|is|v|f|comment)\s*>/g;
/** A number a program wrote as `8.4901234567E10`. */
const SCIENTIFIC = />(\d(?:\.\d+)?[eE]\+?\d{1,2})</g;

/**
 * All text of a workbook in pieces, for a search: every sheet (hidden ones too), comments and shared texts, with cells
 * divided by a bar and the parts of one text joined. A `UserError` or `ZipError` when a part cannot be read: then nothing
 * can be said about the file.
 */
export function* workbookText(path: string): Generator<string> {
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const zip = new ZipReader(fd, fstatSync(fd).size);
    const parts = zip.all().filter(({ name }) => /\.xml$/i.test(name));
    if (!parts.some(({ name }) => /worksheets\/[^/]+$/i.test(name))) throw new UserError('excelNotWorkbook', []);
    for (const part of parts) {
      if (part.size > MAX_UNPACKED) throw new UserError('excelTooBig', [{ size: Math.ceil(part.size / MEGABYTE), limit: MAX_UNPACKED / MEGABYTE }]);
      const content = zip.read(part);
      for (const { start, end } of pieces(content)) {
        const xml = content.toString('utf8', start, end);
        yield decodeXml(xml.replace(SCIENTIFIC, (_, number: string) => `>${Number(number)}<`).replace(CELL_END, '|').replace(/<[^>]*>/g, ''));
      }
      yield '|';
    }
  } finally {
    closeSync(fd);
  }
}

const RELATION_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** A workbook that is open for reading. Everything it cannot make sense of is a `UserError` that says what to do. */
export class Workbook {
  readonly sheets: readonly SheetInfo[];
  /** How many columns of the main sheet were the customer's, when this program made the workbook. */
  readonly sourceColumns: number | undefined;
  private readonly zip: ZipReader;
  private readonly parts: readonly SheetPart[];
  private readonly sharedStrings: ZipEntry | undefined;
  private readonly styles: ZipEntry | undefined;
  private readonly date1904: boolean;

  private constructor(zip: ZipReader) {
    this.zip = zip;
    const main = tags(this.text('_rels/.rels') ?? '', 'Relationship').find(({ Type }) => Type?.endsWith('/officeDocument') === true)?.Target;
    const path = posix.join('/', main ?? 'xl/workbook.xml').slice(1);
    const xml = this.text(path);
    // Another kind of zip file: a Word document, a Numbers or OpenDocument table, a binary workbook (.xlsb).
    if (xml === undefined || !path.toLowerCase().endsWith('.xml')) throw new UserError('excelNotWorkbook', []);
    const folder = posix.dirname(path);
    const relations = tags(this.text(`${folder}/_rels/${posix.basename(path)}.rels`) ?? '', 'Relationship').map(({ Id, Type, Target }) => ({
      id: Id,
      type: Type?.slice(Type.lastIndexOf('/') + 1),
      path: (Target?.startsWith('/') === true ? posix.normalize(Target) : posix.join('/', folder, Target ?? '')).slice(1),
    }));
    const worksheets = new Map(relations.flatMap(({ id, type, path: target }) => (type === 'worksheet' ? [[id, target] as const] : [])));
    this.parts = tags(xml, 'sheet').flatMap(({ name, state, id }, n) => {
      const target = worksheets.get(id);
      return target === undefined ? [] : [{ index: n + 1, name: name ?? '', hidden: state === 'hidden' || state === 'veryHidden', path: target }];
    });
    this.sheets = this.parts.map(({ index, name, hidden }) => ({ index, name, hidden }));
    if (this.sheets.length === 0) throw new UserError('excelNotWorkbook', []);
    const pathOf = (type: string): string | undefined => relations.find((relation) => relation.type === type)?.path;
    this.sharedStrings = this.zip.entry(pathOf('sharedStrings') ?? `${folder}/sharedStrings.xml`);
    this.styles = this.zip.entry(pathOf('styles') ?? `${folder}/styles.xml`);
    this.date1904 = ['1', 'true'].includes(tags(xml, 'workbookPr')[0]?.date1904 ?? '');
    const columns = new RegExp(`name="${SOURCE_COLUMNS_PROPERTY}"[^>]*>\\s*<[^>]*>\\s*([1-9]\\d{0,4})\\s*<`).exec(this.text('docProps/custom.xml') ?? '')?.[1];
    this.sourceColumns = columns === undefined ? undefined : Number(columns);
  }

  /** Open the workbook at `path` for the time of `use`. */
  static async read<T>(path: string, use: (workbook: Workbook) => T | Promise<T>): Promise<T> {
    const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      return await use(new Workbook(new ZipReader(fd, fstatSync(fd).size)));
    } catch (error) {
      throw error instanceof ZipError ? new UserError('excelDamaged', [], { cause: error }) : error;
    } finally {
      closeSync(fd);
    }
  }

  /** The rows of these sheets. All of them together must fit in memory, so ask for no more than needed. */
  async readSheets(wanted: readonly SheetInfo[]): Promise<SheetRows[]> {
    const parts = wanted.map(({ index }) => {
      const part = this.parts.find((sheet) => sheet.index === index);
      const entry = part === undefined ? undefined : this.zip.entry(part.path);
      if (part === undefined || entry === undefined) throw new ZipError(`sheet ${index} is missing`);
      return entry;
    });
    const size = [...parts, this.sharedStrings, this.styles].reduce((total, entry) => total + (entry?.size ?? 0), 0);
    if (size > MAX_UNPACKED) throw new UserError('excelTooBig', [{ size: Math.ceil(size / MEGABYTE), limit: MAX_UNPACKED / MEGABYTE }]);
    const styles = this.styles === undefined ? undefined : this.zip.read(this.styles);
    const formats = styles === undefined ? [] : readFormats(styles.toString('utf8'));
    const contents = parts.map((entry) => this.zip.read(entry));
    const scans = contents.map(scanSheet);
    if (scans.reduce((area, scan) => area + scan.rows * scan.columns, 0) > MAX_AREA) throw new UserError('excelTooSpread', []);

    const sheets = await this.parse(contents, styles);
    return wanted.map((sheet, n) => {
      const rows = sheets[n] ?? [];
      const scan = scans[n] as SheetScan;
      for (const { row, column, text } of scan.errors) {
        while (rows.length < row) rows.push([]);
        const cells = rows[row - 1] as Cell[];
        while (cells.length < column) cells.push(null);
        cells[column - 1] = text;
      }
      return {
        sheet,
        rows,
        formats: scan.uses.flatMap(({ row, column, style, text }) => {
          const format = formats[style];
          return format === undefined ? [] : [{ row: row - 1, column: column - 1, text, format }];
        }),
      };
    });
  }

  /**
   * Let the library read the cells. It gets a small workbook made of the parts already unpacked and checked here, so it never
   * meets a zip that unpacks to more than it says, nor the parts nobody asked for. Empties `sheets`: the small workbook has
   * a copy, and one of a large sheet is enough.
   */
  private async parse(sheets: Buffer[], styles: Buffer | undefined): Promise<Cell[][][]> {
    const relation = (id: string, type: string, target: string): string => `<Relationship Id="${id}" Type="${RELATION_TYPE}/${type}" Target="${target}"/>`;
    const files: [string, Buffer][] = [
      [
        'xl/workbook.xml',
        Buffer.from(
          `<workbook xmlns:r="${RELATION_TYPE}"><workbookPr date1904="${this.date1904 ? 1 : 0}"/><sheets>` +
            `${sheets.map((_, n) => `<sheet name="${n + 1}" sheetId="${n + 1}" r:id="s${n + 1}"/>`).join('')}</sheets></workbook>`,
        ),
      ],
      [
        'xl/_rels/workbook.xml.rels',
        Buffer.from(
          `<Relationships>${sheets.map((_, n) => relation(`s${n + 1}`, 'worksheet', `s${n + 1}.xml`)).join('')}` +
            `${relation('t', 'sharedStrings', 'sharedStrings.xml')}${relation('f', 'styles', 'styles.xml')}</Relationships>`,
        ),
      ],
      ...sheets.map((content, n): [string, Buffer] => [`xl/s${n + 1}.xml`, content]),
    ];
    if (this.sharedStrings !== undefined) files.push(['xl/sharedStrings.xml', this.zip.read(this.sharedStrings)]);
    if (styles !== undefined) files.push(['xl/styles.xml', styles]);
    // Loaded here because most commands never see a workbook.
    const { default: readWorkbook } = await import('read-excel-file/universal-single-thread');
    const pack = (): Buffer => {
      const workbook = storedZip(files);
      sheets.length = 0;
      files.length = 0;
      return workbook;
    };
    try {
      // Not kept in a variable: the library lets go of it as soon as it is unpacked.
      const read = await readWorkbook(pack(), { trim: false });
      return read.map(({ data }) => {
        for (const row of data) {
          for (let column = 0; column < row.length; column += 1) {
            const cell = row[column];
            if (typeof cell === 'string') row[column] = detach(cell);
          }
        }
        return data;
      });
    } catch (error) {
      throw new UserError('excelDamaged', [], { cause: error });
    }
  }

  private text(name: string): string | undefined {
    const entry = this.zip.entry(name);
    if (entry === undefined) return undefined;
    if (entry.size > MAX_UNPACKED) throw new UserError('excelTooBig', [{ size: Math.ceil(entry.size / MEGABYTE), limit: MAX_UNPACKED / MEGABYTE }]);
    return this.zip.read(entry).toString('utf8');
  }
}
