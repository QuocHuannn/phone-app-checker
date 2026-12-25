import { randomBytes } from 'node:crypto';
import { accessSync, closeSync, constants, fchmodSync, fstatSync, lstatSync, openSync, unlinkSync, type Stats } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/*
 * What Windows does differently from macOS and Linux.
 *
 * It has no modes: every file reads as 666, and changing the mode only switches "read-only". Privacy comes from the
 * folder: other accounts of the computer cannot enter a user's profile, and what is created there inherits that. Opening
 * cannot refuse a link either, so links are looked for first; in a private folder only the same user could place one.
 */

export const IS_WINDOWS = process.platform === 'win32';

/** Whether the mode keeps everybody but the owner out. Always true on Windows, where the mode says nothing. */
export function hasPrivateMode({ mode }: Pick<Stats, 'mode'>): boolean {
  return IS_WINDOWS || (mode & 0o077) === 0;
}

/** What macOS and Linux answer to opening a link, or to making a file where one stands. */
const linkRefused = (path: string, code: 'ELOOP' | 'EEXIST' = 'ELOOP'): Error => Object.assign(new Error(`${code}: links are not followed, open '${path}'`), { code, path });

const isLink = (path: string): boolean => lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() === true;

/** `openSync` that fails when the last component of `path` is a link, also one that leads nowhere: Windows would make the file at its end. */
export function openNoFollow(path: string, flags: number, mode?: number): number {
  if (IS_WINDOWS && isLink(path)) throw linkRefused(path, (flags & constants.O_EXCL) === 0 ? 'ELOOP' : 'EEXIST');
  return openSync(path, flags | (constants.O_NOFOLLOW ?? 0), mode);
}

/**
 * Make the existing directory `dir` private (mode 700), never through a link. `check` sees it before anything is changed
 * and throws to refuse it. Windows cannot change a directory through a handle (EPERM), and has nothing to change.
 */
export function hardenDirectory(dir: string, check: (stat: Stats) => void = () => {}): void {
  if (IS_WINDOWS) {
    const stat = lstatSync(dir);
    if (stat.isSymbolicLink()) throw linkRefused(dir);
    if (!stat.isDirectory()) throw Object.assign(new Error(`ENOTDIR: not a directory, open '${dir}'`), { code: 'ENOTDIR', path: dir });
    check(stat);
    return;
  }
  const fd = openSync(dir, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    const stat = fstatSync(fd);
    check(stat);
    if ((stat.mode & 0o777) !== 0o700) fchmodSync(fd, 0o700);
  } finally {
    closeSync(fd);
  }
}

/**
 * Throws when no file can be made in the folder `dir`. Windows is asked by making one: `access` looks there at the
 * read-only attribute only, which says nothing about a folder.
 */
export function assertWritableFolder(dir: string): void {
  if (!IS_WINDOWS) {
    accessSync(dir, constants.W_OK | constants.X_OK);
    return;
  }
  const probe = join(dir, `.phone-app-checker-${randomBytes(8).toString('hex')}.tmp`);
  closeSync(openSync(probe, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600));
  unlinkSync(probe);
}

const WINDOWS_DEVICE = /^(?:con|prn|aux|nul|com\d|lpt\d)$/i;

/** Whether Windows keeps this name, with or without an ending, for a device. */
export const isDeviceName = (name: string): boolean => WINDOWS_DEVICE.test(name.split('.', 1)[0] ?? '');

/**
 * Whether Windows can give a file this name. It refuses most of the others, but `a: b.xlsx` it takes: that is a part of a
 * file `a` which no program shows, and the content would seem to be lost.
 */
export function isPossibleFileName(name: string, platform: NodeJS.Platform = process.platform): boolean {
  return platform !== 'win32' || (name.length <= 255 && !/[<>:"/\\|?*\u0000-\u001f]|[. ]$/.test(name) && !isDeviceName(name));
}

/** Where Windows programs keep what belongs to one user of this computer. */
export function localAppData(env: NodeJS.ProcessEnv = process.env): string {
  return env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local');
}

/** A program that comes with Windows, by its full path: a bare name would also be looked for in the current folder. */
export function windowsProgram(...parts: string[]): string {
  return join(process.env.SystemRoot || 'C:\\Windows', ...parts);
}

export interface PowerShellCall {
  command: string;
  args: string[];
  env: NodeJS.ProcessEnv;
}

/**
 * How to run `script` in the PowerShell that comes with Windows. The script is always a fixed text of ours; `values` reach it
 * as variables of its environment, so that nothing in them can become code. It is no file, so the rules about script files
 * do not matter and are not touched.
 */
export function powershellCall(script: string, values: Record<string, string> = {}): PowerShellCall {
  const home = windowsProgram('System32', 'WindowsPowerShell', 'v1.0');
  return {
    command: join(home, 'powershell.exe'),
    args: ['-NoProfile', '-NonInteractive', '-Command', script],
    // Its own modules only: it would look for commands in those of the user too, which can take long.
    env: { ...process.env, PSModulePath: join(home, 'Modules'), ...values },
  };
}

/** Windows ends a program 5 s after its window was closed, whatever it is doing. What still has to be saved needs some of that. */
const WINDOW_CLOSED_LIMIT_MS = 3_000;

/**
 * For a program that finishes its work when its window is closed (SIGHUP): on Windows `leave` is called if that takes too
 * long. It has to save what is known and end the process. Returns what calls it off.
 */
export function limitAfterWindowClosed(leave: () => void): () => void {
  if (!IS_WINDOWS) return () => {};
  const timer = setTimeout(leave, WINDOW_CLOSED_LIMIT_MS);
  return () => clearTimeout(timer);
}
