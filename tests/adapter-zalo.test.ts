import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginQRCallbackEventType, ZaloApiError } from 'zca-js';
import { DEFAULT_APPS } from '../src/config.ts';
import { qrMatrix } from '../src/qr.ts';
import { qrPng } from './helpers/png.ts';
import type * as ZcaJs from 'zca-js';
import { openQrPicture, zaloAdapter } from '../src/adapters/zalo.ts';
import { PromptCancelled } from '../src/prompt.ts';
import { AccountBanned, LookupFailed, LookupStopped, RateLimited, type AdapterContext, type PhoneNumber } from '../src/types.ts';
import { expectMode } from './helpers/modes.ts';

// Test double for the zca-js client only; ZaloApiError and the QR event enum are real.
const fake = vi.hoisted(() => ({
  findUser: undefined as undefined | ((phone: string) => Promise<unknown>),
  loginError: undefined as undefined | Error,
  loginQR: undefined as undefined | ((options: { qrPath: string }, callback: (event: unknown) => void) => Promise<unknown>),
  loginCalls: [] as unknown[],
  options: undefined as undefined | { polyfill?: typeof fetch },
}));

// Nothing is opened on this computer.
const programs = vi.hoisted(() => ({ started: [] as unknown[][] }));
vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  spawn: (file: string, args: string[]) => {
    programs.started.push([file, args]);
    return { once: (event: string, listener: (code: number) => void) => void (event === 'exit' && listener(0)) };
  },
}));

vi.mock('zca-js', async (importOriginal) => {
  const real = await importOriginal<typeof ZcaJs>();
  class FakeZalo {
    constructor(options: { polyfill?: typeof fetch }) {
      fake.options = options;
    }
    async login(credentials: unknown) {
      fake.loginCalls.push(credentials);
      if (fake.loginError) throw fake.loginError;
      return { findUser: (phone: string) => fake.findUser?.(phone) };
    }
    async loginQR(options: { qrPath: string }, callback: (event: unknown) => void) {
      if (!fake.loginQR) throw new Error('unexpected loginQR');
      return fake.loginQR(options, callback);
    }
  }
  return { ...real, Zalo: FakeZalo };
});

const A: PhoneNumber = { e164: '+84901234567', country: 'VN' };
const B: PhoneNumber = { e164: '+84912345678', country: 'VN' };
const C: PhoneNumber = { e164: '+84923456789', country: 'VN' };
const SG: PhoneNumber = { e164: '+6591234567', country: 'SG' };

const CREDENTIALS = { imei: 'imei-1', userAgent: 'UA/1.0', cookie: [{ key: 'a', value: 'b' }], language: 'vi' };

let dir: string;
let logs: string[];

function ctx(): AdapterContext {
  return {
    app: 'zalo',
    account: 'z1',
    accountDir: dir,
    pacing: {
      enabled: true,
      batchSize: 1,
      dailyCap: 100,
      minIntervalMs: 0,
      jitterMs: 0,
      rateLimitCooldownMs: 1000,
      errorCooldownMs: 1000,
    },
    options: {},
    log: (message) => logs.push(message),
  };
}

function saveCredentials(value: unknown = CREDENTIALS): void {
  writeFileSync(join(dir, 'credentials.json'), JSON.stringify(value));
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'zalo-adapter-'));
  logs = [];
  fake.findUser = undefined;
  fake.loginError = undefined;
  fake.loginQR = undefined;
  fake.loginCalls.length = 0;
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('zalo open()', () => {
  it('requires saved credentials and explains how to create them', async () => {
    await expect(zaloAdapter.open(ctx())).rejects.toThrow(/login zalo --account z1/);
  });

  it('rejects corrupt or incomplete credential files', async () => {
    writeFileSync(join(dir, 'credentials.json'), '{not json');
    await expect(zaloAdapter.open(ctx())).rejects.toThrow(/corrupt/);
    saveCredentials({ imei: 'x' });
    await expect(zaloAdapter.open(ctx())).rejects.toThrow(/missing imei\/cookie\/userAgent/);
  });

  it('logs in with the stored credentials', async () => {
    saveCredentials();
    await zaloAdapter.open(ctx());
    expect(fake.loginCalls).toEqual([CREDENTIALS]);
  });

  it.each(['Đăng nhập thất bại', 'Khởi tạo ngữ cảnh thất bại.'])('maps the login rejection "%s" to AccountBanned', async (message) => {
    saveCredentials();
    fake.loginError = new ZaloApiError(message);
    await expect(zaloAdapter.open(ctx())).rejects.toBeInstanceOf(AccountBanned);
  });

  it('passes other login errors through', async () => {
    saveCredentials();
    fake.loginError = new Error('ENOTFOUND');
    await expect(zaloAdapter.open(ctx())).rejects.toThrow('ENOTFOUND');
  });
});

