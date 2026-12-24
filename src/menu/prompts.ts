import { translate, type Lang } from '../i18n/index.ts';
import { askVisible, type PromptIo } from '../prompt.ts';
import { selectMenu, type SelectItem } from '../select.ts';
import { t, type MenuContext } from './context.ts';

/** Typed exactly so means "back" in every text prompt of the menu. */
export const BACK_CHAR = /^b$/i;

/** True when both ends are a terminal: only then may the menu open (it would hang a script). */
export function isInteractive(io: PromptIo): boolean {
  return io.input.isTTY === true && 'isTTY' in io.output && io.output.isTTY === true;
}

/** The persistent hint line under an arrow-key list that goes back: `↑↓ move · Enter select · Esc, q or b back`. */
export function backHint(menu: MenuContext): string {
  return `${t(menu, 'keyHintNavigate')} · ${t(menu, 'keyHintSelect')} · ${t(menu, 'keyHintBack')}`;
}

/** Lower-cased, accents and surrounding blanks removed, so `Có`, `co` and ` CO ` compare equal. */
const foldAnswer = (text: string): string => text.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');

/**
 * True for the language's yes words (and always y/yes), false for its no words (and always n/no),
 * `undefined` for anything else. The words are the comma-separated `answerYes` / `answerNo` messages.
 */
export function parseYesNo(answer: string, lang: Lang): boolean | undefined {
  const text = foldAnswer(answer);
  const words = (key: 'answerYes' | 'answerNo'): string[] => translate(lang, key).split(',').map(foldAnswer);
  if (['y', 'yes', ...words('answerYes')].includes(text)) return true;
  if (['n', 'no', ...words('answerNo')].includes(text)) return false;
  return undefined;
}

export async function confirm(menu: MenuContext, question: string, fallback: boolean): Promise<boolean> {
  const hint = t(menu, fallback ? 'confirmHintYes' : 'confirmHintNo');
  for (;;) {
    const answer = await askVisible(`${question} (${hint}): `, menu.host.io);
    if (answer.trim() === '') return fallback;
    const parsed = parseYesNo(answer, menu.lang);
    if (parsed !== undefined) return parsed;
    menu.say(t(menu, 'confirmRetry'));
  }
}

/** Wait for Enter (any line, `b` included) after long output so the menu does not scroll it away. */
export async function pauseForMenu(menu: MenuContext): Promise<void> {
  await askVisible(t(menu, 'pressEnterForMenu'), menu.host.io);
}

/** An arrow-key list; `undefined` when the user backs out (q / Esc / b). Only call when `canSelect`. */
export async function pickRow<V>(menu: MenuContext, title: string, items: SelectItem<V>[], hint: string, initial = 0): Promise<V | undefined> {
  const result = await selectMenu(menu.host.io, menu.ui, { title, items, hint, initial });
  return result.picked ? result.value : undefined;
}
