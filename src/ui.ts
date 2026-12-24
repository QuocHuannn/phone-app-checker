/**
 * Small terminal UI toolkit: colours, icons, display width, truncation, wrapping, boxes and a spinner.
 *
 * Everything is gated by `Ui.rich`: true only on a real terminal (TTY) with a usable `TERM` and no `NO_COLOR`.
 * When it is false nothing here ever emits an ANSI escape sequence and icons fall back to plain ASCII, so
 * piped output and logs stay byte-for-byte what they were. Colours come from the palette of the resolved
 * theme (`PALETTES`): body text always keeps the terminal's own colour, and nothing is pure white, black or
 * "bright black".
 */

import { sep } from 'node:path';
import type { Translator } from './i18n/index.ts';

/** The part of a terminal stream the UI reads. */
export interface UiStream {
  isTTY?: boolean | undefined;
  columns?: number | undefined;
  rows?: number | undefined;
}

export interface Icons {
  ok: string;
  warn: string;
  fail: string;
  bullet: string;
  arrow: string;
  pointer: string;
  /** Ready / done (green) and "not set up / none" (dim): words always travel with them, never the icon alone. */
  ready: string;
  empty: string;
  /** A step that is running now (cyan) and one that is resting until a time (dim cyan). */
  working: string;
  waiting: string;
  /** A row of a checklist that is chosen, and one that is not. */
  ticked: string;
  unticked: string;
  /** Stands for one character of a secret. */
  mask: string;
  /** More above / below what the window shows. */
  up: string;
  down: string;
  ellipsis: string;
  /** Horizontal rule piece and the box corners / bar. */
  rule: string;
  topLeft: string;
  bottomLeft: string;
  bar: string;
  /** Spinner animation, one frame per tick. */
  spinner: readonly string[];
}

const UNICODE_ICONS: Icons = {
  ok: '✔',
  warn: '⚠',
  fail: '✖',
  bullet: '•',
  arrow: '›',
  pointer: '❯',
  ready: '✔',
  empty: '○',
  working: '●',
  waiting: '◷',
  ticked: '[x]',
  unticked: '[ ]',
  mask: '•',
  up: '↑',
  down: '↓',
  ellipsis: '…',
  rule: '─',
  topLeft: '╭',
  bottomLeft: '╰',
  bar: '│',
  spinner: ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'],
};

/**
 * For the classic console of Windows, also when Windows Terminal cannot be told from it. Its font (Consolas) has all of
 * these, and lacks `✔ ⚠ ✖ ❯ ◷ ╭ ╰` and the frames of the spinner, which would show as boxes.
 */
const CONSOLE_ICONS: Icons = {
  ...UNICODE_ICONS,
  ok: '√',
  warn: '!',
  fail: '×',
  pointer: '►',
  ready: '√',
  waiting: '~',
  topLeft: '┌',
  bottomLeft: '└',
  spinner: ['|', '/', '-', '\\'],
};

const ASCII_ICONS: Icons = {
  ok: '[ok]',
  warn: '[!]',
  fail: '[x]',
  bullet: '-',
  arrow: '>',
  pointer: '>',
  ready: '[ok]',
  empty: '[ ]',
  working: '*',
  waiting: '~',
  ticked: '[x]',
  unticked: '[ ]',
  mask: '*',
  up: '^',
  down: 'v',
  ellipsis: '...',
  rule: '-',
  topLeft: '+',
  bottomLeft: '+',
  bar: '|',
  spinner: ['|', '/', '-', '\\'],
};

export type Paint = (text: string) => string;

export interface Ui {
  /** ANSI output is allowed (terminal, usable TERM, no NO_COLOR). */
  readonly rich: boolean;
  /** Current window width in columns (re-read on every access; 80 when unknown). */
  readonly columns: number;
  readonly rows: number;
  readonly icons: Icons;
  bold: Paint;
  dim: Paint;
  red: Paint;
  green: Paint;
  /** Warnings: amber where plain yellow could not be read. */
  yellow: Paint;
  /** Reverse video. */
  inverse: Paint;
  /** Selection, frames and headers, in the highlight colour of the resolved theme (bold+inverse on high-contrast). */
  accent: Paint;
  /** The resolved theme this UI draws with; `auto` never reaches a `Ui`. */
  readonly theme: ResolvedTheme;
}

/** A theme preference: the `theme` config key and the `--theme` flag take these values. */
export type ThemeMode = 'auto' | 'dark' | 'light' | 'high-contrast';

