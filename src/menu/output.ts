import { accessSync, constants, lstatSync, mkdirSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import type { Config } from '../config.ts';
import { openRunHistory, readReportRows } from '../history.ts';
import { askVisible } from '../prompt.ts';
import { checkReportFolder, checkReportTarget, freeSibling, isPriorReport, ReportTargetError } from '../report.ts';
import { safeStat } from '../safe-stat.ts';
import { shown, t, type MenuContext } from './context.ts';
import { normalizeDroppedPath, type ChosenInput } from './input.ts';
import { BACK_CHAR, confirm } from './prompts.ts';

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
function isReportOf(cfg: Config, input: ChosenInput, out: string): boolean {
  if (!isPriorReport(out)) return false;
  const writer = openRunHistory(cfg.dataDir)?.list().find((run) => run.report === out);
  if (writer !== undefined && writer.csv !== input.path) return false;
  if (writer?.column !== undefined && writer.column !== input.parsed.columnNumber) return false;
  const numbers = new Set(input.parsed.entries.map((entry) => entry.phone?.e164));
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
async function reportPathUsable(menu: MenuContext, cfg: Config, csv: string, out: string): Promise<boolean> {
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
export async function askReportPath(menu: MenuContext, cfg: Config, input: ChosenInput): Promise<{ out: string; force: boolean } | undefined> {
  const { host, say } = menu;
  let fallback = defaultReportPath(input.path, host.cwd);
  for (;;) {
    const answer = (await askVisible(t(menu, 'askReportPrompt', { path: shown(fallback) }), host.io)).trim();
    if (BACK_CHAR.test(answer)) return undefined;
    let out = normalizeDroppedPath(answer, host.homeDir, host.cwd) ?? fallback;
    if (safeStat(out)?.isDirectory() === true) out = join(out, reportNameFor(input.path));
    if (!(await reportPathUsable(menu, cfg, input.path, out))) continue;
    // lstat: a link that leads nowhere is still something in the way.
    if (lstatSync(out, { throwIfNoEntry: false }) === undefined || isReportOf(cfg, input, out)) return { out, force: false };
    const question = isPriorReport(out) ? 'reportDiffers' : 'reportExists';
    if (await confirm(menu, t(menu, question, { path: shown(out) }), false)) return { out, force: true };
    fallback = freeSibling(out);
    say(t(menu, 'reportPickAnother'));
  }
}
