import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Config } from '../config.ts';
import { checkReportFolder, checkReportTarget, ReportTargetError } from '../report.ts';
import { proposeResult, resultName } from '../result-target.ts';
import { safeStat } from '../safe-stat.ts';
import { shown, t, type MenuContext } from './context.ts';
import { normalizeDroppedPath, type ChosenInput } from './input.ts';
import { askLine, confirm } from './prompts.ts';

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
 * Ask where the result goes until the answer can be used; `undefined` = the user went back. An earlier result of the same
 * list is updated without a question. Any other existing file is replaced only after a yes (`force`); a no asks for
 * another name, with a free one as the new default, so the file, column and app choices are never lost.
 */
export async function askReportPath(menu: MenuContext, cfg: Config, input: ChosenInput): Promise<{ out: string; force: boolean } | undefined> {
  const { host, say } = menu;
  let fallback = proposeResult(input.path, menu.lang, host.cwd);
  for (;;) {
    const answer = await askLine(menu, t(menu, 'askReportPrompt', { path: shown(fallback) }));
    if (answer === undefined) return undefined;
    let out = normalizeDroppedPath(answer, host.homeDir, host.cwd) ?? fallback;
    if (safeStat(out)?.isDirectory() === true) out = join(out, resultName(input.path, menu.lang));
    if (!(await reportPathUsable(menu, cfg, input.path, out))) continue;
    const { state, free } = await menu.data.target(out, input, input.parsed);
    if (state === 'new' || state === 'update') return { out, force: false };
    if (await confirm(menu, t(menu, state === 'other_list' ? 'reportDiffers' : 'reportExists', { path: shown(out) }), false)) return { out, force: true };
    fallback = free;
    say(t(menu, 'reportPickAnother'));
  }
}
