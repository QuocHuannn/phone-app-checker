import { accessSync, constants, existsSync, lstatSync, mkdirSync, statSync, type Stats } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readTelegramCredentials } from './adapters/telegram-credentials.ts';
import { assertAccountName, listAccountNames, type Config } from './config.ts';
import { parseTelegramApiHash, parseTelegramApiId } from './config-write.ts';
import { describeColumnNumbers, PhoneColumnError, readPhoneCsv, safeLabel, type ParsedInput } from './csv.ts';
import { openRunHistory, readReportRows, stampOf, summaryOf, type RunEntry } from './history.ts';
import {
  LANGS,
  LANGUAGE_LABEL,
  LANGUAGE_NAMES,
  parseLang,
  resolveLang,
  translate,
  translator,
  type Lang,
  type MessageArgs,
  type MessageKey,
} from './i18n/index.ts';
import { normalizePhone } from './phone.ts';
import { TELEGRAM_APPS_URL } from './open-url.ts';
import { writePrivateFileAtomic } from './private-file.ts';
import { askHidden, askVisible, PromptCancelled, type PromptIo } from './prompt.ts';
import { qrWindowNeed, type QrStream } from './qr.ts';
import { openRecentFiles, type RecentEntry, type RecentFiles } from './recent.ts';
import {
  appsWithResults,
  checkReportFolder,
  checkReportTarget,
  formatSummary,
  freeSibling,
  isPriorReport,
  ReportTargetError,
  summarize,
  type ReportSummary,
} from './report.ts';
import { safeStat } from './safe-stat.ts';
import { accountStanding, APP_TITLE, banner, reportBox, statusStrip, type AccountsView } from './screens.ts';
import { canSelect, selectMany, selectMenu, type SelectItem, type SelectResult } from './select.ts';
import type { AccountState, Store } from './store.ts';
import { APPS, terminalSafe, type App, type LoginMethod } from './types.ts';
import { box, createUi, formatDuration, formatLocalTime, resolveTheme, THEME_MODES, wrap, type ThemeMode, type Ui, type UiStream } from './ui.ts';

/** Longest user-supplied text (code points) echoed back to the terminal. */
const SHOWN_MAX = 512;
/** Columns the preview lists; a file with more still takes any column's number. */
const SHOWN_COLUMNS = 12;
const DEFAULT_ACCOUNT = 'default';
/** Typed exactly so means "back" in every text prompt of the menu. */
const BACK_CHAR = /^b$/i;

/** The translated name of each `theme` preference value (p01's keys), for the Settings row. */
const THEME_LABEL: Record<ThemeMode, MessageKey> = {
  auto: 'themeAuto',
  dark: 'themeDark',
  light: 'themeLight',
  'high-contrast': 'themeHighContrast',
};

/**
 * Largest QR side (modules) a login is expected to show, per app: the pre-login window check (r3 §3.4 M10)
 * uses it before any code exists. WhatsApp's documented ceiling is 61 (docs/reference.md); Telegram's
 * deep links are short and LINE's are URLs, so theirs are estimated — being off by a version step changes
 * the announced need by a couple of rows, never the flow. Viber pairs over adb: no QR at all.
 */
const QR_MAX_MODULES: Record<App, number> = { telegram: 49, whatsapp: 61, zalo: 61, line: 45, viber: 0, threema: 0, matrix: 0 };

/** Outcome of one CLI command run from the menu; `error` is already terminal-safe. */
export interface CommandResult {
  code: number;
  error?: string;
  /** Set when the command wrote a report: where, how many lookups still lack a fresh answer, and why. */
  report?: { path: string; inconclusive: number; notes?: string[] };
}

/** Everything the menu needs from the CLI; tests pass fakes, `cli.ts` passes the real thing. */
export interface MenuHost {
  io: PromptIo;
  version: string;
  cwd: string;
  /** The user's home directory (for `~`). */
  homeDir: string;
  env: NodeJS.ProcessEnv;
  /** Fresh config read (bootstraps the app home like any command); throws on a broken config. */
  loadConfig: () => Config;
  /** Path of the config file, shown after the Telegram api_id / api_hash are saved there. */
  configFile: () => string;
  /** Save the Telegram api_id / api_hash in the config file (atomic, mode 600, other settings kept); throws on failure. */
  saveTelegramCredentials: (apiId: number, apiHash: string) => void;
  /** Clock for account rests (default: the real one). */
  now?: () => number;
  /**
   * Read from the results database; `undefined` when there is none yet or it cannot be opened. Absent: the menu knows
   * accounts by their session folders only.
   */
  readStore?: <T>(cfg: Config, read: (store: Store) => T) => T | undefined;
  /** Run `phone-app-checker <args...>` exactly as typed on the command line; never throws. */
  run: (args: string[], lang: Lang) => Promise<CommandResult>;
  /** Language given with `--lang` (beats the environment and the saved choice). */
  langFlag?: string;
  /** Theme given with `--theme` (beats the config's `theme` for this session and the commands the menu runs). */
  themeFlag?: ThemeMode;
  /** The saved language code, if any (never throws). Absent when nothing can be saved. */
  readLanguage?: () => string | undefined;
  /** Save the language choice; throws on failure (the menu then keeps the choice for this session only). */
  saveLanguage?: (lang: Lang) => void;
  /** Save the theme choice in the config file; throws on failure. Absent without an app home: the choice is session-only. */
  saveTheme?: (theme: ThemeMode) => void;
  /** Open an address in the default browser (macOS `open`); resolves false when it could not. Absent: the menu never offers it. */
  openUrl?: (url: string) => Promise<boolean>;
  /** Reveal a file in Finder (macOS `open -R`); resolves false when it could not. Absent: the menu prints the path instead. */
  revealPath?: (path: string) => Promise<boolean>;
}

interface Menu {
  host: MenuHost;
  say: (text?: string) => void;
  /** Language the menu is shown in; the user can change it with `L`. */
  lang: Lang;
  /** The last CSV used in this session (the default for "rebuild the report"). */
  lastCsv?: string;
  /** Colours, icons and window size of the menu's output; plain (no ANSI) unless the output is a real terminal. */
  ui: Ui;
  /** The theme preference the menu draws with (`--theme`, then the config, then `auto`). */
  themeMode: ThemeMode;
  /** Set when the theme came from `--theme` or a Settings toggle: the commands the menu runs get `--theme` too, saved or not. */
  themeOverride: boolean;
  /** Recent-file store, opened lazily per data directory (one open per config). */
  recents?: { dir: string; files: RecentFiles | null };
}

/** Message `key` in the menu's current language. */
function t<K extends MessageKey>(menu: Menu, key: K, ...args: MessageArgs<K>): string {
  return translate(menu.lang, key, ...args);
}

/** True when both ends are a terminal: only then may the menu open (it would hang a script). */
export function isInteractive(io: PromptIo): boolean {
  return io.input.isTTY === true && 'isTTY' in io.output && io.output.isTTY === true;
}

/** The persistent hint line under an arrow-key list that goes back: `↑↓ move · Enter select · Esc, q or b back`. */
function backHint(menu: Menu): string {
  return `${t(menu, 'keyHintNavigate')} · ${t(menu, 'keyHintSelect')} · ${t(menu, 'keyHintBack')}`;
}

/** The persistent hint line under the main menu's arrow-key list: the row keys (1-7, L, 0) are named too. */
function menuHint(menu: Menu): string {
  return `${t(menu, 'keyHintNavigate')} · ${t(menu, 'keyHintSelect')} · ${t(menu, 'keyHintQuit')} · 1-7, L, 0`;
}

/** Run a command for a menu action; when the theme was forced (--theme or a Settings toggle) the command sees it too. */
function runVia(menu: Menu, args: string[]): Promise<CommandResult> {
  // `--theme` is a program option: it goes before the subcommand — after the `--` terminator it would be an extra positional.
  return menu.host.run(menu.themeOverride ? ['--theme', menu.themeMode, ...args] : args, menu.lang);
}

const shown = (text: string): string => terminalSafe(text, SHOWN_MAX);

/**
 * Turn what a terminal gives for a dragged-in or pasted file into an absolute path: bracketed-paste
 * markers and surrounding whitespace dropped, one pair of quotes removed, shell backslash escapes
 * (`My\ File\ \(1\).csv`) undone, `file://` URLs decoded, `~` expanded, relative paths resolved
 * against `cwd`. `undefined` for an empty answer.
 */
