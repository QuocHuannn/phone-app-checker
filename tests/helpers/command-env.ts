import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { createProgram, type CliDeps } from '../../src/cli.ts';
import type { Adapter, App, CheckStatus, PhoneNumber } from '../../src/types.ts';
import { scriptedTerminal } from './menu-io.ts';

export const NOW = Date.UTC(2026, 11, 24, 5, 0, 0);

/** What a fake platform does with a batch. */
export type FakeCheck = (numbers: PhoneNumber[], app: App) => Map<string, CheckStatus>;

export interface CommandEnv {
  dir: string;
  dataDir: string;
  /** Path of the config file. */
  config: string;
  logs: string[];
  printed: string[];
  /** One `<app> <e164>` per number a platform was asked about. */
  sent: string[];
  /** Epoch ms the commands see. */
  now: number;
  /** Run one command line and return its exit code; a failure is thrown. */
  run: (args: string[], options?: RunOptions) => Promise<number>;
  dispose: () => void;
}

export interface RunOptions {
  /** Answers typed at the prompts, on a terminal. */
  typed?: string[];
  /** Lines piped in instead, without a terminal. */
  piped?: string[];
  check?: FakeCheck;
  deps?: CliDeps;
}

export const everybody =
  (status: CheckStatus): FakeCheck =>
  (numbers) =>
    new Map(numbers.map(({ e164 }) => [e164, status]));

/** The real command line in a private folder, with fake platforms and one account per app of `accounts`. */
export function commandEnv(accounts: Partial<Record<App, string[]>> = { telegram: ['a'], zalo: ['z'] }): CommandEnv {
  const dir = mkdtempSync(join(tmpdir(), 'pac-command-'));
  const dataDir = join(dir, 'data');
  const config = join(dir, 'config.json');
  const quick = { enabled: true, batchSize: 5, minIntervalMs: 0, jitterMs: 0 };
  writeFileSync(config, JSON.stringify({ configVersion: 3, dataDir, apps: { telegram: quick, whatsapp: { enabled: false }, zalo: quick } }));
  mkdirSync(dataDir, { mode: 0o700 });
  for (const [app, names] of Object.entries(accounts)) for (const name of names) mkdirSync(join(dataDir, 'sessions', app, name), { recursive: true });
  const env: CommandEnv = {
    dir,
    dataDir,
    config,
    logs: [],
    printed: [],
    sent: [],
    now: NOW,
    run: async (args, { typed, piped = [], check = everybody('yes'), deps } = {}) => {
      const adapter = (app: App): Adapter => ({
        app,
        login: async () => {},
        open: async () => ({
          check: async (numbers) => {
            env.sent.push(...numbers.map(({ e164 }) => `${app} ${e164}`));
            return check(numbers, app);
          },
          close: async () => {},
        }),
      });
      const program = createProgram({
        loadAdapter: async (app) => adapter(app),
        now: () => env.now,
        sleep: async (ms) => {
          env.now += ms;
        },
        random: () => 0,
        lifecycleDir: join(dir, 'lifecycle'),
        log: (message) => env.logs.push(message),
        print: (text) => env.printed.push(text),
        exit: () => {},
        env: {},
        terminal: scriptedTerminal(typed ?? piped, typed !== undefined).io,
        ...deps,
      });
      const before = process.exitCode;
      process.exitCode = undefined;
      try {
        await program.parseAsync(['--config', config, ...args], { from: 'user' });
        return Number(process.exitCode ?? 0);
      } finally {
        process.exitCode = before;
      }
    },
    dispose: () => rmSync(dir, { recursive: true, force: true }),
  };
  return env;
}

/** Files below `dir` whose name or bytes contain `text`, found without any code of the program. */
export function filesWith(dir: string, text: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((path) => path.includes(text) || readFileSync(path).includes(text))
    .map((path) => relative(dir, path))
    .sort();
}
