import { closeSync, constants, fchmodSync, fstatSync, mkdirSync, openSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parse } from 'csv-parse/sync';
import { writePrivateFileAtomic } from './private-file.ts';
import { isReportHeader, STATUSES, type AppTotals, type ReportRow, type ReportSummary } from './report.ts';
import { safeStat } from './safe-stat.ts';
import { APPS, type App, type Status } from './types.ts';

/** The outcome of a run as counts only: enough to draw its summary again, and nothing about any one person. */
export interface RunCounts {
  /** Unique numbers in the input that were valid, and the invalid ones. */
  valid: number;
  invalid: number;
  /** For each app of the run: how many numbers ended with each status. */
  apps: Partial<Record<App, AppTotals>>;
  /** For each app of the run: how many of its yes/not_found answers were older than the max age. */
  stale: Partial<Record<App, number>>;
}

/** What the report file looked like right after the run wrote it; a different size or time means it was changed since. */
export interface ReportStamp {
  size: number;
  mtimeMs: number;
}

/** One remembered check run: where its inputs, report and log are, and its counts; never numbers, names or answers. */
export interface RunEntry {
  /** Epoch milliseconds when the check finished writing its report. */
  at: number;
  /** Absolute path of the input CSV that was checked. */
  csv: string;
  /** Apps the run covered (a report column still exists per unchecked app, as `skipped`). */
  apps: App[];
  /** Rows in the input CSV (invalid numbers included). */
  rows: number;
  /** Absolute path of the report the run wrote; may not exist any more. */
  report: string;
  /** Absolute path of the dashboard run log, or '' when the run had none (it is pruned on its own schedule). */
  log: string;
  /** 1-based position of the phone column in the CSV; absent for runs recorded before 0.4.0. */
  column?: number;
  /** Absent for runs recorded before 0.4.0. */
  counts?: RunCounts;
  /** Absent for runs recorded before 0.4.0, or when the file could not be looked at. */
  reportStamp?: ReportStamp;
}

interface RunFile {
  runs: RunEntry[];
}

const RUN_LIMIT = 20;
const FILE_NAME = 'runs.json';
/** Open flag that refuses to follow a symlink in the last path component (POSIX only). */
const NOFOLLOW = constants.O_NOFOLLOW ?? 0;

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** Counts of the wrong shape are dropped as a whole (the run then behaves like one from before counts were stored). */
function parseCounts(value: unknown, apps: readonly App[]): RunCounts | undefined {
  const raw = value as Partial<RunCounts> | null | undefined;
  if (raw === null || typeof raw !== 'object' || !isCount(raw.valid) || !isCount(raw.invalid)) return undefined;
  const counts: RunCounts = { valid: raw.valid, invalid: raw.invalid, apps: {}, stale: {} };
  for (const app of apps) {
    const totals = raw.apps?.[app];
    const stale = raw.stale?.[app];
    if (totals === undefined || totals === null || !STATUSES.every((status) => isCount(totals[status])) || !isCount(stale)) return undefined;
    counts.apps[app] = Object.fromEntries(STATUSES.map((status) => [status, totals[status]])) as AppTotals;
    counts.stale[app] = stale;
  }
  return counts;
}

function parseStamp(value: unknown): ReportStamp | undefined {
  const raw = value as Partial<ReportStamp> | null | undefined;
  if (raw === null || typeof raw !== 'object' || !isCount(raw.size) || !isCount(raw.mtimeMs)) return undefined;
  return { size: raw.size, mtimeMs: raw.mtimeMs };
}

/** A stored run is kept only when every field has the right shape; unknown app names are dropped, not the run. */
function parseRun(entry: unknown): RunEntry | undefined {
  if (entry === null || typeof entry !== 'object') return undefined;
  const run = entry as Partial<RunEntry>;
  if (typeof run.at !== 'number' || typeof run.csv !== 'string' || typeof run.rows !== 'number') return undefined;
  if (!Array.isArray(run.apps) || typeof run.report !== 'string' || (run.log !== undefined && typeof run.log !== 'string')) return undefined;
  const apps = run.apps.filter((app): app is App => typeof app === 'string' && (APPS as readonly string[]).includes(app));
  const counts = parseCounts(run.counts, apps);
  const reportStamp = parseStamp(run.reportStamp);
  return {
    at: run.at,
    csv: run.csv,
    apps,
    rows: run.rows,
    report: run.report,
    log: run.log ?? '',
    ...(isCount(run.column) ? { column: run.column } : {}),
    ...(counts === undefined ? {} : { counts }),
    ...(reportStamp === undefined ? {} : { reportStamp }),
  };
}

/** The counts of `summary` that a run remembers, for the apps it covered. */
export function countsOf(summary: ReportSummary, apps: readonly App[]): RunCounts {
  return {
    valid: summary.valid,
    invalid: summary.invalid,
    apps: Object.fromEntries(apps.map((app) => [app, summary.perApp[app]])),
    stale: Object.fromEntries(apps.map((app) => [app, summary.stale[app]])),
  };
}

/** Remembered counts as a summary `formatSummary` can draw. Countries are not remembered, so it has no country table. */
export function summaryOf(counts: RunCounts): ReportSummary {
  const none = (): AppTotals => ({ yes: 0, not_found: 0, unknown: 0, skipped: 0, invalid: 0 });
  return {
    rows: counts.valid + counts.invalid,
    valid: counts.valid,
    invalid: counts.invalid,
    perApp: Object.fromEntries(APPS.map((app) => [app, counts.apps[app] ?? none()])) as Record<App, AppTotals>,
    stale: Object.fromEntries(APPS.map((app) => [app, counts.stale[app] ?? 0])) as Record<App, number>,
    yesByCountry: new Map(),
  };
}

