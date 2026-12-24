import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.ts';
import { LANGS, LANGUAGE_LABEL, translator, type Lang } from '../src/i18n/index.ts';
import { runMenu, type MenuHost } from '../src/menu.ts';
import type { AccountView, HostData, Job } from '../src/menu/data.ts';
import { guidePages } from '../src/menu/guide.ts';
import { homePanel, problemPanel, welcomePanel, type HomeFacts } from '../src/menu/home.ts';
import { languagePanel, systemLanguage } from '../src/menu/language.ts';
import { panelLines, type Panel } from '../src/menu/widgets.ts';
import { Store } from '../src/store.ts';
import { createUi, displayWidth, stripAnsi, type Ui } from '../src/ui.ts';
import { fakeTty } from './helpers/fake-tty.ts';
import { scriptedTerminal } from './helpers/menu-io.ts';
import { expectMode } from './helpers/modes.ts';

const vi = translator('vi');
const NOW = new Date(2026, 11, 24, 10, 0).getTime();
const HOUR = 60 * 60 * 1000;
const MIDNIGHT = new Date(2026, 11, 25).getTime();

const TERMINALS = {
  '80x24': createUi({ isTTY: true, columns: 80, rows: 24 }, { TERM: 'xterm-256color' }),
  '60x18': createUi({ isTTY: true, columns: 60, rows: 18 }, { TERM: 'xterm-256color' }),
  plain: createUi({ columns: 80, rows: 24 }, {}),
};
const { '80x24': WIDE, '60x18': SMALL, plain: PLAIN } = TERMINALS;

const linesOf = <V>(panel: Panel<V>, ui: Ui, lang: Lang = 'vi'): string[] => panelLines(panel, ui, translator(lang)).map(stripAnsi);
/** One line of text, without the frame, so that a wrapped sentence is found. */
const textOf = <V>(panel: Panel<V>, ui: Ui, lang: Lang = 'vi'): string => linesOf(panel, ui, lang).join('\n').replace(/^│ ?/gm, '').replace(/\s+/g, ' ');

function account(app: AccountView['app'], name: string, more: Partial<AccountView> = {}): AccountView {
  const view = { app, name, state: 'ready' as const, reason: undefined, restEndsAt: undefined, usedToday: 0, dailyCap: 200, usageResetsAt: MIDNIGHT, avgBatchMs: null, lastBatchMs: null, ...more };
  return { ...view, roomToday: Math.max(0, view.dailyCap - view.usedToday) };
}

function job(more: Partial<Job> = {}): Job {
  const input = { path: '/lists/khách hàng.xlsx', column: '2' };
  return { id: 'j1', input, source: { format: 'xlsx', size: 1, mtimeMs: 1, width: 3, column: 2 }, file: 'same', rows: 100, apps: ['telegram'], report: '/lists/r.xlsx', startedAt: 1, at: 1, interrupted: false, left: 90, ...more };
}

const facts = (more: Partial<HomeFacts> = {}): HomeFacts => ({ version: '0.4.0', lang: 'vi', now: NOW, accounts: [account('telegram', 'tg1')], job: undefined, ...more });

