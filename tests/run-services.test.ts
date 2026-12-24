import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { LANGS, translator } from '../src/i18n/index.ts';
import { keepAwake } from '../src/keep-awake.ts';
import { notificationsShown, notifyCheckEnded, watchDisabledAccounts, type CheckOutcome } from '../src/notify.ts';
import type { AccountProgress, ProgressEvent } from '../src/progress.ts';
import type { App } from '../src/types.ts';

interface Call {
  command: string;
  args: string[];
  options: unknown;
}

function fakeSpawn(options: { throws?: boolean } = {}) {
  const calls: Call[] = [];
  const child = Object.assign(new EventEmitter(), {
    unrefs: 0,
    kills: 0,
    unref() {
      child.unrefs += 1;
    },
    kill() {
      child.kills += 1;
      return true;
    },
  });
  const spawn = (command: string, args: string[], spawnOptions: unknown) => {
    calls.push({ command, args, options: spawnOptions });
    if (options.throws === true) throw new Error('spawn failed');
    return child;
  };
  return { calls, child, spawn: spawn as never };
}

describe('keepAwake', () => {
  it('holds idle sleep off for as long as our process lives, outside the group Ctrl+C reaches, and lets go when told', () => {
    const f = fakeSpawn();
    const stop = keepAwake({ platform: 'darwin', pid: 4242, spawn: f.spawn });
    expect(f.calls).toEqual([{ command: '/usr/bin/caffeinate', args: ['-i', '-w', '4242'], options: { stdio: 'ignore', detached: true } }]);
    expect(f.child.unrefs).toBe(1);
    expect(f.child.kills).toBe(0);
    stop();
    expect(f.child.kills).toBe(1);
  });

  it('on Windows the helper has a hidden console of its own, ends with our process, and is ended when told', () => {
    const f = fakeSpawn();
    const stop = keepAwake({ platform: 'win32', spawn: f.spawn });
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]?.command).toMatch(/powershell\.exe$/);
    expect(f.calls[0]?.options).toMatchObject({ stdio: 'ignore', windowsHide: true });
    // Detached, it would live on after a crash and keep the computer awake for good.
    expect(f.calls[0]?.options).not.toHaveProperty('detached');
    expect(f.child.unrefs).toBe(1);
    stop();
    expect(f.child.kills).toBe(1);
  });

  it('starts nothing on Linux, and what it returns can still be called', () => {
    const f = fakeSpawn();
    keepAwake({ platform: 'linux', spawn: f.spawn })();
    expect(f.calls).toEqual([]);
  });

  it('a missing program does not stop the check', () => {
    expect(() => keepAwake({ platform: 'darwin', spawn: fakeSpawn({ throws: true }).spawn })()).not.toThrow();
    const f = fakeSpawn();
    keepAwake({ platform: 'darwin', spawn: f.spawn });
    // Without a listener an 'error' event ends the process.
    expect(() => f.child.emit('error', new Error('ENOENT'))).not.toThrow();
  });
});

