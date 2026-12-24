import { randomBytes } from 'node:crypto';
import { closeSync, constants, linkSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, unlinkSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { userHomeDir } from './paths.ts';
import { IS_WINDOWS, localAppData } from './platform.ts';
import { UserError } from './user-error.ts';

export const LOCK_FILE = 'check.lock';
/** Serialises stale-lock recovery; present only for the instant a recovery is in progress. */
export const RECLAIM_FILE = 'check.lock.reclaim';

export interface RunLock {
  readonly path: string;
  /** Remove the lock file when it is still ours. Idempotent. */
  release(): void;
}

/** Pause points that let tests freeze a process inside the protocol. Never set in production. */
export interface LockTestHooks {
  /** The lock content is written to a private temp file; called just before it is published. */
  beforePublish?: () => void;
  /** This process now holds the reclaim guard; called before the stale owner is validated. */
  afterGuardAcquired?: () => void;
  /** The reclaim guard is held and the stale owner re-validated; called just before the unlink. */
  afterStaleValidated?: () => void;
  /** The stale lock was unlinked; called while the reclaim guard is still held. */
  afterStaleRemoved?: () => void;
  /** An abandoned reclaim guard was observed; called just before the run is refused. */
  afterGuardObserved?: () => void;
}

export interface LockOptions {
  /** Process id written to the lock file (default: this process). */
  pid?: number;
  /** Liveness probe for the pid in an existing lock (default: signal 0). */
  isAlive?: (pid: number) => boolean;
  testHooks?: LockTestHooks;
}

/** One lock attempt per tick; contention on the reclaim guard lasts microseconds, so ~2 s is generous. */
const MAX_ATTEMPTS = 100;
const RETRY_DELAY_MS = 20;

function processExists(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: the process exists but belongs to someone else.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function sleep(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function errorCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException).code;
}

/** Who wrote a lock. */
interface Owner {
  /** -1 when the file names no usable process. */
  pid: number;
  /** The file the owner keeps open while it lives (Windows, see `takeHold`). */
  hold?: string;
}

/**
 * Owner recorded in `path`: undefined = no file. Any other read failure (EACCES, EIO, EISDIR, ...) is thrown: a lock
 * that cannot be read must never be mistaken for a stale one.
 */
function readOwner(path: string): Owner | undefined {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return undefined;
    throw new UserError('errLockStuck', [{ path }], {
      message:
        `Cannot read the lock ${path} (${errorCode(error) ?? 'read error'}); refusing to guess whether it is stale. ` +
        'Fix its permissions, or make sure no phone-app-checker command is running and delete it.',
      cause: error,
    });
  }
  try {
    const parsed = JSON.parse(text) as { pid?: unknown; hold?: unknown } | null;
    const pid = parsed?.pid;
    const hold = parsed?.hold;
    return {
      pid: typeof pid === 'number' && Number.isInteger(pid) && pid > 0 ? pid : -1,
      ...(typeof hold === 'string' && HOLD_NAME.test(basename(hold)) ? { hold } : {}),
    };
  } catch {
    return { pid: -1 };
  }
}

/** `readOwner` for files that only name a process. */
const readLockPid = (path: string): number | undefined => readOwner(path)?.pid;

const HOLD_NAME = /^phone-app-checker-[0-9a-f]{16}\.hold$/;
/** libuv's flag to let nobody else open the file meanwhile. It exists on Windows only, and node:fs has no name for it. */
const EXCLUSIVE_OPEN = 0x10000000;

/** Whether the process that made the file `hold` still has it open. */
function isHeld(hold: string): boolean {
  try {
    closeSync(openSync(hold, constants.O_RDONLY));
    return false;
  } catch (error) {
    return errorCode(error) !== 'ENOENT';
  }
}

interface Hold {
  path: string;
  drop: () => void;
}

/**
 * Windows soon gives the number of an ended process to another one, so a leftover lock can look alive. There the owner
 * also keeps a file open that nobody else can open: Windows closes it with the process, however that ends. The file is
 * not in the data folder, where a search for somebody's number has to be able to read everything.
 */
