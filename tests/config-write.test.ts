import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { compareDailyCap, CURRENT_CONFIG_VERSION, DEFAULT_APPS, loadConfig } from '../src/config.ts';
import { parseDailyCap, parseTelegramApiHash, parseTelegramApiId, saveAppSettings, saveTelegramCredentials, saveTheme } from '../src/config-write.ts';
import { readTelegramCredentials } from '../src/adapters/telegram-credentials.ts';

const HASH = '0123456789abcdef0123456789abcdef';
let dir: string;
let file: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pac-config-write-'));
  file = join(dir, 'checker.config.json');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('parseTelegramApiId / parseTelegramApiHash', () => {
  it('accepts digits only for the api_id', () => {
    expect(parseTelegramApiId(' 1234567 ')).toBe(1234567);
    for (const bad of ['', '0', '-5', '12.5', '1e6', '12ab', '١٢٣', '123456789012345', '+1']) expect(parseTelegramApiId(bad), bad).toBeUndefined();
  });

  it('accepts exactly 32 hex characters for the api_hash, normalised to lower case', () => {
    expect(parseTelegramApiHash(` ${HASH.toUpperCase()} `)).toBe(HASH);
    for (const bad of ['', HASH.slice(1), `${HASH}0`, `${HASH.slice(1)}g`, `${HASH.slice(2)} x`, '"' + HASH.slice(2) + '"']) {
      expect(parseTelegramApiHash(bad), bad).toBeUndefined();
    }
  });
});

describe('saveTelegramCredentials', () => {
  it('keeps every other setting, writes owner-only, and the result loads and is read back', () => {
    writeFileSync(file, JSON.stringify({ defaultRegion: 'SG', apps: { zalo: { enabled: false }, telegram: { dailyCap: 7, options: { apiId: null, apiHash: null, other: 'kept' } } } }), { mode: 0o644 });
    saveTelegramCredentials(file, 1234567, HASH);
    const written = JSON.parse(readFileSync(file, 'utf8'));
    expect(written).toEqual({
      configVersion: CURRENT_CONFIG_VERSION,
      defaultRegion: 'SG',
      theme: 'auto',
      apps: { zalo: { enabled: false }, telegram: { dailyCap: 7, options: { apiId: 1234567, apiHash: HASH, other: 'kept' } } },
    });
    expect(statSync(file).mode & 0o777).toBe(0o600);
    const config = loadConfig(file);
    expect(config.defaultRegion).toBe('SG');
    expect(config.apps.telegram.dailyCap).toBe(7);
    expect(readTelegramCredentials(config.apps.telegram.options, {})).toEqual({ apiId: 1234567, apiHash: HASH });
    // No temporary file left behind; the original, still in the first format, is kept.
    expect(readdirSync(dir)).toEqual(['checker.config.json', 'checker.config.json.v1.bak']);
  });

  it('creates the file when it is missing, and tolerates a byte order mark', () => {
    saveTelegramCredentials(file, 42, HASH);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
      configVersion: CURRENT_CONFIG_VERSION,
      theme: 'auto',
      apps: { telegram: { options: { apiId: 42, apiHash: HASH } } },
    });
    writeFileSync(file, `\uFEFF${JSON.stringify({ maxAgeDays: 3 })}`);
    saveTelegramCredentials(file, 43, HASH);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
      configVersion: CURRENT_CONFIG_VERSION,
      theme: 'auto',
      maxAgeDays: 3,
      apps: { telegram: { options: { apiId: 43, apiHash: HASH } } },
    });
  });

  it('refuses a file written by a newer version instead of stamping it older', () => {
    writeFileSync(file, JSON.stringify({ configVersion: CURRENT_CONFIG_VERSION + 1, apps: { telegram: {} } }));
    const before = readFileSync(file, 'utf8');
    expect(() => saveTelegramCredentials(file, 1, HASH)).toThrow(/needs a newer version/);
    expect(readFileSync(file, 'utf8')).toBe(before);
  });

  it('refuses a config that is not valid JSON or has the wrong shape, leaving it untouched and never quoting it', () => {
    const cases: [string, RegExp][] = [
      [`{ "apps": { "telegram": { "options": { "apiHash": "${HASH}" } } `, /not valid JSON/],
      ['[1, 2]', /JSON object/],
      ['{ "apps": 5 }', /"apps"/],
      ['{ "apps": { "telegram": [] } }', /"apps.telegram"/],
      ['{ "apps": { "telegram": { "options": "x" } } }', /"apps.telegram.options"/],
    ];
    for (const [text, message] of cases) {
      writeFileSync(file, text);
      let thrown: unknown;
      try {
        saveTelegramCredentials(file, 1, HASH);
      } catch (error) {
        thrown = error;
      }
      expect((thrown as Error).message).toMatch(message);
      expect((thrown as Error).message).not.toContain(HASH);
      expect(readFileSync(file, 'utf8')).toBe(text);
    }
    expect(readdirSync(dir)).toEqual(['checker.config.json']);
  });

  it('replaces a symlink at the target instead of writing through it', () => {
    const elsewhere = join(dir, 'elsewhere.json');
    writeFileSync(elsewhere, '{}');
    symlinkSync(elsewhere, file);
    saveTelegramCredentials(file, 5, HASH);
    expect(readFileSync(elsewhere, 'utf8')).toBe('{}');
    expect(JSON.parse(readFileSync(file, 'utf8')).apps.telegram.options.apiId).toBe(5);
  });

  it('fails clearly when the directory does not exist, without a stray temporary file', () => {
    mkdirSync(join(dir, 'sub'));
    expect(() => saveTelegramCredentials(join(dir, 'missing', 'c.json'), 1, HASH)).toThrow();
    expect(readdirSync(join(dir, 'sub'))).toEqual([]);
  });
});