/** Size and time of the report file as it is now; `undefined` when it cannot be looked at. */
export function stampOf(report: string): ReportStamp | undefined {
  const stat = safeStat(report);
  return stat === undefined ? undefined : { size: stat.size, mtimeMs: stat.mtimeMs };
}

function parseRuns(text: string): RunFile | undefined {
  try {
    const raw = JSON.parse(text) as Partial<RunFile>;
    const runs = (raw.runs ?? []).map(parseRun).filter((run): run is RunEntry => run !== undefined).slice(0, RUN_LIMIT);
    return { runs };
  } catch {
    return undefined;
  }
}

/**
 * The last checks run, kept in a private (600) JSON file inside the data directory: paths, counts and
 * timestamps only, never numbers, names or single answers. Every method is safe on a read-only or corrupt file — listing is
 * empty, recording silently stops — so the menu never breaks over it. `null` is returned only when even
 * the directory cannot be prepared.
 */
export function openRunHistory(dataDir: string): RunHistory | null {
  const dir = resolve(dataDir);
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const fd = openSync(dir, constants.O_RDONLY | (constants.O_DIRECTORY ?? 0) | NOFOLLOW);
    try {
      const stat = fstatSync(fd);
      if (!stat.isDirectory() || (stat.mode & 0o777) !== 0o700) fchmodSync(fd, 0o700);
    } finally {
      closeSync(fd);
    }
    return new RunHistory(dir);
  } catch {
    return null;
  }
}

export class RunHistory {
  private readonly file: string;

  /** `dir` must already be a private directory (the data directory or the app home). */
  constructor(dir: string) {
    this.file = join(dir, FILE_NAME);
  }

  private read(): RunFile {
    let text = '';
    try {
      text = readFileSync(this.file, 'utf8');
    } catch {
      // Missing or unreadable file: nothing remembered yet.
    }
    return text === '' ? { runs: [] } : (parseRuns(text) ?? { runs: [] });
  }

  /**
   * Atomic mode-600 write: a private temp file beside `runs.json` is synced and renamed over it, so a
   * crash mid-write leaves the old list whole instead of a truncated file.
   */
  private write(state: RunFile): void {
    try {
      writePrivateFileAtomic(this.file, `${JSON.stringify(state)}\n`);
    } catch {
      // Nothing writable here: remembering is best-effort.
    }
  }

  /** The remembered runs, newest first (missing report or log files are kept — the list marks them). Always re-read: a check from this same session may have appended a run through its own store. */
  list(): RunEntry[] {
    return this.read().runs;
  }

  /** Remember a run (newest first, capped at twenty); a no-op when the file cannot be written. */
  add(run: RunEntry): void {
    const entry: RunEntry = {
      ...run,
      csv: resolve(run.csv),
      report: resolve(run.report),
      log: run.log === '' ? '' : resolve(run.log),
    };
    this.write({ runs: [entry, ...this.read().runs].slice(0, RUN_LIMIT) });
  }
}

/**
 * Re-read a report CSV this tool wrote, in the current or any released layout, and rebuild its rows for
 * {@link summarize}: statuses come from the per-app columns (an app the layout did not have yet was not
 * checked, so it is `skipped`), staleness from the `_stale` columns (the oldest layout has none, so a
 * rebuilt row simply reports nothing stale). Any other header — a foreign file, a truncated first line —
 * throws, so the caller can say the report is gone.
 */
export function readReportRows(path: string): ReportRow[] {
  const records = parse(readFileSync(path, 'utf8'), { bom: true, skip_empty_lines: true, relax_column_count: true }) as string[][];
  const header = records[0] ?? [];
  if (!isReportHeader(header.join(','))) throw new Error('not a report written by this tool');
  const position = new Map(header.map((name, index) => [name, index]));
  return records.slice(1).map((record): ReportRow => {
    /** The cell under `name`; `undefined` when the layout has no such column. */
    const cellOf = (name: string): string | undefined => {
      const index = position.get(name);
      return index === undefined ? undefined : (record[index] ?? '');
    };
    const e164 = cellOf('e164') ?? '';
    const statuses = {} as Record<App, Status>;
    const observations: Partial<Record<App, { checkedAt: number; stale: boolean }>> = {};
    for (const app of APPS) {
      const cell = cellOf(app) ?? (e164 === '' ? 'invalid' : 'skipped');
      statuses[app] = (STATUSES as readonly string[]).includes(cell) ? (cell as Status) : 'unknown';
      const checkedAt = Date.parse(cellOf(`${app}_checked_at`) ?? '');
      if (!Number.isNaN(checkedAt)) observations[app] = { checkedAt, stale: cellOf(`${app}_stale`) === 'yes' };
    }
    const lastCheckedAt = Date.parse(cellOf('last_checked_at') ?? '');
    return {
      input: cellOf('input') ?? '',
      e164,
      country: e164 === '' ? '' : (cellOf('country') ?? ''),
      statuses,
      observations,
      lastCheckedAt: Number.isNaN(lastCheckedAt) ? undefined : lastCheckedAt,
    };
  });
}
