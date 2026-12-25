import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readPhoneFile } from '../src/input.ts';
import { openRunHistory, type RunEntry, type RunInput } from '../src/history.ts';
import { unfinishedRun } from '../src/job.ts';
import { describeTarget } from '../src/result-target.ts';
import { RateLimited } from '../src/types.ts';
import { commandEnv, everybody, type CommandEnv } from './helpers/command-env.ts';
import { rawWorkbookFiles, writeTestWorkbook } from './helpers/workbook.ts';
import { storedZip } from '../src/zip.ts';

const DIGITS = '901234567';
let env: CommandEnv;
let list: string;
let out: string;
beforeEach(() => {
  env = commandEnv();
  list = join(env.dir, 'list.csv');
  out = join(env.dir, 'report.csv');
  writeFileSync(list, `phone,name\n0${DIGITS},An\n0912345678,Chi\n`);
});
afterEach(() => env.dispose());

const at = (name: string): string => join(env.dir, name);
const check = (file: string, to: string, ...more: string[]): Promise<number> => env.run(['check', file, '--out', to, '--no-wait', ...more], { check: everybody('yes') });
const said = (): string => [...env.logs, ...env.printed].join('\n');

describe('a CSV result that is already there', () => {
  it('is replaced without a word when it is of the same list and nobody touched it, also after the list changed', async () => {
    await check(list, out);
    appendFileSync(list, '0987654321,Eve\n');
    await check(list, out);
    expect(readFileSync(out, 'utf8')).toContain('+84987654321');
    expect(existsSync(at('report-2.csv'))).toBe(false);
    expect(said()).not.toContain('left alone');
  });

  it('of another list stays, and the new one goes beside it, again and again under the same name', async () => {
    const other = at('other.csv');
    writeFileSync(other, 'phone\n0987654321\n');
    await check(other, out);
    const before = readFileSync(out);
    expect(await check(list, out)).toBe(0);
    await check(list, out);
    expect(readFileSync(out).equals(before)).toBe(true);
    expect(readFileSync(at('report-2.csv'), 'utf8')).toContain(DIGITS);
    expect(existsSync(at('report-3.csv'))).toBe(false);
    expect(said()).toContain(`The result is in ${at('report-2.csv')}`);
  });

  it('with a note in it stays, for check and for report; --force replaces it', async () => {
    await check(list, out);
    appendFileSync(out, 'my note\n');
    await check(list, out);
    await env.run(['report', list, '--out', out]);
    expect(readFileSync(out, 'utf8')).toContain('my note');
    expect(existsSync(at('report-2.csv'))).toBe(true);
    await check(list, out, '--force');
    expect(readFileSync(out, 'utf8')).not.toContain('my note');
  });

  it('from an older version, which kept no record of it, is replaced when it is as that version wrote it', async () => {
    await check(list, out);
    rmSync(join(env.dataDir, 'runs.json'));
    await check(list, out);
    expect(existsSync(at('report-2.csv'))).toBe(false);
    rmSync(join(env.dataDir, 'runs.json'));
    writeFileSync(out, `\uFEFF${readFileSync(out, 'utf8').replaceAll('\n', '\r\n')}`);
    await check(list, out);
    expect(existsSync(at('report-2.csv'))).toBe(true);
  });

  it('beside a workbook follows the same rule', async () => {
    const other = at('other.csv');
    writeFileSync(other, 'phone\n0987654321\n');
    await check(other, at('old.csv'));
    const before = readFileSync(at('old.csv'));
    await check(list, at('old.xlsx'), '--with-csv');
    expect(readFileSync(at('old.csv')).equals(before)).toBe(true);
    appendFileSync(at('old-2.csv'), 'my note\n');
    await check(list, at('old.xlsx'), '--with-csv');
    expect(readFileSync(at('old-2.csv'), 'utf8')).toContain('my note');
    expect(existsSync(at('old-3.csv'))).toBe(true);
  });

  it('a workbook of another list is not replaced either', async () => {
    const other = at('other.csv');
    writeFileSync(other, 'phone\n0987654321\n');
    await check(other, at('r.xlsx'));
    await check(list, at('r.xlsx'));
    expect(existsSync(at('r-2.xlsx'))).toBe(true);
  });

  it('a workbook nobody has a record of is not replaced', async () => {
    const other = at('other.csv');
    writeFileSync(other, 'phone\n0987654321\n');
    await check(other, at('r.xlsx'));
    rmSync(join(env.dataDir, 'runs.json'));
    const before = readFileSync(at('r.xlsx'));
    await check(list, at('r.xlsx'));
    expect(readFileSync(at('r.xlsx')).equals(before)).toBe(true);
    expect(existsSync(at('r-2.xlsx'))).toBe(true);
  });

  it('of other people stays when nobody has a record of it', async () => {
    const other = at('other.csv');
    writeFileSync(other, 'phone\n0987654321\n');
    await check(other, out);
    rmSync(join(env.dataDir, 'runs.json'));
    const before = readFileSync(out);
    await check(list, out);
    expect(readFileSync(out).equals(before)).toBe(true);
    expect(existsSync(at('report-2.csv'))).toBe(true);
  });

  it('is renewed together with its workbook by a rebuild with a relative path, also when somebody left the list', async () => {
    const book = relative(process.cwd(), at('r.xlsx'));
    await env.run(['report', list, '--out', book, '--with-csv']);
    writeFileSync(list, 'phone,name\n0912345678,Chi\n');
    await env.run(['report', list, '--out', book, '--with-csv']);
    expect(readFileSync(at('r.csv'), 'utf8')).not.toContain(DIGITS);
    expect(existsSync(at('r-2.csv'))).toBe(false);
  });

  it('beside a workbook that was moved away stays when the list of the same name has other people now', async () => {
    await check(list, at('month.xlsx'), '--with-csv');
    renameSync(at('month.xlsx'), at('archive.xlsx'));
    const before = readFileSync(at('month.csv'));
    writeFileSync(list, 'phone,name\n0987654321,New\n');
    await check(list, at('month.xlsx'), '--with-csv');
    expect(readFileSync(at('month.csv')).equals(before)).toBe(true);
    expect(existsSync(at('month-2.csv'))).toBe(true);
    // The two files of one result are renewed together, also when somebody left the list.
    writeFileSync(list, 'phone,name\n0987654322,Newer\n');
    await check(list, at('month.xlsx'), '--with-csv');
    expect(existsSync(at('month-3.csv'))).toBe(false);
  });

  it('is judged the same way for the menu', async () => {
    const facts = async () => describeTarget(out, { path: list, input: await readPhoneFile(list, { defaultRegion: 'VN' }), dataDir: env.dataDir, defaultRegion: 'VN' });
    await check(list, out);
    expect((await facts()).state).toBe('update');
    appendFileSync(out, 'my note\n');
    expect((await facts()).state).toBe('edited');
  });

  it('a run that ended before it wrote its result proves nothing for the menu', async () => {
    const book = at('r.xlsx');
    const facts = async () => describeTarget(book, { path: list, input: await readPhoneFile(list, { defaultRegion: 'VN' }), dataDir: env.dataDir, defaultRegion: 'VN' });
    await check(list, book);
    expect((await facts()).state).toBe('update');
    // The people in the result left the list, and the next check was cut off by a power cut.
    writeFileSync(list, 'phone,name\n0987654321,New\n');
    const { size, mtimeMs } = statSync(list);
    const history = openRunHistory(env.dataDir);
    const { reportStamp: _none, ...run } = history?.list()[0] as RunEntry;
    history?.add({ ...run, id: 'cut-off', state: 'running', input: { ...(run.input as RunInput), size, mtimeMs } });
    expect((await facts()).state).toBe('other_list');
  });
});

