import { basename, dirname, extname, sep } from 'node:path';
import type { Config } from '../config.ts';
import { formatConsentYes } from '../consent.ts';
import { translator } from '../i18n/index.ts';
import { syncedFolderOf } from '../paths.ts';
import { IS_WINDOWS } from '../platform.ts';
import { isWorkbookPath } from '../report.ts';
import type { App } from '../types.ts';
import { closeRun } from './closing.ts';
import { onSheet, pickConsentColumn, pickPhoneColumn, pickSheet, pickUnclear, reading, readSettled, type UnclearAnswer } from './columns.ts';
import { configOrReport, errorText, recentsFor, shown, t, type MenuContext } from './context.ts';
import { loggedInApps, type CheckPlan, type InputChoice, type Job } from './data.ts';
import { inputProblem, pickFile, shownFolder, type ChosenInput } from './input.ts';
import { showNoAccounts } from './lookup.ts';
import { back, go, replace, type Nav, type ScreenParams } from './nav.ts';
import { choosePlace, confirmPlace, placeProblem, type Place } from './output.ts';
import { appsPanel, morePanel, planPanel, type PlanAction, type PlanView } from './plan.ts';
import { runCheck } from './run.ts';
import { pickMany, showPanel } from './widgets.ts';

/** What the user has decided about a check so far. */
interface Draft {
  choice: InputChoice;
  /** Absent: the apps that are turned on in the settings. */
  ticked?: readonly App[] | undefined;
  /** Where the user wants the result; absent: the usual place. */
  place?: { out: string; force: boolean } | undefined;
  /** Goes on with this job, as long as nothing of its list is chosen anew. */
  job?: Job | undefined;
  /** Unclear answers that count as a yes. */
  accepted: readonly UnclearAnswer[];
  /** Why the consent column has to be chosen again: one the user had chosen is never dropped without a word. */
  askConsent?: string | undefined;
  /** Go through the unclear answers of the consent column that was just chosen. */
  askUnclear?: boolean | undefined;
  notice?: string | undefined;
}

/** What a plan is made for: the apps with an account, and those of them that are turned off. */
interface Apps {
  available: readonly App[];
  off: ReadonlySet<App>;
}

/** The list read another way: a new check, whose consent column is asked for again when it got lost on the way. */
function reread(menu: MenuContext, draft: Draft, choice: InputChoice): Draft {
  const isConsentLost = draft.choice.consentColumn !== undefined && choice.consentColumn === undefined;
  return { ...draft, choice, job: undefined, notice: undefined, ...(isConsentLost ? { accepted: [], askConsent: t(menu, 'agreeAgain') } : {}) };
}

const withAccepted = (draft: Draft, accepted: readonly UnclearAnswer[]): Draft => ({
  ...draft,
  accepted,
  askUnclear: false,
  choice: { ...draft.choice, consentYes: accepted.length === 0 ? undefined : formatConsentYes(accepted.map(({ text }) => text)) },
});

/**
 * The questions a plan raises that must be settled before it is shown: a column that moved, a consent column to choose
 * again, its unclear answers. The next draft, `undefined` when nothing is open, or `back`.
 */
async function settleQuestions(menu: MenuContext, draft: Draft, plan: CheckPlan): Promise<Draft | 'back' | undefined> {
  const { choice, job } = draft;
  const { input, movedColumn, target, workbookProblem } = plan;
  if (movedColumn === 'phone') {
    const { consentColumn: _column, ...rest } = choice;
    const next = await pickPhoneColumn(menu, rest, { reason: t(menu, 'columnMoved', { title: job?.source.columnTitle ?? '' }) });
    return next === undefined ? 'back' : reread(menu, draft, next);
  }
  const askConsent = movedColumn === 'consent' ? t(menu, 'columnMoved', { title: job?.source.consentTitle ?? '' }) : draft.askConsent;
  if (askConsent !== undefined) {
    const next = await pickConsentColumn(menu, choice, input, askConsent);
    return next === undefined ? 'back' : { ...draft, choice: next, job: undefined, accepted: [], askConsent: undefined, askUnclear: true };
  }
  if (draft.askUnclear === true && input.consent !== undefined && input.consent.unclear.length > 0) {
    return withAccepted(draft, (await pickUnclear(menu, input.consent, draft.accepted)) ?? draft.accepted);
  }
  if (workbookProblem !== undefined && isWorkbookPath(target.path)) {
    return { ...draft, place: { out: `${target.path.slice(0, -extname(target.path).length)}.csv`, force: false } };
  }
  return undefined;
}

