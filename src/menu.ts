import type { Config } from './config.ts';
import { resolveLang } from './i18n/index.ts';
import { accountsScreen } from './menu/accounts.ts';
import { checkScreen } from './menu/check.ts';
import { t, type MenuContext, type MenuHost, type Screen } from './menu/context.ts';
import { hostData } from './menu/data.ts';
import { guideScreen } from './menu/guide.ts';
import { historyScreen } from './menu/history.ts';
import { firstStart, homeScreen } from './menu/home.ts';
import { loginScreen } from './menu/login.ts';
import { go, type Nav, type ScreenId, type Target } from './menu/nav.ts';
import { languageScreen } from './menu/language.ts';
import { privacyScreen } from './menu/privacy.ts';
import { rebuildScreen } from './menu/rebuild.ts';
import { settingsScreen } from './menu/settings.ts';
import { singleScreen } from './menu/single.ts';
import { trialScreen } from './menu/trial.ts';
import { readIdleKeys } from './idle-keys.ts';
import { PromptCancelled } from './prompt.ts';
import { canSelect } from './select.ts';
import { createUi, resolveTheme, wrap, type ThemeMode, type UiStream } from './ui.ts';

export type { CommandResult, MenuHost } from './menu/context.ts';
export { normalizeDroppedPath } from './menu/input.ts';
export { isInteractive, parseYesNo } from './menu/prompts.ts';

export const SCREENS: { [K in ScreenId]: Screen<K> } = {
  home: homeScreen,
  check: checkScreen,
  login: loginScreen,
  accounts: accountsScreen,
  single: singleScreen,
  trial: trialScreen,
  privacy: privacyScreen,
  rebuild: rebuildScreen,
  history: historyScreen,
  guide: guideScreen,
  settings: settingsScreen,
  language: languageScreen,
};

const open = <K extends ScreenId>(menu: MenuContext, { to, params }: Target<K>): Promise<Nav> => SCREENS[to](menu, params);

/**
 * The interactive menu: this loop alone moves between the screens. Resolves with the process exit code (0) when the user
 * quits or the input ends (Ctrl+C / Ctrl+D). Every action runs a normal CLI command that takes and releases its own
 * lifecycle registration and run lock; the menu holds none between actions. The language comes from `--lang`, then
 * `PHONE_APP_CHECKER_LANG`, then the saved choice, then the question of the first start, then English.
 */
export async function runMenu(host: MenuHost): Promise<number> {
  const lang = resolveLang({ flag: host.langFlag, env: host.env, stored: host.readLanguage?.() });
  // The theme comes from --theme, then the config, then auto; a broken config only means the default.
  let cfg: Config | undefined;
  try {
    cfg = host.loadConfig();
  } catch {
    // The home screen explains it.
  }
  const themeMode: ThemeMode = host.themeFlag ?? cfg?.theme ?? 'auto';
  const menu: MenuContext = {
    host,
    data: { ...hostData(host, () => menu.lang), ...host.data },
    now: host.now ?? Date.now,
    // Every line goes through wrap(): the plain tier wraps at the window like the rich one (r3 §3.6 item 1).
    say: (text = '') => void host.io.output.write(`${wrap(text, menu.ui.columns - 1).join('\n')}\n`),
    lang,
    ui: createUi(host.io.output as typeof host.io.output & UiStream, host.env, resolveTheme(themeMode, host.env)),
    themeMode,
    themeOverride: host.themeFlag !== undefined,
  };
  const stopReading = canSelect(host.io, menu.ui) ? readIdleKeys(host.io.input) : undefined;
  try {
    // The screens the user came through, the one on show last. The home screen always stays at the bottom.
    const path: Target[] = [go('home'), ...(await firstStart(menu, cfg))];
    for (;;) {
      const nav = await open(menu, path[path.length - 1] as Target);
      if (nav.to === 'quit') {
        menu.say(t(menu, 'goodbye'));
        return 0;
      }
      if (path.length > 1 && (nav.to === 'back' || nav.replace === true)) path.pop();
      if (nav.to !== 'back') path.push(nav);
    }
  } catch (error) {
    if (!(error instanceof PromptCancelled)) throw error;
    menu.say();
    menu.say(t(menu, 'goodbye'));
    return 0;
  } finally {
    stopReading?.();
  }
}