describe('a config still in an older format', () => {
  const OLD = `${JSON.stringify({ configVersion: 2, defaultRegion: 'SG' }, null, 2)}\n`;

  it.each([
    ['saveTheme', () => saveTheme(file, 'dark')],
    ['saveTelegramCredentials', () => saveTelegramCredentials(file, 7, HASH)],
  ])('%s keeps the original as a backup before writing the new format', (_name, save) => {
    writeFileSync(file, OLD);
    save();
    expect(readFileSync(`${file}.v2.bak`, 'utf8')).toBe(OLD);
    expect(statSync(`${file}.v2.bak`).mode & 0o777).toBe(0o600);
    expect(loadConfig(file).defaultRegion).toBe('SG');
    // The next save finds the current format: no second backup.
    save();
    expect(readdirSync(dir)).toEqual(['checker.config.json', 'checker.config.json.v2.bak']);
  });

  it('is left untouched, with the reason, when 99 backups are there already', () => {
    writeFileSync(file, OLD);
    const taken = Array.from({ length: 99 }, (_, i) => `checker.config.json.v2${i === 0 ? '' : `-${i + 1}`}.bak`);
    for (const name of taken) writeFileSync(join(dir, name), 'earlier');
    expect(() => loadConfig(file)).toThrow(/99 backups of this config already exist; remove some/);
    expect(readFileSync(file, 'utf8')).toBe(OLD);
    expect(readdirSync(dir).sort()).toEqual(['checker.config.json', ...taken].sort());
    rmSync(join(dir, 'checker.config.json.v2-99.bak'));
    loadConfig(file, undefined, () => {});
    expect(readFileSync(join(dir, 'checker.config.json.v2-99.bak'), 'utf8')).toBe(OLD);
  });

  it('is left untouched when it is not valid', () => {
    const invalid = JSON.stringify({ configVersion: 2, maxAgeDays: 'soon' });
    writeFileSync(file, invalid);
    expect(() => saveTheme(file, 'dark')).toThrow(/maxAgeDays/);
    expect(readFileSync(file, 'utf8')).toBe(invalid);
    expect(readdirSync(dir)).toEqual(['checker.config.json']);
  });
});

