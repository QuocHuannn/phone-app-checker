import { combineEstimates, estimateApp, type AppEstimate, type AppWork } from './estimate.ts';
import { translator, type Translator } from './i18n/index.ts';
import { APPS, type App, type CheckStatus } from './types.ts';
import {
  CURSOR,
  displayWidth,
  formatDuration,
  formatLocalTime,
  truncate,
  truncatePath,
  wrap,
  type DrawStream,
  type Ui,
} from './ui.ts';

/** One account's state inside an app's `check` run. */
export interface AccountProgress {
  account: string;
  /** working: a batch is in flight; waiting: pacing/idle; cooldown: resting or at its daily cap; disabled: banned/dropped; done: nothing left for it. */
  state: 'working' | 'waiting' | 'cooldown' | 'disabled' | 'done';
  /** When the account is usable again (waiting/cooldown only). */
  waitingUntil?: number;
  /**
   * Why it waits until then: the normal pause between batches, a limit set by the app, our own rest after an
   * error, or the daily cap. A normal pause must not look like a problem, nor a limit like a normal pause.
   */
  waitingFor?: 'pacing' | 'limit' | 'error' | 'daily_cap';
  /** Numbers it may still ask today (0 when disabled). */
  roomToday?: number;
  /** Numbers this account answered this run, per status. */
  counts: Record<CheckStatus, number>;
  /** Numbers this account answered this run (sum of `counts`). */
  done: number;
  /** Wall time of its last completed batch, for judging whether parallelism pays. */
  lastBatchMs?: number;
}

/** One app's state in a `check` run, reported by the scheduler after every change. */
export interface ProgressEvent {
  app: App;
  /** Numbers this app has to check in this run. */
  needed: number;
  /** Numbers of this app still without an answer (never counts numbers someone else answered). */
  remaining: number;
  /** Set while the app waits instead of working: when it resumes and why (a short pacing delay, or a cooldown / daily cap). */
  waiting?: { until: number; kind: 'pacing' | 'cooldown' };
  /** One entry per account, in account order. */
  accounts?: AccountProgress[];
  /** What is left to do, for the finish time. */
  work?: AppWork;
  /** False when the run stops as soon as every account rests or is at its cap (`--no-wait`). */
  waitsWhenBlocked?: boolean;
  /** When the batches that are out are over at the latest: a run that is stopped waits for them. Absent when none is out. */
  batchesEndBy?: number;
}

const MINUTE = 60_000;

/** How long a run that is stopped still waits at most, from the last report of every app; `undefined` when nothing is out. */
export function stopLimit(events: Iterable<ProgressEvent>, now: number, tr: Translator): string | undefined {
  let until = now;
  for (const { batchesEndBy = now } of events) until = Math.max(until, batchesEndBy);
  if (until === now) return undefined;
  return tr('dashStoppingLimit', { time: formatDuration(Math.ceil((until - now) / MINUTE) * MINUTE, tr) });
}

export type ProgressMode = 'bar' | 'lines' | 'plain';

export interface ProgressOptions {
  /**
   * `bar`: the live dashboard on a rich terminal. `plain`: the same facts as periodic timestamped
   * lines, no cursor movement (TERM=dumb, NO_COLOR, --plain, PHONE_APP_CHECKER_PLAIN).
   * `lines`: the same, without the time, for logs and pipes.
   */
  mode: ProgressMode;
  ui: Ui;
  /** Where the dashboard is drawn (`bar` mode). */
  stream: DrawStream;
  /** Where plain progress lines go (`lines` and `plain` modes); one call per line, no trailing newline. */
  line: (text: string) => void;
  now?: () => number;
  /** Message lookup (default: English). */
  tr?: Translator;
  /** Title of the dashboard frame (the run's CSV name); hidden when the window is short. */
  title?: string;
  /** What Ctrl+C does, under the frame (default: it stops and saves the report). */
  stopHint?: string;
  /** Run log file shown as `Log: <path>` in the dashboard. */
  logPath?: string;
  /** Plain reports are at most this far apart (default 10 s); the first and the last are always written. */
  lineIntervalMs?: number;
  /** Dashboard redraw period, which also animates the countdowns (default 1000 ms: at most 1 Hz). */
  tickMs?: number;
}

/** Narrowest and widest the bar itself is drawn. */
const BAR_MIN = 8;
const BAR_MAX = 28;
/** Widest an account name is drawn in the table. */
const NAME_MAX = 16;

