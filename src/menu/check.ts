import { basename, dirname, extname } from 'node:path';
import type { Config } from '../config.ts';
import { translator } from '../i18n/index.ts';
import { inputState } from '../job.ts';
import { isWorkbookPath } from '../report.ts';
import type { App } from '../types.ts';
import { closeRun } from './closing.ts';
import { configOrReport, recentsFor, shown, t, type MenuContext } from './context.ts';
import { loggedInApps, type CheckPlan } from './data.ts';
import { shownFolder } from './input.ts';
import { change, isChanged, knownOf, listName, planned, withList, type Draft } from './list-plan.ts';
import { showNoAccounts } from './lookup.ts';
import { back, go, replace, type Nav, type ScreenParams } from './nav.ts';
import { choosePlace, confirmPlace, placeProblem, type Place } from './output.ts';
import { appsPanel, morePanel, planPanel, type PlanView } from './plan.ts';
import { runCheck } from './run.ts';
import { pickMany, showPanel } from './widgets.ts';

/** What a plan is made for: the apps with an account, and those of them that are turned off. */
interface Apps {
  available: readonly App[];
  off: ReadonlySet<App>;
}

/** Widest a folder is shown in the plan. */
const FOLDER_MAX = 40;

/** The parts of a plan screen that every one of them has. */
export function viewOf(menu: MenuContext, draft: Draft, plan: CheckPlan, { available, off }: Apps): PlanView {
  const { path } = plan.target;
  const usable = plan.apps.filter(({ accounts }) => accounts > 0).map(({ app }) => app);
  const folder = dirname(path);
  return {
    plan,
    ticked: (draft.ticked ?? available.filter((app) => !off.has(app))).filter((app) => usable.includes(app)),
    off,
    listName: listName(draft.choice.path),
    resultName: folder === dirname(draft.choice.path) ? shown(basename(path)) : `${shownFolder(menu, folder, FOLDER_MAX)}/${shown(basename(path))}`,
    force: draft.place?.force === true,
    placeProblem: plan.target.state === 'blocked' ? placeProblem(menu, plan.target) : undefined,
    job: draft.job,
    notice: draft.notice,
  };
}

/** Remember the list for the next time a file is asked for. */
export function rememberList(menu: MenuContext, cfg: Config, path: string): void {
  menu.lastCsv = path;
  recentsFor(menu, cfg)?.add(path);
}

async function start(menu: MenuContext, cfg: Config, draft: Draft, plan: CheckPlan, { target, force }: Place, apps: readonly App[], wait: boolean, replaced: string | undefined): Promise<Nav> {
  const { choice, job } = draft;
  rememberList(menu, cfg, choice.path);
  // The dashboard of a terminal that has one names the apps and the way to stop itself.
  if (!menu.ui.rich) menu.say(t(menu, 'checkStarting', { apps: apps.join(', ') }));
  // With other apps it is another job: under the old name, what is left to do on the old ones would be forgotten.
  const isSameJob = job !== undefined && job.apps.length === apps.length && job.apps.every((app) => apps.includes(app));
  // This check takes the place of the one whose list was gone.
  if (replaced !== undefined && !isSameJob) menu.data.dropJob(replaced);
  const result = await runCheck(menu, { input: choice, apps, out: target.path, force, wait, ...(isSameJob ? { resume: job.id } : {}) });
  return closeRun(menu, target.path, result, true, { known: knownOf(draft), parsed: plan.input });
}

/** The plan of one list until it is started; `problem`: the list cannot be used, and why unless the user went back. */
async function planList(menu: MenuContext, cfg: Config, apps: Apps, first: Draft, replaced: string | undefined): Promise<Nav | { problem?: string }> {
  const tr = translator(menu.lang);
  let draft = first;
  for (;;) {
    const ready = await planned(menu, draft, apps.available);
    if (!('plan' in ready)) return ready;
    ({ draft } = ready);
    let { plan } = ready;
    if (plan.workbookProblem !== undefined && isWorkbookPath(plan.target.path)) {
      draft = { ...draft, place: { out: `${plan.target.path.slice(0, -extname(plan.target.path).length)}.csv`, force: false } };
      continue;
    }

    // Until something about the list changes, the plan holds: other apps and another place need no new reading.
    const { choice } = draft;
    while (draft.choice === choice) {
      const input = { ...choice, parsed: plan.input };
      const view = viewOf(menu, draft, plan, apps);
      const panel = planPanel(view, menu.ui, tr);
      // Enter alone never starts something that waits for days, not even when starting for today is off.
      const focus = panel.actions?.some(({ value }) => value === 'wait') === true ? { focus: 'start' as const } : {};
      let action = (await showPanel(menu, panel, { ...focus, unhurried: true }))?.value;
      draft = { ...draft, notice: undefined };
      if (action === undefined) return {};
      if (action === 'more') {
        action = (await showPanel(menu, morePanel(view, menu.ui, tr)))?.value;
        if (action === undefined) continue;
      }
      if (action === 'start' || action === 'wait') {
        const agreed = view.force ? { target: plan.target, force: true } : await confirmPlace(menu, input, plan.target);
        if (agreed === undefined) continue;
        if (!isChanged(choice.path, plan.source)) return start(menu, cfg, draft, plan, agreed, view.ticked, action === 'wait', replaced);
        // Somebody saved it while the plan was on the screen: the columns may stand elsewhere, and the numbers are others.
        draft = { ...draft, choice: { ...choice }, notice: t(menu, 'planListChanged') };
      } else if (action === 'login') {
        return replace(go('login', { then: go('check', { ...(draft.job === undefined ? {} : { job: draft.job }), list: knownOf(draft) }) }));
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
  const known = list ?? job;
  return withList(
    menu,
    cfg,
    {
      known,
      ...(job === undefined ? {} : { gone: t(menu, 'planJobGone', { name: listName(job.input.path) }), giveUp: { label: t(menu, 'jobGiveUp'), act: () => menu.data.dropJob(job.id) } }),
    },
    (draft) => {
      if (job === undefined) return planList(menu, cfg, apps, draft, undefined);
      const { choice, source } = draft;
      const { path } = choice;
      const replaced = path === job.input.path ? undefined : job.id;
      if (source === undefined) {
        // Checked on its own under this name: what was said then counts, not what was said for the job. A consent column that
        // only the job had is asked for again.
        const isConsentLost = job.input.consentColumn !== undefined && menu.data.lastList(path)?.source?.consentColumn === undefined;
        return planList(menu, cfg, apps, { ...draft, ticked: job.apps, ...(isConsentLost ? { askConsent: t(menu, 'agreeAgain') } : {}) }, replaced);
      }
      // A file that was only moved is still the list of this job; anything else is checked anew, with what was said about it.
      const isIts = path === job.input.path || inputState({ csv: path, input: source }) === 'same';
      // That no column tells who agreed was said about the list as it was.
      const isConsentSettled = draft.isConsentSettled || !isChanged(path, source);
      return planList(menu, cfg, apps, { ...draft, ticked: job.apps, isConsentSettled, ...(isIts ? { job } : {}) }, replaced);
    },
  );
}
