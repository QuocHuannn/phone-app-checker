import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.ts';
import { LANGS, translator } from '../src/i18n/index.ts';
import type { CommandResult, MenuContext, MenuHost } from '../src/menu/context.ts';
import { hostData, type AccountView } from '../src/menu/data.ts';
import { appChoice, type AppChoice } from '../src/menu/lookup.ts';
import { back, go, replace } from '../src/menu/nav.ts';
import { describeNumber, singleAppsPanel, singleResultPanel, singleScreen } from '../src/menu/single.ts';
import { panelLines, type Panel } from '../src/menu/widgets.ts';
import type { SingleAnswer } from '../src/single-check.ts';
import type { App } from '../src/types.ts';
import { createUi, displayWidth, PLAIN_UI, stripAnsi, type Ui } from '../src/ui.ts';
import { scriptedTerminal } from './helpers/menu-io.ts';

const HOUR = 60 * 60 * 1000;
const NOW = new Date(2026, 11, 24, 10, 0).getTime();
const MIDNIGHT = new Date(2026, 11, 25, 0, 0).getTime();
const PHONE = { e164: '+84901234567', country: 'VN' };
const vi = translator('vi');

const window = (columns: number, rows: number): Ui => createUi({ isTTY: true, columns, rows }, { TERM: 'xterm-256color' });
const textOf = <V>(panel: Panel<V>, ui: Ui, tr = vi): string => panelLines(panel, ui, tr).map(stripAnsi).join('\n');

const account = (app: App, more: Partial<AccountView> = {}): AccountView => ({
  app,
  name: 'a',
  state: 'ready',
  reason: undefined,
  restEndsAt: undefined,
  usedToday: 0,
  dailyCap: 30,
  roomToday: 30,
  usageResetsAt: MIDNIGHT,
  avgBatchMs: null,
  lastBatchMs: null,
  ...more,
});

describe('appChoice: what an app can still be asked today', () => {
  it.each<[string, AccountView[], Partial<AppChoice>]>([
    ['adds up its ready accounts', [account('zalo', { roomToday: 5 }), account('zalo', { roomToday: 7 }), account('telegram')], { state: 'ready', room: 12 }],
    ['does not count an account that rests', [account('zalo', { roomToday: 5 }), account('zalo', { state: 'resting', restEndsAt: NOW + HOUR })], { state: 'ready', room: 5 }],
    ['tells a rest', [account('zalo', { state: 'resting', restEndsAt: NOW + HOUR })], { state: 'resting', room: 0, again: NOW + HOUR }],
    ['tells a limit that is used up', [account('zalo', { roomToday: 0 })], { state: 'used_up', again: MIDNIGHT }],
    ['a rest that ends today does not help an account without room', [account('zalo', { state: 'resting', restEndsAt: NOW + HOUR, roomToday: 0 })], { state: 'used_up', again: MIDNIGHT }],
    ['takes the account that is back first', [account('zalo', { roomToday: 0 }), account('zalo', { state: 'resting', restEndsAt: NOW + HOUR })], { state: 'resting', again: NOW + HOUR }],
    ['tells accounts that were shut out from none', [account('zalo', { state: 'disabled' })], { state: 'unusable', again: undefined }],
    ['a login that is gone is none', [account('zalo', { state: 'no_session' })], { state: 'none' }],
  ])('%s', (_name, accounts, expected) => {
    expect(appChoice('zalo', true, accounts)).toMatchObject(expected);
  });
});

const CHOICES: AppChoice[] = [
  { app: 'telegram', enabled: true, state: 'ready', room: 200, again: undefined },
  { app: 'whatsapp', enabled: true, state: 'none', room: 0, again: undefined },
  { app: 'zalo', enabled: true, state: 'used_up', room: 0, again: MIDNIGHT },
  { app: 'line', enabled: false, state: 'ready', room: 50, again: undefined },
];

