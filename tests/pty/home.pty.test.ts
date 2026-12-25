import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { translator } from '../../src/i18n/index.ts';
import { displayWidth } from '../../src/ui.ts';
import { homeEnv } from '../helpers/home-env.ts';
import { HOME, offlineProgram, openTerminal, systemPty, type Terminal } from '../helpers/pty.ts';

let dir: string;
let terminal: Terminal | undefined;

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'pac-pty-home-')));
  terminal = undefined;
});
afterEach(async () => {
  terminal?.close();
  await terminal?.exited;
  rmSync(dir, { recursive: true, force: true });
});

const vi = translator('vi');

function start(columns: number, rows: number, ...args: string[]): Terminal {
  terminal = openTerminal({
    ...offlineProgram('menu-child.ts', args),
    env: { ...homeEnv(dir), PATH: process.env.PATH ?? '', TERM: 'xterm-256color', LANG: 'vi_VN.UTF-8', PHONE_APP_CHECKER_HOME: join(dir, 'app'), NETWORK_LOG: join(dir, 'network.log') },
    cwd: dir,
    columns,
    rows,
  });
  return terminal;
}

function expectClean({ said, screen }: Terminal, columns: number): void {
  for (const row of screen()) expect(displayWidth(row)).toBeLessThanOrEqual(columns);
  expect(said()).not.toMatch(/Error|undefined/);
  expect(existsSync(join(dir, 'network.log'))).toBe(false);
}

describe.skipIf(!systemPty.available())('the first start in a real terminal, on a Vietnamese computer', () => {
  it('80x24, installed: language, welcome, guide to its end, main menu; the next start goes straight to the menu', async () => {
    // The installer ends with this.
    const doctor = start(80, 24, 'doctor');
    expect(await doctor.exited).toBe(0);
    const first = start(80, 24);
    await first.play([
      { see: vi('languageLater'), press: 'enter' },
      { see: vi('welcomeOnlyAsks'), type: '2' },
      { see: `${vi('guideTitle')} · trang 1/4`, press: 'enter' },
      { see: 'trang 2/4', press: 'enter' },
      { see: 'trang 3/4', press: 'enter' },
      { see: vi('guideDataText'), press: 'enter' },
      { see: vi('homeNoAccountNext') },
      { see: `❯ 3 ${vi('menuAccounts')}`, type: '0' },
      { see: vi('goodbye') },
    ]);
    expect(await first.exited).toBe(0);
    expectClean(first, 80);
    expect(readFileSync(join(dir, 'app', 'menu-language'), 'utf8')).toBe('vi\n');

    const second = start(80, 24);
    await second.play([{ see: vi('homeNoAccountNext'), type: '0' }]);
    expect(await second.exited).toBe(0);
    expect(second.said()).not.toContain(vi('welcomeWhat'));
    expect(second.said()).not.toContain(vi('languageLater'));
  });

  it('60x18: Esc keeps the language and leaves the welcome, the guide and the language list for the main menu', async () => {
    const opened = start(60, 18);
    await opened.play([
      { see: 'Esc giữ Tiếng Việt', press: 'esc' },
      { see: vi('welcomeKeyMenu'), press: 'esc' },
      { see: vi('homeNoAccountNext'), type: 'h' },
      { see: vi('guideStartWhat'), press: 'esc' },
      { see: 'L Language', type: 'l' },
      { see: vi('languageNow'), press: 'esc' },
      { see: vi('homeNoAccountNext'), press: 'esc' },
      { see: vi('goodbye') },
    ]);
    expect(await opened.exited).toBe(0);
    expectClean(opened, 60);
    expect(readFileSync(join(dir, 'app', 'menu-language'), 'utf8')).toBe('vi\n');
  });

  it('settings that cannot be read: mended, then read again, without a new start', async () => {
    const config = join(dir, 'app', 'checker.config.json');
    mkdirSync(join(dir, 'app'), { mode: 0o700 });
    writeFileSync(join(dir, 'app', 'menu-language'), 'vi\n', { mode: 0o600 });
    writeFileSync(config, '{ "apps": {,} }', { mode: 0o600 });
    const { play, exited } = start(80, 24);
    await play([{ see: vi('homeConfigProblem') }, { see: vi('homeConfigRetry') }]);
    writeFileSync(config, '{}', { mode: 0o600 });
    await play([{ see: '', type: '1' }, { see: HOME, type: '0' }]);
    expect(await exited).toBe(0);
  });
});
