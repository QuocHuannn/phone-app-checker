import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.ts';
import { saveTelegramCredentials } from '../src/config-write.ts';
import { translator } from '../src/i18n/index.ts';
import { runMenu, type CommandResult, type MenuHost } from '../src/menu.ts';
import { openRecentFiles } from '../src/recent.ts';
import { Store } from '../src/store.ts';
import type { App } from '../src/types.ts';
import { displayWidth, formatLocalTime, stripAnsi } from '../src/ui.ts';
import { fakeTty, type FakeTty } from './helpers/fake-tty.ts';
import { screenGrid } from './helpers/screen-grid.ts';

const ESC = '\u001b';
const UP = `${ESC}[A`;
const DOWN = `${ESC}[B`;
const RICH_ENV = { TERM: 'xterm-256color', COLORFGBG: '7;0' };
const CSV = 'name,phone\nAn,0901234567\n';

let dir: string;
let work: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pac-menu-ui-'));
  work = join(dir, 'work');
  mkdirSync(work);
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

interface Setup {
  accounts?: Partial<Record<App, string[]>>;
  telegram?: { apiId: number; apiHash: string };
  results?: CommandResult[];
  env?: NodeJS.ProcessEnv;
  openUrl?: MenuHost['openUrl'];
  saveTheme?: MenuHost['saveTheme'];
}

function build(io: MenuHost['io'], setup: Setup = {}) {
  const dataDir = join(dir, 'data');
  for (const [app, names] of Object.entries(setup.accounts ?? {})) {
    for (const name of names ?? []) mkdirSync(join(dataDir, 'sessions', app, name), { recursive: true });
  }
  const configFile = join(dir, 'config.json');
  writeFileSync(configFile, JSON.stringify({ dataDir, apps: { telegram: { options: setup.telegram ?? {} } } }));
  const runs: string[][] = [];
  const opened: string[] = [];
  const results = [...(setup.results ?? [])];
  const host: MenuHost = {
    io,
    version: 'v9.9.9',
    cwd: work,
    homeDir: '/home/tester',
    env: setup.env ?? RICH_ENV,
    loadConfig: () => loadConfig(configFile),
    configFile: () => configFile,
    saveTelegramCredentials: (apiId, apiHash) => saveTelegramCredentials(configFile, apiId, apiHash),
    run: async (args) => {
      runs.push(args);
      return results.shift() ?? { code: 0 };
    },
    ...(setup.openUrl === undefined
      ? {
          openUrl: async (url: string) => {
            opened.push(url);
            return true;
          },
        }
      : { openUrl: setup.openUrl }),
    ...(setup.saveTheme === undefined ? {} : { saveTheme: setup.saveTheme }),
  };
  return { host, runs, opened, configFile };
}

/**
 * The screen as a person reads it: ANSI removed and every run of blanks / line breaks one space, so a sentence the
 * menu wrapped at the window width still matches. Positions returned by `until` index into this text.
 */
const view = (tty: FakeTty): string => stripAnsi(tty.screen()).replace(/\s+/g, ' ');

/** Wait until `text` is on screen, after the first `from` characters of `view`. */
async function until(tty: FakeTty, text: string, from = 0): Promise<number> {
  const wanted = text.replace(/\s+/g, ' ');
  for (let tries = 0; tries < 400; tries += 1) {
    const plain = view(tty);
    const at = plain.indexOf(wanted, from);
    if (at >= 0) return at + text.length;
    await new Promise((resolve) => setImmediate(resolve));
  }
  throw new Error(`never saw ${JSON.stringify(text)} on screen:\n${view(tty).slice(-900)}`);
}

/** Wait for `text`, then send `keys`; returns the screen position after `text` for the next wait. */
async function answer(tty: FakeTty, text: string, keys: string, from = 0): Promise<number> {
  const at = await until(tty, text, from);
  await tty.send(keys);
  return at;
}

/** The menu is drawn again after every action; quit from it (needs the banner, so a window of 20 rows or more). */
async function quitFrom(tty: FakeTty, from: number): Promise<void> {
  const again = await until(tty, 'Accounts ready:', from);
  await answer(tty, '↑↓ move · Enter select', '0', again);
}

/** Menu item 1 up to and including the "use this file?" answer; returns the screen position after it. */
async function chooseCsv(tty: FakeTty, csv: string): Promise<number> {
  let at = await answer(tty, 'q quit', '1');
  at = await answer(tty, 'CSV file (b = back): ', `${csv}\r`, at);
  return answer(tty, 'Use this file? (Enter = continue, b = pick another): ', '\r', at);
}

