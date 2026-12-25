import { APP_SCOPE } from './adapters/index.ts';
import { currentAnswer } from './lookup-run.ts';
import type { AppRunSummary } from './scheduler.ts';
import type { App, PhoneNumber } from './types.ts';

/** Why an app gave no answer about the number. */
export type NoAnswer =
  /** The app is not checked for numbers of this country. */
  | 'out_of_scope'
  | 'no_account'
  | 'resting'
  | 'daily_cap'
  | 'stopped'
  /** The app was asked and did not say, or the lookup failed. */
  | 'failed';

export interface SingleAnswer {
  app: App;
  /** A yes/not_found that is recent enough; else `reason` says why there is none. */
  answer?: 'yes' | 'not_found';
  reason?: NoAnswer;
  /** When the answer was given; with a `reason`, the time of the older answer in `older`. */
  checkedAt?: number;
  /** The answer comes from an earlier check: the app was not asked now. */
  saved?: true;
  /** An earlier yes/not_found that is too old to count. */
  older?: 'yes' | 'not_found';
  /** When an account can be used again: always there for `resting` and `daily_cap`. */
  resumeAt?: number;
}

function whyNoAnswer(summary: AppRunSummary): NoAnswer {
  // An account dropped after errors also ends a run without accounts, but it did ask.
  if (summary.stopped === 'no_accounts' && summary.errors === 0) return 'no_account';
  if (summary.stopped === 'aborted') return 'stopped';
  if (summary.stopped === 'blocked') return summary.blockedBy.includes('cooldown') ? 'resting' : 'daily_cap';
  return 'failed';
}

/** What each app of a finished run says about one number. */
export function readAnswers(phone: PhoneNumber, summaries: readonly AppRunSummary[], run: { startedAt: number; now: number; maxAgeMs: number }): SingleAnswer[] {
  return summaries.map((summary): SingleAnswer => {
    const { app } = summary;
    if (!APP_SCOPE[app](phone)) return { app, reason: 'out_of_scope' };
    const result = summary.results.get(phone.e164);
    const current = currentAnswer(result, run);
    if (current !== undefined) return { app, answer: current.status, checkedAt: current.checkedAt, ...(current.saved ? { saved: true } : {}) };
    return {
      app,
      reason: whyNoAnswer(summary),
      ...(result === undefined || result.status === 'unknown' ? {} : { older: result.status, checkedAt: result.checkedAt }),
      ...(summary.resumeAt === undefined ? {} : { resumeAt: summary.resumeAt }),
    };
  });
}