describe('zalo check()', () => {
  async function session() {
    saveCredentials();
    return zaloAdapter.open(ctx());
  }

  it('is yes when findUser returns a uid, querying without the "+"', async () => {
    const queried: string[] = [];
    fake.findUser = async (phone) => {
      queried.push(phone);
      return { uid: '123456' };
    };
    const result = await (await session()).check([A]);
    expect(result.get(A.e164)).toBe('yes');
    expect(queried).toEqual(['84901234567']);
  });

  it('is not_found for the "cannot resolve" code 216', async () => {
    fake.findUser = async () => {
      throw new ZaloApiError('Không tìm thấy', 216);
    };
    expect((await (await session()).check([A])).get(A.e164)).toBe('not_found');
  });

  it('asks nobody else once the run was stopped, and says who was not asked', async () => {
    const stop = new AbortController();
    fake.findUser = async () => (stop.abort(), { uid: '1' });
    const error = await (await session()).check([A, B, C], stop.signal).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LookupStopped);
    expect(error).toMatchObject({ partial: new Map([[A.e164, 'yes']]), unasked: [B.e164, C.e164] });
  });

  it('leaves non-Vietnamese numbers out so they stay unknown', async () => {
    const queried: string[] = [];
    fake.findUser = async (phone) => {
      queried.push(phone);
      return { uid: '1' };
    };
    const result = await (await session()).check([SG, A]);
    expect([...result.keys()]).toEqual([A.e164]);
    expect(queried).toEqual(['84901234567']);
  });

  it('throws RateLimited on HTTP 429 and hands back what it already knows', async () => {
    fake.findUser = async (phone) => {
      if (phone === '84901234567') return { uid: '1' };
      throw new ZaloApiError('Request failed with status code 429');
    };
    const error = await (await session()).check([A, B]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimited);
    expect([...(error as RateLimited).partial]).toEqual([[A.e164, 'yes']]);
  });

  it.each([
    ['code 221', new ZaloApiError('Vượt quá số request cho phép', 221)],
    ['code 221 with a text we have not seen', new ZaloApiError('???', 221)],
    ['the search lock, which came without a known code', new ZaloApiError('Tìm số điện thoại quá nhiều lần')],
    ['the same text inside a sentence, other case and blanks', new ZaloApiError('Bạn đã TÌM SỐ  ĐIỆN THOẠI quá nhiều lần. Vui lòng thử lại sau.', 999)],
    ['the same text in decomposed Unicode', new ZaloApiError('Tìm số điện thoại quá nhiều lần'.normalize('NFD'))],
  ])('throws RateLimited for Zalo\'s own throttle inside an HTTP 200: %s', async (_name, failure) => {
    fake.findUser = async (phone) => {
      if (phone === '84901234567') return { uid: '1' };
      throw failure;
    };
    const error = await (await session()).check([A, B]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimited);
    expect([...(error as RateLimited).partial]).toEqual([[A.e164, 'yes']]);
    // No wait time is known, so the scheduler applies the long rate-limit rest.
    expect((error as RateLimited).retryAfterMs).toBeUndefined();
  });

  it('gives the reasons in the language of the run when it has one', async () => {
    saveCredentials();
    fake.findUser = async () => {
      throw new ZaloApiError('Vượt quá số request cho phép', 221);
    };
    const s = await zaloAdapter.open({ ...ctx(), lang: 'vi' });
    await expect(s.check([A])).rejects.toThrow('Zalo báo tài khoản này đã tìm quá nhiều số điện thoại');
  });

  it.each(['Request failed with status code 401', 'Request failed with status code 403', 'Đăng nhập thất bại'])(
    'throws AccountBanned when the session is rejected ("%s")',
    async (message) => {
      fake.findUser = async () => {
        throw new ZaloApiError(message);
      };
      await expect((await session()).check([A])).rejects.toBeInstanceOf(AccountBanned);
    },
  );

  it('throws plain errors for other failures and logs only the masked number', async () => {
    fake.findUser = async () => {
      throw new ZaloApiError('Request failed with status code 500');
    };
    await expect((await session()).check([A])).rejects.toThrow(/status code 500/);
    expect(logs.join('\n')).not.toContain(A.e164);
    expect(logs.join('\n')).toContain('+8490****567');
  });

  it.each([
    ['an ordinary error', 'Request failed with status code 500', LookupFailed],
    ['a throttle', 'Request failed with status code 429', RateLimited],
    ['a rejected session', 'Request failed with status code 401', AccountBanned],
  ])('keeps the answers before %s and names the numbers it did not ask about', async (_name, message, kind) => {
    const queried: string[] = [];
    fake.findUser = async (phone) => {
      queried.push(phone);
      if (phone === '84901234567') return { uid: '1' };
      throw new ZaloApiError(message);
    };
    const error = await (await session()).check([A, SG, B, C]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(kind);
    expect(error).toMatchObject({ partial: new Map([[A.e164, 'yes']]), unasked: [SG.e164, C.e164] });
    expect(queried).toEqual(['84901234567', '84912345678']);
  });

  it('does not guess when the response has neither error nor uid', async () => {
    fake.findUser = async () => ({});
    await expect((await session()).check([A])).rejects.toThrow(/not understood/);
  });
});

