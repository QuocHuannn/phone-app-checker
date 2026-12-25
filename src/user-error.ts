import { translate, type Lang, type MessageArgs, type MessageKey } from './i18n/index.ts';

export interface UserErrorOptions extends ErrorOptions {
  /** What the command line prints, where that is not the English catalog text: scripts match it, so it stays as it was. */
  message?: string;
}

/**
 * An error whose text the person should read in their own language. `message` is always English: the command line prints
 * it, and scripts and tests may rely on it. The menu shows the catalog text instead, in its language, with `userMessage`.
 */
export class UserError<K extends MessageKey = MessageKey> extends Error {
  readonly key: K;
  readonly args: MessageArgs<K>;
  constructor(key: K, args: MessageArgs<K>, { message, ...options }: UserErrorOptions = {}) {
    super(message ?? translate('en', key, ...args), options);
    this.name = 'UserError';
    this.key = key;
    this.args = args;
  }
}

/** The same error with another text on the command line. */
export function reworded(error: unknown, message: string): Error {
  if (!(error instanceof UserError)) return new Error(message, { cause: error });
  return new UserError(error.key as MessageKey, error.args as MessageArgs<MessageKey>, { message, cause: error });
}

const NO_ACCESS: readonly string[] = ['EACCES', 'EPERM', 'EROFS'];
const DISK_FULL: readonly string[] = ['ENOSPC', 'EDQUOT'];
const NO_NETWORK: readonly string[] = [
  ...['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENETUNREACH', 'ENETDOWN', 'EHOSTUNREACH', 'EPIPE'],
  ...['UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_SOCKET'],
];

/** What the operating system or the network refused, in words; `undefined` for any other error. */
export function systemMessage(error: Error, lang: Lang): string | undefined {
  // `fetch` wraps the reason: "fetch failed".
  const { code, path } = (error.cause instanceof Error && !('code' in error) ? error.cause : error) as NodeJS.ErrnoException;
  if (typeof code !== 'string') return undefined;
  if (DISK_FULL.includes(code)) return translate(lang, 'errDiskFull');
  if (NO_NETWORK.includes(code)) return translate(lang, 'errNetwork');
  if (path !== undefined && NO_ACCESS.includes(code)) return translate(lang, 'errNoAccess', { path });
  if (path !== undefined && code === 'EBUSY') return translate(lang, 'errFileBusy', { path });
  if (path !== undefined && code === 'ENOENT') return translate(lang, 'fileNotFound', { path });
  return /^E[A-Z0-9]+$/.test(code) ? translate(lang, 'errSystem', { code }) : undefined;
}

/**
 * The text of `error` in `lang`: that of a `UserError`, the words for what the system refused, else its own message.
 * The caller masks numbers and control characters.
 */
export function userMessage(error: unknown, lang: Lang): string {
  if (error instanceof UserError) return translate(lang, error.key as MessageKey, ...(error.args as MessageArgs<MessageKey>));
  return error instanceof Error ? (systemMessage(error, lang) ?? error.message) : String(error);
}