interface Snapshot {
  total: number;
  done: number;
  perApp: { event: ProgressEvent; done: number }[];
}

type Tone = 'busy' | 'done' | 'idle' | 'warn' | 'bad';

/** What an app or account is doing now. The words always travel with the icon and the colour. */
interface Activity {
  icon: string;
  text: string;
  tone: Tone;
}

/** One table row: an app, or an account below its app. */
interface Row {
  label: string;
  isAccount: boolean;
  done: string;
  counts: Record<CheckStatus, number>;
  now: Activity;
}

/** What a frame shows besides the bar and the finish time; `draw` takes the richest one the window has room for. */
interface Layout {
  table: boolean;
  accounts: boolean;
  blanks: boolean;
  notes: boolean;
  log: boolean;
}

/** Richest first. */
const LAYOUTS: readonly Layout[] = [
  { table: true, accounts: true, blanks: true, notes: true, log: true },
  { table: true, accounts: true, blanks: true, notes: true, log: false },
  { table: true, accounts: false, blanks: true, notes: true, log: true },
  { table: true, accounts: false, blanks: true, notes: true, log: false },
  { table: true, accounts: false, blanks: false, notes: true, log: false },
  { table: true, accounts: false, blanks: false, notes: false, log: false },
  { table: false, accounts: false, blanks: false, notes: false, log: false },
];

const pad2 = (n: number): string => String(n).padStart(2, '0');

const gap = (text: string, width: number): string => ' '.repeat(Math.max(0, width - displayWidth(text)));

/**
 * Progress of a `check` run.
 *
 * `bar` mode draws a dashboard on a rich terminal and redraws it at most once a second: the totals bar, the
 * earliest finish time with the app it waits for, one row per app (and per account when an app has several and
 * the window is tall enough), what each may still ask today and the latest event. The finish time comes from the
 * estimator, because a rate measured over the last minutes knows nothing of pauses and daily caps. `wrapLog`
 * erases the frame, prints and redraws it so log lines never collide with it.
 *
 * `plain` and `lines` write the same facts as lines, at most every `lineIntervalMs` plus when an app starts or
 * stops resting, and never move the cursor. `plain` puts the time in front.
 */
export class ProgressRenderer {
  private readonly options: ProgressOptions;
  private readonly now: () => number;
  private readonly tr: Translator;
  private readonly apps = new Map<App, ProgressEvent>();
  /** Computed when first drawn, dropped when the app reports again: long lists report far more often than they are drawn. */
  private readonly estimates = new Map<App, AppEstimate>();
  private startedAt: number | undefined;
  private lastLineAt = -Infinity;
  private latest = '';
  private timer: NodeJS.Timeout | undefined;
  /** Dashboard rows currently on screen. */
  private drawn = 0;
  private isStopping = false;
  private finished = false;
  private lineWritten = false;

  constructor(options: ProgressOptions) {
    this.options = options;
    this.now = options.now ?? Date.now;
    this.tr = options.tr ?? translator();
  }

  /**
   * Record an app's new state. In `bar` mode the frame is redrawn on the 1 Hz timer only (drawing
   * per batch dominates once several accounts report at once); `wrapLog` and `finish` still draw
   * immediately. `lines`/`plain` keep their own throttle.
   */
  update(event: ProgressEvent): void {
    if (this.finished) return;
    const first = this.startedAt === undefined;
    const before = this.apps.get(event.app);
    this.apps.set(event.app, event);
    this.estimates.delete(event.app);
    this.startedAt ??= this.now();
    if (before !== undefined) this.noteChange(before, event);
    const snapshot = this.snapshot();
    if (snapshot.total === 0) return;
    if (this.options.mode === 'bar') {
      if (this.timer === undefined) {
        // First frame at once so the user sees the dashboard before the first second is over.
        this.draw();
        this.timer = setInterval(() => this.draw(), this.options.tickMs ?? 1000);
        this.timer.unref();
      }
      return;
    }
    // Ordinary pauses come with every batch; only a rest is worth a report of its own.
    const restChanged = (before?.waiting?.kind === 'cooldown') !== (event.waiting?.kind === 'cooldown');
    if (first || restChanged || snapshot.done >= snapshot.total || this.now() - this.lastLineAt >= (this.options.lineIntervalMs ?? 10_000)) {
      this.report(snapshot);
    }
  }

