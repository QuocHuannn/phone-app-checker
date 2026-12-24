import { randomBytes } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { accountDirPath, DISCARDED_LOGIN, type Config } from './config.ts';
import { settleUsage, type Store } from './store.ts';
import { APPS, type App } from './types.ts';
import { UserError } from './user-error.ts';

/** Where a login waits for its deletion: beside the apps, under a name no app and no account can have. */
const REMOVED_DIR = '.removed';

const removedDir = (dataDir: string): string => join(dataDir, 'sessions', REMOVED_DIR);

/** Windows refuses to move or delete files that are open, often only for a moment (virus scanners, a closing library). */
const IN_USE: readonly (string | undefined)[] = ['EPERM', 'EACCES', 'EBUSY'];
const MOVE_ATTEMPTS = 10;
const MOVE_PAUSE_MS = 100;

/** Apps that list this computer as a linked device or an active session, which only the app itself can end. */
export const LISTS_DEVICES: readonly App[] = ['telegram', 'whatsapp', 'zalo', 'line', 'matrix'];

/**
 * Delete what removed accounts left behind and return whether nothing is left. A removal that was interrupted, or met
 * files in use, is finished by the next command that comes here. Safe next to another process doing the same.
 */
export function finishAccountRemovals(dataDir: string): boolean {
  const dir = removedDir(dataDir);
  try {
    if (lstatSync(dir, { throwIfNoEntry: false }) === undefined) return true;
    for (const name of readdirSync(dir)) rmSync(join(dir, name), { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    rmSync(dir, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}

/**
 * Delete the directory of a login that was given up. Windows does not delete files that are open, and an interrupted login
 * still has its session database open: the directory is then marked, so that it counts as no account from now on, and
 * `clearDiscardedLogins` deletes it. Called while the process is ending, so it never throws.
 */
export function discardLogin(accountDir: string): void {
  try {
    rmSync(accountDir, { recursive: true, force: true });
  } catch {
    try {
      writeFileSync(join(accountDir, DISCARDED_LOGIN), '', { mode: 0o600 });
    } catch {
      // Not even that is possible. What is left shows as an account that cannot open, and can be removed as one.
    }
  }
}

/** Delete what `discardLogin` could only mark. The caller holds the run lock, so no login is using these directories. */
export function clearDiscardedLogins(dataDir: string): void {
  for (const app of APPS) {
    const root = join(dataDir, 'sessions', app);
    let names: string[];
    try {
      names = readdirSync(root);
    } catch {
      continue; // No account of this app yet.
    }
    for (const name of names) if (existsSync(join(root, name, DISCARDED_LOGIN))) discardLogin(join(root, name));
  }
}

export interface RemovedAccount {
  /** False when some of its files could not be deleted yet; `finishAccountRemovals` tries again. */
  deleted: boolean;
  /** Numbers it asked today, which stay counted for an account of the same name. */
  usedToday: number;
  /** Whether the person should also end the login in the app itself. */
  unlink: boolean;
}

async function moveAway(from: string, trash: string, rename: typeof renameSync): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      // Made again each time: another process finishing an earlier removal deletes the folder when it is empty.
      mkdirSync(trash, { recursive: true, mode: 0o700 });
      rename(from, join(trash, randomBytes(8).toString('hex')));
      return;
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      if (attempt === MOVE_ATTEMPTS || !(IN_USE.includes(code) || code === 'ENOENT')) throw error;
      await pause(MOVE_PAUSE_MS);
    }
  }
}

/**
 * Remove the login of one account from this computer. The caller holds the run lock, so no session of it is open.
 * The folder is renamed first: from then on no command sees the account, however far the deletion gets.
 * Nothing is sent to the app. An account that is only recorded in the database, its login long gone, is forgotten too.
 */
export async function removeAccount(
  options: { config: Config; store: Store; app: App; name: string; now: number },
  rename: typeof renameSync = renameSync,
): Promise<RemovedAccount> {
  const { config, store, app, name, now } = options;
  const dir = accountDirPath(config, app, name);
  const hasLogin = lstatSync(dir, { throwIfNoEntry: false })?.isDirectory() === true;
  if (!hasLogin && !store.listAccounts().some((account) => account.app === app && account.name === name)) {
    throw new UserError('acctRemoveNone', [{ app, account: name }]);
  }
  const stored = store.getAccount(app, name);
  const state = settleUsage(stored, config.apps[app].batchSize, now);
  if (hasLogin) {
    try {
      await moveAway(dir, removedDir(config.dataDir), rename);
    } catch (error) {
      if (!IN_USE.includes((error as NodeJS.ErrnoException).code)) throw error;
      throw new UserError('acctRemoveBusy', [{ app, account: name }], { cause: error });
    }
  }
  // Settled first: what a killed run left uncounted would be forgotten together with the account.
  if (stored.batchOut === true) store.saveAccount(state);
  store.removeAccount(app, name, now);
  return { deleted: finishAccountRemovals(config.dataDir), usedToday: state.usedToday, unlink: LISTS_DEVICES.includes(app) };
}
