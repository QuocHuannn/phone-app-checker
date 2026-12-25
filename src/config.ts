import { chmodSync, closeSync, constants, existsSync, fchmodSync, fsyncSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { isSupportedCountry } from 'libphonenumber-js/max';
import { join, resolve } from 'node:path';
import { IS_WINDOWS, isDeviceName, openNoFollow } from './platform.ts';
import { isWindowsRelease } from './package-root.ts';
import { writePrivateFileAtomic } from './private-file.ts';
import type { MessageArgs, MessageKey } from './i18n/index.ts';
import type { App, PacingSettings } from './types.ts';
import { APPS, terminalSafe } from './types.ts';
import { THEME_MODES, type ThemeMode } from './ui.ts';
import { reworded, UserError } from './user-error.ts';

export interface AppConfig extends PacingSettings {
  /** App-specific options (e.g. Telegram apiId/apiHash, Viber adb serial). */
  options: Record<string, unknown>;
  /**
   * Accounts of this app that may run a batch at the same time (opt-in, default 1). Viber is
   * always 1: its accounts share the one Android device the adapter drives.
   */
  maxParallelAccounts: number;
}

export interface Config {
  /** Region used for numbers written without a country code (ISO2). */
  defaultRegion: string;
  dataDir: string;
  /** Reuse yes/not_found results younger than this. */
  maxAgeDays: number;
  /** Terminal theme: `auto` detects the background from COLORFGBG. */
  theme: ThemeMode;
  apps: Record<App, AppConfig>;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * Conservative starting points. Platforms do not publish limits; tune them
 * after a pilot run (see README).
 */
export const DEFAULT_APPS: Record<App, AppConfig> = {
  telegram: {
    enabled: true,
    batchSize: 10,
    dailyCap: 200,
    minIntervalMs: 2 * MINUTE,
    jitterMs: MINUTE,
    rateLimitCooldownMs: 6 * HOUR,
    errorCooldownMs: 10 * MINUTE,
    options: {},
    maxParallelAccounts: 1,
  },
  whatsapp: {
    enabled: true,
    batchSize: 20,
    dailyCap: 300,
    minIntervalMs: 2 * MINUTE,
    jitterMs: MINUTE,
    rateLimitCooldownMs: 6 * HOUR,
    errorCooldownMs: 10 * MINUTE,
    options: {},
    maxParallelAccounts: 1,
  },
  zalo: {
    enabled: true,
    batchSize: 1,
    // An estimate: one zca-js user reported a search lock at about 30 numbers a day; Zalo publishes no limit.
    dailyCap: 30,
    minIntervalMs: 30_000,
    jitterMs: 30_000,
    rateLimitCooldownMs: 24 * HOUR,
    errorCooldownMs: 10 * MINUTE,
    options: {},
    maxParallelAccounts: 1,
  },
  viber: {
    enabled: false,
    batchSize: 100,
    dailyCap: 1000,
    minIntervalMs: 30 * MINUTE,
    jitterMs: 10 * MINUTE,
    rateLimitCooldownMs: 12 * HOUR,
    errorCooldownMs: 10 * MINUTE,
    options: {},
    maxParallelAccounts: 1,
  },
  line: {
    enabled: false,
    batchSize: 1,
    dailyCap: 50,
    minIntervalMs: 2 * MINUTE,
    jitterMs: MINUTE,
    rateLimitCooldownMs: 24 * HOUR,
    errorCooldownMs: 10 * MINUTE,
    options: {},
    maxParallelAccounts: 1,
  },
  // Threema Gateway publishes no lookup limit: these are conservative guesses (docs/threema-setup.md).
  threema: {
    enabled: false,
    batchSize: 1,
    dailyCap: 100,
    minIntervalMs: 5_000,
    jitterMs: 5_000,
    rateLimitCooldownMs: HOUR,
    errorCooldownMs: 10 * MINUTE,
    options: {},
    maxParallelAccounts: 1,
  },
  // The Matrix identity-server lookup publishes no rate limit: these are conservative guesses (docs/matrix-setup.md).
  matrix: {
    enabled: false,
    batchSize: 1,
    dailyCap: 100,
    minIntervalMs: 5_000,
    jitterMs: 5_000,
    rateLimitCooldownMs: 6 * HOUR,
    errorCooldownMs: 10 * MINUTE,
    options: { homeserver: 'https://matrix.org', identityServer: 'https://vector.im' },
    maxParallelAccounts: 1,
  },
};

/** The daily cap an app starts with, and whether `dailyCap` is above it: a higher one makes a blocked account more likely. */
export function compareDailyCap(app: App, dailyCap: number): { standard: number; above: boolean } {
  const standard = DEFAULT_APPS[app].dailyCap;
  return { standard, above: dailyCap > standard };
}

export const DEFAULT_CONFIG_FILE = 'checker.config.json';

/** Environment variable that switches the CLI to release mode: config and data live in this directory. */
export const HOME_ENV = 'PHONE_APP_CHECKER_HOME';

/**
 * libphonenumber is only needed to validate `defaultRegion` when a config file is loaded; keep it
 * off the `--help` / `-V` path (r2 §4.9; same pattern as src/phone.ts). CJS entry keeps this sync.
 */
type Lib = { isSupportedCountry: typeof isSupportedCountry };
let lib: Lib | undefined;
const lp = (): Lib => (lib ??= createRequire(import.meta.url)('libphonenumber-js/max') as Lib);

const PACING_KEYS = [
  'batchSize',
  'dailyCap',
  'minIntervalMs',
  'jitterMs',
  'rateLimitCooldownMs',
  'errorCooldownMs',
] as const;

/** Settings counted in whole numbers: a fractional batch size or daily cap would leave an empty batch. */
const WHOLE_NUMBER_KEYS: readonly string[] = ['batchSize', 'dailyCap'];

/** A wait longer than a year is a typo (an extra zero, microseconds for milliseconds) and would hang a run. */
const MAX_DURATION_MS = 365 * 24 * 60 * MINUTE;

const TOP_LEVEL_KEYS = ['configVersion', 'defaultRegion', 'dataDir', 'maxAgeDays', 'theme', 'apps'];

/** `configVersion` the binary writes and loads: a file without one predates versioning, so it is 1. */
export const CURRENT_CONFIG_VERSION = 3;

/**
 * Ordered, pure migrations: `CONFIG_STEPS[v - 1]` upgrades a version-`v` document to `v + 1`.
 * To add a migration: bump `CURRENT_CONFIG_VERSION`, append a step returning a new object
 * (rename/remove keys here; new optional keys need no step), and extend `TOP_LEVEL_KEYS` with
 * any new top-level name. Side effects stay in `loadConfig`, which backs up, writes and reports.
 */
const CONFIG_STEPS: readonly ((config: Record<string, unknown>) => Record<string, unknown>)[] = [
  // v1 (0.1.0) -> v2: declare the format version; every key keeps its meaning.
  (config) => ({ configVersion: 2, ...config }),
  // v2 (0.2.0) -> v3: the theme preference; every other key keeps its meaning.
  (config) => ({ theme: 'auto', ...config, configVersion: 3 }),
];

function configVersionOf(config: Record<string, unknown>): number {
  const version = config.configVersion;
  if (version === undefined) return 1;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new UserError('errCfgCount', [{ setting: 'configVersion' }], { message: 'configVersion must be a whole number (1, 2, ...)' });
  }
  return version;
}

/**
 * Pure config upgrade shared by `loadConfig` and the config writers: applies the steps the
 * document needs and stamps `configVersion`. Throws (plain, no prefix) when the file is newer
 * than this binary: the unknown keys could be credentials, so they are never silently dropped.
 */
export function migrateConfigObject(config: Record<string, unknown>): Record<string, unknown> {
  const version = configVersionOf(config);
  if (version > CURRENT_CONFIG_VERSION) {
    throw new UserError('errCfgNewer', [], {
      message: `the config file needs a newer version of this program (configVersion ${version}, supported ${CURRENT_CONFIG_VERSION}); upgrade instead of editing it`,
    });
  }
  let migrated = config;
  for (const step of CONFIG_STEPS.slice(version - 1)) migrated = step(migrated);
  return migrated;
}

/** Older backups a single file can accumulate; past that, the names belong to something else. */
const MAX_CONFIG_BACKUPS = 99;

/**
 * First-free `file.v<version>.bak` copy of `text`, mode 0600, created exclusively: an existing
 * backup is never overwritten (later runs get `-2`, `-3`, ... up to `MAX_CONFIG_BACKUPS`), and a
 * symlink is never followed.
 */
function writeConfigBackup(file: string, version: number, text: string): string {
  for (let suffix = 1; suffix <= MAX_CONFIG_BACKUPS; suffix += 1) {
    const backup = suffix === 1 ? `${file}.v${version}.bak` : `${file}.v${version}-${suffix}.bak`;
    try {
      const fd = openNoFollow(backup, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
      try {
        const data = Buffer.from(text);
        let written = 0;
        while (written < data.length) written += writeSync(fd, data, written);
        fchmodSync(fd, 0o600);
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      return backup;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') continue;
      try {
        unlinkSync(backup);
      } catch {
        // Nothing or only part of it was created; the real error is the one to report.
      }
      throw error;
    }
  }
  throw new Error(`${MAX_CONFIG_BACKUPS} backups of this config already exist; remove some before it can be upgraded`);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `message` is for the command line; the menu says `key`. */
function fail<K extends MessageKey>(message: string, key: K, ...args: MessageArgs<K>): never {
  throw new UserError(key, args, { message: `Config error: ${message}` });
}

/** 1-based place of a 0-based offset into `text`. */
function lineColumn(text: string, offset: number): { line: number; column: number } {
  const before = text.slice(0, offset);
  return { line: before.split('\n').length, column: before.length - before.lastIndexOf('\n') };
}

const CURLY_QUOTES = /[\u2018\u2019\u201C\u201D]/;

/**
 * Why JSON.parse gave up, without quoting the file. V8's message repeats the text around the error,
 * which in a config file can be an API hash. Only a position, or the one thing a non-technical user
 * is likely to have done (typed curly quotes in TextEdit), is reported.
 */
function failOnSyntax(file: string, text: string, error: unknown): never {
  const curly = CURLY_QUOTES.exec(text);
  if (curly !== null) {
    const at = lineColumn(text, curly.index);
    fail(`${file}: not valid JSON: curly quotes at line ${at.line}, column ${at.column}; use plain straight quotes (")`, 'errCfgQuotes', at);
  }
  const reason = error instanceof Error ? error.message : '';
  const position = /\bposition (\d+)/.exec(reason);
  if (position?.[1] === undefined) fail(`${file}: not valid JSON (check quotes, commas and braces near your last edit)`, 'errCfgSyntax');
  const at = lineColumn(text, Number(position[1]));
  fail(`${file}: not valid JSON at line ${at.line}, column ${at.column}`, 'errCfgSyntaxAt', at);
}

function mergeApp(app: App, base: AppConfig, raw: unknown): AppConfig {
  if (raw === undefined) return { ...base, options: { ...base.options } };
  if (!isPlainObject(raw)) fail(`apps.${app} must be an object`, 'errCfgGroup', { setting: `apps.${app}` });
  const input = raw;
  for (const key of Object.keys(input)) {
    if (key !== 'enabled' && key !== 'options' && key !== 'maxParallelAccounts' && !(PACING_KEYS as readonly string[]).includes(key)) {
      fail(`unknown setting "${key}" in apps.${app}`, 'errCfgUnknown', { setting: `apps.${app}.${key}` });
    }
  }
  const merged: AppConfig = { ...base, options: { ...base.options } };
  if (input.enabled !== undefined) {
    if (typeof input.enabled !== 'boolean') fail(`apps.${app}.enabled must be true/false`, 'errCfgSwitch', { setting: `apps.${app}.enabled` });
    merged.enabled = input.enabled;
  }
  for (const key of PACING_KEYS) {
    const value = input[key];
    const setting = `apps.${app}.${key}`;
    if (value === undefined) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      fail(`${setting} must be a non-negative number`, WHOLE_NUMBER_KEYS.includes(key) ? 'errCfgCount' : 'errCfgNumber', { setting });
    }
    if (WHOLE_NUMBER_KEYS.includes(key) && !Number.isInteger(value)) fail(`${setting} must be a whole number`, 'errCfgCount', { setting });
    if (!WHOLE_NUMBER_KEYS.includes(key) && value > MAX_DURATION_MS) {
      fail(`${setting} must be at most ${MAX_DURATION_MS} (one year, in milliseconds)`, 'errCfgTooLong', { setting, max: MAX_DURATION_MS });
    }
    merged[key] = value;
  }
  for (const key of ['batchSize', 'dailyCap', 'rateLimitCooldownMs'] as const) {
    if (merged[key] < 1) fail(`apps.${app}.${key} must be >= 1`, 'errCfgCount', { setting: `apps.${app}.${key}` });
  }
  const maxParallelAccounts = input.maxParallelAccounts;
  if (maxParallelAccounts !== undefined) {
    if (typeof maxParallelAccounts !== 'number' || !Number.isInteger(maxParallelAccounts) || maxParallelAccounts < 1) {
      fail(`apps.${app}.maxParallelAccounts must be a whole number >= 1`, 'errCfgCount', { setting: `apps.${app}.maxParallelAccounts` });
    }
    if (app === 'viber' && maxParallelAccounts > 1) {
      fail('apps.viber.maxParallelAccounts must be 1: all Viber accounts share the one Android device', 'errCfgViberOne');
    }
    merged.maxParallelAccounts = maxParallelAccounts;
  }
  if (input.options !== undefined) {
    if (!isPlainObject(input.options)) fail(`apps.${app}.options must be an object`, 'errCfgGroup', { setting: `apps.${app}.options` });
    Object.assign(merged.options, input.options);
  }
  return merged;
}

/**
 * The settings in a config document of the current version, checked and completed with the defaults; `dataDir` is still as
 * written. Throws a `Config error` on the first setting that cannot be used. Whatever writes a config runs it first: a
 * file it refuses would keep every command, the menu included, from starting.
 */
export function readConfigObject(raw: Record<string, unknown>): Config {
  for (const key of Object.keys(raw)) {
    if (!TOP_LEVEL_KEYS.includes(key)) fail(`unknown setting "${key}"`, 'errCfgUnknown', { setting: key });
  }
  const defaultRegion = raw.defaultRegion ?? 'VN';
  if (typeof defaultRegion !== 'string' || !/^[A-Z]{2}$/.test(defaultRegion)) {
    fail('defaultRegion must be a 2-letter country code such as "VN"', 'errCfgRegion');
  }
  // "UK" is not ISO (the United Kingdom is "GB"): an unknown code would silently mark every
  // national number in the CSV invalid.
  if (!lp().isSupportedCountry(defaultRegion)) fail(`defaultRegion "${defaultRegion}" is not a known country code (for example VN, SG, US, GB)`, 'errCfgRegion');
  const dataDir = raw.dataDir ?? './data';
  if (typeof dataDir !== 'string' || dataDir.trim() === '') fail('dataDir must be a non-empty string', 'errCfgDataDir');
  const maxAgeDays = raw.maxAgeDays ?? 30;
  if (typeof maxAgeDays !== 'number' || !Number.isFinite(maxAgeDays) || maxAgeDays < 0) {
    fail('maxAgeDays must be a non-negative number', 'errCfgNumber', { setting: 'maxAgeDays' });
  }
  const theme = (raw.theme ?? 'auto') as ThemeMode;
  if (!(THEME_MODES as readonly string[]).includes(theme)) fail(`theme must be one of ${THEME_MODES.join(', ')}`, 'errCfgTheme', { choices: THEME_MODES.join(', ') });

  const rawApps = raw.apps ?? {};
  if (!isPlainObject(rawApps)) fail('apps must be an object', 'errCfgGroup', { setting: 'apps' });
  for (const key of Object.keys(rawApps)) {
    if (!(APPS as readonly string[]).includes(key)) fail(`unknown app "${key}" in apps`, 'errCfgUnknown', { setting: `apps.${key}` });
  }
  const apps = {} as Record<App, AppConfig>;
  for (const app of APPS) apps[app] = mergeApp(app, DEFAULT_APPS[app], rawApps[app]);
  return { defaultRegion, dataDir, maxAgeDays, theme, apps };
}

/** Config file that `loadConfig(path, home)` reads: an explicit `path` is cwd-relative, else `<home or cwd>/checker.config.json`. */
export function configFilePath(path?: string, home?: string): string {
  return path !== undefined ? resolve(path) : join(home === undefined ? process.cwd() : resolve(home), DEFAULT_CONFIG_FILE);
}

function sayUpgraded(backup: string): void {
  // A path from the user's disk can carry ESC/CR/LF/bidi: print a bounded, stripped copy.
  process.stderr.write(`Config migrated to format version ${CURRENT_CONFIG_VERSION}. The previous file was kept at ${terminalSafe(backup, 512)}\n`);
}

/**
 * Load config: built-in defaults overlaid by the JSON file when it exists.
 *
 * `home` undefined = source mode: the default file and a relative `dataDir` resolve against cwd. The Windows release refuses it.
 * `home` set = release mode: the default file is `<home>/checker.config.json` and a relative
 * `dataDir` is anchored at `<home>`. An explicit `path` is always cwd-relative.
 *
 * A file with an older `configVersion` (absent = 1) is upgraded in place: the original is kept
 * as `checker.config.json.v<old>.bak` (mode 0600, never overwritten) and `onUpgrade` hears its
 * name; by default one stderr line says it. A newer `configVersion` fails instead of downgrading.
 */
export function loadConfig(path?: string, home?: string, onUpgrade: (backup: string) => void = sayUpgraded): Config {
  if (home === undefined && isWindowsRelease()) {
    // The current folder of a double-click is the user's own: logins and numbers would end up there, and never be found again.
    throw new UserError('errNoLauncher', [], { message: `${HOME_ENV} is not set, so the program does not know where your data is. Start it with "Phone App Checker.cmd".` });
  }
  const base = home === undefined ? process.cwd() : resolve(home);
  const file = configFilePath(path, home);
  let raw: Record<string, unknown> = {};
  let text: string | undefined;
  if (existsSync(file)) {
    try {
      text = readFileSync(file, 'utf8');
    } catch (error) {
      fail(`${file}: cannot read (${(error as NodeJS.ErrnoException).code ?? 'read error'})`, 'errCfgRead');
    }
    try {
      // Notepad and some exporters save UTF-8 with a byte order mark, which JSON.parse rejects.
      raw = JSON.parse(text.replace(/^\uFEFF/, '')) as Record<string, unknown>;
    } catch (error) {
      failOnSyntax(file, text, error);
    }
  } else if (path !== undefined) {
    fail(`${file} not found`, 'fileNotFound', { path: file });
  }

  if (!isPlainObject(raw)) fail(`${file} must contain a JSON object`, 'errCfgShape');
  // An older file upgrades in memory first; it is only replaced once the result validates below,
  // so a bad setting never turns a readable file into a rewritten broken one.
  let upgrade: { version: number; text: string } | undefined;
  if (text !== undefined) {
    try {
      const version = configVersionOf(raw);
      if (version < CURRENT_CONFIG_VERSION) upgrade = { version, text };
      raw = migrateConfigObject(raw);
    } catch (error) {
      throw reworded(error, `Config error: ${file}: ${(error as Error).message}`);
    }
  }
  const config = readConfigObject(raw);

  if (upgrade !== undefined) {
    let backup: string;
    try {
      backup = writeConfigBackup(file, upgrade.version, upgrade.text);
      writePrivateFileAtomic(file, `${JSON.stringify(raw, null, 2)}\n`);
    } catch (error) {
      fail(`${file}: cannot save the upgraded config (${(error as NodeJS.ErrnoException).code ?? (error as Error).message})`, 'errCfgNotUpgraded');
    }
    onUpgrade(backup);
  }

  return { ...config, dataDir: resolve(base, config.dataDir) };
}

/** Account names become directory names, so keep them to a safe alphabet. */
const ACCOUNT_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;


export function assertAccountName(name: string): void {
  if (!ACCOUNT_NAME_PATTERN.test(name)) {
    throw new UserError('accountNameInvalid', [], {
      message: `Invalid account name "${name}": use 1-32 letters, digits, "-" or "_", starting with a letter or digit`,
    });
  }
  if (IS_WINDOWS && isDeviceName(name)) {
    throw new UserError('accountNameDevice', [{ name }], { message: `Invalid account name "${name}": Windows keeps this name for a device; choose another one` });
  }
}

/** Private directory holding one account's session files: <dataDir>/sessions/<app>/<name>. */
export function accountDirPath(config: Config, app: App, name: string): string {
  assertAccountName(name);
  return join(config.dataDir, 'sessions', app, name);
}

/** Create the account directory (mode 700) and return its path. */
export function ensureAccountDir(config: Config, app: App, name: string): string {
  const dir = accountDirPath(config, app, name);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  return dir;
}

/** Marks an account directory whose login was given up and that could not be deleted yet (see `discardLogin`). */
export const DISCARDED_LOGIN = 'login-discarded';

/** Names of accounts that have a session directory for the app, sorted. */
export function listAccountNames(config: Config, app: App): string[] {
  const root = join(config.dataDir, 'sessions', app);
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && ACCOUNT_NAME_PATTERN.test(entry.name) && !existsSync(join(root, entry.name, DISCARDED_LOGIN)))
    .map((entry) => entry.name)
    .sort();
}
