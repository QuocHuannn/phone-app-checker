import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspect } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as LinejsBase from '@evex/linejs/base';
import { lineAdapter } from '../src/adapters/line.ts';
import { PromptCancelled } from '../src/prompt.ts';
import { QrScreen } from '../src/qr.ts';
import { AccountBanned, LookupFailed, LookupStopped, RateLimited, type AdapterContext, type PhoneNumber } from '../src/types.ts';

interface FakeStorage {
  set(key: string, value: string): Promise<void>;
}

// Test double for linejs' base client only; its file storage and the adapter are real.
const fake = vi.hoisted(() => ({
  findContact: undefined as undefined | ((params: { phone: string }) => Promise<unknown>),
  /** Token a QR login issues; undefined when LINE issues none. */
  issued: 'token-1' as string | undefined,
  /** Token LINE hands out along with the answer to the first request of a saved login. */
  refreshed: undefined as string | undefined,
  /** Fails the login before a token exists. */
  loginError: undefined as unknown,
  /** Fails the request linejs makes right after the token was issued (or the first one of a saved login). */
  followUpError: undefined as unknown,
  init: undefined as undefined | { device: string; storage: FakeStorage; legy?: unknown; fetch?: (request: Request) => Promise<Response> },
  /** Token the client carries when it makes the first request of a saved login. */
  loginToken: undefined as string | undefined,
  duringQr: undefined as undefined | ((emit: (event: string, value: string) => void, storage: FakeStorage) => void | Promise<void>),
  emit: undefined as undefined | ((event: string, value: string) => void),
  /** What a password login was given. */
  credentials: undefined as unknown,
  closed: 0,
}));

const prompts = vi.hoisted(() => ({ answers: [] as string[], asked: [] as [how: 'visible' | 'hidden', question: string][] }));
vi.mock('../src/prompt.ts', async (importOriginal) => {
  const ask = (how: 'visible' | 'hidden') => async (question: string) => {
    prompts.asked.push([how, question]);
    return prompts.answers.shift() ?? '';
  };
  return { ...(await importOriginal<object>()), askVisible: ask('visible'), askHidden: ask('hidden') };
});

vi.mock('@evex/linejs/base', async (importOriginal) => {
  const real = await importOriginal<typeof LinejsBase>();
  class FakeBaseClient {
    authToken: string | undefined;
    private readonly listeners: Array<[string, (value: string) => void]> = [];
    private readonly storage: FakeStorage;
    constructor(init: { device: string; storage: FakeStorage; legy?: unknown }) {
      fake.init = init;
      this.storage = init.storage;
      fake.emit = this.emit;
    }
    relation = { findContactByPhoneV3: (params: { phone: string }) => fake.findContact?.(params) };
    push = {
      conns: [
        {
          async close() {
            fake.closed += 1;
          },
        },
      ],
    };
    on(event: string, listener: (value: string) => void) {
      this.listeners.push([event, listener]);
      return this;
    }
    readonly emit = (event: string, value: string): void => {
      for (const [name, listener] of this.listeners) if (name === event) listener(value);
    };
    loginProcess = {
      withQrCode: async () => {
        await fake.duringQr?.(this.emit, this.storage);
        if (fake.loginError) throw fake.loginError;
        this.emit('update:authtoken', fake.issued as string);
        this.authToken = fake.issued;
        if (fake.followUpError) throw fake.followUpError;
      },
      withPassword: async (credentials: unknown) => {
        fake.credentials = credentials;
        this.emit('update:authtoken', fake.issued as string);
      },
      ready: async () => {
        fake.loginToken = this.authToken;
        if (fake.refreshed) this.emit('update:authtoken', fake.refreshed);
        if (fake.followUpError) throw fake.followUpError;
      },
    };
  }
  return { ...real, BaseClient: FakeBaseClient };
});

const A: PhoneNumber = { e164: '+84901234567', country: 'VN' };
const B: PhoneNumber = { e164: '+84912345678', country: 'VN' };
const C: PhoneNumber = { e164: '+85291234567', country: 'HK' };

let dir: string;
let options: Record<string, unknown>;

