import { DEFAULT_LANG, DEFAULT_LANG_ENV, LANG_ENV, LANGS, LANGUAGE_LABEL, LANGUAGE_NAMES, parseLang, translator, type Lang, type Translator } from '../i18n/index.ts';
import { shown, t, type MenuContext, type MenuHost } from './context.ts';
import { back, type Nav } from './nav.ts';
import { showPanel, type Panel } from './widgets.ts';

/**
 * The languages, each in its own script. `current`: the one the menu is in. `isFirst`: the question of the first start,
 * where nothing is behind the panel and going back keeps `current`. The title stands in every language.
 */
export function languagePanel(current: Lang, tr: Translator, isFirst = false): Panel<string> {
  return {
    title: LANGUAGE_LABEL,
    rows: LANGS.map((code, index) => ({
      value: code,
      key: String(index + 1),
      cells: [LANGUAGE_NAMES[code], !isFirst && code === current ? tr('languageNow') : ''],
    })),
    ...(isFirst ? { notes: [tr('languageLater')], backHint: tr('languageKeep', { language: LANGUAGE_NAMES[current] }) } : {}),
  };
}

/** The language a row stands for, or the code or name somebody typed. */
const languageFrom = (text: string): Lang | undefined => parseLang(text) ?? LANGS.find((code) => LANGUAGE_NAMES[code].toLowerCase() === text.toLowerCase());

async function pickLanguage(menu: MenuContext, isFirst: boolean): Promise<Lang | undefined> {
  for (;;) {
    const result = await showPanel(menu, languagePanel(menu.lang, translator(menu.lang), isFirst), { focus: menu.lang, fromText: String });
    if (result === undefined) return undefined;
    const picked = languageFrom(result.value);
    if (picked !== undefined) return picked;
    menu.say(t(menu, 'languageUnknown', { input: shown(result.value) }));
  }
}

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

/** The language of the computer when it is one of ours, else English. The locale variables come first: a terminal sets them for the programs in it. */
export function systemLanguage(env: NodeJS.ProcessEnv, system = Intl.DateTimeFormat().resolvedOptions().locale): Lang {
  const locale = [env.LC_ALL, env.LC_MESSAGES, env.LANG].find((value) => value !== undefined && value !== '') ?? system;
  return parseLang(/^[a-z]+/i.exec(locale)?.[0]) ?? DEFAULT_LANG;
}

/** Whether somebody has already said which language to use, also when it was a word we do not know. */
export function isLanguageGiven({ langFlag, env, readLanguage }: MenuHost): boolean {
  return [langFlag, env[LANG_ENV], readLanguage?.()].some((value) => value !== undefined && value.trim() !== '');
}

/** The question of the first start, beginning at the language of the launcher, else that of the computer. Going back keeps the language that is proposed, and that is saved as well: it is asked only once. */
export async function askFirstLanguage(menu: MenuContext): Promise<void> {
  menu.lang = parseLang(menu.host.env[DEFAULT_LANG_ENV]) ?? systemLanguage(menu.host.env);
  applyLanguage(menu, (await pickLanguage(menu, true)) ?? menu.lang);
}

/** `L`: choose a language and switch to it at once. */
export async function languageScreen(menu: MenuContext): Promise<Nav> {
  const picked = await pickLanguage(menu, false);
  if (picked !== undefined) applyLanguage(menu, picked);
  return back;
}
