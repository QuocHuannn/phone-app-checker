import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate as tick } from 'node:timers/promises';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.ts';
import { saveTelegramCredentials } from '../src/config-write.ts';
import { CATALOGS, LANGS, translate, translator, type Lang } from '../src/i18n/index.ts';
import { accountsPanel, accountsScreen, explainReason, removalPanel, removedPanel, restPanel } from '../src/menu/accounts.ts';
import type { CommandResult, LoginRun, MenuContext, MenuHost } from '../src/menu/context.ts';
import { hostData, type AccountView } from '../src/menu/data.ts';
import { appsPanel, donePanel, failedPanel, freeName, leftPanel, loginScreen, methodPanel, qrRoomPanel, refusedPanel } from '../src/menu/login.ts';
import { go, type Nav, type Target } from '../src/menu/nav.ts';
import { panelLines, type Panel, type PanelView } from '../src/menu/widgets.ts';
import { withoutCommands } from '../src/menu/wording.ts';
import { TELEGRAM_APPS_URL } from '../src/open-url.ts';
import { PromptCancelled, type PromptIo } from '../src/prompt.ts';
import { localDay, Store, type AccountState } from '../src/store.ts';
import type { App } from '../src/types.ts';
import { createUi, displayWidth, PLAIN_UI, stripAnsi, type Ui } from '../src/ui.ts';
import { fakeTty } from './helpers/fake-tty.ts';
import { scriptedTerminal } from './helpers/menu-io.ts';
import { expectMode } from './helpers/modes.ts';

const HOUR = 60 * 60 * 1000;
const NOW = new Date(2026, 11, 24, 10, 2).getTime();
const HASH = '0123456789abcdef0123456789abcdef';
const RICH_ENV = { TERM: 'xterm-256color' };
const viTr = translator('vi');

const window = (columns: number, rows: number): Ui => createUi({ isTTY: true, columns, rows }, RICH_ENV);
const textOf = <V>(panel: Panel<V>, ui: Ui, view?: PanelView<V>, tr = viTr): string[] => panelLines(panel, ui, tr, view).map(stripAnsi);
/** As one text, without the frame, so that a wrapped sentence is found. */
const flat = (lines: readonly string[]): string => lines.map((line) => line.replace(/^│ ?/, '')).join(' ').replace(/\s+/g, ' ');

const account = (app: App, name: string, more: Partial<AccountView> = {}): AccountView => ({
  app,
  name,
  state: 'ready',
  reason: undefined,
  restEndsAt: undefined,
  usedToday: 10,
  dailyCap: 200,
  roomToday: 190,
  usageResetsAt: new Date(2026, 11, 25).getTime(),
  avgBatchMs: null,
  lastBatchMs: null,
  ...more,
});

const ACCOUNTS: AccountView[] = [
  account('telegram', 'tg1'),
  account('whatsapp', 'wa1', { state: 'resting', restEndsAt: NOW + 6.5 * HOUR, usedToday: 20, dailyCap: 300 }),
  account('zalo', 'zalo1', { state: 'disabled', reason: translate('en', 'zaloErrSession', { account: 'zalo1', reason: 'E401' }), dailyCap: 30 }),
  account('zalo', 'zalo2', { usedToday: 30, dailyCap: 30, roomToday: 0 }),
  account('line', 'line1', { state: 'no_session', usedToday: 0, dailyCap: 100 }),
];

describe('explainReason', () => {
  const name = { account: 'tg-1' };
  it.each(LANGS)('knows every recorded reason written in %s, and what the app itself said', (lang) => {
    const of = translator(lang);
    expect(explainReason('telegram', of('telegramErrSession', { ...name, code: 'AUTH_KEY_UNREGISTERED' }))).toEqual({ trouble: 'signedOut', said: 'AUTH_KEY_UNREGISTERED' });
    expect(explainReason('telegram', of('telegramErrLimited', { code: 'PEER_FLOOD' }))).toEqual({ trouble: 'limited', said: 'PEER_FLOOD' });
    expect(explainReason('telegram', of('telegramErrBanned'))).toEqual({ trouble: 'blocked' });
    expect(explainReason('whatsapp', of('whatsappErrLoggedOut', name))).toEqual({ trouble: 'signedOut', said: '401' });
    expect(explainReason('whatsapp', of('whatsappErrForbidden'))).toEqual({ trouble: 'blocked', said: '403' });
    expect(explainReason('whatsapp', of('whatsappErrReplaced', name))).toEqual({ trouble: 'taken', said: '440' });
    expect(explainReason('zalo', of('zaloErrSession', { ...name, reason: 'Đăng nhập (1) thất bại?' }))).toEqual({ trouble: 'signedOut', said: 'Đăng nhập (1) thất bại?' });
    expect(explainReason('line', of('lineErrOutdated', { reason: 'NOT_SUPPORT' }))).toEqual({ trouble: 'outdated', said: 'NOT_SUPPORT' });
    expect(explainReason('threema', of('threemaErrNoCredits'))).toEqual({ trouble: 'noCredit', said: '402' });
    expect(explainReason('matrix', of('matrixErrTerms', name))).toEqual({ trouble: 'newTerms' });
  });

  it('passes on what nobody knows, without a command to type', () => {
    expect(explainReason('zalo', 'Zalo said no. Log in again: login zalo --account shop')).toEqual({ trouble: 'unknown', said: 'Zalo said no. Log in again.' });
    expect(explainReason('telegram', 'USER_DEACTIVATED_BAN')).toEqual({ trouble: 'unknown', said: 'USER_DEACTIVATED_BAN' });
    expect(explainReason('viber', 'Viber database is gone')).toEqual({ trouble: 'signedOut', said: 'Viber database is gone' });
  });
});