describe('notifyCheckEnded', () => {
  const outcome: CheckOutcome = { state: 'daily_cap', done: 262, total: 348 };

  it('hands the text to a fixed script as an argument, in the language of the run', () => {
    const f = fakeSpawn();
    notifyCheckEnded(outcome, translator('vi'), { platform: 'darwin', stdoutIsTTY: true, spawn: f.spawn });
    expect(f.calls).toEqual([
      {
        command: '/usr/bin/osascript',
        args: [
          '-e',
          'on run argv',
          '-e',
          'display notification (item 1 of argv) with title (item 2 of argv)',
          '-e',
          'end run',
          '--',
          'Hết hạn mức hôm nay: đã kiểm 262/348 lượt. Ngày mai chạy lại để làm tiếp.',
          'Phone App Checker',
        ],
        options: { stdio: 'ignore', detached: true },
      },
    ]);
    expect(f.child.unrefs).toBe(1);
  });

  it('tells the four ways a check ends apart in every language', () => {
    for (const lang of LANGS) {
      const f = fakeSpawn();
      for (const state of ['complete', 'daily_cap', 'stopped', 'incomplete'] as const) {
        notifyCheckEnded({ ...outcome, state }, translator(lang), { platform: 'darwin', stdoutIsTTY: true, spawn: f.spawn });
      }
      expect(new Set(f.calls.map((call) => call.args.at(-2))).size, lang).toBe(4);
    }
  });

  it('starts nothing on another platform or without a terminal', () => {
    const f = fakeSpawn();
    notifyCheckEnded(outcome, translator(), { platform: 'linux', stdoutIsTTY: true, spawn: f.spawn });
    for (const platform of ['darwin', 'win32'] as const) notifyCheckEnded(outcome, translator(), { platform, stdoutIsTTY: false, spawn: f.spawn });
    expect(f.calls).toEqual([]);
  });

  it('on Windows the text is a variable, never part of the script, and leaving waits for the helper, but not for ever', async () => {
    const f = fakeSpawn();
    notifyCheckEnded(outcome, translator('vi'), { platform: 'win32', stdoutIsTTY: true, spawn: f.spawn });
    const [call] = f.calls;
    expect(call?.args.join(' ')).not.toMatch(/262|348|kiểm/);
    expect(call?.options).toMatchObject({ windowsHide: true, env: { PAC_TITLE: 'Phone App Checker', PAC_TEXT: 'Hết hạn mức hôm nay: đã kiểm 262/348 lượt. Ngày mai chạy lại để làm tiếp.' } });
    let isDone = false;
    const waiting = notificationsShown(60_000).then(() => (isDone = true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(isDone).toBe(false);
    f.child.emit('exit', 0);
    await waiting;
    notifyCheckEnded(outcome, translator(), { platform: 'win32', stdoutIsTTY: true, spawn: fakeSpawn().spawn });
    await notificationsShown(10);
  });

  it('a notification that cannot be shown changes nothing', () => {
    const deps = { platform: 'darwin', stdoutIsTTY: true } as const;
    expect(() => notifyCheckEnded(outcome, translator(), { ...deps, spawn: fakeSpawn({ throws: true }).spawn })).not.toThrow();
    const f = fakeSpawn();
    notifyCheckEnded(outcome, translator(), { ...deps, spawn: f.spawn });
    expect(() => f.child.emit('error', new Error('ENOENT'))).not.toThrow();
  });
});

describe('watchDisabledAccounts', () => {
  const event = (app: App, accounts: Record<string, AccountProgress['state']>): ProgressEvent => ({
    app,
    needed: 10,
    remaining: 5,
    accounts: Object.entries(accounts).map(([account, state]) => ({ account, state, counts: { yes: 0, not_found: 0, unknown: 0 }, done: 0 })),
  });
  const watch = () => {
    const f = fakeSpawn();
    const onProgress = watchDisabledAccounts(translator(), { platform: 'darwin', stdoutIsTTY: true, spawn: f.spawn });
    return { onProgress, texts: () => f.calls.map((call) => call.args.at(-2) ?? '') };
  };

  it('tells once per app that an account was lost, naming the app but never the account', () => {
    const w = watch();
    w.onProgress(event('zalo', { shop: 'waiting', home: 'waiting' }));
    w.onProgress(event('telegram', { shop: 'working' }));
    expect(w.texts()).toEqual([]);
    w.onProgress(event('zalo', { shop: 'disabled', home: 'working' }));
    w.onProgress(event('zalo', { shop: 'disabled', home: 'working' }));
    w.onProgress(event('zalo', { shop: 'disabled', home: 'disabled' }));
    w.onProgress(event('telegram', { shop: 'disabled' }));
    expect(w.texts()).toEqual([expect.stringContaining('zalo'), expect.stringContaining('telegram')]);
    expect(w.texts().join()).not.toMatch(/shop|home/);
  });

  it('an account that was disabled before the run is no news, losing another one is', () => {
    const w = watch();
    w.onProgress(event('zalo', { old: 'disabled', shop: 'waiting' }));
    w.onProgress(event('zalo', { old: 'disabled', shop: 'working' }));
    expect(w.texts()).toEqual([]);
    w.onProgress(event('zalo', { old: 'disabled', shop: 'disabled' }));
    expect(w.texts()).toHaveLength(1);
  });
});
