import { readFileSync } from 'node:fs';
import { loadConfig, migrateConfigObject, readConfigObject } from './config.ts';
import { writePrivateFileAtomic } from './private-file.ts';
import type { App } from './types.ts';
import { THEME_MODES, type ThemeMode } from './ui.ts';
import { reworded, UserError } from './user-error.ts';

/** Telegram `api_id`: digits only, a positive number that is still exact as a JSON number. */
export function parseTelegramApiId(text: string): number | undefined {
  const trimmed = text.trim();
  if (!/^\d{1,12}$/.test(trimmed)) return undefined;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

/** Telegram `api_hash`: exactly 32 hexadecimal characters (stored lower-case); anything else is `undefined`. */
export function parseTelegramApiHash(text: string): string | undefined {
  const trimmed = text.trim();
  return /^[0-9a-fA-F]{32}$/.test(trimmed) ? trimmed.toLowerCase() : undefined;
}

/** A daily limit as a person types it: digits only, 1 or more; anything else is `undefined`. */
export function parseDailyCap(text: string): number | undefined {
  const trimmed = text.trim();
  const value = Number(trimmed);
  return /^\d+$/.test(trimmed) && Number.isSafeInteger(value) && value >= 1 ? value : undefined;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const notAGroup = (setting: string): UserError =>
  new UserError('errCfgGroup', [{ setting }], { message: `"${setting}" in the config file must be an object` });

/**
 * Read the config file at `file` into a plain object (an empty one when the file is missing),
 * upgraded to the current format version. Throws when the file exists but is not valid JSON,
 * not an object, or newer than this program: every writer refuses to touch it in that state.
 * `outdated` is true when the file itself is still in an older format.
 */
function readConfigRoot(file: string): { root: Record<string, unknown>; outdated: boolean } {
  let text: string | undefined;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw new UserError('errCfgRead', [], { message: `cannot read the config file (${(error as NodeJS.ErrnoException).code ?? 'read error'})` });
    }
  }
  if (text === undefined) return { root: migrateConfigObject({}), outdated: false };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new UserError('errCfgSyntax', [], { message: 'the config file is not valid JSON; fix it first' });
  }
  if (!isObject(parsed)) throw new UserError('errCfgShape', [], { message: 'the config file must contain a JSON object' });
  try {
    const root = migrateConfigObject(parsed);
    // The same object back means there was nothing to upgrade.
    return { root, outdated: root !== parsed };
  } catch (error) {
    throw reworded(error, `${(error as Error).message}; not writing`);
  }
}

/**
 * Replace the config file with `root` (atomic, mode 0600). A file still in an older format first goes through the upgrade
 * every read does: that validates it and keeps the original as a `.bak`, which this write alone would lose.
 */
function writeConfigRoot(file: string, root: Record<string, unknown>, outdated: boolean): void {
  if (outdated) loadConfig(file);
  writePrivateFileAtomic(file, `${JSON.stringify(root, null, 2)}\n`);
}

/**
 * Store the Telegram API credentials in the config file at `file` (created when missing): every other
 * setting is kept, the file is replaced atomically with mode 0600. Messages never quote the file or the
 * credentials. Throws when the existing file is not a JSON object with object-valued `apps.telegram`.
 */
export function saveTelegramCredentials(file: string, apiId: number, apiHash: string): void {
  const { root, outdated } = readConfigRoot(file);
  const apps = root.apps ?? {};
  if (!isObject(apps)) throw notAGroup('apps');
  const telegram = apps.telegram ?? {};
  if (!isObject(telegram)) throw notAGroup('apps.telegram');
  const options = telegram.options ?? {};
  if (!isObject(options)) throw notAGroup('apps.telegram.options');

  root.apps = { ...apps, telegram: { ...telegram, options: { ...options, apiId, apiHash } } };
  writeConfigRoot(file, root, outdated);
}

/** What the Settings screen can change about an app; what is left out stays as it is. */
export interface AppSettings {
  enabled?: boolean;
  dailyCap?: number;
}

/**
 * Store settings of one app in the config file at `file` (created when missing), with the same care for the rest of it as
 * the other writers. The whole result is checked with the rules of `loadConfig` before anything is written.
 */
export function saveAppSettings(file: string, app: App, { enabled, dailyCap }: AppSettings): void {
  if (dailyCap !== undefined && !(Number.isSafeInteger(dailyCap) && dailyCap >= 1)) throw new UserError('settingsCapInvalid', []);
  const { root, outdated } = readConfigRoot(file);
  const apps = root.apps ?? {};
  if (!isObject(apps)) throw notAGroup('apps');
  const current = apps[app] ?? {};
  if (!isObject(current)) throw notAGroup(`apps.${app}`);
  const changed = { ...current, ...(enabled === undefined ? {} : { enabled }), ...(dailyCap === undefined ? {} : { dailyCap }) };
  root.apps = { ...apps, [app]: changed };
  readConfigObject(root);
  writeConfigRoot(file, root, outdated);
}

/**
 * Store the menu's theme preference in the config file at `file` (created when missing): every other
 * setting is kept, the file is replaced atomically with mode 0600. Throws on any read/write failure.
 */
export function saveTheme(file: string, theme: ThemeMode): void {
  if (!THEME_MODES.includes(theme)) throw new Error(`theme must be one of ${THEME_MODES.join(', ')}`);
  const { root, outdated } = readConfigRoot(file);
  root.theme = theme;
  writeConfigRoot(file, root, outdated);
}
