import { afterEach, describe, expect, it, vi } from 'vitest';
import { LANGS, translator, type Translator } from '../src/i18n/index.ts';
import { DEFAULT_APPS } from '../src/config.ts';
import type { AppWork } from '../src/estimate.ts';
import { ProgressRenderer, type AccountProgress, type ProgressEvent } from '../src/progress.ts';
import type { App, CheckStatus } from '../src/types.ts';
import { createUi, displayWidth, formatDuration, formatLocalTime, PLAIN_UI, stripAnsi, type ResolvedTheme } from '../src/ui.ts';
import { screenGrid } from './helpers/screen-grid.ts';

const ESC = '';
const RICH_ENV = { TERM: 'xterm-256color' };

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const MORNING = new Date(2026, 11, 24, 10, 43, 0).getTime();

afterEach(() => {
  vi.useRealTimers();
});

function setup(options: {
  mode: 'bar' | 'lines' | 'plain';
  columns?: number;
  rows?: number;
  rich?: boolean;
  tickMs?: number;
  title?: string;
  logPath?: string;
  tr?: Translator;
  lineIntervalMs?: number;
  theme?: ResolvedTheme;
}) {
  vi.useFakeTimers();
  let clock = MORNING;
  const writes: string[] = [];
  const lines: string[] = [];
  const columns = options.columns ?? 100;
  const rows = options.rows ?? 30;
  const stream = { isTTY: options.rich !== false, columns, rows };
  const ui = options.rich === false ? PLAIN_UI : createUi(stream, RICH_ENV, options.theme);
  const grid = screenGrid({ columns, rows });
  const renderer = new ProgressRenderer({
    mode: options.mode,
    ui,
    stream: {
      write: (text) => {
        writes.push(text);
        grid.feed(text);
      },
    },
    line: (text) => lines.push(text),
    now: () => clock,
    ...(options.title === undefined ? {} : { title: options.title }),
    ...(options.logPath === undefined ? {} : { logPath: options.logPath }),
    ...(options.lineIntervalMs === undefined ? {} : { lineIntervalMs: options.lineIntervalMs }),
    ...(options.tickMs === undefined ? {} : { tickMs: options.tickMs }),
    ...(options.tr === undefined ? {} : { tr: options.tr }),
  });
  // In bar mode `update` only records; the frame is drawn by the 1 Hz interval (the first update
  // draws once at once). Firing the timer draws the recorded state.
  const draw = () => vi.advanceTimersByTime(options.tickMs ?? 1000);
  return {
    renderer,
    writes,
    lines,
    draw,
    grid,
    advance: (ms: number) => {
      clock += ms;
      vi.advanceTimersByTime(ms);
    },
    now: () => clock,
    /** The rows a terminal would show right now, as one string. */
    screen: () => grid.snapshot(),
  };
}

const event = (
  app: ProgressEvent['app'],
  needed: number,
  remaining: number,
  waiting?: ProgressEvent['waiting'],
  accounts?: AccountProgress[],
): ProgressEvent => ({
  app,
  needed,
  remaining,
  ...(waiting === undefined ? {} : { waiting }),
  ...(accounts === undefined ? {} : { accounts }),
});

const ALL_STATUSES: Record<CheckStatus, number> = { yes: 0, not_found: 0, unknown: 0 };

const acct = (
  account: string,
  state: AccountProgress['state'],
  extra: Partial<AccountProgress> = {},
): AccountProgress => {
  const counts: Record<CheckStatus, number> = { ...ALL_STATUSES, ...(extra.counts ?? {}) };
  const { counts: _counts, done: explicitDone, ...rest } = extra;
  const done = explicitDone ?? counts.yes + counts.not_found + counts.unknown;
  return { account, state, ...rest, counts, done };
};

/** What the scheduler reports with an event of `count` numbers left and one account per given usage. */
const work = (app: App, count: number, used: number[] = [0]): AppWork => ({
  app,
  pacing: DEFAULT_APPS[app],
  together: count,
  alone: 0,
  accounts: used.map((usedToday, i) => ({
    state: { app, name: `a${i}`, cooldownUntil: 0, disabledReason: null, day: '2026-12-24', usedToday, nextAllowedAt: 0, lastBatchMs: null, avgBatchMs: null, batchesDone: 0 },
  })),
});

