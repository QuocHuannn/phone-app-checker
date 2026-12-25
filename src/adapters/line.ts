import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BaseClient } from '@evex/linejs/base';
import { FileStorage } from '@evex/linejs/storage';
import { translator, type Lang } from '../i18n/index.ts';
import { askHidden, askVisible } from '../prompt.ts';
import { QrScreen } from '../qr.ts';
import { UserError } from '../user-error.ts';
import { assertNotStopped, untilStopped } from './login-stop.ts';
import { askOneByOne } from './one-by-one.ts';
import { reasonIn } from './reason.ts';
import {
  AccountBanned,
  RateLimited,
  type Adapter,
  type AdapterContext,
  type CheckStatus,
  type PhoneNumber,
  type Session,
  maskPhone,
  terminalSafe,
} from '../types.ts';

const SETUP_DOC = 'docs/line-setup.md';
const MIN_NODE = { major: 22, minor: 18 };

/**
 * Devices that register as a *secondary* client, so logging in does not evict the
 * phone that owns the account. `DESKTOPWIN` is the default.
 */
const DEVICES = ['DESKTOPWIN', 'DESKTOPMAC', 'ANDROIDSECONDARY', 'IOSIPAD'] as const;
type LineDevice = (typeof DEVICES)[number];
const LOGIN_MODES = ['qr', 'password'] as const;
type LoginMode = (typeof LOGIN_MODES)[number];

/** Files inside accountDir. Both are written with mode 600. */
const STORAGE_FILE = 'line-storage.json'; // linejs KV: refresh token, E2EE keys, QR cert
const AUTH_FILE = 'line-auth.json'; // { authToken, device }

/**
 * TalkException codes (names as decoded by linejs) by outcome.
 * - not_found: documented "no such user" answer.
 * - rate_limited: search throttled or temporarily restricted; back off, the account is fine.
 * - auth: token revoked/expired, account banned or client rejected; needs a human.
 * - outdated: LINE refuses this client version; only a newer release of this tool helps.
 */
const CODE_CLASS: Record<string, ErrorClass | undefined> = {
  NOT_FOUND: 'not_found',
  EXCESSIVE_ACCESS: 'rate_limited',
  EXCEED_DAILY_QUOTA: 'rate_limited',
  ABUSE_BLOCK: 'rate_limited',
  FEATURE_RESTRICTED: 'rate_limited',
  SERVER_BUSY: 'rate_limited',
  SHOULD_RETRY: 'rate_limited',
  CONGESTION_CONTROL: 'rate_limited',
  AUTHENTICATION_FAILED: 'auth',
  NOT_AUTHENTICATED: 'auth',
  NOT_AUTHORIZED_DEVICE: 'auth',
  NOT_AUTHORIZED_SESSION: 'auth',
  NOT_AVAILABLE_SESSION: 'auth',
  MUST_REFRESH_V3_TOKEN: 'auth',
  ALREADY_EXPIRED: 'auth',
  BANNED: 'auth',
  DEACTIVATED_ACCOUNT_BOUND_TO_THIS_IDENTITY: 'auth',
  UNSUPPORTED_ACCOUNT_TYPE: 'auth',
  MUST_UPGRADE: 'outdated',
  INCOMPATIBLE_APP_VERSION: 'outdated',
  INCOMPATIBLE_APP_TYPE: 'auth',
};
/** linejs InternalError `type`s that mean there is no usable login. */
const TYPE_CLASS: Record<string, ErrorClass | undefined> = {
  NotAuthorized: 'auth',
  RefreshError: 'auth',
};

type ErrorClass = 'not_found' | 'rate_limited' | 'auth' | 'outdated' | 'other';

interface SavedAuth {
  authToken: string;
  device: LineDevice;
}

function isLineDevice(value: unknown): value is LineDevice {
  return DEVICES.some((device) => device === value);
}

function isLoginMode(value: unknown): value is LoginMode {
  return LOGIN_MODES.some((mode) => mode === value);
}

function assertRuntime(): void {
  const node = process.versions.node;
  if ('Bun' in globalThis || 'Deno' in globalThis) {
    throw new Error(`LINE adapter requires Node.js >=${MIN_NODE.major}.${MIN_NODE.minor}. See ${SETUP_DOC}.`);
  }
  const [major = 0, minor = 0] = node.split('.').map(Number);
  if (major < MIN_NODE.major || (major === MIN_NODE.major && minor < MIN_NODE.minor)) {
    throw new Error(
      `LINE adapter requires Node.js >=${MIN_NODE.major}.${MIN_NODE.minor} (running ${node}). See ${SETUP_DOC}.`,
    );
  }
}

