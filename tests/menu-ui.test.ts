import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.ts';
import { saveTelegramCredentials } from '../src/config-write.ts';
import { runMenu, type CommandResult, type MenuHost } from '../src/menu.ts';
import { openRecentFiles } from '../src/recent.ts';
import type { App } from '../src/types.ts';
import { displayWidth, stripAnsi } from '../src/ui.ts';
import { fakeTty, type FakeTty } from './helpers/fake-tty.ts';
import { wayTo } from './helpers/menu-io.ts';
import { screenGrid } from './helpers/screen-grid.ts';
import { dropped } from './helpers/dropped.ts';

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

/** The top of the main menu, which is drawn again after every action. */
const HOME = '╭─ Phone App Checker v9.9.9';
/** What a numbered list asks on the main menu. */
const TYPED = 'Type the number or letter in front of a line (0 = Quit): ';

/** Open a screen from the main menu by its way in; returns the position to wait from. */
async function openScreen(tty: FakeTty, ...way: Parameters<typeof wayTo>): Promise<number> {
  const [first = '', ...rest] = wayTo(...way);
  let at = await answer(tty, 'q quit', first);
  for (const key of rest) at = await answer(tty, 'Esc or b back', key, at);
  return at;
}

/** Quit from the main menu, once it is back. */
async function quitFrom(tty: FakeTty, from: number): Promise<void> {
  const again = await until(tty, HOME, from);
  await answer(tty, '↑↓ move · Enter select', '0', again);
}

const PLAN = 'What this check will do';

/** Menu item 1 up to the plan of `csv`; returns the screen position after its title. */
async function chooseCsv(tty: FakeTty, csv: string): Promise<number> {
  let at = await answer(tty, 'q quit', '1');
  at = await answer(tty, 'Phone list (Esc or b back): ', `${csv}\r`, at);
  return until(tty, PLAN, at);
}

/** Start the check of the plan on screen: Enter alone does, but not before anybody can have read it. */
async function startPlan(tty: FakeTty, from: number): Promise<number> {
  const at = await until(tty, 'Esc or b back', from);
  await setTimeout(520);
  await tty.send('\r');
  return at;
}

