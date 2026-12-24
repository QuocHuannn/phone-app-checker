import { accessSync, constants, statSync, type Stats } from 'node:fs';
import { basename, dirname, posix, sep, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Config } from '../config.ts';
import { formatConsentYes } from '../consent.ts';
import type { ParsedInput } from '../csv.ts';
import { translator } from '../i18n/index.ts';
import type { RecentEntry } from '../recent.ts';
import { formatLocalTime, truncatePath } from '../ui.ts';
import { onSheet, pickPhoneColumn, pickUnclear, readSettled } from './columns.ts';
import { recentsFor, shown, t, type MenuContext } from './context.ts';
import { readInput, type InputChoice } from './data.ts';
import { askText, confirm } from './prompts.ts';
import { showPanel, type Panel } from './widgets.ts';

/** A phone list the user has chosen: the file, how to read it, and what was read. */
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

/** Why `path` cannot be used as the phone list, or `undefined` when it is a readable regular file. */
export function inputProblem(menu: MenuContext, path: string): string | undefined {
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

/** A folder as people know it, with `~` for their own, cut from the left to `max` columns. */
export function shownFolder(menu: MenuContext, folder: string, max: number): string {
  const { homeDir } = menu.host;
  const short = folder === homeDir || folder.startsWith(`${homeDir}${sep}`) ? `~${folder.slice(homeDir.length)}` : folder;
  return truncatePath(shown(short), max, menu.ui.icons.ellipsis);
}

/** Widest a folder is shown beside a recent file. */
const FOLDER_MAX = 32;

type FileChoice = { kind: 'recent'; path: string } | { kind: 'typed'; text: string } | { kind: 'type' } | { kind: 'clear' };

/** The files used before and the other ways to name one; `problem`: why the last answer could not be used. */
function filePanel(menu: MenuContext, entries: readonly (RecentEntry & { exists: boolean })[], purpose: string | undefined, problem: string | undefined): Panel<FileChoice> {
  const { ui } = menu;
  return {
    title: t(menu, 'listTitle'),
    body: [...(problem === undefined ? [] : [{ text: `${ui.icons.warn} ${problem}`, paint: ui.yellow }]), ...(purpose === undefined ? [] : [purpose]), t(menu, 'listDrop')],
    rows: entries.map(({ path, at, exists }, index) => ({
      value: { kind: 'recent', path },
      key: String(index + 1),
      cells: [shown(basename(path)), exists ? recentWhen(menu, at) : t(menu, 'recentMissing'), shownFolder(menu, dirname(path), FOLDER_MAX)],
      ...(exists ? {} : { off: t(menu, 'fileNotFound', { path: shown(path) }) }),
    })),
    actions: [
      { value: { kind: 'type' }, label: t(menu, 'listType'), key: 't' },
      { value: { kind: 'clear' }, label: t(menu, 'recentClear'), key: 'c' },
    ],
  };
}

/**
 * Ask for the phone list: one of the last files used, a file dropped on the window, or a path that is typed. Asks again
 * until it is a readable file. `purpose`: what will be done with it. `fallback`: what Enter alone means where there is no
 * list of files. `undefined`: back.
 */
export async function pickFile(menu: MenuContext, cfg: Config, { fallback, purpose, problem }: { fallback?: string | undefined; purpose?: string | undefined; problem?: string | undefined } = {}): Promise<string | undefined> {
  const { homeDir, cwd } = menu.host;
  const recents = recentsFor(menu, cfg);
  let trouble = problem;
  if (purpose !== undefined && (recents?.listWithMissing() ?? []).length === 0) menu.say(purpose);
  for (;;) {
    const entries = recents?.listWithMissing() ?? [];
    let text: string | undefined;
    if (entries.length > 0) {
      const panel = filePanel(menu, entries, purpose, trouble);
      const first = panel.rows?.find(({ off }) => off === undefined)?.value;
      const answer = (await showPanel<FileChoice>(menu, panel, { ...(first === undefined ? {} : { focus: first }), fromText: (dropped) => ({ kind: 'typed', text: dropped }) }))?.value;
      if (answer === undefined) return undefined;
      if (answer.kind === 'clear') {
        if ((await confirm(menu, t(menu, 'recentConfirm'), false)) === true) {
          recents?.disable();
          menu.say(t(menu, 'recentCleared'));
        }
        trouble = undefined;
        continue;
      }
      if (answer.kind === 'recent') text = answer.path;
      if (answer.kind === 'typed') text = normalizeDroppedPath(answer.text, homeDir, cwd);
    } else {
      menu.say(trouble === undefined ? t(menu, 'listIntro') : `${menu.ui.yellow(menu.ui.icons.warn)} ${trouble}`);
    }
    if (text === undefined) {
      const typed = await askText(menu, { question: t(menu, 'listAsk'), ...(fallback === undefined ? {} : { fallback }) });
      if (typed === undefined) {
        if (entries.length > 0) continue;
        return undefined;
      }
      text = typed === fallback ? fallback : normalizeDroppedPath(typed, homeDir, cwd);
    }
    if (text === undefined) continue;
    trouble = inputProblem(menu, text);
    if (trouble === undefined) return text;
  }
}

/**
 * Let the user choose a phone list for something else than a check: the file, and its sheet and phone column where only a
 * person can tell. `first`: the list to begin with, asked for only if it cannot be used. `purpose` and `fallback` as for
 * `pickFile`. `undefined`: back.
 */
export async function pickList(menu: MenuContext, cfg: Config, { first, fallback, purpose }: { first?: InputChoice | undefined; fallback?: string | undefined; purpose?: string } = {}): Promise<ChosenInput | undefined> {
  let problem = first === undefined ? undefined : inputProblem(menu, first.path);
  let given = problem === undefined ? first : undefined;
  for (;;) {
    let start = given;
    if (start === undefined) {
      const path = await pickFile(menu, cfg, { fallback, purpose, problem });
      if (path === undefined) return undefined;
      start = { path };
    }
    given = undefined;
    const read = (from: InputChoice) => readSettled(menu, from, (choice) => readInput(choice, cfg), (parsed) => parsed);
    let settled = await read(start);
    if ('choice' in settled && settled.choice.column === undefined && (settled.result.otherPhoneColumns.length > 0 || settled.result.someoneElse)) {
      // There is no plan to look at here, where another column could be taken, so the guess is shown for a yes.
      const { choice, result } = settled;
      const confirmed = await pickPhoneColumn(menu, onSheet(choice, result.sheet), { reason: t(menu, 'columnConfirm'), input: result });
      settled = confirmed === undefined ? {} : await read(confirmed);
    }
    if ('choice' in settled && settled.result.consent !== undefined && settled.result.consent.unclear.length > 0) {
      // What the user took for a yes then is not remembered.
      const accepted = await pickUnclear(menu, settled.result.consent, []);
      if (accepted !== undefined) settled = await read({ ...settled.choice, consentYes: formatConsentYes(accepted.map(({ text }) => text)) });
    }
    if ('choice' in settled) return { ...settled.choice, parsed: settled.result };
    problem = settled.problem;
  }
}
