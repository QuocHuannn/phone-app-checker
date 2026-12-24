import { APP_SCOPE } from './adapters/index.ts';
import { listAccountNames, type Config } from './config.ts';
import { numbersToCheck, type ParsedInput } from './csv.ts';
import { combineEstimates, estimateApp, type AppEstimate, type RunEstimate } from './estimate.ts';
import { jobMaxAge } from './job.ts';
import { appsWithResults } from './report.ts';
import { checkWorkbookSize } from './result-workbook.ts';
import { isFresh } from './scheduler.ts';
import { roomToday, settleUsage, Store } from './store.ts';
import { APPS, type App, type PhoneNumber } from './types.ts';
import { UserError } from './user-error.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

/** What the rows of the phone list are. Every row is one thing only: `rows` = `check` + `duplicate` + `invalid` + `noConsent`. */
export interface InputCounts {
  rows: number;
  /** Rows whose number is looked up: as many as there are different numbers to check. */
  check: number;
  /** Rows that repeat such a number. */
  duplicate: number;
  /** Rows without a valid number. */
  invalid: number;
  /** Rows whose person did not clearly agree; 0 without a consent column. */
  noConsent: number;
}

/** What a check would do on one app: `toAsk` + `reused` + `outOfScope` are all the numbers to check. */
export interface AppPlan {
  app: App;
  /** Numbers the app would be asked about, over all the days it takes. */
  toAsk: number;
  /** Numbers with a stored answer that is young enough to be used again. */
  reused: number;
  /** Numbers the app is never asked about (Zalo: outside Vietnam). */
  outOfScope: number;
  /** Accounts with a session that are not disabled, resting ones included. */
  accounts: number;
  /** Most numbers those accounts may ask about in one day. */
  dailyCap: number;
  /** What is left of that today. `estimate.today` is how many can really still be asked before midnight. */
  roomToday: number;
  estimate: AppEstimate;
}

export interface Plan {
  /** When the plan was made; every time in it counts from here. */
  at: number;
  counts: InputCounts;
  /** One entry per app asked for, in that order. */
  apps: AppPlan[];
  /** All of them together. For fewer: `combineEstimates` over the `estimate` of the ones wanted. */
  estimate: RunEstimate;
  /** People without consent who still have saved answers from an earlier check: neither shown nor deleted. */
  storedWithoutConsent: number;
  /** Set when a workbook cannot hold the result: it has to be saved as a CSV. Only known when the list was read with `table`. */
  workbookProblem: UserError | undefined;
}

export interface PlanOptions {
  config: Config;
  input: ParsedInput;
  apps: readonly App[];
  store: Store;
  now: number;
  /** Answers younger than this are used again. */
  maxAgeDays: number;
  /** When the job that this check continues began: its answers count however old they are by now. */
  startedAt?: number | undefined;
}

/** `read` with a database that holds nothing: what is known before the first check created one. */
export function withEmptyStore<T>(read: (store: Store) => T): T {
  const store = new Store(':memory:');
  try {
    return read(store);
  } finally {
    store.close();
  }
}

/** How many people without consent have saved answers. */
export function storedWithoutConsent(store: Store, { withheld }: Pick<ParsedInput, 'withheld'>): number {
  if (withheld === undefined || withheld.size === 0) return 0;
  const saved = APPS.map((app) => store.allResults(app));
  return [...withheld].filter((e164) => saved.some((results) => results.has(e164))).length;
}

function planApp({ config, store, now }: PlanOptions, app: App, numbers: readonly PhoneNumber[], maxAgeMs: number): AppPlan {
  const pacing = config.apps[app];
  const stored = store.allResults(app);
  const failed = store.failedChecks(app);
  let together = 0;
  let alone = 0;
  let outOfScope = 0;
  // The scheduler's own selection (`selectPending`), counted instead of ordered.
  for (const number of numbers) {
    if (!APP_SCOPE[app](number)) outOfScope += 1;
    else if (isFresh(stored.get(number.e164), now, maxAgeMs)) continue;
    else if (failed.has(number.e164)) alone += 1;
    else together += 1;
  }
  const accounts = listAccountNames(config, app)
    .map((name) => ({ state: settleUsage(store.getAccount(app, name), pacing.batchSize, now) }))
    .filter(({ state }) => state.disabledReason === null);
  const toAsk = together + alone;
  return {
    app,
    toAsk,
    reused: numbers.length - toAsk - outOfScope,
    outOfScope,
    accounts: accounts.length,
    dailyCap: accounts.length * pacing.dailyCap,
    roomToday: accounts.reduce((room, { state }) => room + Math.max(0, roomToday(state, now, pacing.dailyCap)), 0),
    estimate: estimateApp({ app, pacing, together, alone, accounts }, now),
  };
}

/** Whether the result fits a workbook, which also gets the apps that have saved answers for these numbers. */
function workbookProblem({ input, store }: PlanOptions, apps: readonly App[], numbers: readonly PhoneNumber[]): UserError | undefined {
  if (input.table === undefined) return undefined;
  try {
    checkWorkbookSize(input, [...new Set([...apps, ...appsWithResults(store, numbers)])]);
    return undefined;
  } catch (error) {
    if (error instanceof UserError) return error;
    throw error;
  }
}

/** What a check of this list would do and how long it would take. Only reads, so it needs no run lock. */
export function planRun(options: PlanOptions): Plan {
  const { input, now, maxAgeDays, startedAt = now, store } = options;
  const numbers = numbersToCheck(input);
  const maxAgeMs = jobMaxAge(maxAgeDays * DAY_MS, startedAt, now);
  const apps = options.apps.map((app) => planApp(options, app, numbers, maxAgeMs));
  const { check, duplicate, invalid, no_consent: noConsent } = input.kinds;
  return {
    at: now,
    counts: { rows: input.rows, check, duplicate, invalid, noConsent },
    apps,
    estimate: combineEstimates(apps.map((app) => app.estimate)),
    storedWithoutConsent: storedWithoutConsent(store, input),
    workbookProblem: workbookProblem(options, options.apps, numbers),
  };
}
