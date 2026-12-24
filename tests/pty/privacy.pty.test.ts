import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { translator } from '../../src/i18n/index.ts';
import { Store } from '../../src/store.ts';
import { displayWidth } from '../../src/ui.ts';
import { filesWith } from '../helpers/command-env.ts';
import { homeEnv } from '../helpers/home-env.ts';
import { offlineProgram, openTerminal, systemPty, type Terminal } from '../helpers/pty.ts';

const vi = translator('vi');
const DIGITS = '901234567';
const number = '+8490****567';
let dir: string;
let dataDir: string;
let terminal: Terminal | undefined;

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'pac-pty-privacy-')));
  dataDir = join(dir, 'app', 'data');
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(join(dir, 'app', 'checker.config.json'), JSON.stringify({ configVersion: 3, dataDir: 'data' }));
  const store = Store.open(dataDir);
  store.saveResults('zalo', new Map([[`+84${DIGITS}`, 'yes']]), Date.now() - 200 * 24 * 60 * 60 * 1000);
  store.close();
  terminal = undefined;
});
afterEach(async () => {
  terminal?.close();
  await terminal?.exited;
  rmSync(dir, { recursive: true, force: true });
});

const start = (columns: number, rows: number, extra: Record<string, string> = {}): Terminal =>
  (terminal = openTerminal({
    ...offlineProgram('privacy-child.ts', ['vi']),
    env: { ...homeEnv(dir), PATH: process.env.PATH ?? '', TERM: 'xterm-256color', PHONE_APP_CHECKER_HOME: join(dir, 'app'), NETWORK_LOG: join(dir, 'network.log'), ...extra },
    cwd: dir,
    columns,
    rows,
  }));

describe.skipIf(!systemPty.available())('personal data in a real terminal, Vietnamese', () => {
  it('80x24: erases one person and shows how it ended', async () => {
    const { play, screen, exited } = start(80, 24);
    await play([
      { see: vi('privEraseOneWhy'), type: '1' },
      { see: vi('privNumberField'), type: `0${DIGITS}`, press: 'enter' },
      { see: vi('privEraseAsk', { number }), type: 'c', press: 'enter' },
      { see: vi('privErasedProof') },
    ]);
    for (const row of screen()) expect(displayWidth(row)).toBeLessThanOrEqual(80);
    expect(screen().join('\n')).toContain(vi('privErasedTitle', { number }));
    await play([{ see: vi('privDone'), press: 'enter' }, { see: vi('privEraseOneWhy'), press: 'esc' }, { see: 'next: back' }]);
    expect(await exited).toBe(0);
    expect(filesWith(dataDir, DIGITS)).toEqual([]);
  });

  it('60x18: cleans up old answers', async () => {
    const { play } = start(60, 18);
    await play([
      { see: vi('privTidy'), type: '2' },
      { see: vi('privAgeOption', { days: 90 }), press: 'enter' },
      { see: vi('privPurgeAsk'), type: 'c', press: 'enter' },
      { see: vi('privTidiedTitle'), press: 'enter' },
      { see: vi('privTidyWhy') },
    ]);
    expect(filesWith(dataDir, DIGITS)).toEqual([]);
  });

  it.each([['rich', {}], ['plain', { NO_COLOR: '1' }]])('%s: Esc at every question leaves everything as it was', async (tier, extra) => {
    const enter = tier === 'plain' ? ({ press: 'enter' } as const) : {};
    const { play, exited } = start(80, 24, extra);
    await play([
      { see: vi('privEraseOneWhy'), type: '1', ...enter },
      { see: vi('privNumberField'), type: `0${DIGITS}`, press: 'enter' },
      { see: vi('privEraseAsk', { number }), press: 'esc' },
      { see: vi('privCancelled'), type: '2', ...enter },
      { see: vi('privAgeOption', { days: 365 }), type: tier === 'plain' ? '1' : '', press: 'enter' },
      { see: vi('privPurgeAsk'), press: 'esc' },
      { see: vi('privAgeOther'), press: 'esc' },
      { see: vi('privTitle'), press: 'esc' },
      { see: 'next: back' },
    ]);
    expect(await exited).toBe(0);
    expect(filesWith(dataDir, DIGITS)).not.toEqual([]);
  });
});