describe('the apps to ask', () => {
  it('shows how the number was read, and what each app has left today or why it cannot be asked', () => {
    const text = textOf(singleAppsPanel({ typed: '0901 234 567', phone: PHONE, choices: CHOICES }, window(80, 24), 'vi', NOW), window(80, 24));
    expect(text).toContain('Bạn gõ "0901 234 567", chương trình hiểu là +84901234567 (Việt Nam).');
    expect(text).toMatch(/telegram +200 số/);
    expect(text).toMatch(/whatsapp +chưa có tài khoản/);
    expect(text).toMatch(/zalo +hết hạn mức, hỏi tiếp được từ 25\/12 00:00/);
    expect(text).toMatch(/line +50 số · đang tắt/);
    expect(text).toContain('chung với kiểm tra danh sách');
  });

  it('an app that does not cover the country cannot be chosen, and says why', () => {
    const panel = singleAppsPanel({ typed: '+6591234567', phone: { e164: '+6591234567', country: 'SG' }, choices: CHOICES }, PLAIN_UI, 'en', NOW);
    expect(panel.rows?.map(({ off }) => off)).toEqual([undefined, 'no account', 'this app does not cover numbers of this country', undefined]);
  });

  it('names the country in the language of the menu, or nothing for a number without one', () => {
    expect(describeNumber(PHONE, 'ko')).toBe('+84901234567 (베트남)');
    expect(describeNumber({ e164: '+88213300655', country: '' }, 'vi')).toBe('+88213300655');
  });
});

const ANSWERS: SingleAnswer[] = [
  { app: 'telegram', answer: 'yes', checkedAt: NOW - 60_000 },
  { app: 'whatsapp', answer: 'not_found', checkedAt: NOW - 24 * HOUR, saved: true },
  { app: 'zalo', reason: 'daily_cap', resumeAt: MIDNIGHT, older: 'yes', checkedAt: NOW - 24 * HOUR },
  { app: 'line', reason: 'no_account' },
];

describe('the answers', () => {
  it('says for every app what it answered and when, or why not and from when on', () => {
    expect(textOf(singleResultPanel(PHONE, ANSWERS, window(80, 24), vi, NOW), window(80, 24)).split('\n')).toEqual([
      expect.stringMatching(/^╭─ ⚠ Kết quả cho \+84901234567 ─+$/),
      '│ ỨNG DỤNG  TRẢ LỜI     CHI TIẾT',
      '│ telegram  Có          vừa hỏi lúc 09:59',
      '│ whatsapp  Không thấy  đã lưu từ 23/12 10:00, lần này không hỏi lại',
      '│ zalo      Chưa rõ     hết hạn mức hôm nay, hỏi tiếp được từ 25/12 00:00, kết',
      '│                       quả cũ lúc 23/12 10:00 là có',
      '│ line      Chưa rõ     không có tài khoản dùng được',
      '│',
      '│ "Không thấy" không chắc là người đó không dùng app: có thể họ ẩn số khỏi tìm',
      '│ kiếm.',
      '│ Chương trình không ngồi chờ: đến giờ ghi ở trên, hãy tra lại số này.',
      expect.stringMatching(/^╰─+$/),
      '❯ Tra số khác',
      '  Xem các tài khoản',
      '  Về màn hình chính',
      '↑↓ di chuyển · Enter chọn · Esc hoặc b quay lại',
    ]);
  });

  it('is no warning when every app that covers the number answered, and explains only what is there', () => {
    const panel = singleResultPanel(PHONE, [{ app: 'telegram', answer: 'yes', checkedAt: NOW }, { app: 'zalo', reason: 'out_of_scope' }], PLAIN_UI, vi, NOW);
    expect(panel.tone).toBe('ok');
    expect(panel.notes).toEqual([]);
    expect(panel.actions?.map(({ value }) => value)).toEqual(['another', 'done']);
  });

  it('fits a small window in every language, and the plain tier has every fact', () => {
    for (const lang of LANGS) {
      const tr = translator(lang);
      const ui = window(60, 18);
      const lines = panelLines(singleResultPanel(PHONE, ANSWERS, ui, tr, NOW), ui, tr);
      expect(lines.length).toBeLessThanOrEqual(17);
      for (const line of lines) expect(displayWidth(line)).toBeLessThanOrEqual(59);
      const plain = textOf(singleResultPanel(PHONE, ANSWERS, PLAIN_UI, tr, NOW), PLAIN_UI, tr).replace(/\s+/g, ' ');
      for (const fact of [tr('xlsxYes'), tr('xlsxNotFound'), tr('oneNoWaiting'), tr('oneWhyAccount')]) expect(plain).toContain(fact);
      expect(plain).not.toContain('\u001b');
    }
  });
});

