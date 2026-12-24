import type { Lang } from './i18n/index.ts';

export const APPS = ['telegram', 'whatsapp', 'zalo', 'viber', 'line', 'threema', 'matrix'] as const;
export type App = (typeof APPS)[number];

/** Final value written in a report cell. */
export type Status = 'yes' | 'not_found' | 'unknown' | 'skipped' | 'invalid';
/** Value an adapter can return for a number it attempted to check. */
export type CheckStatus = 'yes' | 'not_found' | 'unknown';

export interface PhoneNumber {
  /** E.164, e.g. +84901234567 */
  e164: string;
  /** ISO 3166-1 alpha-2 country code, '' when non-geographic. */
  country: string;
}

/** Per-app pacing settings, all overridable in checker.config.json. */
export interface PacingSettings {
  enabled: boolean;
  /** Numbers handed to Session.check per call. */
  batchSize: number;
  /** Max numbers checked per account per local calendar day. */
  dailyCap: number;
  /** Minimum delay between two batches on the same account. */
  minIntervalMs: number;
  /** Random extra delay (0..jitterMs) added to minIntervalMs. */
  jitterMs: number;
  /** Cooldown applied when the platform throttles and gives no explicit wait time. */
  rateLimitCooldownMs: number;
  /** Cooldown applied after an unexpected error (network, protocol). */
  errorCooldownMs: number;
}

/** How to log in when an app offers more than one way: scan a QR code, or type a code (WhatsApp: pairing code, Telegram: SMS/app login code). */
export type LoginMethod = 'qr' | 'code';

export interface LoginChoice {
  method?: LoginMethod;
  /** WhatsApp pairing code: phone number of the account being linked (any common format with country code). */
  phone?: string;
}

export interface AdapterContext {
  app: App;
  /** Account name chosen at login time. */
  account: string;
  /** Private directory for this account's session files (mode 700). */
  accountDir: string;
  pacing: PacingSettings;
  /** App-specific options from config `apps.<app>` (e.g. Telegram apiId). */
  options: Record<string, unknown>;
  log: (message: string) => void;
  /** Language of login instructions and of the reasons shown for a throttled or disabled account (default: English). */
  lang?: Lang;
  /** What the person chose for this login (menu choices or command-line flags). Only `login` reads it. */
  loginChoice?: LoginChoice;
  /**
   * Aborted when the person leaves a login that is waiting, never while a question is open: those have their own way
   * back. Only `login` reads it: it then closes its connection, saves nothing any more, sends no logout and rejects with
   * `PromptCancelled`. A login whose credentials are being saved already is finished instead.
   */
  signal?: AbortSignal;
}

export interface Session {
  /**
   * Check a batch. Return a status per E.164; numbers missing from the map are
   * treated as `unknown`. Throw RateLimited / AccountBanned to signal account state. An adapter that
   * sends one request per number and stops part-way throws LookupFailed for any other error, and names
   * the numbers it did not ask for in `unasked`. `stop` is aborted at the first Ctrl+C: such an adapter then sends no
   * further request and throws LookupStopped. An adapter that asks about the whole batch at once finishes it.
   */
  check(numbers: PhoneNumber[], stop?: AbortSignal): Promise<Map<string, CheckStatus>>;
  close(): Promise<void>;
}

export interface Adapter {
  app: App;
  /** Interactive login (OTP, QR, ...). Persists credentials inside ctx.accountDir. */
  login(ctx: AdapterContext): Promise<void>;
  /** Open a session from credentials saved by login(). */
  open(ctx: AdapterContext): Promise<Session>;
}

/** Platform throttled the account. Results already obtained may be passed in `partial`. */
export class RateLimited extends Error {
  readonly retryAfterMs: number | undefined;
  readonly partial: Map<string, CheckStatus>;
  /** Numbers of the batch that were never sent to the platform. */
  unasked: readonly string[] = [];
  constructor(message: string, retryAfterMs?: number, partial?: Map<string, CheckStatus>) {
    super(message);
    this.name = 'RateLimited';
    this.retryAfterMs = retryAfterMs;
    this.partial = partial ?? new Map();
  }
}

