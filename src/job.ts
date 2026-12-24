import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { APP_SCOPE } from './adapters/index.ts';
import { foldAnswer, parseConsentYes, type ConsentFacts } from './consent.ts';
import { safeLabel, type ParsedInput } from './csv.ts';
import { openRunHistory, type AppProgress, type RunEntry, type RunInput } from './history.ts';
import { LOCK_FILE } from './lock.ts';
import { safeStat } from './safe-stat.ts';
import { selectPending } from './scheduler.ts';
import type { Store } from './store.ts';
import type { App, PhoneNumber } from './types.ts';

/*
 * A job is one phone list checked to the end, however many runs that takes: a list longer than the daily limit is checked
 * a part a day, and every run that continues it has the same id and start time in `runs.json`.
 */

/**
 * How old an answer may be for a run of a job that began at `startedAt`. Answers this job fetched stay good until it is
 * done; otherwise a list that needs longer than the max age never ends, because its first answers expire before the last.
 */
export function jobMaxAge(maxAgeMs: number, startedAt: number, now: number): number {
  // One more than the age of the job: an answer is good while it is younger than this.
  return startedAt < now ? Math.max(maxAgeMs, now - startedAt + 1) : maxAgeMs;
}

export interface JobClock {
  startedAt: number;
  /** The max age the user chose; `jobMaxAge` widens it. */
  maxAgeMs: number;
  now: number;
}

/**
 * How far the job is, per app. A number was tried when, since the job started, the app gave an answer for it (unknown is one)
 * or its lookup failed. One that was sent and got no answer because the app limited the account, the program was stopped or
 * the power went was not tried: nobody knows anything about it yet, so the job stays open for it.
 */
export function jobProgress(
  store: Store,
  apps: readonly App[],
  numbers: readonly PhoneNumber[],
  { startedAt, maxAgeMs, now }: JobClock,
): Partial<Record<App, AppProgress>> {
  const progress: Partial<Record<App, AppProgress>> = {};
  for (const app of apps) {
    const asked = numbers.filter((number) => APP_SCOPE[app](number));
    const stored = store.allResults(app);
    const unanswered = store.unansweredSince(app);
    const counts = { yes: 0, not_found: 0, unknown: 0 };
    for (const { e164 } of asked) {
      const status = stored.get(e164)?.status;
      if (status !== undefined) counts[status] += 1;
    }
    const pending = selectPending({ store, numbers: asked, maxAgeMs: jobMaxAge(maxAgeMs, startedAt, now), stored }, app, now);
    const failures = store.failedSince(app, startedAt);
    const untried = pending.filter(({ e164 }) => {
      if ((stored.get(e164)?.checkedAt ?? 0) >= startedAt) return false;
      // An older yes or not_found that a new lookup could not replace is an answer all the same.
      const hasAnswer = stored.has(e164) && stored.get(e164)?.status !== 'unknown';
      return (unanswered.get(e164) ?? 0) < startedAt || !(hasAnswer || failures.has(e164));
    });
    progress[app] = { needed: asked.length, tried: asked.length - untried.length, yes: counts.yes, notFound: counts.not_found, unknown: counts.unknown };
  }
  return progress;
}

/**
 * A job is finished when every number was tried once on the apps in `usable`, those with an account: on the others there is
 * nothing to go on with. Numbers that stayed unknown do not keep it open (`jobProgress` says what counts as tried): some
 * never get an answer, and checking the list again asks them anyway.
 */
export function isFinished(progress: Partial<Record<App, AppProgress>>, usable: readonly App[]): boolean {
  return usable.length > 0 && usable.every((app) => (progress[app]?.tried ?? 0) >= (progress[app]?.needed ?? 0));
}

/** A title from the file is only remembered when it cannot be a phone number or other customer data. */
function safeTitle(title: string | undefined): string | undefined {
  const text = title?.trim() ?? '';
  return text !== '' && safeLabel(text) === text ? text : undefined;
}

/**
 * A text with this many digits could be a phone number: the shortest in use have five. There are few enough of them to try
 * them all against a hash, because its salt stands beside it.
 */
const NUMBER_DIGITS = 5;
const digest = (salt: string, text: string): string => createHash('sha256').update(`${salt}:${text}`).digest('base64url').slice(0, 22);

/**
 * Recognises a text of the list later without keeping it: a hash with a salt of its own. Undefined for a text that could be a
 * phone number; the user is asked again then.
 */