/** Every accepted value of `theme` / `--theme`, in the order help and validation list them. */
export const THEME_MODES: readonly ThemeMode[] = ['auto', 'dark', 'light', 'high-contrast'];

/** The theme a `Ui` actually draws with; `auto` is resolved away before a `Ui` exists. `neutral`: the background is not known. */
export type ResolvedTheme = 'dark' | 'light' | 'neutral' | 'high-contrast';

/**
 * Resolve a theme preference. `auto` reads `COLORFGBG` (`fg;bg`, e.g. `7;0` on a dark terminal):
 * the last number is the background colour, and the dark standard colours (0–8) mean a dark
 * theme while the bright ones (9–15) mean a light theme. Many terminals, macOS Terminal among
 * them, do not set it: unset, empty or unreadable values give `neutral`, whose colours can be read
 * on black and on white. The plain tier never sees the result.
 */
export function resolveTheme(mode: ThemeMode, env: NodeJS.ProcessEnv): ResolvedTheme {
  if (mode !== 'auto') return mode;
  const segment = env.COLORFGBG?.trim().split(';').at(-1)?.trim() ?? '';
  if (!/^\d+$/.test(segment)) return 'neutral';
  return Number.parseInt(segment, 10) > 8 ? 'light' : 'dark';
}

interface Palette {
  /** SGR foreground colours. */
  accent: string;
  red: string;
  green: string;
  yellow: string;
}

/**
 * Colours for a background we do not know: 3.9:1 or better against white and against black (4.58:1 is the most any colour
 * can have on both). They come from the 256-colour cube, whose values are the same in every terminal; the 8 standard
 * colours differ, and yellow and cyan on white stay below 2.5:1.
 */
const NEUTRAL: Palette = { accent: '38;5;30', red: '38;5;160', green: '38;5;28', yellow: '38;5;130' };

const PALETTES: Record<ResolvedTheme, Palette> = {
  dark: { accent: '36', red: '31', green: '32', yellow: '33' },
  light: { accent: '34', red: '31', green: '38;5;28', yellow: '38;5;94' },
  neutral: NEUTRAL,
  'high-contrast': NEUTRAL,
};

