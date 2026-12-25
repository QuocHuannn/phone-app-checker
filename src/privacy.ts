import { lstatSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { setImmediate as turn } from 'node:timers/promises';
import { finishAccountRemovals } from './accounts.ts';
import { acquireRunLock, type RunLock } from './lock.ts';
import { NumberTrace } from './number-trace.ts';
import { isSameOrInside } from './paths.ts';
import { writePrivateFileAtomic } from './private-file.ts';
import { isPriorReport, isWorkbookPath } from './report.ts';
import { safeStat } from './safe-stat.ts';
import { databaseTrouble, ensureDataDirectory, Store, upgradeBackups, type DatabaseTrouble, type StoredSelection, type StoredTraces } from './store.ts';
import { APPS, type App, type PhoneNumber } from './types.ts';
import { fileContent, workbookText } from './xlsx-read.ts';

/** What the data folder holds, or what was removed from it. */
export interface Traces extends StoredTraces {
  /** Copies of the database kept by upgrades. They hold everybody, so they always go as a whole. */
  backups: number;
  /** Run logs, and temporary files that a killed command left behind. */
  logs: number;
  /** Entries of the run history (of its results, when only those are left of a run), and of the recent files. */
  runs: number;
  recentFiles: number;
}

/** The parts of a cleaning, in order. */
export type CleaningStep = 'answers' | 'database' | 'backups' | 'logs' | 'history' | 'search';

export interface CleaningOptions {
  /** Called before each part. */
  onStep?: (step: CleaningStep) => void;
  /** Opens the database (default: `Store.open`). */
  openStore?: (dataDir: string) => Store;
}

interface DatabaseCleaning {
  /** Why the database file could not be cleaned after its rows were deleted: copies of them may remain in it. */
  databaseProblem: string | undefined;
  /** The kind of that problem, when it is a known one: `databaseProblem` is SQLite's own English. */
  databaseTrouble?: DatabaseTrouble | undefined;
}

interface Cleaned extends DatabaseCleaning {
  removed: Traces;
}

/** A list or report of the user that the program knows about. */
export interface UserFile {
  path: string;
  /** `undefined`: it cannot be read, is damaged or too large, or is in a form this program does not know. */
  contains: boolean | undefined;
}

export interface EraseOutcome extends Cleaned {
  /** What in the data folder still holds the number; nothing in it after a complete erasure. */
  left: {
    /** Accounts with the number in their login files: the libraries of the apps keep contacts of their own there. */
    accounts: { app: App; name: string }[];
    /** Other files that hold it or could not be read, relative to the data folder. */
    files: string[];
  };
  /** Input files and reports that still exist; they are never changed. */
  userFiles: UserFile[];
}

export interface PurgeOutcome extends Cleaned {
  /** Backups and logs that could not be deleted. */
  notDeleted: string[];
  /** Input files and reports of the forgotten runs that still exist; they are never changed. */
  userFiles: string[];
}

type Entry = Record<string, unknown>;

/** What a cleaning is about. */
interface Target {
  rows: StoredSelection;
  /** Whether a run log or temporary file of the data folder goes. */
  file: (path: string) => boolean;
  /** Whether an entry of the run history or the recent files goes. */
  entry: (entry: Entry) => boolean;
}

const LISTS = [
  { file: 'runs.json', key: 'runs' },
  { file: 'recent-files.json', key: 'files' },
  // The results that were written, also those no run is remembered for any more.
  { file: 'runs.json', key: 'outputs' },
] as const;

const isEntry = (value: unknown): value is Entry => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The file of a remembered list as it was written, so that fields this code does not know survive a change of it. */
function readList(path: string, key: string): { document: Entry; entries: Entry[] } | undefined {
  try {
    const document: unknown = JSON.parse(readFileSync(path, 'utf8'));
    if (!isEntry(document)) return undefined;
    const entries = document[key];
    return { document, entries: Array.isArray(entries) ? entries.filter(isEntry) : [] };
  } catch {
    return undefined; // Missing or damaged: nothing is remembered in it.
  }
}

/** Every text inside a value. */
function texts(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  return typeof value === 'object' && value !== null ? Object.values(value).flatMap(texts) : [];
}

/** The user's own files that these entries name and that still exist. They are only ever read and named. */
function existingFiles(dataDir: string, entries: readonly Entry[]): string[] {
  const named = entries.flatMap(texts).filter((text) => isAbsolute(text) && !isSameOrInside(text, resolve(dataDir)));
  // Earlier runs did not record the CSV that was written beside their workbook.
  const beside = named.filter(isWorkbookPath).map((path) => `${path.slice(0, -'.xlsx'.length)}.csv`).filter(isPriorReport);
  const paths = new Set([...named, ...beside]);
  return [...paths].filter((path) => safeStat(path)?.isFile() === true);
}

function subfolders(dir: string): string[] {
  try {
    return readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => join(dir, entry.name));
  } catch {
    return [];
  }
}