function markOf(text: string): string | undefined {
  if ((text.match(/\p{Nd}/gu)?.length ?? 0) >= NUMBER_DIGITS) return undefined;
  const salt = randomBytes(12).toString('base64url');
  return `${salt}:${digest(salt, text)}`;
}

const isMarkOf = (mark: string, text: string): boolean => {
  const [salt = ''] = mark.split(':');
  return mark === `${salt}:${digest(salt, text)}`;
};

/** A title or a name as text where that is safe, else its mark. */
function remembered(title: string): { text?: string; mark?: string } {
  const text = safeTitle(title);
  if (text !== undefined) return { text };
  const mark = title.trim() === '' ? undefined : markOf(title.trim());
  return mark === undefined ? {} : { mark };
}

/**
 * How to read the phone list again: where things are in it, never what it says. `consentYes`: the unclear answers that were
 * counted as a yes, as the reader was given them. Undefined when the file is gone.
 */
export function describeInput(path: string, input: ParsedInput, consentYes?: string): RunInput | undefined {
  const stat = safeStat(path);
  if (stat === undefined) return undefined;
  const { sheet, consent } = input;
  const column = remembered(input.hasHeader ? input.column : '');
  const consentTitle = remembered(consent?.title ?? '');
  const sheetName = remembered(sheet?.name ?? '');
  const accepted = [...parseConsentYes(consentYes)];
  return {
    format: sheet === undefined ? 'csv' : 'xlsx',
    size: stat.size,
    mtimeMs: stat.mtimeMs,
    width: input.titles.length,
    column: input.columnNumber,
    ...(column.text === undefined ? {} : { columnTitle: column.text }),
    ...(column.mark === undefined ? {} : { titleMark: column.mark }),
    ...(sheet === undefined ? {} : { sheet: sheetName.text ?? String(sheet.index) }),
    ...(sheetName.mark === undefined ? {} : { sheetMark: sheetName.mark }),
    ...(consent === undefined ? {} : { consentColumn: consent.column }),
    ...(consentTitle.text === undefined ? {} : { consentTitle: consentTitle.text }),
    ...(consentTitle.mark === undefined ? {} : { consentMark: consentTitle.mark }),
    ...(consent === undefined || accepted.length === 0 ? {} : { consentYesMarks: accepted.flatMap((answer) => markOf(answer) ?? []) }),
  };
}

/** The unclear answers of the list that were counted as a yes when it was read as `was`. */
export function acceptedBefore(was: RunInput | undefined, unclear: ConsentFacts['unclear']): ConsentFacts['unclear'] {
  return unclear.filter(({ text }) => was?.consentYesMarks?.some((mark) => isMarkOf(mark, foldAnswer(text))) === true);
}

/** What became of the phone list of a run. Its size and time are enough to tell; the content is not remembered in any form. */
export function inputState(run: Pick<RunEntry, 'csv' | 'input'>): 'same' | 'changed' | 'missing' {
  const stat = safeStat(run.csv);
  if (stat === undefined || !stat.isFile()) return 'missing';
  return stat.size === run.input?.size && stat.mtimeMs === run.input.mtimeMs ? 'same' : 'changed';
}

/** What a list is read by. */
export type ListPart = 'sheet' | 'phone' | 'consent';

/** The column is where it was, without a doubt: its title is known, still stands there and nowhere else. */
function isSameColumn(titles: readonly string[], column: number, { text, mark }: { text: string | undefined; mark: string | undefined }): boolean {
  const title = titles[column - 1]?.trim() ?? '';
  if (title === '' || titles.filter((other) => other.trim() === title).length > 1) return false;
  return text !== undefined ? title === text : mark !== undefined && isMarkOf(mark, title);
}

/**
 * The first part of a changed list that may not be where it was when a run read it, as `input` was read now: the user has to
 * say it again, a position alone proves nothing. Parts in `chosen` were just named by the user.
 */
export function movedPart(run: Pick<RunEntry, 'csv' | 'input'>, input: ParsedInput, chosen: readonly ListPart[] = []): ListPart | undefined {
  const { input: was } = run;
  if (was === undefined || inputState(run) === 'same') return undefined;
  const isAsked = (part: ListPart): boolean => !chosen.includes(part);
  if (isAsked('sheet') && input.sheet !== undefined) {
    const { name } = input.sheet;
    if (was.sheetMark === undefined ? safeTitle(name) !== was.sheet : !isMarkOf(was.sheetMark, name.trim())) return 'sheet';
  }
  if (isAsked('phone') && !isSameColumn(input.titles, was.column, { text: was.columnTitle, mark: was.titleMark })) return 'phone';
  if (isAsked('consent') && was.consentColumn !== undefined && !isSameColumn(input.titles, was.consentColumn, { text: was.consentTitle, mark: was.consentMark })) return 'consent';
  return undefined;
}

