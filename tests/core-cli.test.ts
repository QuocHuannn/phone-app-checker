import { existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { Writable } from 'node:stream';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProgram, main, type CliDeps } from '../src/cli.ts';
import { translator } from '../src/i18n/index.ts';
import { CURRENT_CONFIG_VERSION } from '../src/config.ts';
import { DOCTOR_FOOTER } from '../src/doctor.ts';
import { localDay, nextLocalMidnight, Store } from '../src/store.ts';
import { APPS, AccountBanned, type Adapter, type App, type CheckStatus } from '../src/types.ts';
import { displayWidth, formatLocalTime } from '../src/ui.ts';
import { COLS, REPORT_HEADER, reportLine } from './helpers/report-rows.ts';
import { expectMode } from './helpers/modes.ts';
import { allow, deny } from './helpers/permissions.ts';

const NOW = Date.UTC(2026, 9, 8, 5, 0, 0);
const ISO = '2026-10-08T05:00:00.000Z';

const CSV = ['name,phone', 'An,0901234567', 'Binh,+65 9123 4567', 'Chi,abc', 'Dung,090 123 4567', ''].join('\n');

interface Env {
  dir: string;
  csv: string;
  out: string;
  config: string;
  calls: string[];
  logs: string[];
  printed: string[];
  exits: number[];
  hupListeners: number;
}

let env: Env;

beforeEach(() => {
  const dir = mkdtempSync(join(tmpdir(), 'checker-cli-'));
  const config = join(dir, 'config.json');
  writeFileSync(
    config,
    JSON.stringify({
      defaultRegion: 'VN',
      dataDir: join(dir, 'data'),
      apps: {
        telegram: { enabled: true, batchSize: 5, minIntervalMs: 0, jitterMs: 0 },
        whatsapp: { enabled: false },
        zalo: { enabled: true, batchSize: 5, minIntervalMs: 0, jitterMs: 0 },
      },
    }),
  );
  writeFileSync(join(dir, 'customers.csv'), CSV);
  mkdirSync(join(dir, 'data', 'sessions', 'telegram', 'a'), { recursive: true });
  mkdirSync(join(dir, 'data', 'sessions', 'zalo', 'z'), { recursive: true });
  env = {
    dir,
    csv: join(dir, 'customers.csv'),
    out: join(dir, 'report.csv'),
    config,
    calls: [],
    logs: [],
    printed: [],
    exits: [],
    hupListeners: process.listenerCount('SIGHUP'),
  };
});

afterEach(() => {
  rmSync(env.dir, { recursive: true, force: true });
});

function fakeAdapter(app: App, options: { banned?: boolean; loginFails?: boolean } = {}): Adapter {
  return {
    app,
    async login(ctx) {
      if (options.loginFails) throw new Error('OTP rejected');
      writeFileSync(join(ctx.accountDir, 'creds.json'), '{}');
    },
    async open() {
      return {
        async check(batch) {
          env.calls.push(`${app}:${batch.length}`);
          if (options.banned) throw new AccountBanned('logged out');
          return new Map<string, CheckStatus>(batch.map((n) => [n.e164, n.country === 'VN' ? 'yes' : 'not_found']));
        },
        async close() {},
      };
    },
  };
}

async function run(args: string[], adapters: Partial<Record<App, Adapter>> = {}): Promise<void> {
  const program = createProgram({
    loadAdapter: async (app) => adapters[app] ?? fakeAdapter(app),
    now: () => NOW,
    sleep: async () => {},
    random: () => 0,
    lifecycleDir: join(env.dir, 'lifecycle'),
    log: (message) => env.logs.push(message),
    print: (text) => env.printed.push(text),
    exit: (code) => {
      env.exits.push(code);
    },
  });
  await program.parseAsync(['--config', env.config, ...args], { from: 'user' });
}

const REPORT = [
  REPORT_HEADER,
  reportLine({
    input: '0901234567',
    e164: '+84901234567',
    country: 'VN',
    statuses: { telegram: 'yes', zalo: 'yes' },
    otherwise: 'skipped',
    lastChecked: ISO,
    checked: { telegram: ISO, zalo: ISO },
    stale: { telegram: 'no', zalo: 'no' },
  }),
  reportLine({
    input: '+65 9123 4567',
    e164: '+6591234567',
    country: 'SG',
    statuses: { telegram: 'not_found' },
    otherwise: 'skipped',
    lastChecked: ISO,
    checked: { telegram: ISO },
    stale: { telegram: 'no' },
  }),
  reportLine({ input: 'abc', e164: '', country: '', statuses: {}, otherwise: 'invalid' }),
  '',
].join('\n');

