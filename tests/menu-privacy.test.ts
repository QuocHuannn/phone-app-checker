import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LANGS, translator, type Lang } from '../src/i18n/index.ts';
import { acquireRunLock } from '../src/lock.ts';
import { recentsFor, type MenuHost } from '../src/menu/context.ts';
import { back, go } from '../src/menu/nav.ts';
import type { PersonErased } from '../src/menu/data.ts';
import { agePanel, erasedPanel, personPanel, privacyPanel, privacyScreen, tidiedPanel } from '../src/menu/privacy.ts';
import { panelLines, type Panel } from '../src/menu/widgets.ts';
import type { Traces } from '../src/privacy.ts';
import { Store } from '../src/store.ts';
import { createUi, displayWidth, PLAIN_UI, stripAnsi, type Ui } from '../src/ui.ts';
import { filesWith } from './helpers/command-env.ts';
import { scriptedTerminal } from './helpers/menu-io.ts';
import { realMenu } from './helpers/real-menu.ts';
import { homeEnv } from './helpers/home-env.ts';

const DAY = 24 * 60 * 60 * 1000;
const PERSON = '+84901234567';
const DIGITS = '901234567';
const MASKED = '+8490****567';

let dir: string;
let dataDir: string;
let list: string;

/** One recent and one old person, a copy from an upgrade, and the recent person's own list in the history and the recent files. */
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pac-menu-privacy-'));
  dataDir = join(dir, 'app', 'data');
  list = join(dir, `khach-0${DIGITS}.csv`);
  mkdirSync(join(dataDir, 'sessions', 'zalo', 'shop'), { recursive: true });
  writeFileSync(join(dir, 'app', 'checker.config.json'), JSON.stringify({ configVersion: 3, dataDir: 'data' }));
  writeFileSync(list, `phone\n0${DIGITS}\n`);
  const now = Date.now();
  const store = Store.open(dataDir);
  store.saveResults('telegram', new Map([[PERSON, 'yes']]), now - 5 * DAY);
  store.saveResults('zalo', new Map([[PERSON, 'not_found']]), now - 5 * DAY);
  store.saveResults('zalo', new Map([['+84987654321', 'yes']]), now - 200 * DAY);
  store.close();
  copyFileSync(join(dataDir, 'checker.db'), join(dataDir, 'checker.db.v3.bak'));
  writeFileSync(join(dataDir, 'runs.json'), JSON.stringify({ version: 1, runs: [{ at: now - 5 * DAY, csv: list, apps: ['zalo'], rows: 1, report: join(dir, 'gone.csv') }] }));
  writeFileSync(join(dataDir, 'recent-files.json'), JSON.stringify({ enabled: true, files: [{ path: list, at: now }] }));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function open(answers: string[], { lang = 'en', change }: { lang?: Lang; change?: Partial<MenuHost> } = {}) {
  const terminal = scriptedTerminal(answers);
  const menu = realMenu(terminal.io, { ...homeEnv(dir), TERM: 'dumb', PHONE_APP_CHECKER_HOME: join(dir, 'app') }, lang, change);
  return {
    menu,
    /** Every answer has to be asked for. */
    run: async () => {
      const nav = await privacyScreen(menu);
      expect(terminal.remaining()).toEqual([]);
      return { nav, screen: terminal.screen().replace(/\s+/g, ' ') };
    },
  };
}

const stored = (e164: string): number => {
  const store = Store.open(dataDir);
  try {
    return store.traces({ e164 }).answers;
  } finally {
    store.close();
  }
};