describe('rich main menu (arrow keys on a real terminal)', () => {
  it('shows name, version and accounts, the rows with their keys, and the hint footer', async () => {
    const tty = fakeTty({ columns: 100 });
    const { host } = build(tty.io, { accounts: { whatsapp: ['default'] } });
    const done = runMenu(host);
    await until(tty, 'q quit');
    const screen = view(tty);
    expect(screen).toContain(HOME);
    // Icon and word together: the state never rests on a symbol or a colour alone.
    expect(screen).toContain('✔ whatsapp default 300 of 300 numbers left today');
    expect(screen).toContain('○ no account yet: telegram, zalo, viber, line, threema, matrix');
    for (const row of ['2 Check one number', '3 Accounts', '4 Saved results and history', '5 Trial run', '6 Personal data', '7 Settings', 'H Guide', '0 Quit']) {
      expect(screen).toContain(row);
    }
    expect(screen).toContain('L Language / Ngôn ngữ / Bahasa / 언어 / 语言: English');
    expect(screen).toContain('❯ 1 Check a new file (Excel or CSV)');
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
    at = await until(tty, '› Accounts', at);
    at = await until(tty, 'Enter log in again', at);
    await tty.send('b');
    at = await until(tty, HOME, at);
    await answer(tty, 'q quit', 'q', at);
    expect(await done).toBe(0);
    expect(runs).toEqual([]);
    expect(view(tty)).toContain('Goodbye.');
  });

  it('↑ from the first row wraps to the last (Quit); Esc also quits', async () => {
    const tty = fakeTty();
    const { host } = build(tty.io, { accounts: { telegram: ['a'] } });
    const done = runMenu(host);
    await answer(tty, 'q quit', UP);
    await until(tty, '❯ 0 Quit');
    await tty.send(ESC);
    expect(await done).toBe(0);
    expect(view(tty)).toContain('Goodbye.');
  });

  it('the key of a row picks it at once: h opens the guide, b leads back, then 0 quits', async () => {
    const tty = fakeTty();
    const { host, runs } = build(tty.io);
    const done = runMenu(host);
    let at = await openScreen(tty, 'guide');
    at = await until(tty, '╭─ Guide · page 1 of', at);
    at = await answer(tty, 'Esc or b back', 'b', at);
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

  it('L opens the language list (the current one marked) and a number switches it at once', async () => {
    const tty = fakeTty();
    const { host } = build(tty.io, { accounts: { telegram: ['a'] } });
    const saved: string[] = [];
    host.saveLanguage = (lang) => void saved.push(lang);
    const done = runMenu(host);
    const at = await answer(tty, 'q quit', 'l');
    await until(tty, '❯ 1 English in use', at);
    await tty.send('2');
    await until(tty, 'Ngôn ngữ: Tiếng Việt.');
    // The whole menu is now Vietnamese.
    await until(tty, 'q thoát');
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

  it('falls back to the numbered prompt when raw mode is not available', async () => {
    const tty = fakeTty({ rawMode: false });
    const { host } = build(tty.io);
    const done = runMenu(host);
    await until(tty, TYPED);
    const screen = view(tty);
    expect(screen).toContain('Phone App Checker v9.9.9');
    expect(screen).toContain('1. Check a new file');
    expect(screen).not.toContain('↑↓ move');
    await tty.send('0\r');
    expect(await done).toBe(0);
  });

  it.each([
    ['NO_COLOR', { TERM: 'xterm-256color', NO_COLOR: '1' }],
    ['TERM=dumb', { TERM: 'dumb' }],
    // Windows never sets TERM, and its consoles are no worse for it.
    ...(process.platform === 'win32' ? [] : ([['no TERM', {}]] as [string, NodeJS.ProcessEnv][])),
    ['PHONE_APP_CHECKER_PLAIN', { TERM: 'xterm-256color', PHONE_APP_CHECKER_PLAIN: '1' }],
  ])('%s: the numbered menu, no escape sequence of ours at all', async (_name, env) => {
    // Node's own readline redraws the prompt line with cursor escapes unless the host TERM is "dumb"; that is
    // not ours and depends on the shell running the tests, so pin it. `env` below is what the menu itself sees.
    vi.stubEnv('TERM', 'dumb');
    const tty = fakeTty();
    const { host } = build(tty.io, { env, accounts: { telegram: ['a'] } });
    const done = runMenu(host);
    await until(tty, TYPED);
    expect(tty.screen()).toContain('Phone App Checker v9.9.9');
    expect(tty.screen()).not.toMatch(/\u001b\[(?!\?)/);
    expect(tty.screen()).not.toContain('╭');
    expect(tty.screen()).not.toMatch(/[✅⬜✔○]/u);
    // The accounts are still shown, in words and ASCII.
    expect(view(tty)).toContain('[ok] telegram a 200 of 200 numbers left today');
    expect(view(tty)).toContain('[ ] no account yet: whatsapp');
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
    expect(screen).toContain('The settings file cannot be read, so nothing can be checked for now. "maxAgeDays" must be a number, 0 or more, without quotes.');
    expect(screen.replaceAll(' ', '')).toContain(`open${configFile}`);
    expect(screen).not.toContain('Check a new file');
    // Once the file is mended, reading it again is enough.
    writeFileSync(configFile, JSON.stringify({ dataDir: join(dir, 'data') }));
    await tty.send('1');
    await until(tty, 'Check a new file');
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
    expect(lines.some((line) => line.startsWith('❯') && line.includes('Check a new file'))).toBe(true);
    expect(lines.some((line) => line.includes('q quit'))).toBe(true);

    await tty.send('0');
    await done;
    const closed = screenGrid({ columns, rows });
    closed.feed(tty.screen());
    const snapshot = closed.snapshot();
    expect(snapshot).toContain('Goodbye.');
    expect(snapshot).not.toContain('Saved results');
    for (const line of closed.text()) expect(displayWidth(line)).toBeLessThanOrEqual(columns);
  });

  it('the plain tier wraps every line to a narrow window and still shows the accounts', async () => {
    vi.stubEnv('TERM', 'dumb');
    const columns = 40;
    const tty = fakeTty({ columns, rows: 24 });
    const { host } = build(tty.io, { env: { NO_COLOR: '1' }, accounts: { telegram: ['a'] } });
    const done = runMenu(host);
    const prompt = await until(tty, TYPED);
    expect(view(tty)).toContain('[ok] telegram a 200 of 200 numbers left today');
    expect(view(tty)).toContain('[ ] no account yet: whatsapp');

    await tty.send('h\r');
    // The end of the guide, and then its only prompt.
    const read = await until(tty, 'When someone asks to be erased, press 6.', prompt);
    const paused = await answer(tty, 'Esc or b back: ', '\r', read);
    for (const line of stripAnsi(tty.screen()).split(/[\r\n]+/)) expect(displayWidth(line)).toBeLessThanOrEqual(columns);
    await answer(tty, TYPED, '0\r', paused);
    await done;
  });
});

describe('settings', () => {
  it('lists the config in a panel and Enter on the theme row cycles and saves it', async () => {
    const saved: string[] = [];
    const tty = fakeTty({ columns: 80, rows: 24 });
    const { host } = build(tty.io, { accounts: { telegram: ['a'] }, saveTheme: (theme) => void saved.push(theme) });
    const done = runMenu(host);
    let at = await answer(tty, 'q quit', '7');
    at = await until(tty, 'Esc or b back', at);
    for (const row of ['Apps and daily limits telegram', 'Theme Automatic', 'Language English', 'Remember recent files on', 'Data folder:', 'Config file:']) {
      expect(view(tty)).toContain(row);
    }
    // Enter on the theme row: the next mode is applied and saved.
    await tty.send(DOWN);
    await tty.send('\r');
    at = await until(tty, 'Theme saved', at);
    expect(saved).toEqual(['dark']);
    expect(view(tty)).toContain('Theme Dark');
    // b goes back to the main menu, 0 quits.
    await tty.send('b');
    await until(tty, 'q quit', at);
    await tty.send('0');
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
    at = await until(tty, 'Choose your phone list', at);
    const picker = view(tty).slice(at);
    expect(picker).toContain('1 b.csv');
    expect(picker).toContain('2 a.csv');
    expect(picker).toContain('missing');
    expect(picker).toContain('Type or paste where the file is');
    await tty.send('2'); // the vanished file: only the reason shows
    at = await until(tty, '⚠ File not found:', at);
    await tty.send('1');
    at = await startPlan(tty, await until(tty, PLAN, at));
    await quitFrom(tty, at);
    await done;
    expect(runs).toHaveLength(1);
    expect(runs[0]?.at(-1)).toBe(b);
  });

  it('offers the file just checked again, first on the list', async () => {
    const csv = join(work, 'customers.csv');
    writeFileSync(csv, CSV);
    const tty = fakeTty({ columns: 120 });
    const { host, runs } = build(tty.io, { accounts: { telegram: ['a'] } });
    const done = runMenu(host);
    let at = await startPlan(tty, await chooseCsv(tty, csv));
    at = await until(tty, HOME, at);
    at = await answer(tty, '↑↓ move · Enter select', '1', at);
    at = await until(tty, 'Choose your phone list', at);
    at = await answer(tty, '❯ 1 customers.csv', '1', at);
    at = await startPlan(tty, await until(tty, PLAN, at));
    await quitFrom(tty, at);
    await done;
    expect(runs.map((run) => run[0])).toEqual(['check', 'check']);
  });

  it('c clears the list and stops remembering, after a confirmation; a path can still be typed', async () => {
    seed('a.csv');
    const tty = fakeTty({ columns: 100 });
    const { host, runs } = build(tty.io, { accounts: { telegram: ['x'] } });
    const done = runMenu(host);
    let at = await answer(tty, 'q quit', '1');
    at = await answer(tty, 'Choose your phone list', 'c', at);
    at = await answer(tty, 'Clear the recent files and stop remembering them? (y/N; y = yes, n = no · Esc or b back): ', 'y\r', at);
    at = await until(tty, 'Recent files cleared; remembering is now off.', at);
    at = await answer(tty, 'Phone list (Esc or b back): ', 'b\r', at);
    await quitFrom(tty, at);
    await done;
    expect(runs).toEqual([]);
    expect(JSON.parse(readFileSync(join(dir, 'data', 'recent-files.json'), 'utf8'))).toEqual({ enabled: false, files: [] });
  });

  it('a file dropped on the list is taken as the file, whatever letters its path has; one that is not there is explained', async () => {
    seed('a.csv');
    const file = join(work, 'clear 1.csv');
    const gone = resolve('/nowhere/b.csv');
    writeFileSync(file, CSV);
    const tty = fakeTty({ columns: 100 });
    const { host, runs } = build(tty.io, { accounts: { telegram: ['x'] } });
    const done = runMenu(host);
    let at = await answer(tty, 'q quit', '1');
    at = await answer(tty, 'Choose your phone list', dropped(file), at);
    // The list waits a moment for the rest of a long path.
    await vi.waitFor(() => expect(view(tty).slice(at)).toContain('List clear 1.csv'));
    at = await answer(tty, PLAN, 'b', at);
    at = await answer(tty, 'Choose your phone list', gone, at);
    await vi.waitFor(() => expect(view(tty).slice(at)).toContain(`File not found: ${gone}`));
    at = await answer(tty, `File not found: ${gone}`, ESC, at);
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
    at = await answer(tty, 'Choose your phone list', ESC, at);
    await quitFrom(tty, at);
    await done;
    expect(runs).toEqual([]);
    expect(view(tty)).not.toContain('Phone list (Esc or b back)');
  });

  it('says what was read before the run, and b goes back to choosing a file', async () => {
    const csv = join(work, 'mixed.csv');
    writeFileSync(csv, 'name,phone\nAn,0901234567\nBinh,+65 9123 4567\nCuong,abc\n');
    const tty = fakeTty({ columns: 100 });
    const { host, runs } = build(tty.io, { accounts: { telegram: ['a'], zalo: ['z'] } });
    const done = runMenu(host);
    let at = await chooseCsv(tty, csv);
    const plan = view(tty).slice(at).replaceAll('│ ', '');
    expect(plan).toContain('List mixed.csv Phone "phone"');
    expect(plan).toContain('3 rows: 2 different numbers, 0 repeated, 1 wrong');
    expect(plan).toContain('zalo is not asked about 1 foreign number.');
    expect(runs).toEqual([]);
    await tty.send('b');
    at = await answer(tty, 'Phone list (Esc or b back): ', 'b\r', at);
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
    await until(tty, 'Esc or b back', at);
    await setTimeout(520);
    await tty.send(`${DOWN}\r`);
    at = await until(tty, 'Which apps?', at);
    const list = view(tty).slice(at);
    for (const app of ['telegram', 'whatsapp', 'zalo']) expect(list).toContain(`[x] ${app}`);
    await tty.send(' ');
    await tty.send('\r');
    at = await startPlan(tty, await until(tty, PLAN, at));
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
    const plan = view(tty).slice(at);
    expect(plan).toContain('[x] telegram');
    expect(plan).toMatch(/\[ \] line [\d ]+turned off in Settings/);
    at = await startPlan(tty, at);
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
    at = await until(tty, 'Drop an Excel (.xlsx) or CSV file on this window', at);
    at = await answer(tty, 'Phone list (Esc or b back): ', `${csv}\r`, at);
    at = await until(tty, 'Phone "phone"', at);
    expect(tty.screen()).not.toContain('pwned');
    expect(tty.screen()).not.toContain(`${ESC}[2J`);
    await tty.send('b');
    at = await answer(tty, 'Phone list (Esc or b back): ', 'b\r', at);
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
    await until(tty, 'Esc or b back', at);
    await setTimeout(520);
    await tty.send(`${DOWN}\r`);
    at = await until(tty, 'Which apps?', at);
    await tty.send(` ${DOWN} \r`); // untick both, then Enter
    at = await until(tty, 'Tick at least one app with the space bar.', at);
    await tty.send(' \r'); // only the highlighted row is ticked again
    at = await startPlan(tty, await until(tty, PLAN, at));
    await quitFrom(tty, at);
    await done;
    expect(runs).toHaveLength(1);
    expect(runs[0]?.[4]).toBe('whatsapp');
  });

  it('b at the checklist goes back to the plan and changes nothing', async () => {
    const csv = join(work, 'customers.csv');
    writeFileSync(csv, CSV);
    const tty = fakeTty({ columns: 100 });
    const { host, runs } = build(tty.io, { accounts: { telegram: ['a'], whatsapp: ['w'] } });
    const done = runMenu(host);
    let at = await chooseCsv(tty, csv);
    await until(tty, 'Esc or b back', at);
    await setTimeout(520);
    await tty.send(`${DOWN}\r`);
    at = await answer(tty, 'Which apps?', ' ', at);
    await tty.send('b');
    at = await startPlan(tty, await until(tty, PLAN, at));
    await quitFrom(tty, at);
    await done;
    expect(runs[0]?.[4]).toBe('telegram,whatsapp');
  });
});
