import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readReportRows } from '../../src/history.ts';
import { translator } from '../../src/i18n/index.ts';
import { displayWidth } from '../../src/ui.ts';
import { homeEnv } from '../helpers/home-env.ts';
import { HOME, offlineProgram, openTerminal, systemPty, type Step, type Terminal } from '../helpers/pty.ts';
import { writeTestWorkbook } from '../helpers/workbook.ts';

let dir: string;
let list: string;
let terminal: Terminal | undefined;

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'pac-pty-')));
  terminal = undefined;
  const quick = { enabled: true, minIntervalMs: 0, jitterMs: 0 };
  mkdirSync(join(dir, 'app', 'data', 'sessions', 'telegram', 'tg1'), { recursive: true });
  mkdirSync(join(dir, 'app', 'data', 'sessions', 'zalo', 'z1'), { recursive: true });
  // One number a day on Zalo: the check always ends at today's limit.
  writeFileSync(join(dir, 'app', 'checker.config.json'), JSON.stringify({ configVersion: 3, dataDir: 'data', apps: { telegram: quick, zalo: { ...quick, dailyCap: 1 } } }));
  list = join(dir, 'khách hàng.xlsx');
  writeTestWorkbook(list, [{ name: 'Tháng 12', rows: [['Tên', 'SĐT'], ['Chị Lan', '0901 234 567'], ['Anh Minh', '0912 345 678'], ['Cô Hoa', '09012']] }]);
});
afterEach(async () => {
  terminal?.close();
  await terminal?.exited;
  rmSync(dir, { recursive: true, force: true });
});

const vi = translator('vi');

/** From the main menu to the closing screen of a check. */
const check = (): Step[] => [
  { see: HOME, type: '1' },
  { see: `${vi('listAsk')} (${vi('keyHintBack')}):`, type: `'${list}'`, press: 'enter' },
  // Zalo cannot do the whole list today.
  { see: `❯ ${vi('planStartToday')}`, after: 550, press: 'enter' },
];

describe.skipIf(!systemPty.available()).each([
  { columns: 80, rows: 24 },
  { columns: 60, rows: 18 },
])('results in a real terminal, Vietnamese, $columns x $rows', ({ columns, rows }) => {
  // Opening files is offered on some systems only, so no step here depends on it.
  const start = (): Terminal =>
    (terminal = openTerminal({
      ...offlineProgram('menu-child.ts', ['--lang', 'vi']),
      env: { ...homeEnv(dir), PATH: process.env.PATH ?? '', TERM: 'xterm-256color', PHONE_APP_CHECKER_HOME: join(dir, 'app'), NETWORK_LOG: join(dir, 'network.log') },
      cwd: dir,
      columns,
      rows,
    }));

  it("today's limit, then the saved run, then its result made again", async () => {
    const { play, screen, said, exited } = start();
    await play([...check(), { see: vi('closeToMenu') }]);
    const closing = screen().join('\n');
    expect(closing).toContain(vi('closeTitleToday', { done: 3, total: 4 }));
    expect(closing).toMatch(/telegram +1 +1 +0/);
    expect(closing).toMatch(/zalo +1 +0 +1 +hết hạn mức/);
    // The table of the command line and the lines of the run are in the log, not above this screen.
    expect(said()).not.toMatch(/TỔNG|--no-wait|cooldown/);

    const again = join(dir, 'lại.csv');
    await play([
      { see: vi('closeToMenu'), type: '0' },
      { see: HOME, type: '4' },
      { see: vi('savedPart', { done: 3, total: 4 }), press: 'enter' },
      { see: vi('savedRemakeThis'), type: 'r' },
      // The list of this run is known: what will be written is shown, and can be saved elsewhere.
      { see: `❯ ${vi('planStartWrite')}`, after: 550, press: 'up' },
      { see: `❯ ${vi('planPickPlace')}`, press: 'enter' },
      { see: vi('placeAsk'), type: again, press: 'enter' },
      { see: `❯ ${vi('planStartWrite')}`, after: 550, press: 'enter' },
      { see: vi('closeTitleRebuiltPartly', { left: 1, total: 4 }), type: '0' },
      { see: vi('savedPart', { done: 3, total: 4 }), press: 'esc' },
      { see: HOME, type: '0' },
      { see: vi('goodbye') },
    ]);
    expect(await exited).toBe(0);
    for (const row of screen()) expect(displayWidth(row)).toBeLessThanOrEqual(columns);
    expect(readReportRows(again).map(({ statuses }) => statuses.zalo)).toEqual(['yes', 'unknown', 'invalid']);
    expect(said()).not.toMatch(/Error|undefined/);
    expect(existsSync(join(dir, 'network.log'))).toBe(false);
  });

  it('Esc leads back from every one of these screens, one at a time', async () => {
    const { play, exited } = start();
    await play([
      { see: HOME, type: '4' },
      { see: vi('historyEmpty'), press: 'esc' },
      ...check(),
      { see: vi('closeToMenu'), press: 'esc' },
      { see: HOME, type: '4' },
      { see: vi('savedPart', { done: 3, total: 4 }), type: 'r' },
      // Nothing is made before a list is chosen.
      { see: vi('listTitle'), press: 'esc' },
      { see: vi('savedPart', { done: 3, total: 4 }), press: 'enter' },
      { see: vi('savedRemakeThis'), press: 'esc' },
      { see: vi('savedRemake'), press: 'esc' },
      { see: HOME, type: '0' },
      { see: vi('goodbye') },
    ]);
    expect(await exited).toBe(0);
  });
});
