import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { main } from '../src/cli.ts';
import { HOME_ENV } from '../src/config.ts';
import { Store } from '../src/store.ts';
import type { App, CheckStatus } from '../src/types.ts';
import { scriptedTerminal } from './helpers/menu-io.ts';
import { Prng } from './helpers/prng.ts';

const dirs: string[] = [];
const opened: Store[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  for (const store of opened.splice(0)) {
    try {
      store.close();
    } catch {
      // already closed by the test
    }
  }
  for (const dir of dirs.splice(0)) {
    try {
      chmodSync(dir, 0o700);
    } catch {
      // gone already
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'checker-store-'));
  dirs.push(dir);
  return dir;
}

function openIn(dataDir: string): Store {
  const store = Store.open(dataDir);
  opened.push(store);
  return store;
}

const mode = (path: string) => statSync(path).mode & 0o777;
const NOT_ROOT = process.getuid?.() !== 0;

function userVersion(db: DatabaseSync): number {
  return (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
}

describe('migration', () => {
  it('creates the schema, private modes and WAL mode from nothing', () => {
    const dir = join(tempDir(), 'data');
    const store = openIn(dir);
    expect(userVersion(store.db)).toBe(4);
    const tables = store.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[];
    expect(tables.map((t) => t.name)).toEqual(['accounts', 'failed_checks', 'results', 'unanswered_checks']);
    expect((store.db.prepare('PRAGMA journal_mode').get() as { journal_mode: string }).journal_mode).toBe('wal');
    expect(mode(dir)).toBe(0o700);
    expect(mode(join(dir, 'checker.db'))).toBe(0o600);
    store.saveResults('telegram', new Map([['+84901234567', 'yes']]), 1);
    for (const sidecar of ['checker.db-wal', 'checker.db-shm']) {
      if (existsSync(join(dir, sidecar))) expect(mode(join(dir, sidecar)), sidecar).toBe(0o600);
    }
  });

  it('upgrades a version-1 database in place and keeps its data', () => {
    const dir = tempDir();
    const path = join(dir, 'checker.db');
    const v1 = new DatabaseSync(path);
    v1.exec(`
      CREATE TABLE results (e164 TEXT NOT NULL, app TEXT NOT NULL, status TEXT NOT NULL, checked_at INTEGER NOT NULL, PRIMARY KEY (e164, app));
      CREATE TABLE accounts (app TEXT NOT NULL, name TEXT NOT NULL, cooldown_until INTEGER NOT NULL DEFAULT 0, disabled_reason TEXT,
        day TEXT NOT NULL DEFAULT '', used_today INTEGER NOT NULL DEFAULT 0, next_allowed_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (app, name));
      INSERT INTO results VALUES ('+84901234567', 'zalo', 'yes', 1700000000000);
      INSERT INTO accounts VALUES ('zalo', 'a', 5, 'banned', '2026-10-08', 7, 9);
      PRAGMA user_version = 1;
    `);
    v1.close();
    chmodSync(path, 0o600);

    const store = openIn(dir);
    expect(userVersion(store.db)).toBe(4);
    expect(store.getResult('+84901234567', 'zalo')).toEqual({ status: 'yes', checkedAt: 1700000000000 });
    expect(store.getAccount('zalo', 'a')).toMatchObject({ cooldownUntil: 5, disabledReason: 'banned', usedToday: 7, nextAllowedAt: 9 });
    expect(store.failedChecks('zalo').size).toBe(0);
    store.close();
    // Opening again is a no-op.
    expect(userVersion(openIn(dir).db)).toBe(4);
  });

  it('refuses a database from a newer version without touching it or leaving it locked', () => {
    const dir = tempDir();
    const path = join(dir, 'checker.db');
    const future = new DatabaseSync(path);
    future.exec('CREATE TABLE results (e164 TEXT); INSERT INTO results VALUES (\'x\'); PRAGMA user_version = 99;');
    future.close();
    chmodSync(path, 0o600);
    const before = readFileSync(path);
    expect(() => Store.open(dir)).toThrow(/newer version \(schema 99, supported 4\)/);
    expect(readFileSync(path).equals(before)).toBe(true);
    // The failed open released its handle: another connection can write immediately.
    const other = new DatabaseSync(path);
    other.exec('PRAGMA busy_timeout = 100; INSERT INTO results VALUES (\'y\')');
    other.close();
  });

  it('treats an empty database file as new', () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'checker.db'), '', { mode: 0o600 });
    expect(userVersion(openIn(dir).db)).toBe(4);
    // Nothing was in it, so there is nothing to back up.
    expect(readdirSync(dir).filter((name) => name.endsWith('.bak'))).toEqual([]);
  });
  it.each([[1], [2]])('opens the committed 0.1.0 fixture database at schema %s and keeps its rows', (schema) => {
    const dir = tempDir();
    const path = join(dir, 'checker.db');
    const seed = fileURLToPath(new URL('./fixtures/v0.1.0/seed-checker-db.mjs', import.meta.url));
    execFileSync(process.execPath, [seed, path, String(schema)]);
    chmodSync(path, 0o600);

    const store = openIn(dir);
    expect(userVersion(store.db)).toBe(4);
    expect(store.getResult('+84901000001', 'telegram')).toEqual({ status: 'yes', checkedAt: 1700000000000 });
    expect(store.getResult('+84902000002', 'whatsapp')).toEqual({ status: 'not_found', checkedAt: 1700000001000, needsRecheck: true });
    expect(store.getResult('+84903000003', 'zalo')).toEqual({ status: 'unknown', checkedAt: 1700000002000 });
    expect(store.getAccount('telegram', 'main')).toMatchObject({ usedToday: 3, day: '2026-10-01' });
    expect(store.failedChecks('telegram').get('+84904000004')).toBe(schema === 1 ? undefined : 2);
    store.close();
    // Reopening the migrated database is a no-op: one upgrade, one backup, named after the version it holds.
    expect(userVersion(openIn(dir).db)).toBe(4);
    expect(readdirSync(dir).filter((name) => name.endsWith('.bak'))).toEqual([`checker.db.v${schema}.bak`]);
  });

  it('upgrades a version-2 database keeping accounts, with no batch timing until one is measured', () => {
    const dir = tempDir();
    const path = join(dir, 'checker.db');
    const v2 = new DatabaseSync(path);
    v2.exec(`
      CREATE TABLE results (e164 TEXT NOT NULL, app TEXT NOT NULL, status TEXT NOT NULL, checked_at INTEGER NOT NULL, PRIMARY KEY (e164, app));
      CREATE TABLE accounts (app TEXT NOT NULL, name TEXT NOT NULL, cooldown_until INTEGER NOT NULL DEFAULT 0, disabled_reason TEXT,
        day TEXT NOT NULL DEFAULT '', used_today INTEGER NOT NULL DEFAULT 0, next_allowed_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (app, name));
      CREATE TABLE failed_checks (e164 TEXT NOT NULL, app TEXT NOT NULL, failures INTEGER NOT NULL, last_failed_at INTEGER NOT NULL, PRIMARY KEY (e164, app));
      INSERT INTO results VALUES ('+84901234567', 'telegram', 'yes', 1700000000000);
      INSERT INTO accounts VALUES ('telegram', 'main', 5, NULL, '2026-10-08', 7, 9);
      PRAGMA user_version = 2;
    `);
    v2.close();
    chmodSync(path, 0o600);

    const store = openIn(dir);
    expect(userVersion(store.db)).toBe(4);
    expect(store.getResult('+84901234567', 'telegram')).toEqual({ status: 'yes', checkedAt: 1700000000000 });
    expect(store.getAccount('telegram', 'main')).toEqual({
      app: 'telegram',
      name: 'main',
      cooldownUntil: 5,
      disabledReason: null,
      day: '2026-10-08',
      usedToday: 7,
      nextAllowedAt: 9,
      lastBatchMs: null,
      avgBatchMs: null,
      batchesDone: 0,
    });
    store.saveAccount({ ...store.getAccount('telegram', 'main'), lastBatchMs: 1200, avgBatchMs: 1500, batchesDone: 4 });
    store.close();
    expect(openIn(dir).getAccount('telegram', 'main')).toMatchObject({ lastBatchMs: 1200, avgBatchMs: 1500, batchesDone: 4, usedToday: 7 });
  });
});

