import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { main } from '../src/cli.ts';
import { loadConfig } from '../src/config.ts';
import { saveTelegramCredentials } from '../src/config-write.ts';
import { openRunHistory } from '../src/history.ts';
import { LANGS, LANGUAGE_LABEL, LANGUAGE_NAMES, translate, type Lang, type MessageArgs, type MessageKey } from '../src/i18n/index.ts';
import { isInteractive, normalizeDroppedPath, parseYesNo, runMenu, type CommandResult, type MenuHost } from '../src/menu.ts';
import { openRecentFiles } from '../src/recent.ts';
import { APPS, type Adapter, type App } from '../src/types.ts';
import { workbookOrigin } from '../src/xlsx-read.ts';
import { scriptedTerminal, type ScriptedTerminal } from './helpers/menu-io.ts';
import { REPORT_HEADER, reportLine } from './helpers/report-rows.ts';

const REPO = resolve(import.meta.dirname, '..');
const CSV = ['name,phone', 'An,0901234567', 'Binh,+65 9123 4567', ''].join('\n');

let dir: string;
let work: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pac-menu-'));
  work = join(dir, 'work');
  mkdirSync(work);
  writeFileSync(join(work, 'customers.csv'), CSV);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

interface Fixture {
  host: MenuHost;
  runs: string[][];
  screen: () => string;
  /** Screen with every run of whitespace folded to one space, so wrapped sentences still match. */
  flat: () => string;
  remaining: () => string[];
}

/** A menu host over a scripted terminal; `accounts` are session directories that already exist. */
function fixture(
  answers: string[],
  options: {
    accounts?: Partial<Record<App, string[]>>;
    telegram?: { apiId: number; apiHash: string };
    results?: CommandResult[];
    loadConfig?: MenuHost['loadConfig'];
    host?: Partial<MenuHost>;
  } = {},
): Fixture {
  const dataDir = join(dir, 'data');
  for (const [app, names] of Object.entries(options.accounts ?? {})) {
    for (const name of names ?? []) mkdirSync(join(dataDir, 'sessions', app, name), { recursive: true });
  }
  const configFile = join(dir, 'config.json');
  writeFileSync(
    configFile,
    JSON.stringify({ dataDir, apps: { telegram: { options: options.telegram === undefined ? {} : options.telegram } } }),
  );
  const terminal = scriptedTerminal(answers);
  const runs: string[][] = [];
  const results = [...(options.results ?? [])];
  const host: MenuHost = {
    io: terminal.io,
    version: 'v9.9.9',
    cwd: work,
    homeDir: '/home/tester',
    env: {},
    loadConfig: options.loadConfig ?? (() => loadConfig(configFile)),
    configFile: () => configFile,
    saveTelegramCredentials: (apiId, apiHash) => saveTelegramCredentials(configFile, apiId, apiHash),
    run: async (args) => {
      runs.push(args);
      return results.shift() ?? { code: 0 };
    },
    ...options.host,
  };
  return { host, runs, screen: terminal.screen, flat: () => terminal.screen().replace(/\s+/g, ' '), remaining: terminal.remaining };
}

const CSV_PATH = () => join(work, 'customers.csv');
/** Where the menu puts the report of `CSV_PATH` when the user just presses Enter. */
const REPORT_PATH = (lang: Lang = 'en') => join(work, `customers-${translate(lang, 'resultSuffix')}.xlsx`);

describe('normalizeDroppedPath', () => {
  const home = '/Users/boss';
  const cwd = '/work/dir';
  const cases: [string, string, string | undefined][] = [
    ['plain absolute', '/Users/boss/data.csv', '/Users/boss/data.csv'],
    ['trailing space added by Terminal drag', '/Users/boss/data.csv ', '/Users/boss/data.csv'],
    ['leading and trailing blanks', '  \t/Users/boss/data.csv \t', '/Users/boss/data.csv'],
    ['backslash-escaped spaces', '/Users/boss/My\\ Customers\\ 2026.csv ', '/Users/boss/My Customers 2026.csv'],
    ['escaped parentheses and apostrophe', "/Users/boss/List\\ \\(1\\)\\ Bob\\'s.csv", "/Users/boss/List (1) Bob's.csv"],
    ['single quotes', "'/Users/boss/My Customers.csv'", '/Users/boss/My Customers.csv'],
    ['single quotes keep backslashes literally', "'/Users/boss/a\\b.csv'", '/Users/boss/a\\b.csv'],
    ['double quotes', '"/Users/boss/My Customers.csv"', '/Users/boss/My Customers.csv'],
    ['double quotes with escaped quote', '"/Users/boss/say \\"hi\\".csv"', '/Users/boss/say "hi".csv'],
    ['quoted with trailing space', "'/Users/boss/My Customers.csv' ", '/Users/boss/My Customers.csv'],
    ['file URL', 'file:///Users/boss/data.csv', '/Users/boss/data.csv'],
    ['file URL with percent escapes', 'file:///Users/boss/My%20Customers%20%28v2%29.csv', '/Users/boss/My Customers (v2).csv'],
    ['file URL with localhost host', 'file://localhost/Users/boss/data.csv', '/Users/boss/data.csv'],
    ['file URL, Vietnamese name', 'file:///Users/boss/Kh%C3%A1ch%20h%C3%A0ng.csv', '/Users/boss/Khách hàng.csv'],
    ['quoted file URL', "'file:///Users/boss/data.csv'", '/Users/boss/data.csv'],
    ['tilde', '~/Downloads/data.csv', '/Users/boss/Downloads/data.csv'],
    ['tilde with escaped spaces', '~/My\\ Files/data.csv', '/Users/boss/My Files/data.csv'],
    ['bare tilde', '~', '/Users/boss'],
    ['~name is not expanded', '~other/data.csv', '/work/dir/~other/data.csv'],
    ['relative path', 'data.csv', '/work/dir/data.csv'],
    ['dot-relative path', './sub/../data.csv', '/work/dir/data.csv'],
    ['bracketed paste markers', '\u001b[200~/Users/boss/data.csv\u001b[201~', '/Users/boss/data.csv'],
    ['broken file URL is kept for the existence check', 'file://%zz', '/work/dir/file:/%zz'],
    ['empty', '', undefined],
    ['blanks only', '   \t ', undefined],
  ];
  it.each(cases)('%s', (_name, input, expected) => {
    expect(normalizeDroppedPath(input, home, cwd)).toBe(expected);
  });
});

describe('isInteractive', () => {
  it('needs a terminal on both ends', () => {
    expect(isInteractive(scriptedTerminal([], true).io)).toBe(true);
    expect(isInteractive(scriptedTerminal([], false).io)).toBe(false);
    const half = scriptedTerminal([], true);
    Object.assign(half.io.output, { isTTY: false });
    expect(isInteractive(half.io)).toBe(false);
  });
});

describe('menu navigation', () => {
  it('shows the menu, the guide and quits with 0', async () => {
    const f = fixture(['6', '', '0']);
    expect(await runMenu(f.host)).toBe(0);
    const screen = f.screen();
    for (const entry of ['1. Check a CSV file', '2. Log in an app account', '3. View logged-in accounts', '4. Rebuild the latest report', '5. View run history', '6. Guide / warnings', '7. Settings', 'L. Language / Ngôn ngữ / Bahasa / 언어 / 语言: English', '0. Quit', 'v9.9.9']) {
      expect(screen).toContain(entry);
    }
    for (const warning of ['agreed to be contacted', 'not_found', '(privacy)', 'HK / JP / KR / TW / TH', 'Zalo only checks Vietnamese numbers (+84)', 'restricted or banned']) {
      expect(f.flat()).toContain(warning);
    }
    expect(screen).toContain('Goodbye.');
    expect(f.runs).toEqual([]);
    expect(f.remaining()).toEqual([]);
  });

  it('shows the menu again after each action', async () => {
    const f = fixture(['6', '', '6', '', '0']);
    await runMenu(f.host);
    expect(f.screen().split('=== Phone App Checker').length - 1).toBe(3);
  });

  it('rejects invalid input, ignores an empty line and stays in the menu', async () => {
    const f = fixture(['9', 'abc', '', '  ', '0']);
    expect(await runMenu(f.host)).toBe(0);
    const screen = f.screen();
    expect(screen).toContain('Invalid choice: "9"');
    expect(screen).toContain('Invalid choice: "abc"');
    expect(screen.match(/Invalid choice/g)).toHaveLength(2);
    expect(screen).toContain('Goodbye.');
  });

  it('shows hostile menu input without escape or bidi characters', async () => {
    const f = fixture(['\u001b[2J\u202Eevil\u0007\r', '0']);
    await runMenu(f.host);
    const screen = f.screen();
    expect(screen).toContain('evil');
    expect(screen).not.toMatch(/[\u001b\u202E\u0007\r]/);
  });

  it('says goodbye at end of input, at the menu and in the middle of a question: one farewell, however the menu ends', async () => {
    const atMenu = fixture([]);
    expect(await runMenu(atMenu.host)).toBe(0);
    expect(atMenu.screen()).toContain('Goodbye.');

    const midQuestion = fixture(['1'], { accounts: { telegram: ['a'] } });
    expect(await runMenu(midQuestion.host)).toBe(0);
    expect(midQuestion.screen()).toContain('CSV file');
    expect(midQuestion.screen().match(/Goodbye\./g)).toHaveLength(1);
    expect(midQuestion.screen()).not.toContain('Exited');
    expect(midQuestion.runs).toEqual([]);
  });
});

describe('simple actions', () => {
  it('3 lists the accounts as numbered lines that say what each key does; b goes back', async () => {
    const f = fixture(['3', '', '7', 'b', '0'], { accounts: { telegram: ['a'], zalo: ['z'] } });
    await runMenu(f.host);
    expect(f.screen()).toMatch(/^ {2}1\. telegram +a +0\/200 +\[ok\] ready$/m);
    expect(f.screen()).toMatch(/^ {2}2\. zalo +z +0\/30 +\[ok\] ready$/m);
    expect(f.screen()).toContain('      l2 = add an account');
    expect(f.flat()).toContain('Type the number or letter in front of a line (Esc or b back): ');
    expect(f.flat()).toContain('There is no choice "7" here.');
    expect(f.remaining()).toEqual([]);
    expect(f.runs).toEqual([]);
  });

  it('a number logs that account in again, and l with a number adds one for the same app', async () => {
    const again = fixture(['3', '2', 'y', '0'], { accounts: { telegram: ['a'], zalo: ['z'] } });
    await runMenu(again.host);
    expect(again.runs).toEqual([['login', 'zalo', '--account', 'z', ...EN]]);

    const another = fixture(['3', 'l2', 'z2', '0'], { accounts: { telegram: ['a'], zalo: ['z'] } });
    await runMenu(another.host);
    expect(another.runs).toEqual([['login', 'zalo', '--account', 'z2', ...EN]]);
  });

  it('3 shows the no-accounts hint when nobody is logged in', async () => {
    const f = fixture(['3', '0']);
    await runMenu(f.host);
    expect(f.flat()).toContain('No account is logged in yet');
    expect(f.runs).toEqual([]);
  });

  it('7 opens the settings screen; Enter (or b) goes back without running anything', async () => {
    const f = fixture(['7', '', '0']);
    await runMenu(f.host);
    expect(f.flat()).toContain('Settings');
    expect(f.flat()).toContain('Theme:');
    expect(f.flat()).toContain('Data folder:');
    expect(f.runs).toEqual([]);
  });

  it('a failing command shows its message and the menu keeps going', async () => {
    const f = fixture(['2', '3', 'z', '6', '', '0'], { results: [{ code: 1, error: 'database is locked' }] });
    expect(await runMenu(f.host)).toBe(0);
    const screen = f.flat();
    expect(screen).toContain('Error: database is locked');
    expect(screen).toContain('The command did not succeed (code 1)');
    expect(screen).toContain('GUIDE AND WARNINGS');
    expect(screen).toContain('Goodbye.');
    expect(f.runs).toEqual([['login', 'zalo', '--account', 'z', ...EN]]);
  });

  it('shows a broken config as a message instead of leaving the menu', async () => {
    const f = fixture(['1', '2', '4', '0'], {
      loadConfig: () => {
        throw new Error('bad\u001b[31m json');
      },
    });
    expect(await runMenu(f.host)).toBe(0);
    expect(f.flat().match(/Cannot read the configuration: bad +json/g)).toHaveLength(3);
    expect(f.screen()).not.toContain('\u001b');
    expect(f.runs).toEqual([]);
  });
});

