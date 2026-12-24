import { accessSync, constants, statSync, type Stats } from 'node:fs';
import { basename, dirname, join, posix, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Config } from '../config.ts';
import { describeColumnNumbers, PhoneColumnError, safeLabel, type ParsedInput } from '../csv.ts';
import { translator } from '../i18n/index.ts';
import type { RecentEntry } from '../recent.ts';
import { canSelect, selectMenu, type SelectItem } from '../select.ts';
import { formatLocalTime } from '../ui.ts';
import { errorText, recentsFor, shown, t, type MenuContext } from './context.ts';
import { readInput, type InputChoice } from './data.ts';
import { askLine, backHint, confirm, parseYesNo } from './prompts.ts';

/** Columns the preview lists; a file with more still takes any column's number. */
const SHOWN_COLUMNS = 12;

/** A phone list the user has confirmed: the file, how to read it, and what was read. */
export interface ChosenInput extends InputChoice {
  parsed: ParsedInput;
}

/**
 * Turn what a terminal gives for a dragged-in or pasted file into an absolute path: bracketed-paste
 * markers and surrounding whitespace dropped, one pair of quotes removed, shell backslash escapes
 * (`My\ File\ \(1\).csv`) undone, `file://` URLs decoded, `~` expanded, relative paths resolved
 * against `cwd`. `undefined` for an empty answer. In a Windows path the backslash separates folders and
 * escapes nothing; its terminals put double quotes around a path with blanks, and no path has one in it.
 */