describe('a message without the commands in it', () => {
  it('has none left in anything an app can answer to a login, in any language', () => {
    const args = new Proxy({}, { get: () => 'x1' });
    for (const lang of LANGS) {
      const messages = Object.entries(CATALOGS[lang]).filter(([key]) => /^(telegram|whatsapp|zalo|line|viber|threema|matrix)/.test(key) && key !== 'whatsappErrPhoneMissing');
      expect(messages.length).toBeGreaterThan(100);
      for (const [key, message] of messages) {
        const whole = typeof message === 'string' ? message : (message as (values: object) => string)(args);
        const said = withoutCommands(whole);
        expect(said, `${lang} ${key}`).not.toMatch(/--[a-z]|: login |phone-app-checker (login|doctor)/);
        // What stays is still a sentence, and a message without a command is untouched.
        expect(said, `${lang} ${key}`).not.toMatch(/\(\s*\)| \.$|\.\.$| {2}\S*$/);
        if (!/--[a-z]/.test(whole)) expect(said).toBe(whole);
      }
    }
  });

  it('reads naturally', () => {
    expect(withoutCommands(translate('vi', 'whatsappQrFailedHint'))).toBe('Mã QR không được? Hãy đăng nhập lại và chọn liên kết bằng số điện thoại.');
    expect(withoutCommands(translate('vi', 'telegramErrSession', { account: 'tg1', code: 'X' }))).toBe('Telegram đã kết thúc phiên đăng nhập này (X). Hãy đăng nhập lại.');
    expect(withoutCommands(translate('zh', 'telegramErrSession', { account: 'tg1', code: 'X' }))).toBe('Telegram 已结束此次登录 (X)。请重新登录。');
  });
});

describe('the accounts table', () => {
  it('80x24: one row per account with its state in words, and below it the reason and what to do', () => {
    const ui = window(80, 24);
    const lines = textOf(accountsPanel(ACCOUNTS, ui, viTr, NOW), ui, { focus: 2 });
    expect(lines).toEqual([
      `╭─ Tài khoản ${'─'.repeat(66)}`,
      '│   ỨNG DỤNG   TÊN     HÔM NAY   TRẠNG THÁI',
      '│   telegram   tg1      10/200   ✔ sẵn sàng',
      '│   whatsapp   wa1      20/300   ◷ nghỉ đến 16:32 (còn 6 giờ 30 phút)',
      '│ ❯ zalo       zalo1     10/30   ✖ đã bị đăng xuất',
      '│   zalo       zalo2     30/30   ◷ hết hạn mức, mai tiếp',
      '│   line       line1     0/100   ✖ mất đăng nhập',
      '│',
      '│ Zalo đã đăng xuất tài khoản này.',
      '│ Mở Zalo trên điện thoại để xem lý do. Nếu tài khoản vẫn dùng được, hãy đăng',
      '│ nhập lại; nếu không, hãy gỡ nó ở đây.',
      '│ App báo: E401',
      `╰${'─'.repeat(78)}`,
      '  n Thêm tài khoản',
      '↑↓ di chuyển · Enter đăng nhập lại · x gỡ · Esc hoặc b quay lại',
    ]);
  });

  it('says until when an account waits while the clock shows a day before the one it counts, not that it is ready or used up', () => {
    const ui = window(80, 24);
    const waiting = account('telegram', 'tg1', { usedToday: 3, roomToday: 0 });
    const text = flat(textOf(accountsPanel([waiting], ui, viTr, NOW), ui, { focus: 0 }));
    expect(text).toContain('◷ đợi đến 25/12 00:00 (còn 13 giờ 58 phút)');
    expect(text).toContain('Đồng hồ máy này đang chỉ một ngày sớm hơn');
    expect(text).not.toMatch(/sẵn sàng|hết hạn mức, mai tiếp/);
    // A rest that ends later still says so.
    const resting = { ...waiting, state: 'resting' as const, restEndsAt: NOW + 30 * HOUR };
    expect(flat(textOf(accountsPanel([resting], ui, viTr, NOW), ui, { focus: 0 }))).toContain('nghỉ đến');
  });

  it('offers to end a rest only where there is one', () => {
    const ui = window(80, 24);
    const hints = ACCOUNTS.map((_, focus) => textOf(accountsPanel(ACCOUNTS, ui, viTr, NOW), ui, { focus }).at(-1));
    expect(hints.map((hint) => hint?.includes('r dùng lại sớm'))).toEqual([false, true, false, false, false]);
    expect(hints.every((hint) => hint?.includes('x gỡ'))).toBe(true);
  });

  it('60x18: keeps the whole table and the next step of every account on screen', () => {
    const ui = window(60, 18);
    ACCOUNTS.forEach((_, focus) => {
      const text = flat(textOf(accountsPanel(ACCOUNTS, ui, viTr, NOW), ui, { focus }));
      expect(text).not.toContain('…');
      for (const { name } of ACCOUNTS) expect(text).toContain(name);
    });
  });

  it('the plain tier has the same facts, with what to type for each account', () => {
    const text = flat(panelLines(accountsPanel(ACCOUNTS, PLAIN_UI, viTr, NOW), PLAIN_UI, viTr));
    expect(text).toContain('2. whatsapp wa1 20/300 ~ nghỉ đến 16:32 (còn 6 giờ 30 phút) App đã yêu cầu tài khoản này chậm lại');
    expect(text).toContain('2 = đăng nhập lại x2 = gỡ r2 = dùng lại sớm');
    expect(text).toContain('Đã dùng hết hạn mức hôm nay. Tra tiếp được từ 25/12 00:00.');
    expect(text).toContain('Thông tin đăng nhập của tài khoản này không còn trên máy. Đăng nhập lại để dùng tiếp, hoặc gỡ nếu không cần nữa.');
    expect(text).toContain('n. Thêm tài khoản');
  });

  it('does not send people to a phone for an account that does not live on one', () => {
    const panel = accountsPanel([account('threema', 't1', { state: 'disabled', reason: translate('vi', 'threemaErrSession', { account: 't1' }) })], PLAIN_UI, viTr, NOW);
    const text = flat(panelLines(panel, PLAIN_UI, viTr));
    expect(text).toContain(viTr('acctNextLogin'));
    expect(text).not.toContain('điện thoại');
  });
});

