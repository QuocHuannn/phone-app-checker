import type { Config } from '../config.ts';
import { translator } from '../i18n/index.ts';
import { isInteractive, parseYesNo } from '../menu.ts';
import { normalizePhone } from '../phone.ts';
import { askVisible, type PromptIo } from '../prompt.ts';
import type { PhoneNumber } from '../types.ts';
import { UserError } from '../user-error.ts';
import type { CommandContext } from './context.ts';

/** The first line of piped input, also when no line end follows it (`printf`), which readline would take for no answer. */
async function pipedLine({ input }: PromptIo): Promise<string> {
  let text = '';
  for await (const chunk of input) {
    text += String(chunk);
    if (text.includes('\n')) break;
  }
  return text.split('\n', 1)[0] ?? '';
}

/**
 * One phone number, typed at `question` or piped in as one line. It is never an argument: those end up in the history
 * of the shell and in the list of processes.
 */
export async function askNumber(context: CommandContext, config: Config, question: string): Promise<PhoneNumber> {
  const { terminal } = context;
  if (!isInteractive(terminal)) {
    // A keyboard while the output goes to a file: nobody would see the question.
    if (terminal.input.isTTY === true) throw new UserError('numberNoTerminal', []);
    const phone = normalizePhone(await pipedLine(terminal), config.defaultRegion);
    if (phone === null) throw new UserError('numberInvalid', []);
    return phone;
  }
  for (;;) {
    const phone = normalizePhone(await askVisible(question, terminal), config.defaultRegion);
    if (phone !== null) return phone;
    context.log(translator(context.lang())('numberInvalid'));
  }
}

/** Refuse a question that nobody could answer, before anything else is asked or read. */
export function assertCanAsk({ terminal }: CommandContext, missingFlag: 'privNeedYes' | 'oneNeedConsent'): void {
  if (!isInteractive(terminal)) throw new UserError(missingFlag, []);
}

/** A yes/no question; only a clear yes is one. */
export async function confirm(context: CommandContext, question: string): Promise<boolean> {
  const lang = context.lang();
  const tr = translator(lang);
  for (;;) {
    const answer = await askVisible(`${question} (${tr('confirmHintNo')}): `, context.terminal);
    if (answer.trim() === '') return false;
    const parsed = parseYesNo(answer, lang);
    if (parsed !== undefined) return parsed;
    context.log(tr('confirmRetry'));
  }
}