const DEFAULT_COLUMNS = 80;
const DEFAULT_ROWS = 24;
const MIN_COLUMNS = 20;
const ESC = '\u001b';
/** Every CSI sequence (colours, cursor movement, erase). */
const ANSI = /\u001b\[[0-?]*[ -/]*[@-~]/g;

/**
 * Set (to anything but empty) to force the plain tier everywhere: no colour, no cursor movement,
 * no raw-key navigation — the accessible fallback for screen readers, braille displays and slow
 * terminals. Read by `isRich`, `detectMode` (qr.ts) and the QR screen's cursor handling.
 */
export const PLAIN_ENV = 'PHONE_APP_CHECKER_PLAIN';

/** True when the plain tier is forced (see {@link PLAIN_ENV}). */
export function plainForced(env: NodeJS.ProcessEnv): boolean {
  return (env[PLAIN_ENV] ?? '') !== '';
}

/**
 * Whether ANSI escape sequences may be written to `stream`: it is a terminal, `TERM` names one that
 * understands them (not unset, not "dumb"), `NO_COLOR` is not set (to anything but empty, no-color.org)
 * and the plain tier is not forced with {@link PLAIN_ENV}. Windows sets no `TERM`, and its consoles all understand them.
 */
export function isRich(stream: UiStream, env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform): boolean {
  if (plainForced(env)) return false;
  if (stream.isTTY !== true) return false;
  const term = env.TERM?.trim().toLowerCase() ?? '';
  if (term === 'dumb' || (term === '' && platform !== 'win32')) return false;
  const noColor = env.NO_COLOR;
  return noColor === undefined || noColor === '';
}

function iconsFor(rich: boolean, env: NodeJS.ProcessEnv, platform: NodeJS.Platform): Icons {
  if (!rich) return ASCII_ICONS;
  // Windows Terminal, VS Code and terminals that call themselves xterm take what their font lacks from another one. A
  // program started by a double click does not learn that it is in Windows Terminal, so the rest counts as the classic console.
  const borrowsGlyphs = (env.WT_SESSION ?? '') !== '' || env.TERM_PROGRAM === 'vscode' || /^xterm/i.test(env.TERM ?? '');
  return platform === 'win32' && !borrowsGlyphs ? CONSOLE_ICONS : UNICODE_ICONS;
}

/** A `Ui` for one stream; width and height are read from the stream each time they are asked for. */
export function createUi(stream: UiStream, env: NodeJS.ProcessEnv, theme: ResolvedTheme = 'neutral', platform: NodeJS.Platform = process.platform): Ui {
  const rich = isRich(stream, env, platform);
  const style = (open: number | string, close: number): Paint =>
    rich ? (text) => `${ESC}[${open}m${text}${ESC}[${close}m` : (text) => text;
  const bold = style(1, 22);
  const inverse = style(7, 27);
  const palette = PALETTES[theme];
  const contrast = theme === 'high-contrast';
  const status = (colour: string): Paint => {
    const paint = style(colour, 39);
    return contrast ? (text) => paint(bold(text)) : paint;
  };
  // Plain tier: every paint is the identity, and accent is `bold` (also the identity there).
  const accent: Paint = !rich ? bold : contrast ? (text) => inverse(bold(text)) : style(palette.accent, 39);
  return {
    rich,
    theme,
    get columns() {
      const columns = stream.columns;
      return typeof columns === 'number' && Number.isFinite(columns) && columns > 0 ? Math.max(MIN_COLUMNS, Math.floor(columns)) : DEFAULT_COLUMNS;
    },
    get rows() {
      const rows = stream.rows;
      return typeof rows === 'number' && Number.isFinite(rows) && rows > 0 ? Math.floor(rows) : DEFAULT_ROWS;
    },
    icons: iconsFor(rich, env, platform),
    bold,
    dim: style(2, 22),
    red: status(palette.red),
    green: status(palette.green),
    yellow: status(palette.yellow),
    inverse,
    accent,
  };
}

/** The UI of a stream that is not a terminal: no ANSI, ASCII icons. */
export const PLAIN_UI: Ui = createUi({}, {});

/** `text` without ANSI escape sequences. */
export function stripAnsi(text: string): string {
  return text.replace(ANSI, '');
}

const EMOJI_PRESENTATION = /^\p{Emoji_Presentation}$/u;
const ZERO_WIDTH = /^[\p{M}\u200b-\u200f\u2060\ufe00-\ufe0f]$/u;

/** Terminal columns one code point takes: 0 for combining / joiner marks, 2 for CJK, Hangul, full-width and emoji, else 1. */
export function charWidth(char: string): number {
  const code = char.codePointAt(0) ?? 0;
  if (code < 0x20 || (code >= 0x7f && code < 0xa0)) return 0;
  if (code < 0x300) return 1;
  if (ZERO_WIDTH.test(char)) return 0;
  const wide =
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe30 && code <= 0xfe6f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    (code >= 0x1f300 && code <= 0x1faff) ||
    EMOJI_PRESENTATION.test(char);
  return wide ? 2 : 1;
}

/** Terminal columns `text` takes (escape sequences take none). */
export function displayWidth(text: string): number {
  let width = 0;
  for (const char of stripAnsi(text)) width += charWidth(char);
  return width;
}

/** Split `text` into atoms: whole ANSI sequences (zero width) and single code points. */
function atoms(text: string): { text: string; width: number; ansi: boolean }[] {
  const out: { text: string; width: number; ansi: boolean }[] = [];
  let last = 0;
  for (const match of text.matchAll(ANSI)) {
    for (const char of text.slice(last, match.index)) out.push({ text: char, width: charWidth(char), ansi: false });
    out.push({ text: match[0], width: 0, ansi: true });
    last = match.index + match[0].length;
  }
  for (const char of text.slice(last)) out.push({ text: char, width: charWidth(char), ansi: false });
  return out;
}

/**
 * Cut `text` to at most `max` columns, ending in `ellipsis` when something was cut. Colour codes are kept
 * (and reset when the cut falls inside a coloured span); a wide character is never split.
 */
export function truncate(text: string, max: number, ellipsis = '…'): string {
  if (displayWidth(text) <= max) return text;
  const room = Math.max(0, max - displayWidth(ellipsis));
  let width = 0;
  let out = '';
  let styled = false;
  for (const atom of atoms(text)) {
    if (atom.ansi) {
      out += atom.text;
      styled = true;
      continue;
    }
    if (width + atom.width > room) break;
    out += atom.text;
    width += atom.width;
  }
  return `${out}${styled ? `${ESC}[0m` : ''}${ellipsis}`;
}

/**
 * A path cut to `max` columns from the left, so the file name (the part that matters) survives:
 * `…/Downloads/customers/report.csv`. Cuts at a folder boundary when one fits.
 */
export function truncatePath(path: string, max: number, ellipsis = '…'): string {
  if (displayWidth(path) <= max) return path;
  const room = Math.max(1, max - displayWidth(ellipsis));
  const chars = Array.from(path);
  let width = 0;
  let start = chars.length;
  while (start > 0 && width + charWidth(chars[start - 1] as string) <= room) {
    start -= 1;
    width += charWidth(chars[start] as string);
  }
  let tail = chars.slice(start);
  const slash = tail.findIndex((char) => char === '/' || char === sep);
  if (slash > 0 && slash < tail.length - 1) tail = tail.slice(slash);
  return `${ellipsis}${tail.join('')}`;
}

/** One paragraph (no line breaks) cut into lines of at most `limit` columns. */
function wrapParagraph(paragraph: string, limit: number): string[] {
  const lines: string[] = [];
  let lineWidth = 0;
  let lastSpace = -1; // index in `cells` of the last space
  let cells: string[] = [];
  const flush = (upTo: number): void => {
    lines.push(cells.slice(0, upTo).join('').trimEnd());
    cells = cells.slice(upTo).filter((cell, index) => !(index === 0 && cell === ' '));
    lineWidth = cells.reduce((sum, cell) => sum + displayWidth(cell), 0);
    lastSpace = cells.lastIndexOf(' ');
  };
  for (const atom of atoms(paragraph)) {
    if (!atom.ansi && lineWidth + atom.width > limit) {
      // A space that does not fit is the break itself: the word before it stays whole on this line.
      if (atom.text === ' ') {
        flush(cells.length);
        continue;
      }
      if (lastSpace > 0) flush(lastSpace);
      else flush(cells.length);
    }
    cells.push(atom.text);
    lineWidth += atom.width;
    if (atom.text === ' ') lastSpace = cells.length - 1;
  }
  lines.push(cells.join('').trimEnd());
  return lines;
}

/**
 * Break `text` into lines of at most `width` columns, at spaces when possible and anywhere otherwise
 * (CJK text has no spaces). Existing line breaks are kept, and so is a paragraph's leading indent (a hanging
 * indent: every wrapped line of `  1) Open ...` starts with the same two blanks). Escape sequences are carried along unbroken.
 */
export function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    const indent = /^ */.exec(paragraph)?.[0] ?? '';
    const limit = Math.max(4, width - indent.length);
    for (const part of wrapParagraph(paragraph.slice(indent.length), limit)) lines.push(part === '' ? '' : `${indent}${part}`);
  }
  return lines;
}