describe('check', () => {
  it('reads the CSV, checks enabled apps and writes the report and summary', async () => {
    await run(['check', env.csv, '--out', env.out]);

    expect(readFileSync(env.out, 'utf8')).toBe(REPORT);
    expect(env.calls.sort()).toEqual(['telegram:2', 'zalo:1']);
    const summary = env.printed.join('\n');
    expect(summary).toContain('Numbers: 3 unique (2 valid, 1 invalid)');
    expect(summary).toContain('Registered (yes) by country');
    const logs = env.logs.join('\n');
    expect(logs).toContain('column "phone"');
    expect(logs).toContain('1 duplicate merged');
    expect(logs).not.toContain('+84901234567');
  });

  it('does not check numbers again on a second run', async () => {
    await run(['check', env.csv, '--out', env.out]);
    env.calls.length = 0;
    await run(['check', env.csv, '--out', env.out]);
    expect(env.calls).toEqual([]);
    expect(readFileSync(env.out, 'utf8')).toBe(REPORT);
  });

  it('re-checks everything with --max-age 0', async () => {
    await run(['check', env.csv, '--out', env.out]);
    env.calls.length = 0;
    await run(['check', env.csv, '--out', env.out, '--max-age', '0']);
    expect(env.calls.sort()).toEqual(['telegram:2', 'zalo:1']);
  });

  it('limits the apps with --apps; other columns are skipped', async () => {
    await run(['check', env.csv, '--out', env.out, '--apps', 'telegram']);
    expect(env.calls).toEqual(['telegram:2']);
    expect(readFileSync(env.out, 'utf8').split('\n')[1]).toBe(
      reportLine({ input: '0901234567', e164: '+84901234567', country: 'VN', statuses: { telegram: 'yes' }, otherwise: 'skipped', lastChecked: ISO, checked: { telegram: ISO }, stale: { telegram: 'no' } }),
    );
  });

  it('picks the first phone-like column automatically and honours --column', async () => {
    writeFileSync(env.csv, 'id,first,second\n1,0901234567,0912345678\n');
    await run(['check', env.csv, '--out', env.out, '--apps', 'telegram']);
    expect(readFileSync(env.out, 'utf8').split('\n')[1]).toContain('0901234567,+84901234567,VN,yes');
    await run(['check', env.csv, '--out', env.out, '--apps', 'telegram', '--column', 'second']);
    // Other people: the result of the first column is not replaced by theirs.
    expect(readFileSync(env.out, 'utf8').split('\n')[1]).toContain('+84901234567');
    expect(readFileSync(join(env.dir, 'report-2.csv'), 'utf8').split('\n')[1]).toContain('0912345678,+84912345678,VN,yes');
  });

  describe('terminal output of untrusted CSV titles', () => {
    const ESC = String.fromCharCode(27);
    /** Control characters in this output would let a customer's file rewrite what the operator reads. */
    const FORBIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/;

    function hostileCsv(title: string): string {
      return `id,"${title.replace(/"/g, '""')}"\n1,0901234567\n`;
    }

    it.each(['check', 'report'])('%s: success logging strips escapes, bidi and newlines from the phone title and caps it', async (command) => {
      const title =
        `${ESC}[2K${ESC}[1A${ESC}]0;pwned\u0007phone\u202e evil\nforged: Report written to /etc/passwd\r${ESC}[31m` + 'x'.repeat(200);
      writeFileSync(env.csv, hostileCsv(title));
      await run([command, env.csv, '--out', env.out, '--apps', 'telegram']);
      const line = env.logs.find((entry) => entry.includes('using column'));
      expect(line).toBeDefined();
      expect(line).not.toMatch(FORBIDDEN);
      expect(line).not.toContain('pwned');
      expect(line).toContain('column "phone');
      expect(line).toContain('...'); // 200 x characters: capped
      expect(line).not.toContain('x'.repeat(100));
      // one physical line: no forged second diagnostic
      expect(line!.includes('\n')).toBe(false);
    });

    // Windows gives no file such a name: control characters are not allowed in one.
    it.skipIf(process.platform === 'win32').each(['check', 'report'])('%s: success logging prints a hostile CSV/report pathname as one control-free bounded line', async (command) => {
      const hostile = `evil${ESC}[2K${ESC}]0;pwned\u0007\r\nforged: Report written to etc\u202e${ESC}[31m-${'y'.repeat(100)}.csv`;
      const csv = join(env.dir, hostile);
      const out = join(env.dir, `out${ESC}[1A\r\n\u202eforged.csv`);
      writeFileSync(csv, 'id,phone\n1,0901234567\n');
      await run([command, csv, '--out', out, '--apps', 'telegram']);
      const used = env.logs.find((entry) => entry.includes('using column'));
      const written = env.logs.find((entry) => entry.startsWith('Report written to'));
      expect(used).toBeDefined();
      expect(written).toBeDefined();
      for (const line of [used!, written!]) {
        expect(line).not.toMatch(FORBIDDEN);
        expect(line).not.toContain('pwned');
        expect(line.includes('\n')).toBe(false);
        expect(line.includes('\r')).toBe(false);
      }
      expect(used).toContain('evil');
      expect(used).toContain('forged: Report written to etc'); // text survives, but only inside this one line
      expect(used!.startsWith(env.dir.slice(0, 20))).toBe(true);
      expect(written).toContain('forged.csv');
      expect(existsSync(out)).toBe(true); // the real (hostile) path was still the one used for the file operations
    });

    it('caps a very long pathname in the success log', async () => {
      const deep = join(env.dir, 'd'.repeat(100), 'e'.repeat(100), 'f'.repeat(100), 'g'.repeat(100), 'h'.repeat(100), 'i'.repeat(100));
      mkdirSync(deep, { recursive: true });
      const csv = join(deep, 'customers.csv');
      writeFileSync(csv, 'id,phone\n1,0901234567\n');
      await run(['check', csv, '--out', env.out, '--apps', 'telegram']);
      const used = env.logs.find((entry) => entry.includes('using column'))!;
      expect(used.split(': using column')[0]!.length).toBeLessThanOrEqual(515);
      expect(used).toContain('...: using column');
    });

    it('hides a digit-heavy title (a first row that is data) instead of echoing it', async () => {
      writeFileSync(env.csv, 'Zalo 0912 345 678,x\n0901234567,y\n');
      await run(['check', env.csv, '--out', env.out, '--apps', 'telegram', '--column', '1']);
      const logs = env.logs.join('\n');
      expect(logs).not.toContain('0912');
    });

    it('an error that quotes the file never carries an escape sequence to the terminal', async () => {
      const seen: string[] = [];
      const spy = (...args: unknown[]) => void seen.push(args.join(' '));
      const original = console.error;
      console.error = spy;
      try {
        const code = await main(['--config', env.config, 'check', env.csv, '--column', `${ESC}[2Jnope\u202e`, '--out', env.out], {
          loadAdapter: async (app) => fakeAdapter(app),
          lifecycleDir: join(env.dir, 'lifecycle'),
        });
        expect(code).toBe(1);
      } finally {
        console.error = original;
      }
      expect(seen.join('\n')).toContain('not found');
      expect(seen.join('\n')).not.toMatch(FORBIDDEN);
    });
  });

  it('refuses to overwrite the input file and rejects unknown apps', async () => {
    await expect(run(['check', env.csv, '--out', env.csv])).rejects.toThrow(/differ/);
    await expect(run(['check', env.csv, '--apps', 'telegram,signal'])).rejects.toThrow(/Unknown app "signal"/);
    expect(readFileSync(env.csv, 'utf8')).toBe(CSV);
  });

  it('warns when an app has no account and leaves its column unknown', async () => {
    rmSync(join(env.dir, 'data', 'sessions', 'zalo'), { recursive: true });
    await run(['check', env.csv, '--out', env.out]);
    expect(env.logs.join('\n')).toContain('login zalo');
    expect(readFileSync(env.out, 'utf8').split('\n')[1]).toBe(
      reportLine({ input: '0901234567', e164: '+84901234567', country: 'VN', statuses: { telegram: 'yes', zalo: 'unknown' }, otherwise: 'skipped', lastChecked: ISO, checked: { telegram: ISO }, stale: { telegram: 'no' } }),
    );
    // An app without an account is not "done": the run says so, with the reason, and still exits 0.
    const logs = env.logs.join('\n');
    expect(logs).toContain('INCOMPLETE');
    expect(logs).toContain('no_accounts');
    expect(logs).toMatch(/zalo: needed 1, attempted 0, conclusive 0, inconclusive 1/);
    expect(logs).not.toMatch(/remaining \d+ \(done\)/);
  });

  it('prints no INCOMPLETE banner when every needed check was conclusive', async () => {
    await run(['check', env.csv, '--out', env.out]);
    const logs = env.logs.join('\n');
    expect(logs).not.toContain('INCOMPLETE');
    expect(logs).toMatch(/telegram: needed 2, attempted 2, conclusive 2, inconclusive 0, no answer 0 \(all conclusive\)/);
  });

  it('fails before opening the store when no entry is a valid number', async () => {
    writeFileSync(env.csv, 'phone\nabc\n123\n');
    await expect(run(['check', env.csv, '--out', env.out])).rejects.toThrow(/no valid phone numbers \(2 invalid\)/);
    expect(existsSync(join(env.dir, 'data', 'checker.db'))).toBe(false);
    expect(existsSync(env.out)).toBe(false);
    expect(env.calls).toEqual([]);
  });

  it('says which numbers were attempted, were conclusive or stay inconclusive, and keeps an older answer', async () => {
    // Seed a 40-day-old not_found for the first number, then let the platform answer unknown for it.
    const first = '+84901234567';
    const store = Store.open(join(env.dir, 'data'));
    store.saveResults('telegram', new Map([[first, 'not_found']]), NOW - 40 * 24 * 60 * 60 * 1000);
    store.close();
    await run(['check', env.csv, '--out', env.out, '--apps', 'telegram'], {
      telegram: {
        app: 'telegram',
        async login() {},
        async open() {
          return { check: async () => new Map(), close: async () => {} };
        },
      },
    });
    const logs = env.logs.join('\n');
    expect(logs).toMatch(/telegram: needed 2, attempted 2, conclusive 0, inconclusive 2, 1 keep an older result, no answer 0 \(finished, NOT conclusive\)/);
    expect(logs).toContain('INCOMPLETE');
    expect(logs).toContain('unknown answers: 2');
    expect(logs).not.toMatch(/remaining \d+ \(done\)/);
    // The old not_found survives (an unknown never overwrites it), flagged stale with its own timestamp.
    const row = readFileSync(env.out, 'utf8').split('\n')[1]?.split(',') ?? [];
    const old = new Date(NOW - 40 * 24 * 60 * 60 * 1000).toISOString();
    expect(row[COLS.statuses]).toBe('not_found');
    expect(row[COLS.lastChecked]).toBe(old);
    expect(row[COLS.checked]).toBe(old);
    expect(row[COLS.stale]).toBe('yes');
    // The second number never got an answer: unknown, no observation time, no stale flag.
    const second = readFileSync(env.out, 'utf8').split('\n')[2]?.split(',') ?? [];
    expect(second.slice(COLS.statuses, COLS.statuses + 1)).toEqual(['unknown']);
    expect(second.slice(COLS.checked)).toEqual(Array(2 * APPS.length).fill(''));
  });
});