describe('erase and purge know every result', () => {
  const erase = async (): Promise<string> => {
    await env.run(['erase', '--yes'], { piped: [`0${DIGITS}`] });
    return env.printed.at(-1) ?? '';
  };

  it('the CSV beside a workbook, a rebuilt report, and what is inside the workbook', async () => {
    await check(list, at('r.xlsx'), '--with-csv');
    await env.run(['report', list, '--out', at('rebuilt.csv')]);
    const text = await erase();
    for (const name of ['list.csv', 'r.xlsx', 'r.csv', 'rebuilt.csv']) expect(text).toContain(`${at(name)} (contains the number)`);
    for (const name of ['list.csv', 'r.xlsx', 'r.csv', 'rebuilt.csv']) expect(existsSync(at(name))).toBe(true);
  });

  it('the CSV beside the workbook of a run that did not record it', async () => {
    await check(list, at('r.xlsx'), '--with-csv');
    const file = join(env.dataDir, 'runs.json');
    writeFileSync(file, JSON.stringify({ runs: (JSON.parse(readFileSync(file, 'utf8')) as { runs: unknown }).runs }));
    expect(await erase()).toContain(at('r.csv'));
  });

  it('purge names them too, and forgets them', async () => {
    await check(list, at('r.xlsx'), '--with-csv');
    env.now += 100 * 86_400_000;
    await env.run(['purge', '--older-than', '90', '--yes']);
    expect(env.printed.at(-1)).toContain(at('r.csv'));
    expect(openRunHistory(env.dataDir)?.outputs()).toEqual([]);
  });

  it.each<[string, string | Buffer]>([
    ['no-break spaces', '0901\u00a0234\u00a0567'],
    ['full-width digits', '\uff10\uff19\uff10\uff11\uff12\uff13\uff14\uff15\uff16\uff17'],
    ['other dashes', '0901\u2011234\u2013567'],
    ['slashes and brackets', '\uff080901\uff09234/567'],
    ['invisible marks', '\u200e0901\u200b234567'],
    ['UTF-16', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('0901\u00a0234\u00a0567', 'utf16le')])],
  ])('finds a number written with %s', async (_name, spelling) => {
    writeFileSync(list, typeof spelling === 'string' ? `phone\n${spelling}\n` : spelling);
    await check(list, out);
    expect(await erase()).toContain(`${list} (contains the number)`);
  });

  it('never says that a file is without the number when it could not decode it', async () => {
    await check(list, out);
    writeFileSync(list, Buffer.concat([Buffer.from('phone\n0912345678\n'), Buffer.from([0xe9, 0x20, 0x41])]));
    expect(await erase()).toContain(`${list} (could not be searched`);
  });

  it('searches all sheets of a workbook, numbers stored as numbers and text in several pieces', async () => {
    const files = ['number', 'pieces', 'without', 'damaged'].map((name) => at(`${name}.xlsx`));
    writeTestWorkbook(files[0] as string, [{ name: 'A', rows: [['x']] }, { name: 'B', rows: [['phone'], [Number(DIGITS)]] }]);
    writeFileSync(files[1] as string, storedZip(rawWorkbookFiles({ sheets: [{ name: 'S', data: '<row r="1"><c r="A1" t="inlineStr"><is><r><t>0901 </t></r><r><t>234&#160;567</t></r></is></c></row>' }] })));
    // Two cells whose digits only make the number together.
    writeTestWorkbook(files[2] as string, [{ name: 'A', rows: [['0901', '234567'], [901], [234567]] }]);
    writeFileSync(files[3] as string, 'PK\u0003\u0004 damaged');
    writeFileSync(join(env.dataDir, 'recent-files.json'), JSON.stringify({ enabled: true, files: files.map((path) => ({ path, at: 1 })) }));
    const text = await erase();
    expect(text).toContain(`${files[0]} (contains the number)`);
    expect(text).toContain(`${files[1]} (contains the number)`);
    expect(text).not.toContain(files[2]);
    expect(text).toContain(`${files[3]} (could not be searched`);
  });
});

