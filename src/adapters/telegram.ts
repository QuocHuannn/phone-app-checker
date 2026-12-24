import { chmod, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Long, MtTimeoutError, NodePlatform, TelegramClient, tl, type ConnectionState, type User } from '@mtcute/node';
import {
  AccountBanned,
  RateLimited,
  maskPhone,
  terminalSafe,
  type Adapter,
  type AdapterContext,
  type CheckStatus,
  type PhoneNumber,
  type Session,
} from '../types.ts';
import { askHidden, askVisible } from '../prompt.ts';
import { translator, type Translator } from '../i18n/index.ts';
import { QrScreen } from '../qr.ts';
import { createUi, formatDuration, Spinner } from '../ui.ts';
import { readTelegramCredentials } from './telegram-credentials.ts';
import { createSessionStorage, scrubPeerCache } from './telegram-storage.ts';

/** How long a QR login waits for the scan before giving up (the code itself is renewed about every 30 s). */
const QR_LOGIN_TIMEOUT_MS = 300_000;

/** mtcute has no time limits of its own: with Telegram unreachable it keeps reconnecting and the call never ends. */
const ANSWER_TIMEOUT_MS = 30_000;
/** Shorter, so that the last clean-up of a session fits into the time the scheduler gives `close()`. */
const CLEANUP_TIMEOUT_MS = 10_000;

/**
 * Telegram adapter (MTProto user account via mtcute).
 *
 * A number is looked up by importing it as a temporary contact (`contacts.importContacts`).
 * Only the clientId -> E.164 mapping is used from the response; names, usernames, user ids
 * and avatars are never read or stored. Imported contacts are removed after every batch. The
 * session database keeps credentials only: mtcute's peer cache is replaced by a non-persistent
 * one, and sessions from earlier versions are scrubbed of cached profiles when opened.
 */

const SESSION_FILE = 'session.sqlite';
const E164 = /^\+\d{6,15}$/;

/**
 * RPC errors after which the account cannot be used without human intervention: Telegram limited it for
 * looking up strangers, ended the login, or closed the account.
 */
const BANNED_ERRORS: Record<string, 'limited' | 'session' | 'closed' | undefined> = {
  PEER_FLOOD: 'limited',
  AUTH_KEY_UNREGISTERED: 'session',
  AUTH_KEY_INVALID: 'session',
  AUTH_KEY_DUPLICATED: 'session',
  SESSION_REVOKED: 'session',
  SESSION_EXPIRED: 'session',
  USER_DEACTIVATED: 'closed',
  USER_DEACTIVATED_BAN: 'closed',
};

/** The connection to Telegram went away while a lookup was waiting for its answer. */
class ConnectionDropped extends Error {
  constructor() {
    super('The connection to Telegram dropped');
    this.name = 'ConnectionDropped';
  }
}

/**
 * One call, one request. Left alone, mtcute repeats a call by itself: after a short FLOOD_WAIT, and once a
 * second for as long as Telegram has a server error. Only the scheduler, which paces and counts, may try again.
 */
const SEND_ONCE = { floodSleepThreshold: 0, maxRetryCount: 0 } as const;

/**
 * mtcute's exit hook answers the first Ctrl-C by closing the session database and sending the signal once
 * more, which this app takes for the second Ctrl-C ("stop now"): the batch in progress would be lost and its
 * temporary contacts left behind. Whoever opens a session here also closes it, so the hook is not needed.
 */
class SessionPlatform extends NodePlatform {
  override beforeExit = () => () => undefined;
}

/** `work`, or an MtTimeoutError when it takes longer than `ms`. The work itself is not stopped: destroy the client for that. */
async function withinLimit<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new MtTimeoutError(ms)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Our own limit, or mtcute's: a call that outlives its `timeout` ends as a made-up RPC error "TIMEOUT". */
function isTimeout(err: unknown): boolean {
  return err instanceof MtTimeoutError || (tl.RpcError.is(err) && err.text === 'TIMEOUT');
}

/** Best effort: the client is being discarded, and nothing about closing it may hide the real outcome or hang. */
async function destroyClient(client: TelegramClient): Promise<void> {
  await withinLimit(client.destroy(), CLEANUP_TIMEOUT_MS).catch(() => undefined);
}

/** Ends a login during which Telegram stays silent. The time a person needs to type or scan does not count. */
class SilenceGuard {
  private readonly silence = Promise.withResolvers<never>();
  private timer: NodeJS.Timeout | undefined;

  /** The next answer has to come from Telegram. */
  expectAnswer(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.silence.reject(new MtTimeoutError(ANSWER_TIMEOUT_MS)), ANSWER_TIMEOUT_MS);
  }

  pause(): void {
    clearTimeout(this.timer);
  }

  async watch<T>(work: () => Promise<T>): Promise<T> {
    this.expectAnswer();
    try {
      return await Promise.race([work(), this.silence.promise]);
    } finally {
      this.pause();
    }
  }
}