  /**
   * The user asked to stop: say that the batch still out is waited for, and how long at most, instead of a finish time
   * that no longer holds.
   */
  stopping(): void {
    this.isStopping = true;
    if (this.timer !== undefined) this.draw();
    if (this.options.mode === 'bar' || this.finished) return;
    const limit = stopLimit(this.apps.values(), this.now(), this.tr);
    if (limit !== undefined) this.options.line(`${this.options.mode === 'plain' ? `${this.clock()} ` : ''}${limit}`);
  }

  /**
   * `log` that keeps the dashboard intact: the frame is erased, the message written, the frame drawn again.
   * Other modes, and every message after `finish()`: `log` itself. A frame drawn then would stay on screen and
   * the next message would erase as many rows of whatever was printed below it (the run's summary).
   */
  wrapLog(log: (message: string) => void): (message: string) => void {
    if (this.options.mode !== 'bar') return log;
    return (message) => {
      if (this.finished) {
        log(message);
        return;
      }
      this.erase();
      log(message);
      this.draw();
    };
  }

  /** Stop the timer, draw the final state once, and remove the frame. In `lines`/`plain`, write a last report when something was reported. */
  finish(): void {
    if (this.finished) return;
    this.finished = true;
    clearInterval(this.timer);
    this.timer = undefined;
    if (this.options.mode === 'bar') {
      this.draw();
      this.erase();
      return;
    }
    if (this.lineWritten) {
      const snapshot = this.snapshot();
      if (snapshot.done < snapshot.total) this.report(snapshot);
    }
  }

  private snapshot(): Snapshot {
    let total = 0;
    let done = 0;
    const perApp: Snapshot['perApp'] = [];
    for (const app of APPS) {
      const event = this.apps.get(app);
      if (event === undefined || event.needed === 0) continue;
      const finished = Math.max(0, Math.min(event.needed, event.needed - event.remaining));
      total += event.needed;
      done += finished;
      perApp.push({ event, done: finished });
    }
    return { total, done, perApp };
  }

  /** Remember what an app's report changed: answers of an account, or a rest, limit or loss of one. */
  private noteChange(before: ProgressEvent, event: ProgressEvent): void {
    for (const account of event.accounts ?? []) {
      const old = before.accounts?.find((row) => row.account === account.account);
      if (old === undefined) continue;
      let text: string;
      if (account.done > old.done) {
        text = this.tr('schChecked', { account: account.account, count: account.done - old.done, left: event.remaining });
      } else if (account.state !== old.state && (account.state === 'disabled' || account.state === 'cooldown')) {
        text = `${account.account}: ${this.activity(account).text}`;
      } else {
        continue;
      }
      this.latest = `${this.clock()} ${event.app} ${text}`;
    }
  }

  private clock(): string {
    const at = new Date(this.now());
    return `${pad2(at.getHours())}:${pad2(at.getMinutes())}`;
  }

  // ---- facts, shared by every tier ---------------------------------------

  /** What an account does now: its state, and for a wait the reason and the end. */
  private activity(row: Pick<AccountProgress, 'state' | 'waitingUntil' | 'waitingFor'>): Activity {
    const { icons } = this.options.ui;
    const t = this.now();
    switch (row.state) {
      case 'working':
        return { icon: icons.working, text: this.tr('dashWorking'), tone: 'busy' };
      case 'done':
        return { icon: icons.ready, text: this.tr('dashDone'), tone: 'done' };
      case 'disabled':
        return { icon: icons.fail, text: this.tr('dashDisabled'), tone: 'bad' };
      default: {
        const until = row.waitingUntil;
        // The wait is over: another account of the app is having its turn.
        if (until === undefined || until <= t) return { icon: icons.empty, text: this.tr('dashWaiting'), tone: 'idle' };
        const clock = formatLocalTime(until, this.tr, t);
        switch (row.waitingFor) {
          case 'pacing':
            return { icon: icons.empty, text: this.tr('dashPacing', { left: formatDuration(until - t, this.tr) }), tone: 'idle' };
          case 'daily_cap':
            return { icon: icons.waiting, text: this.tr('dashCapped'), tone: 'idle' };
          case 'limit':
            return { icon: icons.warn, text: this.tr('dashLimited', { clock }), tone: 'warn' };
          default:
            return { icon: icons.warn, text: this.tr('dashResting', { clock }), tone: 'warn' };
        }
      }
    }
  }

