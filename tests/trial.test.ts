import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CATALOGS, LANGS, translator } from '../src/i18n/index.ts';
import type { AppRunSummary } from '../src/scheduler.ts';
import type { StoredResult } from '../src/store.ts';
import { parseTrial, readTrialFile, scoreTrial, writeTrialTemplate, type TrialInput } from '../src/trial.ts';
import type { App, CheckStatus } from '../src/types.ts';
import { commandEnv, everybody, NOW, type CommandEnv, type FakeCheck } from './helpers/command-env.ts';
import { writeTestWorkbook } from './helpers/workbook.ts';

const DAY = 24 * 60 * 60 * 1000;
const tr = translator('en');

let env: CommandEnv;

beforeEach(() => {
  env = commandEnv();
});
afterEach(() => env.dispose());

const file = (content: string | Buffer, name = 'trial.csv'): string => {
  const path = join(env.dir, name);
  writeFileSync(path, content);
  return path;
};
const parseFile = (path: string): TrialInput => parseTrial(readTrialFile(path, { defaultRegion: 'VN' }), 'VN', tr);

describe('reading a trial file', () => {
  it('reads Vietnamese and English answers, and leaves empty and unknown ones out', () => {
    const path = file(
      ['Tên,SĐT,Zalo,WhatsApp,Telegram', 'An,0901234501,Có,yes,X', 'Bình,0901234502,Không,NO,-', 'Chi,0901234503,,?,không biết', 'Dũng,0901234504, co ,chưa đăng ký,không có'].join('\n'),
    );
    expect(parseFile(path).people.map(({ row, expected }) => ({ row, expected }))).toEqual([
      { row: 2, expected: { zalo: 'yes', whatsapp: 'yes', telegram: 'yes' } },
      { row: 3, expected: { zalo: 'not_found', whatsapp: 'not_found', telegram: 'not_found' } },
      { row: 4, expected: {} },
      { row: 5, expected: { zalo: 'yes', whatsapp: 'not_found', telegram: 'not_found' } },
    ]);
  });

  it('counts rows as a spreadsheet shows them: blank rows and cells with line breaks included, a "sep=" line not', () => {
    const path = file('sep=;\r\nPhone;Whats App;Note\r\n0901234501;yes;"two\r\nlines"\r\n\r\n0901234502;no;\r\nnot a number;yes;\r\n');
    expect(parseFile(path)).toEqual({
      people: [
        { row: 2, phone: { e164: '+84901234501', country: 'VN' }, expected: { whatsapp: 'yes' } },
        { row: 4, phone: { e164: '+84901234502', country: 'VN' }, expected: { whatsapp: 'not_found' } },
      ],
      invalidRows: [5],
    });
  });

  it('refuses what it would have to guess, naming rows and never numbers', () => {
    const phones = ['0901234501', '0901234502'];
    expect(() => parseFile(file(`phone,zalo\n${phones[0]},maybe\n${phones[1]},yes\n`))).toThrow('neither yes, no nor empty: row 2 (zalo).');
    expect(() => parseFile(file(`phone,zalo\n${phones[0]},yes\n+84 ${phones[0]?.slice(1)},no\n`))).toThrow('different answer: row 3 (zalo).');
    expect(() => parseFile(file(`phone,name\n${phones[0]},An\n`))).toThrow(/no column named after an app/);
    const many = file(`phone,zalo\n${Array.from({ length: 30 }, (_, i) => `09012345${10 + i},hm`).join('\n')}\n`);
    expect(() => parseFile(many)).toThrow(/row 11 \(zalo\), \.\.\.\.$/);
  });

  it('merges a number that is in the file twice when the answers agree', () => {
    expect(parseFile(file('phone,zalo,telegram\n0901234501,yes,\n+84901234501,yes,no\n')).people).toEqual([
      { row: 2, phone: { e164: '+84901234501', country: 'VN' }, expected: { zalo: 'yes', telegram: 'not_found' } },
    ]);
  });
});

