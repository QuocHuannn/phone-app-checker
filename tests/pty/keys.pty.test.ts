import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { translator } from '../../src/i18n/index.ts';
import { homeEnv } from '../helpers/home-env.ts';
import { HOME, offlineProgram, openTerminal, systemPty, type Step, type Terminal } from '../helpers/pty.ts';

/* What is pressed while no question is open: during a read, a check, a lookup. It must not act later. */

let dir: string;
let list: string;
let terminal: Terminal | undefined;

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'pac-pty-keys-')));
  terminal = undefined;
  mkdirSync(join(dir, 'app', 'data', 'sessions', 'telegram', 'tg1'), { recursive: true });
  const quick = { enabled: true, minIntervalMs: 0, jitterMs: 0, batchSize: 1, dailyCap: 1_000_000 };
  writeFileSync(join(dir, 'app', 'checker.config.json'), JSON.stringify({ configVersion: 3, dataDir: 'data', apps: { telegram: quick } }));
  list = join(dir, 'danh sach.csv');
});
afterEach(async () => {
  terminal?.close();
  await terminal?.exited;
  rmSync(dir, { recursive: true, force: true });
});

const vi = translator('vi');
const writeList = (count: number): void => writeFileSync(list, ['SĐT', ...Array.from({ length: count }, (_, n) => `09${10_000_001 + 2 * n}`)].join('\n'));

const start = (lookupMs = 0): Terminal =>
  (terminal = openTerminal({
    ...offlineProgram('menu-child.ts', ['--lang', 'vi']),
    env: { ...homeEnv(dir), PATH: process.env.PATH ?? '', TERM: 'xterm-256color', PHONE_APP_CHECKER_HOME: join(dir, 'app'), NETWORK_LOG: join(dir, 'network.log'), LOOKUP_MS: String(lookupMs) },
    cwd: dir,
    columns: 80,
    rows: 24,
  }));

const toPlan = (): Step[] => [
  { see: HOME, type: '1' },
  { see: `${vi('listAsk')} (${vi('keyHintBack')}):`, type: list, press: 'enter' },
];
const quit: Step[] = [{ see: HOME, type: '0' }, { see: vi('goodbye') }];
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe.skipIf(!systemPty.available())('keys while no question is open', () => {
  it.each([
    ['a short list', 3, 50],
    ['a short list', 3, 300],
    ['a list that takes a while to read', 60_000, 50],
    ['a list that takes a while to read', 60_000, 300],
  ])('a second Enter does not start the check unseen: %s (%i numbers), %i ms later', async (_name, count, delay) => {
    writeList(count);
    const { play, press, exited } = start();
    await play(toPlan());
    await pause(delay);
    press('enter');
    await play([{ see: `❯ ${vi('planStart')}`, after: 700 }]);
    expect(existsSync(join(dir, 'app', 'data', 'runs.json'))).toBe(false);
    // An Enter for the plan itself starts it; b leads back.
    await play([{ see: vi('planTitle'), type: 'b' }, { see: vi('listAsk'), press: 'esc' }, ...quit]);
    expect(await exited).toBe(0);
  });

  it('Enter pressed again and again does not start it either, until the person pauses', async () => {
    writeList(3);
    const { play, press, exited } = start();
    await play(toPlan());
    for (let n = 0; n < 8; n += 1) {
      await pause(200);
      press('enter');
    }
    await play([{ see: `❯ ${vi('planStart')}` }]);
    expect(existsSync(join(dir, 'app', 'data', 'runs.json'))).toBe(false);
    await play([{ see: `❯ ${vi('planStart')}`, after: 600, press: 'enter' }, { see: vi('closeToMenu'), type: '0' }, ...quit]);
    expect(await exited).toBe(0);
  });

  it('a second Enter does not start a trial unseen', async () => {
    writeFileSync(list, 'phone,telegram\n0901234567,yes\n0912345678,no\n');
    const { play, press, exited } = start(100);
    await play([
      { see: HOME, type: '5' },
      { see: vi('trialUse'), type: '2' },
      { see: `${vi('listAsk')} (${vi('keyHintBack')}):`, type: list, press: 'enter' },
    ]);
    await pause(200);
    press('enter');
    await play([{ see: vi('trialConsent'), after: 700 }]);
    // Nobody was asked: the plan is still there, and its app can be unticked.
    await play([{ see: vi('trialConsent'), press: 'esc' }, { see: vi('trialUse'), press: 'esc' }, ...quit]);
    expect(await exited).toBe(0);
  });

  it('Esc, b, Enter and letters during a check leave the dashboard whole and the closing screen open', async () => {
    writeList(6);
    const { play, press, screen, exited } = start(250);
    await play([...toPlan(), { see: `❯ ${vi('planStart')}`, after: 600, press: 'enter' }, { see: 'Ctrl+C' }]);
    for (const key of ['esc', 'esc', 'enter', 'b', 'o', '0'] as const) {
      press(key);
      await pause(60);
    }
    expect(screen().join('\n')).not.toMatch(/\^\[|^b|^o|^0/m);
    expect(screen().filter((row) => row.includes('Ctrl+C'))).toHaveLength(1);
    await play([{ see: vi('closeToMenu'), after: 300 }, { see: vi('closeToMenu'), press: 'esc' }, ...quit]);
    expect(await exited).toBe(0);
  });

  it("at today's limit Enter alone starts nothing, least of all the wait of several days", async () => {
    writeList(4);
    const quick = { enabled: true, minIntervalMs: 0, jitterMs: 0, batchSize: 1, dailyCap: 1 };
    writeFileSync(join(dir, 'app', 'checker.config.json'), JSON.stringify({ configVersion: 3, dataDir: 'data', apps: { telegram: quick } }));
    const { play, screen, exited } = start();
    await play([
      ...toPlan(),
      { see: `❯ ${vi('planStartToday')}`, after: 600, press: 'enter' },
      { see: vi('closeToMenu'), type: '0' },
      { see: '❯ C ', press: 'enter' },
      { see: vi('planTitleJob'), after: 600, press: 'enter' },
      { see: `❯ ${vi('planStartToday')} (`, after: 300 },
    ]);
    expect(screen().join('\n')).toContain(vi('planTitleJob'));
    await play([{ see: vi('planTitleJob'), press: 'esc' }, ...quit]);
    expect(await exited).toBe(0);
  });

  it('Ctrl+C stops a check once, and the second one ends the program', async () => {
    writeList(30);
    const { play, press, exited } = start(1500);
    await play([...toPlan(), { see: `❯ ${vi('planStart')}`, after: 600, press: 'enter' }, { see: 'Ctrl+C', press: 'ctrl+c' }, { see: vi('dashStopping').slice(0, 20) }]);
    press('ctrl+c');
    expect(await exited).toBe(130);
  });

  it('Ctrl+C while a list is read ends the program at once', async () => {
    writeList(400_000);
    const { play, press, exited } = start();
    await play([...toPlan(), { see: vi('listReading') }]);
    press('ctrl+c');
    expect(await exited).toBe(130);
  });
});