function readStringOption(ctx: AdapterContext, key: string): string | undefined {
  const value = ctx.options[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw new UserError('errAppOption', [{ setting: `apps.line.options.${key}` }], { message: `apps.line.options.${key} must be a string. See ${SETUP_DOC}.` });
  }
  return value;
}

function readLoginMode(ctx: AdapterContext): LoginMode {
  const value = readStringOption(ctx, 'loginMode') ?? 'qr';
  if (!isLoginMode(value)) {
    throw new UserError('errAppOption', [{ setting: 'apps.line.options.loginMode' }], {
      message: `Unsupported LINE login mode "${value}". Set apps.line.options.loginMode to "qr" or "password". See ${SETUP_DOC}.`,
    });
  }
  return value;
}

function readDevice(ctx: AdapterContext): LineDevice {
  const value = readStringOption(ctx, 'device') ?? 'DESKTOPWIN';
  if (!isLineDevice(value)) {
    throw new UserError('errAppOption', [{ setting: 'apps.line.options.device' }], {
      message: `Unsupported LINE device "${value}". Set apps.line.options.device to one of ${DEVICES.join(', ')}. See ${SETUP_DOC}.`,
    });
  }
  return value;
}

/** Create the file (mode 600) when missing, so linejs' own writes keep the mode. */
function ensurePrivateFile(path: string, initial: string): void {
  if (!existsSync(path)) writeFileSync(path, initial, { mode: 0o600 });
  chmodSync(path, 0o600);
}

function createStorage(accountDir: string): FileStorage {
  mkdirSync(accountDir, { recursive: true, mode: 0o700 });
  const path = join(accountDir, STORAGE_FILE);
  ensurePrivateFile(path, '{}');
  return new FileStorage(path);
}

function writePrivateFile(path: string, content: string): void {
  // Replaced in one step: a crash half-way must not cost the login that is already there.
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, content, { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, path);
}

function saveAuth(accountDir: string, auth: SavedAuth): void {
  writePrivateFile(join(accountDir, AUTH_FILE), JSON.stringify(auth));
}

function loadAuth(ctx: AdapterContext): SavedAuth {
  const path = join(ctx.accountDir, AUTH_FILE);
  const hint = `Run \`login line --account ${ctx.account}\` first. See ${SETUP_DOC}.`;
  if (!existsSync(path)) throw new Error(`No saved LINE session for account "${ctx.account}". ${hint}`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    throw new Error(`Saved LINE session for account "${ctx.account}" is unreadable. ${hint}`);
  }
  const authToken = field(parsed, 'authToken');
  const device = field(parsed, 'device');
  if (typeof authToken !== 'string' || authToken === '' || !isLineDevice(device)) {
    throw new Error(`Saved LINE session for account "${ctx.account}" is invalid. ${hint}`);
  }
  return { authToken, device };
}

/** Ask one of the login details; `ask` decides whether the answer is shown. */
async function prompt(ask: (question: string) => Promise<string>, question: string): Promise<string> {
  if (!process.stdin.isTTY) {
    throw new Error(`LINE login needs an interactive terminal (stdin is not a TTY). See ${SETUP_DOC}.`);
  }
  return (await ask(question)).trim();
}

/**
 * Make library or server text safe to show. linejs up to 3.6.5 puts every response header, including the next
 * access token, and the response body into its message, so those parts are cut off; whatever still looks like a
 * token, key or phone number (a long unbroken run) is masked. Control characters go first: they could split such a run.
 */
function scrub(text: string): string {
  return terminalSafe(text, Number.POSITIVE_INFINITY)
    .replace(/\s*\b(?:headers|body)=[\s\S]*$/i, '')
    .replace(/[A-Za-z0-9+/_=.:-]{24,}/g, '***')
    .replace(/\+?\d{7,}/g, '***');
}

/** LINE's gateway answers an empty 404 when the service itself is failing (evex-dev/linejs#280). */
function isServiceFailure(error: unknown): boolean {
  return error instanceof Error && /Request internal failed: status=404\b/.test(error.message);
}

interface ErrorFacts {
  type: string | undefined;
  code: string | undefined;
  reason: string | undefined;
}