describe('every panel of the accounts and the login', () => {
  const need = { columns: 68, rows: 39, fits: false };
  const panels = (ui: Ui, tr = viTr): Panel<unknown>[] => [
    accountsPanel(ACCOUNTS, ui, tr, NOW, 'x'),
    removalPanel(ACCOUNTS[2] as AccountView, tr),
    removedPanel(account('zalo', 'zalo1'), { deleted: false, usedToday: 1, unlink: true }, tr),
    restPanel(ACCOUNTS[1] as AccountView, NOW + HOUR, tr, NOW),
    appsPanel([], ui, tr),
    methodPanel({ app: 'telegram', title: 'T', need }, ui, tr),
    methodPanel({ app: 'whatsapp', title: 'T', need }, ui, tr),
    qrRoomPanel({ need, columns: 60, rows: 18, typed: tr('whatsappMethodCode') }, tr),
    donePanel({ app: 'threema', account: 'threema1', restEndsAt: NOW + HOUR, roomToday: 9, enabled: false }, ui, tr, NOW),
    donePanel({ app: 'telegram', account: 'tg1', restEndsAt: undefined, roomToday: 9, enabled: true, warning: tr('telegramSaveFailed', { reason: 'E1' }) }, ui, tr, NOW),
    failedPanel({ app: 'telegram', account: 'tg1', hasPendingCodes: true, error: tr('zaloErrLogin', { reason: 'E1' }) }, tr),
    refusedPanel({ typed: true, hasSaved: true }, tr),
    refusedPanel({ typed: false, hasSaved: true }, tr),
    ...(['telegram', 'whatsapp', 'zalo', 'line', 'matrix'] as const).map((app) => leftPanel({ app, account: `${app}1`, hasPendingCodes: app === 'telegram' }, tr)),
  ];

  it.each([[80, 24], [60, 18]])('fits %d x %d in every language', (columns, rows) => {
    const ui = window(columns, rows);
    for (const lang of LANGS) {
      for (const panel of panels(ui, translator(lang))) {
        for (const focus of [0, 1]) {
          const lines = textOf(panel, ui, { focus }, translator(lang));
          expect(lines.length).toBeLessThanOrEqual(rows - 1);
          for (const line of lines) expect(displayWidth(line), line).toBeLessThanOrEqual(columns - 1);
        }
      }
    }
  });

  it('names no system, key or folder that only one kind of computer has', () => {
    for (const lang of LANGS) {
      for (const panel of panels(PLAIN_UI, translator(lang))) expect(flat(panelLines(panel, PLAIN_UI, translator(lang)))).not.toMatch(/Finder|Cmd|\bMac\b|macOS|Terminal\.app/);
    }
  });
});

describe('the panels one by one', () => {
  it('a removal says what goes and what stays, and keeping comes first', () => {
    const text = flat(panelLines(removalPanel(ACCOUNTS[2] as AccountView, viTr), PLAIN_UI, viTr));
    expect(text).toContain('Gỡ tài khoản "zalo1" của zalo?');
    expect(text).toContain('10/30 lượt đã dùng hôm nay vẫn được tính');
    expect(text).toMatch(/1\. Không, giữ lại 2\. Có, gỡ tài khoản này/);
    expect(flat(panelLines(removalPanel(account('zalo', 'z', { usedToday: 0 }), viTr), PLAIN_UI, viTr))).not.toContain('đã dùng hôm nay');
  });

  it.each([
    ['telegram', 'Telegram > Cài đặt > Thiết bị'],
    ['whatsapp', 'WhatsApp > Cài đặt > Thiết bị đã liên kết'],
    ['zalo', 'Zalo > Cá nhân > Cài đặt > Tài khoản và bảo mật > Thiết bị đăng nhập'],
    ['line', 'LINE > Cài đặt > Tài khoản > Thiết bị'],
  ] as const)('after a removal %s shows where its own menu lists this computer', (app, path) => {
    expect(flat(panelLines(removedPanel({ app, name: 'a' }, { deleted: true, usedToday: 0, unlink: true }, viTr), PLAIN_UI, viTr))).toContain(path);
  });

  it('puts first the way that works in this window', () => {
    const labels = (app: 'telegram' | 'whatsapp', fits: boolean): string[] =>
      (methodPanel({ app, title: 'T', need: { columns: 56, rows: 33, fits } }, PLAIN_UI, viTr).actions ?? []).map(({ value }) => value);
    expect(labels('telegram', true)).toEqual(['qr', 'code', 'codes']);
    expect(labels('telegram', false)).toEqual(['code', 'qr', 'codes']);
    expect(labels('whatsapp', true)).toEqual(['code', 'qr']);
  });

  it('names a new account after its app, with the first free number', () => {
    expect(freeName('whatsapp', [])).toBe('wa1');
    expect(freeName('telegram', ['tg1', 'tg3'])).toBe('tg2');
    expect(freeName('zalo', ['default', 'zalo1'])).toBe('zalo2');
  });
});

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pac-menu-accounts-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