function takeHold(): Hold | undefined {
  if (!IS_WINDOWS) return undefined;
  const path = join(tmpdir(), `phone-app-checker-${randomBytes(8).toString('hex')}.hold`);
  let fd: number;
  try {
    fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | EXCLUSIVE_OPEN, 0o600);
  } catch {
    return undefined; // No usable temporary folder: the process number alone has to do.
  }
  const drop = (): void => {
    closeSync(fd);
    try {
      unlinkSync(path);
    } catch {
      // Whoever cleans the temporary folder was faster.
    }
  };
  if (isHeld(path)) return { path, drop };
  // The flag did nothing: a lock that names this file would look left over while we live.
  drop();
  return undefined;
}

/** Best-effort read for cleanup paths, where "cannot read" simply means "leave it alone". */
function readText(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
}

/** Write all of `content`: a short write (disk pressure, signal) must not publish a truncated lock. */
export function writeFully(fd: number, content: string, write: (fd: number, buffer: Buffer, offset: number) => number = writeSync): void {
  const bytes = Buffer.from(content, 'utf8');
  let written = 0;
  while (written < bytes.length) written += write(fd, bytes, written);
}

/**
 * Atomically publish `content` at `path` if nothing exists there. The bytes are written to a private
 * temp file first and then hard-linked into place, so no process can ever observe a lock file that is
 * created but not yet filled in (and a creator paused at any point never holds a half-lock).
 */
function tryPublish(path: string, content: string, beforePublish?: () => void): boolean {
  const tmp = `${path}.tmp.${process.pid}.${randomBytes(6).toString('hex')}`;
  const fd = openSync(tmp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600);
  try {
    try {
      writeFully(fd, content);
    } finally {
      closeSync(fd);
    }
    beforePublish?.();
    try {
      linkSync(tmp, path);
      return true;
    } catch (error) {
      if (errorCode(error) === 'EEXIST') return false;
      throw error;
    }
  } finally {
    try {
      unlinkSync(tmp);
    } catch {
      // Already gone; nothing to clean.
    }
  }
}

function newToken(pid: number): string {
  return `${JSON.stringify({ pid, token: randomBytes(8).toString('hex'), startedAt: new Date().toISOString() })}\n`;
}

/**
 * A reclaim guard that is still there while its owner is gone means a process died inside the short
 * recovery critical section. It is NOT broken automatically: moving or deleting a guard cannot be
 * made safe against another reclaimer replacing it in between (two reclaimers could then both
 * validate the same stale lock and the later unlink would delete a fresh lock). A person who has
 * made sure no phone-app-checker command is running removes it.
 */
function abandonedGuardError(guard: string, owner: number, path: string): Error {
  return new UserError('errLockStuck', [{ path: guard }], {
    message:
      `Lock recovery was interrupted: ${guard} was left by a process that is no longer running` +
      (owner > 0 ? ` (pid ${owner})` : '') +
      `, so the stale lock ${path} cannot be cleaned up safely. ` +
      `Repair: make sure no phone-app-checker command is running; if nothing is running, delete ${guard} and run the command again.`,
  });
}

const ownerLives = ({ pid, hold }: Owner, isAlive: (pid: number) => boolean): boolean => pid > 0 && isAlive(pid) && (hold === undefined || isHeld(hold));