function ctx(): AdapterContext {
  return {
    app: 'line',
    account: 'l1',
    accountDir: dir,
    pacing: {
      enabled: true,
      batchSize: 1,
      dailyCap: 50,
      minIntervalMs: 0,
      jitterMs: 0,
      rateLimitCooldownMs: 1000,
      errorCooldownMs: 1000,
    },
    options,
    log: () => {},
  };
}

function saveAuth(value: unknown = { authToken: 'token-1', device: 'DESKTOPWIN' }): void {
  writeFileSync(join(dir, 'line-auth.json'), JSON.stringify(value));
}

/** Shape of what linejs throws for a TalkException: InternalError{ type, data: { code, reason } }. */
function talkError(code: string, reason?: string): Error {
  return Object.assign(new Error(`TalkException ${code}`), { type: 'LiffError', data: { code, reason } });
}

/** Shaped like a LINE access token (three dot-separated parts); written so that secret scanners do not take it for one. */
const TOKEN = ['fake-header', 'Ab3_'.repeat(20), 'fake-sig_nature'].join('.');
/** The gateway failure of 2026-11-18, as linejs 3.4.2 and 3.6.14 word it. */
const GATEWAY_404 = [
  `Request internal failed: status=404 headers=[["x-line-next-access","${TOKEN}"],["x-lcs","short-1"]] body=<4a 6b>`,
  'Request internal failed: status=404 method=getProfile bodyLength=0',
];
const savedAuth = (): unknown => JSON.parse(readFileSync(join(dir, 'line-auth.json'), 'utf8'));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'line-adapter-'));
  options = {};
  fake.findContact = undefined;
  fake.issued = 'token-1';
  fake.refreshed = undefined;
  fake.loginError = undefined;
  fake.followUpError = undefined;
  fake.init = undefined;
  fake.duringQr = undefined;
  fake.emit = undefined;
  fake.loginToken = undefined;
  fake.closed = 0;
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('line open()', () => {
  it('needs a saved session and says how to create it', async () => {
    await expect(lineAdapter.open(ctx())).rejects.toThrow(/login line --account l1/);
  });

  it('rejects an unreadable or invalid auth file', async () => {
    writeFileSync(join(dir, 'line-auth.json'), '{nope');
    await expect(lineAdapter.open(ctx())).rejects.toThrow(/unreadable/);
    saveAuth({ authToken: '', device: 'DESKTOPWIN' });
    await expect(lineAdapter.open(ctx())).rejects.toThrow(/invalid/);
    saveAuth({ authToken: 'x', device: 'TOASTER' });
    await expect(lineAdapter.open(ctx())).rejects.toThrow(/invalid/);
  });

  it('logs in with the saved token and device, creating private storage', async () => {
    saveAuth({ authToken: 'token-9', device: 'DESKTOPMAC' });
    await lineAdapter.open(ctx());
    expect(fake.loginToken).toBe('token-9');
    expect(fake.init).toMatchObject({ device: 'DESKTOPMAC' });
    expect(statSync(join(dir, 'line-storage.json')).mode & 0o777).toBe(0o600);
  });

  it('persists a token refreshed during login and later', async () => {
    saveAuth();
    fake.refreshed = 'token-2';
    await lineAdapter.open(ctx());
    expect(savedAuth()).toEqual({ authToken: 'token-2', device: 'DESKTOPWIN' });
    fake.emit?.('update:authtoken', 'token-3');
    expect(savedAuth()).toEqual({ authToken: 'token-3', device: 'DESKTOPWIN' });
  });

  it('keeps a token LINE renewed even when the request that carried it failed', async () => {
    saveAuth();
    fake.refreshed = 'token-2';
    fake.followUpError = new Error(GATEWAY_404[1]);
    await expect(lineAdapter.open(ctx())).rejects.toThrow();
    expect(savedAuth()).toEqual({ authToken: 'token-2', device: 'DESKTOPWIN' });
  });

  it('stays off the encrypted gateway that answers 404', async () => {
    saveAuth();
    await lineAdapter.open(ctx());
    expect(fake.init?.legy).toEqual({ encrypted: false });
  });

  it('maps a revoked token to AccountBanned', async () => {
    saveAuth();
    fake.followUpError = talkError('AUTHENTICATION_FAILED', 'token revoked');
    await expect(lineAdapter.open(ctx())).rejects.toBeInstanceOf(AccountBanned);
    expect(fake.closed).toBe(1);
  });

  it('keeps other login failures as plain errors without leaking digits', async () => {
    saveAuth();
    fake.followUpError = new Error('connect ECONNRESET for +84901234567');
    const error = await lineAdapter.open(ctx()).catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(AccountBanned);
    expect((error as Error).message).toContain('ECONNRESET');
    expect((error as Error).message).not.toContain('84901234567');
  });

  it.each(GATEWAY_404)('says LINE itself is failing on a gateway 404 and shows no token or header: %s', async (message) => {
    saveAuth();
    fake.followUpError = new Error(message);
    const error = await lineAdapter.open({ ...ctx(), lang: 'vi' }).catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(AccountBanned);
    expect((error as Error).message).toContain('Dịch vụ của LINE đang gặp sự cố');
    expect(inspect(error)).not.toMatch(/eyJ|short-1|x-line|x-lcs/);
  });

  it('rejects an unsupported device option on login', async () => {
    options = { device: 'TOASTER' };
    await expect(lineAdapter.login(ctx())).rejects.toThrow(/Unsupported LINE device/);
    options = { loginMode: 'sms' };
    await expect(lineAdapter.login(ctx())).rejects.toThrow(/Unsupported LINE login mode/);
  });
});