interface Setup {
  lang?: Lang;
  env?: NodeJS.ProcessEnv;
  results?: CommandResult[];
  /** Stands in for the login itself; without a result of its own the next of `results` counts. */
  login?: (login: LoginRun) => Promise<CommandResult | void>;
  host?: Partial<MenuHost>;
  telegram?: Record<string, unknown>;
  apps?: Record<string, unknown>;
}

const sessionDir = (app: App, name: string): string => join(dir, 'data', 'sessions', app, name);

/** An account that is logged in, with what the database knows about it. */
function logIn(app: App, name: string, state: Partial<AccountState> = {}): void {
  mkdirSync(sessionDir(app, name), { recursive: true });
  const store = Store.open(join(dir, 'data'));
  store.saveAccount({ ...store.getAccount(app, name), day: localDay(NOW), ...state });
  store.close();
}

/** The two screens on `io`, without the main menu. A login that succeeds leaves an account behind, as the real one does. */
function screensOn(io: PromptIo, setup: Setup = {}) {
  const configFile = join(dir, 'config.json');
  writeFileSync(configFile, JSON.stringify({ configVersion: 3, dataDir: join(dir, 'data'), apps: { telegram: { options: setup.telegram ?? {} }, ...setup.apps } }), { mode: 0o600 });
  const runs: string[][] = [];
  const given: LoginRun[] = [];
  const results = [...(setup.results ?? [])];
  const host: MenuHost = {
    io,
    version: 'v9',
    cwd: dir,
    homeDir: dir,
    env: setup.env ?? {},
    now: () => NOW,
    loadConfig: () => loadConfig(configFile),
    configFile: () => configFile,
    saveTelegramCredentials: (apiId, apiHash) => saveTelegramCredentials(configFile, apiId, apiHash),
    readStore: (cfg, read) => {
      if (!existsSync(join(cfg.dataDir, 'checker.db'))) return undefined;
      const store = Store.open(cfg.dataDir);
      try {
        return read(store);
      } finally {
        store.close();
      }
    },
    run: async (args, _lang, _piped, login) => {
      runs.push(args);
      if (login !== undefined) given.push(login);
      const result = (login === undefined ? undefined : await setup.login?.(login)) ?? results.shift() ?? { code: 0 };
      if (args[0] === 'login' && result.code === 0) mkdirSync(sessionDir(args[1] as App, args[3] as string), { recursive: true });
      return result;
    },
    ...setup.host,
  };
  const lang = setup.lang ?? 'en';
  const menu: MenuContext = {
    host,
    data: hostData(host, () => lang),
    now: () => NOW,
    say: (text = '') => void io.output.write(`${text}\n`),
    lang,
    ui: createUi(io.output as never, host.env),
    themeMode: 'auto',
    themeOverride: false,
  };
  const options = (): Record<string, unknown> => loadConfig(configFile).apps.telegram.options;
  /** Move between the two screens as the menu does; what it returns leads out of them. `back` is where they were opened from. */
  const visit = async (start: Target): Promise<Nav> => {
    const path: Target[] = [start];
    for (;;) {
      const target = path.at(-1);
      if (target === undefined) return { to: 'back' };
      if (target.to !== 'login' && target.to !== 'accounts') return target;
      const nav = target.to === 'login' ? await loginScreen(menu, target.params) : await accountsScreen(menu);
      if (nav.to === 'quit') return nav;
      if (nav.to === 'back' || nav.replace === true) path.pop();
      if (nav.to !== 'back') path.push(nav);
    }
  };
  return { visit, runs, given, options, configFile };
}

/** Answer the screens line by line, without a terminal. */
async function walk(start: Target, answers: string[], setup: Setup = {}, tty = false) {
  const terminal = scriptedTerminal(answers, tty);
  const screens = screensOn(terminal.io, setup);
  const nav = await screens.visit(start);
  expect(terminal.remaining()).toEqual([]);
  return { ...screens, nav, screen: terminal.screen().replace(/\s+/g, ' ') };
}

const EN = ['--lang', 'en'];
const ZALO = '3';
const KEYS = { apiId: 1234567, apiHash: HASH };