describe('scoring', () => {
  const run = { startedAt: NOW, now: NOW + 1000, maxAgeMs: 30 * DAY };
  /** Row n of the trial expects `known[n]` and the app answers `given[n]`. */
  const score = (known: (CheckStatus | undefined)[], given: (CheckStatus | StoredResult | undefined)[], app: App = 'telegram') => {
    const people = known.map((answer, index) => ({
      row: index + 2,
      phone: { e164: `+8490123450${index}`, country: 'VN' },
      expected: answer === 'yes' || answer === 'not_found' ? { [app]: answer } : {},
    }));
    const results = new Map<string, StoredResult>();
    for (const [index, answer] of given.entries()) {
      const e164 = people[index]?.phone.e164;
      if (answer !== undefined && e164 !== undefined) results.set(e164, typeof answer === 'string' ? { status: answer, checkedAt: NOW } : answer);
    }
    return scoreTrial({ people, invalidRows: [] }, [{ app, results } as unknown as AppRunSummary], run)[0];
  };

  it('tells the two kinds of wrong answer apart, by row', () => {
    expect(score(['yes', 'yes', 'not_found', 'not_found', 'yes', undefined], ['yes', 'not_found', 'yes', 'not_found', 'unknown', 'yes'])).toEqual({
      app: 'telegram', asked: 5, judged: 4, agree: 2, wrongYes: [4], wrongNotFound: [3], unknown: [6], outOfScope: [], saved: 0, verdict: 'wrong',
    });
  });

  it('does not judge answers that are too old, marked for a re-check or dated in the future', () => {
    const old = { status: 'yes', checkedAt: NOW - 31 * DAY } as const;
    const doubted = { status: 'yes', checkedAt: NOW - DAY, needsRecheck: true } as const;
    const future = { status: 'yes', checkedAt: NOW + DAY } as const;
    const saved = { status: 'yes', checkedAt: NOW - DAY } as const;
    expect(score(['yes', 'yes', 'yes', 'yes'], [old, doubted, future, saved])).toMatchObject({ judged: 1, saved: 1, unknown: [2, 3, 4] });
  });

  it('calls an app right only with ten answers, three of each kind; it calls one wrong at the first wrong answer', () => {
    const known = (yes: number, no: number): CheckStatus[] => [...Array<CheckStatus>(yes).fill('yes'), ...Array<CheckStatus>(no).fill('not_found')];
    const verdict = (yes: number, no: number) => score(known(yes, no), known(yes, no))?.verdict;
    expect(verdict(7, 3)).toBe('right');
    expect(verdict(8, 2)).toBe('too_few');
    expect(verdict(5, 4)).toBe('too_few');
    expect(score(known(7, 3), [...known(7, 2), 'yes'])?.verdict).toBe('wrong');
    expect(score(known(2, 0), [undefined, 'unknown'])?.verdict).toBe('no_answer');
  });
});

