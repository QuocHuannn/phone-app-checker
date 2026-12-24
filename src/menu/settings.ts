import type { Config } from '../config.ts';
import { LANGS, LANGUAGE_NAMES, parseLang, type Lang, type MessageKey } from '../i18n/index.ts';
import { askVisible } from '../prompt.ts';
import { canSelect, selectMenu, type SelectItem } from '../select.ts';
import { createUi, resolveTheme, THEME_MODES, type ThemeMode, type UiStream } from '../ui.ts';
import { configOrReport, errorText, recentsFor, shown, t, type MenuContext } from './context.ts';
import { back, go, type Nav } from './nav.ts';
import { BACK_CHAR, backHint, confirm, pickRow } from './prompts.ts';

/** The translated name of each `theme` preference value, for the Settings row. */
const THEME_LABEL: Record<ThemeMode, MessageKey> = {
  auto: 'themeAuto',
  dark: 'themeDark',
  light: 'themeLight',
  'high-contrast': 'themeHighContrast',
};

/** Switch the menu to `picked` and save the choice when the host can; a failed save keeps it for this session and says so. */
function applyLanguage(menu: MenuContext, picked: Lang): void {
  const { host, say } = menu;
  menu.lang = picked;
  say(t(menu, 'languageChanged', { language: LANGUAGE_NAMES[picked] }));
  try {
    if (host.saveLanguage === undefined) throw new Error('nowhere to save the language');
    host.saveLanguage(picked);
  } catch {
    say(t(menu, 'languageSaveFailed'));
  }
}

/**
 * Choose a language (each in its own script, current one starred) and switch to it: an arrow-key list on a rich terminal,
 * else a numbered list where a number, code or name works. The choice is saved when the host can; a failed save keeps it
 * for this session and says so, it never ends the menu. Enter on an empty answer (q / Esc / b in the list) goes back.
 */
export async function languageScreen(menu: MenuContext): Promise<Nav> {
  const { host, say } = menu;
  if (canSelect(host.io, menu.ui)) {
    const rows = LANGS.map((code, index): SelectItem<Lang> => ({
      value: code,
      label: `${LANGUAGE_NAMES[code]}${code === menu.lang ? ' *' : ''}`,
      key: String(index + 1),
    }));
    const picked = await pickRow(menu, t(menu, 'languageHeader'), rows, backHint(menu), LANGS.indexOf(menu.lang));
    if (picked !== undefined) applyLanguage(menu, picked);
    return back;
  }
  say(t(menu, 'languageHeader'));
  LANGS.forEach((code, index) => say(`  ${index + 1}. ${LANGUAGE_NAMES[code]}${code === menu.lang ? ' *' : ''}`));
  for (;;) {
    const answer = (await askVisible(t(menu, 'languagePrompt', { max: LANGS.length }), host.io)).trim();
    if (answer === '') return back;
    const picked =
      (/^\d+$/.test(answer) ? LANGS[Number(answer) - 1] : undefined) ??
      parseLang(answer) ??
      LANGS.find((code) => LANGUAGE_NAMES[code].toLowerCase() === answer.toLowerCase());
    if (picked === undefined) {
      say(t(menu, 'languageUnknown', { input: shown(answer) }));
      continue;
    }
    applyLanguage(menu, picked);
    return back;
  }
}

/** One row of the Settings screen: an action when `enabled`, a read-only fact when not. */
interface SettingRow {
  value: 'theme' | 'language' | 'recents' | 'dataDir' | 'configFile';
  label: string;
  detail?: string;
  enabled: boolean;
}

