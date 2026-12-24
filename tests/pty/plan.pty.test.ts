import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readReportRows } from '../../src/history.ts';
import { translator } from '../../src/i18n/index.ts';
import { canOpenFiles } from '../../src/open-url.ts';
import { displayWidth } from '../../src/ui.ts';
import { offlineProgram, openTerminal, pythonPty, type Terminal } from '../helpers/pty.ts';
import { writeTestWorkbook } from '../helpers/workbook.ts';

let dir: string;
let list: string;
let terminal: Terminal | undefined;

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'pac-pty-plan-')));
  terminal = undefined;
  const quick = { enabled: true, minIntervalMs: 0, jitterMs: 0 };
  mkdirSync(join(dir, 'app', 'data', 'sessions', 'telegram', 'default'), { recursive: true });
  mkdirSync(join(dir, 'app', 'data', 'sessions', 'zalo', 'shop'), { recursive: true });
  writeFileSync(join(dir, 'app', 'checker.config.json'), JSON.stringify({ configVersion: 3, dataDir: 'data', apps: { telegram: quick, zalo: quick } }));
  list = join(dir, 'khách hàng.xlsx');
  writeTestWorkbook(list, [
    { name: 'Tháng 11', rows: [['Tên', 'SĐT'], ['Cô Hoa', '0987654321']] },
    {
      name: 'Tháng 12',
      rows: [
        ['Tên', 'SĐT', 'Đồng ý'],
        ['Chị Lan', '0901234567', 'có'],
        ['Anh Minh', '0912345679', 'không'],
        ['Chú Ba', '0934567891', 'gọi rồi, chịu'],
        ['Cô Tư', '0934567893', 'để hỏi vợ'],
      ],
    },
  ]);
  writeFileSync(join(dir, 'khách hàng-ket-qua.xlsx'), 'ghi chú của tôi');
});
afterEach(async () => {
  terminal?.close();
  await terminal?.exited;
  rmSync(dir, { recursive: true, force: true });
});

const vi = translator('vi');
/** What the pause after the closing screen says; showing a file in its folder is not possible everywhere. */
const PAUSE = vi(canOpenFiles() ? 'revealPrompt' : 'pressEnterForMenu');

describe.skipIf(!pythonPty.available()).each([
  [80, 24],
  [60, 18],
])('the plan in a real terminal, Vietnamese, %d x %d', (columns, rows) => {
  const start = (): Terminal =>
    (terminal = openTerminal({
      ...offlineProgram('menu-child.ts', ['--lang', 'vi']),
      env: { HOME: dir, PATH: process.env.PATH ?? '', TERM: 'xterm-256color', PHONE_APP_CHECKER_HOME: join(dir, 'app'), NETWORK_LOG: join(dir, 'network.log') },
      cwd: dir,
      columns,
      rows,
    }));
  const expectInWindow = (screen: readonly string[]): void => {
    for (const row of screen) expect(displayWidth(row)).toBeLessThanOrEqual(columns);
  };

  it('sheet, consent column, unclear answers, a name that is taken: then exactly those people are looked up', async () => {
    const { play, exited, screen, said } = start();
    // In the low window the changes are behind one choice.
    const change = rows < 24 ? ([{ see: vi('planPickMore'), press: 'up' }, { see: `❯ ${vi('planPickMore')}`, press: 'enter' }, { see: vi('planPickTitle') }] as const) : [];
    await play([
      { see: vi('menuCheck'), type: '1' },
      { see: `${vi('listAsk')} (${vi('keyHintBack')}):`, type: `'${list}'`, press: 'enter' },
      { see: vi('sheetTitle') },
      { see: '❯ Tháng 12', press: 'enter' },
      { see: 'chưa chọn cột "Đồng ý", sẽ tra mọi số' },
    ]);
    expectInWindow(screen());
    await play([
      ...change,
      { see: vi('planPickAgree'), press: 'down' },
      ...(rows < 24 ? [{ see: `❯ ${vi('planPickColumn')}`, press: 'down' } as const] : [{ see: `❯ ${vi('planPickApps')}`, press: 'down' } as const, { see: `❯ ${vi('planPickColumn')}`, press: 'down' } as const]),
      { see: `❯ ${vi('planPickAgree')}`, press: 'enter' },
      // The column that looks like it is on offer.
      { see: '❯ Đồng ý', press: 'enter' },
      { see: vi('unclearTitle') },
      { see: '❯ [ ] "gọi rồi, chịu"', press: 'space' },
      { see: '❯ [x] "gọi rồi, chịu"', press: 'enter' },
      { see: '"Đồng ý", 2 dòng không được tra' },
    ]);
    expectInWindow(screen());
    await play([
      { see: `❯ ${vi('planStart')}`, press: 'enter' },
      { see: vi('placeTitle') },
      { see: '❯ Lưu thành khách hàng-ket-qua-2.xlsx', press: 'enter' },
      { see: PAUSE, press: 'enter' },
      { see: vi('menuCheck'), type: '0' },
      { see: vi('goodbye') },
    ]);
    expect(await exited).toBe(0);
    expect(readReportRows(join(dir, 'khách hàng-ket-qua-2.csv')).map(({ e164, statuses }) => [e164, statuses.zalo])).toEqual([
      ['+84901234567', 'yes'],
      ['+84912345679', 'skipped'],
      ['+84934567891', 'yes'],
      ['+84934567893', 'skipped'],
    ]);
    expect(readFileSync(join(dir, 'khách hàng-ket-qua.xlsx'), 'utf8')).toBe('ghi chú của tôi');
    expect(said()).not.toMatch(/Error|undefined/);
    expect(existsSync(join(dir, 'network.log'))).toBe(false);
  });

  it('b goes back one step at a time, from the apps to the main menu, and nothing was run or written', async () => {
    const { play, exited, said } = start();
    await play([
      { see: vi('menuCheck'), type: '1' },
      { see: `${vi('listAsk')} (${vi('keyHintBack')}):`, type: list, press: 'enter' },
      { see: '❯ Tháng 12', press: 'enter' },
      { see: `❯ ${vi('planStart')}`, press: 'down' },
      ...(rows < 24 ? ([{ see: `❯ ${vi('planPickMore')}`, press: 'enter' }] as const) : []),
      { see: `❯ ${vi('planPickApps')}`, press: 'enter' },
      { see: vi('appsTitle'), type: 'b' },
      { see: `❯ ${vi('planStart')}`, press: 'esc' },
      { see: `${vi('listAsk')} (${vi('keyHintBack')}):`, press: 'esc' },
      { see: vi('menuCheck'), type: '0' },
      { see: vi('goodbye') },
    ]);
    expect(await exited).toBe(0);
    expect(existsSync(join(dir, 'app', 'data', 'runs.json'))).toBe(false);
    expect(existsSync(join(dir, 'khách hàng-ket-qua-2.xlsx'))).toBe(false);
    expect(said()).not.toMatch(/Error|undefined/);
  });
});