function createClient(ctx: AdapterContext): TelegramClient {
  const { apiId, apiHash } = readTelegramCredentials(ctx.options);
  const file = join(ctx.accountDir, SESSION_FILE);
  // Sessions written by earlier versions may hold cached customer profiles; purge them first.
  let purged: number;
  try {
    purged = scrubPeerCache(file);
  } catch (error) {
    throw new Error(`Could not remove cached Telegram peer profiles from ${file}: ${(error as Error).message}`, {
      cause: error,
    });
  }
  if (purged > 0) ctx.log(`telegram/${ctx.account}: removed ${purged} cached peer profile(s) kept by an earlier version.`);
  return new TelegramClient({
    apiId,
    apiHash,
    storage: createSessionStorage(file),
    platform: new SessionPlatform(),
    // No update loop: nothing should stream user objects into the session.
    disableUpdates: true,
  });
}

/** Session files hold full account access; keep them owner-only. Best effort. */
async function restrictSessionFiles(dir: string): Promise<void> {
  try {
    for (const name of await readdir(dir)) {
      if (name.startsWith(SESSION_FILE)) await chmod(join(dir, name), 0o600);
    }
  } catch {
    // directory is already private (mode 700); a failed chmod is not fatal
  }
}

/** Translate an mtcute error into the adapter contract; unknown errors pass through. */
function translateError(err: unknown, ctx: AdapterContext, partial?: Map<string, CheckStatus>): unknown {
  const say = translator(ctx.lang);
  if (isTimeout(err)) return new Error(say('telegramErrTimeout', { seconds: ANSWER_TIMEOUT_MS / 1000 }), { cause: err });
  if (err instanceof ConnectionDropped) return new Error(say('telegramErrDropped'), { cause: err });
  if (!tl.RpcError.is(err)) return err;
  if (err.is('FLOOD_WAIT_%d') || err.is('FLOOD_PREMIUM_WAIT_%d')) {
    const wait = err.seconds * 1000;
    return new RateLimited(say('telegramErrFlood', { wait: formatDuration(wait, say) }), wait, partial);
  }
  const text: string = err.text;
  const code = terminalSafe(text, 60);
  const banned = Object.hasOwn(BANNED_ERRORS, text) ? BANNED_ERRORS[text] : undefined;
  if (banned === 'limited') return new AccountBanned(say('telegramErrLimited', { code }), partial);
  if (banned === 'closed') return new AccountBanned(say('telegramErrBanned'), partial);
  if (banned === 'session' || err.code === tl.RpcError.UNAUTHORIZED) {
    return new AccountBanned(say('telegramErrSession', { account: ctx.account, code }), partial);
  }
  if (err.code === tl.RpcError.FLOOD) return new RateLimited(say('telegramErrThrottled', { reason: code }), undefined, partial);
  // Telegram's own trouble (500, -503): temporary, and nothing about the account.
  if (err.code >= 500 || err.code < 0) return new Error(say('telegramErrGeneric', { code }), { cause: err });
  return err;
}

/**
 * Telegram's login refusals in plain words (what happened, what to do next); the raw error is kept as `cause`.
 * Other errors (a cancelled prompt, a network failure) are returned unchanged.
 */
export function friendlyLoginError(err: unknown, say: Translator): unknown {
  if (isTimeout(err)) return new Error(say('telegramErrTimeout', { seconds: ANSWER_TIMEOUT_MS / 1000 }), { cause: err });
  if (!tl.RpcError.is(err)) return err;
  const fail = (message: string): Error => new Error(message, { cause: err });
  const text: string = err.text;
  if (err.is('FLOOD_WAIT_%d') || err.is('FLOOD_PREMIUM_WAIT_%d')) return fail(say('telegramErrFlood', { wait: formatDuration(err.seconds * 1000, say) }));
  if (/^(PHONE|NETWORK|USER)_MIGRATE_\d+$/.test(text)) return fail(say('telegramErrMigrate'));
  switch (text) {
    case 'SESSION_PASSWORD_NEEDED':
      return fail(say('telegramErrPasswordNeeded'));
    case 'PHONE_NUMBER_INVALID':
      return fail(say('telegramErrPhoneInvalid'));
    case 'PHONE_CODE_INVALID':
    case 'PHONE_CODE_EMPTY':
      return fail(say('telegramErrCodeInvalid'));
    case 'PHONE_CODE_EXPIRED':
      return fail(say('telegramErrCodeExpired'));
    case 'PASSWORD_HASH_INVALID':
      return fail(say('telegramErrPasswordInvalid'));
    case 'API_ID_INVALID':
    case 'API_ID_PUBLISHED_FLOOD':
      return fail(say('telegramErrApiId'));
    case 'PHONE_NUMBER_BANNED':
    case 'USER_DEACTIVATED':
    case 'USER_DEACTIVATED_BAN':
      return fail(say('telegramErrBanned'));
    case 'PHONE_NUMBER_FLOOD':
      return fail(say('telegramErrTooMany'));
    default:
      return fail(say('telegramErrGeneric', { code: terminalSafe(text, 60) }));
  }
}