describe('home: what each account can do', () => {
  const row = (app: string, accounts: AccountView[]): string => linesOf(homePanel(facts({ accounts }), WIDE), WIDE).find((line) => line.includes(` ${app} `)) ?? '';

  it.each<[string, AccountView[], string[]]>([
    ['ready: what is left of the caps of all its usable accounts', [account('telegram', 'a', { usedToday: 20 }), account('telegram', 'b')], ['✔ telegram', 'a, b', 'hôm nay còn 380/400 số']],
    ['one still ready: the others are only counted', [account('telegram', 'a'), account('telegram', 'b', { state: 'resting', restEndsAt: NOW + HOUR }), account('telegram', 'c', { state: 'disabled' })], ['✔ telegram', '3 tài khoản', 'hôm nay còn 200/200 số · 1 đang nghỉ · 1 cần xử lý']],
    ['limited: until when', [account('telegram', 'a', { state: 'resting', restEndsAt: NOW + HOUR })], ['◷ telegram', 'nghỉ tới 11:00']],
    ['limit used up: from when', [account('telegram', 'a', { usedToday: 200 })], ['◷ telegram', 'hết hạn mức hôm nay, tra tiếp được từ 25/12 00:00']],
    ['limited beyond the end of a used-up day: the later time counts', [account('telegram', 'a', { usedToday: 200, state: 'resting', restEndsAt: MIDNIGHT + HOUR })], ['nghỉ tới 25/12 01:00']],
    ['several that wait: the first one that is back', [account('telegram', 'a', { usedToday: 200 }), account('telegram', 'b', { state: 'resting', restEndsAt: NOW + HOUR })], ['nghỉ tới 11:00']],
    ['blocked: what to do', [account('telegram', 'a', { state: 'disabled', reason: 'banned' })], ['✖ telegram', 'bị khóa hoặc đăng xuất, bấm 3 để xử lý']],
    ['login gone', [account('telegram', 'a', { state: 'no_session' })], ['✖ telegram', 'mất đăng nhập, bấm 3 để đăng nhập lại']],
  ])('%s', (_name, accounts, wanted) => {
    for (const text of wanted) expect(row('telegram', accounts)).toContain(text);
  });

  it('counts what needs the user on the accounts row, not what only has to wait', () => {
    const accounts = [account('telegram', 'a', { state: 'disabled' }), account('zalo', 'b', { state: 'no_session' }), account('line', 'c', { state: 'resting', restEndsAt: NOW + HOUR })];
    expect(textOf(homePanel(facts({ accounts }), WIDE), WIDE)).toContain('3 Tài khoản (2 cần xử lý)');
    expect(textOf(homePanel(facts({ accounts: [accounts[2] as AccountView] }), WIDE), WIDE)).toContain('3 Tài khoản 4');
  });

  it('without any account says how to begin', () => {
    const text = textOf(homePanel(facts({ accounts: [] }), WIDE), WIDE);
    expect(text).toContain(vi('homeNoAccountNext'));
    expect(text).not.toContain('chưa có tài khoản:');
  });
});

describe('home: the unfinished run', () => {
  const show = (state: HomeFacts['job']): string => textOf(homePanel(facts({ job: state }), WIDE), WIDE);

  it('names the file and what is left', () => {
    expect(show(job())).toContain('❯ C Làm tiếp khách hàng.xlsx (còn 90 lượt)');
    expect(show(job({ left: 0 }))).toContain('(chỉ còn ghi file kết quả)');
    expect(show(undefined)).not.toContain('Làm tiếp');
  });

  it('says that the file was changed, and what happens then', () => {
    expect(show(job({ file: 'changed' }))).toContain('C Làm tiếp khách hàng.xlsx (còn 90 lượt, file đã thay đổi)');
    expect(show(job({ file: 'changed' }))).toContain(vi('homeJobChangedMore'));
  });

  it('a list that is gone keeps its row: where it was, and what C does about it', () => {
    const text = show(job({ file: 'missing' }));
    expect(text).toContain('❯ C Làm tiếp khách hàng.xlsx (còn 90 lượt, không thấy file)');
    expect(text).toContain('File không còn ở /lists. Bấm C để chỉ chỗ mới của file, hoặc để bỏ qua lần kiểm tra này.');
  });

  it('shows a hostile file name without control characters', () => {
    const text = show(job({ input: { path: '/lists/\u001b[31m\u202Eevil.csv' } }));
    expect(text).toContain('evil.csv');
    expect(text).not.toMatch(/[\u001b\u202E]/);
  });
});

