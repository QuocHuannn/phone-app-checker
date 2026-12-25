import { closeSync, fstatSync, openSync, writeFileSync } from 'node:fs';
import type { Cell, NumberFormat } from '../../src/table.ts';
import { writeWorkbook } from '../../src/xlsx-write.ts';
import { storedZip, ZipReader } from '../../src/zip.ts';

export interface TestSheet {
  name: string;
  rows: readonly (readonly (Cell | undefined)[])[];
  /** Number format per column. */
  formats?: Record<number, NumberFormat>;
}

/** A workbook with these cells. It counts as made by another program unless `sourceColumns` says how many columns were the customer's. */
export function writeTestWorkbook(path: string, sheets: readonly TestSheet[], sourceColumns = 0): void {
  const fd = openSync(path, 'w', 0o600);
  try {
    writeWorkbook(
      fd,
      sheets.map(({ name, rows, formats = {} }) => ({
        name,
        rows: () => rows.map((row) => row.map((value, column) => (value === undefined ? undefined : { value, style: { format: formats[column] } }))),
        widths: [12],
      })),
      sourceColumns,
    );
  } finally {
    closeSync(fd);
  }
}

/** The text of one file inside a workbook, on every platform. */
export function readPart(path: string, name: string): string {
  const fd = openSync(path, 'r');
  try {
    const zip = new ZipReader(fd, fstatSync(fd).size);
    const entry = zip.entry(name);
    if (entry === undefined) throw new Error(`${name} is not in ${path}`);
    return zip.read(entry).toString('utf8');
  } finally {
    closeSync(fd);
  }
}

const RELATIONS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

export interface RawWorkbook {
  /** Content of `<sheetData>`, per sheet. */
  sheets: readonly { name: string; data: string; state?: string }[];
  sharedStrings?: readonly string[];
  /** Number format id per cell style; custom ones are `[id, code]`. */
  styles?: readonly (number | readonly [id: number, code: string])[];
  date1904?: boolean;
}

/** The files of a workbook as other programs write them, for what our own writer never does. */
export function rawWorkbookFiles({ sheets, sharedStrings, styles, date1904 }: RawWorkbook): [string, Buffer][] {
  const files: [string, string][] = [
    ['_rels/.rels', `<Relationships><Relationship Id="r1" Type="${RELATIONS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    [
      'xl/workbook.xml',
      `<workbook xmlns:r="${RELATIONS}"><workbookPr${date1904 === true ? ' date1904="1"' : ''}/><sheets>` +
        `${sheets.map(({ name, state }, n) => `<sheet name="${name}" sheetId="${n + 1}"${state === undefined ? '' : ` state="${state}"`} r:id="r${n + 1}"/>`).join('')}</sheets></workbook>`,
    ],
    [
      'xl/_rels/workbook.xml.rels',
      `<Relationships>${sheets.map((_, n) => `<Relationship Id="r${n + 1}" Type="${RELATIONS}/worksheet" Target="worksheets/sheet${n + 1}.xml"/>`).join('')}</Relationships>`,
    ],
    ...sheets.map(({ data }, n): [string, string] => [`xl/worksheets/sheet${n + 1}.xml`, `<worksheet><sheetData>${data}</sheetData></worksheet>`]),
  ];
  if (sharedStrings !== undefined) files.push(['xl/sharedStrings.xml', `<sst>${sharedStrings.map((text) => `<si><t>${text}</t></si>`).join('')}</sst>`]);
  if (styles !== undefined) {
    const custom = styles.filter((style) => typeof style !== 'number');
    files.push([
      'xl/styles.xml',
      `<styleSheet><numFmts>${custom.map(([id, code]) => `<numFmt numFmtId="${id}" formatCode="${code}"/>`).join('')}</numFmts>` +
        `<cellXfs>${styles.map((style) => `<xf numFmtId="${typeof style === 'number' ? style : style[0]}"/>`).join('')}</cellXfs></styleSheet>`,
    ]);
  }
  return files.map(([name, text]) => [name, Buffer.from(text)]);
}

export function writeRawWorkbook(path: string, workbook: RawWorkbook): void {
  writeFileSync(path, storedZip(rawWorkbookFiles(workbook)));
}
