import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LANGS } from '../src/i18n/index.ts';
import { acquireRunLock } from '../src/lock.ts';
import { commandEnv, type CommandEnv } from './helpers/command-env.ts';

let env: CommandEnv;
let list: string;

beforeEach(() => {
  env = commandEnv({ zalo: ['z'] });
  list = join(env.dir, 'list.csv');
  writeFileSync(list, 'name,phone,ok\nA,0901234567,yes\nB,0912345678,yes\nB,0912345678,yes\nC,+6591234567,yes\nD,12,yes\nE,0987654321,no\n');
});
afterEach(() => env.dispose());

const dryRun = (...args: string[]) => env.run(['check', list, '--dry-run', '--consent-column', 'ok', ...args]);

describe('check --dry-run', () => {
  it('prints the plan and asks nobody, without a database, a report or the run lock', async () => {
    const lock = acquireRunLock(env.dataDir);
    expect(await dryRun()).toBe(0);
    lock.release();
    const said = env.printed.join('\n');
    expect(said).toContain('6 rows: 3 numbers to look up, 1 repeated, 1 not valid, 1 without consent');
    expect(said).toMatch(/app\s+to ask\s+saved\s+not asked\s+left today\s+earliest finish\s+days/);
    expect(said).toMatch(/telegram\s+3\s+0\s+0\s+0\s+no account\s+-/);
    expect(said).toMatch(/zalo\s+2\s+0\s+1\s+30\s+\S.*\s+1/);
    expect(said).not.toMatch(/\d{9}/);
    expect(env.sent).toEqual([]);
    expect(existsSync(join(env.dataDir, 'checker.db'))).toBe(false);
    expect(readdirSync(env.dir).sort()).toEqual(['config.json', 'data', 'lifecycle', 'list.csv']);
  });

  it('counts what a check has saved, and is not a run itself', async () => {
    await env.run(['check', list, '--out', join(env.dir, 'r.csv'), '--apps', 'zalo']);
    env.sent.length = 0;
    env.printed.length = 0;
    // A report in the way does not matter: nothing is written.
    writeFileSync(join(env.dir, 'r.csv'), 'mine');
    expect(await dryRun('--apps', 'zalo', '--out', join(env.dir, 'r.csv'))).toBe(0);
    const said = env.printed.join('\n');
    expect(said).toMatch(/zalo\s+0\s+2\s+1\s+27\s+nothing to ask/);
    // E was looked up before the consent column was named.
    expect(said).toContain('1 person without consent still has saved answers');
    expect(env.sent).toEqual([]);
  });

  it.each(LANGS)('lines its columns up in %s', async (lang) => {
    await env.run(['check', list, '--dry-run'], { deps: { env: { PHONE_APP_CHECKER_LANG: lang } } });
    expect(env.printed.join('\n').split('\n').filter((line) => /^(telegram|zalo) /.test(line))).toHaveLength(2);
  });
});