describe('a file with several phone columns', () => {
  it.each(['check', 'report'])('%s warns, but goes on, when the only phone column is titled as somebody else\'s', async (command) => {
    writeFileSync(env.csv, 'Tên,SĐT phụ huynh\nAn,0901234567\n');
    const warning = 'The column "SĐT phụ huynh" looks like somebody else\'s number, not the customer\'s. Continue only if these people agreed to be checked.';
    await run([command, env.csv, '--out', env.out, '--apps', 'telegram']);
    expect(env.logs).toContain(warning);
    expect(existsSync(env.out)).toBe(true);
    env.logs.length = 0;
    await run([command, env.csv, '--out', env.out, '--apps', 'telegram', '--column', '2']);
    expect(env.logs).not.toContain(warning);
  });

  it.each(['check', 'report'])('%s refuses to guess between somebody else\'s column and an unmarked one full of numbers', async (command) => {
    writeFileSync(env.csv, 'Khách hàng,SĐT nhân viên\n0901234567,0987654321\n0912345678,0987654321\n');
    await expect(run([command, env.csv, '--out', env.out])).rejects.toThrow(/1 "Khách hàng", 2 "SĐT nhân viên"\. Name the right one with --column <number>/);
    expect(env.calls).toEqual([]);
    expect(existsSync(env.out)).toBe(false);
    await run([command, env.csv, '--out', env.out, '--column', '1']);
    expect(readFileSync(env.out, 'utf8')).toContain('+84901234567');
  });

  it.each(['check', 'report'])('%s names the others and how to switch', async (command) => {
    writeFileSync(env.csv, 'SĐT khách hàng,SĐT cửa hàng\n0901234567,0987654321\n');
    await run([command, env.csv, '--out', env.out, '--apps', 'telegram']);
    expect(env.logs).toContain('this file has other phone columns: 2 "SĐT cửa hàng"; make sure this is the right one, or switch with --column <number>');
  });
});

describe('report', () => {
  it('rebuilds the report from stored results without checking', async () => {
    await run(['check', env.csv, '--out', env.out]);
    rmSync(env.out);
    env.calls.length = 0;
    await run(['report', env.csv, '--out', env.out]);
    expect(env.calls).toEqual([]);
    expect(readFileSync(env.out, 'utf8')).toBe(REPORT);
  });

  it('marks results older than --max-age as stale without checking anything', async () => {
    await run(['check', env.csv, '--out', env.out]);
    rmSync(env.out);
    env.calls.length = 0;
    await run(['report', env.csv, '--out', env.out, '--max-age', '0']);
    const lines = readFileSync(env.out, 'utf8').split('\n');
    expect(lines[1]?.split(',').slice(COLS.stale)).toEqual(APPS.map((app) => ({ telegram: 'yes', zalo: 'yes' })[app as string] ?? ''));
    expect(env.printed.join('\n')).toContain('STALE: telegram 2, zalo 1');
    expect(env.calls).toEqual([]);
  });

  it('still writes the report for an input without a valid number, but warns and exits non-zero', async () => {
    writeFileSync(env.csv, 'phone\nabc\n123\n');
    try {
      await run(['report', env.csv, '--out', env.out]);
      expect(process.exitCode).toBe(1);
    } finally {
      process.exitCode = undefined;
    }
    expect(env.logs.join('\n')).toContain('WARNING: no valid phone numbers (2 invalid)');
    expect(readFileSync(env.out, 'utf8').split('\n')).toHaveLength(4);
  });
});