/** Read `source[key]` from an unknown value; undefined when it is not an object with that key. */
function field(source: unknown, key: string): unknown {
  return typeof source === 'object' && source !== null && key in source
    ? (source as Record<string, unknown>)[key]
    : undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/**
 * Duck-typed read of linejs' InternalError: `type` plus `data`, the decoded TalkException
 * (`data.code`) or the whole response (`data.e.code`).
 */
function errorFacts(error: unknown): ErrorFacts {
  const data = field(error, 'data');
  const nested = field(data, 'e');
  return {
    type: text(field(error, 'type')) ?? text(field(error, 'name')),
    code: text(field(data, 'code')) ?? text(field(nested, 'code')),
    reason: text(field(data, 'reason')) ?? text(field(nested, 'reason')),
  };
}

function classify(facts: ErrorFacts): ErrorClass {
  const { type, code, reason } = facts;
  if (code !== undefined && Object.hasOwn(CODE_CLASS, code)) return CODE_CLASS[code] ?? 'other';
  if (type !== undefined && Object.hasOwn(TYPE_CLASS, type)) return TYPE_CLASS[type] ?? 'other';
  if (reason && /restrict|too many|excessive/i.test(reason)) return 'rate_limited';
  return 'other';
}

function describe(facts: ErrorFacts): string {
  const parts = [terminalSafe(facts.code ?? facts.type ?? 'unknown error', 60)];
  if (facts.reason) parts.push(scrub(facts.reason).slice(0, 120));
  return parts.join(': ');
}

/** Short reason for a failure: LINE's own code when there is one, otherwise the scrubbed library text. */
function reasonOf(error: unknown): string {
  const facts = errorFacts(error);
  return facts.code === undefined && error instanceof Error ? scrub(error.message).slice(0, 200) : describe(facts);
}

/**
 * The scheduler signal and wording for a linejs failure on a saved session. The original error is never
 * attached as `cause`: it can carry tokens and the number that was looked up.
 */
function sessionError(error: unknown, ctx: AdapterContext, lookup?: { e164: string; partial: Map<string, CheckStatus> }): Error {
  const say = translator(ctx.lang);
  const reason = reasonOf(error);
  if (isServiceFailure(error)) return new Error(say('lineErrService'));
  switch (classify(errorFacts(error))) {
    case 'rate_limited':
      return new RateLimited(say('lineErrThrottled', { reason }), undefined, lookup?.partial);
    case 'auth':
      return new AccountBanned(say('lineErrSession', { account: ctx.account, reason }), lookup?.partial);
    case 'outdated':
      return new AccountBanned(say('lineErrOutdated', { reason }), lookup?.partial);
    default:
      return new Error(`LINE request failed${lookup === undefined ? '' : ` at ${maskPhone(lookup.e164)}`} (${reason}). See ${SETUP_DOC}.`);
  }
}

/** Why a login failed before LINE issued a token, with what to do next. */
function loginError(error: unknown, mode: LoginMode, lang: Lang | undefined): Error {
  const say = translator(lang);
  const reason = reasonIn(lang, error, reasonOf(error));
  if (isServiceFailure(error)) return new Error(say('lineErrService'));
  const facts = errorFacts(error);
  // linejs reports a code nobody scanned as its own TimeoutError; the last long poll can end the same way.
  if (mode === 'qr' && facts.type === 'TimeoutError') return new Error(say('lineErrNoScan'));
  switch (classify(facts)) {
    case 'rate_limited':
      return new RateLimited(say('lineErrThrottled', { reason }));
    case 'outdated':
      return new Error(say('lineErrOutdated', { reason }));
    default:
  }
  // `RegExpUnmatch`: linejs itself refuses text that cannot be an e-mail address or a LINE password.
  const rejected = facts.type === 'RegExpUnmatch' || facts.code === 'INVALID_IDENTITY_CREDENTIAL' || facts.code === 'AUTHENTICATION_FAILED';
  if (mode === 'password' && rejected) return new Error(say('lineErrPassword'));
  return new Error(say('lineErrLogin', { reason }));
}

/**
 * A linejs client that writes every access token to disk the moment it is issued. linejs' own `loginWith...`
 * helpers hand the client back only after a further request, and a token lost there also costs the old session,
 * because LINE ends it when it issues a new one.
 */
function createClient(ctx: AdapterContext, device: LineDevice, onToken: (authToken: string) => void): BaseClient {
  const { signal } = ctx;
  // LINE's encrypted gateway has answered empty 404s since 2026-11-18; linejs' maintainers advise the
  // ordinary endpoint until it recovers (evex-dev/linejs#280). That is still HTTPS.
  const client = new BaseClient({
    device,
    storage: createStorage(ctx.accountDir),
    legy: { encrypted: false },
    // linejs has no way to end a login that waits for a scan, so its requests are ended.
    ...(signal === undefined ? {} : { fetch: async (request: Request) => fetch(request, { signal: AbortSignal.any([request.signal, signal]) }) }),
  });
  client.on('update:authtoken', onToken);
  return client;
}

async function closeConnections(client: BaseClient): Promise<void> {
  await Promise.allSettled(client.push.conns.map((conn) => conn.close()));
}

class LineSession implements Session {
  private readonly client: BaseClient;
  private readonly ctx: AdapterContext;

  constructor(client: BaseClient, ctx: AdapterContext) {
    this.client = client;
    this.ctx = ctx;
  }

  async check(numbers: PhoneNumber[], stop?: AbortSignal): Promise<Map<string, CheckStatus>> {
    return askOneByOne(numbers, {
      stop,
      ask: (e164) => this.lookUp(e164),
      explain: (error, e164, partial) => sessionError(error, this.ctx, { e164, partial }),
    });
  }

  private async lookUp(e164: string): Promise<CheckStatus> {
    try {
      // Read-only lookup: resolves a contact without adding a friend or sending anything.
      const contact = await this.client.relation.findContactByPhoneV3({ phone: e164 });
      // Only the presence of a mid matters; nothing from the contact is kept.
      return typeof contact?.mid === 'string' && contact.mid !== '' ? 'yes' : 'unknown';
    } catch (error) {
      if (classify(errorFacts(error)) === 'not_found') return 'not_found';
      throw error;
    }
  }

  async close(): Promise<void> {
    // check() never opens push/poll streams; close any connection linejs may have opened anyway.
    await closeConnections(this.client);
  }
}

export const lineAdapter: Adapter = {
  app: 'line',

  async login(ctx) {
    assertRuntime();
    const mode = readLoginMode(ctx);
    const device = readDevice(ctx);
    const say = translator(ctx.lang);
    const screen = new QrScreen({ lang: ctx.lang, write: ctx.log, ...(ctx.signal === undefined ? {} : { waiting: say('spinWaitingLeave') }) });
    let qrCount = 0;

    const credentials =
      mode === 'password'
        ? { email: await prompt(askVisible, say('lineEmailPrompt')), password: await prompt(askHidden, say('linePasswordPrompt')) }
        : undefined;

    let saved = false;
    const client = createClient(ctx, device, (authToken) => {
      if (!authToken || (!saved && ctx.signal?.aborted === true)) return;
      saveAuth(ctx.accountDir, { authToken, device });
      saved = true;
    });
    client.on('qrcall', (url) => {
      if (ctx.signal?.aborted === true) return;
      qrCount += 1;
      if (qrCount === 1) ctx.log(say('lineQrTitle'));
      // The link is part of the block the screen redraws, so rotating or removing the code removes it too.
      const link = say('lineQrUrl', { url: terminalSafe(url, Number.POSITIVE_INFINITY) });
      screen.show(url, qrCount > 1 ? `${say('qrRefreshed', { count: qrCount })}\n${link}` : link);
    });
    client.on('pincall', (pin) => {
      screen.clear();
      ctx.log(say('linePin', { pin: terminalSafe(pin, 40) }));
    });

    // The saved login keeps its refresh token in this file; a login that fails must leave it as it was.
    const storageFile = join(ctx.accountDir, STORAGE_FILE);
    const storageBefore = readFileSync(storageFile, 'utf8');

    // linejs prints a debug line ("[login] ForSecure: maxCount=2 ...") to the terminal while it logs in; drop exactly those.
    const consoleLog = console.log;
    console.log = (...args: unknown[]) => {
      if (typeof args[0] === 'string' && args[0].startsWith('[login] ')) return;
      consoleLog(...args);
    };
    try {
      // Neither call asks for the profile afterwards, as linejs' own helpers do: nothing here needs it.
      await untilStopped(ctx.signal, credentials === undefined ? client.loginProcess.withQrCode({}) : client.loginProcess.withPassword(credentials));
      if (!saved) throw new Error('LINE issued no access token'); // `loginError` below puts it into words.
    } catch (error) {
      if (!saved) {
        writePrivateFile(storageFile, storageBefore);
        assertNotStopped(ctx.signal);
        throw loginError(error, mode, ctx.lang);
      }
      // LINE has issued the token and it is on disk. Failing now would make a first login throw it away
      // and send the person back to the QR code, which ends this very session.
      if (ctx.signal?.aborted !== true) ctx.log(say('lineSavedUnchecked', { reason: reasonIn(ctx.lang, error, reasonOf(error)) }));
    } finally {
      screen.clear();
      console.log = consoleLog;
      await closeConnections(client);
    }
  },

  async open(ctx) {
    assertRuntime();
    const { authToken, device } = loadAuth(ctx);
    const client = createClient(ctx, device, (refreshed) => {
      try {
        saveAuth(ctx.accountDir, { authToken: refreshed, device });
      } catch (error) {
        ctx.log(`line: could not persist refreshed token: ${(error as Error).message}`);
      }
    });
    client.authToken = authToken;
    try {
      // Fetches the account's own profile: the cheapest request that proves the token still works.
      await client.loginProcess.ready();
    } catch (error) {
      await closeConnections(client);
      throw sessionError(error, ctx);
    }
    return new LineSession(client, ctx);
  },
};
