import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import readWorkbook from 'read-excel-file/node';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { translator } from '../../src/i18n/index.ts';
import { displayWidth } from '../../src/ui.ts';
import { homeEnv } from '../helpers/home-env.ts';
import { offlineProgram, openTerminal, systemPty, type Terminal } from '../helpers/pty.ts';
import { writeTestWorkbook } from '../helpers/workbook.ts';

let dir: string;
let terminal: Terminal | undefined;

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'pac-pty-trial-')));
  terminal = undefined;
  const quick = { enabled: true, minIntervalMs: 0, jitterMs: 0 };
  for (const [app, name] of [['telegram', 'default'], ['zalo', 'shop']] as const) mkdirSync(join(dir, 'app', 'data', 'sessions', app, name), { recursive: true });
  // One number short of what the filled file has for Zalo.
  writeFileSync(join(dir, 'app', 'checker.config.json'), JSON.stringify({ configVersion: 3, dataDir: 'data', apps: { telegram: quick, zalo: { ...quick, dailyCap: 2 } } }));
});
afterEach(async () => {
  terminal?.close();
  await terminal?.exited;
  rmSync(dir, { recursive: true, force: true });
});

const vi = translator('vi');

describe.skipIf(!systemPty.available())('a trial in a real terminal, Vietnamese', () => {
  const start = (columns: number, rows: number): Terminal =>
    (terminal = openTerminal({
      ...offlineProgram('lookup-screens-child.ts', ['trial']),
      env: { ...homeEnv(dir), PATH: process.env.PATH ?? '', TERM: 'xterm-256color', PHONE_APP_CHECKER_HOME: join(dir, 'app'), NETWORK_LOG: join(dir, 'network.log') },
      cwd: dir,
      columns,
      rows,
    }));

  it('makes the empty file, takes it once it is filled in, and names the wrong row and the limit', async () => {
    const path = join(dir, 'chay-thu.xlsx');
    const { play, exited, said, screen } = start(80, 24);
    await play([{ see: vi('trialMake'), type: '1' }, { see: vi('trialWhere'), press: 'enter' }, { see: vi('trialMadeTitle') }]);
    expect((await readWorkbook(path))[0]?.data).toEqual([['Số điện thoại', 'telegram', 'whatsapp', 'zalo']]);

    // The fake platforms know everybody whose number ends in an odd digit: row 3 is where the file knows better.
    writeTestWorkbook(path, [{ name: 'Trial', rows: [['Số điện thoại', 'telegram', 'whatsapp', 'zalo'], ['0901234567', 'có', '', 'có'], ['0912345678', 'có', '', 'không'], ['0912345680', 'không', '', 'không']] }]);
    await play([
      { see: vi('trialOpen'), press: 'enter' },
      { see: vi('trialOpened'), press: 'enter' },
      { see: vi('trialPlanTitle', { file: 'chay-thu.xlsx' }) },
    ]);
    expect(screen().join('\n')).toContain(vi('trialShort', { app: 'zalo', room: 2 }));
    await play([{ see: vi('trialConsent'), after: 600, press: 'enter' }, { see: vi('trialWrongTitle') }]);
    const shown = screen().join('\n');
    expect(shown).toMatch(/telegram +3 +2 +0 +1 +0/);
    expect(shown).toMatch(/zalo +3 +2 +0 +0 +1/);
    expect(shown).toContain('telegram: có dùng app nhưng báo không thấy: dòng 3');
    expect(shown).toContain('zalo: chưa hỏi hết vì hết hạn mức hôm nay.');
    for (const row of screen()) expect(displayWidth(row)).toBeLessThanOrEqual(80);
    await play([{ see: `❯ ${vi('oneDone')}`, press: 'enter' }, { see: '-> back' }]);
    expect(await exited).toBe(0);
    expect(said()).not.toMatch(/Error|undefined/);
    expect(existsSync(join(dir, 'app', 'data', 'runs.json'))).toBe(false);
    expect(existsSync(join(dir, 'network.log'))).toBe(false);
  });

  it('Esc leads back from the name of the file and from the start, and nothing was made', async () => {
    const { play, exited } = start(60, 18);
    await play([
      { see: vi('trialMake'), press: 'enter' },
      { see: vi('trialWhere'), press: 'esc' },
      { see: vi('trialUse'), press: 'esc' },
      { see: '-> back' },
    ]);
    expect(await exited).toBe(0);
    expect(existsSync(join(dir, 'chay-thu.xlsx'))).toBe(false);
  });
});
