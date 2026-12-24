import { chmodSync, closeSync, constants, fchmodSync, fstatSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, renameSync, rmSync, statfsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync, type StatementSync } from 'node:sqlite';
import { assertSafeAppRoot } from './paths.ts';
import type { App, CheckStatus } from './types.ts';

export interface StoredResult {
  status: CheckStatus;
  checkedAt: number;
  /**
   * Set when an upgrade found the answer untrustworthy: it is never fresh, whatever its age, so the number is
   * asked again, and until then it still shows as an old (stale) answer. Absent on every other result.
   */
  needsRecheck?: true;
}

export interface AccountState {
  app: App;
  name: string;
  /** Epoch ms until which the account must rest after rate limiting or an error. */
  cooldownUntil: number;
  /** Set when the account was banned/logged out; cleared by login or account-reset. */
  disabledReason: string | null;
  /** Local calendar day (YYYY-MM-DD) that usedToday refers to. */
  day: string;
  usedToday: number;
  /** Epoch ms before which the next batch must not start: minIntervalMs after a lookup starts, minIntervalMs + jitter after it ends. */
  nextAllowedAt: number;
  /** Wall time of the most recent completed batch, null until one finishes. */
  lastBatchMs: number | null;
  /** Running average of completed batch wall times, null until one finishes. */
  avgBatchMs: number | null;
  /** Batches that completed since the counters were added (the average is over these). */
  batchesDone: number;
  /** Set while a batch is out. Found set at the start of a run, it means that the program was killed during one. */
  batchOut?: boolean;
}

const SCHEMA_VERSION = 4;

const DAY_MS = 24 * 60 * 60 * 1000;

