import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, utimesSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { erasePerson, findPerson, isErased } from '../src/privacy.ts';
import { RateLimited, type PhoneNumber } from '../src/types.ts';
import { Store } from '../src/store.ts';
import { commandEnv, everybody, filesWith, NOW, type CommandEnv, type FakeCheck } from './helpers/command-env.ts';
import { homeEnv } from './helpers/home-env.ts';
import { allow, deny } from './helpers/permissions.ts';

const PERSON: PhoneNumber = { e164: '+84901234567', country: 'VN' };
const OTHER: PhoneNumber = { e164: '+84912345678', country: 'VN' };
const DIGITS = '901234567';
const DAY = 24 * 60 * 60 * 1000;

let env: CommandEnv;

beforeEach(() => {
  env = commandEnv();
});
afterEach(() => env.dispose());

const inData = (name: string): string => join(env.dataDir, name);

function withStore<T>(work: (store: Store) => T): T {
  const store = Store.open(env.dataDir);
  try {
    return work(store);
  } finally {
    store.close();
  }
}

/** A history like the one a real user leaves: the person's own file, failed and throttled lookups, then answers, an upgrade copy. */
async function checkedTwice(): Promise<{ ownFile: string; report: string; otherFile: string }> {
  const ownFile = join(env.dir, `khach-0${DIGITS}.csv`);
  const otherFile = join(env.dir, 'others.csv');
  const report = join(env.dir, 'report.csv');
  writeFileSync(ownFile, `phone\n0${DIGITS}\n0912345678\n`);
  writeFileSync(otherFile, 'phone\n0912345678\n');
  // A terminal with colours: only then does a check keep a run log.
  const screen = Object.assign(new PassThrough(), { isTTY: true, columns: 100, rows: 40 });
  screen.resume();
  const onScreen = { display: screen, env: { TERM: 'xterm-256color' } };

  const trouble: FakeCheck = (numbers, app) => {
    if (app === 'telegram') throw new Error(`cannot resolve ${numbers[0]?.e164}`);
    throw new RateLimited('slow down');
  };
  await env.run(['check', ownFile, '--out', report, '--no-wait'], { check: trouble, deps: onScreen });
  copyFileSync(inData('checker.db'), inData('checker.db.v3.bak'));
  copyFileSync(inData('checker.db'), inData('checker.db.v3-2.bak'));
  env.now += 2 * DAY;
  await env.run(['check', ownFile, '--out', report, '--no-wait'], { check: everybody('yes'), deps: onScreen });
  await env.run(['check', otherFile, '--out', join(env.dir, 'other-report.csv')]);
  writeFileSync(inData('recent-files.json'), JSON.stringify({ enabled: true, files: [{ path: ownFile, at: 1 }, { path: otherFile, at: 2 }] }));
  return { ownFile, report, otherFile };
}