describe('accounts and account-reset', () => {
  it('lists usage, shows a banned account and clears it again', async () => {
    await run(['check', env.csv, '--out', env.out], { zalo: fakeAdapter('zalo', { banned: true }) });
    expect(readFileSync(env.out, 'utf8').split('\n')[1]).toContain(',yes,skipped,unknown,skipped,skipped,');

    env.printed.length = 0;
    await run(['accounts']);
    const listing = env.printed.join('\n');
    expect(listing).toMatch(/telegram\s+a\s+ready\s+2\/200/);
    expect(listing).toMatch(/zalo\s+z\s+DISABLED: logged out/);
    // The account that never completed a batch has no timing; the one that did shows average and last.
    expect(listing).toContain('batch time (avg / last)');
    expect(listing).toMatch(/zalo\s+z\s+DISABLED: logged out\s+1\/30\s+- \/ -/);
    expect(listing).toMatch(/telegram\s+a\s+ready\s+2\/200\s+\d+\.\ds \/ \d+\.\ds/);

    env.printed.length = 0;
    await run(['account-reset', 'zalo', 'z']);
    await run(['accounts']);
    expect(env.printed.join('\n')).toMatch(/zalo\s+z\s+ready/);
  });

  it('prints the reason of a disabled account without control characters, and not without end', async () => {
    const store = Store.open(join(env.dir, 'data'));
    store.saveAccount({ ...store.getAccount('zalo', 'z'), disabledReason: `\u001b[2Jbanned\u202e\r\n${'x'.repeat(1000)}` });
    store.close();
    await run(['accounts']);
    const listing = env.printed.join('\n');
    expect(listing).toContain('DISABLED: banned');
    expect(listing).not.toMatch(/[\u001b\u202e\r]/);
    expect(listing).not.toContain('x'.repeat(301));
  });

  it('says until when an account waits while the clock shows a day before the one it counts, and nothing else', async () => {
    const store = Store.open(join(env.dir, 'data'));
    const tomorrow = nextLocalMidnight(NOW);
    store.saveAccount({ ...store.getAccount('zalo', 'z'), day: localDay(tomorrow), usedToday: 3, cooldownUntil: NOW + 60_000 });
    store.saveAccount({ ...store.getAccount('telegram', 'a'), day: localDay(tomorrow), usedToday: 3, cooldownUntil: tomorrow + 60_000 });
    store.close();
    await run(['accounts']);
    const listing = env.printed.join('\n');
    expect(listing).toContain(`waits until ${formatLocalTime(tomorrow, translator(), NOW)}`);
    expect(listing).toMatch(/zalo\s+z\s+waits until .*3\/30/);
    // The later of the two counts.
    expect(listing).toMatch(/telegram\s+a\s+cooling down until /);
    expect(listing).not.toContain('ready');
  });

  it('does not call an account ready whose session is gone', async () => {
    await run(['check', env.csv, '--out', env.out]);
    rmSync(join(env.dir, 'data', 'sessions', 'zalo', 'z'), { recursive: true });
    env.printed.length = 0;
    await run(['accounts']);
    expect(env.printed.join('\n')).toMatch(/zalo\s+z\s+no session: log in again\s+1\/30/);
    expect(env.printed.join('\n')).toMatch(/telegram\s+a\s+ready/);
  });

  it('lines the columns up in a language with double-width characters', async () => {
    await run(['check', env.csv, '--out', env.out], { zalo: fakeAdapter('zalo', { banned: true }) });
    env.printed.length = 0;
    const program = createProgram({
      now: () => NOW,
      env: { PHONE_APP_CHECKER_LANG: 'zh' },
      lifecycleDir: join(env.dir, 'lifecycle'),
      log: () => {},
      print: (text) => env.printed.push(text),
    });
    await program.parseAsync(['--config', env.config, 'accounts'], { from: 'user' });
    const rows = env.printed.join('\n').split('\n');
    const starts = rows.slice(1).map((row) => displayWidth(row.slice(0, row.search(/\d+\/\d+/))));
    expect(starts).toHaveLength(2);
    expect(new Set([...starts, displayWidth((rows[0] ?? '').split('今日')[0] ?? '')]).size).toBe(1);
  });

  it('says so when there is nothing to reset', async () => {
    await run(['account-reset', 'zalo', 'nobody']);
    expect(env.logs.join('\n')).toContain('nothing to reset');
  });

  it('rejects account names that could escape the sessions directory', async () => {
    await expect(run(['account-reset', 'zalo', '../x'])).rejects.toThrow(/Invalid account name/);
    await expect(run(['login', 'zalo', '--account', '../x'])).rejects.toThrow(/Invalid account name/);
  });
});

describe('login', () => {
  it('runs the adapter login inside the private account directory', async () => {
    await run(['login', 'telegram', '--account', 'fresh']);
    expect(existsSync(join(env.dir, 'data', 'sessions', 'telegram', 'fresh', 'creds.json'))).toBe(true);
  });

  it('removes the half-created directory when login fails', async () => {
    const adapters = { telegram: fakeAdapter('telegram', { loginFails: true }) };
    await expect(run(['login', 'telegram', '--account', 'broken'], adapters)).rejects.toThrow('OTP rejected');
    expect(existsSync(join(env.dir, 'data', 'sessions', 'telegram', 'broken'))).toBe(false);
    // an existing account directory is left alone
    await expect(run(['login', 'telegram', '--account', 'a'], adapters)).rejects.toThrow('OTP rejected');
    expect(existsSync(join(env.dir, 'data', 'sessions', 'telegram', 'a'))).toBe(true);
  });

  it('hands the login choices and the language to the adapter, defaulting to English with no choice', async () => {
    const seen: unknown[] = [];
    const adapter: Adapter = {
      ...fakeAdapter('whatsapp'),
      async login(ctx) {
        seen.push({ lang: ctx.lang, choice: ctx.loginChoice });
      },
    };
    await run(['login', 'whatsapp', '--account', 'm', '--method', 'code', '--phone', '+84901234567', '--lang', 'vi'], { whatsapp: adapter });
    await run(['login', 'whatsapp', '--account', 'm', '--method', 'QR'], { whatsapp: adapter });
    await run(['login', 'whatsapp', '--account', 'm'], { whatsapp: adapter });
    expect(seen).toEqual([
      { lang: 'vi', choice: { method: 'code', phone: '+84901234567' } },
      { lang: 'en', choice: { method: 'qr', phone: undefined } },
      { lang: 'en', choice: { method: undefined, phone: undefined } },
    ]);
  });

  it('rejects a login method other than qr or code, and keeps --lang out of the help', async () => {
    const program = createProgram({ lifecycleDir: join(env.dir, 'lifecycle'), log: () => {}, print: () => {} });
    const login = program.commands.find((command) => command.name() === 'login');
    program.exitOverride();
    login?.exitOverride();
    program.configureOutput({ writeOut: () => {}, writeErr: () => {} });
    login?.configureOutput({ writeOut: () => {}, writeErr: () => {} });
    await expect(program.parseAsync(['--config', env.config, 'login', 'telegram', '--method', 'sms'], { from: 'user' })).rejects.toMatchObject({
      code: 'commander.invalidArgument',
    });
    expect(login?.helpInformation()).toContain('--method <method>');
    expect(login?.helpInformation()).toContain('--phone <number>');
    expect(login?.helpInformation()).not.toContain('--lang');
  });
});

describe('login to an account that has to rest', () => {
  const HOUR = 60 * 60 * 1000;
  const seed = (state: { cooldownUntil: number; disabledReason?: string }) => {
    const store = Store.open(join(env.dir, 'data'));
    store.saveAccount({ ...store.getAccount('telegram', 'a'), day: '2026-10-08', usedToday: 7, nextAllowedAt: NOW + 60_000, ...state });
    store.close();
  };
  const state = () => {
    const store = Store.open(join(env.dir, 'data'));
    try {
      return store.getAccount('telegram', 'a');
    } finally {
      store.close();
    }
  };

  it('does not end the rest and says until when it lasts; account-reset does end it', async () => {
    seed({ cooldownUntil: NOW + 5 * HOUR, disabledReason: 'logged out' });
    await run(['login', 'telegram', '--account', 'a']);
    expect(state()).toMatchObject({ disabledReason: null, cooldownUntil: NOW + 5 * HOUR, nextAllowedAt: NOW + 60_000, usedToday: 7 });
    expect(env.logs.filter((line) => line.includes('has to rest until'))).toEqual([expect.stringContaining(formatLocalTime(NOW + 5 * HOUR, translator(), NOW))]);

    // The next check leaves it alone.
    await run(['check', env.csv, '--out', env.out, '--apps', 'telegram', '--no-wait']);
    expect(env.calls).toEqual([]);

    await run(['account-reset', 'telegram', 'a']);
    expect(state()).toMatchObject({ cooldownUntil: 0, nextAllowedAt: 0, usedToday: 7 });
  });

  it('says nothing about a rest that is over', async () => {
    seed({ cooldownUntil: NOW - 1 });
    await run(['login', 'telegram', '--account', 'a']);
    expect(env.logs.join('\n')).toContain('Logged in telegram');
    expect(env.logs.join('\n')).not.toContain('rest until');
  });
});

