import { randomBytes } from 'node:crypto';
import { chmod, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import makeWASocket, {
  DEFAULT_CONNECTION_CONFIG,
  DisconnectReason,
  fetchLatestWaWebVersion,
  getBinaryNodeChild,
  getBinaryNodeChildren,
  S_WHATSAPP_NET,
  useMultiFileAuthState,
  type BinaryNode,
  type ConnectionState,
  type WASocket,
} from 'baileys';
import { translator, type Translator } from '../i18n/index.ts';
import { QrScreen } from '../qr.ts';
import {
  AccountBanned,
  RateLimited,
  type Adapter,
  type AdapterContext,
  type CheckStatus,
  type PhoneNumber,
  type Session,
  terminalSafe,
} from '../types.ts';

/** Max time a whole `login` may take (QR scan or pairing-code entry included). */
const DEFAULT_LOGIN_TIMEOUT_MS = 180_000;
/** Max time `open()` waits for a saved session to come online. */
const DEFAULT_CONNECT_TIMEOUT_MS = 60_000;
/** Pairing finishes with a server-requested restart; bound how many we follow. */
const MAX_PAIRING_RESTARTS = 5;
/** A QR login whose connection drops before anyone scans starts over this many times (new connection, new codes). */
const MAX_QR_RECONNECTS = 3;
/** Disconnect codes that mean "the connection broke", not "WhatsApp refused": closed (428), lost/timed out (408), unavailable (503). */
const TRANSIENT_CODES: ReadonlySet<number> = new Set([
  DisconnectReason.connectionClosed,
  DisconnectReason.connectionLost,
  DisconnectReason.timedOut,
  DisconnectReason.unavailableService,
]);
/** Grace period after a fresh login for WhatsApp to finish key upload / initial sync. */
const POST_LOGIN_SETTLE_MS = 15_000;
const VERSION_LOOKUP_TIMEOUT_MS = 10_000;

interface WhatsAppOptions {
  /** Phone number of the WhatsApp account being linked; enables pairing-code login instead of QR. */
  pairingPhone: string | undefined;
  loginTimeoutMs: number;
  connectTimeoutMs: number;
}

function readTimeout(options: Record<string, unknown>, key: string, fallback: number): number {
  const value = options[key];
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 5_000 || value > 900_000) {
    throw new Error(`apps.whatsapp.options.${key} must be an integer between 5000 and 900000 (milliseconds).`);
  }
  return value;
}

/** Digits of a phone number written in any common format ("+84 90 123 4567"), or undefined unless it has 8-15 digits. */
function phoneDigits(raw: unknown): string | undefined {
  const digits = typeof raw === 'string' ? raw.replace(/[\s()+-]/g, '') : '';
  return /^\d{8,15}$/.test(digits) ? digits : undefined;
}

function readOptions(options: Record<string, unknown>): WhatsAppOptions {
  let pairingPhone: string | undefined;
  const rawPhone = options.pairingPhone;
  if (rawPhone !== undefined) {
    const digits = phoneDigits(rawPhone);
    if (digits === undefined) {
      throw new Error(
        'apps.whatsapp.options.pairingPhone must be the phone number of the WhatsApp account being linked, in international format: "+", the country code, then the number.',
      );
    }
    pairingPhone = digits;
  }
  return {
    pairingPhone,
    loginTimeoutMs: readTimeout(options, 'loginTimeoutMs', DEFAULT_LOGIN_TIMEOUT_MS),
    connectTimeoutMs: readTimeout(options, 'connectTimeoutMs', DEFAULT_CONNECT_TIMEOUT_MS),
  };
}

/** Baileys logs JIDs / phone numbers at info level; keep it fully silent. */
interface SilentLogger {
  level: string;
  child(bindings: Record<string, unknown>): SilentLogger;
  trace(obj: unknown, msg?: string): void;
  debug(obj: unknown, msg?: string): void;
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
  error(obj: unknown, msg?: string): void;
}

const silentLogger: SilentLogger = {
  level: 'silent',
  child: () => silentLogger,
  trace() {},
  debug() {},
  info() {},
  warn() {},
  error() {},
};

class LinkTimeout extends Error {
  constructor() {
    super('Timed out waiting for the WhatsApp connection to open');
    this.name = 'LinkTimeout';
  }
}

