import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CliDeps } from '../src/cli.ts';
import { translate, type MessageKey } from '../src/i18n/index.ts';
import { LIFECYCLE_BARRIER } from '../src/lock.ts';
import { SCREENS } from '../src/menu.ts';
import type { MenuContext, MenuHost } from '../src/menu/context.ts';
import type { Nav, ScreenId, ScreenParams } from '../src/menu/nav.ts';
import { PromptCancelled } from '../src/prompt.ts';
import { Store } from '../src/store.ts';
import { AccountBanned, RateLimited, type App, type CheckStatus, type PhoneNumber } from '../src/types.ts';
import { UserError } from '../src/user-error.ts';
import { catalogTexts, englishIn } from './helpers/english.ts';
import { scriptedTerminal } from './helpers/menu-io.ts';
import { deny } from './helpers/permissions.ts';
import { realMenu } from './helpers/real-menu.ts';

const DAY = 24 * 60 * 60 * 1000;
const NUMBER = '0901234567';

/**
 * What a user types to go through a screen with everything in order, or why it is not walked yet. A new screen is one line
 * here: it then also goes through every trouble of `TROUBLES`. `LIST` stands for the path of the trial file.
 */
const LIST = '<list>';
const ROUTES: Record<ScreenId, readonly string[] | 'under construction'> = {
  single: [NUMBER, '', '2', '2'],
  trial: ['2', LIST, '', '', '1'],
  privacy: ['1', NUMBER, 'y', '1', '2', '1', 'y', '1', 'b'],
  settings: ['1', '1', 'e3', 'x', '80', 'n', 'b', '2', '4', 'y', '4', 'b'],
  home: 'under construction',
  check: 'under construction',
  login: 'under construction',
  accounts: 'under construction',
  rebuild: 'under construction',
  history: 'under construction',
  guide: 'under construction',
  language: 'under construction',
};
const WALKED = (Object.keys(ROUTES) as ScreenId[]).filter((id) => ROUTES[id] !== 'under construction');
/** The screens that ask the apps, and those that open the saved answers for a change. */
const ASKING: readonly ScreenId[] = ['single', 'trial'];
const CHANGING: readonly ScreenId[] = [...ASKING, 'privacy'];

let dir: string;
let appHome: string;
let dataDir: string;
let configFile: string;
let list: string;

const writeConfig = (apps: object = {}, more: object = {}): void =>
  writeFileSync(configFile, JSON.stringify({ configVersion: 3, dataDir: 'data', apps: { telegram: { minIntervalMs: 0, jitterMs: 0 }, zalo: { enabled: true, minIntervalMs: 0, jitterMs: 0 }, whatsapp: { enabled: false }, ...apps }, ...more }));

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'pac-walk-')));
  appHome = join(dir, 'app');
  dataDir = join(appHome, 'data');
  configFile = join(appHome, 'checker.config.json');
  list = join(dir, 'known-answers.csv');
  for (const app of ['telegram', 'zalo']) mkdirSync(join(dataDir, 'sessions', app, 'shop'), { recursive: true });
  for (const path of [appHome, dataDir]) chmodSync(path, 0o700);
  writeConfig();
  writeFileSync(list, `phone,telegram,zalo\n${NUMBER},yes,no\n0912345678,no,yes\n0912345679,yes,yes\n`);
  const store = Store.open(dataDir);
  store.saveResults('zalo', new Map<string, CheckStatus>([['+84987654321', 'yes']]), Date.now() - 200 * DAY);
  store.close();
});
afterEach(() => {
  for (const path of [appHome, dataDir]) if (existsSync(path)) chmodSync(path, 0o700);
  rmSync(dir, { recursive: true, force: true });
});

interface Visit {
  answers?: readonly string[];
  /** What the fake platforms do with a batch. */
  check?: (numbers: PhoneNumber[], app: App) => Map<string, CheckStatus>;
  change?: Partial<MenuHost>;
  deps?: CliDeps;
  /** Just before a command runs. */
  onRun?: () => void;
  /** With the live dashboard. */
  isRich?: boolean;
}

const everybody = (numbers: PhoneNumber[]): Map<string, CheckStatus> => new Map(numbers.map(({ e164 }) => [e164, 'yes']));