describe('erase one person', () => {
  it('shows what is stored, erases it after a yes, and names the file that still has the number', async () => {
    const { menu, run } = open(['1', '0901 234 567', 'y', '1', 'b']);
    // Opened before, as on the way through the check: its copy in memory must not bring the path back.
    recentsFor(menu, menu.host.loadConfig())?.listWithMissing();
    const { nav, screen } = await run();
    expect(nav).toEqual(back);
    expect(screen).toContain(`Stored on this computer about ${MASKED}: saved answers: 2 answers from: telegram, zalo copies of the database kept by an upgrade: 1`);
    expect(screen).toContain('entries in the run history: 1');
    expect(screen).toContain(`Erase ${MASKED} for good? (y/N`);
    expect(screen).toContain('Step 6 of 6');
    expect(screen).toContain(`${MASKED} is erased`);
    // Without blanks: a path is longer than the window and broken anywhere.
    const text = screen.replaceAll(' ', '');
    expect(text).toContain('khach-09012****567.csv(containsthenumber)');
    expect(screen).toContain('it will be looked up again');
    // Everything after the example in the question for the number.
    expect(text.slice(text.indexOf('Storedonthiscomputer'))).not.toContain(DIGITS);
    expect(readFileSync(list, 'utf8')).toContain(DIGITS);

    recentsFor(menu, menu.host.loadConfig())?.add('/other.csv');
    expect(filesWith(dataDir, DIGITS)).toEqual([]);
    expect(stored('+84987654321')).toBe(1);
  });

  it('asks again for a number that is none, and offers a search when nothing is stored', async () => {
    const { screen } = await open(['1', '12', '0912345678', '', 'b']).run();
    expect(screen).toContain('This is not a valid phone number');
    // The copy of an upgrade holds everybody.
    expect(screen).toContain('copies of the database kept by an upgrade: 1');
    rmSync(join(dataDir, 'checker.db.v3.bak'));
    expect((await open(['1', '0912345678', '', 'b']).run()).screen).toContain('No answer, log or history entry about +8491****678 was found.');
  });

  it('leads to the accounts when a login still has the number', async () => {
    writeFileSync(join(dataDir, 'sessions', 'zalo', 'shop', 'contacts.json'), `"0${DIGITS}"`);
    const { nav, screen } = await open(['1', PERSON, 'y', '1']).run();
    expect(screen).toContain(`${MASKED} is not completely erased yet`);
    expect(screen).toContain('the login of the zalo account "shop"');
    expect(nav).toEqual(go('accounts'));
  });

  it('says in the language of the menu that another window is busy, and goes on once it is done', async () => {
    const lock = acquireRunLock(dataDir);
    let tries = 0;
    const { menu, run } = open(['1', PERSON, 'c', '1', '1', 'b'], { lang: 'vi' });
    const { erasePerson } = menu.data;
    menu.data.erasePerson = (...args) => {
      tries += 1;
      if (tries === 2) lock.release();
      return erasePerson(...args);
    };
    const { screen } = await run();
    expect(tries).toBe(2);
    expect(screen).toContain('Cửa sổ khác đang chạy Một cửa sổ khác đang kiểm tra hoặc đăng nhập.');
    expect(screen).toContain('Chưa thay đổi gì.');
    expect(screen).not.toContain('Another check');
    expect(stored(PERSON)).toBe(0);
  });
});

describe('clean up old answers', () => {
  it('counts before it asks, deletes only what is older, and leaves the files of the user', async () => {
    const { screen } = await open(['2', '2', 'y', '1', 'b']).run();
    expect(screen).toMatch(/Older than 180 days.*people: 1 saved answers: 1.*Delete all of this for good\?.*Step 5 of 5.*Old answers are cleaned up/);
    expect(stored('+84987654321')).toBe(0);
    expect(stored(PERSON)).toBe(2);
  });

  it('takes a typed number of days, and says when nothing is that old', async () => {
    rmSync(join(dataDir, 'checker.db.v3.bak'));
    const { screen } = await open(['2', '4', '0', 'x', '400', 'b', 'b']).run();
    expect(screen.split('Type the days as a whole number').length - 1).toBe(2);
    expect(screen).toContain('Nothing stored is older than 400 days.');
  });
});

it.each([
  ['the screen', ['b']],
  ['the number', ['1', 'b', 'b']],
  ['the question about a person', ['1', PERSON, 'b', 'b']],
  ['Enter alone at that question', ['1', PERSON, '', 'b']],
  ['the ages', ['2', 'b', 'b']],
  ['the typed age', ['2', '4', 'b', 'b', 'b']],
  ['the question about old answers', ['2', '1', 'b', 'b', 'b']],
  ['Enter alone at that one', ['2', '1', '', 'b', 'b']],
])('leaving at %s deletes nothing', async (_name, answers) => {
  const touched = (): never => {
    throw new Error('must not be called');
  };
  const { nav, screen } = await open(answers, { change: { data: { erasePerson: touched, purgeOlder: touched } } }).run();
  expect(nav).toEqual(back);
  expect(screen).not.toContain('must not be called');
  expect(stored(PERSON)).toBe(2);
});

