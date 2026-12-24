import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { translator } from '../../src/i18n/index.ts';
import { displayWidth } from '../../src/ui.ts';
import { homeEnv } from '../helpers/home-env.ts';
import { offlineProgram, openTerminal, systemPty, type Terminal } from '../helpers/pty.ts';

const vi = translator('vi');
let dir: string;
let file: string;
let terminal: Terminal | undefined;

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'pac-pty-settings-')));
  file = join(dir, 'app', 'checker.config.json');
  mkdirSync(join(dir, 'app', 'data', 'sessions', 'zalo', 'shop'), { recursive: true });
  writeFileSync(file, JSON.stringify({ configVersion: 3, dataDir: 'data' }));
  terminal = undefined;
});
afterEach(async () => {
  terminal?.close();
  await terminal?.exited;
  rmSync(dir, { recursive: true, force: true });
});

const start = (columns: number, rows: number): Terminal =>
  (terminal = openTerminal({
    ...offlineProgram('menu-child.ts', ['--lang', 'vi']),
    env: { ...homeEnv(dir), PATH: process.env.PATH ?? '', TERM: 'xterm-256color', PHONE_APP_CHECKER_HOME: join(dir, 'app'), NETWORK_LOG: join(dir, 'network.log') },
    cwd: dir,
    columns,
    rows,
  }));

describe.skipIf(!systemPty.available())('settings in a real terminal, Vietnamese', () => {
  it('80x24: turns an app off with Space and raises a limit after a yes', async () => {
    const { play, screen } = start(80, 24);
    await play([
      { see: vi('menuSettings'), type: '7' },
      { see: vi('settingsAppsChoose'), press: 'enter' },
      { see: vi('settingsLimitRisk'), press: 'space' },
      { see: vi('settingsNowOff', { app: 'telegram' }), press: 'down' },
      { see: '❯ whatsapp', press: 'down' },
      { see: '❯ zalo', type: 'e' },
      { see: vi('settingsLimitField', { app: 'zalo', standard: 30 }), type: '80', press: 'enter' },
      { see: vi('settingsLimitRaiseAsk'), type: 'c', press: 'enter' },
      { see: vi('settingsNowLimit', { app: 'zalo', limit: 80 }) },
    ]);
    for (const row of screen()) expect(displayWidth(row)).toBeLessThanOrEqual(80);
    expect(JSON.parse(readFileSync(file, 'utf8')).apps).toEqual({ telegram: { enabled: false }, zalo: { dailyCap: 80 } });
  });

  it('60x18: Esc leaves the question, the table and the settings, and nothing has changed', async () => {
    const before = readFileSync(file, 'utf8');
    const { play } = start(60, 18);
    await play([
      { see: vi('menuSettings'), type: '7' },
      { see: vi('settingsAppsChoose'), press: 'enter' },
      { see: '❯ telegram', type: 'e' },
      { see: vi('settingsLimitField', { app: 'telegram', standard: 200 }), type: '900', press: 'enter' },
      { see: vi('settingsLimitRaiseAsk'), press: 'esc' },
      { see: vi('privCancelled'), press: 'esc' },
      { see: vi('settingsAppsChoose'), press: 'esc' },
      { see: vi('menuSettings') },
    ]);
    expect(readFileSync(file, 'utf8')).toBe(before);
  });
});
