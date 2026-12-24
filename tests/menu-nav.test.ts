import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.ts';
import { translate, type Lang } from '../src/i18n/index.ts';
import { runMenu, type MenuHost } from '../src/menu.ts';
import { scriptedTerminal } from './helpers/menu-io.ts';

let dir: string;
let csv: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pac-menu-nav-'));
  csv = join(dir, 'list.csv');
  writeFileSync(csv, 'phone\n0901234567\n');
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const HOME = 'Phone App Checker v9.9.9';

/** Answer the menu's questions until it ends; a login that succeeds leaves a session behind, as the real one does. */
async function walk(answers: string[], options: { loginWorks?: boolean } = {}) {
  const config = join(dir, 'config.json');
  const dataDir = join(dir, 'data');
  writeFileSync(config, JSON.stringify({ configVersion: 3, dataDir }));
  const terminal = scriptedTerminal(answers);
  const runs: string[][] = [];
  const host: MenuHost = {
    io: terminal.io,
    version: 'v9.9.9',
    cwd: dir,
    homeDir: dir,
    env: {},
    loadConfig: () => loadConfig(config),
    configFile: () => config,
    saveTelegramCredentials: () => {},
    run: async (args) => {
      runs.push(args);
      if (args[0] !== 'login') return { code: 0 };
      if (options.loginWorks === false) return { code: 1, error: 'timed out' };
      mkdirSync(join(dataDir, 'sessions', args[1] as string, args[3] as string), { recursive: true });
      return { code: 0 };
    },
  };
  expect(await runMenu(host)).toBe(0);
  // Every answer was asked for: nobody was sent to a screen the script does not know of.
  expect(terminal.remaining()).toEqual([]);
  const screen = terminal.screen().replace(/\s+/g, ' ');
  return { runs, screen, count: (text: string) => screen.split(text).length - 1 };
}

describe('a login started because the check had no account', () => {
  it('goes on with the check, and from there back to the main menu', async () => {
    const { runs, screen, count } = await walk(['1', 'y', 'zalo', '', csv, '', '', '0']);
    expect(runs.map((args) => args[0])).toEqual(['login', 'check']);
    expect(runs[1]).toContain(csv);
    // The main menu only before and after; nobody is told to choose 1 again.
    expect(count(HOME)).toBe(2);
    expect(screen).not.toContain('Next step: choose 1');
  });

  it('b at the check it returned to leads to the main menu, not to the login', async () => {
    const { count } = await walk(['1', 'y', 'zalo', '', 'b', '0']);
    expect(count(HOME)).toBe(2);
    expect(count('Log in to which app?')).toBe(1);
  });

  it.each([
    ['given up', ['1', 'y', '', '0'], true],
    ['failed', ['1', 'y', 'zalo', '', '0'], false],
  ])('does not ask the same question again when the login was %s', async (_name, answers, loginWorks) => {
    const { count } = await walk(answers, { loginWorks });
    expect(count('No account is logged in yet, so nothing can be checked.')).toBe(1);
    expect(count(HOME)).toBe(2);
  });

  it('a login from the main menu still names the next step and returns there', async () => {
    const { screen, count } = await walk(['2', 'zalo', '', '0']);
    expect(screen).toContain('Next step: choose 1');
    expect(count(HOME)).toBe(2);
  });
});

describe('back', () => {
  it('returns to the screen that opened this one: language, settings, main menu', async () => {
    // Settings row 3 is the language, and 2 there is Vietnamese: the settings show again, now in Vietnamese.
    const { screen, count } = await walk(['7', '3', '2', 'b', '0']);
    const folder = (lang: Lang): string => translate(lang, 'settingsDataDir', { path: '' }).trim();
    expect(count(folder('en'))).toBe(1);
    expect(count(folder('vi'))).toBe(1);
    expect(count(HOME)).toBe(2);
    expect(screen.lastIndexOf(folder('vi'))).toBeLessThan(screen.lastIndexOf(HOME));
  });

  it('from the language opened on the main menu leads straight there', async () => {
    expect((await walk(['l', 'b', '0'])).count(HOME)).toBe(2);
  });
});
