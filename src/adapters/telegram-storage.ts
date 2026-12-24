import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { BaseSqliteStorage, BaseSqliteStorageDriver, type ISqliteDatabase } from '@mtcute/node';

/** How long a statement waits for another process that holds the session file, instead of failing at once. */
const BUSY_TIMEOUT_MS = 5_000;

/**
 * mtcute's session database on Node's built-in SQLite. mtcute's own driver needs the native module
 * `better-sqlite3`, which has to be downloaded or compiled per platform; the file format is the same, so
 * sessions written by that driver open here unchanged. package.json replaces the module with a placeholder.
 */
export class NodeSqliteDriver extends BaseSqliteStorageDriver {
  private readonly file: string;
  private open: DatabaseSync | undefined;

  constructor(file: string) {
    super();
    this.file = file;
  }

  /** Give the file back at once, whatever the client still wants from it: for a process that is ending. */
  closeFile(): void {
    if (this.open?.isOpen === true) this.open.close();
  }

  override _createDatabase(): ISqliteDatabase {
    const db = new DatabaseSync(this.file, { timeout: BUSY_TIMEOUT_MS });
    this.open = db;
    db.exec('PRAGMA journal_mode = WAL');
    return {
      // mtcute binds only what SQLite stores: numbers, strings, byte arrays and null.
      prepare: (sql) => db.prepare(sql) as ReturnType<ISqliteDatabase['prepare']>,
      exec: (sql) => db.exec(sql),
      close: () => this.closeFile(),
      transaction: ((fn: (...args: unknown[]) => unknown) =>
        (...args: unknown[]) => {
          db.exec('BEGIN');
          try {
            const result = fn(...args);
            db.exec('COMMIT');
            return result;
          } catch (error) {
            // SQLite has already ended the transaction after some errors (disk full, for example).
            if (db.isTransaction) db.exec('ROLLBACK');
            throw error;
          }
        }) as ISqliteDatabase['transaction'],
    };
  }
}

/**
 * mtcute caches every user object it receives (id, username, phone, full profile) in the
 * `peers` table of the session database, including the users returned for imported contacts.
 * This tool must keep customer profiles nowhere, so the session storage keeps authorization
 * data (auth keys, key-value state) on disk but swaps the peer cache for one that retains
 * nothing; mtcute's in-memory LRU still works for the lifetime of a client.
 */
const nonPersistentPeers = {
  store: () => undefined,
  getById: () => null,
  getByUsername: () => null,
  getByPhone: () => null,
  deleteAll: () => undefined,
};

class PrivateSessionStorage extends BaseSqliteStorage {
  readonly closeFile: () => void;

  constructor(file: string) {
    const driver = new NodeSqliteDriver(file);
    super(driver);
    this.closeFile = () => driver.closeFile();
    // `peers` is a readonly field set by the base constructor; replace it before first use.
    Object.defineProperty(this, 'peers', { value: nonPersistentPeers, enumerable: true });
  }
}

/** Session storage that persists credentials only, never peer (customer profile) data. */
export function createSessionStorage(file: string): PrivateSessionStorage {
  return new PrivateSessionStorage(file);
}

/**
 * Migration for sessions written by earlier versions: delete every cached peer from an existing
 * session database, reclaim the pages (so profile bytes do not linger in free space) and verify.
 * Returns how many cached profiles were removed. Must run while no client has the file open.
 */
export function scrubPeerCache(file: string): number {
  if (!existsSync(file)) return 0;
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    const hasTable = db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = 'peers'").get();
    if (hasTable === undefined) return 0;
    const count = () => Number((db.prepare('SELECT COUNT(*) AS n FROM peers').get() as { n: number | bigint }).n);
    const before = count();
    if (before === 0) return 0;
    db.exec('PRAGMA secure_delete = ON');
    db.exec('DELETE FROM peers');
    if (count() !== 0) throw new Error('peers table is not empty after delete');
    db.exec('VACUUM');
    db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
    return before;
  } finally {
    db.close();
  }
}