describe('rich main menu (arrow keys on a real terminal)', () => {
  it('shows the banner with name, version and the accounts strip, the rows with their keys, and the hint footer', async () => {
    const tty = fakeTty({ columns: 100 });
    const { host } = build(tty.io, { accounts: { whatsapp: ['default'] } });
    const done = runMenu(host);
    await until(tty, '↑↓ move · Enter select · q quit');
    const screen = view(tty);
    expect(screen).toContain('╭─ Phone App Checker v9.9.9');
    expect(screen).toContain('Accounts ready:');
    // Icon and word together: the state never rests on a symbol or a colour alone.
    expect(screen).toContain('✔ whatsapp 1 account');
    for (const app of ['telegram', 'zalo', 'viber', 'line']) expect(screen).toContain(`○ ${app} none`);
    for (const row of ['1 Check a CSV file', '2 Log in an app account', '3 View logged-in accounts', '4 Rebuild the latest report', '5 View run history', '6 Guide / warnings', '7 Settings', '0 Quit']) {
      expect(screen).toContain(row);
    }
    expect(screen).toContain('L Language / Ngôn ngữ / Bahasa / 언어 / 语言: English');
    expect(screen).toContain('❯ 1 Check a CSV file');
    // No double-width emoji in the chrome: they misalign the columns in many terminals.
    expect(screen).not.toMatch(/[✅⬜🔍🔑👤📖🚪🌐]/u);
    await tty.send('0');
    expect(await done).toBe(0);
    expect(tty.rawModes.at(-1)).toBe(false);
  });

  it('navigates with the arrow keys and Enter: ↓↓ then Enter opens item 3 (accounts), b goes back, q quits', async () => {
    const tty = fakeTty();
    const { host, runs } = build(tty.io, { accounts: { telegram: ['a'] }, results: [{ code: 0 }] });
    const done = runMenu(host);
    let at = await answer(tty, 'q quit', `${DOWN}${DOWN}\r`);
    at = await until(tty, '› View logged-in accounts', at);
    at = await until(tty, 'Enter log in again', at);
    await tty.send('b');
    at = await until(tty, 'Accounts ready:', at);
    await answer(tty, 'q quit', 'q', at);
    expect(await done).toBe(0);
    expect(runs).toEqual([]);
    expect(view(tty)).toContain('Goodbye.');
  });

  it('↑ from the first row wraps to the last (Quit); Esc also quits', async () => {
    const tty = fakeTty();
    const { host } = build(tty.io);
    const done = runMenu(host);
    await answer(tty, 'q quit', UP);
    await until(tty, '❯ 0 Quit');
    await tty.send(ESC);
    expect(await done).toBe(0);
    expect(view(tty)).toContain('Goodbye.');
  });

  it('number keys pick at once: 6 shows the guide in a box and waits for Enter before the menu comes back, then 0 quits', async () => {
    const tty = fakeTty();
    const { host, runs } = build(tty.io);
    const done = runMenu(host);
    let at = await answer(tty, 'q quit', '6');
    at = await until(tty, '╭─ GUIDE AND WARNINGS', at);
    expect(view(tty)).toContain('│ - Only check numbers of people who agreed to be contacted.');
    at = await answer(tty, 'Press Enter for the menu.', '\r', at);
    await quitFrom(tty, at);
    expect(await done).toBe(0);
    expect(runs).toEqual([]);
  });

  it('without any account the accounts lead straight to adding the first one', async () => {
    const tty = fakeTty();
    const { host, runs } = build(tty.io);
    const done = runMenu(host);
    await answer(tty, 'q quit', '3');
    const at = await answer(tty, 'No account is logged in yet. You need at least one to look up phone numbers.', 'b');
    await quitFrom(tty, at);
    await done;
    expect(runs).toEqual([]);
  });

  it('L opens the language list (arrow keys, current language starred) and a number switches it at once', async () => {
    const tty = fakeTty();
    const { host } = build(tty.io);
    const saved: string[] = [];
    host.saveLanguage = (lang) => void saved.push(lang);
    const done = runMenu(host);
    const at = await answer(tty, 'q quit', 'l');
    await until(tty, '❯ 1 English *', at);
    await tty.send('2');
    await until(tty, 'Ngôn ngữ: Tiếng Việt.');
    // The whole menu is now Vietnamese.
    await until(tty, '↑↓ di chuyển · Enter chọn · q thoát');
    await tty.send('0');
    await done;
    expect(saved).toEqual(['vi']);
  });

  it('Ctrl+C at the menu says goodbye and leaves the terminal as it found it', async () => {
    const tty = fakeTty();
    const { host } = build(tty.io);
    const done = runMenu(host);
    await answer(tty, 'q quit', '\u0003');
    expect(await done).toBe(0);
    expect(view(tty)).toContain('Goodbye.');
    expect(tty.rawModes.at(-1)).toBe(false);
    expect(tty.screen()).toContain(`${ESC}[?25h`);
  });

  it('falls back to the numbered prompt when raw mode is not available (banner and colours stay)', async () => {
    const tty = fakeTty({ rawMode: false });
    const { host } = build(tty.io);
    const done = runMenu(host);
    await until(tty, 'Choose 0-7 or L, then Enter: ');
    const screen = view(tty);
    expect(screen).toContain('╭─ Phone App Checker v9.9.9');
    expect(screen).toContain('1. Check a CSV file');
    expect(screen).not.toContain('↑↓ move');
    await tty.send('0\r');
    expect(await done).toBe(0);
  });

  it.each([
    ['NO_COLOR', { TERM: 'xterm-256color', NO_COLOR: '1' }],
    ['TERM=dumb', { TERM: 'dumb' }],
    ['no TERM', {}],
    ['PHONE_APP_CHECKER_PLAIN', { TERM: 'xterm-256color', PHONE_APP_CHECKER_PLAIN: '1' }],
  ])('%s: the classic numbered menu, no escape sequence of ours at all', async (_name, env) => {
    // Node's own readline redraws the prompt line with cursor escapes unless the host TERM is "dumb"; that is
    // not ours and depends on the shell running the tests, so pin it. `env` below is what the menu itself sees.
    vi.stubEnv('TERM', 'dumb');
    const tty = fakeTty();
    const { host } = build(tty.io, { env });
    const done = runMenu(host);
    await until(tty, 'Choose 0-7 or L, then Enter: ');
    expect(tty.screen()).toContain('=== Phone App Checker v9.9.9 ===');
    expect(tty.screen()).not.toMatch(/\u001b\[(?!\?)/);
    expect(tty.screen()).not.toContain('╭');
    expect(tty.screen()).not.toMatch(/[✅⬜✔○]/u);
    // The accounts are still shown, in words and ASCII.
    expect(view(tty)).toContain('Accounts ready: [ ] telegram none');
    await tty.send('0\r');
    await done;
  });
});

describe('a configuration that cannot be read', () => {
  it('is explained on the home screen at once, with the file to mend', async () => {
    const tty = fakeTty({ columns: 100 });
    const { host, configFile } = build(tty.io);
    writeFileSync(configFile, '{ "maxAgeDays": "soon" }');
    const done = runMenu(host);
    await until(tty, 'q quit');
    const screen = view(tty).replaceAll('│ ', '');
    expect(screen).toContain('The configuration file cannot be used, so checks and logins will not work: Config error: maxAgeDays must be a non-negative number');
    expect(screen.replaceAll(' ', '')).toContain(configFile);
    expect(screen).not.toContain('Accounts ready');
    await tty.send('0');
    await done;
  });
});

describe('the menu on a screen grid (what the user actually sees)', () => {
  it.each([
    { columns: 80, rows: 24 },
    { columns: 60, rows: 20 },
    { columns: 40, rows: 12 },
  ])('keeps every line inside the window and leaves no list behind when it closes ($columns x $rows)', async ({ columns, rows }) => {
    const tty = fakeTty({ columns, rows });
    const { host } = build(tty.io, { accounts: { whatsapp: ['default'] } });
    const done = runMenu(host);
    await until(tty, 'q quit');
    const open = screenGrid({ columns, rows });
    open.feed(tty.screen());
    const lines = open.text();
    for (const line of lines) expect(displayWidth(line)).toBeLessThanOrEqual(columns);
    // The highlighted row and the hint are on screen even when the window is small.
    expect(lines.some((line) => line.startsWith('❯') && line.includes('Check a CSV file'))).toBe(true);
    expect(lines.some((line) => line.includes('q quit'))).toBe(true);

    await tty.send('0');
    await done;
    const closed = screenGrid({ columns, rows });
    closed.feed(tty.screen());
    const snapshot = closed.snapshot();
    expect(snapshot).toContain('Goodbye.');
    expect(snapshot).not.toContain('Log in an app account');
    for (const line of closed.text()) expect(displayWidth(line)).toBeLessThanOrEqual(columns);
  });

  it('the plain tier wraps every line to a narrow window and still shows the accounts status line', async () => {
    vi.stubEnv('TERM', 'dumb');
    const columns = 40;
    const tty = fakeTty({ columns, rows: 24 });
    const { host } = build(tty.io, { env: { NO_COLOR: '1' }, accounts: { telegram: ['a'] } });
    const done = runMenu(host);
    const prompt = await until(tty, 'Choose 0-7 or L, then Enter: ');
    const menu = stripAnsi(tty.screen()).slice(0, stripAnsi(tty.screen()).indexOf('Choose 0-7 or L, then Enter: '));
    for (const line of menu.split('\n')) expect(displayWidth(line)).toBeLessThanOrEqual(columns - 1);
    expect(view(tty)).toContain('Accounts ready: [ok] telegram 1 account');
    expect(view(tty)).toContain('[ ] whatsapp none');

    await tty.send('6\r');
    const paused = await until(tty, 'Press Enter for the menu.', prompt);
    const guide = stripAnsi(tty.screen()).slice(stripAnsi(tty.screen()).indexOf('GUIDE AND WARNINGS'), stripAnsi(tty.screen()).lastIndexOf('Press Enter for the menu.'));
    expect(guide.length).toBeGreaterThan(100);
    for (const line of guide.split('\n')) expect(displayWidth(line)).toBeLessThanOrEqual(columns - 1);
    await tty.send('\r');
    await answer(tty, 'Choose 0-7 or L, then Enter: ', '0\r', paused);
    await done;
  });
});

describe('settings', () => {
  it('lists the config in an arrow-key list and Enter on the theme row cycles and saves it', async () => {
    const saved: string[] = [];
    const tty = fakeTty({ columns: 80, rows: 24 });
    const { host } = build(tty.io, { accounts: { telegram: ['a'] }, saveTheme: (theme) => void saved.push(theme) });
    const done = runMenu(host);
    let at = await answer(tty, 'q quit', '7');
    at = await until(tty, 'Esc or b back', at);
    for (const row of ['Theme: Auto', 'Language: English', 'Remember recent files: on', 'Data folder:', 'Config file:']) {
      expect(view(tty)).toContain(row);
    }
    // Enter activates the highlighted theme row: the next mode is applied and saved.
    await tty.send('\r');
    at = await until(tty, 'Theme saved', at);
    expect(saved).toEqual(['dark']);
    expect(view(tty).slice(at)).toContain('Theme: Dark');
    // b goes back to the main menu, 0 quits.
    await tty.send('b');
    await until(tty, 'q quit', at);
    await tty.send('0');
    await done;
  });
});

describe('guide pages', () => {
  it('splits the guide into pages that fit a short window: Enter reads the next page, the last one waits for Enter', async () => {
    const tty = fakeTty({ columns: 80, rows: 14 });
    const { host } = build(tty.io);
    const done = runMenu(host);
    let at = await answer(tty, 'q quit', '6');
    at = await until(tty, 'Guide and warnings · page 1 of 2', at);
    const first = view(tty).slice(at);
    expect(first).toContain('agreed to be contacted');
    expect(first).not.toContain('Zalo only checks');
    at = await answer(tty, 'Enter = next page · b back', '\r', at);
    at = await until(tty, 'Guide and warnings · page 2 of 2', at);
    expect(view(tty).slice(at)).toContain('Zalo only checks Vietnamese numbers (+84)');
    at = await answer(tty, 'Press Enter for the menu.', '\r', at);
    await answer(tty, 'q quit', '0', at);
    expect(await done).toBe(0);
  });

  it('b stops after the first page and goes straight back to the menu', async () => {
    const tty = fakeTty({ columns: 80, rows: 14 });
    const { host } = build(tty.io);
    const done = runMenu(host);
    let at = await answer(tty, 'q quit', '6');
    at = await answer(tty, 'Enter = next page · b back', 'b\r', at);
    await answer(tty, 'q quit', '0', at);
    expect(await done).toBe(0);
    expect(view(tty)).not.toContain('page 2 of 2');
  });
});

describe('the closing box on a rich terminal', () => {
  it('a finished check ends in a "Report saved to" box with the next steps; incomplete runs get a prominent warning; the file just used is offered again', async () => {
    const csv = join(work, 'customers.csv');
    writeFileSync(csv, CSV);
    const out = join(work, 'report.csv');
    const tty = fakeTty({ columns: 120 });
    const { host, runs } = build(tty.io, {
      accounts: { telegram: ['a'] },
      results: [{ code: 0, report: { path: out, inconclusive: 0 } }, { code: 0, report: { path: out, inconclusive: 7 } }],
    });
    const done = runMenu(host);
    let at = await chooseCsv(tty, csv);
    at = await answer(tty, 'Report file (Enter = ', '\r', at);
    await until(tty, '╭─ Report saved to', at);
    let box = view(tty).slice(at);
    // The path is long (a temp folder): the title and the Finder hint cut it from the left, keeping the file name.
    expect(box).toMatch(/╭─ Report saved to [^ ]*report\.csv ─/);
    expect(box).toContain('│ Next: open the file with Excel or Numbers (double-click it).');
    // A cut path cannot be pasted: the command is left out and the whole path shown instead.
    expect(box).not.toContain('open -R');
    expect(box.replaceAll('│ ', '').replaceAll(' ', '')).toContain(out);
    expect(box).not.toContain('INCOMPLETE');
    // The check ends in a pause: Enter returns to the menu.
    await tty.send('\r');
    // Second run: the menu is back and the file just used is the first choice on the list; 7 numbers are still without an answer.
    at = await until(tty, 'Accounts ready:', at);
    at = await answer(tty, '↑↓ move · Enter select', '1', at);
    at = await answer(tty, 'Choose the phone list (CSV)', '1', at);
    expect(view(tty).slice(at)).toContain('customers.csv');
    at = await answer(tty, 'Use this file? (Enter = continue, b = pick another): ', '\r', at);
    at = await answer(tty, 'Report file (Enter = ', '\r', at);
    // (the fake command writes no file, so no overwrite question comes up)
    // The box wraps long sentences at the window width; each continuation line starts with the box bar.
    await until(tty, 'INCOMPLETE: the report is NOT final.', at);
    await until(tty, 'Lookups without a', at);
    box = view(tty).slice(at).replaceAll('│ ', '');
    expect(box).toContain('Lookups without a fresh answer: 7.');
    expect(box).toContain('Run the same check again with the same file to continue; finished numbers are not repeated.');
    // The warning is bold red on a rich terminal.
    expect(tty.screen()).toMatch(/\u001b\[31m\u001b\[1m[^\n]*INCOMPLETE/);
    await tty.send('\r'); // the pause after the box
    await quitFrom(tty, at);
    await done;
    expect(runs.map((run) => run[0])).toEqual(['check', 'check']);
  });

  it('a check stopped with Ctrl+C ends in the box alone: no failure message, the reasons inside', async () => {
    const csv = join(work, 'customers.csv');
    writeFileSync(csv, CSV);
    const tty = fakeTty({ columns: 100 });
    const { host } = build(tty.io, {
      accounts: { telegram: ['a'] },
      results: [{ code: 130, report: { path: '/r/customers-report.csv', inconclusive: 3, notes: ['telegram: 3 inconclusive (0 attempted, 0 conclusive)', '  - aborted: the run was interrupted'] } }],
    });
    const done = runMenu(host);
    let at = await chooseCsv(tty, csv);
    at = await answer(tty, 'Report file (Enter = ', '\r', at);
    const end = await until(tty, 'Press Enter for the menu.', at);
    const closing = view(tty).slice(at, end).replaceAll('│ ', '');
    expect(closing).not.toContain('did not succeed');
    expect(closing).not.toContain('Stopped midway');
    expect(closing.match(/INCOMPLETE/g)).toHaveLength(1);
    expect(closing).toContain('- aborted: the run was interrupted');
    // The path is short enough here for a command that can be copied whole.
    expect(closing).toContain("open -R '/r/customers-report.csv'");
    await tty.send('\r');
    await quitFrom(tty, end);
    await done;
  });

  it('truncates a very long report path from the left in the box instead of wrapping it', async () => {
    const csv = join(work, 'customers.csv');
    writeFileSync(csv, CSV);
    const long = join(work, 'very', 'long', 'folder', 'name', 'that', 'goes', 'on', 'and', 'on', 'for', 'a', 'while', 'report.csv');
    const tty = fakeTty({ columns: 60 });
    const { host } = build(tty.io, { accounts: { telegram: ['a'] }, results: [{ code: 0, report: { path: long, inconclusive: 0 } }] });
    const done = runMenu(host);
    let at = await chooseCsv(tty, csv);
    at = await answer(tty, 'Report file (Enter = ', '\r', at);
    await until(tty, '╭─ Report saved to', at);
    const raw = stripAnsi(tty.screen());
    const lines = raw
      .slice(raw.lastIndexOf('╭─ Report saved to'))
      .split('\n')
      .slice(0, 5)
      .map((line) => line.split('\r')[0] as string);
    expect(lines[0]).toMatch(/^╭─ Report saved to …/);
    expect(lines[0]).toContain('report.csv');
    for (const line of lines) expect([...line].length).toBeLessThanOrEqual(59);
    await tty.send('\r'); // the pause after the box
    await answer(tty, 'q quit', '0', at);
    await done;
  });
});

describe('the file step: recent files, preview, app checklist', () => {
  const seed = (...names: string[]): string[] => {
    const recent = openRecentFiles(join(dir, 'data'));
    const paths = names.map((name) => {
      const path = join(work, name);
      writeFileSync(path, CSV);
      return path;
    });
    for (const path of paths) recent?.add(path);
    return paths;
  };

  it('offers the last files used before asking for a path: a number picks one, and a file that vanished is greyed and cannot be picked', async () => {
    const [a, b] = seed('a.csv', 'b.csv') as [string, string]; // newest first: b, a
    rmSync(a);
    const tty = fakeTty({ columns: 100 });
    const { host, runs } = build(tty.io, { accounts: { telegram: ['x'] } });
    const done = runMenu(host);
    let at = await answer(tty, 'q quit', '1');
    at = await until(tty, 'Choose the phone list (CSV)', at);
    const picker = view(tty).slice(at);
    expect(picker).toContain('1 b.csv');
    expect(picker).toContain('2 a.csv');
    expect(picker).toContain('missing');
    expect(picker).toContain('Type or paste a path');
    await tty.send('2'); // the vanished file: nothing happens
    await tty.send('1');
    at = await answer(tty, 'Use this file? (Enter = continue, b = pick another): ', '\r', at);
    at = await answer(tty, 'Report file (Enter = ', '\r', at);
    await quitFrom(tty, at);
    await done;
    expect(runs).toHaveLength(1);
    expect(runs[0]?.at(-1)).toBe(b);
  });

  it('c clears the list and stops remembering, after a confirmation; a path can still be typed', async () => {
    seed('a.csv');
    const tty = fakeTty({ columns: 100 });
    const { host, runs } = build(tty.io, { accounts: { telegram: ['x'] } });
    const done = runMenu(host);
    let at = await answer(tty, 'q quit', '1');
    at = await answer(tty, 'Choose the phone list (CSV)', 'c', at);
    at = await answer(tty, 'Clear the recent files and stop remembering them? (y/N; y = yes, n = no · Esc or b back): ', 'y\r', at);
    at = await until(tty, 'Recent files cleared; remembering is now off.', at);
    at = await answer(tty, 'CSV file (b = back): ', 'b\r', at);
    await quitFrom(tty, at);
    await done;
    expect(runs).toEqual([]);
    expect(JSON.parse(readFileSync(join(dir, 'data', 'recent-files.json'), 'utf8'))).toEqual({ enabled: false, files: [] });
  });

  it('a file dropped on the list is taken as the file, whatever letters its path has; one that is not there is explained', async () => {
    seed('a.csv');
    const dropped = join(work, 'clear 1.csv');
    writeFileSync(dropped, CSV);
    const tty = fakeTty({ columns: 100 });
    const { host, runs } = build(tty.io, { accounts: { telegram: ['x'] } });
    const done = runMenu(host);
    let at = await answer(tty, 'q quit', '1');
    at = await answer(tty, 'Choose the phone list (CSV)', `${dropped.replaceAll(' ', '\\ ')} `, at);
    // The list waits a moment for the rest of a long path.
    await vi.waitFor(() => expect(view(tty).slice(at)).toContain('clear 1.csv · phone column "phone"'));
    at = await answer(tty, 'Use this file? (Enter = continue, b = pick another): ', 'b\r', at);
    at = await answer(tty, 'Choose the phone list (CSV)', '/nowhere/b.csv', at);
    await vi.waitFor(() => expect(view(tty).slice(at)).toContain('File not found: /nowhere/b.csv'));
    at = await answer(tty, 'CSV file (b = back): ', ESC, at);
    await vi.waitFor(() => expect(view(tty).slice(at)).toContain('Accounts ready:'));
    await quitFrom(tty, at);
    await done;
    expect(runs).toEqual([]);
    expect(view(tty)).not.toContain('stop remembering them?');
  });

  it('Esc at the list goes back to the menu without asking for a path', async () => {
    seed('a.csv');
    const tty = fakeTty({ columns: 100 });
    const { host, runs } = build(tty.io, { accounts: { telegram: ['x'] } });
    const done = runMenu(host);
    let at = await answer(tty, 'q quit', '1');
    at = await answer(tty, 'Choose the phone list (CSV)', ESC, at);
    await quitFrom(tty, at);
    await done;
    expect(runs).toEqual([]);
    expect(view(tty)).not.toContain('CSV file (b = back)');
  });

  it('previews the file before the run (rows, usable, unusable, countries) and b goes back to choosing', async () => {
    const csv = join(work, 'mixed.csv');
    writeFileSync(csv, 'name,phone\nAn,0901234567\nBinh,+65 9123 4567\nCuong,abc\n');
    const tty = fakeTty({ columns: 100 });
    const { host, runs } = build(tty.io, { accounts: { telegram: ['a'] } });
    const done = runMenu(host);
    let at = await answer(tty, 'q quit', '1');
    at = await answer(tty, 'CSV file (b = back): ', `${csv}\r`, at);
    at = await until(tty, 'Use this file? (Enter = continue, b = pick another): ', at);
    const preview = view(tty).slice(0, at);
    expect(preview).toContain('mixed.csv · phone column "phone"');
    expect(preview).toContain('3 rows · 2 usable numbers · 1 unusable');
    expect(preview).toContain('Unusable, for example: "abc" (kept in the report)');
    expect(preview).toContain('Countries: VN 1 · SG 1');
    expect(runs).toEqual([]);
    await tty.send('b\r');
    at = await answer(tty, 'CSV file (b = back): ', 'b\r', at);
    await quitFrom(tty, at);
    await done;
    expect(runs).toEqual([]);
  });

  it('the app checklist starts with every logged-in app ticked; Space unticks one, Enter runs the rest, in list order', async () => {
    const csv = join(work, 'customers.csv');
    writeFileSync(csv, CSV);
    const tty = fakeTty({ columns: 100 });
    const { host, runs } = build(tty.io, { accounts: { telegram: ['a'], whatsapp: ['w'], zalo: ['z'] } });
    const done = runMenu(host);
    let at = await chooseCsv(tty, csv);
    at = await until(tty, 'Which apps?', at);
    const list = view(tty).slice(at);
    for (const app of ['telegram', 'whatsapp', 'zalo']) expect(list).toContain(`[x] ${app}`);
    await tty.send(' ');
    await tty.send('\r');
    at = await answer(tty, 'Report file (Enter = ', '\r', at);
    await quitFrom(tty, at);
    await done;
    expect(runs).toEqual([['check', '--out', join(work, 'customers-result.xlsx'), '--apps', 'whatsapp,zalo', '--with-csv', '--no-wait', '--', csv]]);
  });

  it('does not tick an app that is turned off in the config: Enter leaves it alone', async () => {
    const csv = join(work, 'customers.csv');
    writeFileSync(csv, CSV);
    const tty = fakeTty({ columns: 100 });
    const { host, runs } = build(tty.io, { accounts: { telegram: ['a'], line: ['l'] } });
    const done = runMenu(host);
    let at = await chooseCsv(tty, csv);
    at = await until(tty, 'Which apps?', at);
    const list = view(tty).slice(at);
    expect(list).toContain('[x] telegram');
    expect(list).toContain('[ ] line');
    expect(list).toContain('l · turned off in the config');
    await tty.send('\r');
    at = await answer(tty, 'Report file (Enter = ', '\r', at);
    await quitFrom(tty, at);
    await done;
    expect(runs[0]?.[4]).toBe('telegram');
  });

  it('tells a first-time user to drag the file in, and never sends a column title raw to the terminal', async () => {
    const csv = join(work, 'hostile.csv');
    writeFileSync(csv, `name,"phone${ESC}]0;pwned\u0007${ESC}[2J"\nAn,0901234567\n`);
    const tty = fakeTty({ columns: 100 });
    const { host } = build(tty.io, { accounts: { telegram: ['a'] } });
    const done = runMenu(host);
    let at = await answer(tty, 'q quit', '1');
    at = await until(tty, 'Drag the CSV file from Finder into this window', at);
    at = await answer(tty, 'CSV file (b = back): ', `${csv}\r`, at);
    at = await until(tty, 'phone column "phone"', at);
    expect(tty.screen()).not.toContain('pwned');
    expect(tty.screen()).not.toContain(`${ESC}[2J`);
    at = await answer(tty, 'Use this file? (Enter = continue, b = pick another): ', 'b\r', at);
    at = await answer(tty, 'CSV file (b = back): ', 'b\r', at);
    await quitFrom(tty, at);
    await done;
  });

  it('Enter with nothing ticked says so and leaves everything unticked', async () => {
    const csv = join(work, 'customers.csv');
    writeFileSync(csv, CSV);
    const tty = fakeTty({ columns: 100 });
    const { host, runs } = build(tty.io, { accounts: { telegram: ['a'], whatsapp: ['w'] } });
    const done = runMenu(host);
    let at = await chooseCsv(tty, csv);
    at = await until(tty, 'Which apps?', at);
    await tty.send(` ${DOWN} \r`); // untick both, then Enter
    at = await until(tty, 'Tick at least one app with the space bar.', at);
    await tty.send(' \r'); // only the highlighted row is ticked again
    at = await answer(tty, 'Report file (Enter = ', '\r', at);
    await quitFrom(tty, at);
    await done;
    expect(runs).toHaveLength(1);
    expect(runs[0]?.[4]).toBe('whatsapp');
  });

  it('b at the checklist goes back without running anything', async () => {
    const csv = join(work, 'customers.csv');
    writeFileSync(csv, CSV);
    const tty = fakeTty({ columns: 100 });
    const { host, runs } = build(tty.io, { accounts: { telegram: ['a'], whatsapp: ['w'] } });
    const done = runMenu(host);
    let at = await chooseCsv(tty, csv);
    at = await answer(tty, 'Which apps?', 'b', at);
    await quitFrom(tty, at);
    await done;
    expect(runs).toEqual([]);
  });
});

describe('account states on the home screen', () => {
  const NOW = Date.UTC(2026, 9, 8, 5, 0, 0);
  const HOUR = 60 * 60 * 1000;

  /** Record account states in a real database and let the menu read them, as the CLI does. */
  function record(host: MenuHost, states: { app: App; name: string; cooldownUntil?: number; disabledReason?: string }[]): void {
    const store = Store.open(join(dir, 'data'));
    for (const { app, name, ...state } of states) store.saveAccount({ ...store.getAccount(app, name), ...state });
    store.close();
    host.now = () => NOW;
    host.readStore = (cfg, read) => {
      const open = Store.open(cfg.dataDir);
      try {
        return read(open);
      } finally {
        open.close();
      }
    };
  }

  it('the home screen shows resting and disabled accounts as such, not as ready', async () => {
    const tty = fakeTty({ columns: 120 });
    const { host } = build(tty.io, { accounts: { telegram: ['a', 'b', 'c'], whatsapp: ['w'], zalo: ['z'], line: ['l'] } });
    record(host, [
      { app: 'telegram', name: 'b', cooldownUntil: NOW + HOUR },
      { app: 'telegram', name: 'c', disabledReason: 'banned' },
      { app: 'whatsapp', name: 'w', cooldownUntil: NOW + 2 * HOUR },
      { app: 'zalo', name: 'z', disabledReason: 'logged out' },
      { app: 'line', name: 'l', cooldownUntil: NOW - HOUR },
    ]);
    const done = runMenu(host);
    await until(tty, 'q quit');
    const screen = view(tty).replaceAll('│ ', '');
    expect(screen).toContain('✔ telegram 1 account (1 resting, 1 disabled)');
    expect(screen).toContain(`◷ whatsapp resting until ${formatLocalTime(NOW + 2 * HOUR, translator(), NOW)}`);
    expect(screen).toContain('✖ zalo not usable');
    expect(screen).toContain('✔ line 1 account');
    await tty.send('0');
    await done;
  });
});