describe('erase', () => {
  it('leaves the number in no file of the data folder, and everybody else as they were', async () => {
    const { ownFile, report, otherFile } = await checkedTwice();
    const before = filesWith(env.dataDir, DIGITS);
    // The fixture really has it everywhere: in the database, in both upgrade copies, in the logs and in both lists.
    expect(before).toEqual(expect.arrayContaining(['checker.db', 'checker.db.v3-2.bak', 'checker.db.v3.bak', 'recent-files.json', 'runs.json']));
    expect(before.filter((name) => name.endsWith('.log')).length).toBeGreaterThan(0);

    const code = await env.run(['erase', '--yes'], { piped: ['0901 234 567'] });

    expect(filesWith(env.dataDir, DIGITS)).toEqual([]);
    expect(filesWith(env.dataDir, '+8490****567')).toEqual([]);
    expect(readdirSync(env.dataDir).filter((name) => name.endsWith('.bak'))).toEqual([]);
    expect(code).toBe(0);
    withStore((store) => {
      expect(store.getResult(OTHER.e164, 'telegram')?.status).toBe('yes');
      expect(store.getResult(OTHER.e164, 'zalo')?.status).toBe('yes');
      expect(store.getResult(PERSON.e164, 'telegram')).toBeUndefined();
      // What the accounts used stays: it protects them, and it names nobody.
      expect(store.getAccount('telegram', 'a').usedToday).toBeGreaterThan(0);
    });
    const runs = (JSON.parse(readFileSync(inData('runs.json'), 'utf8')) as { runs: { csv: string }[] }).runs;
    expect(runs.map(({ csv }) => csv)).toEqual([otherFile]);
    expect(JSON.parse(readFileSync(inData('recent-files.json'), 'utf8'))).toEqual({ enabled: true, files: [{ path: otherFile, at: 2 }] });

    const said = env.printed.at(-1) ?? '';
    expect(said).toContain('+8490****567 is erased');
    expect(said).toContain('saved answers: 2');
    expect(said).toContain('copies of the database kept by an upgrade: 2');
    expect(said).toContain('khach-09012****567.csv (contains the number)');
    expect(said).toContain(`${report} (contains the number)`);
    expect(said).toContain('without this number: 2.');
    expect(said).toContain('messaging apps received');
    expect([...env.printed, ...env.logs].join('\n')).not.toContain('0901 234 567');
    // The user's own files are not the program's to change.
    expect(readFileSync(ownFile, 'utf8')).toContain(DIGITS);
    expect(readFileSync(report, 'utf8')).toContain(DIGITS);
  });

  it('cleans what older versions left in the free space of the file, although no row has the number any more', async () => {
    withStore((store) => store.saveResults('telegram', new Map([[OTHER.e164, 'yes']]), NOW));
    const old = new DatabaseSync(inData('checker.db'));
    old.exec(`PRAGMA secure_delete = OFF;
      INSERT INTO failed_checks VALUES ('${PERSON.e164}', 'telegram', 1, ${NOW});
      DELETE FROM failed_checks;`);
    old.close();
    expect(filesWith(env.dataDir, DIGITS)).toEqual(['checker.db']);
    expect(findPerson(env.dataDir, PERSON)).toMatchObject({ people: 0, answers: 0, attempts: 0 });

    expect(isErased(await erasePerson(env.dataDir, PERSON))).toBe(true);
    expect(filesWith(env.dataDir, DIGITS)).toEqual([]);
  });

  it.each(['answers', 'database', 'backups', 'logs', 'history', 'search'])('killed before the part "%s", it is finished by running it again', async (step) => {
    await checkedTwice();
    const child = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', fileURLToPath(new URL('./fixtures/erase-child.ts', import.meta.url)), env.dataDir, PERSON.e164, step]);
    // Windows knows no signals: a process that is ended that way has exit code 1.
    if (process.platform === 'win32') expect(child.status, child.stderr.toString()).toBe(1);
    else expect(child.signal, child.stderr.toString()).toBe('SIGKILL');
    // The answers of everybody else are whole in between, too.
    expect(withStore((store) => store.getResult(OTHER.e164, 'telegram')?.status)).toBe('yes');

    const outcome = await erasePerson(env.dataDir, PERSON);
    expect(isErased(outcome)).toBe(true);
    expect(filesWith(env.dataDir, DIGITS)).toEqual([]);
    expect(existsSync(inData('check.lock'))).toBe(false);
    expect(withStore((store) => store.getResult(OTHER.e164, 'telegram')?.status)).toBe('yes');
  });

  it('says that it failed when another window still reads the database, and works once that is closed', async () => {
    withStore((store) => store.saveResults('telegram', new Map([[PERSON.e164, 'yes'], [OTHER.e164, 'yes']]), NOW));
    const reader = new DatabaseSync(inData('checker.db'));
    reader.exec('BEGIN');
    reader.prepare('SELECT * FROM results').all();
    const impatient = (dataDir: string): Store => {
      const store = Store.open(dataDir);
      store.db.exec('PRAGMA busy_timeout = 0');
      return store;
    };
    const outcome = await erasePerson(env.dataDir, PERSON, { openStore: impatient });
    reader.close();
    expect(outcome.databaseProblem).toMatch(/locked/);
    expect(isErased(outcome)).toBe(false);
    expect(outcome.left.files.length).toBeGreaterThan(0);
    expect(outcome.left.files.every((name) => name.startsWith('checker.db'))).toBe(true);

    expect(isErased(await erasePerson(env.dataDir, PERSON))).toBe(true);
    expect(filesWith(env.dataDir, DIGITS)).toEqual([]);
  });

  it('refuses while a check runs, and changes nothing', async () => {
    withStore((store) => store.saveResults('telegram', new Map([[PERSON.e164, 'yes']]), NOW));
    writeFileSync(inData('check.lock'), JSON.stringify({ pid: process.pid }));
    await expect(env.run(['erase', '--yes'], { piped: [PERSON.e164] })).rejects.toThrow(/already running/);
    expect(existsSync(inData('check.lock'))).toBe(true);
    expect(withStore((store) => store.getResult(PERSON.e164, 'telegram')?.status)).toBe('yes');
  });

  it('names what it must not touch: a login with contacts of its own, a file it does not know, a workbook', async () => {
    withStore((store) => store.saveResults('telegram', new Map([[PERSON.e164, 'yes']]), NOW));
    const login = join(env.dataDir, 'sessions', 'zalo', 'z');
    writeFileSync(join(login, `lid-mapping-84${DIGITS}.json`), '"1"');
    writeFileSync(join(login, 'other.json'), `{"phone":"0${DIGITS}"}`);
    writeFileSync(inData('notes.txt'), `call 0${DIGITS}`);
    const workbook = join(env.dir, 'list.xlsx');
    writeFileSync(workbook, 'PK\u0003\u0004 compressed');
    writeFileSync(inData('recent-files.json'), JSON.stringify({ enabled: true, files: [{ path: workbook, at: 1 }] }));

    expect(await env.run(['erase', '--yes'], { piped: [PERSON.e164] })).toBe(1);
    const said = env.printed.join('\n');
    expect(said).toContain('+8490****567 is NOT completely erased');
    expect(said.match(/the login of the zalo account "z"/g)).toHaveLength(1);
    expect(said).toContain(inData('notes.txt'));
    expect(said).toContain(`${workbook} (could not be searched: open it and look)`);
    expect(said).not.toContain(DIGITS);
    expect(readdirSync(login)).toHaveLength(2);
  });

  it('deletes the copies of Viber\'s database that a killed run left in the login folder', async () => {
    const copy = join(env.dataDir, 'sessions', 'viber', 'v', 'probe-x1');
    mkdirSync(copy, { recursive: true });
    writeFileSync(join(copy, 'viber.db'), PERSON.e164);
    writeFileSync(join(env.dataDir, 'sessions', 'viber', 'v', 'device.json'), '{}');
    // A link in it, on Windows a junction, goes too, but not what it leads to.
    const pictures = join(env.dataDir, '..', 'pictures');
    mkdirSync(pictures);
    writeFileSync(join(pictures, '1.png'), 'mine');
    symlinkSync(pictures, join(copy, 'link'), 'junction');
    expect(isErased(await erasePerson(env.dataDir, PERSON))).toBe(true);
    expect(readdirSync(join(env.dataDir, 'sessions', 'viber', 'v'))).toEqual(['device.json']);
    expect(readdirSync(pictures)).toEqual(['1.png']);
  });

  it('asks on a terminal: a mistyped number is asked for again, and anything but a clear yes changes nothing', async () => {
    withStore((store) => store.saveResults('telegram', new Map([[PERSON.e164, 'yes']]), NOW));
    expect(await env.run(['erase'], { typed: ['12', '0901234567', ''] })).toBe(0);
    expect(env.logs.join('\n')).toContain('not a valid phone number');
    expect(env.printed.join('\n')).toContain('saved answers: 1');
    expect(env.printed.at(-1)).toBe('Nothing was changed.');
    expect(withStore((store) => store.getResult(PERSON.e164, 'telegram')?.status)).toBe('yes');

    await env.run(['erase'], { typed: ['0901234567', 'maybe', 'y'] });
    expect(filesWith(env.dataDir, DIGITS)).toEqual([]);
    expect([...env.printed, ...env.logs].join('\n')).not.toContain(DIGITS);
  });

  it('never guesses a confirmation: without a terminal it needs --yes, and a number on the command line is refused', async () => {
    withStore((store) => store.saveResults('telegram', new Map([[PERSON.e164, 'yes']]), NOW));
    await expect(env.run(['erase'], { piped: [PERSON.e164] })).rejects.toThrow(/--yes/);
    for (const piped of [['abc'], []]) await expect(env.run(['erase', '--yes'], { piped })).rejects.toThrow(/not a valid phone number/);
    expect(withStore((store) => store.getResult(PERSON.e164, 'telegram')?.status)).toBe('yes');
  });
});

