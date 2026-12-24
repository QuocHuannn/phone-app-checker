import { lstatSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import type { ParsedInput } from './csv.ts';
import { isUnchangedReport, openRunHistory, readReportRows, stampOf } from './history.ts';
import { translate, type Lang } from './i18n/index.ts';
import { readPhoneFile } from './input.ts';
import { inputState } from './job.ts';
import { assertWritableFolder } from './platform.ts';
import { isOpenInSpreadsheet } from './replace-file.ts';
import { checkReportFolder, checkReportTarget, freeSibling, isPriorReport, isWorkbookPath, neutralizeFormula, ReportTargetError, type ReportTargetProblem } from './report.ts';
import { workbookOrigin } from './xlsx-read.ts';

/**
 * What stands where a result is to go.
 * - `new`: nothing.
 * - `update`: an earlier result of the same list that nobody changed; replacing it loses nothing.
 * - `other_list`: a result of another list, or with numbers this list does not have.
 * - `edited`: a result somebody saved again in another program; it may hold their notes.
 * - `foreign`: any other file, or a link.
 * - `blocked`: no result can be written there; `problem` says why.
 */
export type TargetState = 'new' | 'update' | 'other_list' | 'edited' | 'foreign' | 'blocked';

export interface TargetFacts {
  /** Absolute path. */
  path: string;
  state: TargetState;
  /** Only when `blocked`; `unusable` when the path itself is refused by the system. */
  problem?: ReportTargetProblem | 'unusable';
  /** A spreadsheet program has the file open now. Unless it is closed by the end of the check, the result goes to `free`. */
  isOpen: boolean;
  /** A name beside it that is not taken. */
  free: string;
}

/** `customers-result.xlsx`, in the language of the user. */
export function resultName(list: string, lang: Lang): string {
  return `${basename(list, extname(list))}-${translate(lang, 'resultSuffix')}.xlsx`;
}

/** Where the result of `list` goes unless the user says otherwise: beside it, or in `cwd` when that folder cannot be written. */
export function proposeResult(list: string, lang: Lang, cwd: string): string {
  const folder = dirname(list);
  try {
    assertWritableFolder(folder);
    return join(folder, resultName(list, lang));
  } catch {
    return join(cwd, resultName(list, lang));
  }
}

export interface ResultList {
  /** Absolute path of the phone list. */
  path: string;
  input: ParsedInput;
  dataDir: string;
  defaultRegion: string;
}

type SourceList = Pick<ResultList, 'path' | 'input' | 'dataDir'>;

/**
 * What an earlier result at `path` (`isPriorReport`) is to somebody who checks `list` again. `update` only when it is proven
 * that this program made it from the same file, sheet and column and that nobody changed it since; only then may it be
 * replaced without a question. The proof is the record in `runs.json`. A CSV of an older version has none: it must be of a
 * run of this list, or have no other numbers than the list, and be exactly as that version wrote it.
 */
export function earlierResult(path: string, { path: list, input, dataDir }: SourceList): 'update' | 'other_list' | 'edited' {
  const history = openRunHistory(dataDir);
  const output = history?.outputs().find((entry) => entry.path === path);
  const isCsv = !isWorkbookPath(path);
  if (output !== undefined) {
    const now = stampOf(path);
    // A workbook tells by itself that another program saved it (see `workbookOrigin`).
    if (isCsv && (now?.size !== output.size || now.mtimeMs !== output.mtimeMs)) return 'edited';
    return output.csv === resolve(list) && output.column === input.columnNumber && output.sheet === input.sheet?.index ? 'update' : 'other_list';
  }
  const run = history?.list().find((entry) => entry.report === path);
  try {
    if (isCsv && !isUnchangedReport(path)) return 'edited';
    if (run !== undefined) return run.csv === resolve(list) && (run.column === undefined || run.column === input.columnNumber) ? 'update' : 'other_list';
    if (!isCsv) return 'update';
    const numbers = new Set(input.entries.map((entry) => entry.phone?.e164));
    const invalid = new Set(input.entries.flatMap((entry) => (entry.phone === null ? [neutralizeFormula(entry.input)] : [])));
    return readReportRows(path).every((row) => (row.e164 === '' ? invalid.has(row.input) : numbers.has(row.e164))) ? 'update' : 'other_list';
  } catch {
    return 'edited';
  }
}

/**
 * Where a result goes that nobody can be asked about: `path` when that loses nothing, else the first name beside it that is
 * free or has an earlier result of the same list. A file that is no result of ours is not judged here: `checkReportTarget`
 * refuses it.
 */
export function placeResult(path: string, list: SourceList): string {
  const dest = resolve(path);
  if (!isPriorReport(dest) || earlierResult(dest, list) === 'update') return path;
  const extension = extname(dest);
  const stem = dest.slice(0, dest.length - extension.length);
  for (let n = 2; ; n += 1) {
    const candidate = `${stem}-${n}${extension}`;
    if (lstatSync(candidate, { throwIfNoEntry: false }) === undefined || (isPriorReport(candidate) && earlierResult(candidate, list) === 'update')) return candidate;
  }
}

/**
 * Whether the result at `out` can be replaced without losing anything: it was made from this file and column, and every
 * number in it is still in the list. The name of the file proves nothing: next month's export often has the same one.
 */
async function isResultOf(out: string, { path, input, dataDir, defaultRegion }: ResultList): Promise<boolean> {
  const writer = openRunHistory(dataDir)?.list().find((run) => run.report === out);
  if (writer !== undefined && writer.csv !== path) return false;
  if (writer?.column !== undefined && writer.column !== input.columnNumber) return false;
  if (writer?.input?.sheet !== undefined && writer.input.sheet !== input.sheet?.name && writer.input.sheet !== String(input.sheet?.index)) return false;
  const numbers = new Set(input.entries.map((entry) => entry.phone?.e164));
  try {
    if (!isWorkbookPath(out)) return readReportRows(out).every((row) => row.e164 === '' || numbers.has(row.e164));
    if (writer === undefined) return false;
    if (inputState(writer) === 'same') return true;
    const old = await readPhoneFile(out, { column: String(input.columnNumber), defaultRegion });
    return old.entries.every(({ phone }) => phone === null || numbers.has(phone.e164));
  } catch {
    return false;
  }
}

/** What is at `path` and whether the result of `list` may go there. Only reads. */
export async function describeTarget(path: string, list: ResultList): Promise<TargetFacts> {
  const facts = { path, isOpen: isOpenInSpreadsheet(path), free: freeSibling(path) };
  try {
    checkReportTarget(path, { force: true, protectedFiles: [list.path], protectedDirs: [list.dataDir] });
    checkReportFolder(path);
  } catch (error) {
    return { ...facts, state: 'blocked', problem: error instanceof ReportTargetError ? error.problem : 'unusable' };
  }
  // lstat: a link that leads nowhere is still something in the way.
  if (lstatSync(path, { throwIfNoEntry: false }) === undefined) return { ...facts, state: 'new' };
  if (isPriorReport(path)) {
    const earlier = earlierResult(path, list);
    return { ...facts, state: earlier === 'update' && !(await isResultOf(path, list)) ? 'other_list' : earlier };
  }
  return { ...facts, state: isWorkbookPath(path) && workbookOrigin(path) === 'edited' ? 'edited' : 'foreign' };
}
