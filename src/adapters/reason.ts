import { translate, type Lang } from '../i18n/index.ts';
import { terminalSafe } from '../types.ts';

/** What says the same in every language: an HTTP status, or a code such as `ENOTFOUND` or `M_FORBIDDEN`. */
const CODE = /\bHTTP \d{3}\b|\b[A-Z][A-Z0-9_]{4,}\b/;

/**
 * The part of a login failure that quotes a library or the system. `text` is that quote, already without secrets, and stays
 * in English; in any other language only its code is left, because the sentence around it already says what to do.
 */
export function reasonIn(lang: Lang | undefined, error: unknown, text: string): string {
  if (lang === undefined || lang === 'en') return text;
  // Zalo answers in Vietnamese.
  if (lang === 'vi' && /[^\x00-\x7f]/.test(text)) return text;
  if (error instanceof Error) {
    if (error.name === 'TimeoutError') return 'ETIMEDOUT';
    // `fetch` wraps the reason: "fetch failed".
    const { code } = (error.cause instanceof Error && !('code' in error) ? error.cause : error) as { code?: unknown };
    if (typeof code === 'string' && /^\w+$/.test(code)) return terminalSafe(code, 60);
    if (typeof code === 'number' && !(error instanceof DOMException)) return String(code);
  }
  return CODE.exec(text.replace(/status code (?=\d{3}\b)/i, 'HTTP '))?.[0] ?? translate(lang, 'errNoDetails');
}