/** Everything a person saw on one screen in Vietnamese, the dashboard and the lines of the commands included. */
async function visit(id: ScreenId, { answers, check = everybody, change, deps, onRun, isRich = false }: Visit = {}): Promise<string> {
  const route = ROUTES[id];
  const typed = answers ?? (route === 'under construction' ? [] : route);
  const terminal = scriptedTerminal(typed.map((answer) => (answer === LIST ? list : answer)));
  // Wide enough that no text is broken: a path cut in two would read as words.
  Object.assign(terminal.io.output, { columns: 4000, rows: 100 });
  const say = (text: string): void => void terminal.io.output.write(`${text}\n`);
  const env = { HOME: dir, PHONE_APP_CHECKER_HOME: appHome };
  const menu = realMenu(terminal.io, env, 'vi', change, {
    env: { ...env, PHONE_APP_CHECKER_LANG: 'vi', ...(isRich ? { TERM: 'xterm-256color' } : {}) },
    log: say,
    print: say,
    display: { isTTY: true, columns: 4000, rows: 100, write: (text) => terminal.io.output.write(text) },
    exit: () => {},
    sleep: async () => {},
    loadAdapter: async (app) => ({
      app,
      login: async () => {},
      open: async () => ({ check: async (numbers) => check(numbers, app), close: async () => {} }),
    }),
    ...deps,
  });
  const { run } = menu.host;
  menu.host.run = (...args) => {
    onRun?.();
    return run(...args);
  };
  try {
    const open = SCREENS[id] as (context: MenuContext, params: ScreenParams[ScreenId]) => Promise<Nav>;
    await open(menu, undefined);
  } catch (error) {
    // The typed answers ran out: the person closed the window there.
    if (!(error instanceof PromptCancelled)) throw error;
  }
  return terminal.screen();
}

const flat = (text: string): string => text.replace(/\s+/g, ' ');
/** The beginning of a message, up to the first value in it. */
const beginning = (key: MessageKey): string => {
  const value = '\u0007';
  const say = translate as (lang: 'vi', key: MessageKey, params: object) => string;
  const text = say('vi', key, new Proxy({}, { get: () => value }));
  const parts = text.split(value).sort((a, b) => b.length - a.length);
  return parts[0] as string;
};

/** The screen says `key`, so the trouble was really met, and nothing on it is English. */
function expectVietnamese(screen: string, ...keys: MessageKey[]): void {
  for (const key of keys) expect(flat(screen), key).toContain(flat(beginning(key)));
  expect(englishIn(screen, ['known-answers.csv'])).toEqual([]);
}

interface Trouble extends Visit {
  name: string;
  on: readonly ScreenId[];
  shows: MessageKey;
  /** Makes the trouble before the screen is opened. */
  make?: () => void;
}

const brokenConfig = (name: string, content: string, shows: MessageKey): Trouble => ({ name, on: WALKED, shows, make: () => writeFileSync(configFile, content) });
const ofSettings = (settings: object): string => JSON.stringify({ configVersion: 3, ...settings });