function errorCode(err: unknown): number | undefined {
  if (typeof err !== 'object' || err === null) return undefined;
  const e = err as { data?: unknown; output?: { statusCode?: unknown } };
  // IQ error nodes surface as Boom({ data: <server error code> }); stream/connection errors set statusCode.
  if (typeof e.data === 'number') return e.data;
  const status = e.output?.statusCode;
  return typeof status === 'number' ? status : undefined;
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** WhatsApp wants a passkey before it links the device; Baileys cannot answer that, so the login can never finish. */
class PasskeyRequired extends Error {
  constructor() {
    super('WhatsApp asked for a passkey');
    this.name = 'PasskeyRequired';
  }
}

/** A failure already put into words for the person; `classify` leaves it alone. */
class WhatsAppError extends Error {
  constructor(message: string, cause: unknown) {
    super(message, { cause });
    this.name = 'WhatsAppError';
  }
}

/** Language and account name an error message needs. */
interface Wording {
  say: Translator;
  account: string;
}

const wording = (ctx: AdapterContext): Wording => ({ say: translator(ctx.lang), account: ctx.account });

/**
 * Where a failure came from. The same number means different things: 500 on a disconnect is Baileys'
 * `badSession`, 500 in the answer to one request is a WhatsApp server error that says nothing about the session.
 */
type FailureSource = 'connection' | 'reply';

/** Map a Baileys failure to the error contract of the scheduler. */
function classify(err: unknown, { say, account }: Wording, source: FailureSource = 'connection'): Error {
  if (err instanceof AccountBanned || err instanceof RateLimited || err instanceof WhatsAppError) return err;
  const code = errorCode(err);
  switch (code) {
    case DisconnectReason.loggedOut:
      return new AccountBanned(say('whatsappErrLoggedOut', { account }));
    case DisconnectReason.forbidden:
      return new AccountBanned(say('whatsappErrForbidden'));
    case DisconnectReason.connectionReplaced:
      return new AccountBanned(say('whatsappErrReplaced', { account }));
    default:
  }
  if (code === 429 || /rate-overlimit/i.test(errorText(err))) return new RateLimited(say('whatsappErrThrottled'));
  if (err instanceof LinkTimeout || code === DisconnectReason.timedOut) return new WhatsAppError(say('whatsappErrConnect'), err);
  if (source === 'connection' && (code === DisconnectReason.badSession || code === DisconnectReason.multideviceMismatch)) {
    return new WhatsAppError(say('whatsappErrSession', { account, code: String(code) }), err);
  }
  if (source === 'reply' && code !== undefined && code >= 500) {
    return new WhatsAppError(say('whatsappErrServer', { code: String(code) }), err);
  }
  const reason = terminalSafe(errorText(err), 200);
  return new WhatsAppError(say('whatsappErrGeneric', { reason: code === undefined ? reason : `${code}: ${reason}` }), err);
}

/** Login-specific wording for failures that are really "the user did not finish pairing". */
function classifyLogin(err: unknown, words: Wording, source: FailureSource = 'connection'): Error {
  if (err instanceof PasskeyRequired) return new WhatsAppError(words.say('whatsappErrPasskey'), err);
  const code = errorCode(err);
  if (err instanceof LinkTimeout || code === DisconnectReason.timedOut) {
    return new WhatsAppError(words.say('whatsappErrLoginTimeout'), err);
  }
  if (code === DisconnectReason.loggedOut) return new AccountBanned(words.say('whatsappErrLoginRejected'));
  return classify(err, words, source);
}

let versionLookup: Promise<[number, number, number] | undefined> | undefined;

/**
 * The WhatsApp Web version WhatsApp itself is serving right now, or undefined to use the version bundled with
 * Baileys. Baileys' own `fetchLatestBaileysVersion` is not used: it only reads the constant from Baileys'
 * repository, which is the bundled version again (it reports `isLatest: true` while months behind), and
 * WhatsApp stops completing device links for versions that old (WhiskeySockets/Baileys#2679).
 */
function latestWaVersion(): Promise<[number, number, number] | undefined> {
  versionLookup ??= (async () => {
    let timer: NodeJS.Timeout | undefined;
    try {
      const timeout = new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), VERSION_LOOKUP_TIMEOUT_MS);
      });
      const found = await Promise.race([fetchLatestWaWebVersion(), timeout]);
      const bundled = DEFAULT_CONNECTION_CONFIG.version;
      // Never go back to something older than what ships with Baileys, whatever the page says.
      if (!found?.isLatest || found.version[2] < bundled[2]) return undefined;
      return found.version;
    } catch {
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  })();
  return versionLookup;
}

