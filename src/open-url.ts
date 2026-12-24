import { spawn, type ChildProcess } from 'node:child_process';
import { windowsProgram } from './platform.ts';

/** The only address the tool ever opens in a browser: where Telegram hands out API keys. */
export const TELEGRAM_APPS_URL = 'https://my.telegram.org/apps';

/** Fixed list; nothing typed by a user or read from a file can ever reach the program that opens it. */
const ALLOWED_URLS: readonly string[] = [TELEGRAM_APPS_URL];

interface SpawnOptions {
  stdio: 'ignore';
  detached: true;
  windowsVerbatimArguments?: true;
}

export interface OpenUrlDeps {
  platform?: NodeJS.Platform;
  /** Whether stdout is a terminal: a script or a pipe never gets a browser window. */
  stdoutIsTTY?: boolean;
  /** Process spawner (a test seam). */
  spawn?: (command: string, args: string[], options: SpawnOptions) => Pick<ChildProcess, 'once'>;
}

/** Whether this computer has a known way to open a file and to show it in its folder. */
export function canOpenFiles(platform: NodeJS.Platform = process.platform): boolean {
  return platform === 'darwin' || platform === 'win32';
}

/** Start a program of the system, no shell involved; true when it did what it was asked, as far as that can be known. */
function launch(command: string, args: string[], { platform = process.platform, spawn: start = spawn }: OpenUrlDeps, verbatim = false): Promise<boolean> {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  try {
    // Never unref'd: nothing else keeps the menu running while it waits for the answer, so the whole program would end here.
    const child = start(command, args, { stdio: 'ignore', detached: true, ...(verbatim ? { windowsVerbatimArguments: true } : {}) });
    child.once('error', () => resolve(false));
    // Explorer ends with 1 also when all went well, so there a start has to count as success.
    if (platform === 'win32') child.once('spawn', () => resolve(true));
    else child.once('exit', (code) => resolve(code === 0));
  } catch {
    resolve(false);
  }
  return promise;
}

const isTerminal = ({ stdoutIsTTY }: OpenUrlDeps): boolean => stdoutIsTTY ?? process.stdout.isTTY === true;

/**
 * Open `url` in the default browser; the URL is one argument. Refuses (false, nothing started) on a platform without a
 * known way, when stdout is not a terminal, and for any URL that is not in the fixed list.
 */
export function openUrl(url: string, deps: OpenUrlDeps = {}): Promise<boolean> {
  const { platform = process.platform } = deps;
  if (!canOpenFiles(platform) || !isTerminal(deps) || !ALLOWED_URLS.includes(url)) return Promise.resolve(false);
  return platform === 'win32'
    ? launch(windowsProgram('System32', 'rundll32.exe'), ['url.dll,FileProtocolHandler', url], deps)
    : launch('/usr/bin/open', [url], deps);
}

/** Hand `path` to macOS `/usr/bin/open` or to the Windows Explorer. */
function openPath(path: string, how: 'open' | 'reveal', deps: OpenUrlDeps): Promise<boolean> {
  const { platform = process.platform } = deps;
  if (!canOpenFiles(platform) || !isTerminal(deps) || path === '') return Promise.resolve(false);
  if (platform !== 'win32') return launch('/usr/bin/open', how === 'reveal' ? ['-R', path] : [path], deps);
  // No Windows path has a quote in it. Explorer takes its command line apart itself: the quotes go around the path alone.
  if (path.includes('"')) return Promise.resolve(false);
  return launch(windowsProgram('explorer.exe'), [`${how === 'reveal' ? '/select,' : ''}"${path}"`], deps, true);
}

/**
 * Show `path` in its folder (Finder, Explorer). Resolves false, with nothing started, on a platform without a known way and
 * when stdout is not a terminal - the caller then prints the path instead. Any existing path is allowed: showing runs nothing.
 */
export function revealPath(path: string, deps: OpenUrlDeps = {}): Promise<boolean> {
  return openPath(path, 'reveal', deps);
}

/** Tables only: opening any other kind of file could start a program. */
const OPENABLE = /\.(?:xlsx|csv)$/i;

/** Open a table in the program the user has for it. Resolves false like `revealPath`, and for anything that is not a table. */
export function openFile(path: string, deps: OpenUrlDeps = {}): Promise<boolean> {
  return OPENABLE.test(path) ? openPath(path, 'open', deps) : Promise.resolve(false);
}

/** Open a picture in the default viewer; false like `openFile`, and for anything that is not a PNG. */
export function openPicture(path: string, deps: OpenUrlDeps = {}): Promise<boolean> {
  return /\.png$/i.test(path) ? openPath(path, 'open', deps) : Promise.resolve(false);
}