describe('the accounts screen', () => {
  it('without an account goes straight to adding the first one, and back from there to whoever opened it', async () => {
    const { nav, screen } = await walk(go('accounts'), ['b']);
    expect(nav).toEqual({ to: 'back' });
    expect(screen).toContain('No account is logged in yet. You need at least one to look up phone numbers.');
  });

  it('logs a working account in again only after a yes; an account that is shut out is not asked about', async () => {
    logIn('zalo', 'z');
    const asked = await walk(go('accounts'), ['1', '', 'b']);
    expect(asked.screen).toContain('The zalo account "z" is already logged in on this computer. Logging in again replaces that login.');
    expect(asked.runs).toEqual([]);
    expect((await walk(go('accounts'), ['1', 'y', '0', 'b'])).runs).toEqual([['login', 'zalo', '--account', 'z', ...EN]]);

    logIn('zalo', 'z', { disabledReason: 'gone' });
    const dead = await walk(go('accounts'), ['1', '0', 'b']);
    expect(dead.runs).toEqual([['login', 'zalo', '--account', 'z', ...EN]]);
    expect(dead.screen).not.toContain('Log in again anyway?');
  });

  it('n adds an account of any app and comes back to the list', async () => {
    logIn('zalo', 'zalo1');
    const { runs, screen } = await walk(go('accounts'), ['n', ZALO, '', '0', 'b']);
    expect(runs).toEqual([['login', 'zalo', '--account', 'zalo2', ...EN]]);
    expect(screen.lastIndexOf('2. zalo zalo2')).toBeGreaterThan(screen.indexOf('is logged in'));
  });

  it('x removes an account only after a yes, and then says what is left to do on the phone', async () => {
    logIn('telegram', 'a', { usedToday: 7 });
    logIn('zalo', 'z');
    await walk(go('accounts'), ['x1', '1', 'x1', 'b', 'b']);
    expect(existsSync(sessionDir('telegram', 'a'))).toBe(true);

    const { screen } = await walk(go('accounts'), ['x1', '2', '0', 'b']);
    expect(existsSync(sessionDir('telegram', 'a'))).toBe(false);
    expect(screen).toContain('The 7 of 200 lookups used today still count');
    expect(screen).toContain('Telegram > Settings > Devices');
    // The table comes back without it.
    expect(screen.slice(screen.lastIndexOf('NAME'))).not.toContain('telegram');
  });

  it('says why a removal did not work and keeps the account', async () => {
    logIn('zalo', 'z');
    writeFileSync(join(dir, 'data', 'check.lock'), JSON.stringify({ pid: process.pid }));
    const { screen } = await walk(go('accounts'), ['x1', '2', 'b'], { lang: 'vi' });
    expect(existsSync(sessionDir('zalo', 'z'))).toBe(true);
    expect(screen.slice(screen.lastIndexOf('Tài khoản [!]'))).toMatch(/^Tài khoản \[!\] \S+/);
  });

  it('r ends a rest only after a yes, and does nothing for an account that does not rest', async () => {
    logIn('telegram', 'a');
    logIn('telegram', 'b', { cooldownUntil: NOW + 6 * HOUR });
    const kept = await walk(go('accounts'), ['r2', '1', 'b']);
    expect(kept.screen).toContain('The account rests until 16:02 (6 h left), because the app asked it to slow down');
    expect(kept.screen).toContain('can get the account blocked for good');
    expect(kept.runs).toEqual([]);

    const ended = await walk(go('accounts'), ['r1', 'r2', '2', 'b']);
    expect(ended.screen).toContain('There is no choice "r1" here.');
    expect(ended.runs).toEqual([['account-reset', 'telegram', 'b']]);
    expect(ended.screen).toContain('The telegram account "b" can be used again.');
  });
});