describe('a job with a throttled batch', () => {
  // Two batches: every number was sent once, and the second batch got no answer.
  const numbers = Array.from({ length: 10 }, (_, n) => `09${10_000_000 + n}`);

  it('stays open for the numbers nobody answered, and ends when all were really tried', async () => {
    writeFileSync(list, ['phone', ...numbers].join('\n'));
    let batches = 0;
    const run = (answer: Parameters<typeof everybody>[0], limited: boolean) =>
      env.run(['check', list, '--out', out, '--no-wait', '--apps', 'telegram'], {
        check: (batch, app) => {
          batches += 1;
          if (limited && batches > 1) throw new RateLimited('slow down');
          return everybody(answer)(batch, app);
        },
      });
    await run('yes', true);
    expect(openRunHistory(env.dataDir)?.list()[0]?.state).toBe('stopped');
    expect(unfinishedRun(env.dataDir)).toBeDefined();
    env.now += 2 * 86_400_000;
    await run('unknown', false);
    // Unknown is an answer: some numbers never get another one.
    expect(openRunHistory(env.dataDir)?.list()[0]?.state).toBe('finished');
    // Not one of an earlier check, though: this time nobody answered.
    env.now += 40 * 86_400_000;
    batches = 1;
    await run('yes', true);
    expect(unfinishedRun(env.dataDir)).toBeDefined();
  });
});