describe('login robustness', () => {
  const sessionsDir = (app: string, name: string) => join(env.dir, 'data', 'sessions', app, name);
  const idleAdapter = (app: App, login: Adapter['login']): Adapter => ({ app, login, open: fakeAdapter(app).open });

  it('registers no account when login fails: no directory, no listing', async () => {
    const adapters = { telegram: fakeAdapter('telegram', { loginFails: true }) };
    await expect(run(['login', 'telegram', '--account', 'ghost'], adapters)).rejects.toThrow('OTP rejected');
    expect(existsSync(sessionsDir('telegram', 'ghost'))).toBe(false);

    env.printed.length = 0;
    await run(['accounts']);
    expect(env.printed.join('\n')).not.toContain('ghost');
  });

  it('removes the new account directory when the process is interrupted mid-login', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let began!: () => void;
    const started = new Promise<void>((resolve) => (began = resolve));
    const adapter = idleAdapter('telegram', async (ctx) => {
      writeFileSync(join(ctx.accountDir, 'partial.json'), '{}');
      began();
      await gate;
      throw new Error('aborted');
    });

    const pending = run(['login', 'telegram', '--account', 'fresh'], { telegram: adapter }).catch((e: unknown) => e);
    await started;
    expect(existsSync(sessionsDir('telegram', 'fresh'))).toBe(true);
    process.emit('SIGHUP');
    expect(existsSync(sessionsDir('telegram', 'fresh'))).toBe(false);
    expect(env.exits).toEqual([130]);
    release();
    await pending;
    expect(process.listenerCount('SIGHUP')).toBe(env.hupListeners);
  });

  it('keeps an existing account directory when an interrupted login was a re-login', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let began!: () => void;
    const started = new Promise<void>((resolve) => (began = resolve));
    const adapter = idleAdapter('telegram', async () => {
      began();
      await gate;
    });
    const pending = run(['login', 'telegram', '--account', 'a'], { telegram: adapter });
    await started;
    process.emit('SIGHUP');
    expect(existsSync(sessionsDir('telegram', 'a'))).toBe(true);
    release();
    await pending;
  });

  it('prints QR paths, URLs and pairing codes verbatim even when the account is named after a number', async () => {
    const adapter = idleAdapter('zalo', async (ctx) => {
      ctx.log(`Scan ${join(ctx.accountDir, 'qr.png')} with the Zalo app`);
      ctx.log('(or open: https://line.me/R/au/q/1234567890123?token=9876543210)');
      ctx.log('Pairing code: 1234-5678');
      writeFileSync(join(ctx.accountDir, 'creds.json'), '{}');
    });
    await run(['login', 'zalo', '--account', '0901234567'], { zalo: adapter });
    const logs = env.logs.join('\n');
    expect(logs).toContain(join(sessionsDir('zalo', '0901234567'), 'qr.png'));
    expect(logs).toContain('https://line.me/R/au/q/1234567890123?token=9876543210');
    expect(logs).toContain('Pairing code: 1234-5678');
  });

  it('refuses to log in when the data directory is a symlink', async () => {
    const real = join(env.dir, 'elsewhere');
    mkdirSync(real);
    rmSync(join(env.dir, 'data'), { recursive: true });
    symlinkSync(real, join(env.dir, 'data'));
    await expect(run(['login', 'telegram', '--account', 'x'])).rejects.toThrow(/symbolic link/);
    expect(readdirSync(real)).toEqual([]);
  });
});

describe('check run lock', () => {
  const lockFile = () => join(env.dir, 'data', 'check.lock');

  it('refuses to run next to a live check and leaves the other lock alone', async () => {
    mkdirSync(join(env.dir, 'data'), { recursive: true });
    writeFileSync(lockFile(), JSON.stringify({ pid: process.pid }));
    await expect(run(['check', env.csv, '--out', env.out])).rejects.toThrow(/already running/);
    expect(existsSync(env.out)).toBe(false);
    expect(env.calls).toEqual([]);
    expect(existsSync(lockFile())).toBe(true);
  });

  it('recovers a stale lock and always releases its own, also when the run fails', async () => {
    mkdirSync(join(env.dir, 'data'), { recursive: true });
    writeFileSync(lockFile(), JSON.stringify({ pid: 99_999_999 }));
    await run(['check', env.csv, '--out', env.out]);
    expect(existsSync(lockFile())).toBe(false);

    // A failure after the lock was taken (the report's folder goes away mid-run) still releases it.
    const folder = join(env.dir, 'reports');
    mkdirSync(folder);
    const sabotage: Adapter = {
      app: 'telegram',
      login: async () => {},
      open: async () => ({
        async check(batch) {
          rmSync(folder, { recursive: true });
          return new Map<string, CheckStatus>(batch.map((n) => [n.e164, 'yes']));
        },
        async close() {},
      }),
    };
    await expect(run(['check', env.csv, '--out', join(folder, 'r.csv'), '--apps', 'telegram', '--max-age', '0'], { telegram: sabotage })).rejects.toThrow(/ENOENT.*The answers are saved/);
    expect(existsSync(lockFile())).toBe(false);
  });

  it('refuses login and account-reset next to a live check, leaving state and the other lock alone', async () => {
    mkdirSync(join(env.dir, 'data'), { recursive: true });
    writeFileSync(lockFile(), JSON.stringify({ pid: process.pid }));
    await expect(run(['login', 'telegram', '--account', 'fresh'])).rejects.toThrow(/already running/);
    await expect(run(['login', 'telegram', '--account', 'a'])).rejects.toThrow(/already running/);
    await expect(run(['account-reset', 'telegram', 'a'])).rejects.toThrow(/already running/);
    expect(existsSync(join(env.dir, 'data', 'sessions', 'telegram', 'fresh'))).toBe(false);
    expect(existsSync(join(env.dir, 'data', 'sessions', 'telegram', 'a', 'creds.json'))).toBe(false);
    expect(existsSync(lockFile())).toBe(true);
  });

  it('holds the lock for the whole login so check, account-reset and a second login are refused, then frees it', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let began!: () => void;
    const started = new Promise<void>((resolve) => (began = resolve));
    const slow: Adapter = {
      ...fakeAdapter('telegram'),
      async login(ctx) {
        began();
        await gate;
        writeFileSync(join(ctx.accountDir, 'creds.json'), '{}');
      },
    };
    const first = run(['login', 'telegram', '--account', 'fresh'], { telegram: slow });
    await started;
    expect(JSON.parse(readFileSync(lockFile(), 'utf8')).pid).toBe(process.pid);

    await expect(run(['check', env.csv, '--out', env.out])).rejects.toThrow(/already running/);
    await expect(run(['account-reset', 'telegram', 'a'])).rejects.toThrow(/already running/);
    await expect(run(['login', 'telegram', '--account', 'other'])).rejects.toThrow(/already running/);
    expect(existsSync(env.out)).toBe(false);
    expect(existsSync(join(env.dir, 'data', 'sessions', 'telegram', 'other'))).toBe(false);
    // Refused commands never remove the lock that belongs to the running login.
    expect(existsSync(lockFile())).toBe(true);

    release();
    await first;
    expect(existsSync(lockFile())).toBe(false);
    await run(['account-reset', 'telegram', 'a']);
    expect(existsSync(lockFile())).toBe(false);
  });

  it('releases the lock when login fails, is interrupted, or account-reset finds nothing', async () => {
    await expect(
      run(['login', 'telegram', '--account', 'broken'], { telegram: fakeAdapter('telegram', { loginFails: true }) }),
    ).rejects.toThrow('OTP rejected');
    expect(existsSync(lockFile())).toBe(false);

    await run(['account-reset', 'zalo', 'nobody']);
    expect(existsSync(lockFile())).toBe(false);

    const listeners = process.listenerCount('exit');
    const interrupted: Adapter = {
      ...fakeAdapter('telegram'),
      async login() {
        process.emit('SIGHUP');
      },
    };
    await run(['login', 'telegram', '--account', 'a'], { telegram: interrupted });
    expect(env.exits).toEqual([130]);
    expect(existsSync(lockFile())).toBe(false);
    expect(process.listenerCount('exit')).toBe(listeners);
  });

  it('removes the lock and keeps the signal handlers balanced after an interrupted run', async () => {
    const listeners = process.listenerCount('SIGHUP');
    const adapter: Adapter = {
      app: 'telegram',
      login: async () => {},
      open: async () => ({
        async check() {
          process.emit('SIGHUP');
          throw new AccountBanned('logged out');
        },
        async close() {},
      }),
    };
    const exitCodeBefore = process.exitCode;
    try {
      await run(['check', env.csv, '--out', env.out, '--apps', 'telegram'], { telegram: adapter });
      expect(process.exitCode).toBe(130);
    } finally {
      process.exitCode = exitCodeBefore;
    }
    expect(existsSync(lockFile())).toBe(false);
    expect(process.listenerCount('SIGHUP')).toBe(listeners);
    expect(env.logs.join('\n')).toContain('Interrupt received');
  });
});

