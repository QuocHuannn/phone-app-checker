import { translate, type Lang } from '../i18n/index.ts';
import { askHidden, askVisible, PromptBack, type PromptIo } from '../prompt.ts';
import { selectMenu, type SelectItem } from '../select.ts';
import { wrap } from '../ui.ts';
import { shown, t, type MenuContext } from './context.ts';

/** True when both ends are a terminal: only then may the menu open (it would hang a script). */
export function isInteractive(io: PromptIo): boolean {
  return io.input.isTTY === true && 'isTTY' in io.output && io.output.isTTY === true;
}

/** The persistent hint line under an arrow-key list that goes back: `↑↓ move · Enter select · Esc or b back`. */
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

/**
 * Ask for one line, broken between words when the question is longer than the window. The answer is trimmed; `undefined`:
 * the user goes back (Esc, or `b` alone). `secret` shows a mask instead of what is typed.
 */
export async function askLine(menu: MenuContext, question: string, options: { secret?: boolean } = {}): Promise<string | undefined> {
  const { host, ui } = menu;
  const text = `${wrap(question.trimEnd(), ui.columns - 1).join('\n')} `;
  try {
    return (await (options.secret === true ? askHidden(text, host.io, { mask: ui.icons.mask }) : askVisible(text, host.io))).trim();
  } catch (error) {
    if (error instanceof PromptBack) return undefined;
    throw error;
  }
}

export interface TextField {
  /** Without a colon or the keys: `Name of the new list`. */
  question: string;
  /** What Enter alone answers; shown with the question. Absent: Enter alone asks again. */
  fallback?: string;
  /** Why an answer cannot be used, in the menu's language; the question is asked again after it. */
  problem?: (answer: string) => string | undefined;
  secret?: boolean;
}

/** A text field: asks until the answer can be used. `undefined`: the user goes back. */
export async function askText(menu: MenuContext, { question, fallback, problem, secret }: TextField): Promise<string | undefined> {
  const keys = t(menu, 'keyHintBack');
  const prompt = `${question} (${fallback === undefined ? keys : `Enter = ${shown(fallback)} · ${keys}`}): `;
  for (;;) {
    const typed = await askLine(menu, prompt, { secret });
    if (typed === undefined) return undefined;
    const answer = typed === '' ? fallback : typed;
    if (answer === undefined) continue;
    const reason = problem?.(answer);
    if (reason === undefined) return answer;
    menu.say(`${menu.ui.yellow(menu.ui.icons.warn)} ${reason}`);
  }
}

/** A yes/no question. `fallback` is what Enter alone means: pass the answer that does no harm. `undefined`: the user goes back. */
export async function confirm(menu: MenuContext, question: string, fallback: boolean): Promise<boolean | undefined> {
  const prompt = `${question} (${t(menu, fallback ? 'confirmHintYes' : 'confirmHintNo')} · ${t(menu, 'keyHintBack')}): `;
  for (;;) {
    const answer = await askLine(menu, prompt);
    if (answer === undefined) return undefined;
    if (answer === '') return fallback;
    const parsed = parseYesNo(answer, menu.lang);
    if (parsed !== undefined) return parsed;
    menu.say(t(menu, 'confirmRetry'));
  }
}

/** Wait for Enter (any line, and Esc too) after long output so the menu does not scroll it away. */
export async function pauseForMenu(menu: MenuContext): Promise<void> {
  await askLine(menu, t(menu, 'pressEnterForMenu'));
}

/** An arrow-key list; `undefined` when the user backs out (Esc / b). Only call when `canSelect`. */
export async function pickRow<V>(menu: MenuContext, title: string, items: SelectItem<V>[], hint: string, initial = 0): Promise<V | undefined> {
  const result = await selectMenu(menu.host.io, menu.ui, { title, items, hint, initial });
  return result.picked ? result.value : undefined;
}
