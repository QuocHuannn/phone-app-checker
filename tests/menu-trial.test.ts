import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.ts';
import { LANGS, translator } from '../src/i18n/index.ts';
import type { CommandResult, MenuContext, MenuHost } from '../src/menu/context.ts';
import { hostData } from '../src/menu/data.ts';
import { back, go, replace } from '../src/menu/nav.ts';
import { trialPlanPanel, trialProblemPanel, trialResultPanel, trialScreen, trialStartPanel, type TrialApp } from '../src/menu/trial.ts';
import { panelLines, type Panel, type PanelView } from '../src/menu/widgets.ts';
import type { TrialRun, TrialScore } from '../src/trial.ts';
import type { App } from '../src/types.ts';
import { createUi, displayWidth, PLAIN_UI, stripAnsi, type Ui } from '../src/ui.ts';
import { scriptedTerminal } from './helpers/menu-io.ts';

const NOW = new Date(2026, 11, 24, 10, 0).getTime();
const MIDNIGHT = new Date(2026, 11, 25, 0, 0).getTime();
const vi = translator('vi');

const window = (columns: number, rows: number): Ui => createUi({ isTTY: true, columns, rows }, { TERM: 'xterm-256color' });
const textOf = <V>(panel: Panel<V>, ui: Ui, tr = vi, view?: PanelView<V>): string => panelLines(panel, ui, tr, view).map(stripAnsi).join('\n');
/** A sentence is found wherever the window broke it. */
const flat = (text: string): string => text.replace(/\n│ ?/g, '\n').replace(/\s+/g, ' ');

const app = (name: App, known: number, more: Partial<TrialApp> = {}): TrialApp => ({ app: name, enabled: true, state: 'ready', room: 200, again: undefined, known, ...more });

const score = (name: App, more: Partial<TrialScore> = {}): TrialScore => ({
  app: name,
  asked: 20,
  judged: 20,
  agree: 20,
  wrongYes: [],
  wrongNotFound: [],
  unknown: [],
  outOfScope: [],
  saved: 0,
  verdict: 'right',
  ...more,
});

const run = (scores: TrialScore[], more: Partial<TrialRun> = {}): TrialRun => ({ scores, left: [], stopped: false, resumeAt: undefined, ...more });

describe('the start of a trial', () => {
  it('says why, and what is left of the limits it shares', () => {
    const text = flat(textOf(trialStartPanel([app('telegram', 0), app('zalo', 0, { state: 'used_up', room: 0 }), app('whatsapp', 0, { room: 12 })], vi), window(80, 24)));
    expect(text).toContain('khoảng 20 người');
    expect(text).toContain('Hôm nay còn: telegram 200 · whatsapp 12');
    expect(text).not.toContain('zalo');
  });
});

describe('what the trial will ask', () => {
  const plan = (apps: TrialApp[], ticked: App[], ui: Ui) => trialPlanPanel({ path: '/a/thu.xlsx', people: 21, invalidRows: [5, 9], apps, ticked }, ui, vi, NOW);

  it('per app the known answers and the room left today, the rows it leaves out, and the consent', () => {
    const ui = window(80, 24);
    const text = textOf(plan([app('telegram', 21), app('zalo', 18, { room: 8 }), app('whatsapp', 3, { state: 'none', room: 0 })], ['telegram', 'zalo'], ui), ui, vi, { ticked: new Set<App>(['telegram', 'zalo']) });
    expect(text).toMatch(/╭─ Chạy thử: thu\.xlsx/);
    expect(text).toContain('Bỏ qua vì số điện thoại không hợp lệ: dòng 5, 9');
    expect(text).toMatch(/\[x\] telegram +21 +200 số/);
    expect(text).toMatch(/\[x\] zalo +18 +8 số/);
    expect(text).toMatch(/\[ \] whatsapp +3 +chưa có tài khoản/);
    expect(text).toContain('zalo: hôm nay chỉ hỏi được thêm 8 số');
    expect(text).toContain('đã đồng ý');
    expect(text).toContain('Enter bắt đầu hỏi');
  });

  it('warns about a short limit only for an app that is ticked', () => {
    expect(textOf(plan([app('telegram', 21), app('zalo', 18, { room: 8 })], ['telegram'], PLAIN_UI), PLAIN_UI)).not.toContain('chỉ hỏi được thêm');
  });

  it('names at most twelve rows, and says how many more there are', () => {
    const rows = Array.from({ length: 30 }, (_, i) => i + 2);
    expect(flat(textOf(trialProblemPanel('/a/thu.xlsx', 'x', rows, window(80, 24), vi), window(80, 24)))).toContain('dòng 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, … (+18)');
  });
});