describe('the panels fit', () => {
  const busy = facts({
    accounts: [
      account('telegram', 'tg1'),
      account('whatsapp', 'wa1', { state: 'resting', restEndsAt: NOW + HOUR }),
      account('zalo', 'z1', { state: 'disabled' }),
      account('viber', 'v1', { usedToday: 200 }),
    ],
    job: job({ file: 'changed' }),
  });
  const problem = { version: '0.4.0', lang: 'vi' as const, reason: 'Config error: line 3, column 12', file: '/home/a/checker.config.json', canReveal: true };

  describe.each(Object.entries(TERMINALS))('%s', (_size, ui) => {
    it.each(LANGS)('%s', (lang) => {
      const tr = translator(lang);
      const panels: Panel<unknown>[] = [
        homePanel({ ...busy, lang }, ui),
        problemPanel({ ...problem, lang }, ui),
        welcomePanel(tr),
        languagePanel(lang, tr),
        languagePanel(lang, tr, true),
        ...guidePages(ui, tr, ui.rich),
      ];
      for (const panel of panels) {
        const lines = linesOf(panel, ui, lang);
        for (const line of lines) expect(displayWidth(line)).toBeLessThan(ui.columns);
        if (ui.rich) expect(lines.length).toBeLessThan(ui.rows);
      }
    });
  });

  it('the full home screen shows every row at 80x24, and names the language key where the end of the menu is scrolled out', () => {
    const lines = linesOf(homePanel(busy, WIDE), WIDE);
    for (const key of ['C', '1', '2', '3', '4', '5', '6', '7', 'H', 'L', '0']) expect(lines.some((line) => line.slice(2).startsWith(`${key} `))).toBe(true);
    expect(linesOf(homePanel(busy, SMALL), SMALL).at(-1)).toContain('L Language');
  });

  it('plain text has the same facts', () => {
    const text = textOf(homePanel(busy, PLAIN), PLAIN);
    for (const fact of ['[ok] telegram', 'nghỉ tới 11:00', 'bấm 3 để xử lý', 'từ 25/12 00:00', 'line, threema, matrix', 'C. Làm tiếp khách hàng.xlsx', vi('homeJobChangedMore'), `L. ${LANGUAGE_LABEL}`]) {
      expect(text).toContain(fact);
    }
  });

  it('broken settings: why, which file and both ways out; nothing that would not work', () => {
    const text = textOf(problemPanel(problem, WIDE), WIDE);
    for (const part of [problem.reason, problem.file, `"${vi('homeConfigRetry')}"`, vi('homeConfigShow')]) expect(text).toContain(part);
    expect(text).not.toContain(vi('menuCheck'));
    expect(textOf(problemPanel({ ...problem, canReveal: false }, WIDE), WIDE)).not.toContain(vi('homeConfigShow'));
  });
});

describe('guide', () => {
  const ways = (panel: Panel<string> | undefined): string[] => (panel?.actions ?? []).map(({ value }) => value);

  it.each([['80x24', WIDE], ['60x18', SMALL]] as const)('%s: pages with nothing cut, next first and the end last', (_size, ui) => {
    const pages = guidePages(ui, vi, true);
    expect(pages.length).toBeGreaterThan(2);
    for (const page of pages) expect(linesOf(page, ui).join('\n')).not.toMatch(/[↓↑] …/);
    expect(ways(pages[0])).toEqual(['next', 'done']);
    expect(ways(pages[1])).toEqual(['next', 'previous', 'done']);
    expect(ways(pages.at(-1))).toEqual(['done', 'previous']);
    const all = pages.map((page) => textOf(page, ui)).join(' ');
    const whole = textOf(guidePages(ui, vi, false)[0] as Panel<string>, PLAIN);
    for (const key of ['guideStartWhat', 'guideConsentText', 'guidePlanContinue', 'guideAccountsText', 'guideBlockedOut', 'guideDataText'] as const) {
      expect(all).toContain(vi(key));
      expect(whole).toContain(vi(key));
    }
    // Under the name the result file gives that answer.
    expect(all).toContain('"Không thấy": app không tìm ra số này.');
  });

  it('breaks a section that is longer than a page between paragraphs, its title never alone', () => {
    const low = createUi({ isTTY: true, columns: 60, rows: 14 }, { TERM: 'xterm' });
    for (const page of guidePages(low, vi, true)) expect(page.body?.length).toBeGreaterThan(typeof page.body?.[0] === 'string' ? 0 : 1);
  });
});

describe('system language', () => {
  it.each<[NodeJS.ProcessEnv, string, Lang]>([
    [{ LANG: 'vi_VN.UTF-8' }, 'en-US', 'vi'],
    [{ LC_ALL: 'ko_KR.UTF-8', LANG: 'vi_VN.UTF-8' }, 'en-US', 'ko'],
    [{ LC_ALL: '', LC_MESSAGES: 'id_ID', LANG: 'vi_VN' }, 'en-US', 'id'],
    [{}, 'zh-Hans-CN', 'zh'],
    [{}, 'vi', 'vi'],
    [{ LANG: 'fr_FR.UTF-8' }, 'vi-VN', 'en'],
    [{ LANG: 'C.UTF-8' }, 'vi-VN', 'en'],
  ])('%j on a %s computer: %s', (env, system, lang) => {
    expect(systemLanguage(env, system)).toBe(lang);
  });
});

