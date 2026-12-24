import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { chmod, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { MtTimeoutError, NodePlatform, TelegramClient, tl, type ConnectionState, type User } from '@mtcute/node';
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
import { askHidden, askVisible, PromptCancelled } from '../prompt.ts';
import { replaceFile, writeAll } from '../replace-file.ts';
import { UserError } from '../user-error.ts';
import { assertNotStopped, untilStopped } from './login-stop.ts';
import { translator, type Translator } from '../i18n/index.ts';
import { QrScreen } from '../qr.ts';
import { createUi, formatDuration, Spinner } from '../ui.ts';
import { askOneByOne } from './one-by-one.ts';
import { readTelegramCredentials } from './telegram-credentials.ts';
import { createSessionStorage, scrubPeerCache } from './telegram-storage.ts';

/** How long a QR login waits for the scan before giving up (the code itself is renewed about every 30 s). */
const QR_LOGIN_TIMEOUT_MS = 300_000;

/** mtcute has no time limits of its own: with Telegram unreachable it keeps reconnecting and the call never ends. */
const ANSWER_TIMEOUT_MS = 30_000;
/** Shorter: whatever closing a client that is being discarded brings, nobody needs to wait for it. */
const CLEANUP_TIMEOUT_MS = 10_000;
/** Telegram asks for at most one `contacts.resolvePhone` in 3 seconds. No setting makes the wait shorter. */
const LOOKUP_SPACING_MS = 3_000;

/**
 * Telegram adapter (MTProto user account via mtcute).
 *
 * A number is looked up with `contacts.resolvePhone`, which changes nothing in the account. Never import
 * numbers as contacts instead: for a number that is already a contact, that renames the user's own contact,
 * and the clean-up afterwards deletes it. From the response only the answer is used; names, usernames and
 * avatars are never read or stored, and the user id only ties the answer to its user record. The
 * session database keeps credentials only: mtcute's peer cache is replaced by a non-persistent
 * one, and sessions from earlier versions are scrubbed of cached profiles when opened.
 */

const SESSION_FILE = 'session.sqlite';
/** A login is made in a file of its own, which becomes the session only once it is complete. */
const LOGIN_FILE = 'login.sqlite';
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

/**
 * Telegram froze the account for breaking its rules: it can only read, and it is deleted unless an appeal is accepted.
 * Documented are FROZEN_METHOD_INVALID and FROZEN_PARTICIPANT_MISSING (https://core.telegram.org/api/auth#frozen-accounts).
 */
const FROZEN_ERROR = /^FROZEN_/;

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
 * more, which this app takes for the second Ctrl-C ("stop now"): the batch in progress would be lost.
 * Whoever opens a session here also closes it, so the hook is not needed.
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

/** Remove a login that did not become the session. Best effort: a file that is still in use is removed the next time. */
function removeLogin(dir: string): void {
  for (const end of ['', '-wal', '-shm', '-journal']) {
    try {
      rmSync(join(dir, `${LOGIN_FILE}${end}`), { force: true });
    } catch {
      // Windows keeps a file that a client has open.
    }
  }
}

/** Put what SQLite keeps beside `file` into it: the file alone is then the whole session. */
function closeJournal(file: string): void {
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA journal_mode = DELETE');
  } finally {
    db.close();
  }
}

/** Make the finished login the session of the account, in one step: until then the earlier session is the one that counts. */
function useLogin(dir: string): void {
  const session = join(dir, SESSION_FILE);
  closeJournal(join(dir, LOGIN_FILE));
  // SQLite would apply a journal of the earlier session to the new one. It goes into the earlier file first, so that this
  // one is still complete if the program ends here.
  try {
    if (existsSync(session)) closeJournal(session);
  } catch {
    // An earlier session that cannot be read is of no use to anybody.
  }
  for (const end of ['-wal', '-shm']) rmSync(`${session}${end}`, { force: true });
  // A copy and not a rename: `replaceFile` waits for a virus scanner that holds the file for a moment (Windows). Whoever
  // called deletes the login file.
  const login = readFileSync(join(dir, LOGIN_FILE));
  replaceFile(session, (fd) => writeAll(fd, login));
}