/** From here on a duration reads better in days than in hours. */
const DAYS_FROM_MINUTES = 48 * 60;

/** A duration in the language of `tr`: `42 s`, `5 min`, `1 h 05 min`, `about 4 days`; in Vietnamese `13 phút`, `khoảng 4 ngày`. */
export function formatDuration(ms: number, tr: Translator): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return tr('durationSeconds', { count: seconds });
  const total = Math.round(seconds / 60);
  if (total < 60) return tr('durationMinutes', { count: total });
  if (total >= DAYS_FROM_MINUTES) return tr('durationAbout', { time: tr('durationDays', { count: Math.round(total / (24 * 60)) }) });
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return minutes === 0 ? tr('durationHours', { count: hours }) : tr('durationHoursMinutes', { hours, minutes });
}

/**
 * A clock time in local time, `HH:MM` when it falls on the same local calendar day as `now`
 * (default: the real current time), with the day in the way of the language of `tr` otherwise (`27 Dec 00:19`,
 * `27/12 00:19`) — so a resume tomorrow or next week is never ambiguous.
 */
export function formatLocalTime(ms: number, tr: Translator, now: number = Date.now()): string {
  const at = new Date(ms);
  const time = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
  const ref = new Date(now);
  const sameDay =
    at.getFullYear() === ref.getFullYear() && at.getMonth() === ref.getMonth() && at.getDate() === ref.getDate();
  return sameDay ? time : tr('dayAndTime', { day: at.getDate(), month: at.getMonth() + 1, time });
}

const pad = (n: number): string => String(n).padStart(2, '0');

