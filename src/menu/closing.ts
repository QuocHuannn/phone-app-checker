import { translate, type Lang } from '../i18n/index.ts';
import { askVisible } from '../prompt.ts';
import { terminalSafe } from '../types.ts';
import { box, displayWidth, truncatePath, type BoxLine, type Ui } from '../ui.ts';
import { reportCommandResult, shown, t, type CommandResult, type MenuContext } from './context.ts';
import { pauseForMenu } from './prompts.ts';

/** Widest a box is; kept in step with `box` in ui.ts (rules are at most 72 columns, 2 of them the bar). */
const BOX_INNER_MAX = 70;

/** `'path'` made safe to paste after a command in a shell. */
function shellQuote(path: string): string {
  return `'${path.replace(/'/g, `'\\''`)}'`;
}

export interface ReportBoxOptions {
  /** Absolute path of the report (made terminal-safe here). */
  path: string;
  /** Lookups (one number on one app) still without a fresh answer; > 0 turns the box into an INCOMPLETE warning. */
  inconclusive?: number;
  /** Why the lookups are missing and when to go on, one line each; shown under the warning. */
  notes?: readonly string[];
}

/**
 * The closing box of a check: `Report saved to <path>` (a long path is cut from the left), what to do next
 * (Excel / Numbers, `open -R` to reveal it in Finder) and, when the run left work undone, a prominent INCOMPLETE warning.
 * The command is there to be copied, so it only appears when it fits on one line whole; otherwise the whole path does.
 */
export function reportBox(ui: Ui, lang: Lang, options: ReportBoxOptions): string[] {
  const path = terminalSafe(options.path, 1024);
  const inner = Math.max(20, Math.min(ui.columns - 1, BOX_INNER_MAX + 2) - 2);
  const room = (text: string): number => Math.max(8, inner - displayWidth(text));
  const title = translate(lang, 'reportSavedTo', {
    path: truncatePath(path, room(translate(lang, 'reportSavedTo', { path: '' })) - 4, ui.icons.ellipsis),
  });
  const finder = translate(lang, 'finalNextFinder', { command: `open -R ${shellQuote(path)}` });
  const lines: (string | BoxLine)[] = [];
  const incomplete = options.inconclusive ?? 0;
  if (incomplete > 0) {
    const warn = (text: string): BoxLine => ({ text, paint: (part) => ui.red(ui.bold(part)) });
    lines.push(warn(`${ui.icons.warn} ${translate(lang, 'finalIncomplete', { count: incomplete })}`), ...(options.notes ?? []), warn(translate(lang, 'finalIncompleteNext')), '');
  }
  lines.push(translate(lang, 'finalNextOpen'), path === options.path && displayWidth(finder) <= inner ? finder : path);
  return box(ui, title, lines, incomplete > 0 ? 'warn' : 'ok');
}

/** After a check/summary: Enter returns to the menu, `o` reveals the report in Finder. */
export async function pauseOrReveal(menu: MenuContext, path: string): Promise<void> {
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
export async function closeRun(menu: MenuContext, asked: string, result: CommandResult, withHint: boolean): Promise<void> {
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