/** The changes a choice below the plan leads to; the same draft when the user thinks better of it. */
async function change(menu: MenuContext, action: PlanAction, draft: Draft, plan: CheckPlan): Promise<Draft> {
  const { choice, accepted } = draft;
  const { input } = plan;
  if (action === 'column') {
    const next = await pickPhoneColumn(menu, onSheet(choice, input.sheet), { input });
    return next === undefined ? draft : reread(menu, draft, next);
  }
  if (action === 'consent') {
    const next = await pickConsentColumn(menu, choice, input);
    return next === undefined ? draft : { ...draft, choice: next, job: undefined, accepted: [], askUnclear: true };
  }
  if (action === 'unclear' && input.consent !== undefined) {
    const next = await pickUnclear(menu, input.consent, accepted);
    return next === undefined ? draft : withAccepted(draft, next);
  }
  // The sheet.
  let sheets;
  try {
    sheets = await reading(menu, () => menu.data.sheets(choice.path));
  } catch (error) {
    return { ...draft, notice: errorText(menu, error) };
  }
  if (sheets.length < 2) return { ...draft, notice: t(menu, 'sheetSingle') };
  const next = await pickSheet(menu, choice.path, sheets, input.sheet === undefined ? {} : { current: input.sheet.index });
  return next === undefined || next.sheet === input.sheet?.name ? draft : reread(menu, draft, next);
}

/** Widest a folder is shown in the plan. */
const FOLDER_MAX = 40;

function viewOf(menu: MenuContext, draft: Draft, plan: CheckPlan, { available, off }: Apps): PlanView {
  const { path } = plan.target;
  const usable = plan.apps.filter(({ accounts }) => accounts > 0).map(({ app }) => app);
  const folder = dirname(path);
  return {
    plan,
    ticked: (draft.ticked ?? available.filter((app) => !off.has(app))).filter((app) => usable.includes(app)),
    off,
    listName: shown(basename(draft.choice.path)),
    resultName: folder === dirname(draft.choice.path) ? shown(basename(path)) : `${shownFolder(menu, folder, FOLDER_MAX)}${sep}${shown(basename(path))}`,
    isSynced: IS_WINDOWS && syncedFolderOf(folder) !== undefined,
    force: draft.place?.force === true,
    placeProblem: plan.target.state === 'blocked' ? placeProblem(menu, plan.target) : undefined,
    job: draft.job,
    notice: draft.notice,
  };
}

async function start(menu: MenuContext, cfg: Config, draft: Draft, { parsed }: ChosenInput, { target, force }: Place, apps: readonly App[], wait: boolean): Promise<Nav> {
  const { choice, job } = draft;
  menu.lastCsv = choice.path;
  recentsFor(menu, cfg)?.add(choice.path);
  // The dashboard of a terminal that has one names the apps and the way to stop itself.
  if (!menu.ui.rich) menu.say(t(menu, 'checkStarting', { apps: apps.join(', ') }));
  // With other apps it is another job: under the old name, what is left to do on the old ones would be forgotten.
  const isSameJob = job !== undefined && job.apps.length === apps.length && job.apps.every((app) => apps.includes(app));
  const result = await runCheck(menu, { input: choice, apps, out: target.path, force, wait, ...(isSameJob ? { resume: job.id } : {}) });
  return closeRun(menu, target.path, result, true, { path: choice.path, parsed });
}

