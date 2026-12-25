import { spawn, type ChildProcess } from 'node:child_process';
import type { Translator } from './i18n/index.ts';
import type { ProgressEvent } from './progress.ts';
import type { App } from './types.ts';

// A notification can show on a locked screen, so none of them names a file, an account or a phone number.

/** How a check ended: counts and state only. */
export interface CheckOutcome {
  /** complete: everything answered; daily_cap: stopped at today's limit; stopped: Ctrl+C; incomplete: any other reason. */
  state: 'complete' | 'daily_cap' | 'stopped' | 'incomplete';
  done: number;
  total: number;
}

export interface NotifyDeps {
  platform?: NodeJS.Platform;
  /** Whether stdout is a terminal: a script or a pipe never gets a notification. */
  stdoutIsTTY?: boolean;
  /** Process spawner (a test seam). */
  spawn?: (command: string, args: string[], options: { stdio: 'ignore'; detached: true }) => Pick<ChildProcess, 'once' | 'unref'>;
}

const TITLE = 'Phone App Checker';

const MESSAGE_KEYS = {
  complete: 'notifyComplete',
  daily_cap: 'notifyDailyCap',
  stopped: 'notifyStopped',
  incomplete: 'notifyIncomplete',
} as const;

/** The script is fixed; text only ever reaches it as arguments. */
const SCRIPT = ['on run argv', 'display notification (item 1 of argv) with title (item 2 of argv)', 'end run'];

/**
 * Show a macOS notification. Nothing waits for it and a failure is ignored: the same news is on screen and in the
 * report anyway. Does nothing on other platforms and when stdout is not a terminal.
 */
function show(text: string, deps: NotifyDeps): void {
  const platform = deps.platform ?? process.platform;
  const tty = deps.stdoutIsTTY ?? process.stdout.isTTY === true;
  if (platform !== 'darwin' || !tty) return;
  const start = deps.spawn ?? spawn;
  try {
    const child = start('/usr/bin/osascript', [...SCRIPT.flatMap((line) => ['-e', line]), '--', text, TITLE], { stdio: 'ignore', detached: true });
    child.once('error', () => {});
    child.unref();
  } catch {
    // No notification.
  }
}

/** Say that a check ended. */
export function notifyCheckEnded(outcome: CheckOutcome, tr: Translator, deps: NotifyDeps = {}): void {
  show(tr(MESSAGE_KEYS[outcome.state], { done: outcome.done, total: outcome.total }), deps);
}

/** Say that an account of `app` was blocked, logged out or given up on. */
export function notifyAccountDisabled(app: App, tr: Translator, deps: NotifyDeps = {}): void {
  show(tr('notifyAccountDisabled', { app }), deps);
}

/**
 * For one run: takes every progress event and notifies when an account becomes disabled, once per app. The first
 * event of an app, sent before anything is asked, tells which accounts were disabled already: those are no news.
 */
export function watchDisabledAccounts(tr: Translator, deps: NotifyDeps = {}): (event: ProgressEvent) => void {
  const known = new Map<App, number>();
  const notified = new Set<App>();
  return ({ app, accounts = [] }) => {
    const disabled = accounts.filter((row) => row.state === 'disabled').length;
    const before = known.get(app);
    known.set(app, disabled);
    if (before === undefined || disabled <= before || notified.has(app)) return;
    notified.add(app);
    notifyAccountDisabled(app, tr, deps);
  };
}