  /** What the app as a whole does now: the account that works, else the one that is ready first. */
  private appActivity({ event, done }: Snapshot['perApp'][number]): Activity {
    const accounts = event.accounts ?? [];
    if (accounts.some((row) => row.state === 'working')) return this.activity({ state: 'working' });
    if (done >= event.needed || accounts.some((row) => row.state === 'done')) return this.activity({ state: 'done' });
    let next: AccountProgress | undefined;
    for (const row of accounts) {
      if (row.state === 'disabled') continue;
      if (next === undefined || (row.waitingUntil ?? 0) < (next.waitingUntil ?? 0)) next = row;
    }
    return this.activity(next ?? { state: accounts.length === 0 ? 'waiting' : 'disabled' });
  }

  /** One row per app; with `withAccounts` also one per account of the apps that have several. */
  private rows(snapshot: Snapshot, withAccounts: boolean): Row[] {
    const rows: Row[] = [];
    for (const entry of snapshot.perApp) {
      const { event } = entry;
      const accounts = event.accounts ?? [];
      rows.push({ label: event.app, isAccount: false, done: `${entry.done}/${event.needed}`, counts: sumCounts([event]), now: this.appActivity(entry) });
      if (!withAccounts || accounts.length < 2) continue;
      for (const account of accounts) {
        rows.push({ label: account.account, isAccount: true, done: String(account.done), counts: account.counts, now: this.activity(account) });
      }
    }
    return rows;
  }

  private countsText({ yes, not_found: notFound, unknown }: Record<CheckStatus, number>): string {
    return this.tr('dashCounts', { yes, notFound, unknown });
  }

  private elapsedText(): string {
    return this.tr('dashElapsed', { time: formatDuration(this.now() - (this.startedAt ?? this.now()), this.tr) });
  }

  /** What each app may still ask today; empty when nothing was reported about it. */
  private roomText(snapshot: Snapshot): string {
    const parts: string[] = [];
    for (const { event } of snapshot.perApp) {
      const rooms = (event.accounts ?? []).flatMap((row) => (row.roomToday === undefined ? [] : [row.roomToday]));
      if (rooms.length > 0) parts.push(`${event.app} ${rooms.reduce((sum, room) => sum + room, 0)}`);
    }
    return parts.length === 0 ? '' : this.tr('dashRoom', { list: parts.join(' · ') });
  }

  private estimate(event: ProgressEvent): AppEstimate | undefined {
    if (event.work === undefined) return undefined;
    const t = this.now();
    const known = this.estimates.get(event.app);
    // A batch that takes longer than expected leaves an estimate behind; a time in the past is never shown.
    const endsAt = event.waitsWhenBlocked === false ? known?.stopping?.firstRun.endsAt : known?.finishAt;
    const isPast = known !== undefined && known.toAsk > 0 && endsAt !== undefined && endsAt <= t;
    if (known !== undefined && !isPast) return known;
    const estimate = estimateApp(event.work, t);
    this.estimates.set(event.app, estimate);
    return estimate;
  }

  /** When the run ends, at the earliest, and what it waits for. Empty once nothing is left or the run is being stopped. */
  private finishText(snapshot: Snapshot): string {
    if (this.isStopping) return '';
    const t = this.now();
    const open: AppEstimate[] = [];
    let waits = true;
    for (const { event } of snapshot.perApp) {
      const estimate = this.estimate(event);
      if (estimate !== undefined && estimate.toAsk > 0) open.push(estimate);
      if (event.waitsWhenBlocked === false) waits = false;
    }
    if (open.length === 0) return '';
    const run = combineEstimates(open);
    if (run.finishAt === undefined || run.slowest === undefined) return this.tr('dashFinishUnknown');
    if (!waits && run.days > 1) {
      let endsAt = t;
      let count = 0;
      for (const { toAsk, stopping } of open) {
        endsAt = Math.max(endsAt, stopping?.firstRun.endsAt ?? t);
        count += toAsk - (stopping?.firstRun.numbers ?? 0);
      }
      return this.tr('dashStopsToday', { clock: formatLocalTime(endsAt, this.tr, t), left: formatDuration(endsAt - t, this.tr), count });
    }
    return this.tr('dashFinish', { clock: formatLocalTime(run.finishAt, this.tr, t), left: formatDuration(run.finishAt - t, this.tr), app: run.slowest });
  }

