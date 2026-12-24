import { translate, type Lang, type MessageArgs, type MessageKey } from './i18n/index.ts';

/**
 * An error whose text the person should read in their own language. `message` is always the English catalog text:
 * the command line prints it, and scripts and tests may rely on it. Only the menu translates, with `userMessage`.
 */
export class UserError<K extends MessageKey = MessageKey> extends Error {
  readonly key: K;
  readonly args: MessageArgs<K>;
  constructor(key: K, args: MessageArgs<K>, options?: ErrorOptions) {
    super(translate('en', key, ...args), options);
    this.name = 'UserError';
    this.key = key;
    this.args = args;
  }
}

/** The text of `error` in `lang` when it is a `UserError`, else its own message. The caller masks numbers and control characters. */
export function userMessage(error: unknown, lang: Lang): string {
  if (error instanceof UserError) return translate(lang, error.key as MessageKey, ...(error.args as MessageArgs<MessageKey>));
  return error instanceof Error ? error.message : String(error);
}