describe('saveTheme', () => {
  it('writes the theme, keeps every other setting, and the file stays owner-only', () => {
    writeFileSync(file, JSON.stringify({ defaultRegion: 'SG', apps: { zalo: { enabled: false } } }));
    saveTheme(file, 'light');
    const written = JSON.parse(readFileSync(file, 'utf8'));
    expect(written).toEqual({ configVersion: CURRENT_CONFIG_VERSION, defaultRegion: 'SG', theme: 'light', apps: { zalo: { enabled: false } } });
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(loadConfig(file).theme).toBe('light');
    expect(readdirSync(dir)).toEqual(['checker.config.json', 'checker.config.json.v1.bak']);
  });

  it('creates the file when it is missing', () => {
    saveTheme(file, 'dark');
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ configVersion: CURRENT_CONFIG_VERSION, theme: 'dark' });
  });

  it.each([['bad JSON', '{ "theme"'], ['not an object', '[1]']])('refuses %s without touching it', (_name, text) => {
    writeFileSync(file, text);
    expect(() => saveTheme(file, 'dark')).toThrow();
    expect(readFileSync(file, 'utf8')).toBe(text);
  });

  it('refuses a value outside the theme modes and a file written by a newer version', () => {
    saveTheme(file, 'auto');
    expect(() => saveTheme(file, 'neon' as never)).toThrow(/theme must be one of/);
    writeFileSync(file, JSON.stringify({ configVersion: CURRENT_CONFIG_VERSION + 1 }));
    const before = readFileSync(file, 'utf8');
    expect(() => saveTheme(file, 'dark')).toThrow(/needs a newer version/);
    expect(readFileSync(file, 'utf8')).toBe(before);
  });
});

describe('saveAppSettings', () => {
  it('changes only what it is given, for one app, and the result loads', () => {
    writeFileSync(file, JSON.stringify({ configVersion: CURRENT_CONFIG_VERSION, maxAgeDays: 7, apps: { zalo: { batchSize: 1, dailyCap: 100 }, telegram: { options: { apiId: 1, apiHash: HASH } } } }), { mode: 0o644 });
    saveAppSettings(file, 'zalo', { dailyCap: 30 });
    saveAppSettings(file, 'line', { enabled: true });
    saveAppSettings(file, 'telegram', { enabled: false, dailyCap: 50 });
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
      configVersion: CURRENT_CONFIG_VERSION,
      maxAgeDays: 7,
      apps: { zalo: { batchSize: 1, dailyCap: 30 }, telegram: { options: { apiId: 1, apiHash: HASH }, enabled: false, dailyCap: 50 }, line: { enabled: true } },
    });
    expect(loadConfig(file).apps).toMatchObject({ zalo: { enabled: true, dailyCap: 30 }, line: { enabled: true, dailyCap: 50 }, telegram: { enabled: false, dailyCap: 50 } });
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(readdirSync(dir)).toEqual(['checker.config.json']);
  });

  it('keeps the original of a file in an older format, like every other change of it', () => {
    const original = JSON.stringify({ apps: { zalo: { dailyCap: 100 } } });
    writeFileSync(file, original);
    saveAppSettings(file, 'zalo', { dailyCap: 20 });
    expect(readFileSync(`${file}.v1.bak`, 'utf8')).toBe(original);
    expect(loadConfig(file).apps.zalo.dailyCap).toBe(20);
  });

  it('never writes a file the program could not start with', () => {
    const original = JSON.stringify({ configVersion: CURRENT_CONFIG_VERSION, apps: { zalo: { dailyCap: 30 }, viber: { maxParallelAccounts: 2 } } });
    writeFileSync(file, original);
    for (const dailyCap of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => saveAppSettings(file, 'zalo', { dailyCap }), String(dailyCap)).toThrow('The daily limit must be a whole number, 1 or more.');
    }
    // Another setting is wrong already: refused with its name, instead of saved along.
    expect(() => saveAppSettings(file, 'zalo', { enabled: false })).toThrow(/apps\.viber\.maxParallelAccounts/);
    expect(readFileSync(file, 'utf8')).toBe(original);
    expect(readdirSync(dir)).toEqual(['checker.config.json']);
  });

  it('creates a missing file', () => {
    saveAppSettings(file, 'viber', { enabled: true });
    expect(loadConfig(file).apps.viber.enabled).toBe(true);
  });
});

describe('daily limits typed by a person', () => {
  it('are whole numbers from 1', () => {
    expect(parseDailyCap(' 30 ')).toBe(30);
    for (const bad of ['', '0', '-5', '1.5', '1e3', '30 a day', '99999999999999999999']) expect(parseDailyCap(bad), bad).toBeUndefined();
  });

  it('can be compared with what the app starts with', () => {
    const standard = DEFAULT_APPS.zalo.dailyCap;
    expect(compareDailyCap('zalo', standard)).toEqual({ standard, above: false });
    expect(compareDailyCap('zalo', standard + 1)).toEqual({ standard, above: true });
  });
});