export function localDay(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Epoch ms of the next local midnight after `ms`. */
export function nextLocalMidnight(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

/**
 * `state` as of `now`. Usage starts over only when the local day moves forward: after a flight west, or with the
 * clock set back, the day looks earlier but the numbers already sent still count. A day further ahead than any
 * time zone change explains (two days) was written by a wrong clock: its usage is moved to today, because the
 * account would otherwise stay at its cap until that day really comes.
 */
export function refreshDay(state: AccountState, now: number): AccountState {
  const today = localDay(now);
  if (state.day === today) return state;
  if (state.day < today) return { ...state, day: today, usedToday: 0 };
  return state.day > localDay(now + 2 * DAY_MS) ? { ...state, day: today } : state;
}

/**
 * `state` once a batch of `sent` numbers, charged when it was sent, is over at `now`. When a new day began in the
 * meantime nobody knows which of them were asked on which day, so they count for both.
 */
export function carryUsage(state: AccountState, sent: number, now: number): AccountState {
  const today = refreshDay(state, now);
  return today.day > state.day ? { ...today, usedToday: sent } : today;
}

/**
 * How many numbers the account may still be asked at `now`. None while the clock shows a day before the one its usage
 * counts for (after a flight west, or with the clock set back): what it used on that day is not stored any more.
 */
export function roomToday(state: AccountState, now: number, dailyCap: number): number {
  const { day, usedToday } = refreshDay(state, now);
  return day > localDay(now) ? 0 : dailyCap - usedToday;
}

/** Epoch ms of the first local midnight after `now` at which the account has room again. */
export function roomResetAt(state: AccountState, now: number, dailyCap: number): number {
  const today = refreshDay(state, now);
  let at = nextLocalMidnight(now);
  while (roomToday(today, at, dailyCap) <= 0) at = nextLocalMidnight(at);
  return at;
}

interface ResultRow {
  status: CheckStatus;
  checked_at: number;
  needs_recheck: number;
}

function toResult(row: ResultRow): StoredResult {
  const result: StoredResult = { status: row.status, checkedAt: row.checked_at };
  if (row.needs_recheck !== 0) result.needsRecheck = true;
  return result;
}

interface AccountRow {
  app: App;
  name: string;
  cooldown_until: number;
  disabled_reason: string | null;
  day: string;
  used_today: number;
  next_allowed_at: number;
  last_batch_ms: number | null;
  avg_batch_ms: number | null;
  batches_done: number;
}

/**
 * The schema has no column for `batchOut`: while a batch is out, `last_batch_ms` is negative, and still holds the last
 * time (-1 for none).
 */
function storedBatchMs({ lastBatchMs, batchOut }: AccountState): number | null {
  if (batchOut !== true) return lastBatchMs;
  return lastBatchMs === null ? -1 : -2 - lastBatchMs;
}

function toState(row: AccountRow): AccountState {
  const stored = row.last_batch_ms;
  const batchOut = stored !== null && stored < 0;
  const lastBatchMs = batchOut ? (stored === -1 ? null : -2 - stored) : stored;
  return {
    app: row.app,
    name: row.name,
    cooldownUntil: row.cooldown_until,
    disabledReason: row.disabled_reason,
    day: row.day,
    usedToday: row.used_today,
    nextAllowedAt: row.next_allowed_at,
    lastBatchMs,
    avgBatchMs: row.avg_batch_ms,
    batchesDone: row.batches_done,
    ...(batchOut ? { batchOut } : {}),
  };
}

/** Open flag that refuses to follow a symlink in the last path component (POSIX only). */
const NOFOLLOW = constants.O_NOFOLLOW ?? 0;

const linkError = (path: string): Error =>
  new Error(`${path} is a symbolic link or not a directory; refusing to use it. Point dataDir at a real directory.`);

function describeOpenError(path: string, error: unknown): Error {
  const code = (error as NodeJS.ErrnoException).code;
  if (code === 'ELOOP' || code === 'ENOTDIR') return linkError(path);
  return error instanceof Error ? error : new Error(String(error));
}

/** SQLite primary result codes that say nothing against the file itself. */
const SQLITE_TROUBLE: Record<number, 'space' | 'access' | 'busy'> = {
  3: 'access', // PERM
  5: 'busy', // BUSY
  6: 'busy', // LOCKED
  8: 'access', // READONLY
  10: 'access', // IOERR
  13: 'space', // FULL
  14: 'access', // CANTOPEN
};
const FS_TROUBLE: Record<string, 'space' | 'access'> = {
  ENOSPC: 'space',
  EDQUOT: 'space',
  EACCES: 'access',
  EPERM: 'access',
  EROFS: 'access',
  EIO: 'access',
};

/** Less than this is a full disk: SQLite cannot even create its shared index file. */
const FULL_DISK_BYTES = 1024 * 1024;

function diskIsFull(path: string): boolean {
  try {
    const { bavail, bsize } = statfsSync(dirname(path));
    return bavail * bsize < FULL_DISK_BYTES;
  } catch {
    return false; // The disk is gone or cannot say; the access advice covers that.
  }
}

/**
 * What went wrong and what to do about it, which SQLite's own wording never says. Only a file that is corrupt or
 * not ours is called damaged: whoever moves a healthy database aside loses answers, usage and ban flags.
 */
function describeDatabaseError(path: string, error: unknown): Error {
  const { code = '', errcode = 0 } = error as NodeJS.ErrnoException & { errcode?: number };
  const sqlite = code === 'ERR_SQLITE_ERROR';
  const primary = errcode & 0xff;
  let trouble = sqlite ? SQLITE_TROUBLE[primary] : FS_TROUBLE[code];
  // A full disk also shows as "I/O error" (10) or "unable to open" (14), depending on the file system.
  if (sqlite && (primary === 10 || primary === 14) && diskIsFull(path)) trouble = 'space';
  if (!sqlite && trouble === undefined) return error instanceof Error ? error : new Error(String(error));
  const reason = error instanceof Error ? error.message : String(error);
  const advice = {
    space: 'The disk is full. Your saved results are intact: free some space and try again.',
    access: 'It cannot be read or written here. Your saved results are intact: check that the disk is connected and not full, and that you may write to this folder, then try again.',
    busy: 'Another program is using it. Your saved results are intact: close other windows of this program and try again.',
  };
  return new Error(
    `Cannot open the results database ${path}: ${reason}. ` +
      (trouble === undefined
        ? 'The file may be damaged or not a database. ' +
          'It was left untouched: restore a backup, or move it aside to start a new one (earlier results are then not reused).'
        : advice[trouble]),
    { cause: error },
  );
}

function assertOwnedByUs(path: string, uid: number): void {
  const current = process.getuid?.();
  if (current !== undefined && uid !== current) {
    throw new Error(`${path} is owned by uid ${uid}, not by the current user (${current}); refusing to store customer data there.`);
  }
}

/**
 * Validate (home, shared user folders, installation tree: all refused before anything is written),
 * create when absent and enforce a private, owned data directory. Never follows a symlink.
 */
export function ensureDataDirectory(dir: string): void {
  assertSafeAppRoot(dir, 'data directory');
  if (lstatSync(dir, { throwIfNoEntry: false }) === undefined) mkdirSync(dir, { recursive: true, mode: 0o700 });
  let fd: number;
  try {
    fd = openSync(dir, constants.O_RDONLY | (constants.O_DIRECTORY ?? 0) | NOFOLLOW);
  } catch (error) {
    throw describeOpenError(dir, error);
  }
  try {
    const stat = fstatSync(fd);
    if (!stat.isDirectory()) throw new Error(`${dir} is not a directory`);
    assertOwnedByUs(dir, stat.uid);
    if ((stat.mode & 0o777) !== 0o700) fchmodSync(fd, 0o700);
  } finally {
    closeSync(fd);
  }
}

/**
 * Make `path` a private (0600), owned regular file: created exclusively before SQLite touches it,
 * repaired when it already exists. Never follows a symlink. `create: false` leaves absent files alone.
 *
 * An existing file is looked at and repaired by path, never opened: closing any descriptor of a file drops
 * every POSIX lock this process holds on it, SQLite's included. Another process would then take the database
 * for unused, and reset its WAL index or delete its WAL under a run that is still writing. (Checking by path is
 * safe because only this user can change anything in the data directory.)
 */
function ensurePrivateFile(path: string, create: boolean): void {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat === undefined) {
    if (!create) return;
    try {
      closeSync(openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | NOFOLLOW, 0o600));
    } catch (error) {
      throw describeOpenError(path, error);
    }
    return;
  }
  if (stat.isSymbolicLink()) throw linkError(path);
  if (!stat.isFile()) throw new Error(`${path} is not a regular file`);
  assertOwnedByUs(path, stat.uid);
  if ((stat.mode & 0o777) !== 0o600) chmodSync(path, 0o600);
}