  // ---- lines -------------------------------------------------------------

  /** One report of the `lines`/`plain` tiers: the totals, then a line per app and account, then the room left today. */
  private report(snapshot: Snapshot): void {
    const { line, mode } = this.options;
    this.lastLineAt = this.now();
    this.lineWritten = true;
    const { total, done, perApp } = snapshot;
    const percent = Math.floor((done * 100) / total);
    const parts = [this.tr('progressPercent', { percent, done, total })];
    if (perApp.length > 1) parts.push(perApp.map((entry) => `${entry.event.app} ${entry.done}/${entry.event.needed}`).join(', '));
    if (done < total) parts.push(this.elapsedText(), this.finishText(snapshot));
    line(`${mode === 'plain' ? `${this.clock()} ` : ''}${parts.filter((part) => part !== '').join(' | ')}`);
    for (const row of this.rows(snapshot, true)) {
      line(`${row.isAccount ? '    ' : '  '}${row.label} ${row.done} | ${this.countsText(row.counts)} | ${row.now.icon} ${row.now.text}`);
    }
    const room = this.roomText(snapshot);
    if (room !== '') line(`  ${room}`);
  }

  // ---- dashboard frame ---------------------------------------------------

  private paint({ icon, text, tone }: Activity): string {
    const { ui } = this.options;
    const whole = `${icon} ${text}`;
    switch (tone) {
      case 'busy':
        return ui.green(whole);
      case 'done':
        return ui.green(ui.bold(whole));
      case 'idle':
        return ui.dim(whole);
      case 'bad':
        return ui.red(whole);
      case 'warn':
        return ui.yellow(whole);
    }
  }

  /**
   * The table: name, done, one column per status, what happens now. When that is wider than `width`, the status
   * columns give way to one line with the totals; done stays in front, so a narrow window cuts the state, never
   * the progress.
   */
  private tableLines(snapshot: Snapshot, withAccounts: boolean, width: number): string[] {
    const { ui } = this.options;
    const { ellipsis } = ui.icons;
    const rows = this.rows(snapshot, withAccounts);
    const header = [this.tr('dashColApp'), this.tr('dashColDone'), this.tr('dashColYes'), this.tr('dashColNotFound'), this.tr('dashColUnknown')];
    const cells = rows.map((row) => [
      row.isAccount ? `  ${truncate(row.label, NAME_MAX, ellipsis)}` : row.label,
      row.done,
      String(row.counts.yes),
      String(row.counts.not_found),
      String(row.counts.unknown),
    ]);
    const widths = header.map((label, i) => Math.max(displayWidth(label), ...cells.map((row) => displayWidth(row[i] ?? ''))));
    const stateWidth = Math.max(displayWidth(this.tr('dashColNow')), ...rows.map(({ now }) => displayWidth(`${now.icon} ${now.text}`)));
    const isWide = widths.reduce((sum, column) => sum + column + 2, stateWidth) <= width;
    const shown = isWide ? header.length : 2;
    // Names start at the left, numbers end at the right of their column.
    const join = (row: string[], last: string): string => {
      const columns = row.slice(0, shown).map((cell, i) => (i === 0 ? `${cell}${gap(cell, widths[i] ?? 0)}` : `${gap(cell, widths[i] ?? 0)}${cell}`));
      return truncate([...columns, last].join('  '), width, ellipsis);
    };
    const lines = [ui.accent(join(header, this.tr('dashColNow'))), ...rows.map((row, i) => join(cells[i] ?? [], this.paint(row.now)))];
    if (!isWide) lines.push(this.totalCounts(snapshot, width));
    return lines;
  }

  private totalCounts(snapshot: Snapshot, width: number): string {
    return truncate(this.countsText(sumCounts(snapshot.perApp.map(({ event }) => event))), width, this.options.ui.icons.ellipsis);
  }

  /** `█████░░  52%  63 of 120 checks · running for 5 min` sized to `width`; without the bar when that is too long. */
  private totalsLine(snapshot: Snapshot, width: number): string {
    const { ui } = this.options;
    const percent = Math.floor((snapshot.done * 100) / snapshot.total);
    const label = `${percent}%  ${this.tr('dashChecks', { done: snapshot.done, total: snapshot.total })} · ${this.elapsedText()}`;
    const barWidth = Math.min(BAR_MAX, width - displayWidth(label) - 2);
    if (barWidth < BAR_MIN) return truncate(label, width, ui.icons.ellipsis);
    const filled = Math.round((barWidth * snapshot.done) / snapshot.total);
    const [full, empty] = ui.rich ? ['█', '░'] : ['#', '-'];
    return `${full.repeat(filled)}${empty.repeat(barWidth - filled)}  ${label}`;
  }