/**
 * An ordinary failure, not a throttle, that hands over the answers it already has or says how soon to try again. The
 * account rests for `retryAfterMs`, which the adapter chose, and not for the long rest after a throttle.
 */
export class FailedPartway extends RateLimited {}

/** Account is logged out, banned, or otherwise unusable until a human intervenes. */
export class AccountBanned extends Error {
  readonly partial: Map<string, CheckStatus>;
  /** Numbers of the batch that were never sent to the platform. */
  unasked: readonly string[] = [];
  constructor(message: string, partial?: Map<string, CheckStatus>) {
    super(message);
    this.name = 'AccountBanned';
    this.partial = partial ?? new Map();
  }
}

/** An ordinary error ended the batch part-way. What is neither in `partial` nor in `unasked` failed. */
export class LookupFailed extends Error {
  readonly partial: Map<string, CheckStatus>;
  /** Numbers of the batch that were never sent to the platform. */
  unasked: readonly string[] = [];
  constructor(message: string, partial: Map<string, CheckStatus>, options?: ErrorOptions) {
    super(message, options);
    this.name = 'LookupFailed';
    this.partial = partial;
  }
}

/** The person stopped the run in the middle of the batch. Nothing failed: what is not in `partial` was not asked. */
export class LookupStopped extends LookupFailed {
  constructor(partial: Map<string, CheckStatus>) {
    super('stopped before every number was asked', partial);
    this.name = 'LookupStopped';
  }
}

/**
 * Mask the middle digits of a phone number for logs. Numbers of 10+ characters keep a 5-character
 * prefix and 3-character suffix; shorter ones (7-9 characters) keep only as much as still leaves
 * four characters hidden, so no run is ever returned whole.
 */
export function maskPhone(e164: string): string {
  if (e164.length < 7) return e164;
  if (e164.length < 10) {
    const visible = e164.length - 4;
    return `${e164.slice(0, visible - 1)}****${e164.slice(-1)}`;
  }
  return `${e164.slice(0, 5)}****${e164.slice(-3)}`;
}

// Up to two separators between digits so "(090) 123-4567" is one run, not an unmasked "090".
const PHONE_RUN = new RegExp(String.raw`\+?\d(?:[\s().-]{0,2}\d){6,}`, 'g');

/**
 * Mask every phone-number-looking digit run in free text (error messages, adapter logs), with no
 * exemption for URLs or paths: those can embed numbers too (account directories, query strings).
 * Interactive login output, which must stay verbatim, simply does not go through this function.
 */
export function redactPhones(text: string): string {
  return text.replace(PHONE_RUN, (match) => maskPhone(match.replace(/[^\d+]/g, '')));
}

/**
 * Make text that may carry customer-controlled characters (a CSV title, a parser message quoting a
 * record) safe for a terminal or log: whole ANSI escape sequences (CSI, OSC) are dropped; every other
 * control, format (bidi override/isolate, zero-width), line/paragraph separator character and U+FFFD
 * becomes a space, so nothing can move the cursor, erase output, reorder text or forge extra lines;
 * `keepNewlines` keeps line feeds and tabs for messages that are legitimately multi-line. The result
 * is capped to `max` characters (code points) with "...".
 */
export function terminalSafe(text: string, max: number, keepNewlines = false): string {
  const stripped = text
    .replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)?/g, ' ')
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, ' ');
  const clean = (
    keepNewlines
      ? stripped.replace(/(?![\n\t])[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\uFFFD]/gu, ' ')
      : stripped.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\uFFFD]+/gu, ' ')
  ).trim();
  const chars = Array.from(clean);
  return chars.length > max ? `${chars.slice(0, max).join('')}...` : clean;
}