describe('the login wizard', () => {
  it('Enter takes the offered name; a name that cannot be used is asked again', async () => {
    expect((await walk(go('login', {}), [ZALO, '', '0'])).runs).toEqual([['login', 'zalo', '--account', 'zalo1', ...EN]]);
    const { runs, screen } = await walk(go('login', {}), [ZALO, '../etc', 'a b', 'shop-1', '0']);
    expect(screen.match(/Use only letters without accents/g)).toHaveLength(2);
    expect(runs).toEqual([['login', 'zalo', '--account', 'shop-1', ...EN]]);
  });

  it('a name that is in use can be given up for another one', async () => {
    logIn('zalo', 'z');
    const { runs } = await walk(go('login', {}), [ZALO, 'z', 'n', 'z2', '0']);
    expect(runs).toEqual([['login', 'zalo', '--account', 'z2', ...EN]]);
  });

  it('warns once about using a main account, also when the app was chosen elsewhere, and not for an account that exists', async () => {
    const warnings = async (start: Target, answers: string[]): Promise<number> => (await walk(start, answers)).screen.split('Use a spare account').length - 1;
    expect(await warnings(go('login', {}), [ZALO, '', '0'])).toBe(1);
    expect(await warnings(go('login', { app: 'zalo' }), ['', '0'])).toBe(1);
    expect(await warnings(go('login', { app: 'zalo', account: 'zalo1', replaceSession: true }), ['0'])).toBe(0);
  });

  it('back inside the wizard leads to the choice of the app, or to whoever chose it', async () => {
    const inside = await walk(go('login', {}), [ZALO, 'b', 'b']);
    expect(inside.screen.split('Log in to which app?')).toHaveLength(3);
    expect((await walk(go('login', { app: 'zalo' }), ['b'])).nav).toEqual({ to: 'back' });
  });

  it('ends with what the account can do now and where to go', async () => {
    const { screen, nav } = await walk(go('login', {}), [ZALO, '', '1']);
    expect(screen).toContain('The zalo account "zalo1" is logged in It is ready and can look up 30 numbers today.');
    expect(nav).toMatchObject({ to: 'check' });
    expect((await walk(go('login', {}), [ZALO, '', '2', 'b'])).nav).toEqual({ to: 'back' });
  });

  it('says when the account still rests, and when its app is turned off', async () => {
    logIn('zalo', 'z', { cooldownUntil: NOW + 2 * HOUR });
    const { screen } = await walk(go('login', { app: 'zalo', account: 'z', replaceSession: true }), ['0'], { apps: { zalo: { enabled: false } } });
    expect(screen).toContain('It still has to rest until 12:02 (2 h left).');
    expect(screen).toContain('Zalo is turned off in the settings');
  });

  it('goes on with what needed the account, without another question', async () => {
    const { nav, screen } = await walk(go('login', { app: 'zalo', then: go('check') }), ['']);
    expect(nav).toMatchObject({ to: 'check' });
    expect(screen).toContain('Now back to what you were doing.');
  });

  it('a login that fails says why; trying again repeats it with the same name and keeps where to go next', async () => {
    const results = [{ code: 1, error: 'Nobody scanned the code.' }, { code: 0 }];
    const { runs, screen, nav } = await walk(go('login', { app: 'zalo', then: go('check') }), ['shop', '1'], { results });
    expect(screen).toContain('The zalo account "shop" is not logged in Nobody scanned the code. Nothing new was saved.');
    expect(runs).toEqual(Array(2).fill(['login', 'zalo', '--account', 'shop', ...EN]));
    expect(nav).toMatchObject({ to: 'check' });
  });

  it('a login that was cancelled is not called a failure', async () => {
    const { screen } = await walk(go('login', {}), [ZALO, '', 'b'], { results: [{ code: 130 }] });
    expect(screen).not.toContain('is not logged in');
    expect(screen.split('Log in to which app?')).toHaveLength(3);
  });

  it.each([
    ['viber', '4', ['root access', 'docs/viber-setup.md']],
    ['line', '5', ['PIN', 'docs/line-setup.md']],
    ['threema', '6', ['gateway.threema.ch', 'Gateway ID', 'API secret', 'docs/threema-setup.md']],
    ['matrix', '7', ['matrix.org', 'never saved', 'docs/matrix-setup.md']],
  ] as const)('%s says what is needed before the first question', async (app, key, facts) => {
    const { screen, runs } = await walk(go('login', {}), [key, '', '0']);
    const before = screen.slice(0, screen.indexOf('Account name'));
    for (const fact of facts) expect(before).toContain(fact);
    expect(runs).toEqual([['login', app, '--account', `${app}1`, ...EN]]);
  });

  describe('WhatsApp', () => {
    it('Enter-first is the pairing code, which needs a valid phone number', async () => {
      const { runs, screen } = await walk(go('login', {}), ['2', '', '1', 'abc', '12', '0901234567', '0']);
      expect(screen).toContain('Step 2/2 - Log in to WhatsApp');
      expect(screen.match(/does not look like a valid phone number/g)).toHaveLength(2);
      expect(runs).toEqual([['login', 'whatsapp', '--account', 'wa1', '--method', 'code', '--phone', '+84901234567', ...EN]]);
    });

    it('takes the QR code, and b at the phone number goes back without a login', async () => {
      expect((await walk(go('login', {}), ['2', '', '2', '0'])).runs).toEqual([['login', 'whatsapp', '--account', 'wa1', '--method', 'qr', ...EN]]);
      expect((await walk(go('login', {}), ['2', '', '1', 'b', 'b'])).runs).toEqual([]);
    });
  });

  describe('Telegram', () => {
    it.each(LANGS)('asks for the two codes once, as a step of its own, in %s', async (lang) => {
      const { runs, screen, options, configFile } = await walk(go('login', {}), ['1', 'tg1', '12ab', '1234567', 'nothex', HASH.toUpperCase(), '1', '0'], { lang });
      const msg = translator(lang);
      for (const [n, title] of [[1, msg('loginStepAccount', { app: 'Telegram' })], [2, msg('tgStepKeys')], [3, msg('loginStepLink', { app: 'Telegram' })]] as const) {
        expect(screen).toContain(`${msg('stepLabel', { n, m: 3 })} - ${title}`);
      }
      for (const key of ['telegramIntro', 'telegramStep1', 'telegramStep2', 'telegramStep3', 'telegramSecretNote', 'telegramApiIdInvalid', 'telegramApiHashInvalid', 'tgCodesTaken'] as const) {
        expect(screen).toContain(msg(key));
      }
      expect(options()).toEqual(KEYS);
      expectMode(configFile, 0o600);
      expect(screen.toLowerCase()).not.toContain(HASH);
      expect(runs).toEqual([['login', 'telegram', '--account', 'tg1', '--method', 'qr', '--lang', lang]]);
    });

    it('names the usual mistakes: the codes swapped, and a wrong length', async () => {
      const { screen, runs, options } = await walk(go('login', {}), ['1', '', HASH, '1234567', '12345678', '0123abc', 'b', 'b']);
      expect(screen).toContain('That looks like the api_hash (the long code).');
      expect(screen).toContain('That looks like the api_id (the short number).');
      expect(screen).toContain('The api_hash you typed has 7 characters; it needs exactly 32');
      expect(runs).toEqual([]);
      expect(options()).toEqual({});
    });

    it('says why accepted codes could not be saved, without the secret, and remembers them for the next login', async () => {
      const saveCodes = (): void => {
        throw new Error('the config file is not valid JSON; fix it first');
      };
      const { screen, given } = await walk(go('login', {}), ['1', '', '1234567', HASH, '1', '2', '1', '', '1', '0'], { host: { saveTelegramCredentials: saveCodes } });
      expect(screen).toContain('is logged in It is ready and can look up 200 numbers today. [!] Could not save the api_id / api_hash: the config file is not valid JSON');
      expect(screen).not.toContain(HASH);
      expect(given.map(({ options }) => options)).toEqual([KEYS, KEYS]);
    });

    const REFUSED: CommandResult = { code: 1, error: 'API_ID_INVALID', errorKey: 'telegramErrApiId' };
    const NEW_HASH = 'fedcba9876543210fedcba9876543210';

    it('codes that Telegram refuses are never saved, and are asked again before the next try', async () => {
      const saved: Record<string, unknown>[] = [];
      const { screen, runs, given, options } = await walk(go('login', {}), ['1', '', '1234567', HASH, '1', '1', '7654321', NEW_HASH, '1', '0'], {
        login: async () => {
          saved.push(loadConfig(join(dir, 'config.json')).apps.telegram.options);
          return saved.length === 1 ? REFUSED : undefined;
        },
      });
      expect(screen).toContain('Telegram does not accept this api_id and api_hash');
      expect(screen).toContain('The codes you typed were not saved. 1');
      expect(saved).toEqual([{}, {}]);
      expect(given.map((login) => login.options)).toEqual([KEYS, { apiId: 7654321, apiHash: NEW_HASH }]);
      expect(runs[1]).toEqual(runs[0]);
      expect(options()).toEqual({ apiId: 7654321, apiHash: NEW_HASH });
    });

    it('saved codes that are refused stay until new ones work', async () => {
      const { screen, given, options } = await walk(go('login', {}), ['1', '', '1', '1', '7654321', NEW_HASH, '1', 'b'], { telegram: KEYS, results: [REFUSED, REFUSED] });
      expect(given.map((login) => login.options)).toEqual([undefined, { apiId: 7654321, apiHash: NEW_HASH }]);
      expect(screen).toContain('These are the saved codes. They stay until Telegram accepts new ones.');
      expect(screen).toContain('The codes you typed were not saved. The ones saved before are unchanged.');
      expect(options()).toEqual(KEYS);
    });

    it('saved codes can be changed where the way to log in is chosen; going back there keeps them', async () => {
      const { given, options } = await walk(go('login', { app: 'telegram' }), ['', '3', 'b', '3', '7654321', NEW_HASH, '1', '0'], { telegram: KEYS });
      expect(given.map((login) => login.options)).toEqual([{ apiId: 7654321, apiHash: NEW_HASH }]);
      expect(options()).toEqual({ apiId: 7654321, apiHash: NEW_HASH });
    });

    it('a login that fails for another reason, or is left, says that the typed codes are only remembered, and does not ask them again', async () => {
      const { screen, given, options } = await walk(go('login', { app: 'telegram' }), ['', '1234567', HASH, '1', '1', '1'], { results: [{ code: 1, error: 'Nobody scanned.' }, { code: 130 }] });
      expect(screen).toContain('Nobody scanned. Nothing new was saved. The two Telegram codes you typed are not saved yet.');
      expect(screen.split('They are only remembered until you quit the program.')).toHaveLength(3);
      expect(given.map((login) => login.options)).toEqual([KEYS, KEYS]);
      expect(options()).toEqual({});
    });

    it.each([
      ['the config', { telegram: KEYS }],
      ['the environment', { env: { TELEGRAM_API_ID: '1234567', TELEGRAM_API_HASH: HASH } }],
    ])('asks for no codes when %s has them', async (_name, setup) => {
      const { screen, runs } = await walk(go('login', {}), ['1', '', '2', '0'], setup);
      expect(screen).toContain('Step 2/2 - Log in to Telegram');
      expect(screen).not.toContain('my.telegram.org');
      expect(screen).not.toContain(HASH);
      expect(runs).toEqual([['login', 'telegram', '--account', 'tg1', '--method', 'code', ...EN]]);
    });

    it('opens the page in the browser only on a terminal, only after a yes, and only that address', async () => {
      const opened: string[] = [];
      const host = (works = true): Setup => ({
        host: {
          openUrl: async (url) => {
            opened.push(url);
            return works;
          },
        },
      });
      const answers = (reply: string): string[] => ['1', '', reply, 'b', 'b'];
      expect((await walk(go('login', {}), ['1', '', 'b', 'b'], host())).screen).not.toContain('in your browser now?');
      expect((await walk(go('login', {}), answers(''), host(), true)).screen).toContain('in your browser now? (y/N');
      await walk(go('login', {}), answers('n'), host(), true);
      expect(opened).toEqual([]);
      expect((await walk(go('login', {}), answers('y'), host(), true)).screen).toContain('Opened in your browser.');
      expect(opened).toEqual([TELEGRAM_APPS_URL]);
      expect((await walk(go('login', {}), answers('y'), host(false), true)).screen).toContain('Could not open the browser. Open the address above by hand.');
      // Without a way to open a page nothing is offered.
      expect((await walk(go('login', {}), ['1', '', 'b', 'b'], {}, true)).screen).not.toContain('in your browser now?');
    });
  });
});

