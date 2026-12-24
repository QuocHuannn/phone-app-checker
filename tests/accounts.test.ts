import { existsSync, mkdirSync, readdirSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { discardLogin, finishAccountRemovals, removeAccount } from '../src/accounts.ts';
import { listAccountNames, loadConfig } from '../src/config.ts';
import { localDay, Store } from '../src/store.ts';
import type { App } from '../src/types.ts';
import { commandEnv, filesWith, NOW, type CommandEnv } from './helpers/command-env.ts';
import { allow, deny } from './helpers/permissions.ts';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

let env: CommandEnv;

beforeEach(() => {
  env = commandEnv({ telegram: ['a', 'b'], zalo: ['z'], viber: ['v'] });
  for (const [app, name] of [['telegram', 'a'], ['telegram', 'b'], ['zalo', 'z'], ['viber', 'v']] as const) writeFileSync(join(login(app, name), 'creds.json'), `secret-${name}`);
});
afterEach(() => env.dispose());

const login = (app: App, name: string): string => join(env.dataDir, 'sessions', app, name);
const names = (app: App): string[] => listAccountNames(loadConfig(env.config), app);

function withStore<T>(work: (store: Store) => T): T {
  const store = Store.open(env.dataDir);
  try {
    return work(store);
  } finally {
    store.close();
  }
}

/** `removeAccount` with a store that stays open until it is done. */
async function remove(app: App, name: string, rename?: typeof renameSync): Promise<void> {
  const store = Store.open(env.dataDir);
  try {
    await removeAccount({ config: loadConfig(env.config), store, app, name, now: NOW }, rename);
  } finally {
    store.close();
  }
}

const use = (app: App, name: string, usedToday: number, more: { cooldownUntil?: number; disabledReason?: string } = {}): void =>
  withStore((store) => store.saveAccount({ ...store.getAccount(app, name), day: localDay(NOW), usedToday, ...more }));

describe('account-remove', () => {
  it('deletes a link in the folder of a login, never what it leads to', async () => {
    const pictures = join(env.dataDir, '..', 'pictures');
    mkdirSync(pictures);
    writeFileSync(join(pictures, '1.png'), 'mine');
    // On Windows a junction, which anybody can make.
    symlinkSync(pictures, join(login('telegram', 'a'), 'link'), 'junction');
    await remove('telegram', 'a');
    expect(existsSync(login('telegram', 'a'))).toBe(false);
    symlinkSync(pictures, join(login('zalo', 'z'), 'link'), 'junction');
    discardLogin(login('zalo', 'z'));
    expect(existsSync(login('zalo', 'z'))).toBe(false);
    expect(readdirSync(pictures)).toEqual(['1.png']);
  });

  it('removes one login and nothing else, and says what is left to do in the app', async () => {
    use('telegram', 'a', 7);
    expect(await env.run(['account-remove', 'telegram', 'a'], { typed: ['y'] })).toBe(0);
    expect(names('telegram')).toEqual(['b']);
    expect(filesWith(env.dataDir, 'secret-a')).toEqual([]);
    expect(filesWith(env.dataDir, 'secret-')).toEqual(['telegram/b', 'viber/v', 'zalo/z'].map((login) => join('sessions', login, 'creds.json')));
    const said = env.printed.join('\n');
    expect(said).toContain('The telegram account "a" was removed');
    expect(said).toContain('today (7)');
    expect(said).toContain('telegram itself still lists this computer');

    env.printed.length = 0;
    await env.run(['accounts']);
    expect(env.printed.join('\n')).not.toMatch(/telegram\s+a\s/);
    expect(env.printed.join('\n')).toMatch(/telegram\s+b\s+ready/);

    // Viber runs on the user's own device: there is no linked computer to remove.
    env.printed.length = 0;
    await env.run(['account-remove', 'viber', 'v', '--yes']);
    expect(env.printed.join('\n')).not.toContain('still lists');
  });

  it('does not give a new login of the same name a fresh daily cap', async () => {
    use('telegram', 'a', 200, { disabledReason: 'banned' });
    await env.run(['account-remove', 'telegram', 'a', '--yes']);
    await env.run(['login', 'telegram', '--account', 'a']);
    expect(withStore((store) => store.getAccount('telegram', 'a'))).toMatchObject({ usedToday: 200, disabledReason: null });
    env.printed.length = 0;
    await env.run(['accounts']);
    expect(env.printed.join('\n')).toMatch(/telegram\s+a\s+ready\s+200\/200/);
  });

  it('does not forget either what a killed run asked after midnight', async () => {
    withStore((store) => store.saveAccount({ ...store.getAccount('telegram', 'a'), day: localDay(NOW - DAY), usedToday: 200, batchOut: true }));
    await env.run(['account-remove', 'telegram', 'a', '--yes']);
    await env.run(['login', 'telegram', '--account', 'a']);
    expect(withStore((store) => store.getAccount('telegram', 'a'))).toMatchObject({ day: localDay(NOW), usedToday: loadConfig(env.config).apps.telegram.batchSize });
  });

  it('does not end a rest by removing the account and logging in again', async () => {
    use('telegram', 'a', 5, { cooldownUntil: NOW + 30 * HOUR });
    await env.run(['account-remove', 'telegram', 'a', '--yes']);
    await env.run(['login', 'telegram', '--account', 'a']);
    expect(withStore((store) => store.getAccount('telegram', 'a'))).toMatchObject({ cooldownUntil: NOW + 30 * HOUR, usedToday: 5, disabledReason: null });
  });

  it('keeps a rest until it is over, then forgets the account for good', async () => {
    use('telegram', 'a', 5, { cooldownUntil: NOW + 30 * HOUR });
    use('zalo', 'z', 1);
    await remove('telegram', 'a');
    withStore((store) => {
      const recorded = (): number => (store.db.prepare("SELECT COUNT(*) AS n FROM accounts WHERE app = 'telegram'").get() as { n: number }).n;
      expect(store.getAccount('telegram', 'a').cooldownUntil).toBe(NOW + 30 * HOUR);
      store.removeAccount('zalo', 'z', NOW + DAY);
      expect(recorded()).toBe(1);
      store.removeAccount('zalo', 'z', NOW + 2 * DAY);
      expect(recorded()).toBe(0);
    });
  });

  it('asks first, refuses without a terminal, a name that is not there and a running check', async () => {
    await env.run(['account-remove', 'telegram', 'a'], { typed: [''] });
    expect(env.printed).toEqual(['Nothing was changed.']);
    await expect(env.run(['account-remove', 'telegram', 'a'])).rejects.toThrow(/--yes/);
    await expect(env.run(['account-remove', 'telegram', 'nobody', '--yes'])).rejects.toThrow('There is no telegram account "nobody"');
    await expect(env.run(['account-remove', 'telegram', '../a', '--yes'])).rejects.toThrow(/Invalid account name/);
    writeFileSync(join(env.dataDir, 'check.lock'), JSON.stringify({ pid: process.pid }));
    await expect(env.run(['account-remove', 'telegram', 'a', '--yes'])).rejects.toThrow(/already running/);
    expect(names('telegram')).toEqual(['a', 'b']);
    expect(existsSync(join(login('telegram', 'a'), 'creds.json'))).toBe(true);
  });

  it('takes an account off the list whose login is already gone', async () => {
    use('telegram', 'gone', 3);
    await env.run(['account-remove', 'telegram', 'gone', '--yes']);
    env.printed.length = 0;
    await env.run(['accounts']);
    expect(env.printed.join('\n')).not.toContain('gone');
  });
});

describe('an account whose files are in use (as on Windows)', () => {
  const inUse = (code: string): Error => Object.assign(new Error(code), { code });

  it('is moved as soon as the files are free', async () => {
    let refusals = 2;
    await remove('telegram', 'a', (from, to) => {
      refusals -= 1;
      if (refusals >= 0) throw inUse('EBUSY');
      renameSync(from, to);
    });
    expect(names('telegram')).toEqual(['b']);
  });

  it('is left whole when they never are', async () => {
    use('telegram', 'a', 1);
    const never = (): never => {
      throw inUse('EPERM');
    };
    await expect(remove('telegram', 'a', never)).rejects.toThrow(/in use, so nothing was removed/);
    expect(names('telegram')).toEqual(['a', 'b']);
    expect(withStore((store) => store.listAccounts().map(({ name }) => name))).toEqual(['a']);
  });
});

describe('an interrupted removal', () => {
  it('is finished by the next command, whichever it is', async () => {
    // As a process leaves it that was killed right after it moved the login away.
    const waiting = join(env.dataDir, 'sessions', '.removed', '0123456789abcdef');
    mkdirSync(waiting, { recursive: true });
    writeFileSync(join(waiting, 'creds.json'), 'secret-old');
    await env.run(['accounts']);
    expect(filesWith(env.dataDir, 'secret-old')).toEqual([]);
    expect(readdirSync(join(env.dataDir, 'sessions')).sort()).toEqual(['telegram', 'viber', 'zalo']);
  });

  it.skipIf(process.getuid?.() === 0)('says so when files could not be deleted, and tries again later', async () => {
    const locked = join(login('telegram', 'a'), 'keys');
    mkdirSync(locked);
    writeFileSync(join(locked, 'key'), 'secret-key');
    deny(locked, 'changes');
    await env.run(['account-remove', 'telegram', 'a', '--yes']);
    expect(env.printed.join('\n')).toContain('could not be deleted yet');
    expect(names('telegram')).toEqual(['b']);

    expect(finishAccountRemovals(env.dataDir)).toBe(false);
    const removed = join(env.dataDir, 'sessions', '.removed');
    allow(join(removed, readdirSync(removed)[0] ?? '', 'keys'));
    expect(finishAccountRemovals(env.dataDir)).toBe(true);
    expect(filesWith(env.dataDir, 'secret-key')).toEqual([]);
  });
});
