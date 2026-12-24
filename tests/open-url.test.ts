import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { openFile, openPicture, openUrl, revealPath, TELEGRAM_APPS_URL } from '../src/open-url.ts';
import { windowsProgram } from '../src/platform.ts';

interface Call {
  command: string;
  args: string[];
  options: unknown;
}

/** A spawner that records the call, starts the "process" and ends it with `exit` (or an error). */
function fakeSpawn(outcome: { exit?: number; error?: Error; throws?: Error } = { exit: 0 }) {
  const calls: Call[] = [];
  let unrefs = 0;
  const spawn = (command: string, args: string[], options: unknown) => {
    calls.push({ command, args, options });
    if (outcome.throws) throw outcome.throws;
    const child = new EventEmitter() as EventEmitter & { unref: () => void };
    child.unref = () => {
      unrefs += 1;
    };
    queueMicrotask(() => {
      if (outcome.error) child.emit('error', outcome.error);
      else {
        child.emit('spawn');
        child.emit('exit', outcome.exit ?? 0);
      }
    });
    return child as never;
  };
  return { calls, spawn: spawn as never, unrefs: () => unrefs };
}

describe('openUrl', () => {
  it('opens the fixed Telegram address with /usr/bin/open: one argument, no shell, detached, output ignored', async () => {
    const f = fakeSpawn();
    await expect(openUrl(TELEGRAM_APPS_URL, { platform: 'darwin', stdoutIsTTY: true, spawn: f.spawn })).resolves.toBe(true);
    expect(f.calls).toEqual([{ command: '/usr/bin/open', args: ['https://my.telegram.org/apps'], options: { stdio: 'ignore', detached: true } }]);
    expect(f.unrefs()).toBe(1);
  });

  it('never starts anything when stdout is not a terminal (scripts, pipes, cron)', async () => {
    const f = fakeSpawn();
    await expect(openUrl(TELEGRAM_APPS_URL, { platform: 'darwin', stdoutIsTTY: false, spawn: f.spawn })).resolves.toBe(false);
    expect(f.calls).toEqual([]);
  });

  it('never starts anything on a platform without a known way', async () => {
    const f = fakeSpawn();
    await expect(openUrl(TELEGRAM_APPS_URL, { platform: 'linux', stdoutIsTTY: true, spawn: f.spawn })).resolves.toBe(false);
    expect(f.calls).toEqual([]);
  });

  it.each([
    'https://evil.example/apps',
    'https://my.telegram.org/apps?x=1',
    'https://my.telegram.org/apps ',
    'http://my.telegram.org/apps',
    'https://my.telegram.org/apps; rm -rf ~',
    '--help',
    '-a Calculator',
    'file:///etc/passwd',
    '',
  ])('refuses any address that is not exactly the fixed one: %j', async (url) => {
    const f = fakeSpawn();
    await expect(openUrl(url, { platform: 'darwin', stdoutIsTTY: true, spawn: f.spawn })).resolves.toBe(false);
    expect(f.calls).toEqual([]);
  });

  it('says false when open fails, errors, or cannot even start', async () => {
    for (const outcome of [{ exit: 1 }, { error: new Error('ENOENT') }, { throws: new Error('EACCES') }]) {
      const f = fakeSpawn(outcome);
      await expect(openUrl(TELEGRAM_APPS_URL, { platform: 'darwin', stdoutIsTTY: true, spawn: f.spawn })).resolves.toBe(false);
    }
  });
});