function createClient(ctx: AdapterContext, name: string, storage = createSessionStorage(join(ctx.accountDir, name))): TelegramClient {
  const { apiId, apiHash } = readTelegramCredentials(ctx.options);
  const file = join(ctx.accountDir, name);
  // Of a program that was killed during a login: nothing else can be there, a login and a check never run at the same time.
  removeLogin(ctx.accountDir);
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
    storage,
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
  // Before the flood errors: FROZEN_METHOD_INVALID has their number (420), and no rest ends it.
  if (FROZEN_ERROR.test(text)) return new AccountBanned(say('telegramErrFrozen', { code }), partial);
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
  if (FROZEN_ERROR.test(text)) return fail(say('telegramErrFrozen', { code: terminalSafe(text, 60) }));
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
      // By its key the menu knows that it has to ask for the two codes again.
      return new UserError('telegramErrApiId', [], { message: say('telegramErrApiId'), cause: err });
    case 'PHONE_NUMBER_BANNED':
    case 'USER_DEACTIVATED':
    case 'USER_DEACTIVATED_BAN':
      return fail(`${say('telegramErrBanned')} ${say('telegramErrBannedNext')}`);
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

/** `yes` only for a user record that belongs to the answer and is not a deleted account. */
function statusOf({ peer, users }: tl.contacts.RawResolvedPeer): CheckStatus {
  if (peer._ !== 'peerUser') return 'unknown';
  const user = users.find((u) => u.id === peer.userId);
  return user?._ === 'user' && !user.deleted ? 'yes' : 'unknown';
}

class TelegramSession implements Session {
  private readonly client: TelegramClient;
  private readonly ctx: AdapterContext;
  /** Aborted by `close()`: ends a wait or a request at once. */
  private readonly closing = new AbortController();
  /** Earliest time (monotonic clock) of the next lookup; it outlives a batch, so the spacing holds between batches too. */
  private nextLookupAt: number;

  /** `openedAt`: when opening the session began. The account's last request, in whichever session or process, was before that. */
  constructor(client: TelegramClient, ctx: AdapterContext, openedAt: number) {
    this.client = client;
    this.ctx = ctx;
    this.nextLookupAt = openedAt + LOOKUP_SPACING_MS;
  }

  async check(numbers: PhoneNumber[], stop?: AbortSignal): Promise<Map<string, CheckStatus>> {
    return askOneByOne(numbers, {
      stop,
      valid: E164,
      turn: () => this.waitForTurn(stop),
      ask: (e164) => this.lookUp(e164),
      explain: (error, _e164, answers) => translateError(error, this.ctx, answers),
    });
  }

  /** `stop` ends the wait at once. */
  private async waitForTurn(stop?: AbortSignal): Promise<void> {
    const signal = stop === undefined ? this.closing.signal : AbortSignal.any([this.closing.signal, stop]);
    signal.throwIfAborted();
    const ms = this.nextLookupAt - performance.now();
    if (ms <= 0) return;
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    const timer = setTimeout(resolve, Math.ceil(ms));
    const onClose = (): void => reject(signal.reason);
    signal.addEventListener('abort', onClose, { once: true });
    try {
      await promise;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', onClose);
    }
  }

  /**
   * Ask for one number with exactly one request. mtcute sends whatever is unanswered again each time it
   * reconnects (every 6 s on a dead connection) and has no setting against it, so the call ends with the
   * connection: Telegram may have handled the first request, and a second one would be a lookup nobody counted.
   */
  private async lookUp(e164: string): Promise<CheckStatus> {
    const dropped = new AbortController();
    const onState = (state: ConnectionState): void => {
      if (state === 'connecting' || state === 'offline') dropped.abort(new ConnectionDropped());
    };
    this.client.onConnectionState.add(onState);
    try {
      return statusOf(
        await this.client.call(
          { _: 'contacts.resolvePhone', phone: e164.slice(1) },
          { ...SEND_ONCE, timeout: ANSWER_TIMEOUT_MS, abortSignal: AbortSignal.any([this.closing.signal, dropped.signal]) },
        ),
      );
    } catch (err) {
      // The one negative answer. It also covers people who do not let others find them by their number.
      if (tl.RpcError.is(err) && err.text === 'PHONE_NOT_OCCUPIED') return 'not_found';
      throw err;
    } finally {
      this.client.onConnectionState.remove(onState);
      // Counted from the answer, so that requests are this far apart even when they travel at different speeds.
      this.nextLookupAt = performance.now() + LOOKUP_SPACING_MS;
    }
  }

  async close(): Promise<void> {
    if (this.closing.signal.aborted) return;
    this.closing.abort(new ConnectionDropped());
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
        if (ctx.signal?.aborted === true) return;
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
    const storage = createSessionStorage(join(ctx.accountDir, LOGIN_FILE));
    const client = createClient(ctx, LOGIN_FILE, storage);
    const screen = new QrScreen({ lang: ctx.lang, write: ctx.log, waiting: say(ctx.signal === undefined ? 'spinWaitingScan' : 'spinWaitingLeave') });
    // "Connecting..." until Telegram answers with the first QR code or asks for something; never written to a pipe or a log.
    const connecting = new Spinner(process.stderr, createUi(process.stderr, process.env), say('spinConnecting')).start();
    const guard = new SilenceGuard();
    /** Telegram answered and it is the person's turn. */
    const onAnswer = (): void => {
      connecting.stop();
      guard.pause();
    };
    const ask = async (prompt: () => Promise<string>): Promise<string> => {
      // No question once the person has left.
      assertNotStopped(ctx.signal);
      onAnswer();
      const answer = await prompt();
      guard.expectAnswer();
      return answer;
    };
    // Also when the program ends: Ctrl+C on the command line does not come back here. Windows deletes no file that is still open.
    const discard = (): void => {
      try {
        storage.closeFile();
      } catch {
        // Then it stays until the next start of a client.
      }
      removeLogin(ctx.accountDir);
    };
    process.once('exit', discard);
    try {
      // SQLite gives the files beside this one the same mode.
      writeFileSync(join(ctx.accountDir, LOGIN_FILE), '', { mode: 0o600, flag: 'wx' });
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
        // Opens the file. Not given up half-way: a client that is destroyed before that would open it afterwards.
        await client.prepare();
        assertNotStopped(ctx.signal);
        if (ctx.loginChoice?.method === 'qr') {
          user = await guard.watch(() => untilStopped(ctx.signal, loginWithQr(client, ctx, screen, password, invalidCodeCallback, onAnswer)));
        } else {
          user = await guard.watch(() =>
            untilStopped(ctx.signal, client.start({
              phone: () => ask(() => askVisible(say('telegramPhonePrompt'))),
              code: () => ask(() => askHidden(say('telegramCodePrompt'))),
              password,
              invalidCodeCallback,
            })),
          );
        }
      } catch (error) {
        connecting.stop();
        screen.clear();
        await destroyClient(client);
        throw friendlyLoginError(error, say);
      }
      connecting.stop();
      screen.clear();
      try {
        // Closing the client is what writes the last of the session.
        await withinLimit(client.destroy(), CLEANUP_TIMEOUT_MS);
        assertNotStopped(ctx.signal);
        useLogin(ctx.accountDir);
      } catch (error) {
        if (error instanceof PromptCancelled) throw error;
        throw new UserError('errLoginNotSaved', [], { cause: error });
      }
      const who = describeLinkedUser(user);
      if (who !== undefined) ctx.log(say('telegramLinked', { who }));
    } finally {
      connecting.stop();
      process.off('exit', discard);
      // A client that never finished closing still has the file open.
      discard();
    }
  },

  async open(ctx) {
    const { minIntervalMs } = ctx.pacing;
    if (minIntervalMs < LOOKUP_SPACING_MS) {
      ctx.log(translator(ctx.lang)('telegramSpacingRaised', { set: minIntervalMs, seconds: LOOKUP_SPACING_MS / 1000 }));
    }
    const openedAt = performance.now();
    const client = createClient(ctx, SESSION_FILE);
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
    return new TelegramSession(client, ctx, openedAt);
  },
};