describe('answers a report already had', () => {
  const statuses = (file = env.out) => {
    const row = readFileSync(file, 'utf8').split('\n')[1]?.split(',').slice(COLS.statuses) ?? [];
    return Object.fromEntries(APPS.map((app, index) => [app, row[index]]));
  };

  it('stay when another app is checked into the same report; a new file has only the app asked for', async () => {
    await run(['check', env.csv, '--out', env.out, '--apps', 'zalo']);
    env.logs.length = 0;
    env.printed.length = 0;
    await run(['check', env.csv, '--out', env.out, '--apps', 'telegram']);
    expect(env.calls).toEqual(['zalo:1', 'telegram:2']);
    expect(statuses()).toMatchObject({ telegram: 'yes', zalo: 'yes', whatsapp: 'skipped' });
    expect(env.logs.join('\n')).toContain('Not checked this time, but their saved answers stay in the report: zalo');
    // The summary is about this run.
    expect(env.printed.join('\n')).not.toContain('zalo');

    const fresh = join(env.dir, 'fresh.csv');
    await run(['check', env.csv, '--out', fresh, '--apps', 'telegram']);
    expect(statuses(fresh)).toMatchObject({ telegram: 'yes', zalo: 'skipped' });
  });

  it('stay when a spreadsheet has saved the report again with a byte order mark and CRLF', async () => {
    await run(['check', env.csv, '--out', env.out, '--apps', 'zalo']);
    writeFileSync(env.out, `\uFEFF${readFileSync(env.out, 'utf8').replaceAll('\n', '\r\n')}`);
    await run(['check', env.csv, '--out', env.out, '--apps', 'telegram']);
    expect(statuses(join(env.dir, 'report-2.csv'))).toMatchObject({ telegram: 'yes', zalo: 'yes' });
  });

  it('stay when the report is rebuilt for another app', async () => {
    await run(['check', env.csv, '--out', env.out]);
    await run(['report', env.csv, '--out', env.out, '--apps', 'whatsapp']);
    expect(statuses()).toMatchObject({ telegram: 'yes', zalo: 'yes', whatsapp: 'unknown' });
  });
});

describe('the report at the end of a check', () => {
  /** Answers yes to everything after doing `during`. */
  const adapterDoing = (during: () => void): Adapter => ({
    app: 'telegram',
    login: async () => {},
    open: async () => ({
      async check(batch) {
        during();
        return new Map<string, CheckStatus>(batch.map((n) => [n.e164, 'yes']));
      },
      async close() {},
    }),
  });

  it('goes beside a file that appeared in its place during the run, which is left alone', async () => {
    const edited = 'input;e164;country\n0901234567;+84901234567;VN\n';
    await run(['check', env.csv, '--out', env.out, '--apps', 'telegram'], { telegram: adapterDoing(() => writeFileSync(env.out, edited)) });
    const moved = join(env.dir, 'report-2.csv');
    expect(readFileSync(env.out, 'utf8')).toBe(edited);
    expect(readFileSync(moved, 'utf8')).toContain('+84901234567,VN,yes');
    expect(env.logs.join('\n')).toContain(`${env.out} was changed while the check was running, so it was left alone. The report is in ${moved}`);
    expect(env.logs).toContain(`Report written to ${moved}`);
  });

  it.each(['check', 'report'])('%s: a missing or read-only folder is refused before anything is checked', async (command) => {
    await expect(run([command, env.csv, '--out', join(env.dir, 'nope', 'r.csv')])).rejects.toThrow(/folder .*nope does not exist/);
    if (process.getuid?.() !== 0) {
      const locked = join(env.dir, 'locked');
      mkdirSync(locked);
      deny(locked, 'changes');
      await expect(run([command, env.csv, '--out', join(locked, 'r.csv')])).rejects.toThrow(/folder .*locked is not writable/);
      allow(locked);
    }
    expect(env.calls).toEqual([]);
  });

  it('does not call an answer stale that the run has just fetched, even with --max-age 0', async () => {
    await run(['check', env.csv, '--out', env.out, '--max-age', '0']);
    expect(readFileSync(env.out, 'utf8')).toBe(REPORT);
    expect(env.printed.join('\n')).not.toContain('STALE');
  });

  it('is still written after the terminal window was closed: write errors of the dead terminal are ignored', async () => {
    let gone = false;
    let survived = true;
    const eio = () => Object.assign(new Error('write EIO'), { code: 'EIO' });
    const screen = Object.assign(new Writable({ autoDestroy: false, write: (_chunk, _encoding, done) => done(gone ? eio() : null) }), { isTTY: true, columns: 80, rows: 24 });
    const hangUp = adapterDoing(() => {
      gone = true;
      // What the stream does on its next write; without a handler this throws and would end the process.
      try {
        screen.emit('error', eio());
      } catch {
        survived = false;
      }
      // zsh passes the hangup on to its jobs again: twice is still one closed window, not a forced exit.
      process.emit('SIGHUP');
      process.emit('SIGHUP');
    });
    const program = createProgram({
      loadAdapter: async () => hangUp,
      now: () => NOW,
      sleep: async () => {},
      lifecycleDir: join(env.dir, 'lifecycle'),
      env: { TERM: 'xterm-256color' },
      display: screen as unknown as NonNullable<CliDeps['display']>,
      log: () => {},
      print: () => {},
      exit: (code) => void env.exits.push(code),
    });
    try {
      await program.parseAsync(['--config', env.config, 'check', env.csv, '--out', env.out, '--apps', 'telegram'], { from: 'user' });
    } finally {
      process.exitCode = undefined;
    }
    expect(readFileSync(env.out, 'utf8')).toContain('+84901234567,VN,yes');
    expect(survived).toBe(true);
    expect(env.exits).toEqual([]);
    // Any other stream error is still an error.
    expect(() => screen.emit('error', Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }))).toThrow('EPIPE');
  });
});

