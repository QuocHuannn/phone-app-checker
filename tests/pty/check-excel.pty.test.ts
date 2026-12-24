import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import readWorkbook from 'read-excel-file/node';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readReportRows } from '../../src/history.ts';
import { translator } from '../../src/i18n/index.ts';
import { canOpenFiles } from '../../src/open-url.ts';
import { displayWidth } from '../../src/ui.ts';
import { workbookOrigin } from '../../src/xlsx-read.ts';
import { offlineProgram, openTerminal, pythonPty, type Step, type Terminal } from '../helpers/pty.ts';
import { writeTestWorkbook } from '../helpers/workbook.ts';

let dir: string;
let terminal: Terminal | undefined;

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'pac-pty-')));
  terminal = undefined;
  const quick = { enabled: true, minIntervalMs: 0, jitterMs: 0 };
  mkdirSync(join(dir, 'app', 'data', 'sessions', 'telegram', 'default'), { recursive: true });
  mkdirSync(join(dir, 'app', 'data', 'sessions', 'zalo', 'shop'), { recursive: true });
  writeFileSync(join(dir, 'app', 'checker.config.json'), JSON.stringify({ configVersion: 3, dataDir: 'data', apps: { telegram: quick, zalo: quick } }));
});
afterEach(async () => {
  terminal?.close();
  await terminal?.exited;
  rmSync(dir, { recursive: true, force: true });
});

const vi = translator('vi');

describe.skipIf(!pythonPty.available())('the menu in a real terminal, Vietnamese, 80x24', () => {
  const start = (): Terminal =>
    (terminal = openTerminal({
      ...offlineProgram('menu-child.ts', ['--lang', 'vi']),
      env: { HOME: dir, PATH: process.env.PATH ?? '', TERM: 'xterm-256color', PHONE_APP_CHECKER_HOME: join(dir, 'app'), NETWORK_LOG: join(dir, 'network.log') },
      cwd: dir,
      columns: 80,
      rows: 24,
    }));

  it('takes an Excel list and gives back a workbook with every row, and a CSV', async () => {
    const list = join(dir, 'khách hàng.xlsx');
    writeTestWorkbook(list, [{ name: 'Tháng 12', rows: [['Tên', 'SĐT', 'Ghi chú'], ['Chị Lan', '0901 234 567', 'VIP'], ['Anh Minh', 912345678, null], ['Chị Lan', '+84901234567', 'trùng'], ['Cô Hoa', '09012', null]] }]);
    const journey: Step[] = [
      { see: vi('menuCheck'), type: '1' },
      { see: 'File CSV (b = quay lại):', type: `'${list}'`, press: 'enter' },
      { see: 'Dùng file này?', press: 'enter' },
      { see: vi('appsTitle'), press: 'enter' },
      { see: 'File báo cáo (Enter =', press: 'enter' },
      { see: vi('finalNextOpen') },
      // Opening files is offered only where the platform can do it, and the question differs.
      { see: canOpenFiles() ? vi('revealPrompt') : vi('pressEnterForMenu'), press: 'enter' },
      { see: vi('menuCheck'), type: '0' },
      { see: vi('goodbye') },
    ];
    const { play, exited, said, screen } = start();
    await play(journey);
    expect(await exited).toBe(0);
    for (const row of screen()) expect(displayWidth(row)).toBeLessThanOrEqual(80);

    const result = join(dir, 'khách hàng-ket-qua.xlsx');
    expect(workbookOrigin(result)).toBe('ours');
    const sheets = await readWorkbook(result, { trim: false });
    expect(sheets.map(({ sheet }) => sheet)).toEqual(['Tất cả', 'Có Telegram', 'Có Zalo', 'Tổng kết']);
    expect(sheets[0]?.data.map((row) => row.slice(0, 6))).toEqual([
      ['Tên', 'SĐT', 'Ghi chú', 'Số chuẩn', 'Telegram', 'Zalo'],
      ['Chị Lan', '0901 234 567', 'VIP', '+84901234567', 'Có', 'Có'],
      ['Anh Minh', 912345678, null, '+84912345678', 'Không thấy', 'Không thấy'],
      ['Chị Lan', '+84901234567', 'trùng', '+84901234567', 'Có', 'Có'],
      ['Cô Hoa', '09012', null, null, 'Sai số', 'Sai số'],
    ]);
    expect(readReportRows(join(dir, 'khách hàng-ket-qua.csv')).map(({ e164, statuses }) => [e164, statuses.zalo])).toEqual([
      ['+84901234567', 'yes'],
      ['+84912345678', 'not_found'],
      ['', 'invalid'],
    ]);
    expect(said()).not.toMatch(/Error|undefined/);
    expect(existsSync(join(dir, 'network.log'))).toBe(false);
  });
});
