import { copyFileSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tl } from '@mtcute/node';
import type * as Mtcute from '@mtcute/node';
import { telegramAdapter } from '../src/adapters/telegram.ts';
import { LANGS } from '../src/i18n/index.ts';
import { PromptCancelled } from '../src/prompt.ts';
import { AccountBanned, LookupFailed, RateLimited, type AdapterContext, type PhoneNumber } from '../src/types.ts';

// Test double for the mtcute client only; the adapter and mtcute's tl/RpcError are real. The lookup itself is
// tested on the real client in adapter-telegram-lookup.test.ts.
const fake = vi.hoisted(() => ({
  instances: [] as Array<{
    calls: Array<{ method: string; params: Record<string, unknown>; timeout?: number }>;
    destroyed: boolean;
    options: Record<string, unknown>;
  }>,
  onCall: undefined as undefined | ((method: string, params: Record<string, unknown>) => unknown),
  getMe: undefined as undefined | (() => Promise<unknown>),
  connect: undefined as undefined | (() => Promise<void>),
  /** Telegram goes silent: at the first request of a login, or once the login code was typed. */
  silentAt: undefined as undefined | 'start' | 'code',
  /** Called once Telegram has accepted the login and the session file has it, before the library says so. */
  accepted: undefined as undefined | (() => Promise<void> | void),
  /** Called when the client is closed. */
  closing: undefined as undefined | (() => void),
  /** The client never finishes closing, and keeps its file open. */
  hangsAtClose: false,
  /** How long the person takes to type the phone number. */
  typingMs: 0,
  startAnswers: [] as string[],
  startError: undefined as unknown,
  qrUrls: [] as string[],
  qrPassword: false,
  qrWaitForAbort: false,
  lastStart: undefined as undefined | { phone?: unknown },
  startUser: undefined as undefined | { displayName?: string; phoneNumber?: string | null },
}));

vi.mock('../src/prompt.ts', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  askVisible: async (question: string) => {
    if (fake.typingMs > 0) await new Promise((resolve) => setTimeout(resolve, fake.typingMs));
    return `visible:${question}`;
  },
  askHidden: async (question: string) => `hidden:${question}`,
}));

vi.mock('@mtcute/node', async (importOriginal) => {
  const real = await importOriginal<typeof Mtcute>();
  class FakeTelegramClient {
    calls: Array<{ method: string; params: Record<string, unknown>; timeout?: number }> = [];
    destroyed = false;
    onConnectionState = { add: () => undefined, remove: () => undefined };
    options: Record<string, unknown>;
    file: undefined | { exec: (sql: string) => void; close: () => void };
    constructor(options: Record<string, unknown>) {
      this.options = options;
      fake.instances.push(this);
    }
    async connect() {
      await fake.connect?.();
    }
    /** Opens the session file for real, with the driver the adapter gave. */
    async prepare() {
      const { driver } = this.options.storage as { driver: { _createDatabase: () => FakeTelegramClient['file'] } };
      this.file = driver._createDatabase();
      this.file?.exec('CREATE TABLE login (who TEXT)');
    }
    async start(params: Parameters<FakeTelegramClient['answer']>[0]) {
      const user = await this.answer(params);
      this.file?.exec("INSERT INTO login VALUES ('new')");
      await fake.accepted?.();
      return user;
    }
    async answer(params: {
      phone: () => Promise<string>;
      code: () => Promise<string>;
      password: () => Promise<string>;
      qrCodeHandler?: (url: string, expires: Date) => void;
      abortSignal?: AbortSignal;
    }) {
      if (fake.startError) throw fake.startError;
      if (fake.silentAt === 'start') await new Promise(() => {});
      fake.lastStart = params;
      if (params.qrCodeHandler) {
        for (const url of fake.qrUrls) params.qrCodeHandler(url, new Date(Date.now() + 30_000));
        if (fake.qrPassword) fake.startAnswers.push(`password:${await params.password()}`);
        if (fake.qrWaitForAbort) {
          const { promise, reject } = Promise.withResolvers<never>();
          params.abortSignal?.addEventListener('abort', () => reject(params.abortSignal?.reason));
          await promise;
        }
        return fake.startUser as never;
      }
      fake.startAnswers.push(`phone:${await params.phone()}`);
      fake.startAnswers.push(`code:${await params.code()}`);
      if (fake.silentAt === 'code') await new Promise(() => {});
      fake.startAnswers.push(`password:${await params.password()}`);
      return fake.startUser as never;
    }
    async getMe() {
      return fake.getMe ? fake.getMe() : { id: 1 };
    }
    async call(params: { _: string } & Record<string, unknown>, options?: { timeout?: number }) {
      this.calls.push({ method: params._, params, timeout: options?.timeout });
      if (!fake.onCall) throw new Error('unexpected call');
      return fake.onCall(params._, params);
    }
    async destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      if (fake.hangsAtClose) await new Promise(() => {});
      this.file?.close();
      fake.closing?.();
    }
  }
  return { ...real, TelegramClient: FakeTelegramClient };
});