describe('stopping a check by force', () => {
  it.each([
    [['SIGINT', 'SIGINT'], [130]],
    [['SIGINT', 'SIGTERM'], [130]],
    [['SIGHUP', 'SIGINT'], []],
    [['SIGINT', 'SIGHUP'], []],
  ] as const)('%j', async (signals, exits) => {
    const adapter: Adapter = {
      ...fakeAdapter('telegram'),
      open: async () => ({
        async check(batch) {
          for (const signal of signals) process.emit(signal);
          return new Map<string, CheckStatus>(batch.map((n) => [n.e164, 'yes']));
        },
        async close() {},
      }),
    };
    try {
      await run(['check', env.csv, '--out', env.out, '--apps', 'telegram'], { telegram: adapter });
    } finally {
      process.exitCode = undefined;
    }
    expect(env.exits).toEqual(exits);
    // Two numbers on Telegram.
    expect(env.logs.filter((line) => line.includes('about 4 min at most'))).toHaveLength(1);
  });
});

describe('every app turned off', () => {
  it.each(['check', 'report'])('%s says so and what to do, and asks nobody', async (command) => {
    const apps = Object.fromEntries(APPS.map((app) => [app, { enabled: false }]));
    writeFileSync(env.config, JSON.stringify({ dataDir: join(env.dir, 'data'), apps }));
    await expect(run([command, env.csv, '--out', env.out])).rejects.toThrow('No apps are enabled. Enable some in checker.config.json or pass --apps.');
    expect(env.calls).toEqual([]);
    expect(existsSync(env.out)).toBe(false);
  });
});

describe('run logs', () => {
  const RICH: Partial<CliDeps> = { env: { TERM: 'xterm-256color' }, display: { isTTY: true, columns: 100, rows: 30, write: () => true } };
  const logs = () => readdirSync(join(env.dir, 'data')).filter((name) => name.endsWith('.log')).sort();
  const check = (extra: Partial<CliDeps>) =>
    createProgram({
      loadAdapter: async (app) => fakeAdapter(app),
      now: () => NOW,
      sleep: async () => {},
      lifecycleDir: join(env.dir, 'lifecycle'),
      log: () => {},
      print: () => {},
      exit: () => {},
      ...extra,
    }).parseAsync(['--config', env.config, 'check', env.csv, '--out', env.out], { from: 'user' });

  it('keeps the five newest, the current one included', async () => {
    for (let n = 1; n <= 7; n += 1) writeFileSync(join(env.dir, 'data', `check-2020-01-0${n}.log`), 'old\n');
    await check(RICH);
    expect(logs()).toHaveLength(5);
    expect(logs().slice(0, 4)).toEqual([4, 5, 6, 7].map((n) => `check-2020-01-0${n}.log`));
  });

  it('are for the eyes of their owner only', async () => {
    await check(RICH);
    const [log = ''] = logs();
    expectMode(join(env.dir, 'data', log), 0o600);
  });

  it('a log that cannot be created leaves neither the run lock nor the database behind', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    try {
      writeFileSync(join(env.dir, 'data', `check-${ISO.replace(/[:.]/g, '-')}.log`), 'taken\n');
      await expect(check(RICH)).rejects.toThrow(/EEXIST/);
    } finally {
      vi.useRealTimers();
    }
    expect(existsSync(join(env.dir, 'data', 'check.lock'))).toBe(false);
    await check(RICH);
    expect(existsSync(env.out)).toBe(true);
  });
});

describe('report output safety', () => {
  it('does not overwrite an unrelated file without --force', async () => {
    writeFileSync(env.out, 'name,salary\nann,1\n');
    await expect(run(['check', env.csv, '--out', env.out])).rejects.toThrow(/--force/);
    expect(readFileSync(env.out, 'utf8')).toBe('name,salary\nann,1\n');
    expect(env.calls).toEqual([]);

    await run(['check', env.csv, '--out', env.out, '--force']);
    expect(readFileSync(env.out, 'utf8')).toBe(REPORT);
  });

  it('refuses --out that is the input CSV through a hard link, even with --force', async () => {
    const alias = join(env.dir, 'alias.csv');
    linkSync(env.csv, alias);
    await expect(run(['report', env.csv, '--out', alias, '--force'])).rejects.toThrow(/must differ/);
    await expect(run(['check', env.csv, '--out', alias, '--force'])).rejects.toThrow(/must differ/);
    expect(readFileSync(env.csv, 'utf8')).toBe(CSV);
  });

  it('refuses --out inside the data directory', async () => {
    await expect(run(['report', env.csv, '--out', join(env.dir, 'data', 'report.csv'), '--force'])).rejects.toThrow(
      /data directory/,
    );
    await expect(run(['report', env.csv, '--out', join(env.dir, 'data', 'checker.db'), '--force'])).rejects.toThrow(
      /data directory/,
    );
  });

  it('writes spreadsheet-safe text for untrusted input cells', async () => {
    writeFileSync(env.csv, 'phone\n=HYPERLINK("http://x")\n0901234567\n');
    await run(['report', env.csv, '--out', env.out, '--apps', 'telegram']);
    const lines = readFileSync(env.out, 'utf8').split('\n');
    expect(lines[1]).toContain(`'=HYPERLINK`);
    expect(lines[2]).toBe(reportLine({ input: '0901234567', e164: '+84901234567', country: 'VN', statuses: { telegram: 'unknown' }, otherwise: 'skipped' }));
  });
});

