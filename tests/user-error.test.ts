import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { menuHost } from '../src/cli.ts';
import type { App } from '../src/types.ts';
import { reworded, UserError, userMessage } from '../src/user-error.ts';
import { commandEnv, type CommandEnv } from './helpers/command-env.ts';
import { scriptedTerminal } from './helpers/menu-io.ts';

describe('userMessage', () => {
  const system = (code: string, more: object = {}): Error => Object.assign(new Error(`${code}: raw text`), { code, ...more });

  it('says a UserError in every language, whatever its text on the command line is', () => {
    const error = new UserError('errCfgNumber', [{ setting: 'maxAgeDays' }], { message: 'maxAgeDays must be a non-negative number' });
    expect(error.message).toBe('maxAgeDays must be a non-negative number');
    expect(userMessage(error, 'vi')).toBe('"maxAgeDays" phải là một số từ 0 trở lên, không có dấu ngoặc kép.');
    expect(userMessage(error, 'en')).toBe('"maxAgeDays" must be a number, 0 or more, without quotes.');
    const longer = reworded(error, `${error.message}; not writing`);
    expect(longer.message).toBe('maxAgeDays must be a non-negative number; not writing');
    expect(userMessage(longer, 'vi')).toBe(userMessage(error, 'vi'));
  });

  it.each([
    [system('ENOSPC'), 'Ổ đĩa đã đầy'],
    [system('EACCES', { path: '/a/b' }), 'Máy không cho chương trình dùng /a/b'],
    [system('ENOENT', { path: '/a/b' }), 'Không tìm thấy file: /a/b'],
    [system('ENOTFOUND'), 'Không kết nối được với app'],
    [new TypeError('fetch failed', { cause: system('ECONNREFUSED') }), 'Không kết nối được với app'],
    [system('EMFILE'), 'Máy từ chối một việc mà chương trình cần làm (EMFILE)'],
  ])('puts what the system refused into words: %s', (error, text) => {
    expect(userMessage(error, 'vi')).toContain(text);
  });

  it('leaves a programming error as it is', () => {
    expect(userMessage(new Error('the adapter returned no result map'), 'vi')).toBe('the adapter returned no result map');
    expect(userMessage(Object.assign(new Error('bad call'), { code: 'ERR_INVALID_ARG_TYPE' }), 'vi')).toBe('bad call');
  });
});

describe('the same failure on the command line and in the menu', () => {
  let home: string;
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'pac-user-error-'));
    mkdirSync(join(home, 'app'));
  });
  afterEach(() => rmSync(home, { recursive: true, force: true }));

  it('is Vietnamese in the menu, and the code is the same', async () => {
    writeFileSync(join(home, 'app', 'checker.config.json'), '{ "configVersion": 3, "maxAgeDays": "soon" }');
    const env = { HOME: home, PHONE_APP_CHECKER_HOME: join(home, 'app') };
    const host = menuHost(scriptedTerminal([]).io, { env, lifecycleDir: join(home, 'lifecycle'), log: () => {}, print: () => {} }, {});
    expect(await host.run(['accounts'], 'vi')).toMatchObject({ code: 1, error: '"maxAgeDays" phải là một số từ 0 trở lên, không có dấu ngoặc kép.' });
  });
});

describe('Ctrl+C during a login', () => {
  let env: CommandEnv;
  beforeEach(() => {
    env = commandEnv({});
  });
  afterEach(() => env.dispose());

  const interrupt = async (app: App, lang?: string): Promise<string[]> => {
    const codes: number[] = [];
    const login = async (): Promise<void> => {
      process.emit('SIGINT');
      throw new Error('the process ends here');
    };
    const deps = { loadAdapter: async () => ({ app, login, open: async () => Promise.reject(new Error('unused')) }), exit: (code: number) => void codes.push(code) };
    await expect(env.run(['login', app, ...(lang === undefined ? [] : ['--lang', lang])], { deps })).rejects.toThrow('the process ends here');
    expect(codes).toEqual([130]);
    return env.logs.splice(0);
  };

  it('says that nothing was saved here, and that the app may have linked this computer all the same', async () => {
    expect(await interrupt('whatsapp')).toEqual([
      'Login interrupted; nothing was saved.',
      'whatsapp may already have linked this computer. Look at the list of linked devices in the app on your phone, and remove this one if you do not want it.',
    ]);
    expect((await interrupt('zalo', 'vi'))[1]).toContain('Hãy xem danh sách thiết bị đã liên kết');
  });

  it('does not send anybody to a list that the app does not have', async () => {
    expect(await interrupt('threema')).toEqual(['Login interrupted; nothing was saved.']);
  });
});