describe('the result of a trial', () => {
  const wrong = score('telegram', { judged: 19, agree: 16, wrongYes: [7], wrongNotFound: [3, 12], unknown: [9], verdict: 'wrong' });

  it('counts per app, names the wrong rows and says what to do, never how sure an app is', () => {
    const ui = window(80, 24);
    const text = textOf(trialResultPanel(run([wrong, score('whatsapp')]), ui, vi, NOW), ui);
    expect(text.split('\n').slice(0, 4)).toEqual([
      expect.stringMatching(/^╭─ ⚠ Kết quả chạy thử: có câu trả lời sai ─+$/),
      '│ ỨNG DỤNG   HỎI   ĐÚNG   SAI "CÓ"   SAI "KHÔNG THẤY"   CHƯA RÕ',
      '│ telegram    20     16          1                  2         1',
      '│ whatsapp    20     20          0                  0         0',
    ]);
    expect(flat(text)).toContain('telegram: có dùng app nhưng báo không thấy: dòng 3, 12');
    expect(flat(text)).toContain('telegram: không dùng app nhưng báo có: dòng 7');
    expect(flat(text)).toContain('whatsapp: không có câu nào sai. App chạy được ở đây, nhưng không có nghĩa là không bao giờ sai.');
    expect(text).not.toContain('%');
  });

  it('stopped by the limit: says so and from when on, offers nothing that would only hit it again', () => {
    const { tone, title, actions, notes } = trialResultPanel(
      run([score('zalo', { judged: 8, agree: 8, unknown: [10, 11], verdict: 'too_few' })], { left: [{ app: 'zalo', reasons: [{ kind: 'daily_cap' }] }], resumeAt: MIDNIGHT }),
      PLAIN_UI,
      vi,
      NOW,
    );
    expect({ tone, title }).toEqual({ tone: 'warn', title: 'Chạy thử chưa xong' });
    expect(notes).toEqual([
      'zalo: chưa hỏi hết vì hết hạn mức hôm nay.',
      'zalo: hỏi tiếp được sớm nhất từ 25/12 00:00. Khi đó hãy chạy lại với cùng file, câu trả lời đã có được giữ lại.',
    ]);
    expect(actions?.map(({ value }) => value)).toEqual(['done', 'other']);
  });

  it('shut out by the app: leads to the accounts; stopped by the user: goes on at once', () => {
    const after = (kind: 'no_accounts' | 'stopped') =>
      trialResultPanel(run([score('zalo', { judged: 0, agree: 0, verdict: 'no_answer' })], { left: [{ app: 'zalo', reasons: [{ kind }] }] }), PLAIN_UI, vi, NOW).actions?.map(({ value }) => value);
    expect(after('no_accounts')).toEqual(['done', 'accounts', 'other']);
    expect(after('stopped')).toEqual(['done', 'continue', 'other']);
  });

  it('the time to go on is that of the app that has to wait, not of one that can go on now', () => {
    const { notes, actions } = trialResultPanel(
      run([score('telegram', { judged: 5, agree: 5, verdict: 'too_few' }), score('zalo', { judged: 1, agree: 1, verdict: 'too_few' })], {
        left: [{ app: 'telegram', reasons: [{ kind: 'stopped' }] }, { app: 'zalo', reasons: [{ kind: 'daily_cap' }] }],
        resumeAt: MIDNIGHT,
      }),
      PLAIN_UI,
      vi,
      NOW,
    );
    expect(notes?.at(-1)).toMatch(/^zalo: hỏi tiếp được sớm nhất từ 25\/12 00:00/);
    expect(actions?.map(({ value }) => value)).toContain('continue');
  });

  it('says when answers were not asked now, and offers to ask again, never as the first choice', () => {
    const panel = trialResultPanel(run([score('zalo', { saved: 20 })]), PLAIN_UI, vi, NOW);
    expect(panel.notes?.at(-1)).toBe('Câu trả lời đã lưu từ lần tra trước, lần này không hỏi lại: 20.');
    expect(panel.actions?.map(({ value }) => value)).toEqual(['done', 'again', 'other']);
  });

  it('keeps the figures and the wrong rows in sight in a small window, in every language', () => {
    const ui = window(60, 18);
    for (const lang of LANGS) {
      const tr = translator(lang);
      const lines = panelLines(trialResultPanel(run([wrong, score('whatsapp'), score('zalo')]), ui, tr, NOW), ui, tr);
      expect(lines.length).toBeLessThanOrEqual(17);
      for (const line of lines) expect(displayWidth(line)).toBeLessThanOrEqual(59);
      expect(lines.map(stripAnsi).join('\n'), lang).toMatch(/3, 12/);
      const plain = flat(textOf(trialResultPanel(run([wrong, score('whatsapp')]), PLAIN_UI, tr, NOW), PLAIN_UI, tr));
      expect(plain).toContain(tr('trialMeansRight', { apps: 'whatsapp' }));
      expect(plain).toContain(tr('trialMeansWrong', { apps: 'telegram' }));
    }
  });
});