const counted = (yes: number, notFound: number, unknown = 0): Partial<AccountProgress> => ({ counts: { yes, not_found: notFound, unknown } });

/** Three apps in the middle of a run: telegram on two accounts, one of them limited; whatsapp done; zalo pausing. */
function typicalRun(renderer: ProgressRenderer, now: number): void {
  renderer.update({
    ...event('telegram', 116, 60, undefined, [
      acct('tg1', 'waiting', { waitingUntil: now + 28 * SECOND, waitingFor: 'pacing', roomToday: 154, ...counted(18, 28) }),
      acct('tg2', 'cooldown', { waitingUntil: now + 30 * HOUR, waitingFor: 'limit', roomToday: 190, ...counted(3, 7) }),
    ]),
    work: work('telegram', 60, [46]),
  });
  renderer.update({ ...event('whatsapp', 116, 0, undefined, [acct('wa1', 'done', { roomToday: 184, ...counted(98, 18) })]), work: work('whatsapp', 0) });
  renderer.update({
    ...event('zalo', 116, 101, undefined, [acct('z1', 'waiting', { waitingUntil: now + 41 * SECOND, waitingFor: 'pacing', roomToday: 15, ...counted(11, 4) })]),
    work: work('zalo', 101, [15]),
  });
  renderer.update({
    ...event('zalo', 116, 100, undefined, [acct('z1', 'waiting', { waitingUntil: now + 41 * SECOND, waitingFor: 'pacing', roomToday: 14, ...counted(12, 4) })]),
    work: work('zalo', 100, [16]),
  });
}

