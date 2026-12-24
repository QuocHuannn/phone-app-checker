import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginQRCallbackEventType as Qr, ZaloApiError } from 'zca-js';
import { loadAdapter } from '../src/adapters/index.ts';
import type { CliDeps } from '../src/cli.ts';
import { translate, type MessageKey } from '../src/i18n/index.ts';
import { acquireLifecycleExclusive, LIFECYCLE_BARRIER, type LifecycleHold } from '../src/lock.ts';
import { runMenu, SCREENS } from '../src/menu.ts';
import type { MenuContext, MenuHost } from '../src/menu/context.ts';
import type { Nav, ScreenId, ScreenParams } from '../src/menu/nav.ts';
import { PromptCancelled } from '../src/prompt.ts';
import { localDay, Store } from '../src/store.ts';
import { AccountBanned, APPS, RateLimited, type App, type CheckStatus, type PhoneNumber } from '../src/types.ts';
import { UserError } from '../src/user-error.ts';
import { catalogTexts, englishIn } from './helpers/english.ts';
import { scriptedTerminal } from './helpers/menu-io.ts';
import { deny } from './helpers/permissions.ts';
import { realMenu } from './helpers/real-menu.ts';
import { writeTestWorkbook } from './helpers/workbook.ts';

// For the logins with the real adapters: they ask on the terminal of the process, and Zalo's library is a script.
const real = vi.hoisted(() => ({
  answers: [] as string[],
  asked: [] as string[],
  zalo: undefined as undefined | ((onEvent: (event: unknown) => void) => Promise<unknown>),
}));
vi.mock('../src/prompt.ts', async (importOriginal) => {
  const original = await importOriginal<{ askVisible: Ask; askHidden: Ask }>();
  type Ask = (question: string, ...rest: unknown[]) => Promise<string>;
  const ask = (original: Ask): Ask => async (question, ...rest) => {
    if (rest.length > 0) return original(question, ...rest);
    real.asked.push(question);
    return real.answers.shift() ?? '';
  };
  return { ...original, askVisible: ask(original.askVisible), askHidden: ask(original.askHidden) };
});
vi.mock('zca-js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  Zalo: class {
    loginQR = (_options: object, onEvent: (event: unknown) => void) => real.zalo?.(onEvent);
  },
}));

const DAY = 24 * 60 * 60 * 1000;
const NUMBER = '0901234567';

/** Stand for the paths of the trial file and of the customer list. */
const LIST = '<list>';
const CUSTOMERS = '<customers>';

/**
 * What a user types to go through a screen with everything in order. A new screen is one line here: it then also goes
 * through every trouble of `TROUBLES`.
 */
const ROUTES: Record<ScreenId, readonly string[]> = {
  home: ['9', '0'],
  // The consent column with its unclear answers, the phone column, the apps, one sheet only, the place; then the run.
  check: [CUSTOMERS, '5', '1', '3', '2', '2', '1,2', '6', '7', '', '1', 'o', 'f', '0'],
  login: ['3', '', '1', '2', 'b'],
  accounts: ['x1', '2', '0', 'b'],
  single: [NUMBER, '', '2', '2'],
  trial: ['2', LIST, '', '', '1'],
  privacy: ['1', NUMBER, 'y', '1', '2', '1', 'y', '1', 'b'],
  rebuild: [CUSTOMERS, '5', '1', '1', 'o', 'f', '0'],
  history: ['b'],
  guide: ['b'],
  settings: ['1', '1', 'e3', 'x', '80', 'n', 'b', '2', '4', 'y', '4', 'b'],
  language: ['2'],
};
const ALL = Object.keys(ROUTES) as ScreenId[];
/** The screens that read the settings, those that ask the apps, and those that open the saved answers for a change. */
const CONFIGURED = ALL.filter((id) => id !== 'guide' && id !== 'language');
const ASKING: readonly ScreenId[] = ['single', 'trial'];
const CHANGING: readonly ScreenId[] = [...ASKING, 'privacy', 'check'];

let dir: string;
let appHome: string;
let dataDir: string;
let configFile: string;
let list: string;
let customers: string;

const writeConfig = (apps: object = {}, more: object = {}): void =>
  writeFileSync(configFile, JSON.stringify({ configVersion: 3, dataDir: 'data', apps: { telegram: { minIntervalMs: 0, jitterMs: 0 }, zalo: { enabled: true, minIntervalMs: 0, jitterMs: 0 }, whatsapp: { enabled: false }, ...apps }, ...more }));