/** The Settings screen's rows, in order: theme, language, recents, then the two read-only paths. */
function settingsRows(menu: MenuContext, cfg: Config, remembering: boolean): SettingRow[] {
  const mode = menu.themeMode;
  const next = THEME_MODES[(THEME_MODES.indexOf(mode) + 1) % THEME_MODES.length] as ThemeMode;
  return [
    { value: 'theme', label: t(menu, 'settingsTheme', { mode: t(menu, THEME_LABEL[mode]) }), detail: `Enter → ${t(menu, THEME_LABEL[next])}`, enabled: true },
    { value: 'language', label: t(menu, 'settingsLanguage', { language: LANGUAGE_NAMES[menu.lang] }), detail: t(menu, 'settingsLanguageChoose'), enabled: true },
    { value: 'recents', label: `${t(menu, 'settingsRecents')}: ${t(menu, remembering ? 'settingsRecentsOn' : 'settingsRecentsOff')}`, detail: t(menu, 'settingsRecentsClear'), enabled: remembering },
    { value: 'dataDir', label: t(menu, 'settingsDataDir', { path: shown(cfg.dataDir) }), enabled: false },
    { value: 'configFile', label: t(menu, 'settingsConfigFile', { path: shown(menu.host.configFile()) }), enabled: false },
  ];
}

/** The recents row's action: clear the list and stop remembering (the store's only opt-out). */
async function recentsSetting(menu: MenuContext, cfg: Config): Promise<void> {
  if (!(await confirm(menu, t(menu, 'recentConfirm'), false))) return;
  recentsFor(menu, cfg)?.disable();
  menu.say(t(menu, 'recentCleared'));
}

/**
 * The Settings screen: view the config and toggle theme / language / recents. On a rich terminal it is an
 * arrow-key list where Enter activates the highlighted row and `b` (Esc/q) goes back; on the numbered
 * prompt Enter is the way back. The paths are read-only rows.
 */
export async function settingsScreen(menu: MenuContext): Promise<Nav> {
  const cfg = configOrReport(menu);
  if (cfg === undefined) return back;
  const act = async (value: Exclude<SettingRow['value'], 'language'>): Promise<void> => {
    if (value === 'theme') {
      const next = THEME_MODES[(THEME_MODES.indexOf(menu.themeMode) + 1) % THEME_MODES.length] as ThemeMode;
      menu.themeMode = next;
      menu.themeOverride = true;
      menu.ui = createUi(menu.host.io.output as UiStream, menu.host.env, resolveTheme(next, menu.host.env));
      try {
        if (menu.host.saveTheme === undefined) throw new Error('nowhere to save the theme');
        menu.host.saveTheme(next);
        menu.say(t(menu, 'settingsThemeSaved'));
      } catch (error) {
        menu.say(t(menu, 'settingsSaveFailed', { reason: errorText(menu, error) }));
      }
    } else if (value === 'recents') {
      await recentsSetting(menu, cfg);
    }
  };
  if (canSelect(menu.host.io, menu.ui)) {
    for (;;) {
      const rows = settingsRows(menu, cfg, recentsFor(menu, cfg)?.enabled !== false);
      const result = await selectMenu(menu.host.io, menu.ui, {
        title: t(menu, 'settingsTitle'),
        items: rows.map((row) => ({ value: row, label: row.label, detail: row.detail, enabled: row.enabled })),
        hint: backHint(menu),
      });
      if (!result.picked) return back;
      if (result.value.value === 'language') return go('language');
      await act(result.value.value);
    }
  }
  for (;;) {
    const rows = settingsRows(menu, cfg, recentsFor(menu, cfg)?.enabled !== false);
    menu.say();
    menu.say(t(menu, 'settingsTitle'));
    const enabled = rows.filter((row) => row.enabled);
    rows.forEach((row, index) => {
      const slot = enabled.indexOf(row);
      menu.say(slot >= 0 ? `  ${slot + 1}. ${row.label}` : `  - ${row.label}`);
      if (row.detail !== undefined && slot >= 0) menu.say(`     ${row.detail}`);
    });
    const answer = (await askVisible(t(menu, 'settingsPrompt', { max: enabled.length }), menu.host.io)).trim();
    if (answer === '' || BACK_CHAR.test(answer)) return back;
    const picked = /^\d+$/.test(answer) ? enabled[Number(answer) - 1] : undefined;
    if (picked === undefined) {
      menu.say(t(menu, 'loginMethodInvalid', { max: enabled.length }));
      continue;
    }
    if (picked.value === 'language') return go('language');
    await act(picked.value);
  }
}
