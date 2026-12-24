import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { translator } from '../../src/i18n/index.ts';
import { homeEnv } from '../helpers/home-env.ts';
import { HOME, offlineProgram, openTerminal, systemPty, type Step, type Terminal } from '../helpers/pty.ts';

const vi = translator('vi');
let dir: string;
let terminal: Terminal | undefined;

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'pac-pty-exit-')));
  mkdirSync(join(dir, 'app', 'data', 'sessions', 'telegram', 'shop'), { recursive: true });
  writeFileSync(join(dir, 'app', 'checker.config.json'), JSON.stringify({ configVersion: 3, dataDir: 'data', apps: {} }));
});
afterEach(async () => {
  await terminal?.close();
  terminal = undefined;
  rmSync(dir, { recursive: true, force: true });
});

describe.skipIf(!systemPty.available())('the terminal after the program', () => {
  it.each<[string, Step[]]>([
    ['0 in the main menu', [{ see: HOME, type: '0' }]],
    ['Ctrl+C in the main menu', [{ see: HOME, press: 'ctrl+c' }]],
    ['Ctrl+C at a question', [{ see: HOME, type: '2' }, { see: 'Số điện thoại (', press: 'ctrl+c' }]],
  ])('reads whole lines again: %s', async (_name, steps) => {
    terminal = openTerminal({
      ...offlineProgram('shell-child.ts', ['--lang', 'vi']),
      env: { ...homeEnv(dir), PATH: process.env.PATH ?? '', TERM: 'xterm-256color', PHONE_APP_CHECKER_HOME: join(dir, 'app'), NETWORK_LOG: join(dir, 'network.log') },
      cwd: dir,
      columns: 80,
      rows: 24,
    });
    // One letter at a time: a terminal that is still in raw mode would give the first one at once. Only the letter is new then.
    await terminal.play([...steps, { see: 'shell>', type: 'a' }, { see: 'a', after: 300, type: 'b', press: 'enter' }, { see: 'read "ab"' }]);
    expect(await terminal.exited).toBe(0);
  });
});