describe('line check()', () => {
  async function session() {
    saveAuth();
    return lineAdapter.open(ctx());
  }

  it('is yes when a contact (mid) comes back and queries by E.164', async () => {
    const queried: string[] = [];
    fake.findContact = async ({ phone }) => {
      queried.push(phone);
      return { mid: 'u123' };
    };
    expect((await (await session()).check([A])).get(A.e164)).toBe('yes');
    expect(queried).toEqual([A.e164]);
  });

  it('asks nobody else once the run was stopped, and says who was not asked', async () => {
    const stop = new AbortController();
    fake.findContact = async () => (stop.abort(), { mid: 'u1' });
    const error = await (await session()).check([A, B, C], stop.signal).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LookupStopped);
    expect(error).toMatchObject({ partial: new Map([[A.e164, 'yes']]), unasked: [B.e164, C.e164] });
  });

  it('is unknown when the answer has no mid', async () => {
    fake.findContact = async () => ({});
    expect((await (await session()).check([A])).get(A.e164)).toBe('unknown');
  });

  it('is not_found for NOT_FOUND', async () => {
    fake.findContact = async () => {
      throw talkError('NOT_FOUND');
    };
    expect((await (await session()).check([A])).get(A.e164)).toBe('not_found');
  });

  it('reads the code from a nested response too (data.e.code)', async () => {
    fake.findContact = async () => {
      throw Object.assign(new Error('x'), { type: 'InternalError', data: { e: { code: 'NOT_FOUND' } } });
    };
    expect((await (await session()).check([A])).get(A.e164)).toBe('not_found');
  });

  it.each(['EXCESSIVE_ACCESS', 'EXCEED_DAILY_QUOTA', 'ABUSE_BLOCK', 'FEATURE_RESTRICTED', 'SERVER_BUSY'])(
    'throws RateLimited for %s with answers so far',
    async (code) => {
      fake.findContact = async ({ phone }) => {
        if (phone === A.e164) return { mid: 'u1' };
        throw talkError(code);
      };
      const error = await (await session()).check([A, B]).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(RateLimited);
      expect([...(error as RateLimited).partial]).toEqual([[A.e164, 'yes']]);
      expect((error as Error).message).not.toContain(B.e164);
    },
  );

  it('treats a restriction reason without a known code as RateLimited', async () => {
    fake.findContact = async () => {
      throw talkError('SOMETHING_NEW', 'Search is restricted for this account');
    };
    await expect((await session()).check([A])).rejects.toBeInstanceOf(RateLimited);
  });

  it.each([
    ['code', talkError('NOT_AUTHENTICATED')],
    ['code', talkError('BANNED')],
    ['type', Object.assign(new Error('x'), { type: 'NotAuthorized' })],
    ['type', Object.assign(new Error('x'), { type: 'RefreshError' })],
  ])('throws AccountBanned on an auth failure by %s', async (_kind, failure) => {
    fake.findContact = async ({ phone }) => {
      if (phone === A.e164) return { mid: 'u1' };
      throw failure;
    };
    const error = await (await session()).check([A, B]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AccountBanned);
    expect([...(error as AccountBanned).partial]).toEqual([[A.e164, 'yes']]);
  });

  it('fails plainly on an unclassified error, naming only a masked number', async () => {
    fake.findContact = async () => {
      throw talkError('INTERNAL_ERROR', `lookup for ${C.e164} failed`);
    };
    const error = await (await session()).check([C]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(RateLimited);
    expect(error).not.toBeInstanceOf(AccountBanned);
    expect((error as Error).message).toContain('+8529****567');
    expect((error as Error).message).not.toContain(C.e164);
    expect((error as Error).message).not.toContain('85291234567');
  });

  it.each(['MUST_UPGRADE', 'INCOMPATIBLE_APP_VERSION'])('says to update the tool when LINE refuses its version (%s)', async (code) => {
    fake.findContact = async () => {
      throw talkError(code);
    };
    const error = await (await session()).check([A]).catch((e: unknown) => e);
    // Still needs a person, so the account is taken out of the run.
    expect(error).toBeInstanceOf(AccountBanned);
    expect((error as Error).message).toContain('Install the newest version first');
    expect((error as Error).message).not.toContain('login line');
  });

  it.each([
    `Request internal failed: status=500 headers=[["x-line-next-access","${TOKEN}"],["x-lcs","short-1"]] body=<4a 6b>`,
    `bad token ${TOKEN}`,
  ])('never shows a token or header value from a library message, nor hands on the raw error: %s', async (message) => {
    fake.findContact = async () => {
      throw new Error(message);
    };
    const logs: string[] = [];
    saveAuth();
    const s = await lineAdapter.open({ ...ctx(), log: (line) => logs.push(line) });
    const error = await s.check([A]).catch((e: unknown) => e);
    // inspect() follows `cause`, as an uncaught-error printout would.
    expect(inspect(error) + logs.join('\n')).not.toMatch(/eyJ|sig-nature|short-1|x-line/);
  });

  it.each([
    ['an ordinary error', 'INTERNAL_ERROR', LookupFailed],
    ['a throttle', 'EXCESSIVE_ACCESS', RateLimited],
    ['a revoked login', 'NOT_AUTHENTICATED', AccountBanned],
  ])('keeps the answers before %s and names the numbers it did not ask about', async (_name, code, kind) => {
    const queried: string[] = [];
    fake.findContact = async ({ phone }) => {
      queried.push(phone);
      if (phone === A.e164) return { mid: 'u1' };
      throw talkError(code);
    };
    const error = await (await session()).check([A, B, C]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(kind);
    expect(error).toMatchObject({ partial: new Map([[A.e164, 'yes']]), unasked: [C.e164] });
    expect(queried).toEqual([A.e164, B.e164]);
  });

  it('closes push connections on close()', async () => {
    const s = await session();
    await s.close();
    expect(fake.closed).toBe(1);
  });
});

describe('line login()', () => {
  it('stores only the token and device, mode 600', async () => {
    fake.issued = 'fresh-token';
    await lineAdapter.login(ctx());
    const file = join(dir, 'line-auth.json');
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ authToken: 'fresh-token', device: 'DESKTOPWIN' });
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(fake.closed).toBe(1);
    expect(fake.init?.legy).toEqual({ encrypted: false });
  });

  it('asks for the e-mail and, without showing it, for the password, and gives LINE each as what it is', async () => {
    options.loginMode = 'password';
    prompts.answers = ['an@example.com', 'secret-1'];
    prompts.asked = [];
    const { isTTY } = process.stdin;
    process.stdin.isTTY = true;
    try {
      await lineAdapter.login(ctx());
    } finally {
      process.stdin.isTTY = isTTY;
    }
    expect(prompts.asked).toEqual([['visible', expect.stringMatching(/^E-mail/)], ['hidden', expect.stringMatching(/^LINE password/)]]);
    expect(fake.credentials).toEqual({ email: 'an@example.com', password: 'secret-1' });
    expect(savedAuth()).toEqual({ authToken: 'token-1', device: 'DESKTOPWIN' });
  });

  it('fails when login yields no token', async () => {
    fake.issued = undefined;
    await expect(lineAdapter.login(ctx())).rejects.toThrow(/no access token/);
    expect(existsSync(join(dir, 'line-auth.json'))).toBe(false);
  });

  it('keeps the new token when a request after it fails, and says not to scan again', async () => {
    fake.issued = 'fresh-token';
    fake.followUpError = new Error(GATEWAY_404[0]);
    const logs: string[] = [];
    // Failing here would make the login command delete the folder of a new account, token included.
    await lineAdapter.login({ ...ctx(), log: (message) => logs.push(message) });
    expect(savedAuth()).toEqual({ authToken: 'fresh-token', device: 'DESKTOPWIN' });
    expect(logs.join('\n')).toContain('Do not scan again');
    expect(logs.join('\n')).not.toMatch(/eyJ|short-1|x-line/);
  });

  it('leaves a working login exactly as it was when a new one fails', async () => {
    saveAuth({ authToken: 'old-token', device: 'DESKTOPWIN' });
    const storage = join(dir, 'line-storage.json');
    writeFileSync(storage, '{"refreshToken":"old-refresh","qrCert":"old-cert"}');
    fake.duringQr = async (_emit, store) => {
      await store.set('qrCert', 'new-cert');
      await store.set('refreshToken', 'half-made');
    };
    fake.loginError = new Error('socket hang up');
    await expect(lineAdapter.login(ctx())).rejects.toThrow(/An earlier login, if there was one, is kept/);
    expect(savedAuth()).toEqual({ authToken: 'old-token', device: 'DESKTOPWIN' });
    expect(JSON.parse(readFileSync(storage, 'utf8'))).toEqual({ refreshToken: 'old-refresh', qrCert: 'old-cert' });
    expect(statSync(storage).mode & 0o777).toBe(0o600);
  });

  it.each([
    ['LINE is failing', new Error(GATEWAY_404[0]), 'Dịch vụ của LINE đang gặp sự cố'],
    ['nobody scanned', Object.assign(new Error('checkQrCodeVerified timed out'), { type: 'TimeoutError' }), 'Không có ai quét mã LINE kịp thời'],
    ['too many attempts', talkError('EXCESSIVE_ACCESS'), 'LINE đang tạm giới hạn tài khoản này (EXCESSIVE_ACCESS)'],
    ['an old version', talkError('MUST_UPGRADE'), 'Hãy cài phiên bản mới nhất trước'],
    ['anything else', new Error('socket hang up'), 'Đăng nhập LINE chưa hoàn tất (không rõ lý do)'],
  ])('explains a failed login in the language of the login: %s', async (_name, failure, wanted) => {
    fake.loginError = failure;
    const error = await lineAdapter.login({ ...ctx(), lang: 'vi' }).catch((e: unknown) => e);
    expect((error as Error).message).toContain(wanted);
    expect(inspect(error)).not.toMatch(/eyJ|short-1|x-line/);
  });

  it('wraps login failures without leaking digits', async () => {
    fake.loginError = new Error('rejected 0901234567890');
    const error = await lineAdapter.login(ctx()).catch((e: unknown) => e);
    expect((error as Error).message).toContain('The LINE login did not finish');
    expect((error as Error).message).not.toContain('0901234567890');
  });

  it('draws the QR URL with the shared renderer, in the requested language, and asks for the PIN', async () => {
    const url = `https://line.me/R/au/q/${'A1b2C3'.repeat(10)}?secret=${'x'.repeat(40)}&e2eeVersion=1`;
    fake.duringQr = (emit) => {
      emit('qrcall', url);
      emit('pincall', '1234');
    };
    const logs: string[] = [];
    await lineAdapter.login({ ...ctx(), lang: 'zh', log: (message) => logs.push(message) });
    const text = logs.join('\n');
    expect(text).toContain('请用拥有该账号的手机上的 LINE 应用扫描此二维码。');
    expect(text).toContain(`(或打开: ${url})`);
    expect(text).toContain('##');
    expect(text).toContain('请在手机上输入 PIN 1234 以确认登录。');
    expect(text).not.toContain('qrcode');
  });

  it('drops the library\'s own "[login] ..." debug line from the terminal during login, and puts console.log back afterwards', async () => {
    const original = console.log;
    const seen: unknown[][] = [];
    const capture = (...args: unknown[]): void => void seen.push(args);
    console.log = capture;
    try {
      fake.duringQr = () => {
        console.log('[login] ForSecure: maxCount=2 intervalSec=150 nonce=32chars');
        console.log('something else the library said');
      };
      await lineAdapter.login({ ...ctx(), log: () => {} });
      expect(console.log).toBe(capture);
      console.log('after login');
      expect(seen).toEqual([['something else the library said'], ['after login']]);
    } finally {
      console.log = original;
    }
  });
});