export type Tone = 'info' | 'ok' | 'warn' | 'error';

export interface BoxLine {
  text: string;
  paint?: Paint;
}

/** Widest a box is drawn, however big the window. */
const BOX_MAX = 72;

/**
 * A framed block: a titled top rule, lines marked with a bar and a bottom rule. There is deliberately no right edge, so mixed-width text
 * (CJK, Hangul, emoji) can never push a border out of line. Lines are wrapped to the window; `tone` colours the frame.
 */
export function box(ui: Ui, title: string, lines: readonly (string | BoxLine)[], tone: Tone = 'info'): string[] {
  const frame: Paint = { info: ui.accent, ok: ui.green, warn: ui.yellow, error: ui.red }[tone];
  const total = Math.max(MIN_COLUMNS, Math.min(ui.columns - 1, BOX_MAX));
  const { icons } = ui;
  const heading = truncate(title, total - 6, icons.ellipsis);
  const top = `${icons.topLeft}${icons.rule} ${heading} ${icons.rule.repeat(Math.max(1, total - displayWidth(heading) - 4))}`;
  const out = [frame(ui.bold(top))];
  for (const entry of lines) {
    const { text, paint } = typeof entry === 'string' ? { text: entry, paint: undefined } : entry;
    for (const part of wrap(text, total - 2)) out.push(`${frame(icons.bar)} ${paint === undefined ? part : paint(part)}`);
  }
  out.push(frame(`${icons.bottomLeft}${icons.rule.repeat(total - 1)}`));
  return out;
}

/** Items joined by `separator` in lines of at most `max` columns (default: what fits in a `box`), broken between items only. */
export function strip(ui: Ui, items: readonly string[], separator = ' · ', max = Math.min(ui.columns - 4, BOX_MAX - 2)): string[] {
  const lines: string[] = [];
  let current = '';
  for (const item of items) {
    const next = current === '' ? item : `${current}${separator}${item}`;
    if (current !== '' && displayWidth(next) > max) {
      lines.push(current);
      current = item;
    } else {
      current = next;
    }
  }
  if (current !== '') lines.push(current);
  return lines;
}

/** The sink a spinner or progress bar draws on. */
export interface DrawStream {
  write(text: string): unknown;
}

/**
 * An animated one-line "waiting" indicator on a line of its own: it is redrawn by moving up one line, so anything else
 * printed meanwhile (an interrupt notice, a log line) lands below it instead of being glued to it. On a stream that is
 * not a rich terminal it writes nothing at all (never on a pipe or a log). `stop()` erases the line and is safe to call
 * any number of times.
 */
export class Spinner {
  private timer: NodeJS.Timeout | undefined;
  private frame = 0;
  private text: string;
  private active = false;
  private readonly stream: DrawStream;
  private readonly ui: Ui;
  private readonly intervalMs: number;

  constructor(stream: DrawStream, ui: Ui, text: string, intervalMs = 100) {
    this.stream = stream;
    this.ui = ui;
    this.text = text;
    this.intervalMs = intervalMs;
  }

  start(): this {
    if (!this.ui.rich || this.active) return this;
    this.active = true;
    this.draw(false);
    this.timer = setInterval(() => this.draw(true), this.intervalMs);
    this.timer.unref();
    return this;
  }

  update(text: string): void {
    this.text = text;
    if (this.active) this.draw(true);
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    clearInterval(this.timer);
    this.timer = undefined;
    this.stream.write(CURSOR.upAndClear(1));
  }

  private draw(redraw: boolean): void {
    const frames = this.ui.icons.spinner;
    const glyph = frames[this.frame % frames.length] as string;
    this.frame += 1;
    const line = truncate(`${glyph} ${this.text}`, this.ui.columns - 1, this.ui.icons.ellipsis);
    this.stream.write(`${redraw ? `${ESC}[1A\r${ESC}[2K` : ''}${this.ui.accent(line)}\n`);
  }
}

/** ANSI sequences other modules write directly (always guarded by `Ui.rich`). */
export const CURSOR = {
  hide: `${ESC}[?25l`,
  show: `${ESC}[?25h`,
  /** Erase the current line and return to column 0. */
  clearLine: `\r${ESC}[2K`,
  /** Move up `rows` lines to column 0 and erase from there to the end of the screen. */
  upAndClear: (rows: number): string => `${rows > 0 ? `${ESC}[${rows}A` : ''}\r${ESC}[J`,
} as const;