async function endSocket(sock: WASocket): Promise<void> {
  try {
    await sock.end(undefined);
  } catch {
    // The socket is being discarded; a failure to close an already-dead socket is irrelevant.
  }
}

interface Link {
  sock: WASocket;
  /** True once the server completed device pairing on this connection. */
  isNewLogin(): boolean;
  /** Resolves once the server has delivered pending notifications (initial sync). */
  synced: Promise<void>;
  /** Rejects when the connection drops after it was open. */
  closed: Promise<never>;
  /** Wait until every credential update has been written to disk. */
  flush(): Promise<void>;
  /** Persist credentials, then terminate the socket. Does not log the device out. */
  close(): Promise<void>;
}

/** `rescan` is true when WhatsApp asked for a fresh code for the same session (see `REG_REFRESH_EVENT`). */
type QrHandler = (qr: string, sock: WASocket, rescan: boolean) => void | Promise<void>;

/**
 * Since 2026-07-28 WhatsApp sends this notification to a device that is not linked yet right after the phone
 * scans its QR code: the code on screen carries a registration secret that WhatsApp has just retired, the
 * phone reports that it could not link, and no `pair-success` ever follows. WhatsApp Web answers it by
 * generating a new secret and drawing the same session's QR again; Baileys 7.0.0-rc14 drops the notification
 * (WhiskeySockets/Baileys#2737, fixed upstream in 7.2.0 by #3020), so the QR login does it here.
 */
const REG_REFRESH_EVENT = 'CB:notification,type:companion_reg_refresh';

/** The notification is only valid with one of these two children (as in WhatsApp Web's handler). */
function isRegRefresh(node: BinaryNode): boolean {
  return Array.isArray(node.content) && node.content.some((child) => child.tag === 'companion_reg_refresh' || child.tag === 'pair-device-rotate-qr');
}

/**
 * What WhatsApp sends when it wants a passkey before it links the device (WhiskeySockets/Baileys#2672).
 * Baileys has no answer for it, and 7.0.0-rc14 drops it without a word, so linking would hang until the timeout.
 * The raw notification reaches this event whether or not Baileys knows its type.
 */
const PASSKEY_EVENT = 'CB:notification,type:passkey_prologue_request';

/**
 * The QR payload is `[https://wa.me/settings/linked_devices#]ref,noisePublicKey,identityPublicKey,advSecret[,platform]`;
 * the same payload with the secret replaced, or undefined when it does not have that shape.
 */
export function withAdvSecret(qr: string, advSecret: string): string | undefined {
  const split = qr.indexOf('#') + 1;
  const fields = qr.slice(split).split(',');
  if (fields.length < 4) return undefined;
  fields[3] = advSecret;
  return qr.slice(0, split) + fields.join(',');
}

/**
 * Open a socket from the credentials in ctx.accountDir and resolve when the connection is
 * open. Rejects with the raw disconnect error, a LinkTimeout, or a QR-handler error. The
 * socket is always terminated on rejection and credentials are flushed first. `refreshOnScan` makes a QR
 * login follow WhatsApp's request for a fresh code after a scan.
 */
