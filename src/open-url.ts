import { spawn, type ChildProcess } from 'node:child_process';

/** The only address the tool ever opens in a browser: where Telegram hands out API keys. */
export const TELEGRAM_APPS_URL = 'https://my.telegram.org/apps';

/** Fixed list; nothing typed by a user or read from a file can ever reach the `open` command. */
const ALLOWED_URLS: readonly string[] = [TELEGRAM_APPS_URL];

export interface OpenUrlDeps {
  platform?: NodeJS.Platform;
  /** Whether stdout is a terminal: a script or a pipe never gets a browser window. */
  stdoutIsTTY?: boolean;
  /** Process spawner (a test seam). */
  spawn?: (command: string, args: string[], options: { stdio: 'ignore'; detached: true }) => Pick<ChildProcess, 'once'>;
}

/**
 * Open `url` in the default browser with macOS `/usr/bin/open`, no shell involved (the URL is one argument).
 * Resolves true when `open` accepted the address. Refuses (false, nothing started) on other platforms, when stdout
 * is not a terminal, and for any URL that is not in the fixed list.
 */
export function openUrl(url: string, deps: OpenUrlDeps = {}): Promise<boolean> {
  const platform = deps.platform ?? process.platform;
  const tty = deps.stdoutIsTTY ?? process.stdout.isTTY === true;
  if (platform !== 'darwin' || !tty || !ALLOWED_URLS.includes(url)) return Promise.resolve(false);
  const start = deps.spawn ?? spawn;
  const { promise, resolve } = Promise.withResolvers<boolean>();
  try {
    const child = start('/usr/bin/open', [url], { stdio: 'ignore', detached: true });
    child.once('error', () => resolve(false));
    child.once('exit', (code) => resolve(code === 0));
  } catch {
    resolve(false);
  }
  return promise;
}

/** Whether this computer has a known way to open a file and to show it in its folder. */
export function canOpenFiles(platform: NodeJS.Platform = process.platform): boolean {
  return platform === 'darwin';
}

/** Run macOS `/usr/bin/open`, no shell involved (the path is one argument); true when it accepted the path. */
function openPath(args: string[], deps: OpenUrlDeps): Promise<boolean> {
  const tty = deps.stdoutIsTTY ?? process.stdout.isTTY === true;
  if (!canOpenFiles(deps.platform) || !tty || args.at(-1) === '') return Promise.resolve(false);
  const start = deps.spawn ?? spawn;
  const { promise, resolve } = Promise.withResolvers<boolean>();
  try {
    // Never unref'd: nothing else keeps the menu running while it waits for the answer, so the whole program would end here.
    const child = start('/usr/bin/open', args, { stdio: 'ignore', detached: true });
    child.once('error', () => resolve(false));
    child.once('exit', (code) => resolve(code === 0));
  } catch {
    resolve(false);
  }
  return promise;
}

/**
 * Show `path` in its folder (Finder). Resolves false, with nothing started, on a platform without a known way and when
 * stdout is not a terminal - the caller then prints the path instead. Any existing path is allowed: showing runs nothing.
 */
export function revealPath(path: string, deps: OpenUrlDeps = {}): Promise<boolean> {
  return openPath(['-R', path], deps);
}

/** Tables only: opening any other kind of file could start a program. */
const OPENABLE = /\.(?:xlsx|csv)$/i;

/** Open a table in the program the user has for it. Resolves false like `revealPath`, and for anything that is not a table. */
export function openFile(path: string, deps: OpenUrlDeps = {}): Promise<boolean> {
  return OPENABLE.test(path) ? openPath([path], deps) : Promise.resolve(false);
}
