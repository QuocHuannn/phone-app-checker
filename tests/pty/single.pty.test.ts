import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { translator } from '../../src/i18n/index.ts';
import { displayWidth } from '../../src/ui.ts';
import { homeEnv } from '../helpers/home-env.ts';
import { offlineProgram, openTerminal, systemPty, type Terminal } from '../helpers/pty.ts';

let dir: string;
let terminal: Terminal | undefined;

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'pac-pty-one-')));
  terminal = undefined;
  const quick = { enabled: true, minIntervalMs: 0, jitterMs: 0 };
  for (const [app, name] of [['telegram', 'default'], ['zalo', 'shop']] as const) mkdirSync(join(dir, 'app', 'data', 'sessions', app, name), { recursive: true });
  writeFileSync(join(dir, 'app', 'checker.config.json'), JSON.stringify({ configVersion: 3, dataDir: 'data', apps: { telegram: quick, zalo: quick } }));
});
afterEach(async () => {
  terminal?.close();
  await terminal?.exited;
  rmSync(dir, { recursive: true, force: true });
});

const vi = translator('vi');

describe.skipIf(!systemPty.available())('one number in a real terminal, Vietnamese', () => {
  const start = (columns: number, rows: number): Terminal =>
    (terminal = openTerminal({
      ...offlineProgram('lookup-screens-child.ts', ['single']),
      env: { ...homeEnv(dir), PATH: process.env.PATH ?? '', TERM: 'xterm-256color', PHONE_APP_CHECKER_HOME: join(dir, 'app'), NETWORK_LOG: join(dir, 'network.log') },
      cwd: dir,
      columns,
      rows,
    }));

  it('shows the answer after a yes, and leaves no file and no history behind', async () => {
    const { play, exited, said, screen } = start(80, 24);
    await play([
      { see: 'Số điện thoại (', type: '0901 234 567', press: 'enter' },
      { see: 'chương trình hiểu là +84901234567 (Việt Nam)', press: 'enter' },
      { see: `❯ ${vi('oneConsentNo')}`, press: 'down' },
      { see: `❯ ${vi('oneConsentYes')}`, press: 'enter' },
      { see: vi('oneResultTitle', { number: '+84901234567' }) },
    ]);
    const shown = screen().join('\n');
    expect(shown).toMatch(/telegram +Có +vừa hỏi lúc/);
    expect(shown).toMatch(/zalo +Có +vừa hỏi lúc/);
    for (const row of screen()) expect(displayWidth(row)).toBeLessThanOrEqual(80);
    await play([{ see: vi('oneAnother'), press: 'esc' }, { see: '-> back' }]);
    expect(await exited).toBe(0);
    expect(said()).not.toMatch(/Error|undefined/);
    // Beside the app folder only the note that a command is running, where each system keeps such things.
    expect(readdirSync(dir).filter((name) => !['Library', '.local', 'AppData'].includes(name))).toEqual(['app']);
    expect(existsSync(join(dir, 'app', 'data', 'runs.json'))).toBe(false);
    expect(existsSync(join(dir, 'network.log'))).toBe(false);
  });

  it('Esc leads back step by step, and nobody was asked', async () => {
    const { play, exited, said } = start(60, 18);
    await play([
      { see: 'Số điện thoại (', type: '0901234567', press: 'enter' },
      { see: vi('oneColRoom'), press: 'enter' },
      { see: vi('oneConsentTitle'), press: 'esc' },
      { see: vi('oneColRoom'), press: 'esc' },
      { see: 'Số điện thoại (', press: 'esc' },
      { see: '-> back' },
    ]);
    expect(await exited).toBe(0);
    expect(said()).not.toContain('Đang tra');
    expect(existsSync(join(dir, 'app', 'data', 'checker.db'))).toBe(false);
  });
});