async function connect(ctx: AdapterContext, timeoutMs: number, onQr?: QrHandler, refreshOnScan = false): Promise<Link> {
  const { state, saveCreds } = await useMultiFileAuthState(ctx.accountDir);
  const version = await latestWaVersion();

  const sock = makeWASocket({
    auth: state,
    ...(version ? { version } : {}),
    logger: silentLogger,
    markOnlineOnConnect: false,
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
    generateHighQualityLinkPreview: false,
    getMessage: async () => undefined,
  });

  let saveChain: Promise<void> = Promise.resolve();
  let saveError: unknown;
  sock.ev.on('creds.update', () => {
    saveChain = saveChain.then(saveCreds).catch((err: unknown) => {
      saveError = err;
    });
  });

  let rejectClosed!: (err: unknown) => void;
  const closed = new Promise<never>((_, reject) => {
    rejectClosed = reject;
  });
  closed.catch(() => {}); // consumers race it; avoid an unhandled rejection when nobody does.

  let resolveSynced!: () => void;
  const synced = new Promise<void>((resolve) => {
    resolveSynced = resolve;
  });

  let newLogin = false;
  let closing: Promise<void> | undefined;

  const flush = async (): Promise<void> => {
    await saveChain;
    if (saveError !== undefined) {
      throw new Error(
        `Could not save WhatsApp credentials to the account directory: ${errorText(saveError)}`,
        { cause: saveError },
      );
    }
  };

  const link: Link = {
    sock,
    isNewLogin: () => newLogin,
    synced,
    closed,
    flush,
    close() {
      closing ??= (async () => {
        try {
          await flush();
        } finally {
          await endSocket(sock);
          await restrictAccountFiles(ctx.accountDir);
        }
      })();
      return closing;
    },
  };

  return new Promise<Link>((resolve, reject) => {
    let opened = false;
    let settled = false;

    const fail = (err: unknown): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      // Pairing writes credentials immediately before the server forces a restart;
      // they must be on disk before the caller reconnects.
      void saveChain
        .then(() => endSocket(sock))
        .then(() => restrictAccountFiles(ctx.accountDir))
        .then(() => reject(err));
    };

    const timer = setTimeout(() => fail(new LinkTimeout()), timeoutMs);

    let advSecret: string | undefined;
    let currentQr: string | undefined;

    // Only a login passes `onQr`; a device that is already linked is not being asked to link.
    if (onQr && !isLinked(state.creds)) {
      sock.ws.on(PASSKEY_EVENT, () => {
        if (!opened) fail(new PasskeyRequired());
      });
    }

    if (onQr && refreshOnScan) {
      sock.ws.on(REG_REFRESH_EVENT, (node: BinaryNode) => {
        if (opened || settled || !isRegRefresh(node)) return;
        // Baileys acknowledges a notification only when it can read the account id, which a device that is
        // not linked yet does not have; the server expects the acknowledgement either way.
        void sock
          .sendNode({ tag: 'ack', attrs: { id: node.attrs.id ?? '', to: node.attrs.from ?? '', class: 'notification', type: node.attrs.type ?? '' } })
          .catch(() => {});
        if (currentQr === undefined) return;
        advSecret = randomBytes(32).toString('base64');
        // Pairing is verified against this secret when the server completes it: keep it in step with the code on screen.
        sock.authState.creds.advSecretKey = advSecret;
        sock.ev.emit('creds.update', { advSecretKey: advSecret });
        const rotated = withAdvSecret(currentQr, advSecret);
        if (rotated === undefined) return;
        currentQr = rotated;
        Promise.resolve(onQr(rotated, sock, true)).catch(fail);
      });
    }

    sock.ev.on('connection.update', (update: Partial<ConnectionState>) => {
      if (update.isNewLogin) newLogin = true;
      if (update.receivedPendingNotifications) resolveSynced();

      if (update.qr && onQr && !opened && !settled) {
        // Baileys builds every rotated code with the secret it captured when the first one was made; once
        // WhatsApp has retired that secret, each code must carry the current one.
        const qr = advSecret === undefined ? update.qr : (withAdvSecret(update.qr, advSecret) ?? update.qr);
        currentQr = qr;
        Promise.resolve(onQr(qr, sock, false)).catch(fail);
      }

      if (update.connection === 'open' && !opened && !settled) {
        opened = true;
        settled = true;
        clearTimeout(timer);
        resolve(link);
        return;
      }

      if (update.connection === 'close') {
        const err = update.lastDisconnect?.error ?? new Error('WhatsApp connection closed');
        rejectClosed(err);
        if (!opened) fail(err);
      }
    });
  });
}

function isLinked(creds: { account?: unknown }): boolean {
  // `account` is only written when the server completes device pairing.
  return creds.account !== undefined;
}

/** Remove half-finished pairing state (e.g. an abandoned pairing-code attempt). */
async function clearAccountDir(dir: string): Promise<void> {
  const entries = await readdir(dir);
  await Promise.all(entries.map((name) => rm(join(dir, name), { recursive: true, force: true })));
}