/** "Name (+84901****567)" for the account that just logged in; the number is masked, the session is never shown. `undefined` when nothing is known. */
export function describeLinkedUser(user: { displayName?: string; phoneNumber?: string | null } | undefined): string | undefined {
  const name = terminalSafe(user?.displayName ?? '', 80);
  const digits = (user?.phoneNumber ?? '').replace(/\D/g, '');
  const phone = digits === '' ? '' : maskPhone(`+${digits}`);
  if (name === '') return phone === '' ? undefined : phone;
  return phone === '' ? name : `${name} (${phone})`;
}

class TelegramSession implements Session {
  private readonly client: TelegramClient;
  private readonly ctx: AdapterContext;
  private seq = 0;
  private closed = false;
  /** Numbers that are, or may be, in the account's contacts because of us and are not confirmed deleted. */
  private readonly leftovers = new Set<string>();

  constructor(client: TelegramClient, ctx: AdapterContext) {
    this.client = client;
    this.ctx = ctx;
  }

  async check(numbers: PhoneNumber[]): Promise<Map<string, CheckStatus>> {
    const results = new Map<string, CheckStatus>();
    const byClientId = new Map<string, string>();
    const contacts: tl.RawInputPhoneContact[] = [];
    const queued = new Set<string>();

    for (const { e164 } of numbers) {
      if (!E164.test(e164) || queued.has(e164)) continue;
      queued.add(e164);
      const clientId = Long.fromNumber(++this.seq);
      byClientId.set(clientId.toString(), e164);
      contacts.push({
        _: 'inputPhoneContact',
        clientId,
        phone: e164,
        // Neutral placeholder; Telegram rejects nameless contacts.
        firstName: `chk${this.seq}`,
        lastName: '',
      });
    }
    if (contacts.length === 0) return results;

    let imported: tl.contacts.RawImportedContacts;
    try {
      imported = await this.importOnce(contacts);
    } catch (err) {
      // The request may have reached the server even though no response arrived.
      await this.removeContacts(contacts.map((c) => c.phone));
      throw translateError(err, this.ctx, results);
    }

    const found: string[] = [];
    for (const item of imported.imported) {
      const e164 = byClientId.get(item.clientId.toString());
      if (e164 !== undefined) {
        results.set(e164, 'yes');
        found.push(e164);
      }
    }

    const retry = new Set(imported.retryContacts.map((id) => id.toString()));
    for (const [clientId, e164] of byClientId) {
      if (results.has(e164)) continue;
      results.set(e164, retry.has(clientId) ? 'unknown' : 'not_found');
    }

    await this.removeContacts(found);

    if (retry.size > 0) {
      throw new RateLimited(
        translator(this.ctx.lang)('telegramErrThrottled', { reason: `retry_contacts ${retry.size}/${contacts.length}` }),
        undefined,
        results,
      );
    }
    return results;
  }

  /**
   * Import the contacts with exactly one request. mtcute sends whatever is unanswered again each time it
   * reconnects (every 6 s on a dead connection) and has no setting against it, so the call ends with the
   * connection: Telegram may have handled the first request, and a second one would be a lookup nobody counted.
   */
  private async importOnce(contacts: tl.RawInputPhoneContact[]): Promise<tl.contacts.RawImportedContacts> {
    const lookup = new AbortController();
    const onState = (state: ConnectionState): void => {
      if (state === 'connecting' || state === 'offline') lookup.abort(new ConnectionDropped());
    };
    this.client.onConnectionState.add(onState);
    try {
      return await this.client.call(
        { _: 'contacts.importContacts', contacts },
        { ...SEND_ONCE, timeout: ANSWER_TIMEOUT_MS, abortSignal: lookup.signal },
      );
    } finally {
      this.client.onConnectionState.remove(onState);
    }
  }