describe('in the menu', () => {
  let dir: string;
  let saved: Lang[];
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'pac-home-'));
    saved = [];
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const FLAG = (): string => join(dir, 'data', 'welcomed.json');

  /** `saveLanguage` is what an installed program has and a source checkout has not. */
  function hostOf(io: MenuHost['io'], more: Partial<MenuHost> = {}): MenuHost {
    const config = join(dir, 'config.json');
    writeFileSync(config, JSON.stringify({ configVersion: 3, dataDir: join(dir, 'data') }));
    return {
      io,
      version: 'v9.9.9',
      cwd: dir,
      homeDir: dir,
      env: { LANG: 'vi_VN.UTF-8' },
      loadConfig: () => loadConfig(config),
      configFile: () => config,
      saveTelegramCredentials: () => {},
      saveLanguage: (lang) => void saved.push(lang),
      readLanguage: () => saved.at(-1),
      run: async () => ({ code: 0 }),
      ...more,
    };
  }

  async function walk(answers: string[], more: Partial<MenuHost> = {}): Promise<string> {
    const terminal = scriptedTerminal(answers);
    expect(await runMenu(hostOf(terminal.io, more))).toBe(0);
    expect(terminal.remaining()).toEqual([]);
    return terminal.screen().replace(/\s+/g, ' ');
  }

  describe('first start', () => {
    const QUESTION = vi('languageLater');
    const WELCOME = vi('welcomeWhat');

    function withStore<T>(use: (store: Store) => T): T {
      const store = Store.open(join(dir, 'data'));
      try {
        return use(store);
      } finally {
        store.close();
      }
    }
    const readStore: MenuHost['readStore'] = (_cfg, read) => withStore(read);

    it('asks for the language in the one of the computer, saves the answer, then welcomes; the second start does neither', async () => {
      const first = await walk(['1', '0', '0']);
      expect(first).toContain(QUESTION);
      expect(saved).toEqual(['en']);
      expect(first).toContain(translator('en')('welcomeWhat'));
      expectMode(FLAG(), 0o600);

      const second = await walk(['0']);
      expect(second).not.toContain('Welcome');
      expect(second).toContain('0. Quit');
      expect(saved).toEqual(['en']);
    });

    it('going back keeps the proposed language, for the next start too', async () => {
      const screen = await walk(['b', '0', '0']);
      expect(screen).toContain('Esc giữ Tiếng Việt');
      expect(saved).toEqual(['vi']);
      expect(screen).toContain(WELCOME);
    });

    it('a launcher can say which language to propose; the question still comes', async () => {
      const screen = await walk(['b', '0', '0'], { env: { LANG: 'en_US.UTF-8', PHONE_APP_CHECKER_DEFAULT_LANG: 'vi' } });
      expect(screen).toContain(QUESTION);
      expect(saved).toEqual(['vi']);
    });

    it('leaving at the question means that it was not answered: it comes again', async () => {
      const terminal = scriptedTerminal([]);
      expect(await runMenu(hostOf(terminal.io))).toBe(0);
      expect(saved).toEqual([]);
      expect(existsSync(FLAG())).toBe(false);
    });

    it.each<[string, Partial<MenuHost>]>([
      ['--lang', { langFlag: 'vi' }],
      ['the environment', { env: { PHONE_APP_CHECKER_LANG: 'vi' } }],
      ['an earlier choice', { readLanguage: () => 'vi' }],
    ])('a language given by %s is not asked again; the welcome still comes', async (_name, more) => {
      const screen = await walk(['0', '0'], more);
      expect(screen).toContain(WELCOME);
      expect(screen).not.toContain(QUESTION);
      expect(saved).toEqual([]);
    });

    it.each<[string, () => void, Partial<MenuHost>]>([
      ['an account', () => mkdirSync(join(dir, 'data', 'sessions', 'zalo', 'z'), { recursive: true }), {}],
      ['an answer in the database', () => withStore((store) => store.saveResults('zalo', new Map([['+84901234567', 'yes']]), NOW)), { readStore }],
      ['an account in the database', () => withStore((store) => store.saveAccount({ ...store.getAccount('zalo', 'z'), usedToday: 1 })), { readStore }],
      ['a damaged database', () => { mkdirSync(join(dir, 'data')); writeFileSync(join(dir, 'data', 'checker.db'), 'damaged'); }, { readStore }],
      ['settings that cannot be read', () => {}, { loadConfig: () => { throw new Error('bad json'); } }],
      ['a source checkout', () => {}, { saveLanguage: undefined }],
    ])('%s: straight to the main menu, in English', async (_name, prepare, more) => {
      prepare();
      const screen = await walk(['0'], more);
      expect(screen).toContain('0. Quit');
      expect(saved).toEqual([]);
    });

    it('the empty database that the installer leaves behind (its doctor looks into it) is no earlier use', async () => {
      withStore(() => {});
      const screen = await walk(['1', '0', '0'], { readStore });
      expect(screen).toContain(QUESTION);
      expect(saved).toEqual(['en']);
    });

    it('the welcome leads to the login and to the guide, and from there to the main menu', async () => {
      const login = await walk(['2', '1', 'b', '0']);
      expect(login).toContain(vi('loginPickApp'));
      expect(login).toContain(vi('homeNoAccount'));
      rmSync(join(dir, 'data'), { recursive: true });
      const guide = await walk(['2', '', '0'], { langFlag: 'vi' });
      expect(guide).toContain(vi('guideAccountsText'));
      expect(guide).toContain(vi('homeNoAccount'));
    });
  });

  describe('the unfinished run', () => {
    const accountViews = (): AccountView[] => [account('telegram', 'a')];
    const base = { langFlag: 'vi', saveLanguage: undefined };
    const settle = async (condition: () => boolean): Promise<void> => {
      for (let tries = 0; tries < 400 && !condition(); tries += 1) await new Promise((resolve) => setImmediate(resolve));
      expect(condition()).toBe(true);
    };

    it('the menu is there while the list is still being read; then the row gets its name', async () => {
      const tty = fakeTty();
      const reading = Promise.withResolvers<Job | undefined>();
      const data: Partial<HostData> = { accountViews, lastJob: () => reading.promise };
      const done = runMenu(hostOf(tty.io, { ...base, env: { TERM: 'xterm' }, data }));
      const seen = (): string => stripAnsi(tty.screen());
      await settle(() => seen().includes(`❯ C ${vi('homeJobReading')}`));
      expect(seen()).toContain(`1 ${vi('menuCheck')}`);
      reading.resolve(job());
      await settle(() => seen().includes('❯ C Làm tiếp khách hàng.xlsx (còn 90 lượt)'));
      await tty.send('0');
      expect(await done).toBe(0);
    });

    it('nothing to continue leaves the menu as it is, and so does a history that cannot be read', async () => {
      for (const lastJob of [async () => undefined, async () => Promise.reject(new Error('disk'))]) {
        const screen = await walk(['c', '0'], { ...base, data: { accountViews, lastJob } });
        expect(screen).toContain('không có lựa chọn "c"');
        expect(screen).not.toContain('Làm tiếp');
      }
    });

    it('is not looked for without a login: nothing could go on with it', async () => {
      let asked = 0;
      const lastJob = async (): Promise<Job> => { asked += 1; return job(); };
      const screen = await walk(['0'], { ...base, data: { accountViews: () => [account('telegram', 'a', { state: 'no_session' })], lastJob } });
      expect(asked).toBe(0);
      expect(screen).not.toContain('Làm tiếp');
    });
  });

  it('broken settings: shows the file in its folder, and says so when that fails', async () => {
    const shownPaths: string[] = [];
    const loadConfigFails = (): never => { throw new Error('bad json'); };
    const revealPath = async (path: string): Promise<boolean> => { shownPaths.push(path); return false; };
    const screen = await walk(['2', '0'], { langFlag: 'vi', loadConfig: loadConfigFails, revealPath });
    expect(shownPaths).toEqual([join(dir, 'config.json')]);
    expect(screen).toContain(vi('homeConfigShowFailed'));
  });
});
