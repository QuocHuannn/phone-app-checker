import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LANGS, translator } from '../src/i18n/index.ts';
import type { MenuHost } from '../src/menu/context.ts';
import type { AppSettingView } from '../src/menu/data.ts';
import { back, go } from '../src/menu/nav.ts';
import { appSettingsPanel, settingsPanel, settingsScreen, type SettingsFacts } from '../src/menu/settings.ts';
import { panelLines, type Panel } from '../src/menu/widgets.ts';
import { createUi, displayWidth, PLAIN_UI, stripAnsi, type Ui } from '../src/ui.ts';
import { fakeTty } from './helpers/fake-tty.ts';
import { scriptedTerminal } from './helpers/menu-io.ts';
import { realMenu } from './helpers/real-menu.ts';
import { homeEnv } from './helpers/home-env.ts';

let dir: string;
let file: string;
const env = (): NodeJS.ProcessEnv => ({ ...homeEnv(dir), TERM: 'dumb', PHONE_APP_CHECKER_HOME: join(dir, 'app') });
const saved = () => JSON.parse(readFileSync(file, 'utf8'));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pac-menu-settings-'));
  file = join(dir, 'app', 'checker.config.json');
  mkdirSync(join(dir, 'app', 'data', 'sessions', 'zalo', 'shop'), { recursive: true });
  writeFileSync(file, JSON.stringify({ configVersion: 3, dataDir: 'data' }));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Answer the numbered lists and the questions of the settings; every answer has to be asked for. */
async function answer(answers: string[], change: Partial<MenuHost> = {}) {
  const terminal = scriptedTerminal(answers);
  const menu = realMenu(terminal.io, env(), 'en', change);
  const nav = await settingsScreen(menu);
  expect(terminal.remaining()).toEqual([]);
  return { nav, menu, screen: terminal.screen().replace(/\s+/g, ' ') };
}

const app = (name: AppSettingView['app'], dailyCap: number, standardCap: number, more: Partial<AppSettingView> = {}): AppSettingView => ({
  app: name,
  enabled: true,
  dailyCap,
  standardCap,
  isAboveStandard: dailyCap > standardCap,
  accounts: 1,
  ...more,
});
const APPS = [app('telegram', 200, 200), app('whatsapp', 300, 300, { accounts: 0 }), app('zalo', 80, 30), app('viber', 1000, 1000, { enabled: false }), app('line', 50, 50, { enabled: false }), app('threema', 100, 100, { enabled: false }), app('matrix', 100, 100, { enabled: false })];
const FACTS: SettingsFacts = { apps: APPS, theme: 'auto', lang: 'vi', isRemembering: true, dataDir: '/Users/lan/Library/Application Support/phone-app-checker/data', configFile: '/Users/lan/Library/Application Support/phone-app-checker/checker.config.json' };

const window = (columns: number, rows: number): Ui => createUi({ isTTY: true, columns, rows }, { TERM: 'xterm-256color' });
const TIERS: [string, Ui][] = [['80x24', window(80, 24)], ['60x18', window(60, 18)], ['plain', PLAIN_UI]];

/** The panel as text, after checking that it fits. */
function draw<V>(panel: Panel<V>, ui: Ui, tr = translator('vi'), focus = 0): string {
  const lines = panelLines(panel, ui, tr, { focus }).map(stripAnsi);
  for (const line of lines) expect(displayWidth(line)).toBeLessThan(ui.columns);
  if (ui.rich) expect(lines.length).toBeLessThan(ui.rows);
  return lines.join('\n').replace(/\n│ ?/g, '\n').replace(/\s+/g, ' ');
}

describe('the panels', () => {
  it.each(TIERS)('%s: every setting has its value, and the paths are whole', (_name, ui) => {
    const text = draw(settingsPanel(FACTS, ui, translator('vi')), ui);
    for (const fact of ['App và hạn mức mỗi ngày telegram, whatsapp, zalo', 'Ngôn ngữ Tiếng Việt', 'Ghi nhớ file gần đây bật', FACTS.dataDir, FACTS.configFile]) expect(text).toContain(fact);
  });

  it.each(TIERS)('%s: the risk, every limit beside the recommended one, and what is wrong with the row in focus', (_name, ui) => {
    const panel = appSettingsPanel(APPS, ui, translator('vi'), { at: 'zalo', text: 'vừa lưu' });
    const text = draw(panel, ui, translator('vi'), 2);
    expect(text).toMatch(/zalo \S+ bật \S+ 80 30 1/);
    expect(text).toMatch(/matrix (○|\[ \]) tắt 100 100 1/);
    expect(text).toContain('vừa lưu');
    expect(text).toContain('Cao hơn mức nên để là 30 người mỗi ngày');
    expect(draw(panel, ui, translator('vi'), 0)).toContain('tài khoản càng dễ bị app hạn chế hoặc khóa');
    expect(draw(panel, ui, translator('vi'), 1)).toContain('Chưa đăng nhập tài khoản whatsapp nào');
  });

  it.each(LANGS)('%s fits both windows', (lang) => {
    for (const [, ui] of TIERS) {
      draw(settingsPanel(FACTS, ui, translator(lang)), ui, translator(lang));
      expect(draw(appSettingsPanel(APPS, ui, translator(lang)), ui, translator(lang), 6)).toContain('matrix');
    }
  });
});