export function normalizeDroppedPath(raw: string, homeDir: string, cwd: string): string | undefined {
  let text = raw.replace(/\[20[01]~/g, '').trim();
  if (text === '') return undefined;
  const quote = text[0];
  if (text.length >= 2 && (quote === "'" || quote === '"') && text.endsWith(quote)) {
    text = text.slice(1, -1);
    if (quote === '"') text = text.replace(/\\(["\\$`])/g, '$1');
  } else {
    text = text.replace(/\\(.)/gs, '$1');
  }
  if (/^file:\/\//i.test(text)) {
    try {
      text = fileURLToPath(text);
    } catch {
      // Not a valid file URL: leave it, the existence check reports it.
    }
  }
  if (text === '~' || text.startsWith('~/')) text = join(homeDir, text.slice(1));
  return resolve(cwd, text);
}

/** Why `path` cannot be used as the input CSV, or `undefined` when it is a readable regular file. */
function inputProblem(menu: Menu, path: string): string | undefined {
  let stat: Stats | undefined;
  try {
    stat = statSync(path, { throwIfNoEntry: false });
  } catch (error) {
    // A folder on the way may not be entered; anything else (a pasted text far too long for a path) is no file at all.
    if ((error as NodeJS.ErrnoException).code === 'EACCES') return t(menu, 'fileNoPermission', { path: shown(path) });
  }
  if (stat === undefined) return t(menu, 'fileNotFound', { path: shown(path) });
  if (!stat.isFile()) return t(menu, 'notAFile', { path: shown(path) });
  if (stat.size === 0) return t(menu, 'fileEmpty', { path: shown(path) });
  try {
    accessSync(path, constants.R_OK);
  } catch {
    return t(menu, 'fileNoPermission', { path: shown(path) });
  }
  return undefined;
}

/** Lower-cased, accents and surrounding blanks removed, so `Có`, `co` and ` CO ` compare equal. */
const foldAnswer = (text: string): string => text.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');

/**
 * True for the language's yes words (and always y/yes), false for its no words (and always n/no),
 * `undefined` for anything else. The words are the comma-separated `answerYes` / `answerNo` messages.
 */
export function parseYesNo(answer: string, lang: Lang): boolean | undefined {
  const text = foldAnswer(answer);
  const words = (key: 'answerYes' | 'answerNo'): string[] => translate(lang, key).split(',').map(foldAnswer);
  if (['y', 'yes', ...words('answerYes')].includes(text)) return true;
  if (['n', 'no', ...words('answerNo')].includes(text)) return false;
  return undefined;
}

async function confirm(menu: Menu, question: string, fallback: boolean): Promise<boolean> {
  const hint = t(menu, fallback ? 'confirmHintYes' : 'confirmHintNo');
  for (;;) {
    const answer = await askVisible(`${question} (${hint}): `, menu.host.io);
    if (answer.trim() === '') return fallback;
    const parsed = parseYesNo(answer, menu.lang);
    if (parsed !== undefined) return parsed;
    menu.say(t(menu, 'confirmRetry'));
  }
}

/** Wait for Enter (any line, `b` included) after long output so the menu does not scroll it away. */
async function pauseForMenu(menu: Menu): Promise<void> {
  await askVisible(t(menu, 'pressEnterForMenu'), menu.host.io);
}

/** The recent-file store for this config's data directory; `null` when the directory cannot be used. */
function recentsFor(menu: Menu, cfg: Config): RecentFiles | null {
  if (menu.recents?.dir !== cfg.dataDir) menu.recents = { dir: cfg.dataDir, files: openRecentFiles(cfg.dataDir) };
  return menu.recents.files;
}

/** A file that exists and can be stated; permission errors, ENOTDIR and link loops all read as absent. */
function fileExists(path: string): boolean {
  return safeStat(path)?.isFile() === true;
}

/** `2026-10-12 22:30` in local time — the stamp a history row leads with. */
function historyWhen(at: number): string {
  const date = new Date(at);
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** "just now / n min ago / n h ago / yesterday / a date" for a recent-file row. */
function recentWhen(menu: Menu, at: number): string {
  const age = Date.now() - at;
  if (age < 60_000) return t(menu, 'recentWhenJustNow');
  if (age < 3_600_000) return t(menu, 'recentWhenMinutes', { count: Math.max(1, Math.round(age / 60_000)) });
  if (age < 24 * 3_600_000) return t(menu, 'recentWhenHours', { count: Math.max(1, Math.round(age / 3_600_000)) });
  if (age < 48 * 3_600_000) return t(menu, 'recentWhenYesterday');
  return new Date(at).toLocaleDateString();
}

/** Ask for the input CSV until it is a readable file; `b` (or Esc/q in a list) goes back, `undefined` the result. */
async function typedCsvPath(menu: Menu, entries: readonly { path: string; exists: boolean }[], fallback: string | undefined): Promise<string | undefined> {
  const { host, say } = menu;
  const hint = entries.length > 0 ? t(menu, 'pickCsvRecentHint') : fallback === undefined ? t(menu, 'askCsvHintBack') : t(menu, 'askCsvHintDefault', { path: shown(fallback) });
  for (;;) {
    const answer = (await askVisible(t(menu, 'askCsvPrompt', { hint }), host.io)).trim();
    if (BACK_CHAR.test(answer)) return undefined;
    const num = entries.length > 0 && /^\d+$/.test(answer) ? Number(answer) : 0;
    if (num >= 1 && num <= entries.length) {
      const entry = entries[num - 1] as { path: string; exists: boolean };
      if (entry.exists) return entry.path;
      say(t(menu, 'fileNotFound', { path: shown(entry.path) }));
      continue;
    }
    const path = normalizeDroppedPath(answer, host.homeDir, host.cwd) ?? fallback;
    // An empty answer with no default asks again; every prompt tells the user about `b`.
    if (path === undefined) continue;
    const problem = inputProblem(menu, path);
    if (problem === undefined) return path;
    say(problem);
  }
}

/** One remembered CSV as the picker's "N. name — folder · when" row. */
function recentRowText(menu: Menu, entry: RecentEntry & { exists: boolean }): string {
  return `${shown(basename(entry.path))} — ${shown(dirname(entry.path))} · ${recentWhen(menu, entry.at)}`;
}

/**
 * Choose the input CSV: the last five files used (when remembering is on and they still exist), then
 * a typed/dragged path. `b` goes back; Enter on the typed question accepts `fallback` when there is one.
 */
async function pickCsvPath(menu: Menu, cfg: Config, fallback?: string): Promise<string | undefined> {
  const { host, say } = menu;
  const recents = recentsFor(menu, cfg);
  const entries = recents?.listWithMissing() ?? [];
  if (canSelect(host.io, menu.ui) && entries.length > 0) {
    say(t(menu, 'pickCsvDrag'));
    const items: SelectItem<{ kind: 'path'; path: string } | { kind: 'type' } | { kind: 'clear' }>[] = [
      ...entries.map((entry, index) => ({
        value: { kind: 'path' as const, path: entry.path },
        label: shown(basename(entry.path)),
        detail: entry.exists ? `${shown(dirname(entry.path))} · ${recentWhen(menu, entry.at)}` : t(menu, 'recentMissing'),
        key: String(index + 1),
        enabled: entry.exists,
      })),
      { value: { kind: 'type' as const }, label: t(menu, 'pickCsvType'), key: 't' },
      { value: { kind: 'clear' as const }, label: t(menu, 'recentClear'), key: 'c' },
    ];
    const result = await selectMenu(host.io, menu.ui, { title: t(menu, 'pickCsvTitle'), items, hint: backHint(menu) });
    if (result.picked && result.value.kind === 'path') return result.value.path;
    if (result.picked && result.value.kind === 'clear') {
      if (await confirm(menu, t(menu, 'recentConfirm'), false)) {
        recents?.disable();
        say(t(menu, 'recentCleared'));
      }
    } else if (!result.picked) {
      return undefined;
    }
    // "type a path", a cleared list or a refused clear all land on the typed question.
    return typedCsvPath(menu, [], fallback);
  }
  if (entries.length > 0) {
    say(t(menu, 'pickCsvDrag'));
    entries.forEach((entry, index) => say(`  ${index + 1}. ${recentRowText(menu, entry)}${entry.exists ? '' : ` (${t(menu, 'recentMissing')})`}`));
    say(`  c. ${t(menu, 'recentClear')}`);
    for (;;) {
      const answer = (await askVisible(t(menu, 'askCsvPrompt', { hint: t(menu, 'pickCsvRecentHint') }), host.io)).trim();
      if (BACK_CHAR.test(answer)) return undefined;
      if (answer === 'c') {
        if (await confirm(menu, t(menu, 'recentConfirm'), false)) {
          recents?.disable();
          say(t(menu, 'recentCleared'));
        }
        return typedCsvPath(menu, [], fallback);
      }
      const num = /^\d+$/.test(answer) ? Number(answer) : 0;
      if (num >= 1 && num <= entries.length) {
        const entry = entries[num - 1] as RecentEntry & { exists: boolean };
        if (entry.exists) return entry.path;
        say(t(menu, 'fileNotFound', { path: shown(entry.path) }));
        continue;
      }
      const path = normalizeDroppedPath(answer, host.homeDir, host.cwd) ?? fallback;
      if (path === undefined) continue;
      const problem = inputProblem(menu, path);
      if (problem === undefined) return path;
      say(problem);
    }
  }
  say(t(menu, 'askCsvIntro'));
  return typedCsvPath(menu, [], fallback);
}

/** A phone list the user has confirmed, with the phone column when the detected one was changed. */
interface ChosenCsv {
  path: string;
  /** 1-based column number for `--column`; absent = automatic. */
  column?: string;
  parsed: ParsedInput;
}

/** `--column` for the commands, when the user chose a column. */
const columnArgs = ({ column }: ChosenCsv): string[] => (column === undefined ? [] : [`--column=${column}`]);

/** `Columns: 1 name · 2 phone (type a number ...)`: untitled columns and titles that look like data show their number only. */
function columnsLine(menu: Menu, titles: readonly string[]): string {
  const list = titles.slice(0, SHOWN_COLUMNS).map((title, index) => `${index + 1} ${safeLabel(title)}`.trimEnd());
  if (titles.length > SHOWN_COLUMNS) list.push(menu.ui.icons.ellipsis);
  return `  ${t(menu, 'previewColumns', { list: list.join(' · ') })}`;
}

/**
 * Show what the chosen file will give the run - rows, usable numbers, unusable examples and the
 * countries found - from the same `readPhoneCsv` the check command uses (local, no network).
 */
function showPreview(menu: Menu, path: string, parsed: ParsedInput, usable: number): void {
  const { say, ui } = menu;
  const column = parsed.hasHeader ? safeLabel(parsed.column) : parsed.column;
  say(`${usable > 0 ? ui.icons.ok : ui.icons.warn} ${t(menu, 'previewTitle', { name: shown(basename(path)), column })}`);
  const unusable = parsed.entries.filter((entry) => entry.phone === null);
  say(`  ${t(menu, 'previewCounts', { rows: parsed.rows, usable, unusable: unusable.length })}`);
  if (unusable.length > 0) {
    const examples = unusable.slice(0, 2).map((entry) => shown(JSON.stringify(entry.input)));
    say(`  ${t(menu, 'previewUnusable', { examples: examples.join(', ') })}`);
  }
  const countries = new Map<string, number>();
  for (const entry of parsed.entries) {
    if (entry.phone !== null && entry.phone.country !== '') countries.set(entry.phone.country, (countries.get(entry.phone.country) ?? 0) + 1);
  }
  if (countries.size > 0) {
    const list = [...countries.entries()].sort((a, b) => b[1] - a[1]).map(([country, count]) => `${country} ${count}`).join(' · ');
    say(`  ${t(menu, 'previewCountries', { list })}`);
  }
}

/**
 * The question under a preview: Enter (or a yes word) keeps the file, a column number reads it again with that column, `b`
 * or a no word goes back to picking one. Without a usable number there is nothing to continue with, so Enter asks again.
 */
async function confirmCsv(menu: Menu, question: 'previewPrompt' | 'previewPromptNone' | 'previewPromptPick', columns: number): Promise<'use' | 'back' | { column: string }> {
  for (;;) {
    const answer = (await askVisible(t(menu, question), menu.host.io)).trim();
    if (BACK_CHAR.test(answer)) return 'back';
    if (/^\d+$/.test(answer) && Number(answer) >= 1 && Number(answer) <= columns) return { column: String(Number(answer)) };
    const parsed = answer === '' ? true : parseYesNo(answer, menu.lang);
    if (parsed === false) return 'back';
    if (parsed === true && question === 'previewPrompt') return 'use';
    if (parsed === undefined) menu.say(t(menu, 'confirmRetry'));
  }
}

/** Preview `path` and settle its phone column with the user; `undefined` = pick another file. */
async function previewCsv(menu: Menu, cfg: Config, path: string): Promise<ChosenCsv | undefined> {
  let column: string | undefined;
  for (;;) {
    let parsed: ParsedInput | undefined;
    let titles: readonly string[];
    let undecided = false;
    try {
      parsed = readPhoneCsv(path, { column, defaultRegion: cfg.defaultRegion });
      titles = parsed.titles;
    } catch (error) {
      undecided = error instanceof PhoneColumnError && error.choices.length > 0;
      if (error instanceof PhoneColumnError && undecided) {
        menu.say(`${menu.ui.icons.warn} ${t(menu, 'previewUndecided', { list: describeColumnNumbers(error.titles, error.choices) })}`);
      } else menu.say(t(menu, 'commandError', { error: shown(error instanceof Error ? error.message : String(error)) }));
      // Only the phone column can be put right by naming one; any other problem needs another file.
      if (!(error instanceof PhoneColumnError)) return undefined;
      titles = error.titles;
    }
    const usable = parsed === undefined ? 0 : parsed.entries.filter((entry) => entry.phone !== null).length;
    if (parsed !== undefined) showPreview(menu, path, parsed, usable);
    if (titles.length > 1) menu.say(columnsLine(menu, titles));
    if (parsed?.someoneElse === true) menu.say(`${menu.ui.icons.warn} ${t(menu, 'csvSomeoneElse', { name: safeLabel(parsed.column) })}`);
    const others = parsed === undefined ? '' : describeColumnNumbers(titles, parsed.otherPhoneColumns);
    if (others !== '') menu.say(`${menu.ui.icons.warn} ${t(menu, 'previewOtherPhones', { list: others })}`);
    const answer = await confirmCsv(menu, undecided ? 'previewPromptPick' : usable > 0 ? 'previewPrompt' : 'previewPromptNone', titles.length);
    if (answer === 'back') return undefined;
    if (answer === 'use') {
      if (parsed !== undefined) return { path, parsed, ...(column === undefined ? {} : { column }) };
      continue;
    }
    column = answer.column;
  }
}

/** The file question plus the preview gate in one loop; `b` backtracks a file at a time. */
async function pickCsvAndPreview(menu: Menu, cfg: Config, fallback?: string): Promise<ChosenCsv | undefined> {
  for (;;) {
    const path = await pickCsvPath(menu, cfg, fallback);
    if (path === undefined) return undefined;
    const chosen = await previewCsv(menu, cfg, path);
    if (chosen !== undefined) return chosen;
  }
}

/** Default report name: that of the phone list, so two lists in one folder never share a report. */
const reportNameFor = (csv: string): string => `${basename(csv, extname(csv))}-report.csv`;

/** Default report location: next to the CSV when that folder is writable, else the current folder. */
function defaultReportPath(csv: string, cwd: string): string {
  const dir = dirname(csv);
  try {
    accessSync(dir, constants.W_OK);
    return join(dir, reportNameFor(csv));
  } catch {
    return join(cwd, reportNameFor(csv));
  }
}

/**
 * True when `out` is an earlier report of this phone list that a new run can simply update, because nothing in it gets
 * lost: every number in it is in the list, and the run history does not name another file or another phone column for it.
 * The file name proves nothing: next month's export often has the same one.
 */
function isReportOf(cfg: Config, csv: ChosenCsv, out: string): boolean {
  if (!isPriorReport(out)) return false;
  const writer = openRunHistory(cfg.dataDir)?.list().find((run) => run.report === out);
  if (writer !== undefined && writer.csv !== csv.path) return false;
  if (writer?.column !== undefined && writer.column !== csv.parsed.columnNumber) return false;
  const numbers = new Set(csv.parsed.entries.map((entry) => entry.phone?.e164));
  try {
    return readReportRows(out).every((row) => row.e164 === '' || numbers.has(row.e164));
  } catch {
    return false;
  }
}

/**
 * Make sure a report can be written at `out`, offering to create a missing folder; says why not and returns false
 * otherwise. An existing file is not a problem here: replacing it is the next question.
 */
async function reportPathUsable(menu: Menu, cfg: Config, csv: string, out: string): Promise<boolean> {
  const folder = dirname(out);
  for (;;) {
    try {
      checkReportTarget(out, { force: true, protectedFiles: [csv], protectedDirs: [cfg.dataDir] });
      checkReportFolder(out);
      return true;
    } catch (error) {
      const problem = error instanceof ReportTargetError ? error.problem : undefined;
      if (problem === 'no_folder') {
        if (!(await confirm(menu, t(menu, 'reportFolderMissing', { path: shown(folder) }), true))) return false;
        try {
          mkdirSync(folder, { recursive: true });
          continue;
        } catch {
          menu.say(t(menu, 'reportFolderFailed', { path: shown(folder) }));
        }
      } else if (problem === 'input') menu.say(t(menu, 'reportIsInput'));
      else if (problem === 'data') menu.say(t(menu, 'reportInDataFolder'));
      else if (problem === 'read_only_folder') menu.say(t(menu, 'reportFolderReadOnly', { path: shown(folder) }));
      else menu.say(t(menu, 'reportPathUnusable', { path: shown(out) }));
      return false;
    }
  }
}

/**
 * Ask where the report goes until the answer can be used; `undefined` = the user went back. An earlier report of the same
 * list is updated without a question. Any other existing file is replaced only after a yes (`force`); a no asks for
 * another name, with a free one as the new default, so the file, column and app choices are never lost.
 */
async function askReportPath(menu: Menu, cfg: Config, csv: ChosenCsv): Promise<{ out: string; force: boolean } | undefined> {
  const { host, say } = menu;
  let fallback = defaultReportPath(csv.path, host.cwd);
  for (;;) {
    const answer = (await askVisible(t(menu, 'askReportPrompt', { path: shown(fallback) }), host.io)).trim();
    if (BACK_CHAR.test(answer)) return undefined;
    let out = normalizeDroppedPath(answer, host.homeDir, host.cwd) ?? fallback;
    if (safeStat(out)?.isDirectory() === true) out = join(out, reportNameFor(csv.path));
    if (!(await reportPathUsable(menu, cfg, csv.path, out))) continue;
    // lstat: a link that leads nowhere is still something in the way.
    if (lstatSync(out, { throwIfNoEntry: false }) === undefined || isReportOf(cfg, csv, out)) return { out, force: false };
    const question = isPriorReport(out) ? 'reportDiffers' : 'reportExists';
    if (await confirm(menu, t(menu, question, { path: shown(out) }), false)) return { out, force: true };
    fallback = freeSibling(out);
    say(t(menu, 'reportPickAnother'));
  }
}

/** Apps that have at least one logged-in account, each with its account names. */
function loggedInApps(cfg: Config): Map<App, string[]> {
  const found = new Map<App, string[]>();
  for (const app of APPS) {
    const names = listAccountNames(cfg, app);
    if (names.length > 0) found.set(app, names);
  }
  return found;
}

/** The logged-in accounts with their recorded state: what the home screen and the accounts list show. */
function accountsView(menu: Menu, cfg: Config): AccountsView {
  return {
    logged: loggedInApps(cfg),
    states: menu.host.readStore?.(cfg, (store) => store.listAccounts()) ?? [],
    now: (menu.host.now ?? Date.now)(),
  };
}

/**
 * Pick apps by number or name ("1,3", "telegram zalo") out of `available`; Enter = `preselected`.
 * Returns an error message for input that names nothing usable.
 */
function parseAppSelection(menu: Menu, answer: string, available: readonly App[], preselected: readonly App[]): App[] | string {
  const tokens = answer.split(/[\s,;]+/).filter((token) => token !== '');
  if (tokens.length === 0) return [...preselected];
  const picked = new Set<App>();
  for (const token of tokens) {
    const name = token.toLowerCase();
    const app = /^\d+$/.test(token) ? available[Number(token) - 1] : available.find((candidate) => candidate === name);
    if (app === undefined) return t(menu, 'appSelectionUnknown', { token: shown(token) });
    picked.add(app);
  }
  return available.filter((app) => picked.has(app));
}

/**
 * Which logged-in apps the check uses. A checklist on a rich terminal (space ticks, Enter runs),
 * the numbered prompt elsewhere; `b` goes back. `undefined` when the user backs out. Apps turned off in the config are
 * offered but never preselected: pressing Enter must not contact them.
 */
async function chooseApps(menu: Menu, cfg: Config, logged: Map<App, string[]>): Promise<App[] | undefined> {
  const available = [...logged.keys()];
  if (available.length === 1) return [...available];
  const enabled = available.filter((app) => cfg.apps[app].enabled);
  const names = (app: App): string => (logged.get(app) ?? []).map(shown).join(', ');
  const off = (app: App): string => (cfg.apps[app].enabled ? '' : ` · ${t(menu, 'appsOff')}`);
  if (canSelect(menu.host.io, menu.ui)) {
    const items: SelectItem<App>[] = available.map((app) => ({
      value: app,
      label: app,
      detail: `${names(app)}${off(app)}`,
    }));
    for (;;) {
      const result = await selectMany(menu.host.io, menu.ui, {
        title: t(menu, 'appsTitle'),
        items,
        checked: enabled,
        hint: t(menu, 'appsHint'),
      });
      if (!result.picked) return undefined;
      if (result.values.length > 0) return result.values;
      menu.say(t(menu, 'appsPickNone'));
    }
  }
  menu.say(t(menu, 'appsLoggedInHeader'));
  available.forEach((app, index) => {
    menu.say(`  ${index + 1}. ${app} (${names(app)})${off(app)}`);
  });
  const question =
    enabled.length === available.length
      ? t(menu, 'appsChoosePrompt')
      : enabled.length === 0
        ? t(menu, 'appsChooseNumbers')
        : t(menu, 'appsChoosePromptOn', { apps: enabled.join(', ') });
  for (;;) {
    const answer = await askVisible(question, menu.host.io);
    if (BACK_CHAR.test(answer.trim())) return undefined;
    const picked = parseAppSelection(menu, answer, available, enabled);
    if (typeof picked === 'string') menu.say(picked);
    else if (picked.length > 0) return picked;
  }
}

/** Say what went wrong, if anything. Code 130 is Ctrl+C: the user asked for it, so it is not a failure. */
function reportCommandResult(menu: Menu, result: CommandResult): void {
  if (result.error !== undefined) menu.say(t(menu, 'commandError', { error: result.error }));
  if (result.code !== 0 && result.code !== 130) menu.say(t(menu, 'commandFailed', { code: result.code }));
}

/** Load the config for an action; on failure show why and return undefined. */
function configOrReport(menu: Menu): Config | undefined {
  try {
    return menu.host.loadConfig();
  } catch (error) {
    menu.say(t(menu, 'configUnreadable', { reason: shown(error instanceof Error ? error.message : String(error)) }));
    menu.say(t(menu, 'configFixHint', { file: shown(menu.host.configFile()) }));
    return undefined;
  }
}

async function checkCsv(menu: Menu): Promise<void> {
  const { host, say } = menu;
  const cfg = configOrReport(menu);
  if (cfg === undefined) return;
  const logged = loggedInApps(cfg);
  if (logged.size === 0) {
    say(t(menu, 'checkNoAccounts'));
    if (await confirm(menu, t(menu, 'checkLoginNow'), true)) await loginApp(menu);
    return;
  }
  const csv = await pickCsvAndPreview(menu, cfg);
  if (csv === undefined) return;
  const apps = await chooseApps(menu, cfg, logged);
  if (apps === undefined) return;
  const target = await askReportPath(menu, cfg, csv);
  if (target === undefined) return;
  menu.lastCsv = csv.path;
  recentsFor(menu, cfg)?.add(csv.path);

  say(t(menu, 'checkStarting', { apps: apps.join(', ') }));
  const result = await runVia(menu, ['check', '--out', target.out, ...(target.force ? ['--force'] : []), '--apps', apps.join(','), ...columnArgs(csv), '--', csv.path]);
  await closeRun(menu, target.out, result, true);
}

/** After a check/summary: Enter returns to the menu, `o` reveals the report in Finder. */
async function pauseOrReveal(menu: Menu, path: string): Promise<void> {
  const { host, say } = menu;
  if (host.revealPath === undefined) {
    await pauseForMenu(menu);
    return;
  }
  for (;;) {
    const answer = (await askVisible(t(menu, 'revealPrompt'), host.io)).trim().toLowerCase();
    if (answer !== 'o') return;
    say(t(menu, (await host.revealPath(path)) ? 'revealDone' : 'revealFailed'));
  }
}

/**
 * The end of a check or a rebuild: an error, or the one closing message - the report box on a rich terminal, the same facts
 * as lines on a plain one - and then a pause, so the menu does not push the result off the screen.
 */
async function closeRun(menu: Menu, asked: string, result: CommandResult, withHint: boolean): Promise<void> {
  const { say, ui } = menu;
  reportCommandResult(menu, result);
  if (result.code !== 0 && result.code !== 130) return;
  const { report } = result;
  const path = report?.path ?? asked;
  if (ui.rich && report !== undefined) {
    for (const line of reportBox(ui, menu.lang, report)) say(line);
  } else if (result.code === 130 || (report?.inconclusive ?? 0) > 0) {
    if (result.code === 130) say(t(menu, 'checkInterrupted', { path: shown(path) }));
    else {
      say(`${ui.icons.warn} ${t(menu, 'finalIncomplete', { count: report?.inconclusive ?? 0 })}`);
      say(t(menu, 'finalIncompleteNext'));
      say(t(menu, 'reportSavedTo', { path: shown(path) }));
    }
    for (const note of report?.notes ?? []) say(`  ${note}`);
  } else {
    say(t(menu, 'reportDone', { path: shown(path) }));
    if (withHint) say(t(menu, 'checkSummaryHint'));
  }
  if (report !== undefined) await pauseOrReveal(menu, path);
}

/** The status text of one app in the login list: "not set up" or "logged in: n accounts (names)". */
function appStatusText(menu: Menu, names: string[] | undefined): string {
  return names === undefined ? t(menu, 'appNotSetUp') : t(menu, 'appLoggedIn', { count: names.length, names: names.map(shown).join(', ') });
}

/** One line per app: number, app name and status; no padding, since CJK/Hangul text has no fixed width. */
function appStatusLine(menu: Menu, app: App, index: number, names: string[] | undefined): string {
  return `  ${index + 1}. ${app}: ${appStatusText(menu, names)}`;
}


/** `Step n/m - title`: the same header on every login screen. */
function stepHeader(menu: Menu, n: number, m: number, title: MessageKey): void {
  const { ui } = menu;
  menu.say(`${ui.bold(ui.cyan(`${t(menu, 'stepLabel', { n, m })} -`))} ${ui.bold(t(menu, title))}`);
}

/** True when the Telegram api_id / api_hash are already known (config file or environment). */
function telegramKeysSaved(menu: Menu, cfg: Config): boolean {
  try {
    readTelegramCredentials(cfg.apps.telegram.options, menu.host.env);
    return true;
  } catch {
    return false;
  }
}

/** Offer to open the Telegram API page in the browser; only on a terminal, only after a yes, only that one fixed address. */
async function offerBrowser(menu: Menu): Promise<void> {
  const { host } = menu;
  if (host.openUrl === undefined || !isInteractive(host.io)) return;
  if (!(await confirm(menu, t(menu, 'tgOpenPrompt'), false))) return;
  menu.say(t(menu, (await host.openUrl(TELEGRAM_APPS_URL)) ? 'tgOpened' : 'tgOpenFailed'));
}

/** Friendly reason why `answer` is not an api_id (a pasted api_hash is the usual mistake). */
function apiIdProblem(menu: Menu, answer: string): string {
  return /^[0-9a-f]{32}$/i.test(answer) ? t(menu, 'telegramApiIdLooksLikeHash') : t(menu, 'telegramApiIdInvalid');
}

/** Friendly reason why `answer` is not an api_hash (the api_id pasted, or the wrong length). */
function apiHashProblem(menu: Menu, answer: string): string {
  if (/^\d{1,12}$/.test(answer)) return t(menu, 'telegramApiHashLooksLikeId');
  if (/^[0-9a-f]+$/i.test(answer)) return t(menu, 'telegramApiHashLength', { count: answer.length });
  return t(menu, 'telegramApiHashInvalid');
}

/**
 * Step 2 of the Telegram login, when the api_id / api_hash are not known yet: ask for them here — the
 * api_id as digits, the api_hash hidden (a mask character per typed character, never the value) — and
 * save them in the config file. True when login may go ahead; Enter or `b` goes back.
 */
async function telegramKeysAsked(menu: Menu): Promise<boolean> {
  stepHeader(menu, 2, 3, 'tgStepSave');
  menu.say(`  ${t(menu, 'telegramStep3')}`);
  menu.say(`  ${t(menu, 'telegramSecretNote')}`);
  let apiId: number | undefined;
  while (apiId === undefined) {
    const answer = (await askVisible(t(menu, 'telegramApiIdPrompt'), menu.host.io)).trim();
    if (BACK_ANSWER.test(answer)) return false;
    apiId = parseTelegramApiId(answer);
    if (apiId === undefined) menu.say(apiIdProblem(menu, answer));
  }
  let apiHash: string | undefined;
  while (apiHash === undefined) {
    const answer = (await askHidden(t(menu, 'telegramApiHashPrompt'), menu.host.io, { mask: menu.ui.rich ? '•' : '*' })).trim();
    if (BACK_ANSWER.test(answer)) return false;
    apiHash = parseTelegramApiHash(answer);
    if (apiHash === undefined) menu.say(apiHashProblem(menu, answer));
  }
  menu.say(t(menu, 'telegramHashAccepted', { count: apiHash.length }));
  try {
    menu.host.saveTelegramCredentials(apiId, apiHash);
  } catch (error) {
    menu.say(t(menu, 'telegramSaveFailed', { reason: shown(error instanceof Error ? error.message : String(error)) }));
    return false;
  }
  menu.say(t(menu, 'telegramCredentialsSaved', { path: shown(menu.host.configFile()) }));
  return true;
}

/** Empty answer or "b": go back (kept for the credential prompts where Enter has no default). */
const BACK_ANSWER = /^(b|)$/i;

/** What to tell the user before a login that does not explain itself on screen. */
const LOGIN_HINTS: Partial<Record<App, MessageKey>> = {
  telegram: 'hintTelegram',
  viber: 'hintViber',
  line: 'hintLine',
  threema: 'hintThreema',
  matrix: 'hintMatrix',
};

/** `undefined` when the user types `b` to go back; the name (or the default) otherwise. */
async function askAccountName(menu: Menu): Promise<string | undefined> {
  for (;;) {
    const answer = (await askVisible(t(menu, 'askAccountPrompt', { name: DEFAULT_ACCOUNT }), menu.host.io)).trim();
    if (BACK_CHAR.test(answer)) return undefined;
    const name = answer === '' ? DEFAULT_ACCOUNT : answer;
    try {
      assertAccountName(name);
      return name;
    } catch {
      menu.say(t(menu, 'accountNameInvalid'));
    }
  }
}

/** Arrow-key list on a rich terminal: the result (also carries `action` when `options.actions` is used). Only call when `canSelect`. */
function pick<V>(menu: Menu, title: string | undefined, items: SelectItem<V>[], hint: string, initial = 0): Promise<SelectResult<V>> {
  return selectMenu(menu.host.io, menu.ui, { ...(title === undefined ? {} : { title }), items, hint, initial });
}

/** `pick` reduced to the chosen value or `undefined` when the user backs out (q / Esc / b). */
async function pickRow<V>(menu: Menu, title: string | undefined, items: SelectItem<V>[], hint: string, initial = 0): Promise<V | undefined> {
  const result = await pick(menu, title, items, hint, initial);
  return result.picked ? result.value : undefined;
}

/**
 * Two ways to log in (`order` says which method is first); the numbered prompt, where Enter = option 1
 * and `b` goes back, or an arrow-key list on a rich terminal. `details` adds a dimmed sub-line under a
 * method (it carries the why/where the single line used to lose to the window edge).
 */
async function chooseLoginMethod(
  menu: Menu,
  lines: readonly [MessageKey, MessageKey, MessageKey],
  order: readonly [LoginMethod, LoginMethod] = ['qr', 'code'],
  details?: Partial<Record<MessageKey, string>>,
): Promise<LoginMethod | undefined> {
  if (canSelect(menu.host.io, menu.ui)) {
    const rows = [lines[1], lines[2]].map((key, index): SelectItem<LoginMethod> => {
      const detail = details?.[key];
      return {
        value: order[index] ?? order[0],
        label: t(menu, key).replace(/^\d\)\s*/, ''),
        ...(detail === undefined ? {} : { detail }),
        key: String(index + 1),
      };
    });
    return pickRow(menu, t(menu, lines[0]), rows, backHint(menu));
  }
  menu.say(t(menu, lines[0]));
  [lines[1], lines[2]].forEach((key, index) => {
    menu.say(`  ${index + 1}. ${t(menu, key).replace(/^\d\)\s*/, '')}`);
    const detail = details?.[key];
    if (detail !== undefined) menu.say(`     ${detail}`);
  });
  for (;;) {
    const answer = (await askVisible(t(menu, 'loginMethodPrompt', { max: 2 }), menu.host.io)).trim();
    if (answer === '') return order[0];
    if (BACK_CHAR.test(answer)) return undefined;
    if (answer === '1' || answer === '2') return order[Number(answer) - 1] ?? order[0];
    menu.say(t(menu, 'loginMethodInvalid', { max: 2 }));
  }
}

/**
 * The terminal the QR renderer will draw into (the menu's own output), for the pre-login fit check.
 * `getColorDepth` travels with it: it decides colour or plain drawing, and the two need very different window sizes.
 */
function qrStreamFor(menu: Menu): Pick<QrStream, 'isTTY' | 'columns' | 'rows' | 'getColorDepth'> {
  const out = menu.host.io.output as UiStream & Pick<QrStream, 'getColorDepth'>;
  const depth = out.getColorDepth;
  return {
    isTTY: out.isTTY,
    columns: out.columns,
    rows: out.rows,
    ...(typeof depth === 'function' ? { getColorDepth: (env?: NodeJS.ProcessEnv) => depth.call(out, env) } : {}),
  };
}

/**
 * The pre-login QR gate (r3 §3.4 M10): when the window cannot hold the code at all, say the size it
 * needs before anything is drawn, then Enter re-checks after the user enlarges it, `c` switches to the
 * non-QR method when the app has one (WhatsApp pairing code, Telegram login code) and `b` stops.
 */
async function qrGate(menu: Menu, app: App, altKey: 'qrGateAltWhatsapp' | 'qrGateAltTelegram' | undefined): Promise<'ok' | 'alt' | 'back'> {
  if (qrStreamFor(menu).isTTY !== true) return 'ok';
  for (;;) {
    // Read the window again each time: the user enlarges it between the question and the Enter.
    const stream = qrStreamFor(menu);
    const need = qrWindowNeed(QR_MAX_MODULES[app] || 61, stream, menu.host.env);
    if (need.fits) return 'ok';
    menu.say(t(menu, 'qrGateTooSmall', { cols: menu.ui.columns, rows: menu.ui.rows, needCols: need.columns, needRows: need.rows }));
    menu.say(`  ${menu.ui.icons.bullet} ${t(menu, 'qrGateEnlarge')}`);
    const answer = (await askVisible(t(menu, 'qrGatePrompt', { alt: altKey === undefined ? '' : t(menu, altKey) }), menu.host.io)).trim().toLowerCase();
    if (BACK_CHAR.test(answer)) return 'back';
    if (answer === 'c' && altKey !== undefined) return 'alt';
    // Enter (and anything else) re-checks the window.
  }
}

/** WhatsApp's pairing code needs the number of the account being linked; undefined = the user went back. */
async function askWhatsappPhone(menu: Menu, cfg: Config): Promise<string | undefined> {
  for (;;) {
    const answer = (await askVisible(t(menu, 'whatsappPhonePrompt'), menu.host.io)).trim();
    if (BACK_CHAR.test(answer)) return undefined;
    if (answer === '') continue;
    const phone = normalizePhone(answer, cfg.defaultRegion);
    if (phone !== null) return phone.e164;
    menu.say(t(menu, 'whatsappPhoneInvalid'));
  }
}

/** 'Account already exists' confirm; true = go ahead, false = the user backed out. */
async function confirmRelogin(menu: Menu, logged: Map<App, string[]>, app: App, account: string): Promise<boolean> {
  if (!(logged.get(app) ?? []).includes(account)) return true;
  menu.say(t(menu, 'accountExists', { account, app }));
  return confirm(menu, t(menu, 'loginAgainConfirm'), false);
}

/** Which app to log in to: an arrow-key list on a rich terminal, else the numbered list and prompt. `undefined` = the user went back. */
async function chooseLoginApp(menu: Menu, logged: Map<App, string[]>): Promise<App | undefined> {
  const { host, say } = menu;
  if (canSelect(host.io, menu.ui)) {
    const rows = APPS.map((app, index): SelectItem<App> => ({
      value: app,
      label: `${app}: ${appStatusText(menu, logged.get(app))}`,
      key: String(index + 1),
    }));
    return pickRow(menu, t(menu, 'loginPickApp'), rows, backHint(menu));
  }
  say(t(menu, 'loginAppsHeader'));
  APPS.forEach((app, index) => say(appStatusLine(menu, app, index, logged.get(app))));
  for (;;) {
    const answer = (await askVisible(t(menu, 'loginAppPrompt', { max: APPS.length }), host.io)).trim().toLowerCase();
    if (answer === '') return undefined;
    if (BACK_CHAR.test(answer)) return undefined;
    const picked = /^\d+$/.test(answer) ? APPS[Number(answer) - 1] : APPS.find((candidate) => candidate === answer);
    if (picked !== undefined) return picked;
    say(t(menu, 'loginUnknown', { input: shown(answer), max: APPS.length }));
  }
}

async function loginApp(menu: Menu): Promise<void> {
  const cfg = configOrReport(menu);
  if (cfg === undefined) return;
  const logged = loggedInApps(cfg);
  const app = await chooseLoginApp(menu, logged);
  if (app === undefined) return;
  await loginFlow(menu, cfg, app, logged);
}

/**
 * The steps of one login after the app is known. `presetAccount` (the accounts list's Enter/l) skips
 * the name question. Telegram keeps its three-step shape — the account name is asked inside step 1 —
 * the other apps use two steps (name, then link).
 */
async function loginFlow(menu: Menu, cfg: Config, app: App, logged: Map<App, string[]>, presetAccount?: string): Promise<void> {
  const { host, say } = menu;
  const choice: string[] = [];
  let hint: MessageKey | undefined = LOGIN_HINTS[app];
  let account = presetAccount;

  if (app === 'telegram') {
    const keysFound = telegramKeysSaved(menu, cfg);
    say();
    say(menu.ui.bold(t(menu, 'tgLoginTitle')));
    if (keysFound) {
      say(`${menu.ui.green(menu.ui.icons.ok)} ${t(menu, 'tgKeysFound')}`);
    } else {
      stepHeader(menu, 1, 3, 'tgStepKeys');
      say(t(menu, 'telegramIntro'));
      say(`  ${t(menu, 'telegramStep1')}`);
      say(`  ${t(menu, 'telegramStep2')}`);
      say(`  ${t(menu, 'tgFormFields')}`);
      say(`  ${t(menu, 'tgWhyKeys')}`);
      await offerBrowser(menu);
    }
    account ??= await askAccountName(menu);
    if (account === undefined) return;
    if (!(await confirmRelogin(menu, logged, app, account))) return;
    if (!keysFound && !(await telegramKeysAsked(menu))) return;
    stepHeader(menu, 3, 3, 'tgStepSignIn');
    const method = await chooseLoginMethod(menu, ['telegramMethodIntro', 'telegramMethodQr', 'telegramMethodCode']);
    if (method === undefined) return;
    let picked: LoginMethod = method;
    if (method === 'qr') {
      const gate = await qrGate(menu, app, 'qrGateAltTelegram');
      if (gate === 'back') return;
      if (gate === 'alt') picked = 'code';
    }
    choice.push('--method', picked);
    hint = picked === 'qr' ? 'hintTelegramQr' : 'hintTelegram';
  } else {
    if (account === undefined) {
      stepHeader(menu, 1, 2, 'loginStepAccount');
      account = await askAccountName(menu);
      if (account === undefined) return;
    }
    if (!(await confirmRelogin(menu, logged, app, account))) return;
    stepHeader(menu, 2, 2, 'loginStepLink');
    if (app === 'whatsapp') {
      // The pairing code is first and the default: it linked a real phone on the first try, while a QR link only completes when
      // WhatsApp accepts the re-drawn code after a scan (see the adapter), which has not been confirmed on a phone yet.
      const qrNeed = qrWindowNeed(QR_MAX_MODULES.whatsapp, qrStreamFor(menu), host.env);
      const method = await chooseLoginMethod(menu, ['whatsappMethodIntro', 'whatsappMethodCode', 'whatsappMethodQr'], ['code', 'qr'], {
        whatsappMethodCode: t(menu, 'whatsappMethodCodeDetail'),
        whatsappMethodQr: t(menu, 'whatsappMethodQrDetail', { need: `${qrNeed.columns} x ${qrNeed.rows}` }),
      });
      if (method === undefined) return;
      let phone: string | undefined;
      if (method === 'qr') {
        const gate = await qrGate(menu, app, 'qrGateAltWhatsapp');
        if (gate === 'back') return;
        if (gate === 'ok') choice.push('--method', 'qr');
      }
      if (method === 'code' || (method === 'qr' && choice.length === 0)) {
        phone = await askWhatsappPhone(menu, cfg);
        if (phone === undefined) return;
        choice.push('--method', 'code', '--phone', phone);
      }
      hint = undefined;
    } else if (app === 'zalo' || app === 'line') {
      // QR is the only way in; the gate still names the size needed and lets the user retry or stop.
      if ((await qrGate(menu, app, undefined)) === 'back') return;
    }
  }

  // WhatsApp and Zalo print their own instructions together with the code; Telegram, Viber and LINE need an introduction.
  if (hint !== undefined) say(t(menu, hint));
  const result = await runVia(menu, ['login', app, '--account', account, ...choice, '--lang', menu.lang]);
  reportCommandResult(menu, result);
  // A successful login already printed its own "Logged in ..." line (the command does, in the menu's language).
  say(result.code === 0 ? t(menu, 'loginNextStep') : t(menu, 'loginFailed', { app, account }));
}

async function viewReport(menu: Menu): Promise<void> {
  const { host, say } = menu;
  const cfg = configOrReport(menu);
  if (cfg === undefined) return;
  say(t(menu, 'reportIntro'));
  const csv = await pickCsvAndPreview(menu, cfg, menu.lastCsv);
  if (csv === undefined) return;
  const target = await askReportPath(menu, cfg, csv);
  if (target === undefined) return;
  menu.lastCsv = csv.path;
  recentsFor(menu, cfg)?.add(csv.path);
  // Saved answers belong in the report whether or not the app still has an account.
  const numbers = csv.parsed.entries.flatMap((entry) => (entry.phone === null ? [] : [entry.phone]));
  const saved = host.readStore?.(cfg, (store) => appsWithResults(store, numbers)) ?? [];
  const logged = loggedInApps(cfg);
  const apps = APPS.filter((app) => logged.has(app) || saved.includes(app));
  const result = await runVia(menu, [
    'report',
    '--out',
    target.out,
    ...(target.force ? ['--force'] : []),
    ...(apps.length > 0 ? ['--apps', apps.join(',')] : []),
    ...columnArgs(csv),
    '--',
    csv.path,
  ]);
  await closeRun(menu, target.out, result, false);
}

/**
 * Re-show one remembered run from the counts stored with it, with the run's own app list and the menu's live translator
 * and Ui, then `o` reveals the report; a report that is gone or was changed since is said so. A run recorded before counts
 * were stored is re-read from its report file, which may hold a later run by now - also said. When there is nothing to
 * draw, the run's log is offered instead.
 */
async function showRun(menu: Menu, run: RunEntry): Promise<void> {
  const { say } = menu;
  const exists = fileExists(run.report);
  let summary: ReportSummary | undefined;
  if (run.counts !== undefined) summary = summaryOf(run.counts);
  else if (exists) {
    try {
      summary = summarize(readReportRows(run.report));
    } catch {
      // A report that cannot be parsed as ours counts as missing.
    }
  }
  if (summary !== undefined) {
    for (const line of formatSummary(summary, menu.ui, { apps: run.apps, tr: translator(menu.lang) }).split('\n')) say(line);
    if (run.counts === undefined) say(t(menu, 'historyFromFile'));
    else if (exists && run.reportStamp !== undefined) {
      const stamp = stampOf(run.report);
      if (stamp?.size !== run.reportStamp.size || stamp.mtimeMs !== run.reportStamp.mtimeMs) say(t(menu, 'historyReportChanged'));
    }
    if (exists) {
      await pauseOrReveal(menu, run.report);
      return;
    }
  }
  say(t(menu, 'historyReportMissing'));
  if (fileExists(run.log)) {
    say(`  ${shown(run.log)}`);
    await pauseOrReveal(menu, run.log);
  } else {
    say(t(menu, 'historyLogMissing'));
    if (summary !== undefined) await pauseForMenu(menu);
  }
}

/**
 * "5 History": the last twenty check runs, newest first. Enter re-shows the run's summary (`o` reveals
 * its report); when the report is gone the row says so and the log is offered.
 * `b` goes back; on a plain terminal the rows are numbered and Enter leaves.
 */
async function showHistory(menu: Menu): Promise<void> {
  const { host, say } = menu;
  const cfg = configOrReport(menu);
  if (cfg === undefined) return;
  const runs = openRunHistory(cfg.dataDir)?.list() ?? [];
  if (runs.length === 0) {
    say(t(menu, 'historyEmpty'));
    return;
  }
  const rows = runs.map((run) => ({
    run,
    exists: fileExists(run.report),
    label: t(menu, 'historyRow', {
      when: historyWhen(run.at),
      csv: shown(basename(run.csv)),
      appCount: run.apps.length,
      rows: run.rows,
      report: shown(basename(run.report)),
    }),
  }));
  if (canSelect(host.io, menu.ui)) {
    for (;;) {
      const result = await selectMenu(host.io, menu.ui, {
        title: t(menu, 'historyTitle'),
        items: rows.map((row): SelectItem<RunEntry> => ({ value: row.run, label: row.label, ...(row.exists ? {} : { detail: t(menu, 'historyReportMissing') }) })),
        hint: backHint(menu),
      });
      if (!result.picked) return;
      await showRun(menu, result.value);
    }
  }
  for (;;) {
    say(t(menu, 'historyTitle'));
    rows.forEach((row, index) => say(`  ${index + 1}. ${row.label}${row.exists ? '' : ` (${t(menu, 'historyReportMissing')})`}`));
    const answer = (await askVisible(t(menu, 'historyPrompt', { max: rows.length }), host.io)).trim();
    if (answer === '' || BACK_CHAR.test(answer)) return;
    const num = /^\d+$/.test(answer) ? Number(answer) : 0;
    if (num < 1 || num > rows.length) {
      say(t(menu, 'loginMethodInvalid', { max: rows.length }));
      continue;
    }
    await showRun(menu, (rows[num - 1] as (typeof rows)[number]).run);
  }
}


const GUIDE = [
  'guideTitle',
  'guideConsent',
  'guideNotFound',
  'guideLine',
  'guideZalo',
  'guideBan',
  'guideEvidence',
  'guideDetails',
] as const satisfies readonly MessageKey[];

/**
 * The guide as paged boxes on a rich terminal — a page never exceeds the window — or as plain lines.
 * `b` stops early; the last page waits for Enter so nothing scrolls away unread.
 */
async function showGuide(menu: Menu): Promise<void> {
  const { ui, say } = menu;
  const [title, ...lines] = GUIDE;
  if (!ui.rich) {
    for (const key of GUIDE) say(t(menu, key));
    await pauseForMenu(menu);
    return;
  }
  const inner = Math.max(12, Math.min(ui.columns - 4, 70));
  const pageRows = Math.max(3, ui.rows - 8);
  const pages: string[][] = [];
  let used = 0;
  for (const key of lines) {
    const item = t(menu, key);
    const height = wrap(item, inner).length;
    if (used > 0 && used + height > pageRows) {
      used = 0;
      pages.push([]);
    }
    if (pages.length === 0) pages.push([]);
    (pages[pages.length - 1] as string[]).push(item);
    used += height;
  }
  for (let n = 0; n < pages.length; n += 1) {
    const pageTitle = pages.length === 1 ? t(menu, title) : t(menu, 'guidePage', { n: n + 1, m: pages.length });
    for (const line of box(ui, pageTitle, pages[n] as string[])) say(line);
    if (n + 1 < pages.length) {
      const answer = (await askVisible(t(menu, 'guideNext'), menu.host.io)).trim();
      if (BACK_CHAR.test(answer)) return;
    }
  }
  await pauseForMenu(menu);
}

/** Switch the menu to `picked` and save the choice when the host can; a failed save keeps it for this session and says so. */
function applyLanguage(menu: Menu, picked: Lang): void {
  const { host, say } = menu;
  menu.lang = picked;
  say(t(menu, 'languageChanged', { language: LANGUAGE_NAMES[picked] }));
  try {
    if (host.saveLanguage === undefined) throw new Error('nowhere to save the language');
    host.saveLanguage(picked);
  } catch {
    say(t(menu, 'languageSaveFailed'));
  }
}

/**
 * Choose a language (each in its own script, current one starred) and switch to it: an arrow-key list on a rich terminal,
 * else a numbered list where a number, code or name works. The choice is saved when the host can; a failed save keeps it
 * for this session and says so, it never ends the menu. Enter on an empty answer (q / Esc / b in the list) goes back.
 */
async function chooseLanguage(menu: Menu): Promise<void> {
  const { host, say } = menu;
  if (canSelect(host.io, menu.ui)) {
    const rows = LANGS.map((code, index): SelectItem<Lang> => ({
      value: code,
      label: `${LANGUAGE_NAMES[code]}${code === menu.lang ? ' *' : ''}`,
      key: String(index + 1),
    }));
    const picked = await pickRow(menu, t(menu, 'languageHeader'), rows, backHint(menu), LANGS.indexOf(menu.lang));
    if (picked !== undefined) applyLanguage(menu, picked);
    return;
  }
  say(t(menu, 'languageHeader'));
  LANGS.forEach((code, index) => say(`  ${index + 1}. ${LANGUAGE_NAMES[code]}${code === menu.lang ? ' *' : ''}`));
  for (;;) {
    const answer = (await askVisible(t(menu, 'languagePrompt', { max: LANGS.length }), host.io)).trim();
    if (answer === '') return;
    const picked =
      (/^\d+$/.test(answer) ? LANGS[Number(answer) - 1] : undefined) ??
      parseLang(answer) ??
      LANGS.find((code) => LANGUAGE_NAMES[code].toLowerCase() === answer.toLowerCase());
    if (picked === undefined) {
      say(t(menu, 'languageUnknown', { input: shown(answer) }));
      continue;
    }
    applyLanguage(menu, picked);
    return;
  }
}

/** The numbered entries of the main menu (plain terminals and rich terminals without raw mode). */
function showMenuRows(menu: Menu): void {
  menu.say(`  1. ${t(menu, 'menuCheck')}`);
  menu.say(`  2. ${t(menu, 'menuLogin')}`);
  menu.say(`  3. ${t(menu, 'menuAccounts')}`);
  menu.say(`  4. ${t(menu, 'menuReport')}`);
  menu.say(`  5. ${t(menu, 'menuHistory')}`);
  menu.say(`  6. ${t(menu, 'menuGuide')}`);
  menu.say(`  7. ${t(menu, 'menuSettings')}`);
  // Not translated on purpose: it must stay findable whatever language the menu is stuck in.
  menu.say(`  L. ${LANGUAGE_LABEL}: ${LANGUAGE_NAMES[menu.lang]}`);
  menu.say(`  0. ${t(menu, 'menuQuit')}`);
}

/** What the home screen says above the rows: the accounts, or why the configuration cannot be used and how to mend it. */
function homeState(menu: Menu): { accounts?: AccountsView; problem: string[] } {
  try {
    return { accounts: accountsView(menu, menu.host.loadConfig()), problem: [] };
  } catch (error) {
    const reason = shown(error instanceof Error ? error.message : String(error));
    return { problem: [t(menu, 'homeConfigProblem', { reason }), t(menu, 'configFixHint', { file: shown(menu.host.configFile()) })] };
  }
}

/** The plain-tier menu: title line, the accounts status (same facts as the banner strip), the numbered rows. */
function showMenu(menu: Menu): void {
  menu.say();
  menu.say(`=== ${APP_TITLE} ${menu.host.version} ===`);
  const { accounts, problem } = homeState(menu);
  for (const line of problem) menu.say(line);
  if (accounts !== undefined) {
    menu.say(`${t(menu, 'bannerAccounts')} ${statusStrip(menu.ui, menu.lang, accounts).join(' · ')}`);
  }
  showMenuRows(menu);
}

/** The main menu as an arrow-key list: each row has the key that picks it at once (1-7, L, 0). */
function menuItems(menu: Menu): SelectItem<string>[] {
  const row = (value: string, key: string, label: string): SelectItem<string> => ({ value, key, label });
  return [
    row('1', '1', t(menu, 'menuCheck')),
    row('2', '2', t(menu, 'menuLogin')),
    row('3', '3', t(menu, 'menuAccounts')),
    row('4', '4', t(menu, 'menuReport')),
    row('5', '5', t(menu, 'menuHistory')),
    row('6', '6', t(menu, 'menuGuide')),
    row('7', '7', t(menu, 'menuSettings')),
    // Not translated on purpose: it must stay findable whatever language the menu is stuck in.
    row('l', 'L', `${LANGUAGE_LABEL}: ${LANGUAGE_NAMES[menu.lang]}`),
    row('0', '0', t(menu, 'menuQuit')),
  ];
}

/**
 * One main-menu choice, as the text the switch below understands. A rich terminal shows the banner (name, version, which
 * apps have accounts) and an arrow-key list (q / Esc / b quit) — dropped for a plain status strip under 20 rows and for
 * the numbered list under 12; anything else gets the numbered list and prompt.
 */
async function readChoice(menu: Menu): Promise<string> {
  const { host, ui } = menu;
  if (ui.rich) {
    menu.say();
    const home = homeState(menu);
    if (ui.rows >= 20) {
      for (const line of banner(ui, menu.lang, host.version, home)) menu.say(line);
    } else {
      for (const line of home.problem) menu.say(line);
      if (home.accounts !== undefined) for (const line of statusStrip(ui, menu.lang, home.accounts)) menu.say(`  ${line}`);
    }
    if (canSelect(host.io, ui) && ui.rows >= 12) {
      const result = await selectMenu(host.io, ui, { items: menuItems(menu), hint: menuHint(menu) });
      return result.picked ? result.value : '0';
    }
    showMenuRows(menu);
    return (await askVisible(t(menu, 'menuPrompt'), host.io)).trim();
  }
  showMenu(menu);
  return (await askVisible(t(menu, 'menuPrompt'), host.io)).trim();
}

/**
 * `r` on an account: say why it is not in use and what ending that early means, then ask, defaulting to no. The rest and
 * the disabled flag protect the account, and only a new login helps one the platform has shut out, so that comes first.
 */
async function resetAccount(menu: Menu, view: AccountsView, app: App, account: string): Promise<'login' | 'reset' | 'kept'> {
  const state: AccountState | undefined = view.states.find((candidate) => candidate.app === app && candidate.name === account);
  const standing = accountStanding(state, view.now);
  if (state === undefined || standing === 'ready') {
    menu.say(t(menu, 'resetNothing', { app, account }));
    return 'kept';
  }
  if (standing === 'disabled') {
    menu.say(t(menu, 'resetDisabledWhy', { app, account, reason: shown(state.disabledReason ?? '') }));
    if (await confirm(menu, t(menu, 'resetLoginInstead'), true)) return 'login';
  } else {
    const time = formatLocalTime(state.cooldownUntil, view.now);
    menu.say(t(menu, 'resetRestingWhy', { app, account, time, left: formatDuration(state.cooldownUntil - view.now) }));
  }
  if (!(await confirm(menu, t(menu, 'resetConfirm'), false))) return 'kept';
  reportCommandResult(menu, await runVia(menu, ['account-reset', app, account]));
  return 'reset';
}

/** The second line of an account in the list: only when it is not ready. */
function standingDetail(menu: Menu, view: AccountsView, app: App, name: string): string | undefined {
  const state = view.states.find((candidate) => candidate.app === app && candidate.name === name);
  const standing = accountStanding(state, view.now);
  if (state === undefined || standing === 'ready') return undefined;
  if (standing === 'disabled') return `${menu.ui.icons.fail} ${t(menu, 'dashDisabled')}`;
  return `${menu.ui.icons.waiting} ${t(menu, 'progressRestingUntil', { clock: formatLocalTime(state.cooldownUntil, view.now) })}`;
}

/**
 * `accounts` plus actions on a rich terminal: `r` ends the highlighted account's rest or clears its disabled flag, after
 * a question, through the existing `account-reset` command, `l` starts a fresh login, Enter logs the highlighted account in again.
 */
async function showAccounts(menu: Menu): Promise<void> {
  const { host, say } = menu;
  const cfg = configOrReport(menu);
  if (cfg === undefined) return;
  const logged = loggedInApps(cfg);
  if (logged.size === 0) {
    say(t(menu, 'emptyAccounts'));
    return;
  }
  reportCommandResult(menu, await runVia(menu, ['accounts']));
  if (!canSelect(host.io, menu.ui)) {
    await pauseForMenu(menu);
    return;
  }
  for (;;) {
    const view = accountsView(menu, cfg);
    const items: SelectItem<{ app: App; name: string }>[] = [];
    for (const [app, names] of logged) {
      for (const name of names) items.push({ value: { app, name }, label: `${app}: ${shown(name)}`, detail: standingDetail(menu, view, app, name) });
    }
    const result = await selectMenu(host.io, menu.ui, {
      title: t(menu, 'accountsTitle'),
      items,
      hint: t(menu, 'accountsActionHint'),
      actions: [{ key: 'r' }, { key: 'l' }],
    });
    if (!result.picked) {
      const action = result.action;
      if (action === undefined) return;
      const row = items[action.index] as SelectItem<{ app: App; name: string }>;
      if (action.key === 'r') {
        const { app, name } = row.value;
        const outcome = await resetAccount(menu, view, app, name);
        if (outcome === 'login') {
          // Replacing the old session is what was just agreed to: no accounts to ask about again.
          await loginFlow(menu, cfg, app, new Map(), name);
          return;
        }
        // The table above the list still shows the old state: print it again.
        if (outcome === 'reset') reportCommandResult(menu, await runVia(menu, ['accounts']));
        continue;
      }
      if (action.key === 'l') {
        await loginFlow(menu, cfg, row.value.app, logged);
        return;
      }
      return;
    }
    await loginFlow(menu, cfg, result.value.app, logged, result.value.name);
    return;
  }
}

/** One row of the Settings screen: an action when `enabled`, a read-only fact when not. */
interface SettingRow {
  value: 'theme' | 'language' | 'recents' | 'dataDir' | 'configFile';
  label: string;
  detail?: string;
  enabled: boolean;
}

/** The Settings screen's rows, in order: theme, language, recents, then the two read-only paths. */
function settingsRows(menu: Menu, cfg: Config, remembering: boolean): SettingRow[] {
  const mode = menu.themeMode;
  const next = THEME_MODES[(THEME_MODES.indexOf(mode) + 1) % THEME_MODES.length] as ThemeMode;
  return [
    { value: 'theme', label: t(menu, 'settingsTheme', { mode: t(menu, THEME_LABEL[mode]) }), detail: `Enter → ${t(menu, THEME_LABEL[next])}`, enabled: true },
    { value: 'language', label: t(menu, 'settingsLanguage', { language: LANGUAGE_NAMES[menu.lang] }), detail: t(menu, 'settingsLanguageChoose'), enabled: true },
    { value: 'recents', label: `${t(menu, 'settingsRecents')}: ${t(menu, remembering ? 'settingsRecentsOn' : 'settingsRecentsOff')}`, detail: t(menu, 'settingsRecentsClear'), enabled: remembering },
    { value: 'dataDir', label: t(menu, 'settingsDataDir', { path: shown(cfg.dataDir) }), enabled: false },
    { value: 'configFile', label: t(menu, 'settingsConfigFile', { path: shown(menu.host.configFile()) }), enabled: false },
  ];
}

/** The recents row's action: clear the list and stop remembering (the store's only opt-out). */
async function recentsSetting(menu: Menu, cfg: Config): Promise<void> {
  if (!(await confirm(menu, t(menu, 'recentConfirm'), false))) return;
  recentsFor(menu, cfg)?.disable();
  menu.say(t(menu, 'recentCleared'));
}

/**
 * The Settings screen: view the config and toggle theme / language / recents. On a rich terminal it is an
 * arrow-key list where Enter activates the highlighted row and `b` (Esc/q) goes back; on the numbered
 * prompt Enter is the way back. The paths are read-only rows.
 */
async function showSettings(menu: Menu): Promise<void> {
  const cfg = configOrReport(menu);
  if (cfg === undefined) return;
  const act = async (value: SettingRow['value']): Promise<void> => {
    if (value === 'theme') {
      const next = THEME_MODES[(THEME_MODES.indexOf(menu.themeMode) + 1) % THEME_MODES.length] as ThemeMode;
      menu.themeMode = next;
      menu.themeOverride = true;
      menu.ui = createUi(menu.host.io.output as UiStream, menu.host.env, resolveTheme(next, menu.host.env));
      try {
        if (menu.host.saveTheme === undefined) throw new Error('nowhere to save the theme');
        menu.host.saveTheme(next);
        menu.say(t(menu, 'settingsThemeSaved'));
      } catch (error) {
        menu.say(t(menu, 'settingsSaveFailed', { reason: shown(error instanceof Error ? error.message : String(error)) }));
      }
    } else if (value === 'language') {
      await chooseLanguage(menu);
    } else if (value === 'recents') {
      await recentsSetting(menu, cfg);
    }
  };
  if (canSelect(menu.host.io, menu.ui)) {
    for (;;) {
      const rows = settingsRows(menu, cfg, recentsFor(menu, cfg)?.enabled !== false);
      const result = await selectMenu(menu.host.io, menu.ui, {
        title: t(menu, 'settingsTitle'),
        items: rows.map((row) => ({ value: row, label: row.label, detail: row.detail, enabled: row.enabled })),
        hint: backHint(menu),
      });
      if (!result.picked) return;
      await act(result.value.value);
    }
  }
  for (;;) {
    const rows = settingsRows(menu, cfg, recentsFor(menu, cfg)?.enabled !== false);
    menu.say();
    menu.say(t(menu, 'settingsTitle'));
    const enabled = rows.filter((row) => row.enabled);
    rows.forEach((row, index) => {
      const slot = enabled.indexOf(row);
      menu.say(slot >= 0 ? `  ${slot + 1}. ${row.label}` : `  - ${row.label}`);
      if (row.detail !== undefined && slot >= 0) menu.say(`     ${row.detail}`);
    });
    const answer = (await askVisible(t(menu, 'settingsPrompt', { max: enabled.length }), menu.host.io)).trim();
    if (answer === '' || BACK_CHAR.test(answer)) return;
    const picked = /^\d+$/.test(answer) ? enabled[Number(answer) - 1] : undefined;
    if (picked === undefined) {
      menu.say(t(menu, 'loginMethodInvalid', { max: enabled.length }));
      continue;
    }
    await act(picked.value);
  }
}

/** The welcome flag file inside the data directory (mode 600); its existence means the box was shown once. */
const WELCOMED_FILE = 'welcomed.json';

/**
 * First-run welcome: shown once, when no account is logged in and no check has run (no results database
 * yet), then a private flag file is written to the data directory so it never shows again. A broken
 * config or an unwritable data directory only means the box may appear again next time.
 */
function maybeWelcome(menu: Menu, cfg: Config | undefined): void {
  if (cfg === undefined) return;
  const flag = join(cfg.dataDir, WELCOMED_FILE);
  if (existsSync(flag)) return;
  if (loggedInApps(cfg).size > 0 || existsSync(join(cfg.dataDir, 'checker.db'))) return;
  if (menu.ui.rich) {
    for (const line of box(menu.ui, t(menu, 'welcomeTitle'), [t(menu, 'welcomeBody'), t(menu, 'welcomeLogin'), t(menu, 'welcomeGuide')])) menu.say(line);
  } else {
    menu.say(t(menu, 'welcomeBody'));
    menu.say(`  ${t(menu, 'welcomeLogin')} ${t(menu, 'welcomeGuide')}`);
  }
  try {
    mkdirSync(cfg.dataDir, { recursive: true, mode: 0o700 });
    writePrivateFileAtomic(flag, '{"welcomed":true}\n');
  } catch {
    // Nothing is recorded: the welcome shows again on the next first-run start.
  }
}

/**
 * Interactive main menu. Resolves with the process exit code (0) when the user quits or the input
 * ends (Ctrl+C / Ctrl+D). Every action runs a normal CLI command that takes and releases its own
 * lifecycle registration and run lock; the menu holds none between actions. The language comes from
 * `--lang`, then `PHONE_APP_CHECKER_LANG`, then the saved choice, then English.
 */
export async function runMenu(host: MenuHost): Promise<number> {
  const lang = resolveLang({ flag: host.langFlag, env: host.env, stored: host.readLanguage?.() });
  // The theme comes from --theme, then the config, then auto; a broken config only means the default.
  let cfg: Config | undefined;
  try {
    cfg = host.loadConfig();
  } catch {
    // The banner's accounts strip and the welcome are the only users; both just stay absent.
  }
  const themeMode: ThemeMode = host.themeFlag ?? cfg?.theme ?? 'auto';
  const menu: Menu = {
    host,
    // Every line goes through wrap(): the plain tier wraps at the window like the rich one (r3 §3.6 item 1).
    say: (text = '') => void host.io.output.write(`${wrap(text, menu.ui.columns - 1).join('\n')}\n`),
    lang,
    ui: createUi(host.io.output as typeof host.io.output & UiStream, host.env, resolveTheme(themeMode, host.env)),
    themeMode,
    themeOverride: host.themeFlag !== undefined,
  };
  maybeWelcome(menu, cfg);
  try {
    for (;;) {
      const choice = await readChoice(menu);
      switch (choice) {
        case '1':
          await checkCsv(menu);
          break;
        case '2':
          await loginApp(menu);
          break;
        case '3':
          await showAccounts(menu);
          break;
        case '4':
          await viewReport(menu);
          break;
        case '5':
          await showHistory(menu);
          break;
        case '6':
          await showGuide(menu);
          break;
        case '7':
          await showSettings(menu);
          break;
        case 'l':
        case 'L':
          await chooseLanguage(menu);
          break;
        case '0':
          menu.say(t(menu, 'goodbye'));
          return 0;
        case '':
          break;
        default:
          menu.say(t(menu, 'menuInvalid', { choice: shown(choice) }));
      }
    }
  } catch (error) {
    if (!(error instanceof PromptCancelled)) throw error;
    menu.say();
    menu.say(t(menu, 'goodbye'));
    return 0;
  }
}