/** One that is under way during the test. */
let installation: Promise<LifecycleHold> | undefined;

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'pac-walk-')));
  appHome = join(dir, 'app');
  dataDir = join(appHome, 'data');
  configFile = join(appHome, 'checker.config.json');
  list = join(dir, 'known-answers.csv');
  for (const app of ['telegram', 'zalo']) mkdirSync(join(dataDir, 'sessions', app, 'shop'), { recursive: true });
  for (const path of [appHome, dataDir]) chmodSync(path, 0o700);
  writeConfig();
  customers = join(dir, 'khách hàng.xlsx');
  writeTestWorkbook(customers, [
    {
      name: 'Tháng 12',
      rows: [
        ['Tên', 'SĐT', 'SĐT người giới thiệu', 'Đồng ý'],
        ['Lan', '0901234567', '0912000001', 'có'],
        ['Minh', '0912345678', '0912000001', 'để hỏi lại'],
        ['Hoa', '0912345679', null, 'không'],
        ['Hoa', '0912345679', null, 'chắc được'],
        ['Kim', '09012', null, 'có'],
      ],
    },
  ]);
  writeFileSync(list, `phone,telegram,zalo\n${NUMBER},yes,no\n0912345678,no,yes\n0912345679,yes,yes\n`);
  const store = Store.open(dataDir);
  store.saveResults('zalo', new Map<string, CheckStatus>([['+84987654321', 'yes']]), Date.now() - 200 * DAY);
  store.close();
});
afterEach(async () => {
  (await installation)?.release();
  installation = undefined;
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

/** The menu over a terminal that types `answers`, with fake platforms and nothing that would open on this computer. */
function openMenu(typed: readonly string[], { check = everybody, change, deps, onRun, isRich = false }: Visit, langEnv: NodeJS.ProcessEnv = { PHONE_APP_CHECKER_LANG: 'vi' }) {
  const terminal = scriptedTerminal(typed.map((answer) => (answer === LIST ? list : answer === CUSTOMERS ? customers : answer)));
  // Wide enough that no text is broken: a path cut in two would read as words.
  Object.assign(terminal.io.output, { columns: 4000, rows: 100 });
  const say = (text: string): void => void terminal.io.output.write(`${text}\n`);
  const env = { HOME: dir, PHONE_APP_CHECKER_HOME: appHome };
  const opened = async (): Promise<boolean> => true;
  const menu = realMenu(terminal.io, env, 'vi', { cwd: dir, homeDir: dir, openUrl: opened, openFile: opened, revealPath: opened, ...change }, {
    env: { ...env, ...langEnv, ...(isRich ? { TERM: 'xterm-256color' } : {}) },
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
  return { menu, terminal };
}

/** Everything a person saw on one screen in Vietnamese, the dashboard and the lines of the commands included. */
async function visit(id: ScreenId, given: Visit = {}): Promise<string> {
  const { menu, terminal } = openMenu(given.answers ?? ROUTES[id], given);
  try {
    const open = SCREENS[id] as (context: MenuContext, params: ScreenParams[ScreenId]) => Promise<Nav>;
    await open(menu, id === 'login' ? {} : undefined);
  } catch (error) {
    // The typed answers ran out: the person closed the window there.
    if (!(error instanceof PromptCancelled)) throw error;
  }
  return terminal.screen();
}

/** Everything a person saw from the start of the program to its end, through as many screens as `answers` lead to. */
async function journey(answers: readonly string[], given: Omit<Visit, 'answers'> = {}, langEnv?: NodeJS.ProcessEnv): Promise<string> {
  const { menu, terminal } = openMenu(answers, given, langEnv);
  expect(await runMenu(menu.host)).toBe(0);
  expect(terminal.remaining()).toEqual([]);
  const screen = terminal.screen();
  // An answer that nobody asked for means that the journey went another way than its test says.
  expect(flat(screen)).not.toContain(flat(beginning('keyPromptUnknown')));
  return screen;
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
  expect(englishIn(screen, ['known-answers.csv', 'App title', 'Short name', 'Create application'])).toEqual([]);
}

interface Trouble extends Visit {
  name: string;
  on: readonly ScreenId[];
  shows: MessageKey;
  /** Makes the trouble before the screen is opened. */
  make?: () => void;
}

const brokenConfig = (name: string, content: string, shows: MessageKey): Trouble => ({ name, on: CONFIGURED, shows, make: () => writeFileSync(configFile, content) });
const ofSettings = (settings: object): string => JSON.stringify({ configVersion: 3, ...settings });

/** On Windows an installation that was cut off is no obstacle (see src/lock.ts). */
const CUT_OFF: readonly Trouble[] =
  process.platform === 'win32'
    ? []
    : [
        {
          name: 'an installation that was cut off',
          on: CONFIGURED,
          shows: 'errInstallBroken',
          make: () => (mkdirSync(join(dir, 'lifecycle')), writeFileSync(join(dir, 'lifecycle', LIFECYCLE_BARRIER), 'x')),
        },
      ];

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
  { name: 'a settings file that may not be read', on: CONFIGURED, shows: 'errCfgRead', make: () => deny(configFile, 'reading') },
  { name: 'an app folder that is a link', on: CONFIGURED, shows: 'errFolderLink', make: () => (renameSync(appHome, join(dir, 'real')), symlinkSync(join(dir, 'real'), appHome)) },
  {
    name: 'an installation that is running',
    on: CONFIGURED,
    shows: 'errInstalling',
    make: () => void (installation = acquireLifecycleExclusive(join(dir, 'lifecycle'))),
  },
  ...CUT_OFF,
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
  it.each(ALL)('%s: no English on the way through', async (id) => {
    const screen = await visit(id);
    expect(screen.length).toBeGreaterThan(150);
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
    expectVietnamese(screen, 'trialHintStop', 'dashHintPower', 'lookupStopping', 'dashStoppingLimit');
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

describe('whole journeys in Vietnamese', () => {
  /** To the plan of the customer list from the main menu. */
  const PLAN = ['1', CUSTOMERS, '5', '1'];
  const banned = (app: App): never => {
    throw new AccountBanned(app === 'zalo' ? translate('vi', 'zaloErrSession', { account: 'shop', reason: '-216' }) : translate('vi', 'telegramErrBanned'));
  };

  it('the first start: the language, the welcome, the guide, the menu without an account', async () => {
    rmSync(dataDir, { recursive: true });
    const screen = await journey(['2', '2', 'b', '1', '1', 'b', '0'], {}, { LANG: 'vi_VN.UTF-8' });
    expectVietnamese(screen, 'welcomeTitle', 'guideTitle', 'homeNoAccount', 'checkNoAccounts', 'loginPickApp');
  });

  it('a plan with two phone columns and unclear answers, finished; then the saved result, made again', async () => {
    const screen = await journey([...PLAN, '1', '0', '4', '1', 'o', 'l', 'r', '1', '1', '0', 'b', '0']);
    expectVietnamese(screen, 'planOtherPhones', 'agreeTitle', 'unclearTitle', 'planUnclear', 'closeTitleDone', 'savedIntro', 'savedNumbers', 'remakeTitle', 'remakeLeftOut', 'closeTitleRebuilt');
  });

  it("today's limit, then the job goes on from the main menu and from the saved results", async () => {
    const small = { dailyCap: 1, batchSize: 1, minIntervalMs: 0, jitterMs: 0 };
    writeConfig({ telegram: small, zalo: { enabled: true, ...small } });
    const screen = await journey([...PLAN, '1', '0', 'c', '', 'b', '4', '1', 'c', '', 'b', '0']);
    expectVietnamese(screen, 'planLate', 'planStartToday', 'planStartWait', 'closeTitleToday', 'closeWhyCap', 'closeNextLater', 'planTitleJob', 'planOffResting', 'savedContinue');
  });

  it('apps that ask to slow down: what rests, and ending a rest early', async () => {
    const screen = await journey([...PLAN, '1', '0', '3', 'r1', '2', 'b', '0'], { check: () => { throw new RateLimited(translate('vi', 'whatsappErrThrottled'), 3000); } });
    expectVietnamese(screen, 'closeTitlePartly', 'closeWhyRestingUntil', 'acctRestWhy', 'acctRestRisk', 'acctRestEnded');
    // The command that ends the rest has nothing to say besides the message of the list.
    expect(screen).not.toContain('cooldown');
  });

  it('accounts that are shut out: the closing screen leads to them, and to a removal', async () => {
    const screen = await journey([...PLAN, '1', '3', 'x1', '2', '0', 'b', '0'], { check: (_numbers, app) => banned(app) });
    expectVietnamese(screen, 'closeWhyBlocked', 'closeNextAccounts', 'closeHandleAccount', 'acctStateBlocked', 'acctStateSignedOut', 'acctRemoveCounted', 'acctUnlinkAsk');
  });

  it('nothing could be asked, because no app can be started', async () => {
    const loadBroken: CliDeps['loadAdapter'] = async (app) => { throw new UserError('errAppLoad', [{ app }], { message: `Cannot load the ${app} adapter: missing package` }); };
    expectVietnamese(await journey([...PLAN, '1', '0', '0'], { deps: { loadAdapter: loadBroken } }), 'closeTitleNothing', 'closeWhyNoConnection');
  });

  it('Ctrl+C stops the check, which goes on at once', async () => {
    let stops = 0;
    writeConfig({ telegram: { batchSize: 1, minIntervalMs: 0, jitterMs: 0 } });
    const check = (numbers: PhoneNumber[]): Map<string, CheckStatus> => {
      if (stops++ === 0) process.emit('SIGINT');
      return everybody(numbers);
    };
    const screen = await journey([...PLAN, '1', 'c', '', '1', '0', '0'], { check });
    expectVietnamese(screen, 'closeTitleStopped', 'closeWhyStopped', 'closeContinueNow', 'planJobSince', 'closeTitleDone');
  });

  it('the live dashboard of a check', async () => {
    const screen = await journey([...PLAN, '1', '0', '0'], { isRich: true });
    expect(screen).toContain('╭─ ');
    expectVietnamese(screen, 'dashHintPower', 'closeTitleDone');
  });

  it.each<[string, () => void, readonly MessageKey[]]>([
    ['was changed', () => writeFileSync(list, `phone,telegram,zalo\n${NUMBER},yes,no\n0912345670,no,yes\n`), ['homeJobChanged', 'planJobChanged']],
    ['is gone', () => rmSync(list), ['homeJobMissing', 'planJobGone']],
    ['lost its phone column', () => writeFileSync(list, 'name,note\nLan,x\nMinh,y\n'), ['columnEmpty']],
  ])('a job whose list %s', async (_what, spoil, shows) => {
    const small = { dailyCap: 1, batchSize: 1, minIntervalMs: 0, jitterMs: 0 };
    writeConfig({ telegram: small, zalo: { enabled: true, ...small } });
    await journey(['1', LIST, '1', '0', '0']);
    spoil();
    const { menu, terminal } = openMenu(['c', 'b', '4', '1', 'c'], {});
    await runMenu(menu.host);
    expectVietnamese(terminal.screen(), ...shows);
  });

  it('a list that cannot be read, and a result that cannot be saved', async () => {
    const closed = join(dir, 'closed');
    mkdirSync(closed);
    deny(closed, 'changes');
    writeFileSync(join(dir, 'khách hàng-ket-qua.xlsx'), 'something else');
    writeFileSync(join(dir, 'broken.xlsx'), Buffer.from('PK\u0003\u0004 no workbook'));
    const screen = await journey(['1', join(dir, 'gone.xlsx'), join(dir, 'broken.xlsx'), dir, CUSTOMERS, '5', '1', '7', join(closed, 'x.xlsx'), customers, join(dir, 'new', 'x'), '', '7', 'x', '1', '0', '0']);
    expectVietnamese(screen, 'fileNotFound', 'reportFolderReadOnly', 'reportIsInput', 'reportFolderMissing', 'closeTitleDone');
  });

  it('a result file of somebody else is asked about', async () => {
    writeFileSync(join(dir, 'khách hàng-ket-qua.xlsx'), 'something else');
    expectVietnamese(await journey([...PLAN, '1', '3', 'y', '0', '0']), 'placeForeign', 'placeReplaceAsk', 'closeTitleDone');
  });

  it('accounts in every state', async () => {
    const reasons: [App, string, string][] = [
      ['telegram', 'signed-out', translate('vi', 'telegramErrSession', { account: 'signed-out', code: 'AUTH_KEY_UNREGISTERED' })],
      ['telegram', 'limited', translate('en', 'telegramErrLimited', { code: 'PEER_FLOOD' })],
      ['whatsapp', 'blocked', translate('en', 'whatsappErrForbidden')],
      ['whatsapp', 'taken', translate('vi', 'whatsappErrReplaced', { account: 'taken' })],
      ['line', 'outdated', translate('en', 'lineErrOutdated', { reason: 'APP_UPGRADE_REQUIRED' })],
      ['threema', 'no-credit', translate('en', 'threemaErrNoCredits')],
      ['matrix', 'new-terms', translate('ko', 'matrixErrTerms', { account: 'new-terms' })],
      ['zalo', 'unknown', 'code 42'],
    ];
    const now = Date.now();
    const store = Store.open(dataDir);
    const save = (app: App, name: string, state: object): void => {
      mkdirSync(join(dataDir, 'sessions', app, name), { recursive: true });
      store.saveAccount({ ...store.getAccount(app, name), day: localDay(now), ...state });
    };
    for (const [app, name, disabledReason] of reasons) save(app, name, { disabledReason });
    save('telegram', 'resting', { cooldownUntil: now + 5 * 60 * 60 * 1000 });
    save('telegram', 'used-up', { usedToday: 200 });
    store.saveAccount({ ...store.getAccount('viber', 'no-login'), day: localDay(now), usedToday: 1 });
    store.close();
    const screen = await journey(['3', 'b', '0']);
    expectVietnamese(screen, 'acctStateSignedOut', 'acctStateBlocked', 'acctStateLimited', 'acctStateTaken', 'acctStateOutdated', 'acctStateNoCredit', 'acctStateNewTerms', 'acctWhyUnknown', 'acctRestWhy', 'acctUsedUp', 'acctRoomToday');
  });

  /** What each app asks for after its name, up to the login itself. */
  const HASH = '0123456789abcdef0123456789abcdef';
  const FIRST_STEPS: Record<App, { answers: readonly string[]; shows: MessageKey[] }> = {
    telegram: { answers: [HASH, '12345', '12345', HASH, '2'], shows: ['telegramIntro', 'telegramApiIdLooksLikeHash', 'telegramApiHashLooksLikeId', 'tgCodesTaken', 'telegramMethodIntro'] },
    whatsapp: { answers: ['1', '12', '0901234567'], shows: ['whatsappMethodIntro', 'whatsappPhoneInvalid'] },
    zalo: { answers: [], shows: ['acctNeedPhone'] },
    viber: { answers: [], shows: ['hintViber'] },
    line: { answers: [], shows: ['hintLine'] },
    threema: { answers: [], shows: ['hintThreema'] },
    matrix: { answers: [], shows: ['hintMatrix'] },
  };
  const toLogin = (app: App): string[] => ['3', 'n', String(APPS.indexOf(app) + 1), '', ...FIRST_STEPS[app].answers];

  it.each(APPS)('login of %s: every question, and the end', async (app) => {
    const login = async (): Promise<void> => {};
    const given: Visit = { deps: { loadAdapter: async (name) => ({ app: name, login, open: async () => { throw new Error('not opened'); } }) } };
    expectVietnamese(await journey([...toLogin(app), '0', 'b', '0'], given), 'acctNameHelp', 'acctDoneTitle', ...FIRST_STEPS[app].shows);
  });

  it.each<[App, MessageKey, object]>([
    ['telegram', 'telegramErrFlood', { wait: '2 giờ' }],
    ['whatsapp', 'whatsappErrLoginTimeout', { account: 'wa1' }],
    ['zalo', 'zaloErrTimeout', { seconds: 60 }],
    ['line', 'lineErrNoScan', {}],
    ['threema', 'threemaErrRejected', {}],
    ['matrix', 'matrixErrCredentials', { server: 'https://matrix.org' }],
  ])('login of %s that fails, tried again', async (app, key, params) => {
    const said = (translate as (lang: 'vi', key: MessageKey, params: object) => string)('vi', key, params);
    const login = async (): Promise<void> => { throw new Error(said); };
    const given: Visit = { deps: { loadAdapter: async (name) => ({ app: name, login, open: async () => { throw new Error('not opened'); } }) } };
    // The second time only the way in and what it needs are asked.
    const again = app === 'telegram' ? ['2'] : app === 'whatsapp' ? ['1', '0901234567'] : [];
    expectVietnamese(await journey([...toLogin(app), '1', ...again, '0', 'b', '0'], given), 'acctFailTitle', 'acctFailNothing', key);
  });

  it('login of viber without the Android tools', async () => {
    writeConfig({ viber: { options: { adbPath: join(dir, 'no-adb') } } });
    expectVietnamese(await journey([...toLogin('viber'), '0', 'b', '0'], { deps: { loadAdapter } }), 'acctFailTitle', 'acctFailNothing');
  });
});

describe('logins with the real adapters, in Vietnamese', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    real.answers = [];
    real.asked = [];
  });

  /** Log in from the accounts screen. The whole screen, the questions of the adapter included. */
  async function logIn(app: App, { answers = [], name = '' }: { answers?: string[]; name?: string } = {}): Promise<string> {
    real.answers = [...answers];
    const taken = existsSync(join(dataDir, 'sessions', app, name === '' ? '-' : name));
    const screen = await journey(['3', 'n', String(APPS.indexOf(app) + 1), name, ...(taken ? ['y'] : []), '0', 'b', '0'], { deps: { loadAdapter } });
    expect(real.answers).toEqual([]);
    return `${screen}\n\n${real.asked.join('\n\n')}`;
  }
  /** The login failed with `key`, in Vietnamese, and what it says ends in something to do. */
  function expectNextStep(screen: string, ...keys: MessageKey[]): void {
    expectVietnamese(screen, 'acctFailTitle', 'acctFailNothing', ...keys);
    const [, after = ''] = flat(screen).split(flat(beginning('acctFailTitle')));
    expect(after.split(flat(translate('vi', 'acctFailNothing')))[0]).toMatch(/[Hh]ãy /);
  }
  const refused = (code: string): Error => Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('something went wrong there'), { code }) });

  describe('matrix', () => {
    const TERMS = { policies: { terms: { version: '1', en: { name: 'Terms', url: 'https://vector.im/terms.html' } } } };
    const GOOD: Record<string, [status: number, body: object]> = {
      'POST /login': [200, { access_token: 'a', user_id: '@an:matrix.org' }],
      'POST /request_token': [200, {}],
      'POST /register': [200, { token: 't' }],
      'GET /hash_details': [200, { algorithms: ['sha256'], lookup_pepper: 'p' }],
      'POST /logout': [200, {}],
    };
    const WANTS_TERMS = { 'GET /hash_details': [403, { errcode: 'M_TERMS_NOT_SIGNED', error: 'please accept the terms' }] } as const;
    const serve = (change: Record<string, readonly [number, object] | Error>): void => {
      vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
        const answer = { ...GOOD, ...change }[`${init?.method} /${new URL(url).pathname.split('/').at(-1)}`];
        if (answer === undefined) throw new Error(`nobody answers ${url}`);
        if (answer instanceof Error) throw answer;
        return Response.json(answer[1], { status: answer[0] });
      });
    };
    const WHO = ['', 'an', 'mat-khau'];
    const no = [500, { errcode: 'M_UNKNOWN', error: 'the server has a problem' }] as const;

    it.each<[string, Parameters<typeof serve>[0], string[], MessageKey[]]>([
      ['an address that is none', {}, ['http://a', 'http://b', 'http://c'], ['matrixHomeserverInvalid']],
      ['no password', {}, ['', 'an', ''], ['matrixErrNoInput']],
      ['a wrong password', { 'POST /login': [403, {}] }, WHO, ['matrixErrCredentials']],
      ['too many attempts', { 'POST /login': [429, {}] }, WHO, ['matrixErrTooMany']],
      ['a server in trouble', { 'POST /login': no }, WHO, ['matrixErrLogin']],
      ['no connection', { 'POST /login': refused('ENOTFOUND') }, WHO, ['matrixErrNetwork']],
      ['no connection, for a reason without a code', { 'POST /login': new TypeError('fetch failed') }, WHO, ['matrixErrNetwork', 'errNoDetails']],
      ['a server that is silent', { 'POST /login': new DOMException('The operation was aborted due to timeout', 'TimeoutError') }, WHO, ['matrixErrNetwork']],
      ['no OpenID token', { 'POST /request_token': no }, WHO, ['matrixErrLogin', 'matrixWhyNoOpenId']],
      ['an OpenID token that is refused', { 'POST /register': no }, WHO, ['matrixErrIdentity', 'matrixWhyOpenIdRefused']],
      ['no way to ask for numbers', { 'GET /hash_details': no }, WHO, ['matrixErrIdentity', 'matrixWhyNoHashDetails']],
      ['another way to ask for numbers', { 'GET /hash_details': [200, { algorithms: ['none'] }] }, WHO, ['matrixErrIdentity', 'matrixWhyNoSha256']],
      ['terms that are not shown', { ...WANTS_TERMS, 'GET /terms': [200, {}] }, WHO, ['matrixErrIdentity', 'matrixWhyNoTerms']],
      ['terms that the person declines', { ...WANTS_TERMS, 'GET /terms': [200, TERMS] }, [...WHO, 'k'], ['matrixTermsIntro', 'matrixTermsPrompt', 'matrixTermsDeclined']],
      ['terms that cannot be accepted', { ...WANTS_TERMS, 'GET /terms': [200, TERMS], 'POST /terms': no }, [...WHO, 'c'], ['matrixErrIdentity', 'matrixWhyTermsRefused']],
    ])('%s', async (_what, change, answers, keys) => {
      serve(change);
      expectNextStep(await logIn('matrix', { answers }), ...keys);
    });

    it('that works', async () => {
      serve({});
      expectVietnamese(await logIn('matrix', { answers: WHO }), 'matrixHomeserverPrompt', 'matrixUserPrompt', 'matrixPasswordPrompt', 'acctDoneTitle');
    });
  });

  describe('zalo', () => {
    const actions = { abort() {}, retry() {}, saveToFile: async (path: string) => writeFileSync(path, 'png') };
    /** A picture that cannot be read, so the file is offered. */
    const picture = { type: Qr.QRCodeGenerated, data: { image: 'bm8=' }, actions };
    const login = { type: Qr.GotLoginInfo, data: { cookie: [], imei: 'i', userAgent: 'u' } };
    const shown = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));

    it.each<[string, NonNullable<typeof real.zalo>, MessageKey]>([
      ['declined on the phone', async (on) => (on({ type: Qr.QRCodeDeclined, actions }), Promise.reject(new Error('aborted by the user'))), 'zaloQrDeclined'],
      ['a code that nobody scans', async (on) => ([1, 2, 3, 4].forEach(() => on({ type: Qr.QRCodeExpired, actions })), Promise.reject(new Error('aborted by the user'))), 'zaloQrGaveUp'],
      ['a picture that cannot be saved', (on) => new Promise((_, reject) => on({ ...picture, actions: { ...actions, saveToFile: async () => { throw new Error('the disk is full'); }, abort: () => reject(new Error('aborted by the user')) } })), 'zaloQrNotSaved'],
      ['no connection', () => Promise.reject(refused('ENOTFOUND')), 'errNetwork'],
      ['a server that is silent', () => Promise.reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError')), 'zaloErrTimeout'],
      ['a refusal in English', () => Promise.reject(new ZaloApiError('Cannot get session, login failed')), 'zaloErrLogin'],
      ['a refusal with an HTTP status', () => Promise.reject(new ZaloApiError('Request failed with status code 500')), 'zaloErrLogin'],
      ['a refusal with a number', () => Promise.reject(new ZaloApiError('The login is not allowed here', -216)), 'zaloErrLogin'],
      ['too many requests', () => Promise.reject(new ZaloApiError('Request failed with status code 429')), 'zaloErrThrottled'],
      ['no login data', async () => ({}), 'errLoginUnfinished'],
    ])('%s', async (_what, script, key) => {
      real.zalo = script;
      expectNextStep(await logIn('zalo'), key);
    });

    it('that works, with the picture as a file', async () => {
      real.zalo = async (on) => {
        on(picture);
        await shown();
        on({ type: Qr.QRCodeScanned, data: {}, actions });
        on(login);
      };
      expectVietnamese(await logIn('zalo'), 'zaloQrTitle', 'zaloQrSteps', 'zaloQrFile', 'zaloQrScanned', 'acctDoneTitle');
    });
  });

  it('threema without a connection', async () => {
    vi.stubGlobal('fetch', async () => { throw refused('ECONNREFUSED'); });
    expectNextStep(await logIn('threema', { answers: ['*ABCDEFG', 'x'] }), 'threemaErrNetwork');
  });

  describe.skipIf(process.platform === 'win32')('viber', () => {
    const QUERIES = { registeredQuery: 'SELECT number FROM people WHERE viber = 1', syncedQuery: 'SELECT number FROM people', authQuery: 'SELECT 1 FROM account' };
    const databases = (): string => join(dir, 'phone', 'databases');

    /** An `adb` that serves a folder of this computer as the phone. `at`: what it answers to the commands that match, instead. */
    function phone(at: Record<string, string> = {}, options: object = {}, isLoggedIn = true): void {
      mkdirSync(databases(), { recursive: true });
      const db = new DatabaseSync(join(databases(), 'viber_data'));
      db.exec(`CREATE TABLE people (number TEXT, viber INTEGER); CREATE TABLE account (id INTEGER); INSERT INTO people VALUES ('84901234567', 1), ('84912345678', 0)${isLoggedIn ? '; INSERT INTO account VALUES (1)' : ''}`);
      db.close();
      const adb = join(dir, 'adb');
      const cases = Object.entries({
        devices: "printf 'List of devices attached\\nemu\\tdevice\\n'",
        "*'id -u'*": 'echo 0',
        "*'pm path'*": 'echo package:/base.apk',
        '*dumpsys*': 'echo versionName=25.1.0',
        ...at,
      });
      writeFileSync(
        adb,
        `#!/bin/sh
case "$*" in
${cases.map(([pattern, answer]) => `  ${pattern}) ${answer}; exit ;;`).join('\n')}
esac
export COPYFILE_DISABLE=1
sh -c "$(printf '%s' "$4" | sed 's#/data/data/com.viber.voip#${join(dir, 'phone')}#g')"
`,
        { mode: 0o700 },
      );
      writeConfig({ viber: { options: { adbPath: adb, ...QUERIES, ...options } } });
    }
    const fail = (text: string): string => `echo '${text}' >&2; exit 1`;

    it.each<[string, Parameters<typeof phone>, MessageKey]>([
      ['no phone', [{ devices: "echo 'List of devices attached'" }], 'errPhoneMissing'],
      ['a phone that was not allowed', [{ devices: "printf 'List of devices attached\\nemu\\tunauthorized\\n'" }], 'errPhoneMissing'],
      ['several phones', [{ devices: "printf 'List of devices attached\\na\\tdevice\\nb\\tdevice\\n'" }], 'errPhoneSeveral'],
      ['a phone that drops off', [{ "*'pm path'*": fail('error: device offline') }], 'errPhoneMissing'],
      ['a phone without Viber', [{ "*'pm path'*": 'true' }], 'errViberSetup'],
      ['a phone without root', [{ "*'id -u'*": 'echo 2000', '*root': fail('adbd cannot run as root in production builds'), '*wait-for-device': 'true' }], 'errViberSetup'],
      ['a query that is missing', [{}, { authQuery: '' }], 'errViberSetup'],
      ['a query that does not fit this version', [{}, { syncedQuery: 'SELECT nothing FROM nowhere' }], 'errViberSetup'],
      ['a database that is not there', [{}, { dbPath: '/data/data/com.viber.voip/databases/gone' }], 'errViberSetup'],
      ['a query that breaks on what it finds', [{}, { registeredQuery: "SELECT abs(-9223372036854775807 - 1) AS number FROM people" }], 'errViberSetup'],
      ['a Viber that is not logged in', [{}, {}, false], 'errViberInactive'],
    ])('%s', async (_what, given, key) => {
      phone(...given);
      expectNextStep(await logIn('viber'), key);
    });

    it('that works, and again after Viber was updated and its database moved', async () => {
      phone();
      expectVietnamese(await logIn('viber', { name: 'vb' }), 'viberReady', 'acctDoneTitle');
      const saved = join(dataDir, 'sessions', 'viber', 'vb', 'viber-device.json');
      writeFileSync(saved, JSON.stringify({ serial: 'emu', dbPath: '/data/data/com.viber.voip/databases/old', versionName: '24.0' }));
      expectVietnamese(await logIn('viber', { name: 'vb' }), 'viberVersionChanged', 'viberDbChanged', 'viberReady', 'acctDoneTitle');
      writeFileSync(saved, '{ cut off');
      expectNextStep(await logIn('viber', { name: 'vb' }), 'errViberSetup');
    });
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
