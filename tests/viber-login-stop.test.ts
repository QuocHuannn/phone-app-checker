import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { viberAdapter } from '../src/adapters/viber.ts';
import { PromptCancelled } from '../src/prompt.ts';

// The real adapter and the real adb layer; only the `adb` program is a script, which stops answering at one command.

let dir: string;
let account: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'viber-stop-'));
  account = join(dir, 'account');
  mkdirSync(account);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Writes down every command it gets, with its process id, and never ends the one that matches `hangsAt`. */
function hangingAdb(hangsAt: string): string {
  const path = join(dir, 'adb');
  writeFileSync(
    path,
    `#!/bin/sh
echo "$$ $*" >> '${join(dir, 'commands')}'
case "$*" in
  ${hangsAt}) exec sleep 30 ;;
  devices) printf 'List of devices attached\\nemu\\tdevice\\n' ;;
  *'pm path'*) echo package:/base.apk ;;
  *dumpsys*) echo versionName=25.1.0 ;;
  *'su -c'*|*'id -u'*) echo ${hangsAt === '*wait-for-device' ? 2000 : 0} ;;
  *) echo viber.db ;;
esac
`,
    { mode: 0o700 },
  );
  return path;
}
const commands = (): string[] => {
  try {
    return readFileSync(join(dir, 'commands'), 'utf8').trim().split('\n');
  } catch {
    return [];
  }
};
const isRunning = (pid: number): boolean => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

describe.skipIf(process.platform === 'win32')('leaving a viber login while adb hangs', () => {
  it.each([
    ['looks for the phone', 'devices', false],
    ['asks for the app', "*'pm path'*", false],
    ['waits for the phone to come back', '*wait-for-device', false],
    ['copies the database', '*exec-out*', true],
  ])('and %s ends it within a second: no process, no copy, no further command', async (_name, hangsAt, isCopying) => {
    const stop = new AbortController();
    const running = viberAdapter.login({
      app: 'viber',
      account: 'viber1',
      accountDir: account,
      pacing: { enabled: true, batchSize: 1, dailyCap: 1, minIntervalMs: 0, jitterMs: 0, rateLimitCooldownMs: 1, errorCooldownMs: 1 },
      options: {
        adbPath: hangingAdb(hangsAt),
        dbPath: '/data/data/com.viber.voip/databases/viber.db',
        registeredQuery: 'SELECT number FROM phonebook',
        syncedQuery: 'SELECT number FROM phonebook',
        authQuery: 'SELECT 1',
      },
      log: () => {},
      signal: stop.signal,
    }).then(() => 'logged in', (error: unknown) => error);
    const pattern = new RegExp(hangsAt.replaceAll(/[*']/g, ''));
    await vi.waitFor(() => expect(commands().at(-1)).toMatch(pattern), 5_000);
    if (isCopying) expect(readdirSync(account)).toEqual([expect.stringMatching(/^probe-/)]);

    const left = performance.now();
    stop.abort();
    expect(await running).toBeInstanceOf(PromptCancelled);
    expect(performance.now() - left).toBeLessThan(1_000);
    expect(readdirSync(account)).toEqual([]);
    const last = commands();
    await vi.waitFor(() => expect(isRunning(Number.parseInt(last.at(-1) ?? '', 10))).toBe(false));
    expect(last.at(-1)).toMatch(pattern);
    expect(commands()).toEqual(last);
  });
});