const SIDECAR_SUFFIXES = ['-wal', '-shm', '-journal'] as const;

/** Backups one database can accumulate; past that, the names belong to something else. */
const MAX_BACKUPS = 99;

/** Give the finished copy the first free name `<path>.v<version>.bak` (`.v3-2.bak`, ...). Never replaces an existing file. */
function nameBackup(temporary: string, path: string, version: number): string {
  for (let suffix = 1; suffix <= MAX_BACKUPS; suffix += 1) {
    const backup = suffix === 1 ? `${path}.v${version}.bak` : `${path}.v${version}-${suffix}.bak`;
    try {
      linkSync(temporary, backup);
    } catch (error) {
      if (lstatSync(backup, { throwIfNoEntry: false }) !== undefined) continue;
      const code = (error as NodeJS.ErrnoException).code ?? '';
      // A disk without hard links (exFAT, some network drives). The name is free, and only this user can take it.
      if (!['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS'].includes(code)) throw error;
      renameSync(temporary, backup);
    }
    return backup;
  }
  throw new Error(`${MAX_BACKUPS} backups of ${path} already exist; remove some before it can be upgraded`);
}

/**
 * Copy the last committed state of the database (its WAL included) into a backup next to it and return its path.
 * The caller holds the write lock, so nothing can change in between and nobody else uses the temporary name; the
 * copy is read over a second connection because SQLite refuses VACUUM inside a transaction. It gets its real name
 * only when it is complete and flushed. On any error the upgrade must not run.
 */