describe('apps and limits', () => {
  it('turns an app off and on again, and says what is saved', async () => {
    const { screen, nav } = await answer(['1', '3', '3', '3', 'b', 'b']);
    expect(nav).toEqual(back);
    expect(saved().apps.zalo).toEqual({ enabled: false });
    expect(screen).toContain('Saved: zalo is off.');
    expect(screen).toContain('Saved: zalo is on.');
  });

  it('Space does it too on a terminal with single keys', async () => {
    const tty = fakeTty({ columns: 80, rows: 24 });
    const pending = settingsScreen(realMenu(tty.io, { ...env(), TERM: 'xterm-256color' }, 'en'));
    for (const key of ['\r', ' ', 'b', 'b']) await tty.send(key);
    expect(await pending).toEqual(back);
    expect(saved().apps.telegram).toEqual({ enabled: false });
  });

  it('asks for a limit until it is a number, and saves one up to the recommended without a question', async () => {
    const { screen } = await answer(['1', 'e3', 'many', '0', '1.5', '25', 'b', 'b']);
    expect(saved().apps.zalo).toEqual({ dailyCap: 25 });
    expect(screen.split('must be a whole number, 1 or more').length - 1).toBe(3);
    expect(screen).toContain('recommended 30');
    expect(screen).toContain('Saved: each zalo account looks up at most 25 people a day.');
  });

  it('a limit above the recommended one needs a yes: Enter alone is no', async () => {
    const before = readFileSync(file, 'utf8');
    const refused = await answer(['1', 'e3', '80', '', 'b', 'b']);
    expect(refused.screen).toContain('80 a day is more than the recommended 30. zalo may restrict the account or block it for good.');
    expect(refused.screen).toContain('Nothing was changed.');
    expect(readFileSync(file, 'utf8')).toBe(before);
    await answer(['1', 'e3', '80', 'y', 'b', 'b']);
    expect(saved().apps.zalo).toEqual({ dailyCap: 80 });
    // Coming down is a step to safety, even when it is still above.
    await answer(['1', 'e3', '50', 'b', 'b']);
    expect(saved().apps.zalo).toEqual({ dailyCap: 50 });
  });

  it.each([[['1', 'b', 'b']], [['1', 'e3', 'b', 'b', 'b']], [['1', 'e3', '', 'b', 'b']], [['1', 'e3', '80', 'b', 'b', 'b']], [['4', 'b', 'b']], [['4', '', 'b']]])('going back at %j changes nothing', async (answers) => {
    const before = readFileSync(file, 'utf8');
    const { menu } = await answer(answers);
    expect(readFileSync(file, 'utf8')).toBe(before);
    expect(menu.recents?.files?.enabled).toBe(true);
  });

  it('a save that fails says why, and the old value stays on the screen', async () => {
    const saveAppSettings = (): void => {
      throw new Error('the disk is full');
    };
    const { screen } = await answer(['1', '3', 'e3', '20', 'b', 'b'], { data: { saveAppSettings } });
    expect(screen.split('Not saved, so nothing has changed. Reason: the disk is full').length - 1).toBe(2);
    expect(screen).not.toContain('Saved:');
    expect(screen).not.toMatch(/zalo \[ \] off/);
  });
});

describe('theme, language and recent files', () => {
  it('goes through the four themes and saves each', async () => {
    const themes: string[] = [];
    const { screen, menu } = await answer(['2', '2', '2', '2', 'b'], { saveTheme: (theme) => void themes.push(theme) });
    expect(themes).toEqual(['dark', 'light', 'high-contrast', 'auto']);
    expect(menu.themeOverride).toBe(true);
    expect(screen).toContain('Theme saved.');
    expect(screen).toContain('Theme High contrast');
  });

  it('keeps the old theme when saving fails, and lasts for the session where there is no place to save', async () => {
    const saveTheme = (): void => {
      throw new Error('the disk is full');
    };
    const failed = await answer(['2', 'b'], { saveTheme });
    expect(failed.screen).toContain('Not saved, so nothing has changed. Reason: the disk is full');
    expect(failed.menu).toMatchObject({ themeMode: 'auto', themeOverride: false });
    const session = await answer(['2', 'b'], { saveTheme: undefined });
    expect(session.screen).toContain('Changed until you close the program.');
    expect(session.menu).toMatchObject({ themeMode: 'dark', themeOverride: true });
  });

  it('opens the language screen', async () => {
    expect((await answer(['3'])).nav).toEqual(go('language'));
  });

  it('stops remembering files after a yes, and starts again', async () => {
    const recent = () => JSON.parse(readFileSync(join(dir, 'app', 'data', 'recent-files.json'), 'utf8'));
    expect((await answer(['4', 'y', 'b'])).screen).toContain('Recent files cleared; remembering is now off.');
    expect(recent().enabled).toBe(false);
    expect((await answer(['4', 'b'])).screen).toContain('Files you use from now on are remembered.');
    expect(recent().enabled).toBe(true);
  });

  it('a configuration that cannot be read is explained', async () => {
    writeFileSync(file, '{');
    const { nav, screen } = await answer([]);
    expect(nav).toEqual(back);
    expect(screen).toContain('Cannot read the configuration');
  });
});
