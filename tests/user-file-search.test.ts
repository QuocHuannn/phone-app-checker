import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NumberTrace } from '../src/number-trace.ts';
import { normalizePhone } from '../src/phone.ts';
import { erasePerson } from '../src/privacy.ts';
import { workbookOrigin } from '../src/xlsx-read.ts';
import { storedZip } from '../src/zip.ts';
import { commandEnv, type CommandEnv } from './helpers/command-env.ts';
import { rawWorkbookFiles, writeTestWorkbook } from './helpers/workbook.ts';

const PERSON = { e164: '+84901234567', country: 'VN' };
const MB = 1024 * 1024;
let env: CommandEnv;
let file: string;
beforeEach(() => {
  env = commandEnv();
  file = join(env.dir, 'list.xlsx');
});
afterEach(() => env.dispose());

/** What an erasure says about the file: contains the number, does not, or could not be searched (`undefined`). */
async function search(path = file, person = PERSON): Promise<boolean | undefined> {
  writeFileSync(join(env.dataDir, 'recent-files.json'), JSON.stringify({ enabled: true, files: [{ path, at: 1 }] }));
  const { userFiles } = await erasePerson(env.dataDir, person);
  expect(userFiles.map((found) => found.path)).toEqual([path]);
  return userFiles[0]?.contains;
}

/** A workbook with one harmless sheet, and these parts beside it. */
function workbookWith(parts: [string, string | Buffer][], data = '<row r="1"><c r="A1" t="inlineStr"><is><t>x</t></is></c></row>'): void {
  writeFileSync(file, storedZip([...rawWorkbookFiles({ sheets: [{ name: 'S', data }] }), ...parts.map(([name, content]): [string, Buffer] => [name, Buffer.from(content as string)])]));
}

