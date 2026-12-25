import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { untilStopped } from '../src/adapters/login-stop.ts';
import { createProgram, menuHost, type CliDeps } from '../src/cli.ts';
import { DISCARDED_LOGIN } from '../src/config.ts';
import { translate } from '../src/i18n/index.ts';
import type { LoginRun } from '../src/menu/context.ts';
import { PromptCancelled } from '../src/prompt.ts';
import type { AdapterContext } from '../src/types.ts';
import { UserError } from '../src/user-error.ts';
import { allow, deny } from './helpers/permissions.ts';

let dir: string;
let logs: string[];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pac-login-stop-'));
  mkdirSync(join(dir, 'app'));
  writeFileSync(join(dir, 'app', 'checker.config.json'), JSON.stringify({ configVersion: 3, dataDir: 'data', apps: { telegram: { options: { apiId: 1, session: 'kept' } } } }));
  logs = [];
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const accountDir = (name: string): string => join(dir, 'app', 'data', 'sessions', 'telegram', name);

function deps(login: (ctx: AdapterContext) => Promise<void>, more: CliDeps = {}): CliDeps {
  return {
    loadAdapter: async (app) => ({ app, login, open: async () => { throw new Error('not opened'); } }),
    env: { HOME: dir, PHONE_APP_CHECKER_HOME: join(dir, 'app') },
    lifecycleDir: join(dir, 'lifecycle'),
    log: (message) => void logs.push(message),
    ...more,
  };
}

/** The login as the menu runs it. */
const fromMenu = (login: (ctx: AdapterContext) => Promise<void>, run: LoginRun, name = 'tg1') =>
  menuHost({ input: new PassThrough(), output: new PassThrough() }, deps(login), {}).run(['login', 'telegram', '--account', name], 'vi', undefined, run);

const waits = (ctx: AdapterContext): Promise<void> => untilStopped(ctx.signal, new Promise(() => {}));
/** Ctrl+C as the system sends it, for the listeners the program has now. */
const interrupt = (): void => void process.emit('SIGINT', 'SIGINT');

describe('a folder that still holds what an earlier login left', () => {
  it('takes no new login: it would be deleted as the old one', async () => {
    const left = join(accountDir('tg1'), 'inner');
    mkdirSync(left, { recursive: true });
    writeFileSync(join(left, 'open.db'), '');
    writeFileSync(join(accountDir('tg1'), DISCARDED_LOGIN), '');
    // What an open file does on Windows: it cannot be deleted.
    deny(left, 'changes');
    let isAsked = false;
    try {
      const run = await fromMenu(async () => void (isAsked = true), {});
      expect(run).toMatchObject({ code: 1, errorKey: 'acctLoginBusy' });
      expect(isAsked).toBe(false);
    } finally {
      allow(left);
    }
    expect(await fromMenu(async () => {}, {})).toEqual({ code: 0 });
    expect(existsSync(join(accountDir('tg1'), DISCARDED_LOGIN))).toBe(false);
  });
});

describe('a login that is left', () => {
  it.each(['a key', 'Ctrl+C'])('with %s gives the menu 130, keeps no new account and lets the next login in', async (how) => {
    const stop = new AbortController();
    const listeners = process.listenerCount('SIGINT');
    const started = Promise.withResolvers<void>();
    const running = fromMenu(async (ctx) => {
      expect(existsSync(accountDir('tg1'))).toBe(true);
      started.resolve();
      await waits(ctx);
    }, { stop });
    await started.promise;
    if (how === 'a key') stop.abort();
    else interrupt();
    expect(await running).toEqual({ code: 130 });
    expect(existsSync(accountDir('tg1'))).toBe(false);
    expect(process.listenerCount('SIGINT')).toBe(listeners);
    expect(await fromMenu(async () => {}, { stop: new AbortController() })).toEqual({ code: 0 });
    expect(logs).toEqual([]);
  });

  it('keeps the folder of an account that was there before', async () => {
    mkdirSync(accountDir('old'), { recursive: true });
    const stop = new AbortController();
    const running = fromMenu(waits, { stop }, 'old');
    stop.abort();
    expect(await running).toEqual({ code: 130 });
    expect(existsSync(accountDir('old'))).toBe(true);
  });

  it('too late, when the adapter has finished, is a login', async () => {
    const stop = new AbortController();
    expect(await fromMenu(async () => stop.abort(), { stop })).toEqual({ code: 0 });
    expect(existsSync(accountDir('tg1'))).toBe(true);
  });

  it.each([
    ['on the command line', undefined],
    ['from a menu without a terminal', {}],
  ])('Ctrl+C %s ends the program with 130', async (_name, login) => {
    const exits: number[] = [];
    const started = Promise.withResolvers<void>();
    const end = Promise.withResolvers<void>();
    const program = createProgram(
      deps(async (ctx) => {
        expect(ctx.signal).toBeUndefined();
        started.resolve();
        await end.promise;
      }, { exit: (code) => void exits.push(code), ...(login === undefined ? {} : { login, embedded: true }) }),
    );
    const running = program.parseAsync(['login', 'telegram', '--account', 'tg1'], { from: 'user' });
    await started.promise;
    interrupt();
    expect(exits).toEqual([130]);
    expect(logs).toEqual([translate('en', 'loginInterrupted'), translate('en', 'loginCheckDevices', { app: 'telegram' })]);
    end.resolve();
    await running;
  });
});

describe('a login from the menu', () => {
  it('tries settings that are not saved yet, before those of the config file', async () => {
    let options: unknown;
    await fromMenu(async (ctx) => void (options = ctx.options), { options: { apiId: 2, apiHash: 'x' } });
    expect(options).toEqual({ apiId: 2, apiHash: 'x', session: 'kept' });
  });

  it('tells when something was shown, and which message ended it, both without a command to type', async () => {
    let shown = 0;
    const result = await fromMenu(async (ctx) => {
      expect(shown).toBe(0);
      ctx.log(translate('vi', 'whatsappQrFailedHint'));
      throw new UserError('telegramErrSession', [{ account: 'tg1', code: 'X' }]);
    }, { onShown: () => { shown += 1; } });
    expect(shown).toBe(1);
    expect(logs).toEqual(['Mã QR không được? Hãy đăng nhập lại và chọn liên kết bằng số điện thoại.']);
    expect(result).toEqual({ code: 1, errorKey: 'telegramErrSession', error: 'Telegram đã kết thúc phiên đăng nhập này (X). Hãy đăng nhập lại.' });
  });

  it('on the command line the commands stay in the text', async () => {
    const hint = translate('en', 'whatsappQrFailedHint');
    const program = createProgram(deps(async (ctx) => {
      ctx.log(hint);
      throw new Error(translate('en', 'telegramErrSession', { account: 'tg1', code: 'X' }));
    }));
    await expect(program.parseAsync(['login', 'telegram', '--account', 'tg1'], { from: 'user' })).rejects.toThrow('login telegram --account tg1');
    expect(logs).toContain(hint);
  });
});

describe('untilStopped', () => {
  it('gives the answer of the work, or stops waiting for it and lets go of the signal', async () => {
    const { signal } = new AbortController();
    expect(await untilStopped(signal, Promise.resolve(7))).toBe(7);
    expect(await untilStopped(undefined, Promise.resolve(8))).toBe(8);
    // The work that fails afterwards is no unhandled rejection: vitest would report it.
    const late = Promise.withResolvers<void>();
    await expect(untilStopped(AbortSignal.abort(), late.promise)).rejects.toBeInstanceOf(PromptCancelled);
    late.reject(new Error('late'));
  });
});