describe('leaving a line login', () => {
  const file = (name: string): string => join(dir, name);

  it('while the code waits to be scanned keeps everything as it was, also when LINE issues a token afterwards', async () => {
    const stop = new AbortController();
    saveAuth();
    writeFileSync(file('line-storage.json'), '{"refreshToken":"old"}');
    const shown = Promise.withResolvers<void>();
    fake.duringQr = async (emit, storage) => {
      emit('qrcall', 'https://line.me/R/au/q/abc');
      await storage.set('refreshToken', 'half');
      shown.resolve();
      await new Promise(() => {});
    };
    const left = expect(lineAdapter.login({ ...ctx(), signal: stop.signal })).rejects.toBeInstanceOf(PromptCancelled);
    await shown.promise;
    stop.abort();
    stop.abort();
    await left;
    fake.emit?.('update:authtoken', 'token-late');
    expect(savedAuth()).toEqual({ authToken: 'token-1', device: 'DESKTOPWIN' });
    expect(readFileSync(file('line-storage.json'), 'utf8')).toBe('{"refreshToken":"old"}');
    expect(fake.closed).toBeGreaterThan(0);
    await expect(fake.init?.fetch?.(new Request('https://legy.line-apps.com/'))).rejects.toThrow();
  });

  it('just after LINE has issued the token, the login is complete', async () => {
    const stop = new AbortController();
    const said: string[] = [];
    fake.duringQr = (emit) => {
      emit('update:authtoken', 'token-7');
      stop.abort();
    };
    fake.issued = undefined;
    await lineAdapter.login({ ...ctx(), signal: stop.signal, log: (message) => said.push(message) });
    expect(savedAuth()).toMatchObject({ authToken: 'token-7' });
    expect(said).toEqual([]);
  });
});