describe('a workbook', () => {
  it('without the number is said to be without it, as this program and as others write it', async () => {
    writeTestWorkbook(file, [{ name: 'A', rows: [['0912345678', 912345678]] }], 1);
    expect(await search()).toBe(false);
    workbookWith([['docProps/thumbnail.jpeg', 'picture'], ['xl/printerSettings/printerSettings1.bin', Buffer.from('HP LaserJet', 'utf16le')], ['xl/media/', '']]);
    expect(await search()).toBe(false);
  });

  it('has the number in the name of a sheet', async () => {
    writeTestWorkbook(file, [{ name: '0901234567', rows: [['x']] }]);
    expect(await search()).toBe(true);
  });

  it.each<[string, string, string | Buffer]>([
    ['a filter value', 'xl/tables/table1.xml', '<table><filter val="0901 234 567"/></table>'],
    ['a link', 'xl/worksheets/_rels/sheet1.xml.rels', '<Relationships><Relationship Target="https://zalo.me/0901234567"/></Relationships>'],
    ['a link with escapes', 'xl/worksheets/_rels/sheet1.xml.rels', '<Relationships><Relationship Target="tel:%2B84%20901%20234%20567"/></Relationships>'],
    ['deleted rows in a pivot cache', 'xl/pivotCache/pivotCacheRecords1.xml', '<records><r><s v="0901234567"/></r></records>'],
    ['a pivot value that is a number', 'xl/pivotCache/pivotCacheRecords1.xml', '<records><r><n v="901234567"/></r></records>'],
    ['the properties, after another value', 'docProps/app.xml', '<P><vt:i4>1</vt:i4><vt:lpstr>0901234567</vt:lpstr></P>'],
    ['a drawing, in two runs', 'xl/drawings/drawing1.xml', '<a:p><a:r><a:rPr b="1"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:rPr><a:t>0901 23</a:t></a:r><a:r><a:t>4 567</a:t></a:r></a:p>'],
    ['a comment, in two runs', 'xl/comments1.xml', '<comment ref="A1"><text><r><t>0901</t></r><r><rPr><b/></rPr><t>234567</t></r></text></comment>'],
    ['an old comment', 'xl/drawings/vmlDrawing1.vml', '<xml><div>0901234567<br></div></xml>'],
    ['a CDATA section', 'xl/comments1.xml', '<text><r><t><![CDATA[0901]]></t></r><r><t><![CDATA[234567]]></t></r></text>'],
    ['a part in UTF-16', 'xl/comments1.xml', Buffer.from('\uFEFF<text><t>0901234567</t></text>', 'utf16le')],
    ['the name of a part', 'xl/0901234567.xml', '<x/>'],
    ['an embedded file that is not packed', 'xl/embeddings/oleObject1.bin', 'x 0901234567 y'],
  ])('has the number in %s', async (_name, part, content) => {
    workbookWith([[part, content]]);
    expect(await search()).toBe(true);
  });

  it('has it in one cell in several runs, also where a big part is cut to be read', async () => {
    const run = (text: string): string => `<r><rPr><sz val="11"/><color rgb="FF000000"/></rPr><t xml:space="preserve">${text}</t></r>`;
    const cell = `<row r="1"><c r="A1" t="inlineStr"><is>${run('0901 ')}${run('234')}${run('&#160;567')}</is></c></row>`;
    workbookWith([], cell);
    expect(await search()).toBe(true);
    for (const shift of [0, 60, 120, 180]) {
      workbookWith([], `<!--${'x'.repeat(4 * MB - 180 - shift)}-->${cell}`);
      expect(await search(), `shift ${shift}`).toBe(true);
    }
  });

  it('does not glue what stands in two places into the number', async () => {
    workbookWith([['docProps/app.xml', '<P><a>0901</a><b>234567</b></P>']], '<row r="1"><c r="A1"><v>0901</v></c><c r="B1"><v>234567</v></c><c r="C1" t="inlineStr"><is><t>84|901,234</t></is></c></row>');
    expect(await search()).toBe(false);
  });

  it.each<[string, string, string | Buffer]>([
    ['an embedded file', 'xl/embeddings/Workbook1.xlsx', 'PK packed'],
    ['a picture', 'xl/media/image1.png', 'pixels'],
    ['macros', 'xl/vbaProject.bin', 'packed'],
    ['a kind of part it does not know', 'xl/mystery', 'x'],
    ['damaged XML', 'xl/comments1.xml', '<text <t>x</t>'],
    ['XML with definitions of its own', 'xl/comments1.xml', '<!DOCTYPE x [<!ENTITY a "0901">]><t>&a;234567</t>'],
    ['XML in an old encoding', 'xl/comments1.xml', Buffer.from('<t>Ren\u00e9</t>', 'latin1')],
    ['XML in UTF-16 that does not say so', 'xl/comments1.xml', Buffer.from('<t>0912345678</t>', 'utf16le')],
  ])('with %s could not be searched, unless the number is found elsewhere in it', async (_name, part, content) => {
    workbookWith([[part, content]]);
    expect(await search()).toBeUndefined();
    workbookWith([[part, content], ['xl/zlast.xml', '<t>0901234567</t>']]);
    expect(await search()).toBe(true);
  });

  it('with two parts of one name is searched in both', async () => {
    workbookWith([['xl/a.xml', '<t>0901234567</t>'], ['xl/a.xml', '<t>x</t>']]);
    expect(await search()).toBe(true);
  });

  it('is not searched beyond the limit for all parts together', { timeout: 20_000 }, async () => {
    const part = Buffer.alloc(70 * MB, 0x20);
    writeFileSync(file, storedZip([...rawWorkbookFiles({ sheets: [{ name: 'S', data: '' }] }), ['xl/1.xml', part], ['xl/2.xml', part], ['xl/3.xml', part]]));
    expect(await search()).toBeUndefined();
  });
});