/** Baileys writes its auth files with the process umask (usually 0644); keep them owner-only. */
async function restrictAccountFiles(dir: string): Promise<void> {
  try {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.isFile()) await chmod(join(dir, entry.name), 0o600);
    }
  } catch {
    // The directory itself is mode 700; a failed chmod here is not fatal.
  }
}

/** Resolve after `ms` or when `p` settles (resolve or reject), without leaving a timer behind. */
async function settleWithin(p: Promise<unknown>, ms: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      p,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, ms);
      }),
    ]);
  } catch {
    // A close during settle is handled by the caller via flush/close; nothing to add here.
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The contact-discovery request Baileys' `onWhatsApp` sends. It is sent directly because `onWhatsApp` hands
 * back only the numbers that exist: "not registered", "refused" and "no answer" all come out as a missing
 * number, and it drops the queried number WhatsApp repeats in each answer.
 */
function lookupRequest(digits: Iterable<string>, sid: string): BinaryNode {
  const users = Array.from(digits, (number): BinaryNode => ({
    tag: 'user',
    attrs: {},
    content: [{ tag: 'contact', attrs: {}, content: `+${number}` }],
  }));
  return {
    tag: 'iq',
    attrs: { to: S_WHATSAPP_NET, type: 'get', xmlns: 'usync' },
    content: [
      {
        tag: 'usync',
        attrs: { context: 'interactive', mode: 'query', sid, last: 'true', index: '0' },
        content: [
          { tag: 'query', attrs: {}, content: [{ tag: 'contact', attrs: {} }] },
          { tag: 'list', attrs: {}, content: users },
        ],
      },
    ],
  };
}

/**
 * The queried number one answer is about. WhatsApp repeats the number as it was asked, which is the only
 * safe link: the account id can be written differently from the number (Brazil, Mexico and Argentina have
 * an extra mobile digit) or be an anonymous LID. The account id is used only when nothing was repeated.
 */
function answeredNumber(user: BinaryNode, contact: BinaryNode, queried: ReadonlySet<string>): string | undefined {
  const { content } = contact;
  const repeated = typeof content === 'string' ? content : content instanceof Uint8Array ? Buffer.from(content).toString('utf8') : '';
  const jid = user.attrs.jid ?? '';
  const digits = (repeated !== '' ? repeated : jid.endsWith('@lid') ? '' : jid).split('@')[0]?.split(':')[0]?.replace(/^\+/, '') ?? '';
  return queried.has(digits) ? digits : undefined;
}

interface LookupAnswers {
  /** Digits of a queried number -> registered or not. Only explicit answers are here. */
  registered: Map<string, boolean>;
  /** There is not a single entry in the reply, and no error that says why. */
  empty: boolean;
  /** A 429 anywhere in the reply. */
  throttled: boolean;
  /** Error code of a refusal that covers the whole lookup. */
  failed: string | undefined;
}

/** Code of the error a node carries, undefined when it carries none. */
function refusalCode(node: BinaryNode | undefined): string | undefined {
  const error = getBinaryNodeChild(node, 'error');
  if (error === undefined) return undefined;
  return /rate-overlimit/i.test(error.attrs.text ?? '') ? '429' : (error.attrs.code ?? 'unknown');
}

function readLookup(reply: BinaryNode, queried: ReadonlySet<string>): LookupAnswers {
  const usync = getBinaryNodeChild(reply, 'usync');
  const result = getBinaryNodeChild(usync, 'result');
  const list = getBinaryNodeChild(usync, 'list');
  const users = getBinaryNodeChildren(list, 'user');
  const refusals = [reply, usync, result, getBinaryNodeChild(result, 'contact'), list].map(refusalCode).filter((code) => code !== undefined);
  if (refusals.length === 0 && reply.attrs.type === 'error') refusals.push('unknown');
  const failed = refusals[0];
  let throttled = refusals.includes('429');

  const registered = new Map<string, boolean>();
  for (const user of users) {
    const contact = getBinaryNodeChild(user, 'contact');
    const refused = [refusalCode(user), refusalCode(contact)];
    if (refused.includes('429')) throttled = true;
    // An entry that carries an error proves nothing, whatever its type says.
    if (contact === undefined || refused.some((code) => code !== undefined)) continue;
    const { type } = contact.attrs;
    // "in" is registered, "out" is not; anything else ("invalid") proves neither. In a lookup that failed as a
    // whole, "out" may only mean that WhatsApp did not look; "in" cannot come from not looking.
    if (type !== 'in' && (type !== 'out' || failed !== undefined)) continue;
    const digits = answeredNumber(user, contact, queried);
    if (digits !== undefined) registered.set(digits, type === 'in' || registered.get(digits) === true);
  }
  return { registered, empty: users.length === 0 && failed === undefined, throttled, failed };
}

class WhatsAppSession implements Session {
  private readonly link: Link;
  private readonly words: Wording;
  private readonly ctx: AdapterContext;
  private closeError: unknown;

  constructor(link: Link, words: Wording, ctx: AdapterContext) {
    this.link = link;
    this.words = words;
    this.ctx = ctx;
    link.closed.catch((err: unknown) => {
      this.closeError = err;
    });
  }

  async check(numbers: PhoneNumber[]): Promise<Map<string, CheckStatus>> {
    const out = new Map<string, CheckStatus>();
    if (numbers.length === 0) return out;
    if (this.closeError !== undefined) throw classify(this.closeError, this.words);

    const digitsByNumber = new Map<string, string>();
    for (const n of numbers) digitsByNumber.set(n.e164, n.e164.replace(/\D/g, ''));
    const queried = new Set(digitsByNumber.values());

    const { sock, closed } = this.link;
    const reply: BinaryNode | undefined = await Promise.race([
      sock.query(lookupRequest(queried, sock.generateMessageTag())).catch((err: unknown) => {
        throw classify(err, this.words, 'reply');
      }),
      closed.catch((err: unknown) => {
        throw classify(err, this.words);
      }),
    ]);
    // Baileys resolves with nothing when no reply came in time.
    if (reply === undefined) throw new WhatsAppError(this.words.say('whatsappErrConnect'), undefined);

    const { registered, empty, throttled, failed } = readLookup(reply, queried);
    for (const [e164, digits] of digitsByNumber) {
      const found = registered.get(digits);
      // A number WhatsApp did not answer for is left out, so it is reported as `unknown`, never as absent.
      if (found !== undefined) out.set(e164, found ? 'yes' : 'not_found');
    }
    const { say } = this.words;
    if (throttled) throw new RateLimited(say('whatsappErrThrottled'), undefined, out);
    if (empty) throw new RateLimited(say('whatsappErrNoAnswers', { count: queried.size }));
    if (failed !== undefined) {
      const message = Number(failed) >= 500 ? say('whatsappErrServer', { code: failed }) : say('whatsappErrGeneric', { reason: failed });
      if (out.size === 0) throw new WhatsAppError(message, undefined);
      // Only RateLimited can hand over answers. The rest is the one an ordinary error gets, and the reason is
      // logged because the scheduler does not print it for this signal.
      this.ctx.log(message);
      throw new RateLimited(message, this.ctx.pacing.errorCooldownMs, out);
    }
    return out;
  }

  async close(): Promise<void> {
    await this.link.close();
  }
}

export const whatsappAdapter: Adapter = {
  app: 'whatsapp',

  async login(ctx: AdapterContext): Promise<void> {
    const options = readOptions(ctx.options);
    const words = wording(ctx);
    const { say } = words;
    const choice = ctx.loginChoice;
    // An explicit choice (menu or flags) beats the configured pairingPhone; no choice keeps the config's behaviour.
    let pairingPhone = options.pairingPhone;
    if (choice?.method === 'qr') pairingPhone = undefined;
    else if (choice?.method === 'code') {
      if (choice.phone !== undefined) {
        pairingPhone = phoneDigits(choice.phone);
        if (pairingPhone === undefined) {
          // No example number in the text: error messages are phone-masked, and an example would come out as "+8490****567".
          throw new Error(say('whatsappErrPhoneFormat'));
        }
      } else if (pairingPhone === undefined) {
        throw new Error(say('whatsappErrPhoneMissing'));
      }
    }

    const { state } = await useMultiFileAuthState(ctx.accountDir);
    let resumed = isLinked(state.creds);
    if (resumed) {
      ctx.log(say('whatsappSavedCheck'));
    } else {
      await clearAccountDir(ctx.accountDir);
    }

    const deadline = Date.now() + options.loginTimeoutMs;
    let pairingRequested = false;
    let qrCount = 0;
    const screen = new QrScreen({ lang: ctx.lang, write: ctx.log });

    const onQr: QrHandler = async (qr, sock, rescan) => {
      if (pairingPhone === undefined) {
        // Only the newest code is ever on screen: each one replaces the last, and says how long it lasts.
        qrCount += 1;
        if (qrCount === 1) ctx.log(`${say('whatsappQrTitle')}\n  ${say('whatsappQrSteps')}`);
        const heading = rescan ? say('qrRescan') : qrCount > 1 ? say('qrRefreshed', { count: qrCount }) : say('qrFirst');
        screen.show(qr, heading);
        return;
      }
      if (pairingRequested) return;
      pairingRequested = true;
      const code = await sock.requestPairingCode(pairingPhone).catch((err: unknown) => {
        throw classifyLogin(err, words, 'reply');
      });
      const formatted = code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
      ctx.log(`${say('whatsappPairingCode', { code: formatted })}\n  ${say('whatsappPairingSteps')}`);
    };

    let restarts = 0;
    let reconnects = 0;
    for (;;) {
      const remaining = deadline - Date.now();
      let link: Link;
      try {
        if (remaining <= 0) throw new LinkTimeout();
        try {
          link = await connect(ctx, remaining, onQr, pairingPhone === undefined);
        } finally {
          screen.clear();
        }
      } catch (err) {
        if (resumed && errorCode(err) === DisconnectReason.loggedOut) {
          // The saved link was revoked or unlinked from the phone: those credentials can never work
          // again, so drop them and pair from scratch instead of failing on them forever.
          resumed = false;
          await clearAccountDir(ctx.accountDir);
          ctx.log(say('whatsappSavedRejected'));
          continue;
        }
        if (resumed && errorCode(err) === DisconnectReason.connectionReplaced) {
          throw new AccountBanned(say('whatsappSavedReplaced', { dir: ctx.accountDir }));
        }
        if (errorCode(err) === DisconnectReason.restartRequired && restarts < MAX_PAIRING_RESTARTS) {
          restarts += 1;
          ctx.log(say('whatsappRestarting'));
          continue;
        }
        // The connection dropped before anyone scanned: a new connection brings new codes, so try again
        // (the same login deadline applies) before giving up.
        if (pairingPhone === undefined && !resumed && TRANSIENT_CODES.has(errorCode(err) ?? 0) && reconnects < MAX_QR_RECONNECTS && deadline - Date.now() > 10_000) {
          reconnects += 1;
          ctx.log(say('whatsappQrReconnecting', { attempt: reconnects, max: MAX_QR_RECONNECTS }));
          await new Promise<void>((resolve) => setTimeout(resolve, reconnects * 1_000));
          continue;
        }
        // The pairing code would run into the same passkey question, so it is no way out of that one.
        if (pairingPhone === undefined && !resumed && !(err instanceof PasskeyRequired)) ctx.log(say('whatsappQrFailedHint'));
        throw classifyLogin(err, words);
      }

      try {
        await link.flush();
        const fresh = link.isNewLogin();
        if (!isLinked(link.sock.authState.creds)) {
          throw new WhatsAppError(say('whatsappErrNotLinked', { account: ctx.account }), undefined);
        }
        if (fresh) await settleWithin(Promise.race([link.synced, link.closed]), POST_LOGIN_SETTLE_MS);
        await link.close();
        return;
      } catch (err) {
        await link.close().catch(() => {});
        throw classifyLogin(err, words);
      }
    }
  },

  async open(ctx: AdapterContext): Promise<Session> {
    const options = readOptions(ctx.options);
    const words = wording(ctx);

    const { state } = await useMultiFileAuthState(ctx.accountDir);
    if (!isLinked(state.creds)) {
      // Empty or half-paired directory (e.g. a re-pair that failed): retrying cannot help, only a
      // new login can. AccountBanned disables the account so every run does not retry it blindly.
      throw new AccountBanned(words.say('whatsappErrNotLinked', { account: ctx.account }));
    }

    try {
      return new WhatsAppSession(await connect(ctx, options.connectTimeoutMs), words, ctx);
    } catch (err) {
      throw classify(err, words);
    }
  },
};
