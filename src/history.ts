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

/**
 * How to read the phone list of a run again. Positions and titles only; a title that could be customer data is absent, and so
 * is its mark (see `markOf` in job.ts) when it could be a phone number.
 */
export interface RunInput {
  format: 'csv' | 'xlsx';
  size: number;
  mtimeMs: number;
  /** Number of columns. */
  width: number;
  /** Name of the sheet, or its 1-based position when the name could be customer data. */
  sheet?: string;
  sheetMark?: string;
  /** 1-based, like `consentColumn`. */
  column: number;
  columnTitle?: string;
  titleMark?: string;
  consentColumn?: number;
  consentTitle?: string;
  consentMark?: string;
  /** Marks of the unclear answers the user counted as a yes; present, maybe empty, when there were any. */
  consentYesMarks?: string[];
}

/** How far a job is on one app: `needed` numbers to ask about, `tried` of them asked at least once (or answered before). */
export interface AppProgress {
  needed: number;
  tried: number;
  yes: number;
  notFound: number;
  unknown: number;
}

/** `running` is written when a run starts and stays when it ends without a word (see `isRunning` in job.ts). */
export type RunState = 'running' | 'stopped' | 'finished';

/** One remembered check run: where its inputs, report and log are, and its counts; never numbers, names or answers. */
export interface RunEntry {
  /** Epoch milliseconds when the check finished writing its report; while it runs, when it started. */
  at: number;
  /** Absolute path of the phone list that was checked: a CSV or a workbook. */
  csv: string;
  /** Apps the run covered (a report column still exists per unchecked app, as `skipped`). */
  apps: App[];
  /** Rows in the phone list (invalid numbers included). */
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
  /** The same for every run that continues one job, and so is `startedAt`. The fields from here on are absent for runs recorded before 0.4.0. */
  id?: string;
  /** Epoch milliseconds when the first run of the job started. */
  startedAt?: number;
  state?: RunState;
  /** Process that works on it, while `state` is `running`. */
  pid?: number;
  input?: RunInput;
  progress?: Partial<Record<App, AppProgress>>;
}

/**
 * A result file this program wrote: by a check, beside one, or by a rebuild. It proves that a file may be replaced (same
 * list, nobody changed it since), and lets an erasure name every file that can hold a number. It is never a reason to
 * delete one.
 */
export interface OutputEntry extends ReportStamp {
  /** Absolute. */
  path: string;
  at: number;
  /** Absolute path of the phone list it was made from, with the 1-based positions of the phone column and the sheet. */
  csv: string;
  column: number;
  sheet?: number;
}

interface RunFile {
  runs: RunEntry[];
  outputs: OutputEntry[];
}

const RUN_LIMIT = 20;
/** More than the runs: a result stays where it is long after its run left the list. */
const OUTPUT_LIMIT = 500;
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

const RUN_STATES: readonly unknown[] = ['running', 'stopped', 'finished'] satisfies RunState[];
const isText = (value: unknown): value is string => typeof value === 'string';

function parseInput(value: unknown): RunInput | undefined {
  const raw = value as Partial<RunInput> | null | undefined;
  if (raw === null || typeof raw !== 'object' || (raw.format !== 'csv' && raw.format !== 'xlsx')) return undefined;
  const { format, size, mtimeMs, width, column, sheet, sheetMark, columnTitle, titleMark, consentColumn, consentTitle, consentMark, consentYesMarks } = raw;
  if (!isCount(size) || !isCount(mtimeMs) || !isCount(width) || !isCount(column)) return undefined;
  return {
    format,
    size,
    mtimeMs,
    width,
    column,
    ...(isText(sheet) ? { sheet } : {}),
    ...(isText(sheetMark) ? { sheetMark } : {}),
    ...(isText(columnTitle) ? { columnTitle } : {}),
    ...(isText(titleMark) ? { titleMark } : {}),
    ...(isCount(consentColumn) ? { consentColumn } : {}),
    ...(isText(consentTitle) ? { consentTitle } : {}),
    ...(isText(consentMark) ? { consentMark } : {}),
    ...(Array.isArray(consentYesMarks) ? { consentYesMarks: consentYesMarks.filter(isText) } : {}),
  };
}

function parseProgress(value: unknown, apps: readonly App[]): Partial<Record<App, AppProgress>> | undefined {
  if (value === null || typeof value !== 'object') return undefined;
  const progress: Partial<Record<App, AppProgress>> = {};
  for (const app of apps) {
    const raw = (value as Partial<Record<App, Partial<AppProgress> | null>>)[app];
    if (raw === undefined || raw === null) return undefined;
    const { needed, tried, yes, notFound, unknown } = raw;
    if (!isCount(needed) || !isCount(tried) || !isCount(yes) || !isCount(notFound) || !isCount(unknown)) return undefined;
    progress[app] = { needed, tried, yes, notFound, unknown };
  }
  return progress;
}

