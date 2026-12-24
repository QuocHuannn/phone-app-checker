import { accountDirPath, listAccountNames, type Config } from './config.ts';
import type { Lang, Translator } from './i18n/index.ts';
import { limitAfterWindowClosed } from './platform.ts';
import { stopLimit, type ProgressEvent } from './progress.ts';
import { isFresh, runChecks, type AppRunSummary, type SchedulerOptions } from './scheduler.ts';
import type { Store, StoredResult } from './store.ts';
import type { Adapter, App, PhoneNumber } from './types.ts';

export interface LookupRun extends Pick<SchedulerOptions, 'sleep' | 'random' | 'inScope' | 'logDetail'> {
  /** Opened by the caller under the run lock. */
  store: Store;
  config: Config;
  numbers: PhoneNumber[];
  apps: App[];
  maxAgeMs: number;
  wait: boolean;
  loadAdapter: (app: App) => Promise<Adapter>;
  now: () => number;
  /** State changes and warnings of the scheduler. */
  log: (message: string) => void;
  /** Says on the screen what Ctrl+C does. */
  say: (message: string) => void;
  tr: Translator;
  lang: Lang;
  onProgress?: (event: ProgressEvent) => void;
  /** The person asked to stop; the batch that is out is still waited for. Whoever listens also says how long at most. */
  onStopping?: () => void;
  /** Ends the process at the second Ctrl+C. */
  exit: (code: number) => void;
}

export interface LookupOutcome {
  summaries: AppRunSummary[];
  startedAt: number;
  stopped: boolean;
}

/**
 * Look numbers up with the scheduler of `check`, for commands that write no report: the same accounts, pauses, caps
 * and stored answers. Ctrl+C lets the batch that is out finish and keeps its answers; a second one ends the process.
 */
export async function runLookups(run: LookupRun): Promise<LookupOutcome> {
  const { config, tr, say, now } = run;
  const abort = new AbortController();
  const reported = new Map<App, ProgressEvent>();
  const stop = (): void => {
    if (abort.signal.aborted) return;
    say(tr('lookupStopping'));
    abort.abort();
    if (run.onStopping !== undefined) return run.onStopping();
    const limit = stopLimit(reported.values(), now(), tr);
    if (limit !== undefined) say(limit);
  };
  let asked = false;
  const interrupt = (): void => {
    if (asked) {
      say(tr('cliInterruptTwice'));
      run.exit(130);
      return;
    }
    asked = true;
    stop();
  };
  // As in `check`: a closing window can send SIGHUP more than once, so it never counts as a second Ctrl+C.
  let callOff: (() => void) | undefined;
  const windowClosed = (): void => {
    stop();
    // Every answer is stored as it comes, and the lock goes with the process.
    callOff ??= limitAfterWindowClosed(() => run.exit(129));
  };
  const handlers = { SIGINT: interrupt, SIGTERM: interrupt, SIGHUP: windowClosed };
  const signals = Object.keys(handlers) as (keyof typeof handlers)[];
  for (const signal of signals) process.on(signal, handlers[signal]);
  const startedAt = now();
  try {
    const summaries = await runChecks({
      ...run,
      onProgress: (event) => {
        reported.set(event.app, event);
        run.onProgress?.(event);
      },
      signal: abort.signal,
      listAccounts: (app) => listAccountNames(config, app),
      accountDir: (app, name) => accountDirPath(config, app, name),
    });
    return { summaries, startedAt, stopped: abort.signal.aborted };
  } finally {
    callOff?.();
    for (const signal of signals) process.off(signal, handlers[signal]);
  }
}

/** An answer that counts at the end of a run. */
export interface CurrentAnswer {
  status: 'yes' | 'not_found';
  checkedAt: number;
  /** It was stored before the run: the app was not asked again. */
  saved: boolean;
}

/** The answer a run leaves for one number: given by it, or stored earlier and young enough. `undefined`: no answer. */
export function currentAnswer(result: StoredResult | undefined, run: { startedAt: number; now: number; maxAgeMs: number }): CurrentAnswer | undefined {
  if (result === undefined || result.status === 'unknown') return undefined;
  const { checkedAt } = result;
  const saved = checkedAt < run.startedAt || checkedAt > run.now;
  return saved && !isFresh(result, run.now, run.maxAgeMs) ? undefined : { status: result.status, checkedAt, saved };
}