  /** The rows inside the frame, without its left bar. */
  private frameLines(snapshot: Snapshot, layout: Layout, width: number): string[] {
    const { ui, logPath } = this.options;
    const { ellipsis } = ui.icons;
    const lines = [this.totalsLine(snapshot, width)];
    const finish = this.isStopping ? this.tr('dashStoppingAgain') : this.finishText(snapshot);
    const limit = this.isStopping ? stopLimit(this.apps.values(), this.now(), this.tr) : undefined;
    if (limit !== undefined) lines.push(...wrap(limit, width));
    if (finish !== '') lines.push(...wrap(finish, width));
    if (!layout.table) return [...lines, this.totalCounts(snapshot, width)];

    if (layout.blanks) lines.push('');
    lines.push(...this.tableLines(snapshot, layout.accounts, width));
    if (!layout.notes) return lines;

    const notes: string[] = [];
    const room = this.roomText(snapshot);
    if (room !== '') notes.push(...wrap(room, width));
    if (this.latest !== '') notes.push(truncate(this.latest, width, ellipsis));
    if (layout.log && logPath !== undefined) {
      const label = displayWidth(this.tr('dashDetailsFile', { path: '' }));
      notes.push(ui.dim(this.tr('dashDetailsFile', { path: truncatePath(logPath, Math.max(10, width - label), ellipsis) })));
    }
    if (layout.blanks && notes.length > 0) lines.push('');
    return [...lines, ...notes];
  }

  private hintLine(width: number): string {
    if (this.isStopping) return truncate(this.tr('dashStopping'), width, this.options.ui.icons.ellipsis);
    const stop = this.options.stopHint ?? this.tr('dashHintStop');
    const both = `${stop} · ${this.tr('dashHintPower')}`;
    return displayWidth(both) <= width ? both : truncate(stop, width, this.options.ui.icons.ellipsis);
  }

  /**
   * Draw the whole dashboard frame, never wider than `columns - 1` and never taller than the window: erasing
   * moves the cursor up over every row of it, which cannot reach rows that scrolled away.
   */
  private draw(): void {
    const { ui, stream } = this.options;
    const { icons } = ui;
    const snapshot = this.snapshot();
    if (snapshot.total === 0) return;
    const columns = Math.max(20, ui.columns - 1);
    const width = columns - 2; // "│ " + content
    // One row stays free under the frame; its top, its bottom and the hint take three.
    const room = Math.max(1, ui.rows - 5);

    let lines: string[] = [];
    for (const layout of LAYOUTS) {
      lines = this.frameLines(snapshot, layout, width);
      if (lines.length <= room) break;
    }

    this.erase();
    const title = truncate(this.options.title ?? '', columns - 6, icons.ellipsis);
    const top =
      title === ''
        ? `${icons.topLeft}${icons.rule.repeat(columns - 1)}`
        : `${icons.topLeft}${icons.rule} ${title} ${icons.rule.repeat(Math.max(1, columns - 4 - displayWidth(title)))}`;
    const frame = [
      ui.accent(ui.bold(top)),
      ...lines.slice(0, room).map((line) => `${ui.accent(icons.bar)} ${line}`),
      ui.accent(`${icons.bottomLeft}${icons.rule.repeat(columns - 1)}`),
      this.hintLine(columns),
    ];
    this.drawn = frame.length;
    stream.write(`${frame.join('\n')}\n`);
  }

  private erase(): void {
    if (this.drawn === 0) return;
    const rows = this.drawn;
    this.drawn = 0;
    this.options.stream.write(CURSOR.upAndClear(rows));
  }
}

/** Answers per status over all accounts of the given apps. */
function sumCounts(events: readonly ProgressEvent[]): Record<CheckStatus, number> {
  const total: Record<CheckStatus, number> = { yes: 0, not_found: 0, unknown: 0 };
  for (const event of events) {
    for (const { counts } of event.accounts ?? []) {
      total.yes += counts.yes;
      total.not_found += counts.not_found;
      total.unknown += counts.unknown;
    }
  }
  return total;
}