/**
 * What a job needs to be continued. All or nothing: a run without one of these (written by 0.3.0, or damaged) stays in the
 * list and cannot be continued.
 */
function parseJob(run: Partial<RunEntry>): Pick<RunEntry, 'id' | 'startedAt' | 'state' | 'pid' | 'input'> {
  const input = parseInput(run.input);
  if (!isText(run.id) || !isCount(run.startedAt) || !RUN_STATES.includes(run.state) || input === undefined) return {};
  return { id: run.id, startedAt: run.startedAt, state: run.state as RunState, input, ...(isCount(run.pid) ? { pid: run.pid } : {}) };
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
  const progress = parseProgress(run.progress, apps);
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
    ...parseJob(run),
    ...(progress === undefined ? {} : { progress }),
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

function parseOutput(value: unknown): OutputEntry | undefined {
  const raw = value as Partial<OutputEntry> | null | undefined;
  const stamp = parseStamp(raw);
  if (raw === null || raw === undefined || stamp === undefined) return undefined;
  const { path, at, csv, column, sheet } = raw;
  if (!isText(path) || !isCount(at) || !isText(csv) || !isCount(column)) return undefined;
  return { path, at, csv, column, ...(isCount(sheet) ? { sheet } : {}), ...stamp };
}

function parseRuns(text: string): RunFile | undefined {
  try {
    const raw = JSON.parse(text) as Partial<RunFile>;
    const runs = (raw.runs ?? []).map(parseRun).filter((run): run is RunEntry => run !== undefined).slice(0, RUN_LIMIT);
    const outputs = (Array.isArray(raw.outputs) ? raw.outputs : []).map(parseOutput).filter((output): output is OutputEntry => output !== undefined);
    return { runs, outputs };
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
    return (text === '' ? undefined : parseRuns(text)) ?? { runs: [], outputs: [] };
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

  /** The result files this program wrote, newest first. */
  outputs(): OutputEntry[] {
    return this.read().outputs;
  }

  /** Remember a result file as it is right after it was written. */
  wrote({ path, ...source }: Omit<OutputEntry, keyof ReportStamp>): void {
    const stamp = stampOf(path);
    if (stamp === undefined) return;
    const { runs, outputs } = this.read();
    const entry = { path: resolve(path), ...source, csv: resolve(source.csv), ...stamp };
    this.write({ runs, outputs: [entry, ...outputs.filter((other) => other.path !== entry.path)].slice(0, OUTPUT_LIMIT) });
  }

  /**
   * Remember a run (newest first, capped at twenty); a no-op when the file cannot be written. A run with the `id` of an
   * earlier one takes its place: it says how the job stands now.
   */
  add(run: RunEntry): void {
    const entry: RunEntry = {
      ...run,
      csv: resolve(run.csv),
      report: resolve(run.report),
      log: run.log === '' ? '' : resolve(run.log),
    };
    const { runs, outputs } = this.read();
    const others = runs.filter((other) => other.id === undefined || other.id !== entry.id);
    this.write({ runs: [entry, ...others].slice(0, RUN_LIMIT), outputs });
  }

  /** The user gives this job up: it is not offered again, and keeps its place among the runs. */
  finish(id: string): void {
    const { runs, outputs } = this.read();
    this.write({ runs: runs.map((run) => (run.id === id ? { ...run, state: 'finished' } : run)), outputs });
  }
}

/** The times in a report, as `toISOString` writes them. */
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/**
 * Whether a report CSV still is as some release of this tool writes it: no byte order mark or line ends of a spreadsheet
 * program, no other column, and no cell that says something else. For results that no record vouches for.
 */
export function isUnchangedReport(path: string): boolean {
  const text = readFileSync(path, 'utf8');
  if (text.startsWith('\uFEFF') || /^[^\n]*\r\n/.test(text)) return false;
  const [header = [], ...records] = parse(text, { skip_empty_lines: false, relax_column_count: true }) as string[][];
  if (!isReportHeader(header.join(','))) return false;
  const allowed = (name: string, cell: string): boolean => {
    if (name === 'input') return true;
    if (name === 'e164') return cell === '' || /^\+\d+$/.test(cell);
    if (name === 'country') return /^(?:[A-Z]{2})?$/.test(cell);
    if (name.endsWith('_at')) return cell === '' || ISO_TIME.test(cell);
    if (name.endsWith('_stale')) return ['', 'yes', 'no'].includes(cell);
    return (STATUSES as readonly string[]).includes(cell);
  };
  return records.every((record) => record.length === header.length && record.every((cell, column) => allowed(header[column] ?? '', cell)));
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