describe('zalo time limits', () => {
  const limits: number[] = [];
  let sent: RequestInit | undefined;

  beforeEach(() => {
    limits.length = 0;
    sent = undefined;
    const real = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      limits.push(ms);
      return real(ms);
    });
    vi.stubGlobal('fetch', async (_input: unknown, init?: RequestInit) => {
      sent = init;
      return new Response('{}');
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('puts 30 s on every request of the library and leaves the scan and the confirmation enough time', async () => {
    saveCredentials();
    await zaloAdapter.open(ctx());
    const limited = fake.options?.polyfill as typeof fetch;
    await limited('https://friend.example/api/friend/profile/get', { method: 'GET' });
    expect(sent?.method).toBe('GET');
    expect(sent?.signal).toBeInstanceOf(AbortSignal);
    await limited('https://id.zalo.me/account/authen/qr/waiting-scan');
    await limited('https://id.zalo.me/account/authen/qr/waiting-confirm');
    expect(limits).toEqual([30_000, 180_000, 180_000]);
  });

  it('still lets the library cancel a request itself', async () => {
    saveCredentials();
    await zaloAdapter.open(ctx());
    const own = new AbortController();
    await (fake.options?.polyfill as typeof fetch)('https://id.zalo.me/x', { signal: own.signal });
    expect(sent?.signal?.aborted).toBe(false);
    own.abort();
    expect(sent?.signal?.aborted).toBe(true);
  });

  it('reports a request that ran into the limit in plain words, for a lookup and for a saved login', async () => {
    const timeout = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    saveCredentials();
    fake.findUser = async () => {
      throw timeout;
    };
    const s = await zaloAdapter.open(ctx());
    await expect(s.check([A])).rejects.toThrow('Zalo did not answer within 30 seconds');
    fake.loginError = timeout;
    await expect(zaloAdapter.open(ctx())).rejects.toThrow('Zalo did not answer within 30 seconds');
  });
});

describe('zalo default pace', () => {
  it('stays at the one daily volume a user reported a search lock for', () => {
    expect(DEFAULT_APPS.zalo.dailyCap).toBeLessThanOrEqual(30);
  });
});

describe('zalo login()', () => {
  it.each(["Can't login", 'Cannot get session, login failed', 'Đăng nhập thất bại'])('turns the library\'s "%s" into a next step, in the language of the login', async (message) => {
    const failure = new ZaloApiError(message);
    fake.loginQR = async () => {
      throw failure;
    };
    const error = await zaloAdapter.login({ ...ctx(), lang: 'vi' }).catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(AccountBanned);
    // Zalo's own words where they are Vietnamese; an English sentence of the library helps nobody here.
    expect((error as Error).message).toContain(`Đăng nhập Zalo chưa hoàn tất (${message === 'Đăng nhập thất bại' ? message : 'không rõ lý do'})`);
    expect((error as Error).message).toContain('xác nhận mật khẩu');
    expect((error as Error).cause).toBe(failure);
  });

  it('does not print the raw server answer zca-js appends to some errors', async () => {
    fake.loginQR = async () => {
      throw new ZaloApiError('QRCode login failed.\nResponse: {"data":{"token":"secret-token"}}');
    };
    const error = await zaloAdapter.login(ctx()).catch((e: unknown) => e);
    expect((error as Error).message).toContain('(QRCode login failed.)');
    expect((error as Error).message).not.toContain('secret-token');
  });

  it('saves the QR login data with mode 600 and removes the QR image', async () => {
    fake.loginQR = async ({ qrPath }, callback) => {
      writeFileSync(qrPath, 'png');
      callback({
        type: LoginQRCallbackEventType.GotLoginInfo,
        data: { cookie: CREDENTIALS.cookie, imei: CREDENTIALS.imei, userAgent: CREDENTIALS.userAgent },
      });
      return {};
    };
    await zaloAdapter.login(ctx());
    const file = join(dir, 'credentials.json');
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(CREDENTIALS);
    expectMode(file, 0o600);
    expect(existsSync(join(dir, 'login-qr.png'))).toBe(false);
  });

  it('reports a declined QR login', async () => {
    fake.loginQR = async (_options, callback) => {
      callback({ type: LoginQRCallbackEventType.QRCodeDeclined, actions: { abort() {} } });
      throw new Error('aborted');
    };
    await expect(zaloAdapter.login(ctx())).rejects.toThrow(/declined/);
    expect(existsSync(join(dir, 'credentials.json'))).toBe(false);
  });

  it('fails when the login finishes without credentials', async () => {
    fake.loginQR = async () => ({});
    await expect(zaloAdapter.login(ctx())).rejects.toThrow(/without returning credentials/);
  });

  describe('QR code in the terminal', () => {
    const PAYLOAD = 'https://zalo.me/qr/' + 'k8Jd0sQw'.repeat(6);
    const png = (payload: string, scale = 5) =>
      qrPng(qrMatrix(payload), { scale, margin: 4, colorType: 2, depth: 8 }).toString('base64');
    const generated = (image: string, actions: Record<string, unknown> = {}) => ({
      type: LoginQRCallbackEventType.QRCodeGenerated,
      data: { code: 'c', image, token: 't', options: {} },
      actions: { saveToFile: async () => { throw new Error('must not write a file'); }, retry() {}, abort() {}, ...actions },
    });
    const gotInfo = {
      type: LoginQRCallbackEventType.GotLoginInfo,
      data: { cookie: CREDENTIALS.cookie, imei: CREDENTIALS.imei, userAgent: CREDENTIALS.userAgent },
    };

    it('draws the PNG as a terminal QR (no file), then the scanned message, in the requested language', async () => {
      fake.loginQR = async (_options, callback) => {
        callback(generated(png(PAYLOAD)));
        callback({ type: LoginQRCallbackEventType.QRCodeScanned, data: { avatar: '', display_name: 'Someone' }, actions: {} });
        callback(gotInfo);
        return {};
      };
      await zaloAdapter.login({ ...ctx(), lang: 'vi' });
      const text = logs.join('\n');
      expect(text).toContain('Quét mã QR này bằng app Zalo trên điện thoại.');
      expect(text).toContain('##');
      expect(text).toContain('Đã quét mã QR. Hãy xác nhận đăng nhập trên điện thoại.');
      expect(text).not.toContain('Someone');
      expect(text).not.toMatch(/Đã lưu thông tin đăng nhập Zalo|saved for account/);
      expect(existsSync(join(dir, 'login-qr.png'))).toBe(false);
    });

    it('redraws a new code after it expires, marks it, and gives up after three expiries', async () => {
      let retries = 0;
      fake.loginQR = async (_options, callback) => {
        callback(generated(png(PAYLOAD)));
        for (let i = 0; i < 3; i++) {
          callback({ type: LoginQRCallbackEventType.QRCodeExpired, data: null, actions: { retry: () => (retries += 1), abort() {} } });
          callback(generated(png(PAYLOAD + i)));
        }
        callback({ type: LoginQRCallbackEventType.QRCodeExpired, data: null, actions: { retry: () => (retries += 1), abort() {} } });
        throw new Error('aborted');
      };
      await expect(zaloAdapter.login(ctx())).rejects.toThrow('The QR code expired too many times. Run the login again.');
      const text = logs.join('\n');
      expect(retries).toBe(3);
      expect(text).toContain('The QR code expired. Making a new one (1/3).');
      expect(text).toContain('The QR code expired. Making a new one (3/3).');
      expect(text).toContain('New QR code (#4)');
      expect(text.match(/Scan this QR code with the Zalo app on your phone\./g)).toHaveLength(1);
    });

    it('falls back to the image file (mode 600, path printed, removed afterwards) when the picture is not a readable QR', async () => {
      let saved = '';
      fake.loginQR = async ({ qrPath }, callback) => {
        callback(
          generated('not-a-png', {
            saveToFile: async (path: string) => {
              saved = path;
              writeFileSync(path, 'png');
            },
          }),
        );
        await vi.waitFor(() => expect(logs.join('\n')).toContain('scan this picture instead'));
        expectMode(qrPath, 0o600);
        callback(gotInfo);
        return {};
      };
      await zaloAdapter.login(ctx());
      expect(saved).toBe(join(dir, 'login-qr.png'));
      expect(logs.join('\n')).toContain(`scan this picture instead: ${join(dir, 'login-qr.png')}`);
      expect(logs.join('\n')).not.toContain('The QR picture was opened'); // stdout is not a terminal here
      expect(existsSync(join(dir, 'login-qr.png'))).toBe(false);
    });
  });
});

describe('opening the QR picture', () => {
  const onMac = (isTTY = true): void => {
    vi.spyOn(process, 'platform', 'get').mockReturnValue('darwin');
    vi.stubGlobal('process', new Proxy(process, { get: (target, key) => (key === 'stdout' ? { isTTY } : Reflect.get(target, key)) }));
  };
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const picture = (path: string, mode = 0o600): string => {
    writeFileSync(path, 'png');
    chmodSync(path, mode);
    return path;
  };

  // Windows has no modes, and nothing to refuse for them.
  it.skipIf(process.platform === 'win32')('happens only for a private file inside the folder of the account', async () => {
    onMac();
    const account = join(dir, 'z1');
    mkdirSync(join(account, 'folder'), { recursive: true });
    chmodSync(join(account, 'folder'), 0o600);
    const refused = [
      picture(join(account, 'open-to-others.png'), 0o644),
      picture(join(dir, 'outside.png')),
      // The name of the folder alone is not enough.
      (mkdirSync(join(dir, 'z10')), picture(join(dir, 'z10', 'login-qr.png'))),
      join(account, 'folder'),
      join(account, 'missing.png'),
    ];
    for (const path of refused) expect(await openQrPicture(path, account), path).toBe(false);
    expect(programs.started).toEqual([]);

    const good = picture(join(account, 'login-qr.png'));
    expect(await openQrPicture(good, account)).toBe(true);
    expect(programs.started).toEqual([['/usr/bin/open', [good]]]);
  });
});

describe('leaving a zalo login', () => {
  const gotInfo = { type: LoginQRCallbackEventType.GotLoginInfo, data: { cookie: CREDENTIALS.cookie, imei: CREDENTIALS.imei, userAgent: CREDENTIALS.userAgent } };

  it('while the code waits to be scanned ends the login of the library, and a scan after that is not saved', async () => {
    const stop = new AbortController();
    const abort = vi.fn();
    const scan = Promise.withResolvers<void>();
    let late: Promise<void> | undefined;
    const image = qrPng(qrMatrix('https://zalo.me/qr/abc'), { scale: 5, margin: 4, colorType: 2, depth: 8 }).toString('base64');
    fake.loginQR = async (_options, callback) => {
      callback({ type: LoginQRCallbackEventType.QRCodeGenerated, data: { image }, actions: { abort, retry() {}, saveToFile: async () => {} } });
      late = scan.promise.then(() => callback(gotInfo));
      await late;
      return {};
    };
    const left = expect(zaloAdapter.login({ ...ctx(), signal: stop.signal })).rejects.toBeInstanceOf(PromptCancelled);
    await vi.waitFor(() => expect(logs.length).toBeGreaterThan(1));
    stop.abort();
    stop.abort();
    await left;
    expect(abort).toHaveBeenCalledOnce();
    scan.resolve();
    await late;
    expect(existsSync(join(dir, 'credentials.json'))).toBe(false);

    // Whatever the library still wants to ask for does not go out either.
    const sent = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      init?.signal?.throwIfAborted();
      return new Response();
    });
    await expect(fake.options?.polyfill?.('https://id.zalo.me/account/authen/qr/waiting-scan')).rejects.toThrow();
    sent.mockRestore();
  });

  it('just as the login comes through saves nothing', async () => {
    const stop = new AbortController();
    fake.loginQR = async (_options, callback) => {
      callback(gotInfo);
      stop.abort();
      return {};
    };
    await expect(zaloAdapter.login({ ...ctx(), signal: stop.signal })).rejects.toBeInstanceOf(PromptCancelled);
    expect(existsSync(join(dir, 'credentials.json'))).toBe(false);
  });
});