describe('1 - check a CSV', () => {
  it('checks every logged-in app by default and reports where the report is', async () => {
    const f = fixture(['1', CSV_PATH(), '', '', '', '0'], { accounts: { telegram: ['a'], zalo: ['z'] } });
    await runMenu(f.host);
    expect(f.runs).toEqual([['check', '--out', REPORT_PATH(), '--apps', 'telegram,zalo', '--with-csv', '--no-wait', '--', CSV_PATH()]]);
    expect(f.flat().replaceAll(' ', '')).toContain(`Done. Report: ${REPORT_PATH()}`.replaceAll(' ', ''));
    expect(f.screen()).toContain('Goodbye.');
  });

  it('lets the user pick apps by number or name and re-asks on nonsense', async () => {
    const f = fixture(['1', CSV_PATH(), '', 'x9', '3', '', '0'], { accounts: { telegram: ['a'], whatsapp: ['w'], zalo: ['z'] } });
    await runMenu(f.host);
    expect(f.flat()).toContain('Did not understand "x9"');
    // "3" is Zalo here (telegram, whatsapp, zalo are the three logged-in apps).
    expect(f.flat()).toContain('Logged-in apps:');
    expect(f.runs[0]?.[4]).toBe('zalo');

    const byName = fixture(['1', CSV_PATH(), '', 'whatsapp, telegram', '', '0'], { accounts: { telegram: ['a'], whatsapp: ['w'] } });
    await runMenu(byName.host);
    expect(byName.runs[0]?.[4]).toBe('telegram,whatsapp');
  });

  it('shows what the user typed when it names no app, in the case it was typed (not folded to lower case)', async () => {
    const f = fixture(['1', CSV_PATH(), '', 'WhatsApp, Signal-X', '', '0'], { accounts: { telegram: ['a'], whatsapp: ['w'] } });
    await runMenu(f.host);
    expect(f.flat()).toContain('Did not understand "Signal-X"');
  });

  it('re-asks for an empty file at once instead of failing after the other questions', async () => {
    const empty = join(work, 'empty.csv');
    writeFileSync(empty, '');
    const f = fixture(['1', empty, '', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    expect(f.flat()).toContain(`This file is empty: ${empty}`);
    expect(f.runs).toEqual([]);
  });

  it('does not ask which app when only one is logged in', async () => {
    const f = fixture(['1', CSV_PATH(), '', '', '0'], { accounts: { line: ['l'] } });
    await runMenu(f.host);
    expect(f.screen()).not.toContain('Check which apps?');
    expect(f.runs[0]?.[4]).toBe('line');
  });

  it('accepts a dragged path: quoted, escaped spaces, file:// and ~', async () => {
    const spaced = join(work, 'My Customers (1).csv');
    writeFileSync(spaced, CSV);
    const escaped = spaced.replace(/[ ()]/g, (c) => `\\${c}`);
    const fileUrl = `file://${encodeURI(spaced)}`;
    for (const typed of [`${escaped} `, `'${spaced}' `, `"${spaced}"`, fileUrl]) {
      const f = fixture(['1', typed, '', '', '0'], { accounts: { telegram: ['a'] } });
      await runMenu(f.host);
      expect(f.runs[0]?.at(-1)).toBe(spaced);
    }

    const f = fixture(['1', '~/in-home.csv', '', '', '0'], { accounts: { telegram: ['a'] } });
    const home = join(dir, 'fakehome');
    mkdirSync(home);
    writeFileSync(join(home, 'in-home.csv'), CSV);
    await runMenu({ ...f.host, homeDir: home });
    expect(f.runs[0]?.at(-1)).toBe(join(home, 'in-home.csv'));

    const relative = fixture(['1', 'customers.csv', '', '', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(relative.host);
    expect(relative.runs[0]?.at(-1)).toBe(CSV_PATH());
  });

  it('re-asks for a missing file, a folder and an unreadable file, and b goes back', async () => {
    const locked = join(work, 'locked.csv');
    writeFileSync(locked, CSV);
    chmodSync(locked, 0o000);
    const readable = process.getuid?.() === 0 || (() => { try { readFileSync(locked); return true; } catch { return false; } })();
    const f = fixture(['1', join(work, 'nope.csv'), work, ...(readable ? [] : [locked]), 'b', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    chmodSync(locked, 0o600);
    const screen = f.flat();
    expect(screen.replaceAll(' ', '')).toContain(`File not found: ${join(work, 'nope.csv')}`.replaceAll(' ', ''));
    expect(screen.replaceAll(' ', '')).toContain(`This is not a file: ${work}`.replaceAll(' ', ''));
    if (!readable) expect(screen.replaceAll(' ', '')).toContain('Cannot read the file (no permission):'.replaceAll(' ', ''));
    expect(f.runs).toEqual([]);
    expect(screen).toContain('Goodbye.');
  });

  it('shows a hostile path without escape, bidi or line-break characters', async () => {
    const hostile = join(work, '\u001b[31m\u202Egnp.csv\u001b]0;pwned\u0007\u2028forged.csv');
    const f = fixture(['1', hostile, '', '', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    const screen = f.screen();
    expect(screen).toContain('File not found:');
    expect(screen).toContain('gnp.csv');
    expect(screen).not.toMatch(/[\u001b\u202E\u2028\u0007]/);
    expect(f.runs).toEqual([]);
  });

  it('asks before replacing a file that is no report of this list: a no asks for another name, a yes is passed on as --force', async () => {
    writeFileSync(REPORT_PATH(), 'name,salary\nann,1\n');
    const free = join(work, 'customers-result-2.xlsx');
    const declined = fixture(['1', CSV_PATH(), '', '', 'x', 'n', '', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(declined.host);
    expect(declined.flat().replaceAll(' ', '')).toContain(`File ${REPORT_PATH()} already exists and is not an earlier report of this phone list. Overwrite it and lose its contents`.replaceAll(' ', ''));
    expect(declined.screen()).toContain('Please type y (yes) or n (no).');
    expect(declined.flat()).toContain('Nothing was changed. Choose another name for the report.');
    // Enter then takes the free name on offer: nothing chosen so far is lost.
    expect(declined.runs).toEqual([['check', '--out', free, '--apps', 'telegram', '--with-csv', '--no-wait', '--', CSV_PATH()]]);

    const byDefault = fixture(['1', CSV_PATH(), '', '', '', 'b', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(byDefault.host);
    expect(byDefault.runs).toEqual([]);

    for (const yes of ['y', 'Y', 'yes', ' YES ']) {
      const accepted = fixture(['1', CSV_PATH(), '', '', yes, '0'], { accounts: { telegram: ['a'] } });
      await runMenu(accepted.host);
      expect(accepted.runs).toEqual([['check', '--out', REPORT_PATH(), '--force', '--apps', 'telegram', '--with-csv', '--no-wait', '--', CSV_PATH()]]);
    }
  });

  it('uses a custom report file and a folder as the report location', async () => {
    const custom = fixture(['1', CSV_PATH(), '', join(work, 'out file.csv'), '0'], { accounts: { telegram: ['a'] } });
    await runMenu(custom.host);
    expect(custom.runs[0]?.[2]).toBe(join(work, 'out file.csv'));

    const folder = join(dir, 'reports');
    mkdirSync(folder);
    const intoFolder = fixture(['1', CSV_PATH(), '', folder, '0'], { accounts: { telegram: ['a'] } });
    await runMenu(intoFolder.host);
    expect(intoFolder.runs[0]?.[2]).toBe(join(folder, 'customers-result.xlsx'));
  });

  it('puts the default report in the current folder when the CSV folder is not writable', async () => {
    const readOnly = join(dir, 'readonly');
    mkdirSync(readOnly);
    writeFileSync(join(readOnly, 'in.csv'), CSV);
    chmodSync(readOnly, 0o500);
    try {
      const writable = (() => { try { writeFileSync(join(readOnly, 'probe'), ''); return true; } catch { return false; } })();
      const f = fixture(['1', join(readOnly, 'in.csv'), '', '', '0'], { accounts: { telegram: ['a'] } });
      await runMenu(f.host);
      expect(f.runs[0]?.[2]).toBe(join(writable ? readOnly : work, 'in-result.xlsx'));
    } finally {
      chmodSync(readOnly, 0o700);
    }
  });

  it('says so when nobody is logged in and offers to log in', async () => {
    const f = fixture(['1', 'y', '', '0']);
    await runMenu(f.host);
    expect(f.flat()).toContain('No account is logged in yet');
    expect(f.flat()).toContain('Log in to which app?');
    expect(f.runs).toEqual([]);

    const declined = fixture(['1', 'n', '0']);
    await runMenu(declined.host);
    expect(declined.flat()).not.toContain('Log in to which app?');
  });

  it('a failed check shows its message and stays in the menu; an interrupted one says it can resume', async () => {
    const failed = fixture(['1', CSV_PATH(), '', '', '0'], {
      accounts: { telegram: ['a'] },
      results: [{ code: 1, error: 'no valid phone numbers (2 invalid)' }],
    });
    expect(await runMenu(failed.host)).toBe(0);
    expect(failed.flat()).toContain('Error: no valid phone numbers (2 invalid)');
    expect(failed.flat()).not.toContain('Done. Report');
    expect(failed.screen()).toContain('Goodbye.');

    const stopped = fixture(['1', CSV_PATH(), '', '', '0'], { accounts: { telegram: ['a'] }, results: [{ code: 130 }] });
    await runMenu(stopped.host);
    expect(stopped.flat()).toContain('Stopped midway');
  });
});

/** Arguments every login run ends with: the language the menu is in, so the login screens match it. */
const EN = ['--lang', 'en'];
const SECRET = 'deadbeefcafe0123deadbeefcafe0123';

describe('1 - the phone column', () => {
  const file = (text: string): string => {
    const path = join(work, 'list.csv');
    writeFileSync(path, text);
    return path;
  };
  const OUT = () => join(work, 'list-result.xlsx');

  it('lists the columns, and a number switches to another one, which the check is told', async () => {
    const csv = file('name,phone,home\nAn,0901234567,0933333333\nBinh,0912345678,xyz\n');
    const f = fixture(['1', csv, '3', '', '', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    expect(f.flat()).toContain('Columns: 1 name · 2 phone · 3 home (type a number to use another one)');
    expect(f.flat()).toContain('phone column "phone"');
    expect(f.flat()).toContain('phone column "home"');
    expect(f.runs).toEqual([['check', '--out', OUT(), '--apps', 'telegram', '--column=3', '--with-csv', '--no-wait', '--', csv]]);

    const rebuild = fixture(['4', csv, '3', '', '', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(rebuild.host);
    expect(rebuild.runs).toEqual([['report', '--out', OUT(), '--apps', 'telegram', '--column=3', '--with-csv', '--', csv]]);
  });

  it('asks which column to check when only a person can tell, and Enter picks none', async () => {
    const csv = file('Khách hàng,SĐT nhân viên\n0901234567,0987654321\n0912345678,0987654322\n');
    const f = fixture(['1', csv, '', 'y', '1', '', '', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    expect(f.flat()).toContain('Cannot tell which column holds the numbers of the people to check: 1 "Khách hàng", 2 "SĐT nhân viên".');
    expect(f.flat()).toContain('Type the number of the column to check, or b = pick another file:');
    expect(f.flat()).not.toContain('--column');
    expect(f.runs).toEqual([['check', '--out', OUT(), '--apps', 'telegram', '--column=1', '--with-csv', '--no-wait', '--', csv]]);
  });

  it('warns when the detected column is somebody else\'s, and not once the user has named it', async () => {
    const csv = file('Tên,SĐT vợ\nAn,0901234567\n');
    const f = fixture(['1', csv, '2', '', '', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    expect(f.flat().match(/The column "SĐT vợ" looks like somebody else's number/g)).toHaveLength(1);
    expect(f.runs).toHaveLength(1);
  });

  it('names the other phone columns in one line, and stops once a column was chosen', async () => {
    const csv = file('SĐT khách hàng,SĐT cửa hàng\n,0987654321\n0901234567,0987654322\n');
    const f = fixture(['1', csv, '1', '', '', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    expect(f.flat()).toContain('phone column "SĐT khách hàng"');
    expect(f.flat().match(/This file has other phone columns: 2 "SĐT cửa hàng"\. Make sure this is the column of the people who agreed; type a number to switch\./g)).toHaveLength(1);
  });

  it('does not go on with a column without a usable number, whatever is pressed', async () => {
    const csv = file('phone,backup\nabc,0901234567\nxyz,0912345678\n');
    const f = fixture(['1', csv, '1', '', 'y', '9', 'b', 'b', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    expect(f.flat()).toContain('No usable phone number in this column. Type the number of another column, or b = pick another file:');
    expect(f.runs).toEqual([]);
    expect(f.remaining()).toEqual([]);
  });

  it('offers the columns when none was recognised', async () => {
    const csv = file('a,b\nx,12\ny,13\n');
    const f = fixture(['1', csv, '2', 'b', 'b', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    expect(f.flat()).toContain('Cannot find a phone column');
    expect(f.flat()).toContain('Columns: 1 a · 2 b');
    expect(f.flat()).toContain('phone column "b"');
    expect(f.runs).toEqual([]);
  });
});

describe('1 - where the report goes', () => {
  const report = (...numbers: string[]): string =>
    [REPORT_HEADER, ...numbers.map((e164) => reportLine({ input: e164, e164, country: 'VN', statuses: { telegram: 'yes' }, otherwise: 'skipped' })), ''].join('\n');
  const check = (out: string, ...extra: string[]): string[] => ['check', '--out', out, ...extra, '--apps', 'telegram', '--no-wait', '--', CSV_PATH()];

  /** A CSV report from an earlier run, whose name the user gives again. */
  const OLD = () => join(work, 'customers-report.csv');

  it('updates an earlier report of the same list without a question, also after the list has grown', async () => {
    writeFileSync(OLD(), report('+84901234567'));
    const f = fixture(['1', CSV_PATH(), '', OLD(), '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    expect(f.flat()).not.toContain('already exists');
    expect(f.runs).toEqual([check(OLD())]);
  });

  it('asks when a newer list of the same name lacks a number of the old report: Enter keeps it and offers a free name', async () => {
    writeFileSync(OLD(), report('+84901234567', '+84999999999'));
    openRunHistory(join(dir, 'data'))?.add({ at: 1, csv: CSV_PATH(), apps: ['telegram'], rows: 2, report: OLD(), log: '', column: 2 });
    const f = fixture(['1', CSV_PATH(), '', OLD(), '', '', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    expect(f.flat().replaceAll(' ', '')).toContain(`File ${OLD()} is a report with other numbers, or made from another file or phone column. Overwrite it`.replaceAll(' ', ''));
    expect(f.runs).toEqual([check(join(work, 'customers-report-2.csv'))]);
  });

  it.each([
    ['another file', { csv: '/elsewhere/customers.csv', column: 2 }, true],
    ['another phone column', { column: 3 }, true],
    ['the same file and column', { column: 2 }, false],
    ['the same file, before columns were recorded', {}, false],
  ])('with every number in the list, history naming %s decides', async (_name, run, asks) => {
    writeFileSync(OLD(), report('+84901234567'));
    openRunHistory(join(dir, 'data'))?.add({ at: 1, csv: CSV_PATH(), apps: ['telegram'], rows: 2, report: OLD(), log: '', ...run });
    const f = fixture(['1', CSV_PATH(), '', OLD(), ...(asks ? ['n', 'b'] : []), '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    expect(f.flat().includes('is a report with other numbers')).toBe(asks);
    expect(f.runs).toEqual(asks ? [] : [check(OLD())]);
    expect(f.remaining()).toEqual([]);
  });

  it('asks before replacing the report of another list', async () => {
    const other = join(work, 'other.csv');
    writeFileSync(other, report('+84999999999'));
    const f = fixture(['1', CSV_PATH(), '', other, 'n', '', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    expect(f.flat()).toContain('is a report with other numbers');
    expect(f.runs).toEqual([check(join(work, 'other-2.csv'))]);
  });

  it('never offers to replace the phone list itself or a file in the data folder', async () => {
    const inData = join(dir, 'data', 'r.csv');
    const f = fixture(['1', CSV_PATH(), '', CSV_PATH(), inData, 'b', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    expect(f.flat()).toContain('The report cannot replace the phone list itself.');
    expect(f.flat()).toContain('The report cannot go in the data folder of this program.');
    expect(f.flat()).not.toContain('Overwrite');
    expect(f.runs).toEqual([]);
  });

  it('offers to create a missing folder before anything runs, and asks again when the answer is no', async () => {
    const out = join(work, 'new', 'deep', 'r.csv');
    const declined = fixture(['1', CSV_PATH(), '', out, 'n', 'b', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(declined.host);
    expect(declined.runs).toEqual([]);
    expect(existsSync(join(work, 'new'))).toBe(false);

    const accepted = fixture(['1', CSV_PATH(), '', out, '', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(accepted.host);
    expect(accepted.flat().replaceAll(' ', '')).toContain(`The folder ${join(work, 'new', 'deep')} does not exist. Create it`.replaceAll(' ', ''));
    expect(accepted.runs).toEqual([check(out)]);
    expect(statSync(join(work, 'new', 'deep')).isDirectory()).toBe(true);
  });
});

describe('paths that cannot even be looked at', () => {
  const PASTED = 'x'.repeat(300);

  it('a long text pasted at the CSV or the report question gets a message and the question again', async () => {
    const f = fixture(['1', PASTED, CSV_PATH(), '', PASTED, '', '0'], { accounts: { telegram: ['a'] } });
    expect(await runMenu(f.host)).toBe(0);
    expect(f.flat()).toContain('File not found:');
    expect(f.flat()).toContain('This cannot be used as a report file:');
    expect(f.runs).toHaveLength(1);
  });

  it.skipIf(process.getuid?.() === 0)('a file in a folder without permission: typed, or remembered from last time', async () => {
    const locked = join(dir, 'locked');
    mkdirSync(locked);
    const inside = join(locked, 'in.csv');
    writeFileSync(inside, CSV);
    openRecentFiles(join(dir, 'data'))?.add(inside);
    chmodSync(locked, 0o000);
    try {
      const f = fixture(['1', inside, 'b', '4', '1', 'b', '0'], { accounts: { telegram: ['a'] } });
      expect(await runMenu(f.host)).toBe(0);
      expect(f.flat()).toContain('Cannot read the file (no permission):');
      expect(f.flat()).toContain('(missing)');
      expect(f.runs).toEqual([]);
    } finally {
      chmodSync(locked, 0o700);
    }
  });
});

describe('the numbered app question', () => {
  it('Enter means the apps that are turned on in the config; one that is off has to be named', async () => {
    const accounts = { telegram: ['a'], zalo: ['z'], line: ['l'] };
    const f = fixture(['1', CSV_PATH(), '', '', '', '0'], { accounts });
    await runMenu(f.host);
    expect(f.flat()).toContain('line (l) · turned off in the config');
    expect(f.flat()).toContain('Check which apps? (Enter = telegram, zalo, or numbers separated by commas; b = back):');
    expect(f.runs[0]?.[4]).toBe('telegram,zalo');

    const named = fixture(['1', CSV_PATH(), '', 'line', '', '0'], { accounts });
    await runMenu(named.host);
    expect(named.runs[0]?.[4]).toBe('line');
  });

  it('with every app turned off, Enter picks nothing and asks again', async () => {
    const f = fixture(['1', CSV_PATH(), '', '', '2', '', '0'], { accounts: { viber: ['v'], line: ['l'] } });
    await runMenu(f.host);
    expect(f.runs[0]?.[4]).toBe('line');
  });
});

describe('the end of a rebuild on a plain terminal', () => {
  it('says what is missing instead of plain success, then waits', async () => {
    const f = fixture(['4', CSV_PATH(), '', '', '', '0'], {
      accounts: { telegram: ['a'] },
      results: [{ code: 0, report: { path: REPORT_PATH(), inconclusive: 139 } }],
    });
    await runMenu(f.host);
    expect(f.flat()).toContain('INCOMPLETE: the report is NOT final. Lookups without a fresh answer: 139.');
    expect(f.flat()).not.toContain('Done. Report');
    expect(f.flat()).toContain('Press Enter for the menu.');
    expect(f.remaining()).toEqual([]);
  });
});

describe('2 - login', () => {
  it('lists every app with its status and runs login with the default account', async () => {
    // 2 = login, 2 = WhatsApp, Enter = default account, 2 = QR (1 / Enter = pairing code).
    const f = fixture(['2', '2', '', '2', '0'], { accounts: { telegram: ['a', 'b'] } });
    await runMenu(f.host);
    const screen = f.screen();
    expect(screen).toMatch(/1\. telegram: logged in: 2 accounts \(a, b\)/);
    for (const app of APPS.filter((candidate) => candidate !== 'telegram')) expect(screen).toMatch(new RegExp(`${app}: not set up`));
    expect(f.runs).toEqual([['login', 'whatsapp', '--account', 'default', '--method', 'qr', ...EN]]);
    expect(screen).toContain('Next step: choose 1 ("Check a CSV file")');
    expect(screen).toContain('QR');
  });

  it('lists a single account in the singular', async () => {
    const f = fixture(['2', '', '0'], { accounts: { whatsapp: ['default'] } });
    await runMenu(f.host);
    expect(f.screen()).toMatch(/2\. whatsapp: logged in: 1 account \(default\)/);
  });

  it('accepts an app name, validates the account name and re-asks', async () => {
    const f = fixture(['2', 'Zalo', '../etc', 'a b', 'shop-1', '0']);
    await runMenu(f.host);
    expect(f.screen().match(/Use only letters without accents/g)).toHaveLength(2);
    expect(f.runs).toEqual([['login', 'zalo', '--account', 'shop-1', ...EN]]);
  });

  it('re-asks for an unknown app and Enter goes back without running anything', async () => {
    const f = fixture(['2', '9', 'signal', 'b', '0']);
    await runMenu(f.host);
    expect(f.screen()).toContain('Did not understand "9"');
    expect(f.screen()).toContain('Did not understand "signal"');
    expect(f.runs).toEqual([]);
  });

  it('asks before re-logging in an existing account', async () => {
    const declined = fixture(['2', '3', 'z', 'n', '0'], { accounts: { zalo: ['z'] } });
    await runMenu(declined.host);
    expect(declined.flat()).toContain('Logging in again replaces the old login session');
    expect(declined.runs).toEqual([]);

    const accepted = fixture(['2', '3', 'z', 'y', '0'], { accounts: { zalo: ['z'] } });
    await runMenu(accepted.host);
    expect(accepted.runs).toEqual([['login', 'zalo', '--account', 'z', ...EN]]);
  });

  it('a failing login shows the reason, says nothing was saved and returns to the menu', async () => {
    const f = fixture(['2', '4', '', '0'], { results: [{ code: 1, error: 'OTP rejected' }] });
    expect(await runMenu(f.host)).toBe(0);
    const screen = f.screen();
    expect(screen).toContain('Error: OTP rejected');
    expect(screen).toContain('Login of viber (account default) did not finish and nothing was saved');
    expect(screen).not.toContain('Next step');
    expect(screen).toContain('Goodbye.');
  });

  it('Threema: explains the Gateway ID and secret before login, then runs login with the default account', async () => {
    const f = fixture(['2', String(APPS.indexOf('threema') + 1), '', '0']);
    await runMenu(f.host);
    expect(f.flat()).toContain('Threema will ask for: your Gateway ID');
    expect(f.flat()).toContain('docs/threema-setup.md');
    expect(f.runs).toEqual([['login', 'threema', '--account', 'default', ...EN]]);
    expect(f.screen()).toContain('Next step');
  });

  it('Matrix: explains that the password is used once and never saved, then runs login with the default account', async () => {
    const f = fixture(['2', String(APPS.indexOf('matrix') + 1), '', '0']);
    await runMenu(f.host);
    expect(f.flat()).toContain('Matrix will ask for: your homeserver');
    expect(f.flat()).toContain('never saved');
    expect(f.flat()).toContain('docs/matrix-setup.md');
    expect(f.runs).toEqual([['login', 'matrix', '--account', 'default', ...EN]]);
    expect(f.screen()).toContain('Next step');
  });

  describe('WhatsApp', () => {
    it('offers the pairing code first (recommended, the default) and the QR second, and re-asks on anything else', async () => {
      const f = fixture(['2', '2', '', 'x', '3', '2', '0']);
      await runMenu(f.host);
      const screen = f.screen();
      expect(screen).toContain('How do you want to link WhatsApp?');
      expect(f.flat()).toContain('1. Link with your phone number: type an 8-character code on your phone (recommended)');
      expect(f.flat()).toContain('2. Scan a QR code with your phone');
      expect(screen.match(/Please type a number from 1 to 2\./g)).toHaveLength(2);
      expect(f.runs).toEqual([['login', 'whatsapp', '--account', 'default', '--method', 'qr', ...EN]]);
    });

    it('Enter at the method question means the pairing code, which asks for the phone number', async () => {
      const f = fixture(['2', '2', '', '', '0901234567', '0']);
      await runMenu(f.host);
      expect(f.flat()).toContain('Phone number of the WhatsApp account you are linking');
      expect(f.runs).toEqual([['login', 'whatsapp', '--account', 'default', '--method', 'code', '--phone', '+84901234567', ...EN]]);
    });

    it('asks for the phone number, validates it with the phone normaliser and passes it to the pairing-code login', async () => {
      const f = fixture(['2', '2', '', '1', 'abc', '12', '0901234567', '0']);
      await runMenu(f.host);
      const screen = f.screen();
      expect(screen.match(/does not look like a valid phone number/g)).toHaveLength(2);
      // The steps on the phone come with the code itself (printed by the login); the menu does not say them twice.
      expect(screen).not.toContain('Link with phone number instead');
      expect(f.runs).toEqual([['login', 'whatsapp', '--account', 'default', '--method', 'code', '--phone', '+84901234567', ...EN]]);
    });

    it('after a successful login it names the next step once, and does not repeat the command\'s own success line', async () => {
      const f = fixture(['2', '2', '', '1', '0901234567', '0']);
      await runMenu(f.host);
      const screen = f.screen();
      expect(screen.match(/Next step: choose 1 \("Check a CSV file"\)/g)).toHaveLength(1);
      expect(screen).not.toContain('Logged in');
    });

    it('b at the phone question goes back without running anything', async () => {
      const f = fixture(['2', '2', '', '1', 'b', '0']);
      await runMenu(f.host);
      expect(f.runs).toEqual([]);
      expect(f.screen()).toContain('Goodbye.');
    });
  });

  describe('Telegram', () => {
    const saved = (file: string) => JSON.parse(readFileSync(file, 'utf8')) as { apps: { telegram: { options: Record<string, unknown> } } };

    it('asks for the api_id and the hidden api_hash when missing, saves them privately and logs in with QR', async () => {
      const f = fixture(['2', '1', 'tg1', '12ab', '1234567', 'nothex', SECRET.toUpperCase(), '', '0']);
      await runMenu(f.host);
      const screen = f.screen();
      expect(screen).toContain('https://my.telegram.org/apps');
      expect(f.flat()).toContain('The api_id is a number made of digits only');
      expect(f.flat()).toContain('The api_hash is exactly 32 characters');
      expect(f.flat()).toContain(`api_id and api_hash saved in ${join(dir, 'config.json')}`);
      expect(f.flat()).toContain('Telegram will show a QR code');
      // Saved in the existing config (other settings kept), owner-only, and never printed back.
      const file = join(dir, 'config.json');
      expect(saved(file).apps.telegram.options).toEqual({ apiId: 1234567, apiHash: SECRET });
      expect(JSON.parse(readFileSync(file, 'utf8')).dataDir).toBe(join(dir, 'data'));
      expect(statSync(file).mode & 0o777).toBe(0o600);
      expect(screen).not.toContain(SECRET);
      expect(screen).not.toContain(SECRET.toUpperCase());
      expect(f.runs).toEqual([['login', 'telegram', '--account', 'tg1', '--method', 'qr', ...EN]]);
      expect(screen).toContain('Next step: choose 1');
    });

    it('b at the api_id or the api_hash question goes back and saves nothing', async () => {
      const atId = fixture(['2', '1', '', 'b', '0']);
      await runMenu(atId.host);
      expect(atId.runs).toEqual([]);
      expect(saved(join(dir, 'config.json')).apps.telegram.options).toEqual({});

      const atHash = fixture(['2', '1', '', '1234567', 'b', '0']);
      await runMenu(atHash.host);
      expect(atHash.runs).toEqual([]);
      expect(saved(join(dir, 'config.json')).apps.telegram.options).toEqual({});
    });

    it('shows why the credentials could not be saved (without the secret) and does not log in', async () => {
      const f = fixture(['2', '1', '', '1234567', SECRET, '0'], {
        host: {
          saveTelegramCredentials: () => {
            throw new Error('the config file is not valid JSON; fix it first');
          },
        },
      });
      await runMenu(f.host);
    expect(f.flat()).toContain('Could not save the api_id / api_hash: the config file is not valid JSON');
      expect(f.screen()).not.toContain(SECRET);
      expect(f.runs).toEqual([]);
    });

    it('goes straight to the method question when the credentials are already set, and never prints them', async () => {
      const f = fixture(['2', '1', '', '2', '0'], { telegram: { apiId: 1234567, apiHash: SECRET } });
      await runMenu(f.host);
      expect(f.runs).toEqual([['login', 'telegram', '--account', 'default', '--method', 'code', ...EN]]);
      expect(f.screen()).not.toContain('my.telegram.org');
      expect(f.screen()).not.toContain(SECRET);
    expect(f.flat()).toContain('two-step password');
    });

    it('takes credentials from the environment too', async () => {
      const f = fixture(['2', '1', '', '', '0'], { host: { env: { TELEGRAM_API_ID: '1234567', TELEGRAM_API_HASH: SECRET } } });
      await runMenu(f.host);
      expect(f.screen()).not.toContain('my.telegram.org');
      expect(f.runs).toEqual([['login', 'telegram', '--account', 'default', '--method', 'qr', ...EN]]);
    });
  });
});

describe('4 - view the latest report', () => {
  it('rebuilds the report for the CSV used last, with the logged-in apps', async () => {
    const f = fixture(['1', CSV_PATH(), '', '', '', '4', '', '', '', '0'], { accounts: { telegram: ['a'], zalo: ['z'] } });
    await runMenu(f.host);
    expect(f.runs).toEqual([
      ['check', '--out', REPORT_PATH(), '--apps', 'telegram,zalo', '--with-csv', '--no-wait', '--', CSV_PATH()],
      ['report', '--out', REPORT_PATH(), '--apps', 'telegram,zalo', '--with-csv', '--', CSV_PATH()],
    ]);
  });

  it('asks for the CSV when none was used yet, and falls back to the config apps when nobody is logged in', async () => {
    const f = fixture(['4', CSV_PATH(), '', '', '0']);
    await runMenu(f.host);
    expect(f.screen()).toContain('CSV file (b = back)');
    expect(f.runs).toEqual([['report', '--out', REPORT_PATH(), '--with-csv', '--', CSV_PATH()]]);
  });

  it('b without a CSV goes back', async () => {
    const f = fixture(['4', 'b', '0']);
    await runMenu(f.host);
    expect(f.runs).toEqual([]);
  });
});

describe('5 - run history', () => {
  const stamp = Date.UTC(2026, 9, 12, 12, 30, 0);
  const ISO_STAMP = '2026-10-12T12:30:00.000Z';
  /** A small report in the tool's own CSV layout, as `check` would have written it. */
  const writeReportCsv = (path: string): void => {
    writeFileSync(
      path,
      [
        REPORT_HEADER,
        reportLine({
          input: '0901234567',
          e164: '+84901234567',
          country: 'VN',
          statuses: { telegram: 'yes', zalo: 'yes' },
          otherwise: 'skipped',
          lastChecked: ISO_STAMP,
          checked: { telegram: ISO_STAMP, zalo: ISO_STAMP },
          stale: { telegram: 'no', zalo: 'no' },
        }),
        reportLine({ input: 'abc', e164: '', country: '', statuses: {}, otherwise: 'invalid' }),
        '',
      ].join('\n'),
    );
  };

  it('shows the empty hint instead of a list when nothing was checked yet', async () => {
    const f = fixture(['5', '0']);
    await runMenu(f.host);
    expect(f.flat()).toContain('No check has run yet. History lists the last 20 runs.');
    expect(f.runs).toEqual([]);
  });

  it('lists runs and a number re-shows the summary rebuilt for the run\'s own apps', async () => {
    const data = join(dir, 'data');
    const report = join(work, 'old-report.csv');
    writeReportCsv(report);
    openRunHistory(data)?.add({ at: stamp, csv: CSV_PATH(), apps: ['telegram', 'zalo'], rows: 2, report, log: '' });
    const f = fixture(['5', '1', '', '', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    const screen = f.flat();
    expect(screen).toContain('RUN HISTORY');
    expect(screen).toMatch(/customers\.csv · 2 apps · 2 rows · old-report\.csv/);
    const summary = screen.slice(screen.indexOf('Numbers:'), screen.indexOf('Press Enter for the menu.'));
    expect(summary).toContain('2 unique (1 valid, 1 invalid)');
    expect(summary).toContain('zalo');
    // Only the run's apps get columns: whatsapp was not part of this run.
    expect(summary).not.toContain('whatsapp');
    expect(f.runs).toEqual([]);
  });

  it('says that a run recorded by an older version is read from its report file', async () => {
    const report = join(work, 'old-report.csv');
    writeReportCsv(report);
    openRunHistory(join(dir, 'data'))?.add({ at: stamp, csv: CSV_PATH(), apps: ['telegram'], rows: 2, report, log: '' });
    const f = fixture(['5', '1', '', '', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    expect(f.flat()).toContain('This run was recorded by an older version, so the table shows what its report file contains now.');
  });

  it('draws a run from its own counts when the report is gone or belongs to a later run by now', async () => {
    const report = join(work, 'shared-report.csv');
    writeReportCsv(report); // two numbers: some other run's
    const totals = { yes: 5, not_found: 1, unknown: 1, skipped: 0, invalid: 0 };
    const run = { at: stamp, csv: CSV_PATH(), apps: ['telegram' as const], rows: 9, log: '', counts: { valid: 7, invalid: 0, apps: { telegram: totals }, stale: { telegram: 0 } } };
    const history = openRunHistory(join(dir, 'data'));
    history?.add({ ...run, report: join(work, 'gone.csv') });
    history?.add({ ...run, report, reportStamp: { size: 1, mtimeMs: 1 } });
    const f = fixture(['5', '1', '', '2', '', '', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    const screen = f.flat();
    expect(screen.match(/Numbers: 7 unique \(7 valid, 0 invalid\)/g)).toHaveLength(2);
    expect(screen).toContain('The report file has changed since this run.');
    expect(screen).toContain('The report file is missing or unreadable.');
    expect(f.remaining()).toEqual([]);
  });

  it('says the report is missing and offers the run log when the report file is gone', async () => {
    const data = join(dir, 'data');
    const log = join(data, 'check-2026-10-12.log');
    mkdirSync(data, { recursive: true });
    writeFileSync(log, '# check log\n');
    openRunHistory(data)?.add({ at: stamp, csv: CSV_PATH(), apps: ['telegram'], rows: 2, report: join(dir, 'deleted-report.csv'), log });
    const f = fixture(['5', '1', '', '', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    const screen = f.flat();
    expect(screen).toContain('The report file is missing or unreadable.');
    expect(screen.replace(/\s+/g, '')).toContain('check-2026-10-12.log');
    expect(screen).not.toContain('Numbers:');
  });

  it('says there is no log either when both files are gone, and b goes straight back', async () => {
    openRunHistory(join(dir, 'data'))?.add({ at: stamp, csv: CSV_PATH(), apps: ['telegram'], rows: 2, report: join(dir, 'gone.csv'), log: join(dir, 'gone.log') });
    const f = fixture(['5', 'b', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    const screen = f.flat();
    expect(screen).toContain('RUN HISTORY');
    expect(screen).not.toContain('No log of this run is left.');

    const again = fixture(['5', '1', '', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(again.host);
    expect(again.flat()).toContain('No log of this run is left.');
  });

  it('a report or log path that cannot be stated still gets the missing-file notice, not a crash', async () => {
    const data = join(dir, 'data');
    const loop = join(data, 'self-link.csv');
    mkdirSync(data, { recursive: true });
    symlinkSync(loop, loop);
    const loopLog = join(data, 'self-link.log');
    symlinkSync(loopLog, loopLog);
    openRunHistory(data)?.add({ at: stamp, csv: CSV_PATH(), apps: ['telegram'], rows: 2, report: loop, log: loopLog });
    const f = fixture(['5', '1', '', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    const screen = f.flat();
    expect(screen).toContain('The report file is missing or unreadable.');
    expect(screen).toContain('No log of this run is left.');
  });

  it('a corrupt runs.json is an empty list, not a crash', async () => {
    const data = join(dir, 'data');
    mkdirSync(data, { recursive: true });
    writeFileSync(join(data, 'runs.json'), 'nope{{');
    const f = fixture(['5', '0'], { accounts: { telegram: ['a'] } });
    await runMenu(f.host);
    expect(f.flat()).toContain('No check has run yet');
  });

  it('a run checked in this same session shows up when History is opened again', async () => {
    const out = join(work, 'fresh-report.csv');
    const f = fixture(['5', '1', CSV_PATH(), '', '', '', '5', '', '0'], {
      accounts: { telegram: ['a'] },
      host: {
        run: async (args) => {
          if (args[0] === 'check') {
            openRunHistory(join(dir, 'data'))?.add({ at: stamp, csv: CSV_PATH(), apps: ['telegram'], rows: 2, report: out, log: '' });
            return { code: 0, report: { path: out, inconclusive: 0 } };
          }
          return { code: 0 };
        },
      },
    });
    await runMenu(f.host);
    const screen = f.flat();
    // The first History visit was empty; after the check the same session must list the run.
    expect(screen).toMatch(/customers\.csv · 1 app · 2 rows · fresh-report\.csv/);
    expect(screen.lastIndexOf('No check has run yet')).toBeLessThan(screen.indexOf('RUN HISTORY'));
  });
});

describe('7 - settings', () => {
  it('shows the theme, language, recents and the two paths; Enter goes back', async () => {
    const f = fixture(['7', '', '0']);
    await runMenu(f.host);
    const screen = f.flat();
    expect(screen).toContain('Theme: Auto (detect from terminal)');
    expect(screen).toContain('Language: English');
    expect(screen).toContain('Remember recent files: on');
    expect(screen).toContain(`Data folder: ${join(dir, 'data')}`);
    expect(screen).toContain(`Config file: ${join(dir, 'config.json')}`);
    expect(f.runs).toEqual([]);
  });

  it('toggles the theme through the four modes and saves each pick through the host', async () => {
    const saved: string[] = [];
    const f = fixture(['7', '1', '1', '1', '1', '', '0'], { host: { saveTheme: (theme) => void saved.push(theme) } });
    await runMenu(f.host);
    expect(saved).toEqual(['dark', 'light', 'high-contrast', 'auto']);
    const screen = f.flat();
    expect(screen).toContain('Theme saved to the config file.');
    expect(screen).toContain('Theme: High contrast');
  });

  it('a theme choice without a way to save it applies to the session and says so', async () => {
    const f = fixture(['7', '1', '', '0']);
    await runMenu(f.host);
    expect(f.flat()).toContain('it applies to this session only');
    // And the session override reaches the commands the menu runs.
    const next = fixture(['1', CSV_PATH(), '', '', '', '0'], { accounts: { telegram: ['a'] }, host: { themeFlag: 'light' } });
    await runMenu(next.host);
    expect(next.runs[0]?.slice(0, 2)).toEqual(['--theme', 'light']);
  });

  it('clears recents only after a yes; a no leaves them on', async () => {
    const recents = openRecentFiles(join(dir, 'data'));
    recents?.add(CSV_PATH());
    const f = fixture(['7', '3', 'n', '', '7', '3', 'y', '', '0']);
    await runMenu(f.host);
    const screen = f.flat();
    expect(screen).toContain('Clear the recent files and stop remembering them?');
    expect(screen).toContain('Recent files cleared; remembering is now off.');
    expect(JSON.parse(readFileSync(join(dir, 'data', 'recent-files.json'), 'utf8')).enabled).toBe(false);
  });

  it('the language row opens the same chooser as L', async () => {
    const f = fixture(['7', '2', '', '0']);
    await runMenu(f.host);
    expect(f.flat()).toContain('Choose a language:');
    expect(f.runs).toEqual([]);
  });
});

describe('first-run welcome', () => {
  it('shows once when nothing is logged in and no check ran, then never again', async () => {
    const f = fixture(['0']);
    await runMenu(f.host);
    expect(f.flat()).toContain('Welcome to Phone App Checker.');
    expect(f.flat()).toContain('Press 2 to log in an app account.');
    const flag = join(dir, 'data', 'welcomed.json');
    expect(readFileSync(flag, 'utf8')).toContain('"welcomed":true');
    expect(statSync(flag).mode & 0o777).toBe(0o600);

    const again = fixture(['0']);
    await runMenu(again.host);
    expect(again.flat()).not.toContain('Welcome to Phone App Checker.');
  });

  it('stays silent when an account is logged in or a results database already exists', async () => {
    const withAccount = fixture(['0'], { accounts: { telegram: ['a'] } });
    await runMenu(withAccount.host);
    expect(withAccount.flat()).not.toContain('Welcome to Phone App Checker.');
    expect(existsSync(join(dir, 'data', 'welcomed.json'))).toBe(false);

    mkdirSync(join(dir, 'data'), { recursive: true });
    writeFileSync(join(dir, 'data', 'checker.db'), '');
    const afterRun = fixture(['0']);
    await runMenu(afterRun.host);
    expect(afterRun.flat()).not.toContain('Welcome to Phone App Checker.');
  });

  it('stays silent when the config cannot be read', async () => {
    const f = fixture(['0'], {
      loadConfig: () => {
        throw new Error('bad json');
      },
    });
    await runMenu(f.host);
    expect(f.flat()).not.toContain('Welcome to Phone App Checker.');
  });
});

describe('menu through main()', () => {
  function fakeAdapter(app: App): Adapter {
    return {
      app,
      async login() {},
      async open() {
        return {
          async check(batch) {
            return new Map(batch.map((n) => [n.e164, n.country === 'VN' ? ('yes' as const) : ('not_found' as const)]));
          },
          async close() {},
        };
      },
    };
  }

  function deps(terminal: ScriptedTerminal, printed: string[], logged: string[]) {
    const appHome = join(dir, 'app-home');
    return {
      terminal: terminal.io,
      env: { HOME: join(dir, 'home'), PHONE_APP_CHECKER_HOME: appHome },
      lifecycleDir: join(dir, 'lifecycle'),
      loadAdapter: async (app: App) => fakeAdapter(app),
      now: () => Date.UTC(2026, 9, 8, 5, 0, 0),
      sleep: async () => {},
      random: () => 0,
      log: (message: string) => logged.push(message),
      print: (text: string) => printed.push(text),
      exit: () => {},
      appHome,
    };
  }

  it('opens on a terminal with no arguments and runs real commands: accounts, then a failing check, then quit', async () => {
    const terminal = scriptedTerminal(['3', '', '1', 'n', '0'], true);
    const printed: string[] = [];
    const logged: string[] = [];
    const d = deps(terminal, printed, logged);
    expect(await main(['node', 'phone-app-checker'], d)).toBe(0);
    expect(terminal.screen()).toContain('=== Phone App Checker');
    expect(printed).toEqual([]);
    expect(terminal.screen().replace(/\s+/g, ' ')).toContain('No account is logged in yet');
    // The menu opens quietly: the first-run notice (which points at the doctor command) is for the command line.
    expect(logged.some((line) => line.startsWith('First run'))).toBe(false);
    expect(existsSync(join(d.appHome, 'checker.config.json'))).toBe(true);
    expect(terminal.screen()).toContain('Goodbye.');
    expect(process.exitCode).toBeUndefined();
  });

  it('runs a full check from the menu, then shows a failure without leaving', async () => {
    const appHome = join(dir, 'app-home');
    mkdirSync(join(appHome, 'data', 'sessions', 'telegram', 'a'), { recursive: true });
    const bad = join(work, 'bad.csv');
    writeFileSync(bad, 'name,phone\nAn,abc\n');
    // Enter twice at the bad file: with no usable number there is nothing to continue with, only another file.
    const terminal = scriptedTerminal(['1', CSV_PATH(), '', '', '', '1', bad, '', '', 'b', 'b', '0'], true);
    const printed: string[] = [];
    const logged: string[] = [];
    const d = deps(terminal, printed, logged);
    expect(await main(['node', 'phone-app-checker'], d)).toBe(0);
    const report = readFileSync(REPORT_PATH().replace(/xlsx$/, 'csv'), 'utf8');
    expect(report).toContain('0901234567,+84901234567,VN,yes');
    expect(report).toContain('+65 9123 4567,+6591234567,SG,not_found');
    // The path may wrap mid-token at the window edge: compare without blanks.
    expect(terminal.screen().replaceAll(/\s+/g, '')).toContain(`Done. Report: ${REPORT_PATH()}`.replaceAll(/\s+/g, ''));
    expect(printed.join('\n')).toContain('telegram');
    expect(terminal.screen().match(/No usable phone number in this column/g)).toHaveLength(3);
    expect(existsSync(join(work, 'bad-result.xlsx'))).toBe(false);
    expect(terminal.screen()).toContain('Goodbye.');
    expect(process.exitCode).toBeUndefined();
  });

  it('a command failure inside the menu is shown and the menu continues', async () => {
    const appHome = join(dir, 'app-home');
    mkdirSync(join(appHome, 'data', 'sessions', 'telegram', 'a'), { recursive: true });
    writeFileSync(join(appHome, 'data', 'check.lock'), JSON.stringify({ pid: process.pid }));
    const terminal = scriptedTerminal(['1', CSV_PATH(), '', '', '0'], true);
    const d = deps(terminal, [], []);
    expect(await main(['node', 'phone-app-checker'], d)).toBe(0);
    expect(terminal.screen().replace(/\s+/g, ' ')).toContain('Error: Another check or login is already running');
    expect(terminal.screen()).toContain('Goodbye.');
  });

  const session = (app: App, name: string): string => {
    const path = join(dir, 'app-home', 'data', 'sessions', app, name);
    mkdirSync(path, { recursive: true });
    return path;
  };
  const flat = (terminal: ScriptedTerminal): string => terminal.screen().replace(/\s+/g, ' ');

  it('two lists in one folder get a report each, and the history shows each run as it was', async () => {
    session('telegram', 'a');
    const jan = join(work, 'jan.csv');
    const feb = join(work, 'feb.csv');
    writeFileSync(jan, 'phone\n0901234567\n0912345678\n0901234567\n');
    writeFileSync(feb, 'phone\n0901234567\n');
    // January, February, then February into January's report (Enter = no, b = back), then the older run in the history.
    const janReport = join(work, 'jan-result.xlsx');
    const terminal = scriptedTerminal(['1', jan, '', '', '', '1', feb, '', '', '', '1', feb, '', janReport, '', 'b', '5', '2', '', '', '0'], true);
    expect(await main(['node', 'phone-app-checker'], deps(terminal, [], []))).toBe(0);
    expect(existsSync(join(work, 'feb-result.xlsx'))).toBe(true);
    const screen = flat(terminal);
    // February's one number is in January's report, but the file is January's: asked, and Enter keeps it.
    expect(screen).toContain('is a report with other numbers, or made from another file');
    expect(screen).toContain('jan.csv · 1 app · 3 rows');
    const history = screen.slice(screen.indexOf('RUN HISTORY'));
    expect(history).toContain('Numbers: 2 unique (2 valid, 0 invalid)');
  });

  it('a yes to "Overwrite" on somebody else\'s file really replaces it', async () => {
    session('telegram', 'a');
    writeFileSync(REPORT_PATH(), 'name,salary\nann,1\n');
    const terminal = scriptedTerminal(['1', CSV_PATH(), '', '', 'y', '', '0'], true);
    expect(await main(['node', 'phone-app-checker'], deps(terminal, [], []))).toBe(0);
    expect(terminal.screen()).not.toContain('--force');
    expect(readFileSync(REPORT_PATH().replace(/xlsx$/, 'csv'), 'utf8')).toContain('0901234567,+84901234567,VN,yes');
    expect(workbookOrigin(REPORT_PATH())).toBe('ours');
  });

  it('a rebuild keeps the answers of an app whose account is gone, and of one that is turned off', async () => {
    const zalo = session('zalo', 'z');
    session('line', 'l');
    const csv = join(work, 'th.csv');
    writeFileSync(csv, 'phone\n0901234567\n');
    const first = scriptedTerminal(['1', csv, '', 'zalo, line', '', '', '0'], true);
    expect(await main(['node', 'phone-app-checker'], deps(first, [], []))).toBe(0);
    rmSync(zalo, { recursive: true });
    session('telegram', 'a');
    const again = join(work, 'again.csv');
    const second = scriptedTerminal(['4', csv, '', again, '', '0'], true);
    expect(await main(['node', 'phone-app-checker'], deps(second, [], []))).toBe(0);
    const [header, row] = readFileSync(again, 'utf8').split('\n').map((line) => line.split(','));
    const cell = (app: App) => row?.[header?.indexOf(app) ?? -1];
    expect([cell('zalo'), cell('line'), cell('telegram'), cell('whatsapp')]).toEqual(['yes', 'yes', 'unknown', 'skipped']);
    expect(flat(second)).toContain('INCOMPLETE');
  });

  it('does not open the menu when a command is given, even on a terminal', async () => {
    const terminal = scriptedTerminal([], true);
    const printed: string[] = [];
    const d = deps(terminal, printed, []);
    expect(await main(['node', 'phone-app-checker', 'accounts'], d)).toBe(0);
    expect(printed).toEqual(['No accounts yet. Log in first (menu item 2, or run: phone-app-checker login <app> --account <name>).']);
    expect(terminal.screen()).not.toContain('Phone App Checker');
  });

  it('ends with code 0 on Ctrl+D at the menu', async () => {
    const terminal = scriptedTerminal([], true);
    expect(await main(['node', 'phone-app-checker'], deps(terminal, [], []))).toBe(0);
  });

  it('a forced --theme reaches the real command parser: a check and a rebuild both run', async () => {
    const appHome = join(dir, 'app-home');
    mkdirSync(join(appHome, 'data', 'sessions', 'telegram', 'a'), { recursive: true });
    const csv = CSV_PATH();
    const out1 = join(work, 'themed-check.csv');
    const out2 = join(work, 'themed-report.csv');
    // Check under --theme dark (report at out1); then the Settings theme row cycles dark -> light, saves it,
    // and the rebuild at out2 runs under that same forced theme — all through the real command parser.
    const terminal = scriptedTerminal(['1', csv, '', out1, '', '7', '1', '', '4', csv, '', out2, '', '0'], true);
    const printed: string[] = [];
    const logged: string[] = [];
    const d = deps(terminal, printed, logged);
    expect(await main(['node', 'phone-app-checker', '--theme', 'dark'], d)).toBe(0);
    const screen = terminal.screen();
    expect(screen).not.toMatch(/too many arguments|unknown option/);
    // The check really traversed the parser and the adapter pipeline.
    expect(readFileSync(out1, 'utf8')).toContain('+84901234567');
    // The Settings pick was saved and the rebuild ran with the same forced theme, no argument errors.
    expect(JSON.parse(readFileSync(join(appHome, 'checker.config.json'), 'utf8')).theme).toBe('light');
    expect(screen).toContain('Theme saved');
    expect(existsSync(out2)).toBe(true);
    expect(screen).toContain('Goodbye.');
  });
});

describe('real process without a terminal', () => {
  const entry = join(REPO, 'bin', 'phone-app-checker.js');
  const run = (args: string[]) =>
    spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', entry, ...args], {
      encoding: 'utf8',
      timeout: 30_000,
      cwd: work,
      // stdin is closed and stdout is a pipe: no terminal, so the menu must not open (and must not wait).
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, HOME: join(dir, 'home'), PHONE_APP_CHECKER_HOME: '' },
    });

  it('with no arguments still prints the usage and exits 1, as before', () => {
    const result = run([]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Usage: phone-app-checker [options] [command]');
    expect(result.stderr).toContain('Commands:');
    expect(result.stderr).not.toContain('Choose (0-7');
    expect(result.stdout).toBe('');
  });

  it('--lang without a terminal is not a command: usage error, nothing waits', () => {
    const result = run(['--lang', 'vi']);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("unknown option '--lang'");
    expect(result.stdout).toBe('');
  });

  it('--help mentions that no arguments opens the menu', () => {
    const result = run(['--help']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Run with no arguments in a terminal to open an interactive menu');
    expect(result.stdout).toContain('English by default');
    expect(result.stdout).toContain('PHONE_APP_CHECKER_LANG=<en|vi|id|ms|ko|zh>');
  });

  it('subcommand help is unchanged', () => {
    const result = run(['check', '--help']);
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain('interactive menu');
  });

  it('piped (non-terminal) stdin with no arguments does not hang either', () => {
    const result = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', entry], {
      encoding: 'utf8',
      timeout: 30_000,
      cwd: work,
      input: '0\n',
      env: { ...process.env, HOME: join(dir, 'home'), PHONE_APP_CHECKER_HOME: '' },
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Usage:');
  });
});

describe('language', () => {
  const saved = (): { calls: Lang[]; save: (lang: Lang) => void } => {
    const calls: Lang[] = [];
    return { calls, save: (lang) => void calls.push(lang) };
  };

  it('is English by default: no flag, no variable, nothing saved, whatever the system locale says', async () => {
    const f = fixture(['0'], { host: { env: { LANG: 'vi_VN.UTF-8', LC_ALL: 'vi_VN.UTF-8' }, readLanguage: () => undefined } });
    await runMenu(f.host);
    const screen = f.screen();
    expect(screen).toContain('1. Check a CSV file');
    expect(screen).toContain('Choose 0-7 or L, then Enter:');
    expect(screen).toContain('L. Language / Ngôn ngữ / Bahasa / 언어 / 语言: English');
    expect(screen).toContain('Goodbye.');
    expect(screen).not.toMatch(/Kiểm tra|Thoát/);
  });

  it('L lists the six languages in their own script and switches at once; the choice is saved', async () => {
    const s = saved();
    const f = fixture(['l', '2', '0'], { host: { saveLanguage: s.save } });
    await runMenu(f.host);
    const screen = f.screen();
    for (const name of ['1. English *', '2. Tiếng Việt', '3. Bahasa Indonesia', '4. Bahasa Melayu', '5. 한국어', '6. 简体中文']) {
      expect(screen).toContain(name);
    }
    expect(screen).toContain('Ngôn ngữ: Tiếng Việt.');
    // After the switch the menu is Vietnamese, and the switch is still on offer.
    expect(screen).toContain('1. Kiểm tra file CSV');
    expect(screen).toContain('L. Language / Ngôn ngữ / Bahasa / 언어 / 语言: Tiếng Việt');
    expect(screen).toContain('Tạm biệt.');
    expect(s.calls).toEqual(['vi']);
    expect(f.remaining()).toEqual([]);
  });

  it('accepts a number, a code in any case or a language name, re-asks on nonsense and Enter goes back', async () => {
    const s = saved();
    const f = fixture(['L', '9', 'klingon', 'KO', 'L', 'bahasa melayu', 'L', '', 'L', '6', '0'], { host: { saveLanguage: s.save } });
    await runMenu(f.host);
    expect(f.screen()).toContain('Did not understand "9"');
    expect(f.screen()).toContain('Did not understand "klingon"');
    expect(s.calls).toEqual(['ko', 'ms', 'zh']);
    expect(f.screen()).toContain('再见。');
  });

  it('flag beats the environment, the environment beats the saved choice, the saved choice beats the default', async () => {
    const cases: [string, MenuHost['env'], string | undefined, string | undefined, string][] = [
      ['saved only', {}, undefined, 'ko', '종료'],
      ['env beats saved', { PHONE_APP_CHECKER_LANG: 'zh' }, undefined, 'ko', '退出'],
      ['flag beats env and saved', { PHONE_APP_CHECKER_LANG: 'zh' }, 'id', 'ko', 'Keluar'],
      ['env in other case with blanks', { PHONE_APP_CHECKER_LANG: ' MS ' }, undefined, undefined, 'Keluar'],
      ['empty env counts as unset', { PHONE_APP_CHECKER_LANG: '' }, undefined, 'vi', 'Thoát'],
      ['empty flag counts as unset', {}, '  ', 'vi', 'Thoát'],
    ];
    for (const [name, env, flag, stored, quit] of cases) {
      const f = fixture(['0'], { host: { env, langFlag: flag, readLanguage: () => stored } });
      await runMenu(f.host);
      expect(f.screen(), name).toContain(`0. ${quit}`);
    }
  });

  it('unknown languages fall back to English, silently', async () => {
    const cases: [MenuHost['env'], string | undefined, string | undefined][] = [
      [{ PHONE_APP_CHECKER_LANG: 'klingon' }, undefined, 'vi'],
      [{}, 'xx', 'vi'],
      [{}, undefined, 'xx'],
      [{}, undefined, 'vi-VN'],
      [{}, undefined, ''],
    ];
    for (const [env, flag, stored] of cases) {
      const f = fixture(['0'], { host: { env, langFlag: flag, readLanguage: () => stored } });
      expect(await runMenu(f.host)).toBe(0);
      expect(f.screen()).toContain('0. Quit');
      expect(f.screen()).not.toMatch(/klingon|unsupported|unknown language/i);
    }
  });

  it('keeps the switch for the session and says so when it cannot be saved; the menu goes on', async () => {
    const failing = fixture(['L', '2', '6', '', '0'], {
      host: {
        saveLanguage: () => {
          throw new Error('EACCES: permission denied, open /secret/path');
        },
      },
    });
    expect(await runMenu(failing.host)).toBe(0);
    expect(failing.screen()).toContain('Không lưu được lựa chọn ngôn ngữ');
    expect(failing.screen()).toContain('HƯỚNG DẪN VÀ CẢNH BÁO');
    expect(failing.screen()).not.toContain('/secret/path');

    const nowhere = fixture(['L', '3', '0']);
    expect(await runMenu(nowhere.host)).toBe(0);
    expect(nowhere.screen()).toContain('Pilihan bahasa tidak dapat disimpan');
    expect(nowhere.screen()).toContain('Sampai jumpa.');
  });

  it('shows hostile input without control characters in every language', async () => {
    for (const lang of LANGS) {
      const f = fixture(['\u001b[2J\u202Eevil\u0007\r', 'L', '\u001b]0;x\u0007bad\u2028', '', '0'], { host: { langFlag: lang } });
      await runMenu(f.host);
      expect(f.screen(), lang).toContain('evil');
      expect(f.screen(), lang).toContain('bad');
      expect(f.screen(), lang).not.toMatch(/[\u001b\u202E\u2028\u0007\r]/);
    }
  });

  describe.each(LANGS)('%s', (lang) => {
    const msg = <K extends MessageKey>(key: K, ...args: MessageArgs<K>) => translate(lang, key, ...args);

    it('renders the main menu and every screen without throwing', async () => {
      const secret = 'deadbeefcafe0123deadbeefcafe0123';
      const f = fixture(
        ['', 'x', '5', '6', '', '3', 'b', '7', 'b', '1', 'nope.csv', 'b', 'L', 'zz', '', '2', '9', '1', 'a b', 'tg1', 'b', '2', '4', '', '4', 'b', '0'],
        { accounts: { telegram: ['a'], zalo: ['z'] }, results: [{ code: 1, error: 'boom' }, { code: 1 }], host: { langFlag: lang } },
      );
      expect(await runMenu(f.host)).toBe(0);
      const screen = f.flat();
      expect(screen).toContain(`=== Phone App Checker v9.9.9 ===`);
      for (const [number, key] of [[1, 'menuCheck'], [2, 'menuLogin'], [3, 'menuAccounts'], [4, 'menuReport'], [5, 'menuHistory'], [6, 'menuGuide'], [7, 'menuSettings'], [0, 'menuQuit']] as const) {
        expect(screen).toContain(`${number}. ${msg(key)}`);
      }
      expect(screen).toContain(`L. ${LANGUAGE_LABEL}: ${LANGUAGE_NAMES[lang]}`);
      expect(screen).toContain(msg('menuPrompt'));
      expect(screen).toContain(msg('menuInvalid', { choice: 'x' }));
      for (const key of ['guideTitle', 'guideConsent', 'guideNotFound', 'guideLine', 'guideZalo', 'guideBan', 'guideEvidence', 'guideDetails'] as const) {
        expect(screen).toContain(msg(key));
      }
      expect(screen).toContain(msg('commandError', { error: 'boom' }));
      expect(screen).toContain(msg('commandFailed', { code: 1 }));
      expect(screen).toContain(msg('goodbye'));
      expect(screen).not.toContain(secret);
      expect(f.remaining()).toEqual([]);
    });

    it('prints the login list without padding, so wide characters cannot misalign it', async () => {
      const f = fixture(['2', '', '0'], { accounts: { telegram: ['a', 'b'] }, host: { langFlag: lang } });
      await runMenu(f.host);
      const lines = f.screen().split('\n').filter((line) => {
        const match = /^ {2}\d\. ([a-z]+):/.exec(line);
        return match !== null && match[1] !== undefined && (APPS as readonly string[]).includes(match[1]);
      });
      expect(lines).toHaveLength(APPS.length);
      for (const line of lines) expect(line.slice(2)).not.toMatch(/ {2}/);
      expect(lines[0]).toBe(`  1. telegram: ${msg('appLoggedIn', { count: 2, names: 'a, b' })}`);
      expect(lines[1]).toBe(`  2. whatsapp: ${msg('appNotSetUp')}`);
    });

    it('guides Telegram credentials with the URL and field names intact, and asks for them', async () => {
      const f = fixture(['2', '1', '', '', '0'], { host: { langFlag: lang } });
      await runMenu(f.host);
      const screen = f.flat();
      for (const key of ['telegramIntro', 'telegramStep1', 'telegramStep2', 'telegramStep3', 'telegramSecretNote', 'telegramApiIdPrompt'] as const) {
        expect(screen).toContain(msg(key));
      }
      expect(screen).toContain('https://my.telegram.org/apps');
      expect(f.runs).toEqual([]);
    });

    it('asks how to link WhatsApp and Telegram, and says when a login did not finish', async () => {
      const wa = fixture(['2', '2', '', '1', '', '0'], { host: { langFlag: lang } });
      await runMenu(wa.host);
      for (const key of ['whatsappMethodIntro', 'whatsappMethodQr', 'whatsappMethodCode', 'whatsappPhonePrompt'] as const) {
        expect(wa.flat()).toContain(msg(key));
      }
      expect(wa.flat()).toContain(msg('loginMethodPrompt', { max: 2 }));

      const tg = fixture(['2', '1', '', '', '0'], { telegram: { apiId: 1234567, apiHash: SECRET }, results: [{ code: 1 }], host: { langFlag: lang } });
      await runMenu(tg.host);
      for (const key of ['telegramMethodIntro', 'telegramMethodQr', 'telegramMethodCode', 'hintTelegramQr'] as const) {
        expect(tg.flat()).toContain(msg(key));
      }
      expect(tg.flat()).toContain(msg('loginFailed', { app: 'telegram', account: 'default' }));
      expect(tg.runs).toEqual([['login', 'telegram', '--account', 'default', '--method', 'qr', '--lang', lang]]);
    });

    it('runs a check and confirms an overwrite with this language\'s words', async () => {
      writeFileSync(REPORT_PATH(lang), 'old');
      const yes = msg('answerYes').split(',')[1]?.trim() ?? 'y';
      const f = fixture(['1', CSV_PATH(), '', '', yes, '0'], { accounts: { telegram: ['a'] }, host: { langFlag: lang } });
      await runMenu(f.host);
      const folded = f.flat().replaceAll(' ', '');
      expect(folded).toContain(msg('reportExists', { path: REPORT_PATH(lang) }).replaceAll(' ', ''));
      expect(folded).toContain(msg('reportDone', { path: REPORT_PATH(lang) }).replaceAll(' ', ''));
      expect(f.runs).toHaveLength(1);

      const declined = fixture(['1', CSV_PATH(), '', '', 'maybe', msg('answerNo').split(',')[1]?.trim() ?? 'n', 'b', '0'], { accounts: { telegram: ['a'] }, host: { langFlag: lang } });
      await runMenu(declined.host);
      expect(declined.flat()).toContain(msg('confirmRetry'));
      expect(declined.flat().replaceAll(' ', '')).toContain(msg('reportPickAnother').replaceAll(' ', ''));
      expect(declined.runs).toEqual([]);
    });

    it('says goodbye at end of input too', async () => {
      const f = fixture([], { host: { langFlag: lang } });
      expect(await runMenu(f.host)).toBe(0);
      expect(f.screen()).toContain(msg('goodbye'));
    });
  });

  describe('parseYesNo', () => {
    const cases: [Lang, string, boolean | undefined][] = [
      ['en', 'y', true], ['en', ' YES ', true], ['en', 'n', false], ['en', 'No', false], ['en', 'c', undefined], ['en', '', undefined],
      ['vi', 'c', true], ['vi', 'có', true], ['vi', 'CÓ', true], ['vi', 'k', false], ['vi', 'không', false], ['vi', 'khong', false], ['vi', 'y', true], ['vi', 'n', false],
      ['id', 'ya', true], ['id', 'y', true], ['id', 't', false], ['id', 'tidak', false], ['id', 'maybe', undefined],
      ['ms', 'ya', true], ['ms', 't', false], ['ms', 'Tidak', false],
      ['ko', '예', true], ['ko', '네', true], ['ko', '아니요', false], ['ko', '아니오', false], ['ko', 'y', true], ['ko', 'n', false],
      ['zh', '是', true], ['zh', '否', false], ['zh', '不', false], ['zh', 'y', true], ['zh', 'n', false],
    ];
    it.each(cases)('%s %j', (lang, answer, expected) => {
      expect(parseYesNo(answer, lang)).toBe(expected);
    });
  });
});

describe('language through main()', () => {
  const entry = ['node', 'phone-app-checker'];
  const langFile = () => join(dir, 'app-home', 'menu-language');
  const appHome = () => join(dir, 'app-home');

  function deps(terminal: ScriptedTerminal, extraEnv: Record<string, string> = {}) {
    return {
      terminal: terminal.io,
      env: { HOME: join(dir, 'home'), PHONE_APP_CHECKER_HOME: appHome(), ...extraEnv },
      lifecycleDir: join(dir, 'lifecycle'),
      log: () => {},
      print: () => {},
      exit: () => {},
    };
  }

  async function start(answers: string[], args: string[] = [], extraEnv: Record<string, string> = {}): Promise<string> {
    const terminal = scriptedTerminal(answers, true);
    expect(await main([...entry, ...args], deps(terminal, extraEnv))).toBe(0);
    return terminal.screen();
  }

  function seed(content: string, mode = 0o600): void {
    mkdirSync(appHome(), { recursive: true, mode: 0o700 });
    writeFileSync(langFile(), content, { mode });
    chmodSync(langFile(), mode);
  }

  it('starts in English with no flag, variable or file, and saves no language just by opening', async () => {
    const screen = await start(['0']);
    expect(screen).toContain('1. Check a CSV file');
    expect(screen).toContain('Goodbye.');
    expect(existsSync(langFile())).toBe(false);
  });

  it('saves the switch as a private file and shows it on the next start', async () => {
    const first = await start(['L', '2', '0']);
    expect(first).toContain('Ngôn ngữ: Tiếng Việt.');
    expect(first).not.toContain('Could not save');
    expect(readFileSync(langFile(), 'utf8')).toBe('vi\n');
    expect(statSync(langFile()).mode & 0o777).toBe(0o600);
    expect(statSync(appHome()).mode & 0o777).toBe(0o700);
    // Only the language file was written: no stray temporary file, no config.
    expect(readdirSync(appHome()).sort()).toEqual(['checker.config.json', 'data', 'menu-language']);

    const second = await start(['0']);
    expect(second).toContain('1. Kiểm tra file CSV');
    expect(second).toContain('Tạm biệt.');

    const third = await start(['L', '1', '0']);
    expect(third).toContain('Language: English.');
    expect(readFileSync(langFile(), 'utf8')).toBe('en\n');
    expect(await start(['0'])).toContain('0. Quit');
  });

  it('replaces an existing language file atomically and keeps mode 600', async () => {
    seed('ko\n');
    await start(['L', '6', '0']);
    expect(readFileSync(langFile(), 'utf8')).toBe('zh\n');
    expect(statSync(langFile()).mode & 0o777).toBe(0o600);
    expect(readdirSync(appHome()).sort()).toEqual(['checker.config.json', 'data', 'menu-language']);
  });

  it('the environment variable beats the saved file, and --lang beats both', async () => {
    seed('vi\n');
    expect(await start(['0'], [], { PHONE_APP_CHECKER_LANG: 'ko' })).toContain('0. 종료');
    expect(await start(['0'], ['--lang', 'zh'], { PHONE_APP_CHECKER_LANG: 'ko' })).toContain('0. 退出');
    expect(await start(['0'], ['--lang=id'])).toContain('0. Keluar');
    expect(await start(['0'], ['--lang', 'ZH'])).toContain('0. 退出');
    // An unknown flag value is English, silently.
    expect(await start(['0'], ['--lang', 'elvish'])).toContain('0. Quit');
    expect(readFileSync(langFile(), 'utf8')).toBe('vi\n');
  });

  it('a switch made under an environment override is saved but the override still wins next time', async () => {
    await start(['L', '5', '0'], [], { PHONE_APP_CHECKER_LANG: 'zh' });
    expect(readFileSync(langFile(), 'utf8')).toBe('ko\n');
    expect(await start(['0'], [], { PHONE_APP_CHECKER_LANG: 'zh' })).toContain('0. 退出');
    expect(await start(['0'])).toContain('0. 종료');
  });

  it.each([
    ['garbage', 'bonjour\n', 0o600],
    ['unknown code', 'xx\n', 0o600],
    ['a region form', 'vi-VN\n', 0o600],
    ['two lines', 'vi\nko\n', 0o600],
    ['empty', '', 0o600],
    ['control characters', 'vi\u0000\u001b[2J', 0o600],
    ['oversized', `vi${' '.repeat(5000)}\n`, 0o600],
    ['group-readable', 'vi\n', 0o640],
    ['world-readable', 'vi\n', 0o644],
    ['group-writable', 'vi\n', 0o660],
    ['world-writable', 'vi\n', 0o666],
  ] as const)('ignores a language file that is %s', async (_name, content, mode) => {
    seed(content, mode);
    const screen = await start(['0']);
    expect(screen).toContain('0. Quit');
    expect(screen).not.toContain('Thoát');
  });

  it('accepts read-only (0400) and upper-case content', async () => {
    seed('VI\n', 0o400);
    expect(await start(['0'])).toContain('0. Thoát');
  });

  it('ignores a symlink, a directory, and a symlinked app home', async () => {
    mkdirSync(appHome(), { recursive: true, mode: 0o700 });
    const target = join(dir, 'elsewhere');
    writeFileSync(target, 'vi\n', { mode: 0o600 });
    symlinkSync(target, langFile());
    expect(await start(['0'])).toContain('0. Quit');
    rmSync(langFile());

    mkdirSync(langFile());
    expect(await start(['0'])).toContain('0. Quit');
    rmSync(langFile(), { recursive: true });

    const real = join(dir, 'real-home');
    mkdirSync(real, { mode: 0o700 });
    writeFileSync(join(real, 'menu-language'), 'vi\n', { mode: 0o600 });
    rmSync(appHome(), { recursive: true });
    symlinkSync(real, appHome());
    expect(await start(['0'])).toContain('0. Quit');
    // And a switch must not write through the symlink either: it is refused, non-fatally.
    const screen = await start(['L', '3', '0']);
    expect(screen).toContain('Pilihan bahasa tidak dapat disimpan');
    expect(readFileSync(join(real, 'menu-language'), 'utf8')).toBe('vi\n');
    expect(readdirSync(real)).toEqual(['menu-language']);
  });

  it('a failed save is not fatal: the switch lasts for the session and no temporary file is left', async () => {
    // A non-empty directory where the file should go: rename cannot replace it.
    mkdirSync(join(langFile(), 'inner'), { recursive: true });
    const screen = await start(['L', '3', '6', '', '0']);
    expect(screen).toContain('Bahasa: Bahasa Indonesia.');
    expect(screen).toContain('Pilihan bahasa tidak dapat disimpan');
    expect(screen).toContain('PANDUAN DAN PERINGATAN');
    expect(screen).toContain('Sampai jumpa.');
    expect(readdirSync(appHome()).sort()).toEqual(['checker.config.json', 'data', 'menu-language']);
    // Nothing valid saved, so the next start is English again.
    expect(await start(['0'])).toContain('0. Quit');
  });

  it('without an app home (source checkout) the switch works but is session-only', async () => {
    const terminal = scriptedTerminal(['L', '2', '0'], true);
    const d = { ...deps(terminal), env: { HOME: join(dir, 'home'), PHONE_APP_CHECKER_HOME: '' } };
    // Without an app home the data folder is ./data: run from the scratch folder, not from the checkout.
    const cwd = process.cwd();
    process.chdir(dir);
    try {
      expect(await main(entry, d)).toBe(0);
    } finally {
      process.chdir(cwd);
    }
    expect(terminal.screen()).toContain('Ngôn ngữ: Tiếng Việt.');
    expect(terminal.screen()).toContain('Không lưu được lựa chọn ngôn ngữ');
    expect(terminal.screen()).toContain('Tạm biệt.');
    expect(existsSync(join(dir, 'home'))).toBe(false);
  });

  it('never refuses the menu over the language: a home that cannot be validated just means English', async () => {
    // The app home is the user's own home directory: assertSafeAppRoot refuses it for saving.
    const terminal = scriptedTerminal(['L', '2', '0'], true);
    const d = { ...deps(terminal), env: { HOME: join(dir, 'home'), PHONE_APP_CHECKER_HOME: join(dir, 'home') } };
    mkdirSync(join(dir, 'home'));
    const previous = process.env.HOME;
    process.env.HOME = join(dir, 'home');
    try {
      expect(await main(entry, d)).toBe(0);
    } finally {
      process.env.HOME = previous;
    }
    expect(terminal.screen()).toContain('Không lưu được lựa chọn ngôn ngữ');
    expect(readdirSync(join(dir, 'home'))).toEqual([]);
  });
});