describe('the real program', () => {
  it('takes the number from a pipe without a line end, and never from its arguments', () => {
    withStore((store) => store.saveResults('telegram', new Map([[PERSON.e164, 'yes']]), NOW));
    const run = (args: string[], input: string) =>
      spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', fileURLToPath(new URL('../bin/phone-app-checker.js', import.meta.url)), '--config', env.config, ...args], {
        cwd: env.dir,
        encoding: 'utf8',
        input,
        env: { PATH: process.env.PATH, ...homeEnv(env.dir) },
      });
    expect(run(['erase', '--yes', PERSON.e164], '').status).toBe(1);
    expect(filesWith(env.dataDir, DIGITS)).toEqual(['checker.db']);
    const erased = run(['erase', '--yes'], PERSON.e164);
    expect(erased.stderr).toBe('');
    expect(erased.stdout).toContain('is erased');
    expect(erased.status).toBe(0);
    expect(filesWith(env.dataDir, DIGITS)).toEqual([]);
  });
});

describe('purge', () => {
  const seed = (): void => {
    withStore((store) => {
      store.saveResults('telegram', new Map([[PERSON.e164, 'yes'], [OTHER.e164, 'not_found']]), NOW - 100 * DAY);
      store.saveResults('zalo', new Map([[OTHER.e164, 'yes']]), NOW - DAY);
      store.recordFailedChecks('zalo', [PERSON.e164], NOW - 95 * DAY);
      store.recordSent('zalo', [PERSON.e164], NOW - 95 * DAY);
    });
    writeFileSync(inData('checker.db.v3.bak'), `old ${PERSON.e164}`);
    const run = { rows: 1, apps: ['telegram'], log: '' };
    const old = join(env.dir, 'old.csv');
    writeFileSync(old, 'phone\n');
    writeFileSync(
      inData('runs.json'),
      JSON.stringify({ runs: [{ ...run, at: NOW - DAY, csv: '/lists/new.csv', report: '/lists/new-report.csv', later: { kept: true } }, { ...run, at: NOW - 100 * DAY, csv: old, report: '/lists/old-report.csv' }] }),
    );
    writeFileSync(inData('recent-files.json'), JSON.stringify({ enabled: true, files: [{ path: old, at: NOW - 100 * DAY }] }));
    for (const [name, age] of [['check-old.log', 100], ['check-new.log', 1]] as const) {
      writeFileSync(inData(name), 'log');
      utimesSync(inData(name), (NOW - age * DAY) / 1000, (NOW - age * DAY) / 1000);
    }
  };

  it('shows the counts first, then deletes what is older and keeps the rest', async () => {
    seed();
    expect(await env.run(['purge', '--older-than', '90'], { typed: ['n'] })).toBe(0);
    const counts = env.printed[0] ?? '';
    for (const line of ['Older than 90 days', 'people: 2', 'saved answers: 2', 'without an answer: 2', 'upgrade: 1', 'temporary files: 1', 'run history: 1', 'recent files: 1']) {
      expect(counts).toContain(line);
    }
    expect(env.printed.at(-1)).toBe('Nothing was changed.');
    expect(filesWith(env.dataDir, DIGITS)).toEqual(['checker.db', 'checker.db.v3.bak']);

    expect(await env.run(['purge', '--older-than', '90'], { typed: ['y'] })).toBe(0);
    expect(filesWith(env.dataDir, DIGITS)).toEqual([]);
    withStore((store) => {
      expect(store.traces({ before: NOW + DAY })).toEqual({ people: 1, answers: 1, attempts: 0 });
      expect(store.getResult(OTHER.e164, 'zalo')?.status).toBe('yes');
    });
    expect(existsSync(inData('check-old.log'))).toBe(false);
    expect(existsSync(inData('check-new.log'))).toBe(true);
    // Fields this version does not know survive the change of the list.
    const { runs } = JSON.parse(readFileSync(inData('runs.json'), 'utf8')) as { runs: unknown[] };
    expect(runs).toEqual([expect.objectContaining({ csv: '/lists/new.csv', later: { kept: true } })]);
    // The history is where the user would have found that file again.
    expect(env.printed.at(-1)).toContain(join(env.dir, 'old.csv'));
    expect(existsSync(join(env.dir, 'old.csv'))).toBe(true);
  });

  it('has nothing to ask when nothing is old enough', async () => {
    withStore((store) => store.saveResults('telegram', new Map([[PERSON.e164, 'yes']]), NOW - DAY));
    expect(await env.run(['purge', '--older-than', '1'], { typed: [] })).toBe(0);
    expect(env.printed).toEqual(['Nothing stored is older than 1 day.']);
    await expect(env.run(['purge', '--older-than', '-1', '--yes'])).rejects.toThrow();
    await expect(env.run(['purge', '--older-than', '0'])).rejects.toThrow(/--yes/);
    await env.run(['purge', '--older-than', '0', '--yes']);
    expect(filesWith(env.dataDir, DIGITS)).toEqual([]);
  });

  it.skipIf(process.getuid?.() === 0)('names a file it could not delete, and still does the rest', async () => {
    seed();
    const stuck = inData('check-stuck.log');
    mkdirSync(join(stuck, 'inner'), { recursive: true });
    writeFileSync(join(stuck, 'inner', 'file'), '');
    deny(join(stuck, 'inner'), 'changes');
    utimesSync(stuck, 1, 1);
    try {
      expect(await env.run(['purge', '--older-than', '90', '--yes'])).toBe(1);
      expect(env.printed.join('\n')).toContain(`delete it yourself: ${stuck}`);
      expect(filesWith(env.dataDir, DIGITS)).toEqual([]);
      expect(existsSync(inData('check-old.log'))).toBe(false);
    } finally {
      allow(join(stuck, 'inner'));
    }
  });
});
