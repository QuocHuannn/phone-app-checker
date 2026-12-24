import { LANGS, LANGUAGE_NAMES, parseLang, type Lang } from '../i18n/index.ts';
import { canSelect, type SelectItem } from '../select.ts';
import { shown, t, type MenuContext } from './context.ts';
import { back, type Nav } from './nav.ts';
import { askLine, backHint, pickRow } from './prompts.ts';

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
    const answer = await askLine(menu, t(menu, 'languagePrompt', { max: LANGS.length }));
    if (answer === undefined || answer === '') return back;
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