/** Whether the process that recorded `run` is still working on it: it holds the run lock from before the record until the end. */
export function isRunning(run: Pick<RunEntry, 'state' | 'pid'>, dataDir: string): boolean {
  if (run.state !== 'running' || run.pid === undefined) return false;
  try {
    if ((JSON.parse(readFileSync(join(dataDir, LOCK_FILE), 'utf8')) as { pid?: unknown } | null)?.pid !== run.pid) return false;
    process.kill(run.pid, 0);
    return true;
  } catch (error) {
    // EPERM: the process exists but belongs to someone else. Anything else: no lock, or nobody behind it.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** A zip file keeps dates to 2 seconds, other ways to copy to whole seconds. */
const COPIED_DATE_MS = 2000;
/** Whether two runs were about one list: the same path, or a copy or a file with a new name, which keep size and date. */
const sameList = ({ csv, input: a }: RunEntry, { csv: other, input: b }: RunEntry): boolean =>
  a?.sheet === b?.sheet && (csv === other || (a !== undefined && a.size === b?.size && Math.abs(a.mtimeMs - b.mtimeMs) <= COPIED_DATE_MS));
const sameApps = (a: readonly App[], b: readonly App[]): boolean => a.length === b.length && a.every((app) => b.includes(app));
const sameChoices = (a: RunInput | undefined, b: RunInput | undefined): boolean =>
  a?.sheet === b?.sheet && a?.column === b?.column && a?.consentColumn === b?.consentColumn;

/** A job to go on with. */
export interface UnfinishedRun {
  run: RunEntry;
  /** Its last run ended without a word: the window was closed, the program crashed or the power went. */
  interrupted: boolean;
  /** The apps it is about: those of the run that have an account and that no newer check of the same list covers. */
  apps: App[];
}

/**
 * The newest job that is not finished, for "continue". A list that was checked again later counts, app by app, by its newest
 * job: a check of one app does not finish the others. One with another phone or consent column replaces the earlier ones for
 * every app, also for those it left out: who starts over that way has found the first choice to be wrong, and going on with
 * it would ask people who said no. The same holds for a job that counted unclear answers as a yes: whether the newer check
 * still did cannot be told from their marks. `hasAccount`: whether an app can be asked now; without an account there is
 * nothing to go on with, unless no app of the job has one.
 */
export function unfinishedRun(dataDir: string, hasAccount: (app: App) => boolean = () => true): UnfinishedRun | undefined {
  const runs = openRunHistory(dataDir)?.list() ?? [];
  for (const [n, run] of runs.entries()) {
    if (run.id === undefined || run.state === 'finished' || isRunning(run, dataDir)) continue;
    const newer = runs.slice(0, n).filter((other) => sameList(other, run));
    if (newer.some((other) => !sameChoices(other.input, run.input) || run.input?.consentYesMarks !== undefined)) continue;
    const own = run.apps.filter((app) => !newer.some((other) => other.apps.includes(app)));
    if (own.length === 0) continue;
    const usable = own.filter(hasAccount);
    const interrupted = run.state === 'running';
    const { progress } = run;
    // What an interrupted run got done was never written down, and neither was its result.
    if (interrupted || progress === undefined || !isFinished(progress, usable)) return { run, interrupted, apps: usable.length === 0 ? own : usable };
  }
  return undefined;
}

/** What a check that is about to start asks for. */
export interface JobRequest {
  csv: string;
  input: RunInput | undefined;
  apps: readonly App[];
  maxAgeMs: number;
  now: number;
}

/**
 * The job that running the same command again continues: the same unchanged file, the same choices, not finished and last
 * worked on within the max age. After a longer pause the user expects fresh answers, so that is a new job.
 */
export function jobToContinue(runs: readonly RunEntry[], { csv, input, apps, maxAgeMs, now }: JobRequest): RunEntry | undefined {
  const latest = runs.find((run) => run.csv === resolve(csv) && sameChoices(run.input, input) && sameApps(run.apps, apps));
  if (latest?.id === undefined || latest.state === 'finished' || now - latest.at > maxAgeMs) return undefined;
  return latest.input?.size === input?.size && latest.input?.mtimeMs === input?.mtimeMs ? latest : undefined;
}