/** The plan of one list until it is started; `problem`: the list cannot be used, and why unless the user went back. */
async function planList(menu: MenuContext, cfg: Config, apps: Apps, first: Draft): Promise<Nav | { problem?: string }> {
  const tr = translator(menu.lang);
  let draft = first;
  for (;;) {
    const { job, place } = draft;
    const settled = await readSettled(
      menu,
      draft.choice,
      (choice) => menu.data.plan({ ...choice, apps: apps.available, out: place?.out ?? job?.report, job: choice === draft.choice ? job : undefined }),
      (plan) => plan.input,
    );
    if (!('choice' in settled)) return settled;
    if (settled.choice !== draft.choice) {
      // When the list of a job needs another phone column, its columns have moved: the place of the consent column is no longer known.
      const { consentColumn, ...rest } = settled.choice;
      draft = reread(menu, draft, job === undefined ? settled.choice : rest);
      continue;
    }
    let plan = settled.result;
    const next = await settleQuestions(menu, draft, plan);
    if (next === 'back') return {};
    if (next !== undefined) {
      draft = next;
      continue;
    }

    // Until something about the list changes, the plan holds: other apps and another place need no new reading.
    const { choice } = draft;
    while (draft.choice === choice) {
      const input: ChosenInput = { ...choice, parsed: plan.input };
      const view = viewOf(menu, draft, plan, apps);
      let action = (await showPanel(menu, planPanel(view, menu.ui, tr)))?.value;
      draft = { ...draft, notice: undefined };
      if (action === undefined) return {};
      if (action === 'more') {
        action = (await showPanel(menu, morePanel(view, menu.ui, tr)))?.value;
        if (action === undefined) continue;
      }
      if (action === 'start' || action === 'wait') {
        const agreed = view.force ? { target: plan.target, force: true } : await confirmPlace(menu, input, plan.target);
        if (agreed !== undefined) return start(menu, cfg, draft, input, agreed, view.ticked, action === 'wait');
      } else if (action === 'login') {
        return replace(go('login', { then: go('check', draft.job === undefined ? { list: choice.path } : { job: draft.job }) }));
      } else if (action === 'apps') {
        const ticked = await pickMany(menu, (now) => appsPanel(view, now, menu.ui, tr), { ticked: view.ticked, required: tr('appsPickNone') });
        if (ticked !== undefined) draft = { ...draft, ticked };
      } else if (action === 'place') {
        const chosen = await choosePlace(menu, input, plan.target.path);
        if (chosen !== undefined) {
          plan = { ...plan, target: chosen.target };
          draft = { ...draft, place: { out: chosen.target.path, force: chosen.force } };
        }
      } else draft = await change(menu, action, draft, plan);
    }
  }
}

/**
 * "Check a list": the file, then one plan to look at and change, then the run. Opened with a job it starts at the plan with
 * what was chosen then. Without an account it leads to a login that comes back here.
 */
export async function checkScreen(menu: MenuContext, params: ScreenParams['check']): Promise<Nav> {
  const cfg = configOrReport(menu);
  if (cfg === undefined) return back;
  const available = [...loggedInApps(cfg).keys()];
  if (available.length === 0) return showNoAccounts(menu, t(menu, 'planTitle'), [], go('check', params));
  const apps: Apps = { available, off: new Set(available.filter((app) => !cfg.apps[app].enabled)) };
  const { job, list } = params ?? {};
  const given = job?.input ?? (list === undefined ? undefined : { path: list });
  let problem: string | undefined;
  if (given !== undefined) {
    problem = job?.file === 'missing' ? t(menu, 'planJobGone', { name: shown(basename(given.path)) }) : inputProblem(menu, given.path);
    if (problem === undefined) {
      const ended = await planList(menu, cfg, apps, { choice: given, job, ticked: job?.apps, accepted: [] });
      if ('to' in ended) return ended;
      if (ended.problem === undefined) return back;
      problem = ended.problem;
    }
  }
  for (;;) {
    const path = await pickFile(menu, cfg, { problem });
    if (path === undefined) return back;
    const ended = await planList(menu, cfg, apps, { choice: { path }, accepted: [] });
    if ('to' in ended) return ended;
    problem = ended.problem;
  }
}