/** The process that holds the run lock of `dataDir` now; `undefined` when nobody does, or the lock cannot be read. */
export function runLockHolder(dataDir: string): number | undefined {
  try {
    const owner = readOwner(join(dataDir, LOCK_FILE));
    return owner !== undefined && ownerLives(owner, processExists) ? owner.pid : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Remove the stale lock at `path` (owner `owner` not running) under the exclusive reclaim guard.
 * Returns false when a live process holds the guard (caller retries). While the guard is held the
 * lock path cannot change hands: acquirers can only publish when the path is absent, other
 * reclaimers are locked out, and nobody removes a guard they did not create, so the re-check below
 * and the unlink act on the lock we validated. An abandoned guard throws (see abandonedGuardError).
 */
function reclaimStale(path: string, owner: Owner, isAlive: (pid: number) => boolean, pid: number, hooks?: LockTestHooks): boolean {
  const guard = join(dirname(path), RECLAIM_FILE);
  const mine = newToken(pid);
  if (!tryPublish(guard, mine)) {
    const guardOwner = readLockPid(guard);
    if (guardOwner === undefined) return false; // released meanwhile: retry at once
    if (guardOwner > 0 && isAlive(guardOwner)) return false; // someone is recovering right now
    hooks?.afterGuardObserved?.();
    throw abandonedGuardError(guard, guardOwner, path);
  }
  try {
    hooks?.afterGuardAcquired?.();
    const current = readOwner(path);
    if (current?.pid === owner.pid && current.hold === owner.hold && !ownerLives(owner, isAlive)) {
      hooks?.afterStaleValidated?.();
      try {
        unlinkSync(path);
      } catch (error) {
        if (errorCode(error) !== 'ENOENT') throw error;
      }
      if (owner.hold !== undefined) rmSync(owner.hold, { force: true });
      hooks?.afterStaleRemoved?.();
    }
  } finally {
    // Only drop a guard that is still ours.
    if (readText(guard) === mine) {
      try {
        unlinkSync(guard);
      } catch {
        // Already gone.
      }
    }
  }
  return true;
}

/**
 * Take the exclusive lock in `dataDir` shared by `check`, `login` and `account-reset` (owner pid in
 * a file published atomically by hard link). A lock whose process is gone is recovered under a
 * separate exclusive reclaim guard; a live one fails with its pid so two runs never share accounts
 * or sessions. The lock is also removed on process exit (covers signals handled by process.exit).
 *
 * Recovery is the only step that deletes a lock it did not create. It runs one reclaimer at a time
 * and re-reads the owner under the guard, so two processes recovering the same stale lock cannot
 * both succeed and the loser can no longer delete the winner's fresh lock. Guards are never broken
 * automatically; a crash inside the recovery section fails closed with a repair message. An
 * operator deleting the lock file by hand in the middle of a recovery is the one way left to lose it.
 */
export function acquireRunLock(dataDir: string, options: LockOptions = {}): RunLock {
  const path = join(dataDir, LOCK_FILE);
  const pid = options.pid ?? process.pid;
  const isAlive = options.isAlive ?? processExists;
  const hold = takeHold();
  try {
    return publishRunLock(path, { pid, isAlive, hold, hooks: options.testHooks });
  } catch (error) {
    hold?.drop();
    throw error;
  }
}

function publishRunLock(
  path: string,
  { pid, isAlive, hold, hooks }: { pid: number; isAlive: (pid: number) => boolean; hold: Hold | undefined; hooks: LockTestHooks | undefined },
): RunLock {
  const content = `${JSON.stringify({ pid, startedAt: new Date().toISOString(), ...(hold === undefined ? {} : { hold: hold.path }) })}\n`;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (tryPublish(path, content, hooks?.beforePublish)) {
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        process.off('exit', release);
        try {
          // Only remove a lock that still names this process (never one taken over after a crash).
          if (readLockPid(path) === pid) unlinkSync(path);
        } catch {
          // Already removed by an operator or unreadable; nothing left to clean.
        }
        hold?.drop();
      };
      process.on('exit', release);
      return { path, release };
    }

    const owner = readOwner(path);
    if (owner === undefined) continue; // vanished between EEXIST and read: retry at once
    if (ownerLives(owner, isAlive)) {
      throw new UserError('lockBusy', [{ path }], {
        message: `Another check or login is already running (pid ${owner.pid}, lock ${path}). Wait for it to finish; if nothing is running, delete ${path} (the pid may have been reused after a crash or power cut).`,
      });
    }
    if (!reclaimStale(path, owner, isAlive, pid, hooks)) sleep(RETRY_DELAY_MS);
  }
  const guard = join(dirname(path), RECLAIM_FILE);
  throw new UserError('errLockContended', [{ path: guard }], {
    message:
      `Could not acquire the run lock ${path}: another check is starting at the same time, or the recovery guard ${guard} is held by a live process. ` +
      `Try again. If nothing is running, delete ${guard} (its pid may have been reused after a crash or power cut), then run the command again.`,
  });
}

