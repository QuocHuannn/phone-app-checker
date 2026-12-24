import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Store } from '../src/store.ts';
import { AccountBanned, RateLimited } from '../src/types.ts';
import { commandEnv, everybody, NOW, type CommandEnv } from './helpers/command-env.ts';

const DAY = 24 * 60 * 60 * 1000;
const NUMBER = '+84901234567';

let env: CommandEnv;

beforeEach(() => {
  env = commandEnv();
});
afterEach(() => env.dispose());

/** The line about one app. */
const line = (app: string): string => (env.printed.at(-1) ?? '').split('\n').find((text) => text.trim().startsWith(app)) ?? '';

describe('check-number', () => {
  it('asks for the number and the consent, then shows the answer and leaves no trace but the stored one', async () => {
    expect(await env.run(['check-number'], { typed: ['0901 234 567', 'y'], check: (numbers, app) => everybody(app === 'zalo' ? 'not_found' : 'yes')(numbers, app) })).toBe(0);
    expect(env.sent.sort()).toEqual([`telegram ${NUMBER}`, `zalo ${NUMBER}`]);
    expect(line('telegram')).toContain('yes, has an account');
    expect(line('zalo')).toContain('not found (the person may also have hidden the number)');
    expect([...env.logs, ...env.printed].join('\n')).not.toMatch(/901234567|1 234 567/);
    // No history entry, no log, no report.
    expect(readdirSync(env.dataDir).filter((name) => !name.startsWith('checker.db')).sort()).toEqual(['sessions']);
    expect(existsSync(join(env.dir, 'report.csv'))).toBe(false);
  });

  it.each([['n'], ['']])('looks nothing up after the consent answer %j', async (answer) => {
    await env.run(['check-number'], { typed: ['0901234567', answer] });
    expect(env.printed).toEqual(['Nothing was looked up.']);
    expect(env.sent).toEqual([]);
  });

  it('asks for the consent every time, and needs --consent without a terminal', async () => {
    await env.run(['check-number'], { typed: ['0901234567', 'y'] });
    await env.run(['check-number'], { typed: ['0901234567', 'n'] });
    expect(env.printed.at(-1)).toBe('Nothing was looked up.');
    await expect(env.run(['check-number'], { piped: [NUMBER] })).rejects.toThrow(/--consent/);
    env.sent.length = 0;
    await env.run(['check-number', '--consent', '--apps', 'telegram', '--max-age', '0'], { piped: [NUMBER] });
    expect(env.sent).toEqual([`telegram ${NUMBER}`]);
  });

  it('shares the stored answers and the daily cap with check', async () => {
    await env.run(['check-number', '--consent'], { piped: [NUMBER] });
    env.sent.length = 0;
    env.now = NOW + DAY;
    await env.run(['check-number', '--consent'], { piped: [NUMBER] });
    expect(env.sent).toEqual([]);
    expect(line('telegram')).toMatch(/yes, has an account · saved answer from /);

    const list = join(env.dir, 'list.csv');
    writeFileSync(list, `phone\n${NUMBER}\n`);
    await env.run(['check', list, '--out', join(env.dir, 'report.csv')]);
    expect(env.sent).toEqual([]);

    const store = Store.open(env.dataDir);
    store.saveAccount({ ...store.getAccount('zalo', 'z'), day: '2026-12-25', usedToday: 30 });
    store.close();
    await env.run(['check-number', '--consent', '--apps', 'zalo'], { piped: ['0912345678'] });
    expect(env.sent).toEqual([]);
    expect(line('zalo')).toContain("today's limit is used up, more from ");
  });

  it('says why there is no answer, and never waits for a resting account', async () => {
    const started = env.now;
    await env.run(['check-number', '--consent', '--apps', 'telegram,zalo,whatsapp'], {
      piped: ['+6591234567'],
      check: () => {
        throw new RateLimited('slow down');
      },
    });
    expect(line('telegram')).toContain('the account is resting until ');
    expect(line('zalo')).toContain('not checked for numbers of this country');
    expect(line('whatsapp')).toContain('no account can be used, log one in first');
    expect(env.now).toBe(started);

    env = commandEnv();
    await env.run(['check-number', '--consent'], { piped: [NUMBER], check: everybody('unknown') });
    expect(line('telegram')).toContain('the app did not say, or the lookup failed');
    await env.run(['check-number', '--consent', '--apps', 'zalo'], {
      piped: [NUMBER],
      check: () => {
        throw new AccountBanned('logged out');
      },
    });
    expect(line('zalo')).toContain('no account can be used');
  });

  it('shows an answer that is too old to count as what it is', async () => {
    await env.run(['check-number', '--consent', '--apps', 'telegram'], { piped: [NUMBER] });
    env.now += 40 * DAY;
    await env.run(['check-number', '--consent', '--apps', 'telegram'], { piped: [NUMBER], check: everybody('unknown') });
    expect(line('telegram')).toMatch(/no answer: .* · an older answer from .* was yes/);
  });

  it('refuses while a check runs', async () => {
    writeFileSync(join(env.dataDir, 'check.lock'), JSON.stringify({ pid: process.pid }));
    await expect(env.run(['check-number', '--consent'], { piped: [NUMBER] })).rejects.toThrow(/already running/);
    expect(env.sent).toEqual([]);
  });
});
