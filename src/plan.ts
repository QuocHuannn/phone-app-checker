import { APP_SCOPE } from './adapters/index.ts';
import { listAccountNames, type Config } from './config.ts';
import type { ParsedInput } from './csv.ts';
import { combineEstimates, estimateApp, type AppEstimate, type RunEstimate } from './estimate.ts';
import { isFresh } from './scheduler.ts';
import { refreshDay, Store } from './store.ts';
import type { App, PhoneNumber } from './types.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

/** What the rows of the phone list are; the four add up: `rows` = `numbers` + `duplicates` + `invalid`. */
export interface InputCounts {
  rows: number;
  /** Different valid numbers. */
  numbers: number;
  /** Rows that repeat an earlier one (the same number, or the same unusable text). */
  duplicates: number;
  /** Different cells that are no phone number. */
  invalid: number;
}

/** What a check would do on one app: `toAsk` + `reused` + `outOfScope` are all the numbers. */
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
  /** Answers younger than this are used again. An app that needs longer than this ends with answers that are already old. */
  maxAgeDays: number;
  counts: InputCounts;
  /** One entry per app asked for, in that order. */
  apps: AppPlan[];
  /** All of them together. For fewer: `combineEstimates` over the `estimate` of the ones wanted. */
  estimate: RunEstimate;
}

export interface PlanOptions {
  config: Config;
  input: ParsedInput;
  apps: readonly App[];
  store: Store;
  now: number;
  maxAgeDays: number;
}

/** The numbers a check looks up: each valid one once, in file order. */
export function validNumbers(input: ParsedInput): PhoneNumber[] {
  return input.entries.flatMap((entry) => (entry.phone ? [entry.phone] : []));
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

function planApp({ config, store, now, maxAgeDays }: PlanOptions, app: App, numbers: readonly PhoneNumber[]): AppPlan {
  const pacing = config.apps[app];
  const stored = store.allResults(app);
  const failed = store.failedChecks(app);
  let together = 0;
  let alone = 0;
  let outOfScope = 0;
  // The scheduler's own selection (`selectPending`), counted instead of ordered.
  for (const number of numbers) {
    if (!APP_SCOPE[app](number)) outOfScope += 1;
    else if (isFresh(stored.get(number.e164), now, maxAgeDays * DAY_MS)) continue;
    else if (failed.has(number.e164)) alone += 1;
    else together += 1;
  }
  const accounts = listAccountNames(config, app)
    .map((name) => ({ state: refreshDay(store.getAccount(app, name), now) }))
    .filter(({ state }) => state.disabledReason === null);
  const toAsk = together + alone;
  return {
    app,
    toAsk,
    reused: numbers.length - toAsk - outOfScope,
    outOfScope,
    accounts: accounts.length,
    dailyCap: accounts.length * pacing.dailyCap,
    roomToday: accounts.reduce((room, { state }) => room + Math.max(0, pacing.dailyCap - state.usedToday), 0),
    estimate: estimateApp({ app, pacing, together, alone, accounts }, now),
  };
}

/** What a check of this list would do and how long it would take. Only reads, so it needs no run lock. */
export function planRun(options: PlanOptions): Plan {
  const { input, now, maxAgeDays } = options;
  const numbers = validNumbers(input);
  const apps = options.apps.map((app) => planApp(options, app, numbers));
  return {
    at: now,
    maxAgeDays,
    counts: { rows: input.rows, numbers: numbers.length, duplicates: input.duplicates, invalid: input.entries.length - numbers.length },
    apps,
    estimate: combineEstimates(apps.map((app) => app.estimate)),
  };
}