describe('columns added beside an earlier result', () => {
  it('are kept and can be chosen; our own old columns are written anew', async () => {
    const book = at('book.xlsx');
    writeTestWorkbook(book, [{ name: 'All', rows: [
      ['Tên', 'SĐT', 'Standard number', 'Note', 'Consent', 'Telegram', 'Checked at', 'Ghi chú', 'Đồng ý'],
      ['An', `0${DIGITS}`, 'old', 'mid', 'old', 'old', 'old', 'gọi lại', 'có'],
      ['Chi', '0912345678', 'old', '', 'old', 'old', 'old', '', 'không'],
    ], formats: { 7: '@@' } }], 2);
    const input = await readPhoneFile(book, { defaultRegion: 'VN', table: true, consentColumn: 'Đồng ý' });
    expect(input.titles).toEqual(['Tên', 'SĐT', 'Note', 'Ghi chú', 'Đồng ý']);
    expect(input.table?.rows[1]).toEqual(['An', `0${DIGITS}`, 'mid', 'gọi lại', 'có']);
    expect(input.table?.columnFormats[3]?.text).toBe('@@');
    expect([...(input.withheld ?? [])]).toEqual(['+84912345678']);
  });
});

describe('a CSV that is not UTF-8', () => {
  it.each([
    ['Windows-1252', Buffer.from('phone,name\n0901234567,Ren\u00e9\n', 'latin1')],
    ['Windows-1258', Buffer.concat([Buffer.from('phone,name\n0901234567,Nguy'), Buffer.from([0xea, 0xde]), Buffer.from('n\n')])],
    ['a character cut off at the end', Buffer.concat([Buffer.from('phone,name\n0901234567,Ren'), Buffer.from([0xc3])])],
  ])('is refused with advice: %s', async (_name, bytes) => {
    writeFileSync(list, bytes);
    await expect(check(list, out)).rejects.toMatchObject({ key: 'listEncoding', message: expect.stringContaining('CSV UTF-8') });
    expect(existsSync(out)).toBe(false);
  });

  it('is accepted when a valid UTF-8 character falls on the edge of what is read at once', async () => {
    writeFileSync(list, `phone,name\n0901234567,${'x'.repeat(256 * 1024 - 23)}é\u{1f600}\ufffd\n`);
    expect((await readPhoneFile(list, { defaultRegion: 'VN', table: true })).table?.rows[1]?.[1]).toMatch(/x\u00e9\u{1f600}\ufffd$/u);
  });
});

describe('names and names of attributes', () => {
  // Windows has no such file names.
  it.skipIf(process.platform === 'win32')('escape sequences in a file name reach neither the screen nor the log', async () => {
    const strange = at('a\u001b]0;HACKED\u0007b.csv');
    renameSync(list, strange);
    let drawn = '';
    const screen = Object.assign(new PassThrough(), { isTTY: true, columns: 100, rows: 40 });
    screen.on('data', (chunk: Buffer) => (drawn += chunk.toString()));
    await env.run(['check', strange, '--out', out, '--no-wait'], { check: everybody('yes'), deps: { display: screen, env: { TERM: 'xterm-256color' } } });
    expect(drawn).toContain('b.csv');
    expect(drawn).not.toContain('HACKED');
    const log = openRunHistory(env.dataDir)?.list()[0]?.log ?? '';
    expect(readFileSync(log, 'utf8')).not.toContain('\u001b');
  });

  it('an attribute name of 2 MB is read in no time', { timeout: 5000 }, async () => {
    mkdirSync(at('x'));
    const files = rawWorkbookFiles({ sheets: [{ name: 'S', data: `<row r="1"><c r="A1"><v>${DIGITS}</v></c></row>` }] });
    const rels = files.find(([name]) => name === '_rels/.rels') as [string, Buffer];
    rels[1] = Buffer.from(rels[1].toString().replace('<Relationship ', `<Relationship ${'A'.repeat(2e6)}:b:c="x" `));
    writeFileSync(at('x/a.xlsx'), storedZip(files));
    expect((await readPhoneFile(at('x/a.xlsx'), { defaultRegion: 'VN' })).entries).toHaveLength(1);
  });
});