describe('upgrade from schema 3 (0.2.0 and 0.3.0)', () => {
  const V3 = `
    CREATE TABLE results (e164 TEXT NOT NULL, app TEXT NOT NULL, status TEXT NOT NULL, checked_at INTEGER NOT NULL, PRIMARY KEY (e164, app));
    CREATE TABLE accounts (app TEXT NOT NULL, name TEXT NOT NULL, cooldown_until INTEGER NOT NULL DEFAULT 0, disabled_reason TEXT,
      day TEXT NOT NULL DEFAULT '', used_today INTEGER NOT NULL DEFAULT 0, next_allowed_at INTEGER NOT NULL DEFAULT 0,
      last_batch_ms REAL, avg_batch_ms REAL, batches_done INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (app, name));
    CREATE TABLE failed_checks (e164 TEXT NOT NULL, app TEXT NOT NULL, failures INTEGER NOT NULL, last_failed_at INTEGER NOT NULL, PRIMARY KEY (e164, app));
    INSERT INTO results VALUES
      ('+84901234567', 'whatsapp', 'not_found', 1700000000000),
      ('+84901234568', 'whatsapp', 'yes', 1700000000000),
      ('+84901234569', 'whatsapp', 'unknown', 1700000000000),
      ('+84901234567', 'telegram', 'not_found', 1700000000000);
    INSERT INTO accounts VALUES ('whatsapp', 'w', 5, NULL, '2026-10-08', 7, 9, 1200, 1500, 4);
    PRAGMA user_version = 3;
  `;

  /** A closed schema-3 database, as 0.3.0 leaves it. */
  function v3Dir(): { dir: string; path: string } {
    const dir = tempDir();
    const path = join(dir, 'checker.db');
    const db = new DatabaseSync(path);
    db.exec('PRAGMA journal_mode = WAL');
    db.exec(V3);
    db.close();
    chmodSync(path, 0o600);
    return { dir, path };
  }

  it('marks only stored WhatsApp not_found answers for a re-check, and keeps everything else', () => {
    const { dir } = v3Dir();
    const store = openIn(dir);
    expect(userVersion(store.db)).toBe(4);
    expect(store.getResult('+84901234567', 'whatsapp')).toEqual({ status: 'not_found', checkedAt: 1700000000000, needsRecheck: true });
    expect(store.allResults('whatsapp')).toEqual(
      new Map([
        ['+84901234567', { status: 'not_found', checkedAt: 1700000000000, needsRecheck: true }],
        ['+84901234568', { status: 'yes', checkedAt: 1700000000000 }],
        ['+84901234569', { status: 'unknown', checkedAt: 1700000000000 }],
      ]),
    );
    expect(store.getResult('+84901234567', 'telegram')).toEqual({ status: 'not_found', checkedAt: 1700000000000 });
    expect(store.getAccount('whatsapp', 'w')).toMatchObject({ usedToday: 7, nextAllowedAt: 9, batchesDone: 4 });
  });

  it('keeps the mark and the old answer through an unknown, and clears the mark with a real answer', () => {
    const { dir } = v3Dir();
    const store = openIn(dir);
    store.saveResults('whatsapp', new Map([['+84901234567', 'unknown']]), 1800000000000);
    expect(store.getResult('+84901234567', 'whatsapp')).toEqual({ status: 'not_found', checkedAt: 1700000000000, needsRecheck: true });
    store.saveResults('whatsapp', new Map([['+84901234567', 'not_found']]), 1800000000000);
    expect(store.getResult('+84901234567', 'whatsapp')).toEqual({ status: 'not_found', checkedAt: 1800000000000 });
  });

  it('first copies the database, answers still in the WAL included, to a private backup that opens on its own', () => {
    const { dir, path } = v3Dir();
    // A run that was killed leaves its last answers in the WAL: keep a connection open so nothing is checkpointed.
    const killed = new DatabaseSync(path);
    killed.exec("PRAGMA wal_autocheckpoint = 0; INSERT INTO results VALUES ('+84901234570', 'zalo', 'yes', 1700000000001)");
    const store = openIn(dir);
    expect(store.getResult('+84901234570', 'zalo')?.status).toBe('yes');
    killed.close();

    const backup = `${path}.v3.bak`;
    expect(mode(backup)).toBe(0o600);
    const copyDir = join(tempDir(), 'copy');
    mkdirSync(copyDir, { mode: 0o700 });
    copyFileSync(backup, join(copyDir, 'checker.db'));
    const copy = new DatabaseSync(join(copyDir, 'checker.db'), { readOnly: true });
    expect(userVersion(copy)).toBe(3);
    expect(copy.prepare('SELECT * FROM results ORDER BY e164, app').all()).toEqual([
      { e164: '+84901234567', app: 'telegram', status: 'not_found', checked_at: 1700000000000 },
      { e164: '+84901234567', app: 'whatsapp', status: 'not_found', checked_at: 1700000000000 },
      { e164: '+84901234568', app: 'whatsapp', status: 'yes', checked_at: 1700000000000 },
      { e164: '+84901234569', app: 'whatsapp', status: 'unknown', checked_at: 1700000000000 },
      { e164: '+84901234570', app: 'zalo', status: 'yes', checked_at: 1700000000001 },
    ]);
    copy.close();
  });

  it('never overwrites an existing backup or writes through a link in its place', () => {
    const { dir, path } = v3Dir();
    writeFileSync(`${path}.v3.bak`, 'an earlier backup', { mode: 0o600 });
    const elsewhere = join(tempDir(), 'elsewhere');
    symlinkSync(elsewhere, `${path}.v3-2.bak`);
    openIn(dir);
    expect(readFileSync(`${path}.v3.bak`, 'utf8')).toBe('an earlier backup');
    expect(existsSync(elsewhere)).toBe(false);
    expect(mode(`${path}.v3-3.bak`)).toBe(0o600);
  });

  it.runIf(NOT_ROOT)('does not upgrade when the backup cannot be written', () => {
    const { dir, path } = v3Dir();
    // An open connection keeps the WAL files in place, so the backup is the only file that must be created.
    const other = new DatabaseSync(path);
    expect(userVersion(other)).toBe(3);
    chmodSync(dir, 0o500);
    try {
      // By path, because Store.open would repair the directory mode first.
      expect(() => new Store(path)).toThrow(/EACCES/);
    } finally {
      chmodSync(dir, 0o700);
    }
    expect(userVersion(other)).toBe(3);
    expect(readdirSync(dir).filter((name) => name.endsWith('.bak'))).toEqual([]);
    other.close();
  });

  it.each([
    ['a full disk', { code: 'ERR_SQLITE_ERROR', errcode: 13 }, /disk is full.*intact.*free some space/],
    ['a read-only disk', { code: 'ERR_SQLITE_ERROR', errcode: 8 }, /cannot be read or written here.*intact/],
    ['a lock held elsewhere', { code: 'ERR_SQLITE_ERROR', errcode: 261 }, /Another program is using it.*intact/],
    ['a full disk seen by the file system', { code: 'ENOSPC' }, /disk is full.*intact/],
    ['a folder without write access', { code: 'EACCES' }, /cannot be read or written here.*intact/],
  ])('%s during the upgrade is not called damage, and leaves the database and no backup', (_name, failure, message) => {
    const { dir, path } = v3Dir();
    const exec = DatabaseSync.prototype.exec;
    const broken = vi.spyOn(DatabaseSync.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql: string) {
      if (sql.includes('needs_recheck')) {
        // The backup is complete by now, and the upgrade is rolled back.
        expect(existsSync(`${path}.v3.bak`)).toBe(true);
        throw Object.assign(new Error('low-level reason'), failure);
      }
      exec.call(this, sql);
    });
    let text = '';
    try {
      Store.open(dir);
    } catch (error) {
      text = (error as Error).message;
    }
    expect(text).toMatch(message);
    expect(text).toContain(path);
    expect(text).not.toMatch(/damaged|move it aside/);
    expect(readdirSync(dir).filter((name) => /bak|tmp/.test(name))).toEqual([]);
    broken.mockRestore();
    const store = openIn(dir);
    expect(store.allResults('whatsapp').size).toBe(3);
    expect(store.upgradeBackup).toBe(`${path}.v3.bak`);
    store.close();
    expect(openIn(dir).upgradeBackup).toBeUndefined();
  });

  it('killed during the copy, it leaves no file under a backup name, and the next upgrade cleans up', () => {
    const { dir, path } = v3Dir();
    const script = `
      import { writeFileSync } from 'node:fs';
      import { DatabaseSync } from 'node:sqlite';
      import { Store } from ${JSON.stringify(fileURLToPath(new URL('../src/store.ts', import.meta.url)))};
      const prepare = DatabaseSync.prototype.prepare;
      DatabaseSync.prototype.prepare = function (sql) {
        if (!sql.startsWith('VACUUM')) return prepare.call(this, sql);
        return { run(target) {
          writeFileSync(target, 'half a copy');
          process.kill(process.pid, 'SIGKILL');
          while (true) {}
        } };
      };
      Store.open(process.argv[1]);
    `;
    expect(() => execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', script, dir], { stdio: 'ignore' })).toThrow();
    expect(readdirSync(dir).filter((name) => name.endsWith('.bak'))).toEqual([]);
    expect(readdirSync(dir)).toContain('checker.db.backup.tmp');

    openIn(dir);
    expect(readdirSync(dir).filter((name) => /bak|tmp/.test(name))).toEqual(['checker.db.v3.bak']);
    const copy = new DatabaseSync(`${path}.v3.bak`, { readOnly: true });
    expect(userVersion(copy)).toBe(3);
    copy.close();
  });

  it.each([
    ['accounts', ['accounts'], [], 'Results database upgraded. The previous database was kept at '],
    ['doctor', ['doctor'], [], 'Results database upgraded. The previous database was kept at '],
    ['the menu', [], ['0'], 'The saved answers were updated for this version. A copy from before was kept: '],
    ['the menu in Vietnamese', ['--lang', 'vi'], ['0'], 'Đã chuyển kết quả đã lưu sang phiên bản này. Bản trước đó được giữ lại ở: '],
  ])('%s says once where the previous database was kept', async (_name, args, answers, text) => {
    const home = tempDir();
    const { path } = v3Dir();
    mkdirSync(join(home, 'data'), { mode: 0o700 });
    renameSync(path, join(home, 'data', 'checker.db'));
    const logged: string[] = [];
    const open = () =>
      main(['node', 'phone-app-checker', ...args], {
        env: { [HOME_ENV]: home, TERM: 'dumb', HOME: home },
        terminal: scriptedTerminal(answers, true).io,
        lifecycleDir: join(home, 'lifecycle'),
        listDevices: async () => [],
        log: (message) => logged.push(message),
        print: () => {},
      });
    await open();
    await open();
    process.exitCode = undefined;
    expect(logged.filter((line) => line.includes('.bak'))).toEqual([`${text}${join(home, 'data', 'checker.db.v3.bak')}`]);
  });

  it('two processes that open the old database together upgrade it once', async () => {
    const { dir, path } = v3Dir();
    const store = fileURLToPath(new URL('../src/store.ts', import.meta.url));
    // Every process announces itself and then waits for the go file, so all of them read version 3 at once.
    const script = `
      import { existsSync, writeFileSync } from 'node:fs';
      import { Store } from ${JSON.stringify(store)};
      writeFileSync(process.argv[1] + '/ready-' + process.pid, '');
      while (!existsSync(process.argv[1] + '/go')) {}
      Store.open(process.argv[1]).close();
    `;
    const children = Array.from({ length: 4 }, () => {
      const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', script, dir], { stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      return once(child, 'exit').then(([code]) => ({ code: code as number | null, stderr }));
    });
    while (readdirSync(dir).filter((name) => name.startsWith('ready-')).length < 4) await setImmediate();
    writeFileSync(join(dir, 'go'), '');
    expect(await Promise.all(children)).toEqual(Array.from({ length: 4 }, () => ({ code: 0, stderr: '' })));
    const db = new DatabaseSync(path, { readOnly: true });
    expect(userVersion(db)).toBe(4);
    db.close();
    expect(readdirSync(dir).filter((name) => name.endsWith('.bak'))).toEqual(['checker.db.v3.bak']);
  });
});

