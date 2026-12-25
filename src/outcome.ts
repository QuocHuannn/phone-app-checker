import type { CheckOutcome } from './notify.ts';
import type { ReportSummary } from './report.ts';
import type { AppRunSummary } from './scheduler.ts';
import type { App } from './types.ts';

/** Why a run left lookups without a fresh answer, as a code for the screens to word; the counts are batches or numbers. */
export type LeftReason =
  /** No account at all, or none that can still be used. */
  | { kind: 'no_accounts' }
  | { kind: 'adapter_error' }
  /** Ctrl+C. */
  | { kind: 'stopped' }
  /** Every usable account rests after a rate limit or an error. */
  | { kind: 'resting' }
  | { kind: 'daily_cap' }
  | { kind: 'errors'; batches: number }
  /** Given up on for this run because the app kept rejecting them. */
  | { kind: 'given_up'; numbers: number }
  /** Asked, but the app gave no clear answer. */
  | { kind: 'unclear'; numbers: number }
  | { kind: 'not_reached' };

export interface AppOutcome {
  app: App;
  /** What the report says for this app, in numbers. `skipped` ones are outside the app's scope. */
  yes: number;
  notFound: number;
  unknown: number;
  skipped: number;
  /** Part of `yes` + `notFound`: answers older than the max age. */
  stale: number;
  /** Numbers the app was asked about in this run; 0 for a rebuild. */
  asked: number;
  /** Numbers without a fresh answer; the closing screen's "not checked". */
  left: number;
  /** Empty when nothing is left, and for a rebuild. */
  reasons: LeftReason[];
  /** When an account can work again, for an app that had to stop. */
  resumeAt: number | undefined;
}

/** How a check or a rebuild ended. */
export interface RunOutcome {
  state: CheckOutcome['state'];
  /** Absolute paths of the files written, the one asked for first. */
  reports: string[];
  /** The apps of the run (a rebuild: of the report), in the order asked for. */
  apps: AppOutcome[];
  /** The earliest `resumeAt`. */
  resumeAt: number | undefined;
  /** How long the check took; `undefined` for a rebuild. */
  durationMs: number | undefined;
}

/** Why a run left work, as codes. */
export function leftReasons(run: AppRunSummary): LeftReason[] {
  if (run.inconclusive === 0) return [];
  const reasons: LeftReason[] = [];
  if (run.stopped === 'no_accounts') reasons.push({ kind: 'no_accounts' });
  if (run.stopped === 'adapter_error') reasons.push({ kind: 'adapter_error' });
  if (run.stopped === 'aborted') reasons.push({ kind: 'stopped' });
  if (run.blockedBy.includes('cooldown')) reasons.push({ kind: 'resting' });
  if (run.blockedBy.includes('daily_cap')) reasons.push({ kind: 'daily_cap' });
  if (run.errors > 0) reasons.push({ kind: 'errors', batches: run.errors });
  if (run.parked > 0) reasons.push({ kind: 'given_up', numbers: run.parked });
  if (run.answered > run.conclusive) reasons.push({ kind: 'unclear', numbers: run.answered - run.conclusive });
  return reasons.length === 0 ? [{ kind: 'not_reached' }] : reasons;
}

function reported(summary: ReportSummary, app: App): Pick<AppOutcome, 'app' | 'yes' | 'notFound' | 'unknown' | 'skipped' | 'stale'> {
  const { yes, not_found: notFound, unknown, skipped } = summary.perApp[app];
  return { app, yes, notFound, unknown, skipped, stale: summary.stale[app] };
}

/** The outcome of a check: its runs per app, and the summary of the report written from them. */
export function checkOutcome(
  runs: readonly AppRunSummary[],
  summary: ReportSummary,
  { state, reports, durationMs }: { state: RunOutcome['state']; reports: string[]; durationMs: number },
): RunOutcome {
  const apps = runs.map((run): AppOutcome => ({
    ...reported(summary, run.app),
    asked: run.attempted,
    left: run.inconclusive,
    reasons: leftReasons(run),
    resumeAt: run.inconclusive === 0 ? undefined : run.resumeAt,
  }));
  const times = apps.flatMap(({ resumeAt }) => (resumeAt === undefined ? [] : [resumeAt]));
  return { state, reports, apps, resumeAt: times.length === 0 ? undefined : Math.min(...times), durationMs };
}

/** The outcome of a report rebuilt from saved answers. */
export function rebuildOutcome(summary: ReportSummary, apps: readonly App[], reports: string[]): RunOutcome {
  const outcomes = apps.map((app): AppOutcome => {
    const totals = reported(summary, app);
    return { ...totals, asked: 0, left: totals.unknown + totals.stale, reasons: [], resumeAt: undefined };
  });
  return { state: outcomes.every(({ left }) => left === 0) ? 'complete' : 'incomplete', reports, apps: outcomes, resumeAt: undefined, durationMs: undefined };
}