const TROUBLES: readonly Trouble[] = [
  brokenConfig('a settings file with a typing mistake', '{ "maxAgeDays": 30, }', 'errCfgSyntaxAt'),
  brokenConfig('a settings file with curly quotes', '{ “maxAgeDays”: 30 }', 'errCfgQuotes'),
  brokenConfig('a settings file that is a list', '[]', 'errCfgShape'),
  brokenConfig('a settings file of a newer version', '{ "configVersion": 99 }', 'errCfgNewer'),
  brokenConfig('a version that is no number', '{ "configVersion": "three" }', 'errCfgCount'),
  brokenConfig('an unknown setting', ofSettings({ maxAge: 3 }), 'errCfgUnknown'),
  brokenConfig('an unknown app', ofSettings({ apps: { signal: {} } }), 'errCfgUnknown'),
  brokenConfig('a switch that is a word', ofSettings({ apps: { zalo: { enabled: 'yes' } } }), 'errCfgSwitch'),
  brokenConfig('a number that is a word', ofSettings({ maxAgeDays: 'soon' }), 'errCfgNumber'),
  brokenConfig('a daily limit of 0', ofSettings({ apps: { zalo: { dailyCap: 0 } } }), 'errCfgCount'),
  brokenConfig('a pause of many years', ofSettings({ apps: { zalo: { minIntervalMs: 1e15 } } }), 'errCfgTooLong'),
  brokenConfig('several Viber accounts at a time', ofSettings({ apps: { viber: { maxParallelAccounts: 2 } } }), 'errCfgViberOne'),
  brokenConfig('apps that are no group', ofSettings({ apps: 3 }), 'errCfgGroup'),
  brokenConfig('a region that is none', ofSettings({ defaultRegion: 'UK' }), 'errCfgRegion'),
  brokenConfig('no data folder', ofSettings({ dataDir: '' }), 'errCfgDataDir'),
  brokenConfig('an unknown theme', ofSettings({ theme: 'pink' }), 'errCfgTheme'),
  { name: 'a settings file that may not be read', on: WALKED, shows: 'errCfgRead', make: () => deny(configFile, 'reading') },
  { name: 'an app folder that is a link', on: WALKED, shows: 'errFolderLink', make: () => (renameSync(appHome, join(dir, 'real')), symlinkSync(join(dir, 'real'), appHome)) },
  {
    name: 'an installation that is running',
    on: WALKED,
    shows: 'errInstalling',
    make: () => (mkdirSync(join(dir, 'lifecycle')), writeFileSync(join(dir, 'lifecycle', LIFECYCLE_BARRIER), JSON.stringify({ pid: process.pid }))),
  },
  {
    name: 'an installation that was cut off',
    on: WALKED,
    shows: 'errInstallBroken',
    make: () => (mkdirSync(join(dir, 'lifecycle')), writeFileSync(join(dir, 'lifecycle', LIFECYCLE_BARRIER), 'x')),
  },
  { name: 'another window that is busy', on: CHANGING, shows: 'lockBusy', make: () => writeFileSync(join(dataDir, 'check.lock'), JSON.stringify({ pid: process.pid })) },
  { name: 'a lock that cannot be read', on: CHANGING, shows: 'errLockStuck', make: () => mkdirSync(join(dataDir, 'check.lock')) },
  { name: 'saved answers that are damaged', on: CHANGING, shows: 'errDbDamaged', make: () => writeFileSync(join(dataDir, 'checker.db'), 'not a database, but long enough to be looked at as one'.repeat(40)) },
  {
    name: 'saved answers of a newer version',
    on: CHANGING,
    shows: 'errDbNewer',
    make: () => {
      const store = Store.open(dataDir);
      store.db.exec('PRAGMA user_version = 99');
      store.close();
    },
  },
  { name: 'a data folder inside the documents', on: CHANGING, shows: 'errFolderLink', make: () => (renameSync(dataDir, join(dir, 'moved')), symlinkSync(join(dir, 'moved'), dataDir)) },
  { name: 'a login that ended', on: ['single'], shows: 'oneWhyAccount', check: () => { throw new AccountBanned('session is not valid any more'); } },
  { name: 'an account that is shut out', on: ['trial'], shows: 'oneWhyAccount', check: () => { throw new AccountBanned('session is not valid any more'); } },
  { name: 'an app that asks to slow down', on: ASKING, shows: 'oneWhyResting', check: () => { throw new RateLimited('too many requests, please wait', 3000); } },
  { name: 'a daily limit that is reached', on: ['trial'], shows: 'oneWhyUsedUp', make: () => writeConfig({ telegram: { dailyCap: 1, batchSize: 1, minIntervalMs: 0, jitterMs: 0 } }) },
  { name: 'an app that answers nothing', on: ASKING, shows: 'oneWhyFailed', check: () => new Map() },
  { name: 'an app that fails', on: ASKING, shows: 'oneWhyResting', check: () => { throw new Error('unexpected response from the server'); } },
  {
    name: 'an app that cannot be started',
    on: ASKING,
    shows: 'oneWhyFailed',
    deps: { loadAdapter: async (app) => { throw new UserError('errAppLoad', [{ app }], { message: `Cannot load the ${app} adapter: missing package` }); } },
  },
];