function backupDatabase(path: string, version: number): string {
  const temporary = `${path}.backup.tmp`;
  // Left behind by an upgrade that was killed.
  for (const suffix of ['', ...SIDECAR_SUFFIXES]) rmSync(temporary + suffix, { force: true });
  try {
    closeSync(openSync(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | NOFOLLOW, 0o600));
    const source = new DatabaseSync(path, { readOnly: true });
    try {
      source.prepare('VACUUM INTO ?').run(temporary);
    } finally {
      source.close();
    }
    // SQLite does not flush the copy itself, and the upgrade right after it is flushed.
    const fd = openSync(temporary, constants.O_RDWR | NOFOLLOW);
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    return nameBackup(temporary, path, version);
  } finally {
    rmSync(temporary, { force: true });
  }
}

export class Store {
  readonly db: DatabaseSync;
  /** Copy of the previous database, when opening it upgraded it; the caller tells the user. */
  readonly upgradeBackup: string | undefined;
  private depth = 0;
  /** Statements are parsed and planned once per store; hot paths run them thousands of times per batch loop. */
  private readonly stmts = new Map<string, StatementSync>();

  private stmt(sql: string): StatementSync {
    let stmt = this.stmts.get(sql);
    if (stmt === undefined) {
      stmt = this.db.prepare(sql);
      this.stmts.set(sql, stmt);
    }
    return stmt;
  }
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    try {
      this.db.exec('PRAGMA busy_timeout = 5000');
      // Looked at before anything is written: switching the journal mode already rewrites the file
      // header, which a database from a newer version must not see.
      this.assertSupportedVersion();
      this.db.exec('PRAGMA journal_mode = WAL');
      this.upgradeBackup = this.migrate(path);
    } catch (error) {
      // Do not leave a handle (and its file locks) behind when the file is unusable.
      this.db.close();
      throw error;
    }
  }

  /**
   * Open <dataDir>/checker.db. The data directory must be a real directory owned by the current
   * user (created 0700 when absent, repaired to 0700 otherwise); the database and its WAL/SHM
   * files are kept 0600, and symlinks are refused.
   */
  static open(dataDir: string): Store {
    ensureDataDirectory(dataDir);
    const path = join(dataDir, 'checker.db');
    ensurePrivateFile(path, true);
    for (const suffix of SIDECAR_SUFFIXES) ensurePrivateFile(path + suffix, false);
    let store: Store;
    try {
      store = new Store(path);
    } catch (error) {
      throw describeDatabaseError(path, error);
    }
    try {
      for (const suffix of SIDECAR_SUFFIXES) ensurePrivateFile(path + suffix, false);
    } catch (error) {
      store.close();
      throw error;
    }
    return store;
  }

  private schemaVersion(): number {
    const row = this.db.prepare('PRAGMA user_version').get() as { user_version: number } | undefined;
    return row?.user_version ?? 0;
  }

  private assertSupportedVersion(): number {
    const version = this.schemaVersion();
    if (version > SCHEMA_VERSION) {
      throw new Error(`Database was written by a newer version (schema ${version}, supported ${SCHEMA_VERSION})`);
    }
    return version;
  }

  /**
   * Version ladder: bumping `SCHEMA_VERSION` means adding one `version < N` block here, never an
   * ad-hoc ALTER elsewhere; each block stamps its own number. The whole climb is one transaction, and
   * an existing database is copied to `<path>.v<version>.bak` first.
   * Step 1 creates the tables the first release shipped; step 2 adds `failed_checks`, the table
   * a v1 database (which already has results + accounts) gained; step 3 adds per-account batch
   * latency columns; step 4 adds `needs_recheck` and sets it for every WhatsApp `not_found`, because
   * versions up to 0.3.0 also stored that when WhatsApp gave no answer at all, and `unanswered_checks`.
   * Returns the backup, if one was needed; it is removed again when the upgrade is rolled back.
   */
  private migrate(path: string): string | undefined {
    // Looked at first without the lock: opening an up-to-date database must not wait for a running check.
    if (this.schemaVersion() === SCHEMA_VERSION) return undefined;
    let backup: string | undefined;
    try {
      this.transaction(() => {
        // Read again under the write lock: another process may have upgraded the file in the meantime.
        const version = this.assertSupportedVersion();
        if (version === SCHEMA_VERSION) return;
        if (version > 0) backup = backupDatabase(path, version);
        if (version < 1) {
          this.db.exec(`
            CREATE TABLE IF NOT EXISTS results (
              e164 TEXT NOT NULL,
              app TEXT NOT NULL,
              status TEXT NOT NULL,
              checked_at INTEGER NOT NULL,
              PRIMARY KEY (e164, app)
            );
            CREATE TABLE IF NOT EXISTS accounts (
              app TEXT NOT NULL,
              name TEXT NOT NULL,
              cooldown_until INTEGER NOT NULL DEFAULT 0,
              disabled_reason TEXT,
              day TEXT NOT NULL DEFAULT '',
              used_today INTEGER NOT NULL DEFAULT 0,
              next_allowed_at INTEGER NOT NULL DEFAULT 0,
              PRIMARY KEY (app, name)
            );
            PRAGMA user_version = 1;
          `);
        }
        if (version < 2) {
          this.db.exec(`
            CREATE TABLE IF NOT EXISTS failed_checks (
              e164 TEXT NOT NULL,
              app TEXT NOT NULL,
              failures INTEGER NOT NULL,
              last_failed_at INTEGER NOT NULL,
              PRIMARY KEY (e164, app)
            );
            PRAGMA user_version = 2;
          `);
        }
        if (version < 3) {
          this.db.exec(`
            ALTER TABLE accounts ADD COLUMN last_batch_ms REAL;
            ALTER TABLE accounts ADD COLUMN avg_batch_ms REAL;
            ALTER TABLE accounts ADD COLUMN batches_done INTEGER NOT NULL DEFAULT 0;
            PRAGMA user_version = 3;
          `);
        }
        if (version < 4) {
          this.db.exec(`
            ALTER TABLE results ADD COLUMN needs_recheck INTEGER NOT NULL DEFAULT 0;
            CREATE TABLE unanswered_checks (
              e164 TEXT NOT NULL,
              app TEXT NOT NULL,
              sent_at INTEGER NOT NULL,
              PRIMARY KEY (e164, app)
            );
            UPDATE results SET needs_recheck = 1 WHERE app = 'whatsapp' AND status = 'not_found';
            PRAGMA user_version = 4;
          `);
        }
      });
    } catch (error) {
      if (backup !== undefined) rmSync(backup, { force: true });
      throw error;
    }
    return backup;
  }

  /** Run `fn` atomically. Re-entrant: nested calls join the outer transaction. */
  transaction<T>(fn: () => T): T {
    if (this.depth > 0) return fn();
    this.db.exec('BEGIN IMMEDIATE');
    this.depth = 1;
    try {
      const value = fn();
      this.db.exec('COMMIT');
      return value;
    } catch (error) {
      // SQLite has already rolled back on some errors (database or disk full); a failing ROLLBACK
      // must not replace the error that explains what went wrong.
      if (this.db.isTransaction) this.db.exec('ROLLBACK');
      throw error;
    } finally {
      this.depth = 0;
    }
  }

  /** Every stored result of one app, keyed by E.164. */
  allResults(app: App): Map<string, StoredResult> {
    const rows = this.stmt('SELECT e164, status, checked_at, needs_recheck FROM results WHERE app = ?').all(app) as unknown as (ResultRow & {
      e164: string;
    })[];
    const map = new Map<string, StoredResult>();
    for (const row of rows) map.set(row.e164, toResult(row));
    return map;
  }

  getResult(e164: string, app: App): StoredResult | undefined {
    const row = this.stmt('SELECT status, checked_at, needs_recheck FROM results WHERE e164 = ? AND app = ?').get(e164, app) as unknown as
      | ResultRow
      | undefined;
    return row ? toResult(row) : undefined;
  }

  /**
   * When numbers were last sent to a platform without a stored answer to show for it: throttled, failed or timed
   * out, cut off by a crash, or `unknown` while an older yes/not_found was kept. By E.164. It lives in a table of
   * its own (`unanswered_checks`) because a row in `results` would be an answer nobody gave;
   * failures recorded before that table existed count with the time in `failed_checks`.
   */
  unansweredSince(app: App): Map<string, number> {
    const rows = this.stmt(
      `SELECT e164, MAX(at) AS sent_at
         FROM (SELECT e164, sent_at AS at FROM unanswered_checks WHERE app = ?
               UNION ALL SELECT e164, last_failed_at FROM failed_checks WHERE app = ?)
        GROUP BY e164`,
    ).all(app, app) as unknown as {
      e164: string;
      sent_at: number;
    }[];
    return new Map(rows.map((row) => [row.e164, row.sent_at]));
  }

  /** Note that these numbers are being sent; `saveResults` removes the note of every number that gets an answer. */
  recordSent(app: App, e164s: Iterable<string>, sentAt: number): void {
    const stmt = this.stmt(
      `INSERT INTO unanswered_checks (e164, app, sent_at) VALUES (?, ?, ?)
       ON CONFLICT (e164, app) DO UPDATE SET sent_at = excluded.sent_at`,
    );
    this.transaction(() => {
      for (const e164 of e164s) stmt.run(e164, app, sentAt);
    });
  }

  /** The notes these numbers have now, for `restoreSent`; a number without one is not in the map. */
  sentNotes(app: App, e164s: Iterable<string>): Map<string, number> {
    const stmt = this.stmt('SELECT sent_at FROM unanswered_checks WHERE e164 = ? AND app = ?');
    const notes = new Map<string, number>();
    for (const e164 of e164s) {
      const row = stmt.get(e164, app) as { sent_at: number } | undefined;
      if (row !== undefined) notes.set(e164, row.sent_at);
    }
    return notes;
  }

  /**
   * Numbers noted by `recordSent` that did not leave after all get back the notes they had `before`. Dropping the
   * notes would put a number that was tried earlier in front of those that never were, run after run.
   */
  restoreSent(app: App, e164s: Iterable<string>, before: ReadonlyMap<string, number>): void {
    const drop = this.stmt('DELETE FROM unanswered_checks WHERE e164 = ? AND app = ?');
    this.transaction(() => {
      for (const e164 of e164s) {
        const sentAt = before.get(e164);
        if (sentAt === undefined) drop.run(e164, app);
        else this.recordSent(app, [e164], sentAt);
      }
    });
  }

  /** Upsert a batch of results in one transaction. An `unknown` leaves an earlier yes/not_found (and its re-check mark) alone. */
  saveResults(app: App, results: Map<string, CheckStatus>, checkedAt: number): void {
    if (results.size === 0) return;
    const stmt = this.stmt(
      `INSERT INTO results (e164, app, status, checked_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (e164, app) DO UPDATE SET status = excluded.status, checked_at = excluded.checked_at, needs_recheck = 0
       WHERE excluded.status <> 'unknown' OR results.status = 'unknown'`,
    );
    const settled = this.stmt('DELETE FROM unanswered_checks WHERE e164 = ? AND app = ?');
    const answered = this.stmt('DELETE FROM failed_checks WHERE e164 = ? AND app = ?');
    this.transaction(() => {
      for (const [e164, status] of results) {
        // No row changed: an earlier yes/not_found stays, and only the attempt is noted.
        if (Number(stmt.run(e164, app, status, checkedAt).changes) === 0) this.recordSent(app, [e164], checkedAt);
        else settled.run(e164, app);
        // Any answer, even `unknown`, proves the number itself does not break the check.
        answered.run(e164, app);
      }
    });
  }

  /**
   * Numbers whose batch failed with an unexpected error in an earlier check and that have not been
   * answered since, with how many times that happened. The scheduler checks them last and one by
   * one, so a number the platform keeps rejecting cannot block, or take its neighbours down with it.
   */
  failedChecks(app: App): Map<string, number> {
    const rows = this.stmt('SELECT e164, failures FROM failed_checks WHERE app = ?').all(app) as unknown as {
      e164: string;
      failures: number;
    }[];
    return new Map(rows.map((row) => [row.e164, row.failures]));
  }

  recordFailedChecks(app: App, e164s: Iterable<string>, failedAt: number): void {
    const stmt = this.stmt(
      `INSERT INTO failed_checks (e164, app, failures, last_failed_at) VALUES (?, ?, 1, ?)
       ON CONFLICT (e164, app) DO UPDATE SET failures = failures + 1, last_failed_at = excluded.last_failed_at`,
    );
    this.transaction(() => {
      for (const e164 of e164s) stmt.run(e164, app, failedAt);
    });
  }

  getAccount(app: App, name: string): AccountState {
    const row = this.stmt(
      `SELECT app, name, cooldown_until, disabled_reason, day, used_today, next_allowed_at,
              last_batch_ms, avg_batch_ms, batches_done
         FROM accounts WHERE app = ? AND name = ?`,
    ).get(app, name) as unknown as AccountRow | undefined;
    if (!row) {
      return { app, name, cooldownUntil: 0, disabledReason: null, day: '', usedToday: 0, nextAllowedAt: 0, lastBatchMs: null, avgBatchMs: null, batchesDone: 0 };
    }
    return toState(row);
  }

  /** All accounts that have state recorded, ordered by app then name. */
  listAccounts(): AccountState[] {
    const rows = this.stmt(
      `SELECT app, name, cooldown_until, disabled_reason, day, used_today, next_allowed_at,
              last_batch_ms, avg_batch_ms, batches_done
         FROM accounts ORDER BY app, name`,
    ).all() as unknown as AccountRow[];
    return rows.map(toState);
  }

  saveAccount(state: AccountState): void {
    this.stmt(
      `INSERT INTO accounts (app, name, cooldown_until, disabled_reason, day, used_today, next_allowed_at,
         last_batch_ms, avg_batch_ms, batches_done)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (app, name) DO UPDATE SET cooldown_until = excluded.cooldown_until,
           disabled_reason = excluded.disabled_reason, day = excluded.day,
           used_today = excluded.used_today, next_allowed_at = excluded.next_allowed_at,
           last_batch_ms = excluded.last_batch_ms, avg_batch_ms = excluded.avg_batch_ms,
           batches_done = excluded.batches_done`,
    )
      .run(
        state.app,
        state.name,
        state.cooldownUntil,
        state.disabledReason,
        state.day,
        state.usedToday,
        state.nextAllowedAt,
        storedBatchMs(state),
        state.avgBatchMs,
        state.batchesDone,
      );
  }

  /**
   * Clear cooldown, ban flag and pacing delay. Today's usage is kept so resetting
   * cannot be used to bypass the daily cap.
   */
  resetAccount(app: App, name: string): boolean {
    const result = this.stmt(
      `UPDATE accounts SET cooldown_until = 0, disabled_reason = NULL, next_allowed_at = 0
         WHERE app = ? AND name = ?`,
    ).run(app, name);
    return Number(result.changes) > 0;
  }

  close(): void {
    this.db.close();
  }
}
