import { mkdirSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { proposeResult, resultName, type TargetFacts } from '../result-target.ts';
import { safeStat } from '../safe-stat.ts';
import { shown, t, type MenuContext } from './context.ts';
import { normalizeDroppedPath, type ChosenInput } from './input.ts';
import { askText, confirm } from './prompts.ts';
import { showPanel, type Panel } from './widgets.ts';

/** Where a result goes, as the user agreed to it. */
export interface Place {
  target: TargetFacts;
  /** Replace the file that is there although it is no earlier result of this list. */
  force: boolean;
}

/** Why no result can be saved at a `blocked` target. */
export function placeProblem(menu: MenuContext, { path, problem }: TargetFacts): string {
  const folder = shown(dirname(path));
  if (problem === 'input') return t(menu, 'reportIsInput');
  if (problem === 'data') return t(menu, 'reportInDataFolder');
  if (problem === 'program') return t(menu, 'reportInProgramFolder');
  if (problem === 'bad_name') return t(menu, 'errFileName');
  if (problem === 'no_folder') return t(menu, 'placeNoFolder', { path: folder });
  if (problem === 'read_only_folder') return t(menu, 'reportFolderReadOnly', { path: folder });
  return t(menu, 'reportPathUnusable', { path: shown(path) });
}

/** Offer to create the folder of `path`; false when there still is none. */
async function createFolder(menu: MenuContext, path: string): Promise<boolean> {
  const folder = dirname(path);
  if ((await confirm(menu, t(menu, 'reportFolderMissing', { path: shown(folder) }), true)) !== true) return false;
  try {
    mkdirSync(folder, { recursive: true });
    return true;
  } catch {
    menu.say(t(menu, 'reportFolderFailed', { path: shown(folder) }));
    return false;
  }
}

/** Ask for the file of the result until one can be written there; Enter alone means `fallback`. `undefined`: back. */
async function typeTarget(menu: MenuContext, input: ChosenInput, fallback: string): Promise<TargetFacts | undefined> {
  for (;;) {
    const typed = await askText(menu, { question: t(menu, 'placeAsk'), fallback });
    if (typed === undefined) return undefined;
    let out = fallback;
    if (typed !== fallback) {
      // A name without a folder means the folder on offer: the one the program was started in says nothing to the user.
      out = normalizeDroppedPath(typed, menu.host.homeDir, dirname(fallback)) ?? fallback;
      if (safeStat(out)?.isDirectory() === true) out = join(out, resultName(input.path, menu.lang));
      else if (!['.xlsx', '.csv'].includes(extname(out).toLowerCase())) out = `${out}.xlsx`;
    }
    let target = await menu.data.target(out, input, input.parsed);
    if (target.problem === 'no_folder') {
      if (!(await createFolder(menu, out))) continue;
      target = await menu.data.target(out, input, input.parsed);
    }
    if (target.state !== 'blocked') return target;
    menu.say(`${menu.ui.yellow(menu.ui.icons.warn)} ${placeProblem(menu, target)}`);
  }
}

type PlaceAnswer = 'closed' | 'free' | 'replace' | 'other';

/** What stands in the way at `target`, with the answer that loses nothing first. */
export function placePanel(menu: MenuContext, target: TargetFacts): Panel<PlaceAnswer> {
  const name = shown(basename(target.path));
  const free = { value: 'free' as const, label: t(menu, 'placeFree', { name: shown(basename(target.free)) }) };
  const other = { value: 'other' as const, label: t(menu, 'placeOther') };
  const panel = { title: t(menu, 'placeTitle'), tone: 'warn' as const };
  if (target.isOpen) return { ...panel, body: [t(menu, 'placeOpen', { name })], actions: [{ value: 'closed', label: t(menu, 'placeClosed') }, free, other] };
  const why = target.state === 'edited' ? 'placeEdited' : target.state === 'other_list' ? 'placeOtherList' : 'placeForeign';
  return { ...panel, body: [t(menu, why, { name })], actions: [free, other, { value: 'replace', label: t(menu, 'placeReplace') }] };
}

/**
 * Ask what `target` needs to be asked: nothing for a new file or an earlier result of this list, unless it is open in
 * another program. `undefined`: the user goes back.
 */
export async function confirmPlace(menu: MenuContext, input: ChosenInput, target: TargetFacts): Promise<Place | undefined> {
  let at = target;
  for (;;) {
    if (!at.isOpen && (at.state === 'new' || at.state === 'update')) return { target: at, force: false };
    const answer = (await showPanel(menu, placePanel(menu, at)))?.value;
    if (answer === undefined) return undefined;
    if (answer === 'other') {
      const typed = await typeTarget(menu, input, at.free);
      if (typed !== undefined) at = typed;
    } else if (answer === 'replace') {
      if ((await confirm(menu, t(menu, 'placeReplaceAsk', { name: shown(basename(at.path)) }), false)) === true) return { target: at, force: true };
    } else at = await menu.data.target(answer === 'free' ? at.free : at.path, input, input.parsed);
  }
}

/** Ask where the result goes, with `fallback` on offer, and settle what stands there already. `undefined`: back. */
export async function choosePlace(menu: MenuContext, input: ChosenInput, fallback: string): Promise<Place | undefined> {
  const target = await typeTarget(menu, input, fallback);
  return target === undefined ? undefined : confirmPlace(menu, input, target);
}

/** `choosePlace` for a result that is made without a plan, as the options of its command. */
export async function askReportPath(menu: MenuContext, input: ChosenInput): Promise<{ out: string; force: boolean } | undefined> {
  const place = await choosePlace(menu, input, proposeResult(input.path, menu.lang, menu.host.cwd));
  return place === undefined ? undefined : { out: place.target.path, force: place.force };
}