it('nothing LINE sends reaches the terminal with control characters; the QR code still holds the address as it is', async () => {
  const evil = '\u001b]0;X\u0007\u001b[2J\u202e';
  const shown: string[] = [];
  const show = vi.spyOn(QrScreen.prototype, 'show').mockImplementation((source, heading) => void shown.push(source as string, heading ?? ''));
  fake.duringQr = (emit) => {
    emit('qrcall', `https://line.me/R/au/q/abc${evil}`);
    emit('pincall', `12${evil}34`);
  };
  fake.followUpError = talkError(`CODE${evil}`, `because${evil}of`);
  const logs: string[] = [];
  await lineAdapter.login({ ...ctx(), log: (message) => logs.push(message) });
  show.mockRestore();
  expect(shown[0]).toBe(`https://line.me/R/au/q/abc${evil}`);
  expect(shown[1]).toContain('https://line.me/R/au/q/abc');
  expect(logs.join('\n')).toMatch(/12\s+34[\s\S]*CODE[\s\S]*because/);
  expect(`${shown[1]}${logs.join('')}`).not.toMatch(/[\u001b\u0007\u202e]/);

  fake.duringQr = undefined;
  fake.issued = undefined;
  fake.loginError = talkError(`CODE${evil}`, `${evil}secret 09012${evil}`);
  await expect(lineAdapter.login(ctx())).rejects.toThrow(/^[^\u001b\u0007\u202e]*$/);
});
