import { parseDailyCap, type AppSettings } from '../config-write.ts';
import { LANGUAGE_NAMES, translator, type Lang, type MessageKey, type Translator } from '../i18n/index.ts';
import type { App } from '../types.ts';
import { createUi, resolveTheme, THEME_MODES, type ThemeMode, type Ui, type UiStream } from '../ui.ts';
import { configOrReport, errorText, recentsFor, shown, t, type MenuContext } from './context.ts';
import type { AppSettingView } from './data.ts';
import { back, go, type Nav } from './nav.ts';
import { askText, confirm } from './prompts.ts';
import { showPanel, type Panel, type PanelRow, type Text } from './widgets.ts';

const THEME_LABEL: Record<ThemeMode, MessageKey & `theme${string}`> = {
  auto: 'themeAuto',
  dark: 'themeDark',
  light: 'themeLight',
  'high-contrast': 'themeHighContrast',
};

export type SettingId = 'apps' | 'theme' | 'language' | 'recents';

/** What the settings are now. */
export interface SettingsFacts {
  apps: readonly AppSettingView[];
  theme: ThemeMode;
  lang: Lang;
  /** Whether recent files are remembered. */
  isRemembering: boolean;
  dataDir: string;
  configFile: string;
}

/** What came of the last change. It stands under its row, where the user is looking, and goes when the highlight moves on. */
export interface Said<V> {
  at: V;
  text: Text;
}

const saidAt = <V>(said: Said<V> | undefined, at: V): Text[] => (said?.at === at ? [said.text] : []);

const good = (ui: Ui, text: string): Text => ({ text: `${ui.icons.ok} ${text}`, paint: ui.green });
const bad = (ui: Ui, text: string): Text => ({ text: `${ui.icons.fail} ${text}`, paint: ui.red });

const nextTheme = (theme: ThemeMode): ThemeMode => THEME_MODES[(THEME_MODES.indexOf(theme) + 1) % THEME_MODES.length] as ThemeMode;

/** Every setting with its value; the two paths can only be read. */
export function settingsPanel(facts: SettingsFacts, ui: Ui, tr: Translator, said?: Said<SettingId>): Panel<SettingId> {
  const { apps, theme, lang, isRemembering, dataDir, configFile } = facts;
  const inUse = apps.filter(({ enabled }) => enabled).map(({ app }) => app);
  const row = (value: SettingId, label: string, now: Text, detail: string): PanelRow<SettingId> => ({ value, cells: [label, now], detail: [...saidAt(said, value), detail] });
  return {
    title: tr('settingsTitle'),
    rows: [
      row('apps', tr('settingsApps'), inUse.length > 0 ? inUse.join(', ') : { text: tr('settingsAppsNone'), paint: ui.yellow }, tr('settingsAppsChoose')),
      row('theme', tr('settingsTheme'), tr(THEME_LABEL[theme]), tr('settingsThemeNext', { mode: tr(THEME_LABEL[nextTheme(theme)]) })),
      row('language', tr('settingsLanguage'), LANGUAGE_NAMES[lang], tr('settingsLanguageChoose')),
      row('recents', tr('settingsRecents'), tr(isRemembering ? 'settingsRecentsOn' : 'settingsRecentsOff'), tr(isRemembering ? 'settingsRecentsClear' : 'settingsRecentsStart')),
    ],
    notes: [tr('settingsDataDir', { path: shown(dataDir) }), tr('settingsConfigFile', { path: shown(configFile) })],
  };
}

/** Every app with its switch and its daily limit, below what a higher limit can lead to. */
export function appSettingsPanel(apps: readonly AppSettingView[], ui: Ui, tr: Translator, said?: Said<App>): Panel<App> {
  const { icons } = ui;
  return {
    title: tr('settingsApps'),
    body: [tr('settingsAppsIntro'), { text: `${icons.warn} ${tr('settingsLimitRisk')}`, paint: ui.yellow }],
    columns: [
      { title: tr('dashColApp') },
      { title: tr('settingsColUse') },
      { title: tr('settingsColLimit'), align: 'right' },
      { title: tr('settingsColStandard'), align: 'right' },
      { title: tr('settingsColAccounts'), align: 'right' },
    ],
    rows: apps.map(({ app, enabled, dailyCap, standardCap, isAboveStandard, accounts }) => ({
      value: app,
      cells: [
        app,
        enabled ? { text: `${icons.ready} ${tr('settingsUseOn')}`, paint: ui.green } : `${icons.empty} ${tr('settingsUseOff')}`,
        isAboveStandard ? { text: `${icons.warn} ${dailyCap}`, paint: ui.yellow } : String(dailyCap),
        String(standardCap),
        String(accounts),
      ],
      detail: [
        ...saidAt(said, app),
        ...(isAboveStandard ? [{ text: `${icons.warn} ${tr('settingsLimitAbove', { app, standard: standardCap })}`, paint: ui.yellow }] : []),
        ...(enabled && accounts === 0 ? [tr('settingsNoAccount', { app })] : []),
      ],
      keys: [{ key: 'e', label: tr('settingsEditLimit') }],
    })),
    enterLabel: tr('settingsToggle'),
  };
}