describe('trial', () => {
  /** Ten people, rows 2 to 11: the odd rows have every app. */
  const list = (): string => file(['phone,telegram,zalo,line', ...Array.from({ length: 10 }, (_, i) => `09012345${10 + i},${i % 2 ? 'yes' : 'no'},${i < 2 ? 'yes' : ''},`)].join('\n'));
  const honest: FakeCheck = (numbers) => new Map(numbers.map(({ e164 }) => [e164, Number(e164.at(-1)) % 2 ? 'yes' : 'not_found']));

  it('asks only where an answer is known, and shows the table and the rows to look at', async () => {
    const wrong: FakeCheck = (numbers, app) => {
      const answers = honest(numbers, app);
      if (app === 'telegram') answers.set('+84901234513', 'not_found').set('+84901234514', 'yes');
      return answers;
    };
    expect(await env.run(['trial', list()], { check: wrong })).toBe(0);
    expect(env.sent.filter((line) => line.startsWith('zalo'))).toEqual(['zalo +84901234510', 'zalo +84901234511']);
    expect(env.sent.filter((line) => line.startsWith('telegram'))).toHaveLength(10);
    const said = env.printed.join('\n');
    expect(said).toMatch(/app\s+asked\s+answered\s+right\s+wrong yes\s+wrong not_found\s+no answer/);
    expect(said).toMatch(/telegram\s+10\s+10\s+8\s+1\s+1\s+0/);
    expect(said).toMatch(/zalo\s+2\s+2\s+1\s+0\s+1\s+0/);
    expect(said).toContain('has the app, but was not found: rows 5');
    expect(said).toContain('reported as yes: rows 6');
    expect([...env.printed, ...env.logs].join('\n')).not.toMatch(/9012345\d\d/);
    // A trial is not a run: no report, no history.
    expect(readdirSync(env.dir).sort()).toEqual(['config.json', 'data', 'lifecycle', 'trial.csv']);
    expect(existsSync(join(env.dataDir, 'runs.json'))).toBe(false);
  });

  it('uses the stored answers and the caps of a normal check, and asks again only when told to', async () => {
    const path = list();
    await env.run(['trial', path, '--apps', 'telegram'], { check: honest });
    expect(env.printed.join('\n')).toContain('telegram: all 10 answers are right');
    env.sent.length = 0;
    env.now += DAY;
    await env.run(['trial', path, '--apps', 'telegram'], { check: honest });
    expect(env.sent).toEqual([]);
    expect(env.printed.at(-1)).toContain('already saved and not asked again: 10.');
    await env.run(['trial', path, '--apps', 'telegram', '--ask-again'], { check: honest });
    expect(env.sent).toHaveLength(10);
    // An app that stops answering after that must not be judged by what it said before.
    env.now += DAY;
    await env.run(['trial', path, '--apps', 'telegram', '--ask-again'], { check: everybody('unknown') });
    expect(env.printed.at(-1)).toMatch(/telegram\s+10\s+0\s+0\s+0\s+0\s+10/);
    expect(env.printed.at(-1)).toContain('no answer at all');
  });

  it('refuses a file that has nothing to judge before it takes an account', async () => {
    await expect(env.run(['trial', file('phone,line,zalo\n0901234501,yes,\n')])).rejects.toThrow(/no known answer for the apps that are turned on/);
    await expect(env.run(['trial'])).rejects.toThrow(/--template/);
    expect(env.sent).toEqual([]);
    expect(existsSync(join(env.dataDir, 'checker.db'))).toBe(false);
  });

  it('names the rows and the apps it leaves out', async () => {
    await env.run(['trial', file('phone,zalo,line\n12,yes,\n+6591234567,yes,\n0901234501,yes,no\n')]);
    expect(env.logs.join('\n')).toContain('answers were not used: line.');
    expect(env.logs.join('\n')).toContain('not valid: rows 2');
    expect(env.printed.join('\n')).toMatch(/zalo\s+1\s+1\s+1\s+0\s+0\s+0/);
    expect(env.printed.join('\n')).toContain('not checked for numbers of that country: rows 3');
    expect(env.sent).toEqual(['zalo +84901234501']);
  });
});

describe('a trial with a consent column', () => {
  const asked = async (rows: string[], ...options: string[]): Promise<string[]> => {
    env.sent.length = 0;
    await env.run(['trial', file(['phone,zalo,Đồng ý', ...rows].join('\n')), '--consent-column', 'đồng ý', ...options]);
    return env.sent.map((line) => line.replace('zalo +849012345', ''));
  };

  it('asks only about people with a clear yes, and one clear no blocks the number on every row', async () => {
    const rows = ['0901234501,yes,có', '0901234502,yes,không', '0901234503,no,', '0901234504,yes,có', '+84901234504,yes,không', '0901234505,no,để hỏi lại'];
    expect(await asked(rows)).toEqual(['01']);
    const said = env.logs.join('\n');
    expect(said).toContain('Consent column "Đồng ý": 2 yes, 2 no, 1 empty, 1 unclear.');
    expect(said).toContain('--consent-yes');
    expect(env.printed.at(-1)).toMatch(/zalo\s+1\s+1\s+1\s+0\s+0\s+0/);
  });

  it('--consent-yes names more answers that mean yes, never a no', async () => {
    expect(await asked(['0901234501,yes,ký rồi', '0901234502,yes,không'], '--consent-yes', 'ký rồi')).toEqual(['01']);
    await expect(asked(['0901234501,yes,không'], '--consent-yes', 'không')).rejects.toThrow();
  });

  it('asks nobody when nobody agreed or the column is not there, and says so', async () => {
    await expect(asked(['0901234501,yes,không'])).rejects.toThrow('Nobody with a valid number has a clear yes');
    await expect(env.run(['trial', file('phone,zalo\n0901234501,yes\n'), '--consent-column', 'agreed'])).rejects.toThrow(/agreed/);
    expect(env.sent).toEqual([]);
  });

  it('reads the column of a workbook too', async () => {
    const path = join(env.dir, 'trial.xlsx');
    writeTestWorkbook(path, [{ name: 'Trial', rows: [['Phone', 'zalo', 'Consent'], ['0901234501', 'yes', 'yes'], ['0901234502', 'yes', 'no']] }]);
    await env.run(['trial', path, '--consent-column', '3']);
    expect(env.sent).toEqual(['zalo +84901234501']);
  });
});