/** Run logs and what killed commands left behind: half-written files and copies of Viber's own database. */
function disposableFiles(dataDir: string, target: Target): string[] {
  const files = readdirSync(dataDir)
    .filter((name) => /^(?:check-.+\.log|\..+\.tmp)$/.test(name))
    .map((name) => join(dataDir, name))
    .filter(target.file);
  // Only a Viber session makes these, and none is open while the run lock is held: they are of no use to anybody.
  const viberCopies = subfolders(join(dataDir, 'sessions', 'viber')).flatMap((account) =>
    subfolders(account).filter((dir) => /[\\/]probe-[^\\/]+$/.test(dir)),
  );
  return [...files, ...viberCopies];
}

function survey(dataDir: string, target: Target, openStore: (dataDir: string) => Store): Traces {
  const store = openStore(dataDir);
  let rows: StoredTraces;
  try {
    rows = store.traces(target.rows);
  } finally {
    store.close();
  }
  const [runs = 0, recentFiles = 0, results = 0] = LISTS.map(({ file, key }) => readList(join(dataDir, file), key)?.entries.filter(target.entry).length ?? 0);
  return { ...rows, backups: upgradeBackups(dataDir).length, logs: disposableFiles(dataDir, target).length, runs: runs || results, recentFiles };
}