/** Ask for another daily limit; `undefined` when it stays as it is. Going above the recommended one takes a yes. */
async function askLimit(menu: MenuContext, { app, dailyCap, standardCap }: AppSettingView): Promise<number | undefined> {
  const typed = await askText(menu, {
    question: t(menu, 'settingsLimitField', { app, standard: standardCap }),
    fallback: String(dailyCap),
    problem: (answer) => (parseDailyCap(answer) === undefined ? t(menu, 'settingsCapInvalid') : undefined),
  });
  const limit = typed === undefined ? undefined : parseDailyCap(typed);
  if (limit === undefined || limit === dailyCap) return undefined;
  if (limit > Math.max(dailyCap, standardCap)) {
    const { ui } = menu;
    menu.say(ui.yellow(`${ui.icons.warn} ${t(menu, 'settingsLimitRaise', { app, limit, standard: standardCap })}`));
    if ((await confirm(menu, t(menu, 'settingsLimitRaiseAsk'), false)) !== true) return undefined;
  }
  return limit;
}

/** Save a change of one app; the text says what the app does now, or why everything stayed as it was. */
function saveApp(menu: MenuContext, app: App, change: AppSettings): Text {
  try {
    menu.data.saveAppSettings(app, change);
  } catch (error) {
    return bad(menu.ui, t(menu, 'settingsSaveFailed', { reason: errorText(menu, error) }));
  }
  const { enabled, dailyCap } = change;
  if (dailyCap !== undefined) return good(menu.ui, t(menu, 'settingsNowLimit', { app, limit: dailyCap }));
  return good(menu.ui, t(menu, enabled === true ? 'settingsNowOn' : 'settingsNowOff', { app }));
}

async function editApps(menu: MenuContext): Promise<void> {
  let said: Said<App> | undefined;
  // The file is read again every time: it can be edited by hand meanwhile.
  while (configOrReport(menu) !== undefined) {
    const apps = menu.data.appSettings();
    const result = await showPanel(menu, appSettingsPanel(apps, menu.ui, translator(menu.lang), said), { focus: said?.at });
    const chosen = apps.find(({ app }) => app === result?.value);
    if (result === undefined || chosen === undefined) return;
    const { app, enabled } = chosen;
    if (result.key === undefined) {
      said = { at: app, text: saveApp(menu, app, { enabled: !enabled }) };
      continue;
    }
    const dailyCap = await askLimit(menu, chosen);
    said = { at: app, text: dailyCap === undefined ? t(menu, 'privCancelled') : saveApp(menu, app, { dailyCap }) };
  }
}

/** Switch to the next theme. Without a place to save it, it lasts for this session; when saving fails, the old one stays. */
function changeTheme(menu: MenuContext): Text {
  const { host } = menu;
  const theme = nextTheme(menu.themeMode);
  try {
    host.saveTheme?.(theme);
  } catch (error) {
    return bad(menu.ui, t(menu, 'settingsSaveFailed', { reason: errorText(menu, error) }));
  }
  menu.themeMode = theme;
  menu.themeOverride = true;
  menu.ui = createUi(host.io.output as UiStream, host.env, resolveTheme(theme, host.env));
  return good(menu.ui, t(menu, host.saveTheme === undefined ? 'settingsSessionOnly' : 'settingsThemeSaved'));
}

/** "7 Settings": apps and daily limits, theme, language, recent files, and where the data is. */
export async function settingsScreen(menu: MenuContext): Promise<Nav> {
  let said: Said<SettingId> | undefined;
  for (;;) {
    const cfg = configOrReport(menu);
    if (cfg === undefined) return back;
    const recents = recentsFor(menu, cfg);
    const facts: SettingsFacts = {
      apps: menu.data.appSettings(),
      theme: menu.themeMode,
      lang: menu.lang,
      isRemembering: recents?.enabled === true,
      dataDir: cfg.dataDir,
      configFile: menu.host.configFile(),
    };
    const picked = (await showPanel(menu, settingsPanel(facts, menu.ui, translator(menu.lang), said), { focus: said?.at }))?.value;
    switch (picked) {
      case undefined:
        return back;
      case 'language':
        return go('language');
      case 'apps':
        await editApps(menu);
        said = undefined;
        break;
      case 'theme':
        said = { at: picked, text: changeTheme(menu) };
        break;
      case 'recents':
        if (!facts.isRemembering) {
          recents?.enable();
          said = { at: picked, text: good(menu.ui, t(menu, 'settingsRecentsStarted')) };
        } else if (await confirm(menu, t(menu, 'recentConfirm'), false)) {
          recents?.disable();
          said = { at: picked, text: good(menu.ui, t(menu, 'recentCleared')) };
        } else said = { at: picked, text: t(menu, 'privCancelled') };
        break;
    }
  }
}