// ---------------------------------------------------------------------------------------------
// Lifecycle exclusion: installing and uninstalling (maintenance) versus every CLI command.
//
// One directory per user, outside every tree that install, reinstall or purge replaces, so it works
// for any PHONE_APP_CHECKER_HOME, --config or external dataDir:
//   <dir>/shared/<pid>.<token>   one file per running command (shared hold)
//   <dir>/maintenance.lock       exclusive barrier published by whoever installs or uninstalls
// A command registers its file FIRST and only then looks for the barrier; maintenance publishes the
// barrier FIRST and only then looks for registered commands. Both sides write before they read, so
// they cannot miss each other. Registrations of dead processes are ignored by maintenance (and
// deleted there). A barrier whose owner died is never broken: everything fails closed until a
// person has checked that nothing runs and removed it (see barrierError). Windows is the exception, because
// there it is certain: whoever installs keeps the barrier open, nobody can delete it meanwhile, and Windows
// closes it with the process. One that can be deleted was left behind (see standingBarrier).
// release/install.sh and release/uninstall.sh implement the maintenance side of the same protocol;
// on Windows that side is `acquireLifecycleExclusive`, used by release/windows/setup.ts.
// ---------------------------------------------------------------------------------------------

export const LIFECYCLE_DIR_NAME = 'phone-app-checker-lifecycle';
export const LIFECYCLE_BARRIER = 'maintenance.lock';
export const LIFECYCLE_SHARED = 'shared';

/** Same location the shell scripts use (`$HOME/Library/Application Support/...` on macOS); on Windows it does not depend on `home`. */
export function lifecycleDir(home: string = userHomeDir()): string {
  if (IS_WINDOWS) return join(localAppData(), LIFECYCLE_DIR_NAME);
  return process.platform === 'darwin'
    ? join(home, 'Library', 'Application Support', LIFECYCLE_DIR_NAME)
    : join(home, '.local', 'state', LIFECYCLE_DIR_NAME);
}

export interface LifecycleHold {
  /** Remove this command's registration. Idempotent. */
  release(): void;
}

export interface LifecycleOptions {
  pid?: number;
  isAlive?: (pid: number) => boolean;
  /** Called after the registration is published and before the barrier is read. Tests only. */
  afterRegistered?: () => void;
}

function barrierError(barrier: string, owner: number, alive: boolean): Error {
  if (alive) {
    // "Alive" also covers a pid that was reused after a crash or reboot (and EPERM), which cannot be told
    // apart from the real owner here: the message must say how a person gets out.
    return new UserError('errInstalling', [{ path: barrier }], {
      message:
        `An install or uninstall of phone-app-checker is in progress (${IS_WINDOWS ? '' : `pid ${owner}, `}${barrier}); nothing was opened. ` +
        'Wait for it to finish, then run the command again.' +
        (IS_WINDOWS ? '' : ` If nothing is running, delete ${barrier} (the pid may have been reused after a crash or power cut; check with: ps -p ${owner}) and run the command again.`),
    });
  }
  return new UserError('errInstallBroken', [{ path: barrier }], {
    message:
      `An earlier install or uninstall of phone-app-checker was interrupted: ${barrier} was left by ` +
      (owner > 0 ? `pid ${owner}, which is no longer running` : 'a process that cannot be identified') +
      '. Nothing was opened. ' +
      `Repair: make sure no install.sh / uninstall.sh and no other phone-app-checker command is running; if nothing is running, delete ${barrier}. ` +
      'If the installation looks incomplete afterwards, run install.sh from the downloaded bundle again.',
  });
}

/** Throws when somebody installs or uninstalls now, or broke off doing so where that cannot be told apart for certain. */
function standingBarrier(barrier: string, isAlive: (pid: number) => boolean): void {
  if (IS_WINDOWS) {
    try {
      unlinkSync(barrier);
    } catch (error) {
      if (errorCode(error) !== 'ENOENT') throw barrierError(barrier, -1, true);
    }
    return;
  }
  const owner = readLockPid(barrier);
  if (owner !== undefined) throw barrierError(barrier, owner, owner > 0 && isAlive(owner));
}

/**
 * Make the file `mine`, a registration or the barrier; undefined when it exists. Returns what removes it. On Windows it stays
 * open for nobody else until then, for the same reason as the file of `takeHold`: a process number alone proves nothing after a crash.
 */