function deleteAll(paths: readonly string[], notDeleted: string[]): number {
  let deleted = 0;
  for (const path of paths) {
    try {
      rmSync(path, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
      deleted += 1;
    } catch {
      notDeleted.push(path);
    }
  }
  return deleted;
}

function compact(store: Store, path: string): DatabaseCleaning {
  try {
    return store.compact() ? { databaseProblem: undefined } : { databaseProblem: 'database is locked', databaseTrouble: 'busy' };
  } catch (error) {
    return { databaseProblem: error instanceof Error ? error.message : String(error), databaseTrouble: databaseTrouble(path, error) };
  }
}

/**
 * Remove everything `target` selects from the data folder. Every part can be repeated, so after an interruption the
 * same command finishes the work. The caller holds the run lock.
 */
function clean(dataDir: string, target: Target, { onStep, openStore = Store.open }: CleaningOptions): Cleaned & { notDeleted: string[]; dropped: Entry[] } {
  onStep?.('answers');
  const store = openStore(dataDir);
  let rows: StoredTraces;
  let database: DatabaseCleaning;
  try {
    rows = store.deleteTraces(target.rows);
    onStep?.('database');
    database = compact(store, join(dataDir, 'checker.db'));
  } finally {
    store.close();
  }

  const notDeleted: string[] = [];
  onStep?.('backups');
  const backups = deleteAll(upgradeBackups(dataDir), notDeleted);
  onStep?.('logs');
  finishAccountRemovals(dataDir);
  const logs = deleteAll(disposableFiles(dataDir, target), notDeleted);

  onStep?.('history');
  const dropped = LISTS.map(({ file, key }): Entry[] => {
    const path = join(dataDir, file);
    const list = readList(path, key);
    const gone = list?.entries.filter(target.entry) ?? [];
    if (list === undefined || gone.length === 0) return [];
    writePrivateFileAtomic(path, `${JSON.stringify({ ...list.document, [key]: list.entries.filter((entry) => !gone.includes(entry)) })}\n`);
    return gone;
  });
  const [runs = 0, recentFiles = 0, results = 0] = dropped.map((entries) => entries.length);
  return { removed: { ...rows, backups, logs, runs: runs || results, recentFiles }, ...database, notDeleted, dropped: dropped.flat() };
}

const STOP_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

/** Change the data folder. It takes seconds and must not be left half done, so Ctrl+C does nothing meanwhile. */
function undisturbed<T>(work: () => T): T {
  const ignore = (): void => {};
  for (const signal of STOP_SIGNALS) process.on(signal, ignore);
  try {
    return work();
  } finally {
    for (const signal of STOP_SIGNALS) process.off(signal, ignore);
  }
}

/** Nobody else may use the data folder until the lock is released. */
function lockFolder(dataDir: string): RunLock {
  ensureDataDirectory(dataDir);
  return acquireRunLock(dataDir);
}

function personTarget(phone: PhoneNumber, trace: NumberTrace): Target {
  return {
    rows: { e164: phone.e164 },
    file: (path) => {
      try {
        return trace.inText(path) || trace.inLog(readFileSync(path, 'utf8'));
      } catch {
        return true; // It cannot be read, so it may hold the number, and nobody misses it.
      }
    },
    entry: (entry) => texts(entry).some((text) => trace.inText(text)),
  };
}

function ageTarget(before: number): Target {
  return {
    rows: { before },
    file: (path) => (lstatSync(path, { throwIfNoEntry: false })?.mtimeMs ?? before) < before,
    entry: ({ at }) => typeof at === 'number' && at < before,
  };
}

function searchUserFile(path: string, trace: NumberTrace): UserFile {
  try {
    const content = fileContent(path);
    // In a web page a blank between two digits can be `&nbsp;`: it is not ruled out.
    if (content !== 'workbook') {
      const contains = trace.inTextFile(path);
      return { path, contains: content === 'markup' && contains === false ? undefined : contains };
    }
    let contains: boolean | undefined;
    try {
      contains = trace.inPieces(workbookText(path));
    } catch {
      contains = undefined;
    }
    // The bytes show the names of the parts, notes of the archive and what is not packed.
    return { path, contains: contains === true || trace.inFile(path) || contains };
  } catch {
    return { path, contains: undefined };
  }
}

/** Look for the number in the name and the bytes of everything in the data folder. No database of ours may be open. */
function searchDataFolder(dataDir: string, trace: NumberTrace): EraseOutcome['left'] {
  const accounts = new Map<string, { app: App; name: string }>();
  const files: string[] = [];
  const visit = (parts: readonly string[]): void => {
    for (const entry of readdirSync(join(dataDir, ...parts), { withFileTypes: true })) {
      const path = [...parts, entry.name];
      let holds = trace.inText(entry.name);
      if (!holds && entry.isDirectory()) {
        visit(path);
        continue;
      }
      if (!holds && entry.isFile()) {
        try {
          holds = trace.inFile(join(dataDir, ...path));
        } catch (error) {
          holds = (error as NodeJS.ErrnoException).code !== 'ENOENT';
        }
      }
      if (!holds) continue;
      const app = APPS.find((candidate) => candidate === path[1]);
      const name = path[2];
      if (path[0] === 'sessions' && app !== undefined && name !== undefined) accounts.set(`${app}/${name}`, { app, name });
      else files.push(join(...path));
    }
  };
  visit([]);
  return { accounts: [...accounts.values()], files };
}

/** What is stored about one person. Reads only; the run lock is not needed. */
export function findPerson(dataDir: string, phone: PhoneNumber, openStore = Store.open): Traces {
  return survey(dataDir, personTarget(phone, new NumberTrace(phone)), openStore);
}

/**
 * Erase one person from the data folder, then search it for what is left. Refuses while a check or a login runs.
 * Running it again is safe, also for a number that is not stored any more. Once everything is deleted, Ctrl+C ends the
 * program as usual: the search changes nothing, and it reads files of any size.
 */
export async function erasePerson(dataDir: string, phone: PhoneNumber, options: CleaningOptions = {}): Promise<EraseOutcome> {
  const trace = new NumberTrace(phone);
  const lock = lockFolder(dataDir);
  try {
    // Read first: the entries that name the person's own file are about to go.
    const remembered = LISTS.flatMap(({ file, key }) => readList(join(dataDir, file), key)?.entries ?? []);
    const { removed, databaseProblem, databaseTrouble: trouble } = undisturbed(() => clean(dataDir, personTarget(phone, trace), options));
    options.onStep?.('search');
    const left = searchDataFolder(dataDir, trace);
    const userFiles: UserFile[] = [];
    for (const path of existingFiles(dataDir, remembered)) {
      // The menu gets Ctrl+C as a key, and reads keys only between two turns.
      await turn();
      userFiles.push(searchUserFile(path, trace));
    }
    return { removed, databaseProblem, databaseTrouble: trouble, left, userFiles };
  } finally {
    lock.release();
  }
}

/** Whether the data folder is free of the number. */
export function isErased({ left, databaseProblem }: EraseOutcome): boolean {
  return databaseProblem === undefined && left.accounts.length === 0 && left.files.length === 0;
}

/** What the data folder holds from before `before` (epoch ms). Reads only; the run lock is not needed. */
export function findOlder(dataDir: string, before: number, openStore = Store.open): Traces {
  return survey(dataDir, ageTarget(before), openStore);
}

/** Delete results, run history, recent files and logs from before `before`, and the upgrade backups, which hold old results too. */
export function purgeOlder(dataDir: string, before: number, options: CleaningOptions = {}): PurgeOutcome {
  const lock = lockFolder(dataDir);
  try {
    const { dropped, ...cleaned } = undisturbed(() => clean(dataDir, ageTarget(before), options));
    return { ...cleaned, userFiles: existingFiles(dataDir, dropped) };
  } finally {
    lock.release();
  }
}