describe('stopping a trial', () => {
  it('keeps the answers of the batch that was out, says what is missing and exits 130', async () => {
    const listeners = process.listenerCount('SIGINT');
    const path = file(['phone,telegram', ...Array.from({ length: 10 }, (_, i) => `09012345${10 + i},yes`)].join('\n'));
    const interrupted: FakeCheck = (numbers, app) => {
      process.emit('SIGINT');
      return everybody('yes')(numbers, app);
    };
    // On a terminal with colours, where the dashboard is on the screen meanwhile.
    const screen = Object.assign(new PassThrough(), { isTTY: true, columns: 100, rows: 40 });
    let drawn = '';
    screen.on('data', (chunk) => (drawn += String(chunk)));
    const code = await env.run(['trial', path], { check: interrupted, deps: { display: screen, env: { TERM: 'xterm-256color' } } });
    expect(code).toBe(130);
    expect(env.sent).toHaveLength(5);
    expect(env.logs.join('\n')).toContain('Stopping: waiting for the lookups');
    // A trial has no report to save.
    expect(drawn).toContain('Ctrl+C stops; the answers you have so far are kept');
    expect(drawn).not.toContain('saves the report');
    // Said once: the dashboard has a line of its own for it.
    expect(drawn).toContain('about 7 min at most');
    expect(env.logs.join('\n')).not.toContain('at most');
    expect(env.printed.join('\n')).toMatch(/telegram\s+10\s+5\s+5\s+0\s+0\s+5/);
    expect(env.printed.join('\n')).toContain('no answer: rows 7, 8, 9, 10, 11');
    expect(process.listenerCount('SIGINT')).toBe(listeners);
    expect(existsSync(join(env.dataDir, 'check.lock'))).toBe(false);

    await env.run(['trial', path]);
    expect(env.sent).toHaveLength(10);
    expect(env.printed.at(-1)).toMatch(/telegram\s+10\s+10\s+10/);
  });
});

describe('the empty trial file', () => {
  it.each(LANGS)('can be filled in and read back in %s', (lang) => {
    const path = join(env.dir, `${lang}.csv`);
    writeTrialTemplate(path, ['telegram', 'zalo'], translator(lang));
    expect(readFileSync(path, 'utf8')).toBe(`\uFEFF${CATALOGS[lang].trialColPhone},telegram,zalo\r\n`);
    writeFileSync(path, `${readFileSync(path, 'utf8')}0901234501,yes,\r\n0901234502,,no\r\n`);
    expect(parseFile(path).people.map(({ expected }) => expected)).toEqual([{ telegram: 'yes' }, { zalo: 'not_found' }]);
  });

  it('never replaces a file, and has the enabled apps unless others are named', async () => {
    const path = join(env.dir, 'mine.csv');
    await env.run(['trial', '--template', path]);
    const written = readFileSync(path, 'utf8');
    expect(written).toContain('Phone number,telegram,zalo');
    await expect(env.run(['trial', '--template', path, '--apps', 'line'])).rejects.toThrow(/already exists/);
    expect(readFileSync(path, 'utf8')).toBe(written);
    await expect(env.run(['trial', '--template', join(env.dir, 'mine.doc')])).rejects.toThrow(/must end in \.csv/);
  });
});