  /**
   * Remove imported contacts so the account's address book stays empty. What cannot be deleted now is
   * remembered: it goes along with the next batch's clean-up, and `close()` tries a last time.
   */
  private async removeContacts(imported: string[]): Promise<void> {
    for (const phone of imported) this.leftovers.add(phone);
    if (this.leftovers.size === 0) return;
    const phones = [...this.leftovers];
    try {
      await this.client.call(
        { _: 'contacts.deleteByPhones', phones },
        { ...SEND_ONCE, timeout: CLEANUP_TIMEOUT_MS },
      );
      this.leftovers.clear();
    } catch (err) {
      const reason = terminalSafe(err instanceof Error ? err.message : String(err), 200);
      const key = this.closed ? 'telegramContactsLeft' : 'telegramContactsRetry';
      const message = translator(this.ctx.lang)(key, { count: phones.length, numbers: phones.map(maskPhone).join(', '), reason });
      this.ctx.log(`telegram/${this.ctx.account}: ${message}`);
    }
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    await this.removeContacts([]);
    await this.client.destroy();
  }
}

/**
 * QR login (https://core.telegram.org/api/qr-login): Telegram issues a login token that lives about 30
 * seconds; mtcute calls `qrCodeHandler` with a fresh `tg://login?token=...` URL each time one is issued,
 * and the screen replaces the previous code. Gives up when nobody scans within QR_LOGIN_TIMEOUT_MS.
 */
async function loginWithQr(
  client: TelegramClient,
  ctx: AdapterContext,
  screen: QrScreen,
  password: () => Promise<string>,
  invalidCodeCallback: (type: 'code' | 'password') => void,
  onAnswer: () => void,
): Promise<User> {
  const say = translator(ctx.lang);
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(new Error(say('telegramQrTimeout'))), QR_LOGIN_TIMEOUT_MS);
  let count = 0;
  try {
    return await client.start({
      qrCodeHandler: (url) => {
        onAnswer();
        count += 1;
        if (count === 1) ctx.log(`${say('telegramQrTitle')}\n  ${say('telegramQrSteps')}`);
        screen.show(url, count > 1 ? say('qrRefreshed', { count }) : undefined);
      },
      password,
      invalidCodeCallback,
      abortSignal: abort.signal,
    });
  } catch (err) {
    if (abort.signal.aborted) throw abort.signal.reason;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export const telegramAdapter: Adapter = {
  app: 'telegram',

  async login(ctx) {
    const say = translator(ctx.lang);
    const client = createClient(ctx);
    const screen = new QrScreen({ lang: ctx.lang, write: ctx.log, waiting: say('spinWaitingScan') });
    // "Connecting..." until Telegram answers with the first QR code or asks for something; never written to a pipe or a log.
    const connecting = new Spinner(process.stderr, createUi(process.stderr, process.env), say('spinConnecting')).start();
    const guard = new SilenceGuard();
    /** Telegram answered and it is the person's turn. */
    const onAnswer = (): void => {
      connecting.stop();
      guard.pause();
    };
    const ask = async (prompt: () => Promise<string>): Promise<string> => {
      onAnswer();
      const answer = await prompt();
      guard.expectAnswer();
      return answer;
    };
    try {
      // The login code and the two-step password are secrets: never echoed to the terminal.
      const password = () =>
        ask(() => {
          screen.clear();
          return askHidden(say('telegramPasswordPrompt'));
        });
      const invalidCodeCallback = (type: 'code' | 'password'): void => {
        connecting.stop();
        ctx.log(type === 'code' ? say('telegramInvalidCode') : say('telegramInvalidPassword'));
      };
      let user: User | undefined;
      try {
        if (ctx.loginChoice?.method === 'qr') {
          user = await guard.watch(() => loginWithQr(client, ctx, screen, password, invalidCodeCallback, onAnswer));
        } else {
          user = await guard.watch(() =>
            client.start({
              phone: () => ask(() => askVisible(say('telegramPhonePrompt'))),
              code: () => ask(() => askHidden(say('telegramCodePrompt'))),
              password,
              invalidCodeCallback,
            }),
          );
        }
      } catch (error) {
        connecting.stop();
        throw friendlyLoginError(error, say);
      }
      connecting.stop();
      screen.clear();
      const who = describeLinkedUser(user);
      if (who !== undefined) ctx.log(say('telegramLinked', { who }));
    } finally {
      connecting.stop();
      screen.clear();
      await destroyClient(client);
      await restrictSessionFiles(ctx.accountDir);
    }
  },

  async open(ctx) {
    const client = createClient(ctx);
    try {
      await withinLimit(client.connect(), ANSWER_TIMEOUT_MS);
      // Cheapest authenticated call; fails with AUTH_KEY_UNREGISTERED when the session is dead
      // or was never created. Nothing from the profile is kept.
      await withinLimit(client.getMe(), ANSWER_TIMEOUT_MS);
    } catch (err) {
      await destroyClient(client);
      throw translateError(err, ctx);
    }
    await restrictSessionFiles(ctx.accountDir);
    return new TelegramSession(client, ctx);
  },
};