describe('a crafted workbook does not keep the program busy', () => {
  it.each([
    ['of <', '<'.repeat(4 * MB)],
    ['of < and quotes', '<a b="'.repeat(MB)],
    ['of open comments', '<!--'.repeat(MB)],
    ['of tags', '<a>'.repeat(1.5 * MB)],
    ['of ampersands and digits', `<t>${'&#4'.repeat(MB)}${'0 '.repeat(MB)}${'%'.repeat(MB)}</t>`],
  ])('with megabytes %s', { timeout: 10_000 }, async (_name, content) => {
    workbookWith([['xl/x.xml', content]]);
    const contains = await search();
    if (!/tags|digits/.test(_name)) expect(contains).toBeUndefined();
  });

  it('when it is opened as an input or a result', { timeout: 5000 }, async () => {
    const { readPhoneFile } = await import('../src/input.ts');
    const property = 'name="PhoneAppCheckerColumns"';
    workbookWith([['docProps/custom.xml', `<${`${property} `.repeat(300_000)}`]], '<row r="1"><c r="A1"><v>901234567</v></c></row>');
    expect((await readPhoneFile(file, { defaultRegion: 'VN' })).entries).toHaveLength(1);
    expect(workbookOrigin(file)).toBe('foreign');
  });
});

describe('separators and spellings', () => {
  const trace = new NumberTrace(PERSON);

  it.each([
    '(0901) - 234 567',
    '0901 --- 234 ... 567',
    '+84 ( 0 ) - 901 / 234 / 567',
    `0901${' '.repeat(100)}234567`,
    '84,901,234,567',
    "84'901'234'567",
    '84 901 | 234 | 567',
    '+8 4 9 0 1 2 3 4 5 6 7',
    '0901\u30fc\u30fc234\uff0f\uff0f567',
  ])('%j is read as the number, so it is found', (text) => {
    expect(normalizePhone(text, 'VN')?.e164).toBe(PERSON.e164);
    expect(trace.inText(text)).toBe(true);
    expect(trace.inText(`Lan; ${text}; VIP`)).toBe(true);
    expect(trace.mask(text).replace(/\D/g, '')).not.toContain('901234567');
  });

  it.each([
    ['HU', '+36201234567', '06 20 123 4567'],
    ['HU', '+36201234567', '06201234567'],
    ['AR', '+5491123456789', '011 15-2345-6789'],
  ])('a national way to write it in %s is found', (country, e164, text) => {
    expect(normalizePhone(text, country)?.e164).toBe(e164);
    expect(new NumberTrace({ e164, country }).inText(`Eva: ${text} (home)`)).toBe(true);
    expect(new NumberTrace({ e164, country }).inText('Eva: 0912 345 678')).toBe(false);
  });

  it('5 MB of separators take no time, and the number is found across them', { timeout: 10_000 }, async () => {
    const list = join(env.dir, 'list.csv');
    for (const separators of [' ', '-', '( ', '| ', '. \n']) {
      const gap = separators.repeat((5 * MB) / separators.length);
      writeFileSync(list, `phone\n${gap}\n`);
      expect(await search(list)).toBe(false);
      writeFileSync(list, `phone\n+84 901${gap}234567\n`);
      expect(await search(list)).toBe(true);
    }
    expect(trace.inText('0 '.repeat(2.5 * MB))).toBe(false);
    expect(trace.inText('8 4 9 '.repeat(MB))).toBe(false);
  });

  it('a web page under the name of a list could not be searched', async () => {
    const page = join(env.dir, 'customers.xls');
    writeFileSync(page, '<html><td>0901&nbsp;234&nbsp;567</td></html>');
    expect(await search(page)).toBeUndefined();
  });
});

it.skipIf(process.platform === 'win32')('Ctrl+C ends an erasure that only searches', { timeout: 20_000 }, async () => {
  const list = join(env.dir, 'list.csv');
  mkdirSync(env.dataDir, { recursive: true });
  writeFileSync(list, 'phone\n0912345678\n');
  writeFileSync(join(env.dataDir, 'recent-files.json'), JSON.stringify({ enabled: true, files: [{ path: list, at: 1 }] }));
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', fileURLToPath(new URL('./fixtures/erase-interrupted.ts', import.meta.url)), env.dataDir, PERSON.e164], { stdio: ['ignore', 'pipe', 'inherit'] });
  const said: string[] = [];
  child.stdout.on('data', (chunk: Buffer) => said.push(chunk.toString()));
  const signal = await new Promise((resolve) => child.once('exit', (_code, by) => resolve(by)));
  expect(signal).toBe('SIGINT');
  // The interruption during the cleaning changed nothing.
  expect(said.join('')).toBe('answers search ');
  expect(existsSync(list)).toBe(true);
});