describe('the menu in Vietnamese', () => {
  it.each(WALKED)('%s: no English on the way through', async (id) => {
    const screen = await visit(id);
    expect(screen.length).toBeGreaterThan(200);
    expectVietnamese(screen);
  });

  it.each(TROUBLES.flatMap((trouble) => trouble.on.map((id) => ({ id, ...trouble }))))('$id, with $name', async ({ id, make, shows, ...given }) => {
    make?.();
    expectVietnamese(await visit(id, given), shows);
  });

  it('trial: files that cannot be used', async () => {
    const saved = (name: string, content: string | Buffer): string => {
      writeFileSync(join(dir, name), content);
      return join(dir, name);
    };
    const template = join(dir, 'mau.csv');
    expectVietnamese(await visit('trial', { answers: ['2', join(dir, 'gone.csv')] }), 'fileNotFound');
    expectVietnamese(await visit('trial', { answers: ['2', saved('empty.csv', '\n\n')] }), 'errListEmpty');
    expectVietnamese(await visit('trial', { answers: ['2', saved('binary.csv', Buffer.from([65, 0, 66, 0, 10]))] }), 'errListFormat');
    expectVietnamese(await visit('trial', { answers: ['2', saved('unclear.csv', 'a;b,c\n1;2,3\n')] }), 'errListFormat');
    expectVietnamese(await visit('trial', { answers: ['2', saved('quotes.csv', 'phone,zalo\n"0901234567,yes\n')] }), 'errListFormat');
    expectVietnamese(await visit('trial', { answers: ['2', saved('none.csv', 'a,b\nx,y\n')] }), 'columnNotFound');
    // The empty file was made, and is gone when the person says that it is filled in.
    const change: Partial<MenuHost> = { openFile: async (path) => (rmSync(path), true) };
    expectVietnamese(await visit('trial', { answers: ['1', template, '1', '2'], change }), 'trialOpened', 'fileNotFound');
    expectVietnamese(await visit('trial', { answers: ['1', join(dir, 'gone', 'mau.csv')] }), 'trialNotSaved');
    mkdirSync(join(dir, 'closed'));
    deny(join(dir, 'closed'), 'changes');
    expectVietnamese(await visit('trial', { answers: ['1', join(dir, 'closed', 'mau.csv')] }), 'trialNotSaved');
  });

  it('trial: a list that disappears before it is asked', async () => {
    expectVietnamese(await visit('trial', { onRun: () => rmSync(list, { force: true }) }), 'trialPeople', 'oneFailedTitle', 'fileNotFound');
  });

  it('trial: the live dashboard, also when Ctrl+C stops it', async () => {
    const check = (numbers: PhoneNumber[]): Map<string, CheckStatus> => {
      process.emit('SIGINT');
      return everybody(numbers);
    };
    const screen = await visit('trial', { check, isRich: true });
    expect(screen).toContain('╭─ ');
    expectVietnamese(screen, 'trialHintStop', 'dashHintPower', 'lookupStopping');
  });

  it('trial: nobody in the list has agreed', async () => {
    const readTrial: NonNullable<MenuHost['data']>['readTrial'] = async () => {
      throw new UserError('consentNobody', []);
    };
    expectVietnamese(await visit('trial', { change: { data: { readTrial } } }), 'consentNobody');
  });

  it('settings: a folder that cannot be written', async () => {
    const refused = (path: string): never => {
      throw Object.assign(new Error(`EACCES: permission denied, open '${path}'`), { code: 'EACCES', path });
    };
    const change: Partial<MenuHost> = { writeConfig: () => refused(configFile), saveTheme: () => refused(configFile) };
    expectVietnamese(await visit('settings', { answers: ['1', '1', 'b', '2', 'b'], change }), 'settingsSaveFailed', 'errNoAccess');
  });

  it('nothing in the catalog itself reads as English, apart from the labels of a web page and the words in a CSV result', () => {
    const labels = ['App title', 'Short name', 'Create application', 'yes, not_found, unknown, skipped, invalid'];
    expect(catalogTexts('vi').flatMap((text) => englishIn(text, labels))).toEqual([]);
  });
});

describe('the detector', () => {
  it.each([
    'Config error: maxAgeDays must be a non-negative number',
    'Lỗi: Another check or login is already running (pid 7, lock /a/b/check.lock).',
    'Chưa lưu được. Lý do: the disk is full',
    '(Chi tiết: database is locked)',
    "EACCES: permission denied, open '/a/b'",
    'fetch failed',
    '│ Không đọc được cấu hình: file not found │',
    'zalo: no usable account left',
    '\u001b[31mtelegram: rate limited, resting until 16:32\u001b[39m',
  ])('finds %j', (text) => {
    expect(englishIn(text)).not.toEqual([]);
  });

  it.each([
    'Mở file /Users/an/this is/not/the/file.json để sửa, rồi chạy phone-app-checker doctor để xem chi tiết.',
    'Excel Workbook (.xlsx) · telegram, whatsapp, zalo · Enter = menu',
    '│ telegram    20     16 │ zalo · line · viber',
    'theo cho hay sai do an trong khi con so nay',
    'Lỗi EACCES, API_ID_INVALID, apps.viber.maxParallelAccounts, --consent-column=2',
  ])('leaves %j alone', (text) => {
    expect(englishIn(text)).toEqual([]);
  });

  it('leaves text of the user alone, where the test names it', () => {
    const own = 'list of the customers who have not paid.xlsx';
    expect(englishIn(`Chạy thử: ${own}`)).not.toEqual([]);
    expect(englishIn(`Chạy thử: ${own}`, [own])).toEqual([]);
  });

  it('finds an English sentence that a screen lets through', async () => {
    const data: MenuHost['data'] = {
      findPerson: async () => {
        throw new Error('the results are being used by something else');
      },
    };
    expect(englishIn(await visit('privacy', { answers: ['1', NUMBER], change: { data } }))).toEqual([expect.stringContaining('the results are being used by something else')]);
  });
});