describe('the login wizard in a window', () => {
  /** The screens on a colour terminal of the given size; `see` waits for a text after the last one seen. */
  function open(columns: number, rows: number, setup: Setup = {}) {
    const tty = fakeTty({ columns, rows });
    Object.assign(tty.io.output, { getColorDepth: () => 8 });
    const screens = screensOn(tty.io, { env: RICH_ENV, ...setup });
    let from = 0;
    const see = async (text: string, keys?: string): Promise<void> => {
      for (let tries = 0; tries < 400; tries += 1) {
        const at = stripAnsi(tty.screen()).replace(/\n│ ?/g, ' ').replace(/\s+/g, ' ').indexOf(text, from);
        if (at >= 0) {
          from = at + text.length;
          if (keys !== undefined) await tty.send(keys);
          return;
        }
        await tick();
      }
      throw new Error(`never saw ${JSON.stringify(text)}:\n${stripAnsi(tty.screen()).slice(-1200)}`);
    };
    const resize = (width: number, height: number): void => void Object.assign(tty.io.output, { columns: width, rows: height });
    return { ...screens, tty, see, resize };
  }

  it('80x24: Enter all the way takes the login code, because no QR code fits', async () => {
    const { visit, see, runs } = open(80, 24, { telegram: KEYS });
    const done = visit(go('login', {}));
    await see('Log in to which app?', '1');
    await see('Account name (Enter = tg1 · Esc or b back): ', '\r');
    await see('❯ 1 Type the login code Telegram sends', '\r');
    await see('is logged in', '0');
    expect(await done).toEqual({ to: 'back' });
    expect(runs).toEqual([['login', 'telegram', '--account', 'tg1', '--method', 'code', ...EN]]);
  });

  it('a big window: Enter takes the QR code', async () => {
    const { visit, see, runs } = open(120, 60, { telegram: KEYS });
    const done = visit(go('login', { app: 'telegram' }));
    await see('Account name', '\r');
    await see('❯ 1 Scan a QR code with the Telegram app', '\r');
    await see('is logged in', '\u001b');
    await done;
    expect(runs[0]).toContain('qr');
  });

  it('a QR code that does not fit: the window is measured again, and there is a way out and a way around', async () => {
    const { visit, see, runs, resize } = open(80, 24);
    const done = visit(go('login', { app: 'whatsapp' }));
    await see('Account name', '\r');
    await see('How do you want to link WhatsApp?', '2');
    await see('The window is 80 columns wide and 24 lines high. The QR code needs at least 68 columns and 39 lines.', '\r');
    // Still too small: asked again. Back leads to the two ways.
    await see('The QR code does not fit in this window', 'b');
    await see('How do you want to link WhatsApp?', '2');
    await see('The QR code does not fit in this window', '2');
    await see('Phone number of the WhatsApp account', '\u001b');
    await done;
    expect(runs).toEqual([]);

    const again = visit(go('login', { app: 'zalo' }));
    await see('Account name', '\r');
    await see('The QR code does not fit in this window');
    resize(140, 80);
    await see('show the QR code', '\r');
    await see('is logged in', '0');
    await again;
    expect(runs).toEqual([['login', 'zalo', '--account', 'zalo1', ...EN]]);
  });

  it('shows a mask while the api_hash is typed, never the code', async () => {
    const { visit, see, tty, options } = open(110, 60);
    const cancelled = expect(visit(go('login', { app: 'telegram' }))).rejects.toThrow(PromptCancelled);
    await see('Account name', '\r');
    await see('api_id (digits only · Esc or b back): ', '1234567\r');
    await see('hidden while you type · Esc or b back): ', HASH.slice(0, 10));
    await tty.send('\u007f');
    await tty.send(HASH.slice(9));
    expect(tty.screen()).toContain('•'.repeat(10));
    await tty.send('\r');
    await see('Got both codes.');
    await see('Scan a QR code', '\u0003');
    await cancelled;
    expect(tty.screen()).not.toContain(HASH.slice(0, 10));
    expect(options()).toEqual({});
  });

  it('says how to leave a login that waits; the reminder to look at the phone comes only when the app may have linked this computer', async () => {
    const left = { code: 130 };
    for (const [app, isShown] of [['zalo', true], ['zalo', false], ['viber', true]] as const) {
      const { visit, see } = open(140, 80, {
        login: async ({ onShown }) => {
          if (isShown) onShown?.();
          return left;
        },
      });
      const done = visit(go('login', { app }));
      await see('Account name', '\r');
      await see('To stop this login and go back, press Esc or b.');
      if (app === 'zalo' && isShown) {
        await see('Login interrupted; nothing was saved.');
        await see('Zalo may already have linked this computer.');
        await see('Zalo > Me > Settings', '0');
      }
      expect(await done).toEqual({ to: 'back' });
    }
  });

  it('without single keys it is Ctrl+C that leaves a login, and without a terminal nothing is offered', async () => {
    expect((await walk(go('login', { app: 'viber' }), ['', '0'], {}, true)).screen).toContain('To stop this login and go back, press Ctrl+C.');
    const piped = await walk(go('login', { app: 'viber' }), ['', '0']);
    expect(piped.screen).not.toContain('To stop this login');
    expect(piped.given[0]?.stop).toBeUndefined();
  });

  it('Ctrl+C leaves the login from the moment the screen names it, before the login itself is loaded', async () => {
    const listeners = process.listenerCount('SIGINT');
    let isStopped: boolean | undefined;
    await walk(go('login', { app: 'viber' }), [''], {
      login: async ({ stop }) => {
        process.emit('SIGINT');
        isStopped = stop?.signal.aborted;
        return { code: 130 };
      },
    }, true);
    expect(isStopped).toBe(true);
    expect(process.listenerCount('SIGINT')).toBe(listeners);
  });
});
