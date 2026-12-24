import { closeSync, constants, existsSync, fchmodSync, fsyncSync, openSync, renameSync, unlinkSync, writeSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { basename, dirname, join } from 'node:path';
import { IS_WINDOWS } from './platform.ts';

/** What a rename answers when another program holds the file open (Windows); on other systems it means no permission. */
const LOCKED_CODES: ReadonlySet<string> = new Set(['EPERM', 'EACCES', 'EBUSY']);
/** A virus scanner or a sync client lets go within moments; a spreadsheet program does not, so waiting longer is pointless. */
const RETRY_DELAYS_MS = [50, 100, 200, 300, 350];

/** Write all of `data`: a full disk or a file-size limit can take only part of a write without failing it; the next write then says why. */
export function writeAll(fd: number, data: Uint8Array): void {
  for (let written = 0; written < data.length; ) written += writeSync(fd, data, written, data.length - written);
}

/** Whether another program keeps the file from being written (Windows). Excel leaves no marker for a CSV, but it does lock it. */
function isLocked(path: string): boolean {
  try {
    closeSync(openSync(path, constants.O_RDWR));
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EBUSY';
  }
}

/**
 * Whether a spreadsheet program has the file open right now, by the marker it keeps beside it (`~$name.xlsx` for Excel,
 * `.~lock.name.xlsx#` for LibreOffice), and on Windows by its lock. macOS would let the file be replaced anyway, and the
 * next save in that program would then overwrite the new one.
 */
export function isOpenInSpreadsheet(path: string): boolean {
  const folder = dirname(path);
  const name = basename(path);
  return existsSync(join(folder, `~$${name}`)) || existsSync(join(folder, `.~lock.${name}#`)) || (IS_WINDOWS && isLocked(path));
}

/** Rename, although a virus scanner or a sync client may hold the file, or something in the folder, for a moment (Windows). */
export function renameWithRetry(from: string, to: string): void {
  for (const delay of [...RETRY_DELAYS_MS, undefined]) {
    try {
      renameSync(from, to);
      return;
    } catch (error) {
      if (delay === undefined || !LOCKED_CODES.has((error as NodeJS.ErrnoException).code ?? '')) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, delay);
    }
  }
}

/**
 * Replace `dest` atomically: `write` fills an exclusive, unpredictable mode-0600 temporary file beside it, which is synced,
 * closed and renamed over it. A crash leaves either the old or the new content, a symlink planted at `dest` is replaced and
 * never followed, and no existing temporary path is touched. The folder must exist and be validated by the caller.
 *
 * Returns where the content went. That is `dest`, unless another program has it open and the caller named a `fallback`:
 * the finished file then gets that name, because it may be the result of days of work. Any other failure is thrown, after
 * the temporary file is removed.
 */
export function replaceFile(dest: string, write: (fd: number) => void, fallback?: () => string): string {
  const temporary = join(dirname(dest), `.${basename(dest)}.${randomBytes(8).toString('hex')}.tmp`);
  const fd = openSync(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600);
  try {
    try {
      write(fd);
      fchmodSync(fd, 0o600);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    if (fallback !== undefined && isOpenInSpreadsheet(dest)) {
      const free = fallback();
      renameWithRetry(temporary, free);
      return free;
    }
    try {
      renameWithRetry(temporary, dest);
      return dest;
    } catch (error) {
      if (fallback === undefined || !LOCKED_CODES.has((error as NodeJS.ErrnoException).code ?? '')) throw error;
      const free = fallback();
      renameWithRetry(temporary, free);
      return free;
    }
  } catch (error) {
    try {
      unlinkSync(temporary);
    } catch {
      // The temporary file may already be gone; the original error is the one to report.
    }
    throw error;
  }
}