function publishHeld(mine: string, content: string): (() => void) | undefined {
  if (!IS_WINDOWS) return tryPublish(mine, content) ? () => unlinkSync(mine) : undefined;
  let fd: number;
  try {
    fd = openSync(mine, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | EXCLUSIVE_OPEN, 0o600);
  } catch (error) {
    if (errorCode(error) === 'EEXIST' || errorCode(error) === 'EBUSY') return undefined;
    throw error;
  }
  try {
    writeFully(fd, content);
  } catch (error) {
    closeSync(fd);
    unlinkSync(mine);
    throw error;
  }
  return () => {
    closeSync(fd);
    unlinkSync(mine);
  };
}

/**
 * Register this process as a running command. Throws when maintenance holds (or abandoned) the
 * barrier; the caller must do so BEFORE it creates, reads or writes anything of the app.
 */
export function acquireLifecycleShared(dir: string, options: LifecycleOptions = {}): LifecycleHold {
  const pid = options.pid ?? process.pid;
  const isAlive = options.isAlive ?? processExists;
  const shared = join(dir, LIFECYCLE_SHARED);
  const mine = join(shared, `${pid}.${randomBytes(8).toString('hex')}`);

  // A finishing uninstall may remove the (then empty) directories between mkdir and publish: retry.
  let unregister: (() => void) | undefined;
  for (let attempt = 0; ; attempt++) {
    mkdirSync(shared, { recursive: true, mode: 0o700 });
    try {
      unregister = publishHeld(mine, newToken(pid));
      if (unregister === undefined) throw new Error(`Could not register in ${shared}`);
      break;
    } catch (error) {
      if (errorCode(error) !== 'ENOENT' || attempt >= 3) throw error;
    }
  }

  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    process.off('exit', release);
    try {
      unregister?.();
    } catch {
      // Already removed (a finished maintenance run cleans registrations of dead processes).
    }
  };
  try {
    options.afterRegistered?.();
    standingBarrier(join(dir, LIFECYCLE_BARRIER), isAlive);
  } catch (error) {
    release();
    throw error;
  }
  process.on('exit', release);
  return { release };
}

/** Commands were still running when somebody wanted to install or uninstall. */
export class CommandsRunningError extends Error {
  /** Their registrations. */
  readonly files: readonly string[];
  constructor(files: readonly string[]) {
    super(`A phone-app-checker command is running (${files.join(', ')}).`);
    this.name = 'CommandsRunningError';
    this.files = files;
  }
}

/** Registrations of commands that still run; those of ended ones are deleted, they hold nothing. */
function runningCommands(shared: string, isAlive: (pid: number) => boolean): string[] {
  return readdirSync(shared).flatMap((name) => {
    const pid = Number(/^(\d+)\./.exec(name)?.[1]);
    if (!(pid > 0)) return [];
    const file = join(shared, name);
    if (isAlive(pid) && (!IS_WINDOWS || isHeld(file))) return [file];
    rmSync(file, { force: true });
    return [];
  });
}

/**
 * Keep every command from starting while the program is installed or removed. Throws when another installation holds or
 * abandoned the barrier, and `CommandsRunningError` when a command still runs after `waitMs`. Released on exit as well.
 */
export async function acquireLifecycleExclusive(dir: string, { pid = process.pid, isAlive = processExists, waitMs = 3_000 }: LifecycleOptions & { waitMs?: number } = {}): Promise<LifecycleHold> {
  const barrier = join(dir, LIFECYCLE_BARRIER);
  const shared = join(dir, LIFECYCLE_SHARED);
  mkdirSync(shared, { recursive: true, mode: 0o700 });
  let remove: (() => void) | undefined;
  while (remove === undefined) {
    standingBarrier(barrier, isAlive);
    remove = publishHeld(barrier, newToken(pid));
  }
  let released = false;
  const release = (): void => {
    if (released) return;
    released = true;
    process.off('exit', release);
    try {
      remove();
    } catch {
      // Already removed by an operator, or on Windows by a command that came between closing and deleting it.
    }
  };
  process.on('exit', release);
  const deadline = Date.now() + waitMs;
  try {
    for (;;) {
      const files = runningCommands(shared, isAlive);
      if (files.length === 0) return { release };
      if (Date.now() >= deadline) throw new CommandsRunningError(files);
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  } catch (error) {
    release();
    throw error;
  }
}
