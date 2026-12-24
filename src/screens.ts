import { translate, type Lang } from './i18n/index.ts';
import type { AccountState } from './store.ts';
import { APPS, terminalSafe, type App } from './types.ts';
import { box, displayWidth, formatLocalTime, strip, truncatePath, type BoxLine, type Ui } from './ui.ts';

export const APP_TITLE = 'Phone App Checker';

/** Widest a box is; kept in step with `box` in ui.ts (rules are at most 72 columns, 2 of them the bar). */
const BOX_INNER_MAX = 70;

/** The logged-in accounts of each app, with what the results database recorded about them. */
export interface AccountsView {
  logged: ReadonlyMap<App, readonly string[]>;
  /** Recorded states; an account that is not in here has never been used and counts as ready. */
  states: readonly AccountState[];
  now: number;
}

/** Whether an account can check numbers now, has to rest first, or is out of use until a person acts. */
export function accountStanding(state: AccountState | undefined, now: number): 'ready' | 'resting' | 'disabled' {
  if (state === undefined) return 'ready';
  if (state.disabledReason !== null) return 'disabled';
  return state.cooldownUntil > now ? 'resting' : 'ready';
}

/**
 * One entry per app, icon + word: `✔ whatsapp 1 account`, `◷ telegram resting until 16:32`, `✖ zalo disabled`,
 * `○ line none`. An app with some accounts ready counts those and names the rest: `✔ telegram 1 account (1 resting)`.
 */
export function statusStrip(ui: Ui, lang: Lang, { logged, states, now }: AccountsView): string[] {
  const entry = (app: App): string => {
    const names = logged.get(app) ?? [];
    if (names.length === 0) return `${ui.icons.empty} ${app} ${translate(lang, 'accountsNone')}`;
    let ready = 0;
    let disabled = 0;
    const restingUntil: number[] = [];
    for (const name of names) {
      const state = states.find((candidate) => candidate.app === app && candidate.name === name);
      const standing = accountStanding(state, now);
      if (standing === 'ready') ready += 1;
      else if (standing === 'disabled') disabled += 1;
      else restingUntil.push((state as AccountState).cooldownUntil);
    }
    const others: string[] = [];
    if (ready > 0 && restingUntil.length > 0) others.push(translate(lang, 'homeRestingCount', { count: restingUntil.length }));
    if (disabled > 0 && disabled < names.length) others.push(translate(lang, 'homeDisabledCount', { count: disabled }));
    const more = others.length === 0 ? '' : ` (${others.join(', ')})`;
    if (ready > 0) return `${ui.icons.ready} ${app} ${translate(lang, 'accountsWord', { count: ready })}${more}`;
    if (restingUntil.length === 0) return `${ui.icons.fail} ${app} ${translate(lang, 'dashDisabled')}`;
    const clock = formatLocalTime(Math.min(...restingUntil), now);
    return `${ui.icons.waiting} ${app} ${translate(lang, 'progressRestingUntil', { clock })}${more}`;
  };
  return strip(ui, APPS.map(entry));
}

/** The header banner of the main menu: app name and version, then the accounts, or `problem` when the config cannot be used. */
export function banner(ui: Ui, lang: Lang, version: string, home: { accounts?: AccountsView | undefined; problem: readonly string[] }): string[] {
  const body: (string | BoxLine)[] = home.problem.map((text) => ({ text, paint: ui.red }));
  if (home.accounts !== undefined) {
    body.push({ text: translate(lang, 'bannerAccounts'), paint: ui.dim }, ...statusStrip(ui, lang, home.accounts));
  }
  return box(ui, `${APP_TITLE} ${terminalSafe(version, 40)}`, body, home.problem.length > 0 ? 'error' : 'info');
}

/** `'path'` made safe to paste after a command in a shell. */
function shellQuote(path: string): string {
  return `'${path.replace(/'/g, `'\\''`)}'`;
}

export interface ReportBoxOptions {
  /** Absolute path of the report (made terminal-safe here). */
  path: string;
  /** Lookups (one number on one app) still without a fresh answer; > 0 turns the box into an INCOMPLETE warning. */
  inconclusive?: number;
  /** Why the lookups are missing and when to go on, one line each; shown under the warning. */
  notes?: readonly string[];
}

/**
 * The closing box of a check: `Report saved to <path>` (a long path is cut from the left), what to do next
 * (Excel / Numbers, `open -R` to reveal it in Finder) and, when the run left work undone, a prominent INCOMPLETE warning.
 * The command is there to be copied, so it only appears when it fits on one line whole; otherwise the whole path does.
 */
export function reportBox(ui: Ui, lang: Lang, options: ReportBoxOptions): string[] {
  const path = terminalSafe(options.path, 1024);
  const inner = Math.max(20, Math.min(ui.columns - 1, BOX_INNER_MAX + 2) - 2);
  const room = (text: string): number => Math.max(8, inner - displayWidth(text));
  const title = translate(lang, 'reportSavedTo', {
    path: truncatePath(path, room(translate(lang, 'reportSavedTo', { path: '' })) - 4, ui.icons.ellipsis),
  });
  const finder = translate(lang, 'finalNextFinder', { command: `open -R ${shellQuote(path)}` });
  const lines: (string | BoxLine)[] = [];
  const incomplete = options.inconclusive ?? 0;
  if (incomplete > 0) {
    const warn = (text: string): BoxLine => ({ text, paint: (part) => ui.red(ui.bold(part)) });
    lines.push(warn(`${ui.icons.warn} ${translate(lang, 'finalIncomplete', { count: incomplete })}`), ...(options.notes ?? []), warn(translate(lang, 'finalIncompleteNext')), '');
  }
  lines.push(translate(lang, 'finalNextOpen'), path === options.path && displayWidth(finder) <= inner ? finder : path);
  return box(ui, title, lines, incomplete > 0 ? 'warn' : 'ok');
}