describe('the screen', () => {
  let dir: string;
  beforeEach(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'pac-trial-')));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  /** The screen on a plain terminal, over the real reader and writer of trial files. */
  async function visit(
    answers: string[],
    { accounts = ['telegram', 'zalo'], results = [], openFile }: { accounts?: App[]; results?: CommandResult[]; openFile?: (path: string) => Promise<boolean> } = {},
  ) {
    const file = join(dir, 'config.json');
    writeFileSync(file, JSON.stringify({ configVersion: 3, dataDir: join(dir, 'data') }));
    for (const name of accounts) mkdirSync(join(dir, 'data', 'sessions', name, 'a'), { recursive: true });
    const terminal = scriptedTerminal(answers);
    const runs: string[][] = [];
    const host = {
      io: terminal.io,
      cwd: dir,
      homeDir: dir,
      loadConfig: () => loadConfig(file),
      configFile: () => file,
      now: () => NOW,
      ...(openFile === undefined ? {} : { openFile }),
      run: async (args: string[]) => {
        runs.push(args);
        return results.shift() ?? { code: 0, trial: run([score('telegram')]) };
      },
    } as unknown as MenuHost;
    const menu: MenuContext = {
      host,
      data: hostData(host, () => 'en'),
      now: () => NOW,
      say: (text = '') => void terminal.io.output.write(`${text}\n`),
      lang: 'en',
      ui: PLAIN_UI,
      themeMode: 'auto',
      themeOverride: false,
    };
    return { nav: await trialScreen(menu, undefined), runs, screen: terminal.screen(), remaining: terminal.remaining() };
  }

  const filled = (content: string, name = 'known.csv'): string => {
    const path = join(dir, name);
    writeFileSync(path, content);
    return path;
  };
  const KNOWN = 'phone,telegram,zalo\n0901234567,yes,no\n0912345678,no,\n';

  it('makes the empty file where it says, opens it, and explains a file that was not filled in', async () => {
    const opened: string[] = [];
    const { nav, screen, runs, remaining } = await visit(['1', '', '1', '2', 'b', 'b'], { openFile: async (path) => opened.push(path) > 0 });
    expect(nav).toEqual(back);
    const path = join(dir, 'trial.xlsx');
    expect(existsSync(path)).toBe(true);
    // The path is longer than the line.
    expect(screen.replace(/\s/g, '')).toContain(`Enter=${path}`);
    expect(opened).toEqual([path]);
    expect(screen).toContain('The file has no known answer to compare with.');
    expect(screen).toContain('Under each app write yes or no');
    expect(runs).toEqual([]);
    expect(remaining).toEqual([]);
  });

  it('never replaces a file, takes a folder or a bare name, and asks again where nothing can be saved', async () => {
    writeFileSync(join(dir, 'trial.xlsx'), 'mine');
    mkdirSync(join(dir, 'lists'));
    const { screen } = await visit(['1', 'trial', 'gone/x.xlsx', 'lists', 'b', '1', '', 'b', 'b']);
    expect(screen).toContain('already exists and was left as it is');
    expect(screen).toContain('The file could not be saved in ');
    expect(existsSync(join(dir, 'lists', 'trial-2.xlsx'))).toBe(true);
    expect(existsSync(join(dir, 'trial-2.xlsx'))).toBe(true);
    // Without a way to open a file, nothing offers it.
    expect(screen).not.toContain('Open the file');
  });

  it('runs a filled file with the chosen apps and stops at the limits instead of waiting', async () => {
    const path = filled(KNOWN);
    const { nav, runs, screen } = await visit(['2', path, '1', '1']);
    expect(nav).toEqual(back);
    expect(runs).toEqual([['trial', '--apps', 'telegram', '--no-wait', '--', path]]);
    expect(screen).toContain('Result of the trial');
  });

  it('asks again on request, with the option of the command', async () => {
    const path = filled(KNOWN);
    const saved = { code: 0, trial: run([score('telegram', { saved: 20 })]) };
    const { runs } = await visit(['2', path, '', '2', '1'], { results: [saved] });
    expect(runs.map((args) => args.includes('--ask-again'))).toEqual([false, true]);
  });

  it('a file without a column named after an app says what the columns are called, not which option to add', async () => {
    const { screen, runs } = await visit(['2', filled('name,phone\nLan,0901234567\n'), 'b', 'b']);
    expect(screen).toContain('one of these names: telegram, whatsapp, zalo');
    expect(screen).not.toContain('--template');
    expect(runs).toEqual([]);
  });

  it('without an account for its apps it leads to the login and back here', async () => {
    const { nav, screen, runs } = await visit(['2', filled(KNOWN), '1'], { accounts: [] });
    expect(screen).toContain('No app can be asked yet');
    expect(nav).toEqual(replace(go('login', { then: go('trial', { list: expect.objectContaining({ input: { path: join(dir, 'known.csv') } }) }) })));
    expect(runs).toEqual([]);
  });

  it('a run that failed says why and can be tried again', async () => {
    const { runs, screen } = await visit(['2', filled(KNOWN), '', '1', '1'], { results: [{ code: 1, error: 'another check is running' }] });
    expect(screen).toContain('another check is running');
    expect(runs).toHaveLength(2);
  });
});