describe('version, doctor and app home', () => {
  const HOME_ENV = 'PHONE_APP_CHECKER_HOME';

  function program(extra: Partial<CliDeps> = {}) {
    return createProgram({
      loadAdapter: async (app) => fakeAdapter(app),
      listDevices: async () => [{ serial: 'emulator-5554', state: 'device' }],
      now: () => NOW,
      env: {},
      lifecycleDir: join(env.dir, 'lifecycle'),
      log: (message) => env.logs.push(message),
      print: (text) => env.printed.push(text),
      ...extra,
    });
  }

  async function runDoctorCommand(
    extra: Partial<CliDeps> = {},
    args: string[] = ['--config', env.config],
    tail: string[] = [],
  ): Promise<number | undefined> {
    const before = process.exitCode;
    process.exitCode = undefined;
    try {
      await program(extra).parseAsync([...args, 'doctor', ...tail], { from: 'user' });
      return process.exitCode === undefined ? undefined : Number(process.exitCode);
    } finally {
      process.exitCode = before;
    }
  }

  it('--version prints the package version', async () => {
    const out: string[] = [];
    const cli = program();
    cli.exitOverride();
    cli.configureOutput({ writeOut: (text) => out.push(text), writeErr: (text) => out.push(text) });
    const pkg = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8')) as { version: string };
    await expect(cli.parseAsync(['--version'], { from: 'user' })).rejects.toMatchObject({ code: 'commander.version' });
    expect(out.join('')).toBe(`${pkg.version}\n`);
  });

  it('doctor prints one row per check and exits 0 when nothing fails', async () => {
    expect(await runDoctorCommand()).toBeUndefined();
    const text = env.printed.join('\n');
    for (const name of ['version', 'runtime', 'sqlite', 'config', 'data', ...APPS]) {
      expect(text).toMatch(new RegExp(`^(OK|WARN)\\s+${name}\\s`, 'm'));
    }
    expect(text.endsWith(DOCTOR_FOOTER)).toBe(true);
    expect(text).not.toMatch(/^FAIL/m);
  });

  it('doctor --deep exits 1 when an adapter module cannot be loaded', async () => {
    const code = await runDoctorCommand(
      {
        loadAdapter: async (app) => {
          if (app === 'zalo') throw new Error('Cannot load the zalo adapter: boom');
          return fakeAdapter(app);
        },
      },
      ['--config', env.config],
      ['--deep'],
    );
    expect(code).toBe(1);
    expect(env.printed.join('\n')).toMatch(/^FAIL\s+zalo\s+Cannot load the zalo adapter: boom/m);
    expect(env.printed.join('\n').endsWith(DOCTOR_FOOTER)).toBe(true);
  });

  it('doctor without --deep resolves adapter packages without importing adapter modules', async () => {
    const loaded: App[] = [];
    const resolved: App[] = [];
    const code = await runDoctorCommand({
      loadAdapter: async (app) => {
        loaded.push(app);
        return fakeAdapter(app);
      },
      resolveAdapter: (app) => {
        resolved.push(app);
      },
    });
    expect(code).toBeUndefined();
    expect(loaded).toEqual([]);
    expect(resolved).toEqual([...APPS]);
    expect(env.printed.join('\n').endsWith(DOCTOR_FOOTER)).toBe(true);
  });

  it('doctor reports a failing config instead of aborting, and exits 1', async () => {
    writeFileSync(env.config, '{ nope');
    expect(await runDoctorCommand()).toBe(1);
    expect(env.printed.join('\n')).toMatch(/^FAIL\s+config\s+Config error/m);
    expect(env.printed.join('\n').endsWith(DOCTOR_FOOTER)).toBe(true);
  });

  it('bootstraps the app home once on first use and logs it once', async () => {
    const home = join(env.dir, 'Application Support', 'phone-app-checker');
    const cli = () => program({ env: { [HOME_ENV]: home } });
    await cli().parseAsync(['accounts'], { from: 'user' });
    await cli().parseAsync(['accounts'], { from: 'user' });
    const file = join(home, 'checker.config.json');
    expect(existsSync(file)).toBe(true);
    expectMode(file, 0o600);
    expectMode(home, 0o700);
    expect(statSync(join(home, 'data', 'checker.db')).isFile()).toBe(true);
    expect(env.logs.filter((line) => line.startsWith('First run: created'))).toHaveLength(1);
    expect(env.printed).toEqual([
      'No accounts yet. Log in first (menu item 3, or run: phone-app-checker login <app> --account <name>).',
      'No accounts yet. Log in first (menu item 3, or run: phone-app-checker login <app> --account <name>).',
    ]);
  });

  it('does not bootstrap when --config is given', async () => {
    const home = join(env.dir, 'home');
    await program({ env: { [HOME_ENV]: home } }).parseAsync(['--config', env.config, 'accounts'], { from: 'user' });
    expect(existsSync(home)).toBe(false);
    expect(env.logs.some((line) => line.startsWith('First run'))).toBe(false);
  });

  it('doctor creates the home config on first run and reports it as existing', async () => {
    const home = join(env.dir, 'home');
    expect(await runDoctorCommand({ env: { [HOME_ENV]: home } }, [])).toBeUndefined();
    expect(existsSync(join(home, 'checker.config.json'))).toBe(true);
    const text = env.printed.join('\n');
    expect(text).toMatch(/^OK\s+config\s+/m); // the path wraps under formatDoctor's columns
    expect(text).toContain('(exists)');
  });

  it('doctor reports an unusable home as a failing config check', async () => {
    const target = join(env.dir, 'target');
    mkdirSync(target);
    const home = join(env.dir, 'link');
    symlinkSync(target, home);
    expect(await runDoctorCommand({ env: { [HOME_ENV]: home } }, [])).toBe(1);
    const text = env.printed.join('\n');
    expect(text).toMatch(/^FAIL\s+config\s+/m); // the detail wraps; 'symlink' lands on a continuation line
    expect(text).toContain('symlink');
  });

  describe('hidden data-dir command (used by install.sh / uninstall.sh)', () => {
    it('prints the configured dataDir resolved against the app home, without creating anything', async () => {
      const home = join(env.dir, 'home');
      mkdirSync(home);
      writeFileSync(join(home, 'checker.config.json'), JSON.stringify({ configVersion: CURRENT_CONFIG_VERSION, dataDir: './store' }));
      await program({ env: { [HOME_ENV]: home } }).parseAsync(['data-dir'], { from: 'user' });
      expect(env.printed).toEqual([join(home, 'store')]);
      expect(readdirSync(home)).toEqual(['checker.config.json']);
    });

    it('prints <home>/data by default, even before the home exists, and honours an absolute dataDir', async () => {
      const home = join(env.dir, 'fresh');
      await program({ env: { [HOME_ENV]: home } }).parseAsync(['data-dir'], { from: 'user' });
      expect(env.printed).toEqual([join(home, 'data')]);
      expect(existsSync(home)).toBe(false);

      const elsewhere = join(env.dir, 'elsewhere');
      writeFileSync(env.config, JSON.stringify({ dataDir: elsewhere }));
      await program().parseAsync(['--config', env.config, 'data-dir'], { from: 'user' });
      expect(env.printed[1]).toBe(elsewhere);
    });

    it('is hidden from --help', () => {
      expect(program().helpInformation()).not.toContain('data-dir');
    });
  });
});