describe('a second process next to an open store', () => {
  /*
   * SQLite marks a database as in use with file locks, and POSIX drops all of a process's locks on a file as soon
   * as the process closes any descriptor of it. A process that finds the database unused truncates the shared
   * WAL index (`-shm`) when it opens it, and deletes the WAL when it closes it. Both happen under the run that is
   * still writing, so the other process here plants a mark in an unused slot of the index and looks for both.
   */
  const VISITOR = `
    import { closeSync, existsSync, openSync, readSync, writeSync } from 'node:fs';
    import { DatabaseSync } from 'node:sqlite';
    const path = process.argv[1];
    // The index entry of WAL frame 4000: 136 bytes of header, then 4 bytes per frame.
    const slot = 136 + 3999 * 4;
    const mark = Buffer.from('mark');
    const out = openSync(path + '-shm', 'r+');
    writeSync(out, mark, 0, 4, slot);
    closeSync(out);
    const db = new DatabaseSync(path);
    const { n } = db.prepare('SELECT COUNT(*) AS n FROM results').get();
    db.close();
    const found = Buffer.alloc(4);
    if (existsSync(path + '-shm')) {
      const back = openSync(path + '-shm', 'r');
      readSync(back, found, 0, 4, slot);
      closeSync(back);
    }
    console.log(JSON.stringify({ n, indexKept: found.equals(mark), walKept: existsSync(path + '-wal') }));
  `;
  const visit = (path: string): unknown =>
    JSON.parse(execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', VISITOR, path], { encoding: 'utf8' }));

  it.each([
    ['a new database', () => {}],
    ['an existing database', (dir: string) => Store.open(dir).close()],
    ['a database it has just upgraded and backed up', (dir: string) => {
      execFileSync(process.execPath, [fileURLToPath(new URL('./fixtures/v0.1.0/seed-checker-db.mjs', import.meta.url)), join(dir, 'checker.db'), '2']);
      const db = new DatabaseSync(join(dir, 'checker.db'));
      db.exec('DELETE FROM results');
      db.close();
    }],
  ])('sees that the store has %s open, and leaves its files alone', (_name, prepare) => {
    const dir = tempDir();
    prepare(dir);
    const store = openIn(dir);
    store.saveResults('telegram', new Map([['+84901234567', 'yes']]), 1);
    expect(visit(join(dir, 'checker.db'))).toEqual({ n: 1, indexKept: true, walKept: true });
    store.saveResults('telegram', new Map([['+84901234568', 'yes']]), 2);
    expect(visit(join(dir, 'checker.db'))).toEqual({ n: 2, indexKept: true, walKept: true });
  });

  it('still sees it after the same process opened and closed the database once more', () => {
    const dir = tempDir();
    const store = openIn(dir);
    store.saveResults('telegram', new Map([['+84901234567', 'yes']]), 1);
    Store.open(dir).close();
    expect(visit(join(dir, 'checker.db'))).toEqual({ n: 1, indexKept: true, walKept: true });
    // With the WAL deleted under it, this answer would be written to a file that no longer has a name.
    store.saveResults('telegram', new Map([['+84901234568', 'yes']]), 2);
    expect(visit(join(dir, 'checker.db'))).toEqual({ n: 2, indexKept: true, walKept: true });
  });
});

describe('damaged databases', () => {
  function seeded(): { dir: string; path: string } {
    const dir = tempDir();
    const store = Store.open(dir);
    for (let i = 0; i < 3000; i += 1) store.saveResults('telegram', new Map([[`+84900${String(i).padStart(6, '0')}`, 'yes']]), i);
    store.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    store.close();
    return { dir, path: join(dir, 'checker.db') };
  }

  it.each([
    ['text file', (path: string) => writeFileSync(path, 'this is not a database. '.repeat(200), { mode: 0o600 })],
    ['overwritten header', (path: string) => {
      const bytes = readFileSync(path);
      bytes.fill(0xaa, 0, 100);
      writeFileSync(path, bytes);
    }],
    ['truncated mid-file', (path: string) => truncateSync(path, 5000)],
    ['zeroed pages after the first', (path: string) => {
      const bytes = readFileSync(path);
      bytes.fill(0, 8192, Math.min(bytes.length, 65_536));
      writeFileSync(path, bytes);
    }],
  ])('%s: fails with the file named, leaves it byte-identical and allows a fresh start after moving it aside', (_name, damage) => {
    const { dir, path } = seeded();
    damage(path);
    const before = readFileSync(path);
    let failure = '';
    try {
      const store = Store.open(dir);
      // SQLite may open a file whose damage is in later pages; the first full read must then fail loudly.
      try {
        store.allResults('telegram');
        const check = store.db.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[];
        expect(check.map((row) => row.integrity_check)).not.toEqual(['ok']);
        failure = 'detected by integrity_check';
      } catch (error) {
        failure = (error as Error).message;
      } finally {
        store.close();
      }
    } catch (error) {
      failure = (error as Error).message;
    }
    expect(failure).not.toBe('');
    if (!failure.startsWith('detected') && !/malformed|disk image/.test(failure)) expect(failure).toContain(path);
    if (failure.includes('Cannot open')) {
      expect(failure).toMatch(/left untouched/);
      expect(readFileSync(path).equals(before)).toBe(true);
    }
    // Operator recovery: move the damaged file away and start again.
    renameSync(path, `${path}.damaged`);
    for (const sidecar of ['-wal', '-shm']) rmSync(path + sidecar, { force: true });
    const fresh = openIn(dir);
    expect(fresh.allResults('telegram').size).toBe(0);
    expect(readdirSync(dir)).toContain('checker.db.damaged');
  });
});

describe('filesystem permissions', () => {
  it.skipIf(process.getuid === undefined)('refuses a data folder that belongs to another user, and leaves it as it is', () => {
    const dir = tempDir();
    chmodSync(dir, 0o755);
    const uid = vi.spyOn(process, 'getuid').mockReturnValue(statSync(dir).uid + 1);
    try {
      expect(() => Store.open(dir)).toThrow(/is owned by uid \d+, not by the current user/);
    } finally {
      uid.mockRestore();
    }
    expect(mode(dir)).toBe(0o755);
    expect(readdirSync(dir)).toEqual([]);
  });

  it('repairs loose modes on the directory, the database and its WAL/SHM files', () => {
    const dir = tempDir();
    const first = Store.open(dir);
    first.saveResults('telegram', new Map([['+84901234567', 'yes']]), 1);
    first.close();
    const path = join(dir, 'checker.db');
    chmodSync(dir, 0o777);
    chmodSync(path, 0o666);
    for (const sidecar of ['-wal', '-shm']) {
      const side = path + sidecar;
      if (!existsSync(side)) closeSync(openSync(side, 'w', 0o644));
      chmodSync(side, 0o644);
    }
    const store = openIn(dir);
    expect(store.getResult('+84901234567', 'telegram')?.status).toBe('yes');
    expect(mode(dir)).toBe(0o700);
    expect(mode(path)).toBe(0o600);
    for (const sidecar of ['-wal', '-shm']) if (existsSync(path + sidecar)) expect(mode(path + sidecar)).toBe(0o600);
  });

  it.runIf(NOT_ROOT)('a data directory that cannot be created fails with the OS reason', () => {
    const parent = tempDir();
    chmodSync(parent, 0o500);
    expect(() => Store.open(join(parent, 'data'))).toThrow(/EACCES/);
  });

  it('refuses a data directory that is a file or a database path that is a directory', () => {
    const base = tempDir();
    writeFileSync(join(base, 'afile'), 'x');
    expect(() => Store.open(join(base, 'afile'))).toThrow(/not a directory/);
    mkdirSync(join(base, 'dd', 'checker.db'), { recursive: true, mode: 0o700 });
    expect(() => Store.open(join(base, 'dd'))).toThrow(/not a regular file/);
  });
});

describe('disk full', () => {
  function fill(store: Store, prefix: string): number {
    let written = 0;
    for (let i = 0; i < 100_000; i += 1) {
      store.saveResults('telegram', new Map([[`${prefix}${i}`, 'yes']]), 1);
      written += 1;
    }
    return written;
  }

  it('reports the real error, rolls back cleanly, keeps earlier data and recovers when space returns', () => {
    const store = openIn(tempDir());
    store.saveResults('telegram', new Map([['+84900000001', 'yes']]), 1);
    store.db.exec('PRAGMA max_page_count = 8');
    let written = 0;
    expect(() => {
      written = fill(store, '+8491');
    }).toThrow(/database or disk is full/);
    // The error that explains the problem is not replaced by "cannot rollback".
    expect(() => store.saveResults('telegram', new Map([['+84900000002', 'yes']]), 2)).toThrow(/full/);
    const integrity = store.db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
    expect(integrity.integrity_check).toBe('ok');
    expect(store.getResult('+84900000001', 'telegram')?.status).toBe('yes');

    // A multi-statement transaction that hits the limit leaves none of its rows behind.
    const before = store.allResults('telegram').size;
    expect(() =>
      store.transaction(() => {
        store.saveAccount({ app: 'telegram', name: 'a', cooldownUntil: 0, disabledReason: null, day: '2026-10-08', usedToday: 1, nextAllowedAt: 0, lastBatchMs: null, avgBatchMs: null, batchesDone: 0 });
        fill(store, '+8492');
      }),
    ).toThrow(/full/);
    expect(store.allResults('telegram').size).toBe(before);
    expect(store.getAccount('telegram', 'a').day).toBe('');

    // Space returns: everything works again, including nested transactions.
    store.db.exec('PRAGMA max_page_count = 1000000');
    store.transaction(() => {
      store.saveResults('telegram', new Map([['+84900000003', 'not_found']]), 3);
      store.transaction(() => store.saveResults('telegram', new Map([['+84900000004', 'yes']]), 4));
    });
    expect(store.getResult('+84900000003', 'telegram')?.status).toBe('not_found');
    expect(store.getResult('+84900000004', 'telegram')?.status).toBe('yes');
    expect(written).toBe(0);
  });
});

describe('transactions', () => {
  it('is all-or-nothing, re-entrant, and usable after a failure', () => {
    const store = openIn(tempDir());
    expect(() =>
      store.transaction(() => {
        store.saveResults('zalo', new Map([['+84900000001', 'yes']]), 1);
        store.transaction(() => store.saveResults('zalo', new Map([['+84900000002', 'yes']]), 1));
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(store.allResults('zalo').size).toBe(0);
    // An error from a nested call propagates and rolls the outer transaction back.
    expect(() =>
      store.transaction(() => {
        store.saveResults('zalo', new Map([['+84900000003', 'yes']]), 1);
        store.transaction(() => {
          throw new Error('nested');
        });
      }),
    ).toThrow('nested');
    expect(store.allResults('zalo').size).toBe(0);
    expect(store.transaction(() => 42)).toBe(42);
    expect(store.db.isTransaction).toBe(false);
  });

  it('fails fast and recoverably when another connection holds the write lock', () => {
    const dir = tempDir();
    const store = openIn(dir);
    store.db.exec('PRAGMA busy_timeout = 50');
    const other = new DatabaseSync(join(dir, 'checker.db'));
    other.exec('PRAGMA busy_timeout = 50; BEGIN IMMEDIATE');
    expect(() => store.saveResults('line', new Map([['+84900000001', 'yes']]), 1)).toThrow(/locked|busy/);
    expect(store.db.isTransaction).toBe(false);
    other.exec('ROLLBACK');
    other.close();
    store.saveResults('line', new Map([['+84900000001', 'yes']]), 1);
    expect(store.getResult('+84900000001', 'line')?.status).toBe('yes');
  });

  it('keeps readers consistent while another connection writes (WAL)', () => {
    const dir = tempDir();
    const writer = openIn(dir);
    writer.saveResults('line', new Map([['+84900000001', 'yes']]), 1);
    const reader = new DatabaseSync(join(dir, 'checker.db'), { readOnly: true });
    writer.db.exec("BEGIN IMMEDIATE; INSERT INTO results (e164, app, status, checked_at) VALUES ('+84900000002', 'line', 'yes', 2)");
    expect((reader.prepare('SELECT COUNT(*) AS n FROM results').get() as { n: number }).n).toBe(1);
    writer.db.exec('COMMIT');
    expect((reader.prepare('SELECT COUNT(*) AS n FROM results').get() as { n: number }).n).toBe(2);
    reader.close();
  });
});

describe('saveResults model check', () => {
  /** The rule in plain words: a definitive answer always replaces; unknown only replaces unknown. */
  it('matches a reference model over 6000 random operations', () => {
    const store = openIn(tempDir());
    const prng = new Prng(99);
    const model = new Map<string, { status: CheckStatus; at: number }>();
    const apps: App[] = ['telegram', 'zalo'];
    const numbers = Array.from({ length: 40 }, (_, i) => `+8490${String(i).padStart(7, '0')}`);
    let clock = 0;
    for (let i = 0; i < 6000; i += 1) {
      const app = prng.pick(apps);
      const batch = new Map<string, CheckStatus>();
      for (let k = prng.range(1, 5); k > 0; k -= 1) batch.set(prng.pick(numbers), prng.pick(['yes', 'not_found', 'unknown'] as const));
      clock += prng.range(0, 3);
      store.saveResults(app, batch, clock);
      for (const [e164, status] of batch) {
        const key = `${app}|${e164}`;
        const current = model.get(key);
        if (current === undefined || status !== 'unknown' || current.status === 'unknown') model.set(key, { status, at: clock });
      }
    }
    for (const app of apps) {
      const stored = store.allResults(app);
      for (const e164 of numbers) {
        const expected = model.get(`${app}|${e164}`);
        expect(stored.get(e164), `${app} ${e164}`).toEqual(expected === undefined ? undefined : { status: expected.status, checkedAt: expected.at });
      }
    }
  });

  it('treats hostile strings as data, never as SQL', () => {
    const store = openIn(tempDir());
    const names = ["'; DROP TABLE results; --", 'a"b', 'ünï©ode 😀', "robert'); DROP TABLE accounts;--", ''];
    for (const name of names) {
      store.saveAccount({ app: 'viber', name, cooldownUntil: 1, disabledReason: name, day: '2026-10-08', usedToday: 2, nextAllowedAt: 3, lastBatchMs: null, avgBatchMs: null, batchesDone: 0 });
      store.saveResults('viber', new Map([[name, 'yes']]), 5);
      expect(store.getAccount('viber', name)).toMatchObject({ name, disabledReason: name, usedToday: 2 });
      expect(store.getResult(name, 'viber')?.status).toBe('yes');
    }
    expect(store.db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'results'").get()).toEqual({ n: 1 });
  });

  it('round-trips the largest exact integers', () => {
    const store = openIn(tempDir());
    const big = Number.MAX_SAFE_INTEGER;
    store.saveAccount({ app: 'line', name: 'a', cooldownUntil: big, disabledReason: null, day: 'x', usedToday: big, nextAllowedAt: big, lastBatchMs: null, avgBatchMs: null, batchesDone: 0 });
    expect(store.getAccount('line', 'a')).toMatchObject({ cooldownUntil: big, usedToday: big, nextAllowedAt: big });
    store.saveResults('line', new Map([['+1', 'yes']]), big);
    expect(store.getResult('+1', 'line')?.checkedAt).toBe(big);
  });
});

describe('failed checks', () => {
  it('counts repeated failures per app and clears them when the number is answered, even with unknown', () => {
    const store = openIn(tempDir());
    store.recordFailedChecks('zalo', ['+84900000001', '+84900000002'], 10);
    store.recordFailedChecks('zalo', ['+84900000001'], 20);
    store.recordFailedChecks('line', ['+84900000001'], 30);
    expect([...store.failedChecks('zalo')]).toEqual(expect.arrayContaining([['+84900000001', 2], ['+84900000002', 1]]));
    expect(store.failedChecks('line').get('+84900000001')).toBe(1);
    store.saveResults('zalo', new Map([['+84900000001', 'unknown']]), 40);
    expect(store.failedChecks('zalo').has('+84900000001')).toBe(false);
    expect(store.failedChecks('zalo').get('+84900000002')).toBe(1);
    expect(store.failedChecks('line').get('+84900000001')).toBe(1);
    store.recordFailedChecks('zalo', [], 50);
  });

  it('backs up and restores as a plain file copy (WAL checkpointed)', () => {
    const dir = tempDir();
    const store = openIn(dir);
    store.saveResults('telegram', new Map([['+84900000001', 'yes']]), 1);
    store.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    const copyDir = join(tempDir(), 'copy');
    mkdirSync(copyDir, { mode: 0o700 });
    copyFileSync(join(dir, 'checker.db'), join(copyDir, 'checker.db'));
    chmodSync(join(copyDir, 'checker.db'), 0o600);
    expect(openIn(copyDir).getResult('+84900000001', 'telegram')?.status).toBe('yes');
  });
});

describe('what is kept about people', () => {
  const NUMBER = '+84901234567';

  it('every table with a phone number is covered by erasing and purging', () => {
    // A table added later with a number in it must be added to PERSON_TABLES too, or erasing would miss it.
    const store = openIn(tempDir());
    const tables = store.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => String(row.name));
    const withNumbers = tables.filter((table) => store.db.prepare(`SELECT name FROM pragma_table_info('${table}')`).all().some((column) => column.name === 'e164'));
    for (const table of withNumbers) {
      const columns = store.db.prepare(`SELECT name, type FROM pragma_table_info('${table}') WHERE "notnull" = 1 AND dflt_value IS NULL`).all();
      const values = columns.map(({ name, type }) => (name === 'e164' ? `'${NUMBER}'` : type === 'TEXT' ? "'x'" : '5'));
      store.db.exec(`INSERT INTO ${table} (${columns.map(({ name }) => String(name)).join(', ')}) VALUES (${values.join(', ')})`);
    }
    const rows = (): number => withNumbers.reduce((sum, table) => sum + Number(store.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n), 0);
    expect(rows()).toBe(withNumbers.length);
    expect(store.deleteTraces({ before: 5 })).toEqual({ people: 0, answers: 0, attempts: 0 });
    expect(rows()).toBe(withNumbers.length);
    expect(store.traces({ before: 6 })).toEqual({ people: 1, answers: 1, attempts: withNumbers.length - 1 });
    store.deleteTraces({ e164: NUMBER });
    expect(rows()).toBe(0);
  });

  it('a deleted row is overwritten in the file, in every store', () => {
    const dir = tempDir();
    const store = openIn(dir);
    store.recordFailedChecks('telegram', [NUMBER], 1);
    store.saveResults('telegram', new Map([['+84912345678', 'yes']]), 1);
    store.deleteTraces({ e164: NUMBER });
    store.close();
    expect(readFileSync(join(dir, 'checker.db')).includes(NUMBER)).toBe(false);
  });
});