export function normalizeDroppedPath(raw: string, homeDir: string, cwd: string, platform: NodeJS.Platform = process.platform): string | undefined {
  const windows = platform === 'win32';
  const paths = windows ? win32 : posix;
  let text = raw.replace(/\[20[01]~/g, '').trim();
  if (text === '') return undefined;
  const quote = text[0];
  if (text.length >= 2 && (quote === "'" || quote === '"') && text.endsWith(quote)) {
    text = text.slice(1, -1);
    if (quote === '"' && !windows) text = text.replace(/\\(["\\$`])/g, '$1');
  } else if (!windows) {
    text = text.replace(/\\(.)/gs, '$1');
  }
  if (/^file:\/\//i.test(text)) {
    try {
      text = fileURLToPath(text, { windows });
    } catch {
      // Not a valid file URL: leave it, the existence check reports it.
    }
  }
  if (text === '~' || text.startsWith('~/') || (windows && text.startsWith('~\\'))) text = paths.join(homeDir, text.slice(1));
  return paths.resolve(cwd, text);
}

/** Why `path` cannot be used as the input CSV, or `undefined` when it is a readable regular file. */
function inputProblem(menu: MenuContext, path: string): string | undefined {
  let stat: Stats | undefined;
  try {
    stat = statSync(path, { throwIfNoEntry: false });
  } catch (error) {
    // A folder on the way may not be entered; anything else (a pasted text far too long for a path) is no file at all.
    if (['EACCES', 'EPERM'].includes((error as NodeJS.ErrnoException).code ?? '')) return t(menu, 'fileNoPermission', { path: shown(path) });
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

/** "just now / n min ago / n h ago / yesterday / a date" for a recent-file row. */
function recentWhen(menu: MenuContext, at: number): string {
  const age = Date.now() - at;
  if (age < 60_000) return t(menu, 'recentWhenJustNow');
  if (age < 3_600_000) return t(menu, 'recentWhenMinutes', { count: Math.max(1, Math.round(age / 60_000)) });
  if (age < 24 * 3_600_000) return t(menu, 'recentWhenHours', { count: Math.max(1, Math.round(age / 3_600_000)) });
  if (age < 48 * 3_600_000) return t(menu, 'recentWhenYesterday');
  return formatLocalTime(at, translator(menu.lang));
}

/** Ask for the input CSV until it is a readable file; `undefined` = the user went back. */
async function typedCsvPath(menu: MenuContext, fallback: string | undefined): Promise<string | undefined> {
  const { host, say } = menu;
  const hint = fallback === undefined ? t(menu, 'askCsvHintBack') : t(menu, 'askCsvHintDefault', { path: shown(fallback) });
  for (;;) {
    const answer = await askLine(menu, t(menu, 'askCsvPrompt', { hint }));
    if (answer === undefined) return undefined;
    const path = normalizeDroppedPath(answer, host.homeDir, host.cwd) ?? fallback;
    // An empty answer with no default asks again; every prompt tells the user about `b`.
    if (path === undefined) continue;
    const problem = inputProblem(menu, path);
    if (problem === undefined) return path;
    say(problem);
  }
}

/** One remembered CSV as the picker's "N. name — folder · when" row. */
function recentRowText(menu: MenuContext, entry: RecentEntry & { exists: boolean }): string {
  return `${shown(basename(entry.path))} — ${shown(dirname(entry.path))} · ${recentWhen(menu, entry.at)}`;
}

/**
 * Choose the input CSV: the last five files used (when remembering is on and they still exist), then
 * a typed/dragged path. `b` goes back; Enter on the typed question accepts `fallback` when there is one.
 */
async function pickCsvPath(menu: MenuContext, cfg: Config, fallback?: string): Promise<string | undefined> {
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
    const result = await selectMenu(host.io, menu.ui, { title: t(menu, 'pickCsvTitle'), items, hint: backHint(menu), acceptsText: true });
    if (!result.picked) {
      const dropped = result.text === undefined ? undefined : normalizeDroppedPath(result.text, host.homeDir, host.cwd);
      if (dropped === undefined) return undefined;
      const problem = inputProblem(menu, dropped);
      if (problem === undefined) return dropped;
      say(problem);
    } else if (result.value.kind === 'path') {
      return result.value.path;
    } else if (result.value.kind === 'clear') {
      const clear = await confirm(menu, t(menu, 'recentConfirm'), false);
      if (clear === undefined) return pickCsvPath(menu, cfg, fallback);
      if (clear) {
        recents?.disable();
        say(t(menu, 'recentCleared'));
      }
    }
    // "type a path", a dropped file that cannot be used, a cleared list or a refused clear all land on the typed question.
    return typedCsvPath(menu, fallback);
  }
  if (entries.length > 0) {
    say(t(menu, 'pickCsvDrag'));
    entries.forEach((entry, index) => say(`  ${index + 1}. ${recentRowText(menu, entry)}${entry.exists ? '' : ` (${t(menu, 'recentMissing')})`}`));
    say(`  c. ${t(menu, 'recentClear')}`);
    for (;;) {
      const answer = await askLine(menu, t(menu, 'askCsvPrompt', { hint: t(menu, 'pickCsvRecentHint') }));
      if (answer === undefined) return undefined;
      if (answer === 'c') {
        if (await confirm(menu, t(menu, 'recentConfirm'), false)) {
          recents?.disable();
          say(t(menu, 'recentCleared'));
        }
        return typedCsvPath(menu, fallback);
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
  return typedCsvPath(menu, fallback);
}

/** `Columns: 1 name · 2 phone (type a number ...)`: untitled columns and titles that look like data show their number only. */
function columnsLine(menu: MenuContext, titles: readonly string[]): string {
  const list = titles.slice(0, SHOWN_COLUMNS).map((title, index) => `${index + 1} ${safeLabel(title)}`.trimEnd());
  if (titles.length > SHOWN_COLUMNS) list.push(menu.ui.icons.ellipsis);
  return `  ${t(menu, 'previewColumns', { list: list.join(' · ') })}`;
}

/**
 * Show what the chosen file will give the run - rows, usable numbers, unusable examples and the
 * countries found - from the same reader the check command uses (local, no network).
 */
function showPreview(menu: MenuContext, path: string, parsed: ParsedInput, usable: number): void {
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
async function confirmCsv(menu: MenuContext, question: 'previewPrompt' | 'previewPromptNone' | 'previewPromptPick', columns: number): Promise<'use' | 'back' | { column: string }> {
  for (;;) {
    const answer = await askLine(menu, t(menu, question));
    if (answer === undefined) return 'back';
    if (/^\d+$/.test(answer) && Number(answer) >= 1 && Number(answer) <= columns) return { column: String(Number(answer)) };
    const parsed = answer === '' ? true : parseYesNo(answer, menu.lang);
    if (parsed === false) return 'back';
    if (parsed === true && question === 'previewPrompt') return 'use';
    if (parsed === undefined) menu.say(t(menu, 'confirmRetry'));
  }
}

/** Preview `path` and settle its phone column with the user; `undefined` = pick another file. */
async function previewCsv(menu: MenuContext, cfg: Config, path: string): Promise<ChosenInput | undefined> {
  let column: string | undefined;
  for (;;) {
    let parsed: ParsedInput | undefined;
    let titles: readonly string[];
    let undecided = false;
    try {
      parsed = await readInput({ path, column }, cfg);
      titles = parsed.titles;
    } catch (error) {
      undecided = error instanceof PhoneColumnError && error.choices.length > 0;
      if (error instanceof PhoneColumnError && undecided) {
        menu.say(`${menu.ui.icons.warn} ${t(menu, 'previewUndecided', { list: describeColumnNumbers(error.titles, error.choices) })}`);
      } else menu.say(t(menu, 'commandError', { error: errorText(menu, error) }));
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
export async function pickCsvAndPreview(menu: MenuContext, cfg: Config, fallback?: string): Promise<ChosenInput | undefined> {
  for (;;) {
    const path = await pickCsvPath(menu, cfg, fallback);
    if (path === undefined) return undefined;
    const chosen = await previewCsv(menu, cfg, path);
    if (chosen !== undefined) return chosen;
  }
}