describe('the screen', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'pac-single-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  /** The screen on a plain terminal: typed answers, accounts by their session folders, and what the lookups end with. */
  async function visit(answers: string[], { accounts = ['telegram', 'zalo'], results = [] }: { accounts?: App[]; results?: CommandResult[] } = {}) {
    const file = join(dir, 'config.json');
    writeFileSync(file, JSON.stringify({ configVersion: 3, dataDir: join(dir, 'data') }));
    for (const app of accounts) mkdirSync(join(dir, 'data', 'sessions', app, 'a'), { recursive: true });
    const terminal = scriptedTerminal(answers);
    const runs: { args: string[]; piped: string | undefined }[] = [];
    const host = {
      io: terminal.io,
      cwd: dir,
      loadConfig: () => loadConfig(file),
      configFile: () => file,
      now: () => NOW,
      run: async (args: string[], _lang: string, piped?: string) => {
        runs.push({ args, piped });
        return results.shift() ?? { code: 0, answers: [{ app: 'telegram' as const, answer: 'yes' as const, checkedAt: NOW }] };
      },
    } as unknown as MenuHost;
    const menu: MenuContext = {
      host,
      data: hostData(host, () => 'en'),
      now: () => NOW,
      say: (text = '') => void terminal.io.output.write(`${text}\n`),
      lang: 'en',
      ui: PLAIN_UI,
      themeMode: 'auto',
      themeOverride: false,
    };
    return { nav: await singleScreen(menu), runs, screen: terminal.screen(), remaining: terminal.remaining() };
  }

  it('looks the number up only after a clear yes, and never puts it on a command line', async () => {
    const { nav, runs, screen } = await visit(['hello', '0901234567', '', '2', '2']);
    expect(nav).toEqual(back);
    expect(runs).toEqual([{ args: ['check-number', '--consent', '--apps', 'telegram,zalo'], piped: '+84901234567' }]);
    expect(screen).toContain('This is not a valid phone number.');
    expect(screen).toContain('No file is made and nothing goes into the history.');
  });

  it('a no asks nobody and goes on with the next number', async () => {
    const { nav, runs, screen, remaining } = await visit(['0901234567', '', '1', 'b']);
    expect(nav).toEqual(back);
    expect(runs).toEqual([]);
    expect(screen).toContain('Nothing was looked up.');
    expect(remaining).toEqual([]);
  });

  it('asks for the consent again for every number, and going back leads from the consent to the apps to the number', async () => {
    const { runs, screen, remaining } = await visit(['0901234567', '', '2', '1', '0912345678', '1', 'b', 'b', 'b']);
    expect(runs).toHaveLength(1);
    expect(remaining).toEqual([]);
    expect(screen.split('Has this person agreed')).toHaveLength(3);
    // What it is for is said once.
    expect(screen.split('Type or paste a phone number')).toHaveLength(2);
  });

  it('a lookup that failed says why and can be tried again, with the consent', async () => {
    const { runs, screen } = await visit(['0901234567', '', '2', '1', '2', 'b'], { results: [{ code: 1, error: 'another check is running' }] });
    expect(screen).toContain('another check is running');
    expect(runs).toHaveLength(2);
    expect(screen.split('Has this person agreed')).toHaveLength(3);
  });

  it('without an account it leads to the login and back here', async () => {
    const { nav, runs } = await visit(['1'], { accounts: [] });
    expect(nav).toEqual(replace(go('login', { then: go('single') })));
    expect(runs).toEqual([]);
  });

  it('with accounts that cannot be asked about this country it says so instead of a list nobody can tick', async () => {
    const { runs, screen, remaining } = await visit(['+6591234567', '1', 'b'], { accounts: ['zalo'] });
    expect(screen).toContain('No app can look up this number yet.');
    expect(runs).toEqual([]);
    expect(remaining).toEqual([]);
  });
});