describe('ProgressRenderer on a rich terminal (dashboard)', () => {
  it('shows per app what is done, found and happening, an honest finish time, the room left today and the latest event', () => {
    const t = setup({ mode: 'bar', columns: 80, rows: 24, title: 'Checking customers.csv' });
    typicalRun(t.renderer, t.now());
    t.draw();
    // Zalo may ask 14 more numbers today, 30 on each of the next two days and the last 26 on the third: 27 December.
    expect(t.grid.text().filter((row) => row !== '')).toEqual([
      '╭─ Checking customers.csv ─────────────────────────────────────────────────────',
      '│ ███████████████░░░░░░░░░░░░░  54%  188 of 348 checks · running for 0 s',
      '│ Earliest finish 27 Dec 00:19 (in about 3 days, slowest: zalo)',
      '│',
      '│ APP          DONE  YES  NOT FOUND  UNKNOWN  NOW',
      '│ telegram   56/116   21         35        0  ○ next batch in 28 s',
      '│   tg1          46   18         28        0  ○ next batch in 28 s',
      '│   tg2          10    3          7        0  ⚠ app limit until 25 Dec 16:43',
      '│ whatsapp  116/116   98         18        0  ✔ done',
      '│ zalo       16/116   12          4        0  ○ next batch in 41 s',
      '│',
      '│ Left today: telegram 344 · whatsapp 184 · zalo 14',
      '│ 10:43 zalo z1: 1 checked, 100 left',
      '╰──────────────────────────────────────────────────────────────────────────────',
      'Ctrl+C stops and saves the result (run again to continue)',
    ]);
    t.renderer.finish();
  });

  it('gives a pause, a limit set by the app, a rest after an error and the daily cap different words and icons', () => {
    const t = setup({ mode: 'bar', columns: 90, rows: 24, theme: 'dark' });
    const until = t.now() + 90 * MINUTE;
    t.renderer.update(
      event('telegram', 40, 40, undefined, [
        acct('busy', 'working'),
        acct('turn', 'waiting'),
        acct('pause', 'waiting', { waitingUntil: t.now() + 40 * SECOND, waitingFor: 'pacing' }),
        acct('limit', 'cooldown', { waitingUntil: until, waitingFor: 'limit' }),
        acct('error', 'cooldown', { waitingUntil: until, waitingFor: 'error' }),
        acct('cap', 'cooldown', { waitingUntil: t.now() + 14 * HOUR, waitingFor: 'daily_cap' }),
        acct('gone', 'disabled'),
      ]),
    );
    const raw = t.writes.join('');
    expect(raw).toContain(`${ESC}[32m● checking${ESC}[39m`);
    expect(raw).toContain(`${ESC}[2m○ waiting its turn${ESC}[22m`);
    expect(raw).toContain(`${ESC}[2m○ next batch in 40 s${ESC}[22m`);
    expect(raw).toContain(`${ESC}[33m⚠ app limit until 12:13${ESC}[39m`);
    expect(raw).toContain(`${ESC}[33m⚠ resting until 12:13${ESC}[39m`);
    expect(raw).toContain(`${ESC}[2m◷ daily limit, back tomorrow${ESC}[22m`);
    expect(raw).toContain(`${ESC}[31m✖ not usable${ESC}[39m`);
    t.renderer.finish();
  });

  it('frame and header follow the theme, and a warning on a light one is amber that can be read', () => {
    const limited = event('zalo', 10, 5, undefined, [acct('z', 'cooldown', { waitingUntil: MORNING + HOUR, waitingFor: 'limit' })]);
    const light = setup({ mode: 'bar', theme: 'light' });
    light.renderer.update(limited);
    const raw = light.writes.join('');
    expect(raw).toContain(`${ESC}[38;5;94m⚠ app limit until 11:43${ESC}[39m`);
    expect(raw).toContain(`${ESC}[34m│${ESC}[39m`);
    expect(raw).toMatch(/\[34mAPP /);
    expect(raw).not.toContain(`${ESC}[36m`);
    light.renderer.finish();
  });

  it.each(LANGS)('fits 80x24 and 60x18 with every app row, its progress and its whole state (%s)', (lang) => {
    for (const [columns, rows] of [
      [80, 24],
      [60, 18],
    ] as const) {
      const tr = translator(lang);
      const t = setup({ mode: 'bar', columns, rows, tr, title: tr('dashTitle', { file: 'customers.csv', numbers: 116 }), logPath: '/tmp/run.log' });
      typicalRun(t.renderer, t.now());
      t.draw();
      // The bytes, not the grid: that puts a gap after every wide character.
      const screen = stripAnsi(t.writes.at(-1) ?? '');
      // The first row of a taller frame would have scrolled away.
      expect(t.grid.text()[0], `${columns}x${rows}`).toMatch(/^╭─/);
      for (const done of ['56/116', '116/116', '16/116']) expect(screen).toContain(done);
      expect(screen).toContain(tr('dashPacing', { left: formatDuration(28 * SECOND, tr) }));
      expect(screen).toContain(tr('dashPacing', { left: formatDuration(41 * SECOND, tr) }));
      expect(screen).toContain(tr('dashDone'));
      expect(screen).toContain(formatLocalTime(new Date(2026, 11, 27, 0, 19).getTime(), tr, MORNING));
      expect(screen).toContain('whatsapp 184');
      const hasColumns = screen.includes(tr('dashColNotFound'));
      if (columns === 80) expect(hasColumns).toBe(true);
      if (!hasColumns) expect(screen).toContain(tr('dashCounts', { yes: 131, notFound: 57, unknown: 0 }));
      for (const line of t.writes.join('').split('\n')) expect(displayWidth(line), line).toBeLessThanOrEqual(columns - 1);
      t.renderer.finish();
    }
  });

  it('puts numbers under the end of their header, also when a translated header is wide (vi, ko)', () => {
    for (const lang of ['vi', 'ko'] as const) {
      const tr = translator(lang);
      const t = setup({ mode: 'bar', columns: 100, rows: 24, tr });
      t.renderer.update(event('telegram', 40, 9, undefined, [acct('a', 'working', counted(11, 17, 3))]));
      const lines = stripAnsi(t.writes.join('')).split('\n');
      const endOf = (line: string | undefined, text: string): number => displayWidth((line ?? '').slice(0, (line ?? '').indexOf(text) + text.length));
      const header = lines.find((line) => line.includes(tr('dashColNotFound')));
      const row = lines.find((line) => line.includes('telegram'));
      expect(endOf(row, '31/40')).toBe(endOf(header, tr('dashColDone')));
      expect(endOf(row, ' 17')).toBe(endOf(header, tr('dashColNotFound')));
      expect(endOf(row, ' 3 ')).toBe(endOf(header, tr('dashColUnknown')) + 1);
      t.renderer.finish();
    }
  });

  it('redraws at most once a second: many batch reports between ticks make one frame', () => {
    const t = setup({ mode: 'bar' });
    t.renderer.update(event('zalo', 10, 10, undefined, [acct('z', 'working')]));
    expect(t.writes).toHaveLength(1); // the first frame is drawn at once
    for (let left = 9; left >= 5; left--) t.renderer.update(event('zalo', 10, left, undefined, [acct('z', 'working')]));
    expect(t.writes).toHaveLength(1); // recorded only, nothing redrawn yet
    t.draw();
    expect(t.writes).toHaveLength(3); // erase + one frame for all five reports
    t.advance(1000);
    expect(t.writes).toHaveLength(5); // the timer keeps redrawing once a second
    t.renderer.finish();
  });

  it('counts the pause down on the timer, and never shows a wait that is over', () => {
    const t = setup({ mode: 'bar' });
    t.renderer.update(event('zalo', 10, 5, undefined, [acct('z', 'waiting', { waitingUntil: t.now() + 40 * SECOND, waitingFor: 'pacing' })]));
    expect(t.screen()).toContain('next batch in 40 s');
    t.advance(15 * SECOND);
    expect(t.screen()).toContain('next batch in 25 s');
    t.advance(30 * SECOND);
    expect(t.screen()).toContain('waiting its turn');
    t.renderer.finish();
  });

  it('gives up account rows, then notes, then the table as the window gets shorter, and never outgrows it', () => {
    const views = [24, 16, 13, 11, 8, 6].map((rows) => {
      const t = setup({ mode: 'bar', columns: 80, rows });
      typicalRun(t.renderer, t.now());
      t.draw();
      expect(t.grid.text()[0], `${rows} rows`).toMatch(/^╭/);
      const screen = t.screen();
      t.renderer.finish();
      expect(t.screen().trim(), `${rows} rows, after finish`).toBe('');
      return ['tg1', 'Left today', 'zalo       16/116', '188 of 348'].filter((part) => screen.includes(part));
    });
    expect(views).toEqual([
      ['tg1', 'Left today', 'zalo       16/116', '188 of 348'],
      ['Left today', 'zalo       16/116', '188 of 348'],
      ['Left today', 'zalo       16/116', '188 of 348'],
      ['zalo       16/116', '188 of 348'],
      ['188 of 348'],
      ['188 of 348'],
    ]);
  });

  it('never draws past the edge of a narrow window, and keeps what is done in front of the state', () => {
    for (const columns of [59, 40, 24]) {
      const t = setup({ mode: 'bar', columns, rows: 30 });
      typicalRun(t.renderer, t.now());
      t.draw();
      expect(t.screen()).toMatch(/telegram\s+56\/116/);
      for (const line of t.writes.join('').split('\n')) expect(displayWidth(line), `@${columns}`).toBeLessThanOrEqual(columns - 1);
      t.renderer.finish();
    }
  });

  it('a quick first batch does not promise a quick finish: 10,000 numbers on zalo take most of a year', () => {
    const t = setup({ mode: 'bar' });
    const zalo = (left: number, used: number): ProgressEvent => ({
      ...event('zalo', 10_000, left, undefined, [acct('z', 'working', counted(used, 0))]),
      work: work('zalo', left, [used]),
    });
    t.renderer.update(zalo(10_000, 0));
    t.advance(3 * SECOND);
    t.renderer.update(zalo(9_999, 1));
    t.draw();
    // 0.3.0 divided what was done by the seconds it took and said about 8 hours.
    expect(t.screen()).toContain('in about 333 days');
    t.renderer.finish();
  });

  it('a batch that takes longer than expected moves the finish time instead of leaving it in the past', () => {
    const t = setup({ mode: 'bar' });
    const [account] = work('zalo', 0).accounts;
    if (account === undefined) throw new Error('no account');
    const last: AppWork = { ...work('zalo', 0), accounts: [{ ...account, running: { count: 1, startedAt: t.now() } }] };
    t.renderer.update({ ...event('zalo', 1, 1, undefined, [acct('z', 'working')]), work: last });
    expect(t.screen()).toContain('Earliest finish 10:43');
    t.advance(5 * MINUTE);
    expect(t.screen()).toContain('Earliest finish 10:48');
    t.renderer.finish();
  });

  it('a run that stops at the daily limit says when it stops and how much is left for another day', () => {
    const t = setup({ mode: 'bar' });
    const accounts = [acct('z', 'working', { roomToday: 30 })];
    t.renderer.update({ ...event('zalo', 116, 116, undefined, accounts), work: work('zalo', 116), waitsWhenBlocked: false });
    expect(t.screen()).toMatch(/Stops about 11:0\d \(in 2\d min\); 86 checks left for another day/);
    // Little enough for today: then the time is the finish.
    t.renderer.update({ ...event('zalo', 116, 10, undefined, accounts), work: work('zalo', 10), waitsWhenBlocked: false });
    t.draw();
    expect(t.screen()).toContain('Earliest finish 10:49 (in 7 min, slowest: zalo)');
    t.renderer.finish();
  });

  it('says that nobody can check the rest when the only account is lost, and notes when that happened', () => {
    const t = setup({ mode: 'bar' });
    t.renderer.update({ ...event('zalo', 10, 9, undefined, [acct('z1', 'working', counted(1, 0))]), work: work('zalo', 9) });
    t.advance(MINUTE);
    t.renderer.update({ ...event('zalo', 10, 9, undefined, [acct('z1', 'disabled', counted(1, 0))]), work: { ...work('zalo', 9), accounts: [] } });
    t.draw();
    expect(t.screen()).toContain('Finish time not known: no account can check the rest');
    expect(t.screen()).toMatch(/zalo\s+1\/10 .*✖ not usable/);
    expect(t.screen()).toContain('10:44 zalo z1: not usable');
    t.renderer.finish();
  });

  it('stopping() replaces the finish time and the hint at once, and draws nothing before the first or after the last frame', () => {
    const t = setup({ mode: 'bar' });
    t.renderer.stopping();
    expect(t.writes).toEqual([]);
    typicalRun(t.renderer, t.now());
    expect(t.screen()).toContain('Stopping: waiting for the current batch to finish');
    expect(t.screen()).not.toContain('Earliest finish');
    // What another Ctrl+C does, and that nothing is lost by it.
    expect(t.screen().replace(/\n│? ?/g, ' ')).toContain('Ctrl+C again ends the program at once, without a result file. The answers so far are saved');
    t.renderer.finish();
    const count = t.writes.length;
    t.renderer.stopping();
    expect(t.writes).toHaveLength(count);
  });

  it('says how long the batches that are out can take at most once the run is being stopped, and counts down', () => {
    const t = setup({ mode: 'bar' });
    const end = t.now() + 3 * MINUTE;
    t.renderer.update({ ...event('zalo', 10, 9, undefined, [acct('z1', 'working')]), batchesEndBy: end });
    t.renderer.update({ ...event('telegram', 10, 9, undefined, [acct('t1', 'working')]), batchesEndBy: end - MINUTE });
    t.draw();
    expect(t.screen()).not.toContain('at most');
    t.renderer.stopping();
    expect(t.screen()).toContain('Waiting for answers that are on their way: about 3 min at most.');
    t.advance(MINUTE + SECOND);
    expect(t.screen()).toContain('about 2 min at most');
    // Zalo is done; only the shorter wait is left, and none after that.
    t.renderer.update(event('zalo', 10, 8, undefined, [acct('z1', 'waiting')]));
    t.draw();
    expect(t.screen()).toContain('about 1 min at most');
    t.renderer.update(event('telegram', 10, 8, undefined, [acct('t1', 'waiting')]));
    t.draw();
    expect(t.screen()).not.toContain('at most');
    t.renderer.finish();
  });

  it('says it in one line without a dashboard, and not at all when nothing is out', () => {
    const t = setup({ mode: 'lines', tr: translator('vi') });
    const seen = (batchesEndBy?: number): string[] => {
      t.renderer.update({ ...event('zalo', 10, 9), ...(batchesEndBy === undefined ? {} : { batchesEndBy }) });
      t.lines.length = 0;
      t.renderer.stopping();
      return [...t.lines];
    };
    expect(seen(t.now() + 3 * MINUTE - SECOND)).toEqual(['Chờ nốt các câu trả lời đang về: tối đa khoảng 3 phút.']);
    expect(seen()).toEqual([]);
  });

  it('wrapLog erases the frame, writes the message, then draws the frame again', () => {
    const t = setup({ mode: 'bar' });
    const logged: string[] = [];
    const say = t.renderer.wrapLog((message) => {
      logged.push(message);
      t.writes.push(`LOG:${message}\n`);
      t.grid.feed(`LOG:${message}\n`);
    });
    t.renderer.update(event('zalo', 10, 5, undefined, [acct('z', 'working')]));
    const before = t.writes.length;
    say('zalo: 5 checked, 5 left');
    const tail = t.writes.slice(before);
    expect(stripAnsi(tail[0] ?? '')).toBe('\r');
    expect(tail[0]).toMatch(/^\[\d+A/); // cursor up over the drawn frame
    expect(tail[0]).toContain('[J'); // erase below
    expect(tail[1]).toBe('LOG:zalo: 5 checked, 5 left\n');
    expect(stripAnsi(tail[2] ?? '')).toContain('of 10 checks');
    expect(t.screen()).toContain('zalo: 5 checked, 5 left');
    expect(logged).toEqual(['zalo: 5 checked, 5 left']);
    t.renderer.finish();
  });

  it('finish() draws the last state, removes the frame and ignores later updates', () => {
    const t = setup({ mode: 'bar' });
    t.renderer.update(event('zalo', 10, 5, undefined, [acct('z', 'working')]));
    t.draw();
    t.renderer.finish();
    expect(t.writes.at(-1)).toMatch(/^\[\d+A/); // the erase after the final draw
    expect(t.screen().trim()).toBe('');
    const count = t.writes.length;
    t.renderer.update(event('zalo', 10, 0));
    t.advance(5000);
    expect(t.writes.length).toBe(count);
  });

  it('never draws after finish(): the summary of an interrupted run stays on screen under the last log lines', () => {
    const t = setup({ mode: 'bar', columns: 80, rows: 24 });
    const print = (text: string) => t.grid.feed(`${text}\n`);
    const say = t.renderer.wrapLog(print);
    t.renderer.update(event('telegram', 40, 20, undefined, [acct('a', 'working', { counts: { ...ALL_STATUSES, yes: 20 } })]));
    say('Interrupt received: finishing the current batch');
    t.draw();
    expect(t.screen()).toContain('of 40 checks');

    // What `check` prints at the end of a run: messages through the wrapped log, the summary straight to the screen.
    t.renderer.finish();
    say('telegram: needed 40, attempted 20 (interrupted)');
    print('app        yes  not_found  unknown');
    print('telegram    12          8       20');
    print('Report written to report.csv');
    say('INCOMPLETE: 20 of 40 checks have no answer');
    t.renderer.update(event('telegram', 40, 20));
    t.advance(5000);
    expect(t.grid.text().filter((row) => row !== '')).toEqual([
      'Interrupt received: finishing the current batch',
      'telegram: needed 40, attempted 20 (interrupted)',
      'app        yes  not_found  unknown',
      'telegram    12          8       20',
      'Report written to report.csv',
      'INCOMPLETE: 20 of 40 checks have no answer',
    ]);
  });

  it('draws nothing while there is nothing to check', () => {
    const t = setup({ mode: 'bar' });
    t.renderer.update(event('zalo', 0, 0));
    t.advance(3000);
    t.renderer.finish();
    expect(t.writes).toEqual([]);
  });
});

describe('ProgressRenderer as lines', () => {
  it('carries the facts of the dashboard, without colour or cursor movement', () => {
    const t = setup({ mode: 'plain', rich: false });
    typicalRun(t.renderer, t.now());
    t.lines.length = 0;
    t.advance(11 * SECOND);
    t.renderer.update(event('whatsapp', 116, 0, undefined, [acct('wa1', 'done', { roomToday: 184, ...counted(98, 18) })]));
    expect(t.lines).toEqual([
      '10:43 progress 54% 188/348 | telegram 56/116, whatsapp 116/116, zalo 16/116 | running for 11 s | Earliest finish 27 Dec 00:19 (in about 3 days, slowest: zalo)',
      '  telegram 56/116 | yes 21 · not found 35 · unknown 0 | [ ] next batch in 17 s',
      '    tg1 46 | yes 18 · not found 28 · unknown 0 | [ ] next batch in 17 s',
      '    tg2 10 | yes 3 · not found 7 · unknown 0 | [!] app limit until 25 Dec 16:43',
      '  whatsapp 116/116 | yes 98 · not found 18 · unknown 0 | [ok] done',
      '  zalo 16/116 | yes 12 · not found 4 · unknown 0 | [ ] next batch in 30 s',
      '  Left today: telegram 344 · whatsapp 184 · zalo 14',
    ]);
    expect(t.writes).toEqual([]);
    t.renderer.finish();
  });

  it('reports every 10 s at most, and at once when an app starts or stops resting but not for an ordinary pause', () => {
    const t = setup({ mode: 'plain', rich: false });
    const heads = () => t.lines.filter((line) => line.includes('progress')).map((line) => /\d+\/\d+/.exec(line)?.[0]);
    t.renderer.update(event('telegram', 40, 40));
    t.advance(3 * SECOND);
    t.renderer.update(event('telegram', 40, 30, { until: t.now() + MINUTE, kind: 'pacing' }));
    t.renderer.update(event('telegram', 40, 29));
    expect(heads()).toEqual(['0/40']);
    t.renderer.update(event('telegram', 40, 28, { until: t.now() + HOUR, kind: 'cooldown' }));
    t.renderer.update(event('telegram', 40, 27));
    expect(heads()).toEqual(['0/40', '12/40', '13/40']);
    t.renderer.update(event('telegram', 40, 26));
    t.advance(10 * SECOND);
    t.renderer.update(event('telegram', 40, 25));
    t.renderer.update(event('telegram', 40, 0));
    expect(heads()).toEqual(['0/40', '12/40', '13/40', '15/40', '40/40']);
    t.renderer.finish();
    expect(heads()).toHaveLength(5);
  });

  it('`lines` leaves out the time and ends a complete run with the bare totals', () => {
    const t = setup({ mode: 'lines', rich: true });
    t.renderer.update(event('telegram', 100, 100));
    t.renderer.update(event('whatsapp', 100, 100));
    t.renderer.update(event('whatsapp', 100, 0));
    t.renderer.update(event('telegram', 100, 0));
    const totals = t.lines.filter((line) => line.startsWith('progress '));
    expect(totals).toEqual(['progress 0% 0/100 | running for 0 s', 'progress 100% 200/200 | telegram 100/100, whatsapp 100/100']);
    for (const line of t.lines) expect(line).not.toMatch(/[\u001b\r\n]/);
    t.renderer.finish();
  });

  it('finish() writes the last state of a run that stops early, and nothing when nothing was reported', () => {
    const early = setup({ mode: 'lines', rich: false });
    early.renderer.update(event('zalo', 10, 10));
    early.advance(SECOND);
    early.renderer.update(event('zalo', 10, 8));
    early.renderer.finish();
    expect(early.lines.filter((line) => line.startsWith('progress ')).at(-1)).toBe('progress 20% 2/10 | running for 1 s');

    const silent = setup({ mode: 'plain', rich: false });
    silent.renderer.finish();
    expect(silent.lines).toEqual([]);
  });

  it('wrapLog is the log itself: nothing is added or reordered', () => {
    const log = (message: string): void => void message;
    for (const mode of ['plain', 'lines'] as const) expect(setup({ mode, rich: false }).renderer.wrapLog(log)).toBe(log);
  });
});