describe('revealPath', () => {
  it('reveals the file in Finder with /usr/bin/open -R: one argument, no shell, detached, output ignored', async () => {
    const f = fakeSpawn();
    await expect(revealPath('/tmp/report.csv', { platform: 'darwin', stdoutIsTTY: true, spawn: f.spawn })).resolves.toBe(true);
    expect(f.calls).toEqual([{ command: '/usr/bin/open', args: ['-R', '/tmp/report.csv'], options: { stdio: 'ignore', detached: true } }]);
    expect(f.unrefs()).toBe(1);
  });

  it('never starts anything when stdout is not a terminal, on another platform, or for an empty path', async () => {
    const f = fakeSpawn();
    await expect(revealPath('/tmp/report.csv', { platform: 'darwin', stdoutIsTTY: false, spawn: f.spawn })).resolves.toBe(false);
    await expect(revealPath('/tmp/report.csv', { platform: 'linux', stdoutIsTTY: true, spawn: f.spawn })).resolves.toBe(false);
    await expect(revealPath('', { platform: 'darwin', stdoutIsTTY: true, spawn: f.spawn })).resolves.toBe(false);
    expect(f.calls).toEqual([]);
  });

  it('passes the path as one argument, spaces and all (no shell to split or inject on)', async () => {
    const f = fakeSpawn();
    const tricky = "/tmp/weird name; rm -rf ~/'quoted'.csv";
    await expect(revealPath(tricky, { platform: 'darwin', stdoutIsTTY: true, spawn: f.spawn })).resolves.toBe(true);
    expect(f.calls[0]?.args).toEqual(['-R', tricky]);
  });

  it('says false when open fails, errors, or cannot even start', async () => {
    for (const outcome of [{ exit: 1 }, { error: new Error('ENOENT') }, { throws: new Error('EACCES') }]) {
      const f = fakeSpawn(outcome);
      await expect(revealPath('/tmp/report.csv', { platform: 'darwin', stdoutIsTTY: true, spawn: f.spawn })).resolves.toBe(false);
    }
  });
});

describe('openFile', () => {
  it('opens a table with the program the user has for it, and nothing that could be a program', async () => {
    const f = fakeSpawn();
    const deps = { platform: 'darwin', stdoutIsTTY: true, spawn: f.spawn } as const;
    await expect(openFile('/tmp/khách-ket-qua.xlsx', deps)).resolves.toBe(true);
    expect(f.calls).toEqual([{ command: '/usr/bin/open', args: ['/tmp/khách-ket-qua.xlsx'], options: { stdio: 'ignore', detached: true } }]);
    for (const path of ['/Applications/Calculator.app', '/tmp/run.command', '/tmp/a.xlsx.sh', '']) await expect(openFile(path, deps)).resolves.toBe(false);
    await expect(openFile('/tmp/a.csv', { ...deps, platform: 'linux' })).resolves.toBe(false);
    expect(f.calls).toHaveLength(1);
  });
});

describe('on Windows', () => {
  const windows = (f: ReturnType<typeof fakeSpawn>) => ({ platform: 'win32', stdoutIsTTY: true, spawn: f.spawn }) as const;
  const explorer = (argument: string): Call => ({
    command: windowsProgram('explorer.exe'),
    args: [argument],
    options: { stdio: 'ignore', detached: true, windowsVerbatimArguments: true },
  });

  it('opens the Telegram address in the default browser, with a program named by its full path', async () => {
    const f = fakeSpawn();
    await expect(openUrl(TELEGRAM_APPS_URL, windows(f))).resolves.toBe(true);
    expect(f.calls).toEqual([
      { command: windowsProgram('System32', 'rundll32.exe'), args: ['url.dll,FileProtocolHandler', TELEGRAM_APPS_URL], options: { stdio: 'ignore', detached: true } },
    ]);
    await expect(openUrl('https://evil.example/', windows(f))).resolves.toBe(false);
    expect(f.calls).toHaveLength(1);
  });

  it('shows and opens a result whose path has blanks, commas and Vietnamese letters; the quotes go around the path alone', async () => {
    // Explorer ends with 1 even when it did what it was asked.
    const f = fakeSpawn({ exit: 1 });
    const path = 'C:\\Khách hàng, 2026\\danh sách-ket-qua.xlsx';
    await expect(revealPath(path, windows(f))).resolves.toBe(true);
    await expect(openFile(path, windows(f))).resolves.toBe(true);
    await expect(openPicture('C:\\a b\\login-qr.png', windows(f))).resolves.toBe(true);
    expect(f.calls).toEqual([explorer(`/select,"${path}"`), explorer(`"${path}"`), explorer('"C:\\a b\\login-qr.png"')]);
  });

  it('never opens a program, nor a path that could end the quotes, and says false when the start fails', async () => {
    const f = fakeSpawn();
    for (const path of ['C:\\a.exe', 'C:\\a.xlsx.cmd', '']) await expect(openFile(path, windows(f))).resolves.toBe(false);
    await expect(openPicture('C:\\a.png.exe', windows(f))).resolves.toBe(false);
    await expect(revealPath('C:\\a" /e,"C:\\', windows(f))).resolves.toBe(false);
    expect(f.calls).toEqual([]);
    await expect(revealPath('C:\\a.xlsx', windows(fakeSpawn({ error: new Error('ENOENT') })))).resolves.toBe(false);
  });
});