it('an error is worded, can be tried again and given up', async () => {
  let tries = 0;
  const findOlder = async (): Promise<Traces> => {
    tries += 1;
    throw new Error('the disk is gone');
  };
  const { screen } = await open(['2', '1', '1', 'b', 'b'], { change: { data: { findOlder } } }).run();
  expect(tries).toBe(2);
  expect(screen).toContain('This did not work the disk is gone');
});

describe('the panels', () => {
  const window = (columns: number, rows: number): Ui => createUi({ isTTY: true, columns, rows }, { TERM: 'xterm-256color' });
  const TIERS: [string, Ui][] = [['80x24', window(80, 24)], ['60x18', window(60, 18)], ['plain', PLAIN_UI]];
  const none: Traces = { people: 0, answers: 0, attempts: 0, backups: 0, logs: 0, runs: 0, recentFiles: 0 };
  const everything: Traces = { people: 1, answers: 2, attempts: 3, backups: 1, logs: 4, runs: 5, recentFiles: 6 };
  const partly: PersonErased = {
    removed: everything,
    databaseProblem: 'database is locked',
    left: { accounts: [{ app: 'zalo', name: 'shop' }], files: ['checker.db'] },
    userFiles: [{ path: `/khach-0${DIGITS}.csv`, contains: true }, { path: '/ket-qua.xlsx', contains: undefined }, { path: '/khac.csv', contains: false }],
    isErased: false,
    masked: MASKED,
    mask: (text) => text.replaceAll(`0${DIGITS}`, '0901****567'),
  };

  function draw<V>(panel: Panel<V>, ui: Ui, lang: Lang): string {
    const lines = panelLines(panel, ui, translator(lang)).map(stripAnsi);
    for (const line of lines) expect(displayWidth(line)).toBeLessThan(ui.columns);
    if (ui.rich) expect(lines.length).toBeLessThan(ui.rows);
    return lines.join('\n').replace(/\n│ ?/g, '\n').replace(/\s+/g, ' ');
  }

  it.each(TIERS)('%s: what is left comes first, with the ways on', (_name, ui) => {
    const text = draw(erasedPanel(partly, ui, translator('vi')), ui, 'vi');
    expect(text).toContain(`Chưa xóa hết ${MASKED}`);
    expect(text).toContain('chưa dọn được file dữ liệu');
    expect(text).toContain('tài khoản "shop" (zalo)');
    for (const label of ['Mở phần tài khoản để xóa tài khoản', 'Thử lại', 'Xong']) expect(text).toContain(label);
    expect(text).not.toContain(DIGITS);
  });

  it('plain: nothing of the outcome is missing', () => {
    const text = draw(erasedPanel(partly, PLAIN_UI, translator('vi')), PLAIN_UI, 'vi');
    for (const fact of ['checker.db', '/khach-0901****567.csv (có số này)', '/ket-qua.xlsx (không tìm bên trong được', 'không có số này: 1', 'kết quả đã lưu: 2', 'Những nơi không xóa được', 'nó sẽ lại được tra']) expect(text).toContain(fact);
  });

  it.each(LANGS)('%s: every panel fits both windows, and what to choose is always visible', (lang) => {
    const tr = translator(lang);
    const phone = { e164: PERSON, country: 'VN' as const };
    for (const [, ui] of TIERS) {
      draw(personPanel({ phone, masked: MASKED, stored: everything }, ['telegram', 'zalo'], tr), ui, lang);
      draw(personPanel({ phone, masked: MASKED, stored: none }, [], tr), ui, lang);
      expect(draw(privacyPanel('/data', tr, tr('privCancelled')), ui, lang)).toContain(tr('privTidy'));
      expect(draw(agePanel(tr), ui, lang)).toContain(tr('privAgeOther'));
      expect(draw(erasedPanel(partly, ui, tr), ui, lang)).toContain(tr('privDone'));
      expect(draw(tidiedPanel({ removed: everything, databaseProblem: 'x', notDeleted: ['/a.log'], userFiles: ['/list.csv'] }, ui, tr), ui, lang)).toContain(tr('privTryAgain'));
    }
  });
});