const A: PhoneNumber = { e164: '+84901234567', country: 'VN' };

let dir: string;
let logs: string[];

function ctx(options: Record<string, unknown> = { apiId: 12345, apiHash: 'hash' }): AdapterContext {
  return {
    app: 'telegram',
    account: 'tg1',
    accountDir: dir,
    pacing: {
      enabled: true,
      batchSize: 10,
      dailyCap: 200,
      minIntervalMs: 0,
      jitterMs: 0,
      rateLimitCooldownMs: 1000,
      errorCooldownMs: 1000,
    },
    options,
    log: (message) => logs.push(message),
  };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tg-adapter-'));
  fake.startError = undefined;
  fake.qrUrls = [];
  fake.qrPassword = false;
  fake.qrWaitForAbort = false;
  fake.lastStart = undefined;
  fake.startUser = undefined;
  logs = [];
  fake.instances.length = 0;
  fake.onCall = undefined;
  fake.getMe = undefined;
  fake.connect = undefined;
  fake.silentAt = undefined;
  fake.accepted = undefined;
  fake.closing = undefined;
  fake.hangsAtClose = false;
  fake.typingMs = 0;
  delete process.env.TELEGRAM_API_ID;
  delete process.env.TELEGRAM_API_HASH;
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('telegram credentials', () => {
  it('fails with setup instructions when api credentials are missing', async () => {
    await expect(telegramAdapter.open(ctx({}))).rejects.toThrow(/TELEGRAM_API_ID/);
  });

  it('accepts credentials from the environment', async () => {
    process.env.TELEGRAM_API_ID = '777';
    process.env.TELEGRAM_API_HASH = 'abc';
    // checker.config.example.json ships apiId/apiHash as null so the environment is used.
    const session = await telegramAdapter.open(ctx({ apiId: null, apiHash: null }));
    expect(fake.instances[0]?.options.apiId).toBe(777);
    await session.close();
  });
});

describe('telegram login()', () => {
  it('asks for the phone visibly, and the code and 2FA password without echo, then destroys the client', async () => {
    fake.startAnswers.length = 0;
    await telegramAdapter.login(ctx());
    expect(fake.startAnswers).toEqual([
      'phone:visible:Telegram phone number (international format, for example +84901234567 · Esc or b back): ',
      'code:hidden:Login code sent by Telegram (not shown while you type · Esc or b back): ',
      'password:hidden:Two-step verification password (not shown while you type · Esc or b back): ',
    ]);
    expect(fake.instances[0]?.destroyed).toBe(true);
    // The success line ("Logged in ...") is printed once by the login command, not by each adapter.
    expect(logs.join('\n')).not.toContain('session saved');
  });

  it('asks in the language it was given', async () => {
    fake.startAnswers.length = 0;
    await telegramAdapter.login({ ...ctx(), lang: 'vi' });
    expect(fake.startAnswers[0]).toBe('phone:visible:Số điện thoại Telegram (dạng quốc tế, ví dụ +84901234567 · Esc hoặc b quay lại): ');
    expect(logs.join('\n')).not.toContain('đã đăng nhập');
  });

  describe('QR login (--method qr)', () => {
    const qr = (extra: Partial<AdapterContext> = {}): AdapterContext => ({ ...ctx(), loginChoice: { method: 'qr' }, ...extra });

    it('draws every token Telegram issues as a QR code, marks the refreshed one, and never asks for a phone or code', async () => {
      fake.qrUrls = ['tg://login?token=AAAA', 'tg://login?token=BBBB'];
      fake.startAnswers.length = 0;
      await telegramAdapter.login(qr());
      const text = logs.join('\n');
      expect(text).toContain('Scan this QR code with the Telegram app on your phone.');
      expect(text).toContain('Link Desktop Device');
      expect(text).toContain('New QR code (#2)');
      expect(text.match(/##/g)?.length ?? 0).toBeGreaterThan(100); // two codes, drawn in plain mode (not a terminal here)
      expect(fake.startAnswers).toEqual([]);
      expect(fake.lastStart?.phone).toBeUndefined();
      expect(logs.at(-1)).toContain('New QR code (#2)');
      expect(fake.instances[0]?.destroyed).toBe(true);
    });

    it('asks the two-step password without echo, after the code was scanned', async () => {
      fake.qrUrls = ['tg://login?token=AAAA'];
      fake.qrPassword = true;
      fake.startAnswers.length = 0;
      await telegramAdapter.login(qr());
      expect(fake.startAnswers).toEqual(['password:hidden:Two-step verification password (not shown while you type · Esc or b back): ']);
    });

    it('gives up with a clear message when nobody scans in time', async () => {
      vi.useFakeTimers();
      try {
        fake.qrUrls = ['tg://login?token=AAAA'];
        fake.qrWaitForAbort = true;
        const done = telegramAdapter.login(qr()).catch((error: Error) => error);
        await vi.advanceTimersByTimeAsync(300_001);
        expect(await done).toMatchObject({ message: 'Nobody scanned the QR code in time. Run the login again.' });
        expect(fake.instances[0]?.destroyed).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it('never uses the echoing client.input for login input', async () => {
    fake.startAnswers.length = 0;
    await telegramAdapter.login(ctx());
    expect(fake.startAnswers.some((answer) => answer.includes('input:'))).toBe(false);
  });

  it('runs mtcute without an update loop and with a storage that cannot persist peers', async () => {
    await telegramAdapter.login(ctx());
    const options = fake.instances[0]?.options as { disableUpdates?: boolean; storage?: { peers: { store: (peer: unknown) => unknown } } };
    expect(options.disableUpdates).toBe(true);
    expect(options.storage?.peers.store({})).toBeUndefined();
  });

  it('destroys the client when login fails', async () => {
    fake.startError = new Error('PHONE_CODE_INVALID');
    await expect(telegramAdapter.login(ctx())).rejects.toThrow('PHONE_CODE_INVALID');
    expect(fake.instances[0]?.destroyed).toBe(true);
  });

  describe('after a successful login', () => {
    it('shows who was linked: the name and the masked number, never the full number or anything from the session', async () => {
      fake.startUser = { displayName: 'An \u001b[31mNguyen', phoneNumber: '84901234567' };
      await telegramAdapter.login({ ...ctx(), loginChoice: { method: 'qr' } });
      const text = logs.join('\n');
      expect(text).toMatch(/Telegram account linked: An\s+Nguyen \(\+8490\*\*\*\*567\)\./);
      expect(text).not.toContain('84901234567');
      expect(text).not.toContain('\u001b');
      expect(text).not.toMatch(/session|auth_key|token=/i);
    });

    it('is translated and still prints nothing when Telegram told us nothing', async () => {
      fake.startUser = { displayName: 'Lan', phoneNumber: null };
      await telegramAdapter.login({ ...ctx(), lang: 'vi' });
      expect(logs.join('\n')).toContain('Đã liên kết tài khoản Telegram: Lan.');
      logs.length = 0;
      fake.startUser = undefined;
      await telegramAdapter.login(ctx());
      expect(logs.join('\n')).not.toContain('linked');
    });
  });

  describe('refusals from Telegram are explained in plain words', () => {
    const refuse = async (error: Error, lang?: AdapterContext['lang']) => {
      fake.startError = error;
      const failure = await telegramAdapter.login({ ...ctx(), ...(lang === undefined ? {} : { lang }) }).catch((caught: Error) => caught);
      expect(fake.instances.at(-1)?.destroyed).toBe(true);
      return failure as Error;
    };

    it('FLOOD_WAIT says how long to wait', async () => {
      const error = tl.RpcError.fromTl({ errorCode: 420, errorMessage: 'FLOOD_WAIT_45' });
      const failure = await refuse(error);
      expect(failure.message).toBe('Telegram asks you to wait 45 s before trying again (too many attempts). Nothing is wrong with your account; try again later.');
      expect(failure.cause).toBe(error);
      const long = await refuse(tl.RpcError.fromTl({ errorCode: 420, errorMessage: 'FLOOD_WAIT_7500' }));
      expect(long.message).toContain('wait 2 h 05 min');
    });

    it.each([
      ['PHONE_MIGRATE_4', 303, 'moving this number to another server'],
      ['SESSION_PASSWORD_NEEDED', 401, 'two-step password'],
      ['PHONE_NUMBER_INVALID', 400, 'international format'],
      ['PHONE_CODE_INVALID', 400, 'login code is wrong'],
      ['PHONE_CODE_EXPIRED', 400, 'code expired'],
      ['PASSWORD_HASH_INVALID', 400, 'two-step password is wrong'],
      ['API_ID_INVALID', 400, 'rejected the api_id / api_hash'],
      ['PHONE_NUMBER_BANNED', 400, 'does not let this phone number log in'],
      ['PHONE_NUMBER_FLOOD', 400, 'blocked further login attempts'],
      ['FROZEN_METHOD_INVALID', 420, 'has frozen this account'],
      ['SOMETHING_NEW', 400, 'refused the request (SOMETHING_NEW)'],
    ])('%s', async (text, code, wanted) => {
      const error = new tl.RpcError(code, text);
      const failure = await refuse(error);
      expect(failure.message).toContain(wanted);
      expect(failure.cause).toBe(error);
      // Plain words, not a stack of codes: the raw code is only quoted where it helps (unknown ones, the few named in the text).
      expect(failure.message.length).toBeLessThan(260);
    });

    it('speaks the language of the login', async () => {
      const failure = await refuse(tl.RpcError.fromTl({ errorCode: 420, errorMessage: 'FLOOD_WAIT_30' }), 'vi');
      expect(failure.message).toBe('Telegram yêu cầu bạn đợi 30 giây trước khi thử lại (quá nhiều lần thử). Tài khoản của bạn không có vấn đề gì; hãy thử lại sau.');
    });

    it('leaves errors that are not Telegram refusals alone', async () => {
      const error = new Error('getaddrinfo ENOTFOUND');
      expect(await refuse(error)).toBe(error);
    });
  });
});

describe('telegram open()', () => {
  it('maps a dead session to AccountBanned with a login hint and destroys the client', async () => {
    fake.getMe = async () => {
      throw new tl.RpcError(401, 'AUTH_KEY_UNREGISTERED');
    };
    const error = await telegramAdapter.open(ctx()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AccountBanned);
    expect((error as Error).message).toContain('login telegram --account tg1');
    expect(fake.instances[0]?.destroyed).toBe(true);
  });

  it('knows a frozen account when Telegram says so before the first lookup', async () => {
    fake.getMe = async () => {
      throw new tl.RpcError(420, 'FROZEN_METHOD_INVALID');
    };
    const error = await telegramAdapter.open(ctx()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AccountBanned);
    expect((error as Error).message).toContain('appeal');
  });

  it('passes unrelated connection errors through unchanged', async () => {
    fake.getMe = async () => {
      throw new Error('ECONNRESET');
    };
    await expect(telegramAdapter.open(ctx())).rejects.toThrow('ECONNRESET');
  });
});

describe('telegram time limits', () => {
  const never = (): Promise<never> => new Promise(() => {});
  /** What mtcute makes of a call that outlives its `timeout`. */
  const timedOut = () => new tl.RpcError(400, 'TIMEOUT');

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(['connect', 'getMe'] as const)('gives up on opening a session when %s never ends, and discards the client', async (step) => {
    fake[step] = never;
    const pending = telegramAdapter.open(ctx()).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(30_001);
    const error = await pending;
    expect((error as Error).message).toContain('Telegram did not answer within 30 seconds');
    expect(error).not.toBeInstanceOf(AccountBanned);
    expect(fake.instances[0]?.destroyed).toBe(true);
  });

  it.each(['start', 'code'] as const)('ends a login during which Telegram goes silent (%s)', async (at) => {
    fake.silentAt = at;
    const pending = telegramAdapter.login({ ...ctx(), lang: 'vi' }).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(30_001);
    expect(((await pending) as Error).message).toContain('Telegram không trả lời trong 30 giây');
    expect(fake.instances[0]?.destroyed).toBe(true);
  });

  it('does not count the time the person takes to type', async () => {
    fake.typingMs = 120_000;
    const pending = telegramAdapter.login(ctx());
    await vi.advanceTimersByTimeAsync(120_001);
    await expect(pending).resolves.toBeUndefined();
  });

  it('limits a lookup and says that Telegram did not answer', async () => {
    fake.onCall = () => {
      throw timedOut();
    };
    const session = await telegramAdapter.open(ctx());
    const outcome = session.check([A]).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(3_000);
    const error = await outcome;
    expect((error as Error).message).toContain('Telegram did not answer within 30 seconds');
    expect(error).toBeInstanceOf(LookupFailed);
    expect(fake.instances[0]!.calls.map((c) => [c.method, c.timeout])).toEqual([['contacts.resolvePhone', 30_000]]);
  });
});

describe('telegram check()', () => {
  // The first lookup of a session waits 3 s.
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const failureOf = async (ctx: AdapterContext): Promise<Error> => {
    const session = await telegramAdapter.open(ctx);
    const outcome = session.check([A]).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(3_000);
    return (await outcome) as Error;
  };

  it('gives the reasons in the language of the run when it has one', async () => {
    fake.onCall = () => {
      throw new tl.RpcError(400, 'PEER_FLOOD');
    };
    expect((await failureOf({ ...ctx(), lang: 'vi' })).message).toContain('Telegram đã hạn chế tài khoản này vì tra cứu quá nhiều người (PEER_FLOOD)');
  });

  it('says that the account is frozen and has to appeal, in every language', async () => {
    fake.onCall = () => {
      throw new tl.RpcError(420, 'FROZEN_METHOD_INVALID');
    };
    const appeal = { en: 'submit the appeal', vi: 'gửi khiếu nại', id: 'ajukan banding', ms: 'hantar rayuan', ko: '이의를 제기하세요', zh: '提交申诉' };
    for (const lang of LANGS) {
      const error = await failureOf({ ...ctx(), lang });
      expect(error).toBeInstanceOf(AccountBanned);
      expect(error.message).toContain('FROZEN_METHOD_INVALID');
      expect(error.message).toContain(appeal[lang]);
    }
  });

  it('treats other flood-class errors as RateLimited without a wait hint', async () => {
    fake.onCall = () => {
      throw new tl.RpcError(420, 'SOMETHING_FLOOD');
    };
    const error = await failureOf(ctx());
    expect(error).toBeInstanceOf(RateLimited);
    expect((error as RateLimited).retryAfterMs).toBeUndefined();
  });

  it('close() is idempotent', async () => {
    const session = await telegramAdapter.open(ctx());
    await session.close();
    await session.close();
    expect(fake.instances[0]?.destroyed).toBe(true);
  });
});

describe('telegram sessions from earlier versions', () => {
  it('purges cached customer profiles from session.sqlite before the client opens it', async () => {
    const file = join(dir, 'session.sqlite');
    const db = new DatabaseSync(file);
    db.exec('CREATE TABLE peers (id INTEGER PRIMARY KEY, hash TEXT, usernames TEXT, updated INTEGER, phone TEXT, complete BLOB)');
    db.prepare('INSERT INTO peers VALUES (1, ?, ?, 0, ?, ?)').run('h', '[]', '84901234567', Buffer.from('CustomerFirstName'));
    db.close();

    const session = await telegramAdapter.open(ctx());
    await session.close();

    const after = new DatabaseSync(file, { readOnly: true });
    try {
      expect(after.prepare('SELECT COUNT(*) AS n FROM peers').get()).toEqual({ n: 0 });
    } finally {
      after.close();
    }
    expect(logs.join('\n')).toContain('removed 1 cached peer profile');
  });
});

describe('leaving a telegram login', () => {
  const start = (stop: AbortController, method: 'qr' | 'code' = 'qr'): Promise<unknown> =>
    telegramAdapter.login({ ...ctx(), signal: stop.signal, loginChoice: { method } }).then(() => 'logged in', (error: unknown) => error);

  it('while the QR code waits closes the client without a logout, also when it is stopped twice', async () => {
    const stop = new AbortController();
    fake.qrUrls = ['tg://login?token=AAAA'];
    fake.qrWaitForAbort = true;
    const left = start(stop);
    await vi.waitFor(() => expect(logs.length).toBeGreaterThan(0));
    stop.abort();
    stop.abort();
    expect(await left).toBeInstanceOf(PromptCancelled);
    expect(fake.instances[0]).toMatchObject({ destroyed: true, calls: [] });
  });

  /** What mtcute left of an earlier login: the row is still in the write-ahead log, as after a run that was killed. */
  function saveOldSession(): void {
    const file = join(dir, 'made');
    const db = new DatabaseSync(file);
    db.exec("PRAGMA journal_mode = WAL; CREATE TABLE login (who TEXT); INSERT INTO login VALUES ('old')");
    for (const end of ['', '-wal', '-shm']) copyFileSync(`${file}${end}`, join(dir, `session.sqlite${end}`));
    db.close();
    rmSync(file);
  }
  const savedLogin = (): unknown[] => {
    const db = new DatabaseSync(join(dir, 'session.sqlite'));
    try {
      return db.prepare('SELECT who FROM login').all().map((row) => row.who);
    } finally {
      db.close();
    }
  };
  /** Everything but the session itself, with what SQLite keeps beside it. */
  const others = (): string[] => readdirSync(dir).filter((name) => !name.startsWith('session.sqlite'));

  it('a login that works takes the place of the earlier one, as one private file', async () => {
    saveOldSession();
    fake.accepted = () => expect(savedLogin()).toEqual(['old']);
    await telegramAdapter.login(ctx());
    expect(readdirSync(dir)).toEqual(['session.sqlite']);
    if (process.platform !== 'win32') expect(statSync(join(dir, 'session.sqlite')).mode & 0o777).toBe(0o600);
    expect(savedLogin()).toEqual(['new']);
  });

  it.each(['before the library says so', 'while the client is closed'])('after Telegram has accepted it, %s, keeps the earlier session and nothing of the new one', async (when) => {
    for (const isRepeated of [true, false]) {
      if (isRepeated) saveOldSession();
      else rmSync(join(dir, 'session.sqlite'));
      const stop = new AbortController();
      if (when.startsWith('before')) {
        fake.accepted = () => {
          stop.abort();
          return new Promise(() => {});
        };
      } else fake.closing = () => stop.abort();
      expect(await start(stop)).toBeInstanceOf(PromptCancelled);
      expect(others()).toEqual([]);
      if (isRepeated) expect(savedLogin()).toEqual(['old']);
      else expect(readdirSync(dir)).toEqual([]);
    }
  });

  it('a login that fails, or whose file cannot be finished, keeps the earlier session as well', async () => {
    saveOldSession();
    fake.startError = new tl.RpcError(400, 'PHONE_CODE_INVALID');
    await expect(telegramAdapter.login(ctx())).rejects.toThrow('The login code is wrong');
    fake.startError = undefined;
    fake.closing = () => {
      throw new Error('disk I/O error');
    };
    await expect(telegramAdapter.login(ctx())).rejects.toMatchObject({ key: 'errLoginNotSaved' });
    expect(others()).toEqual([]);
    expect(savedLogin()).toEqual(['old']);
  });

  it('a program that ends in the middle takes the unfinished file with it', async () => {
    saveOldSession();
    const before = process.listeners('exit');
    const stop = new AbortController();
    fake.silentAt = 'code';
    fake.startAnswers.length = 0;
    const left = start(stop, 'code');
    await vi.waitFor(() => expect(fake.startAnswers.at(-1)).toMatch(/^code:/));
    expect(others()).not.toEqual([]);
    // What `process.exit` runs, as Ctrl+C on the command line does.
    for (const listener of process.listeners('exit')) if (!before.includes(listener)) (listener as () => void)();
    expect(others()).toEqual([]);
    stop.abort();
    await left;
    expect(process.listeners('exit')).toEqual(before);
    expect(savedLogin()).toEqual(['old']);
  });

  it.each(['is left', 'worked'])('closes and deletes the login file also when the client never finishes closing after a login that %s', async (how) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      saveOldSession();
      fake.hangsAtClose = true;
      fake.startAnswers.length = 0;
      const stop = new AbortController();
      if (how === 'is left') fake.silentAt = 'code';
      const ended = start(stop, 'code');
      await vi.waitFor(() => expect(fake.startAnswers.length > 0 && (how === 'is left' || fake.instances[0]?.destroyed)).toBeTruthy());
      stop.abort();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await ended).toBeInstanceOf(Error);
    } finally {
      vi.useRealTimers();
    }
    const { file } = fake.instances[0] as unknown as { file: { exec: (sql: string) => void } };
    // Windows deletes no file that is open.
    expect(() => file.exec('SELECT 1')).toThrow('database is not open');
    expect(others()).toEqual([]);
    expect(savedLogin()).toEqual(['old']);
  });

  it.each(['open', 'login'] as const)('what a killed program left is removed by the next %s', async (next) => {
    saveOldSession();
    for (const end of ['', '-wal', '-shm', '-journal']) writeFileSync(join(dir, `login.sqlite${end}`), 'half');
    if (next === 'open') await (await telegramAdapter.open(ctx())).close();
    else await telegramAdapter.login(ctx());
    expect(others()).toEqual([]);
    expect(savedLogin()).toEqual([next === 'open' ? 'old' : 'new']);
  });

  it('while Telegram is connecting, or checks the login code, does not wait for it', async () => {
    for (const at of ['start', 'code'] as const) {
      const stop = new AbortController();
      fake.silentAt = at;
      const left = start(stop, 'code');
      await new Promise((resolve) => setImmediate(resolve));
      stop.abort();
      expect(await left).toBeInstanceOf(PromptCancelled);
      expect(fake.instances.at(-1)?.destroyed).toBe(true);
    }
  });

  it('just after a scan does not ask for the password any more', async () => {
    const stop = new AbortController();
    fake.qrUrls = ['tg://login?token=AAAA'];
    fake.qrPassword = true;
    fake.startAnswers.length = 0;
    const log = (): void => stop.abort();
    const left = await telegramAdapter.login({ ...ctx(), signal: stop.signal, loginChoice: { method: 'qr' }, log }).catch((error: unknown) => error);
    expect(left).toBeInstanceOf(PromptCancelled);
    expect(fake.startAnswers).toEqual([]);
  });

  it.each(['API_ID_INVALID', 'API_ID_PUBLISHED_FLOOD'])('tells the caller that Telegram refused the two codes (%s)', async (text) => {
    fake.startError = new tl.RpcError(400, text);
    const error = await telegramAdapter.login({ ...ctx(), lang: 'vi' }).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ key: 'telegramErrApiId', message: expect.stringContaining('Telegram từ chối') as string });
  });
});
