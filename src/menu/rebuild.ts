import type { Config } from '../config.ts';
import { numbersToCheck } from '../csv.ts';
import { translator } from '../i18n/index.ts';
import { appsWithResults, isWorkbookPath } from '../report.ts';
import { APPS, type App } from '../types.ts';
import { rememberList, viewOf } from './check.ts';
import { closeRun } from './closing.ts';
import { configOrReport, t, type MenuContext } from './context.ts';
import { loggedInApps, type CheckPlan } from './data.ts';
import { change, isChanged, knownOf, planned, withList, type Draft } from './list-plan.ts';
import { back, type Nav, type ScreenParams } from './nav.ts';
import { choosePlace, confirmPlace, type Place } from './output.ts';
import { rebuildPanel } from './plan.ts';
import { runRebuild } from './run.ts';
import { showPanel } from './widgets.ts';

async function write(menu: MenuContext, cfg: Config, draft: Draft, { input: parsed }: CheckPlan, { target, force }: Place): Promise<Nav> {
  const { choice } = draft;
  rememberList(menu, cfg, choice.path);
  // Saved answers belong in the report whether or not the app still has an account.
  let saved: App[] = [];
  try {
    saved = menu.host.readStore?.(cfg, (store) => appsWithResults(store, numbersToCheck(parsed))) ?? [];
  } catch {
    // The command below opens the same database and says what is wrong with it.
  }
  const logged = loggedInApps(cfg);
  const apps = APPS.filter((app) => logged.has(app) || saved.includes(app));
  const result = await runRebuild(menu, { input: choice, apps, out: target.path, force });
  return closeRun(menu, target.path, result, false, { known: knownOf(draft), parsed });
}

/** What will be written, and from which columns, until the user agrees; `problem`: the list cannot be used. */
async function planResult(menu: MenuContext, cfg: Config, first: Draft): Promise<Nav | { problem?: string }> {
  const tr = translator(menu.lang);
  let draft = first;
  for (;;) {
    const ready = await planned(menu, draft, []);
    if (!('plan' in ready)) return ready;
    ({ draft } = ready);
    let { plan } = ready;
    if (plan.workbookProblem !== undefined && isWorkbookPath(plan.target.path)) {
      draft = { ...draft, place: { out: plan.target.path.replace(/\.[^.]+$/, '.csv'), force: false } };
      continue;
    }
    const { choice } = draft;
    while (draft.choice === choice) {
      const input = { ...choice, parsed: plan.input };
      const view = viewOf(menu, draft, plan, { available: [], off: new Set() });
      const action = (await showPanel(menu, rebuildPanel(view, menu.ui, tr), { unhurried: true }))?.value;
      draft = { ...draft, notice: undefined };
      if (action === undefined) return {};
      if (action === 'start') {
        const agreed = view.force ? { target: plan.target, force: true } : await confirmPlace(menu, input, plan.target);
        if (agreed === undefined) continue;
        if (!isChanged(choice.path, plan.source)) return write(menu, cfg, draft, plan, agreed);
        draft = { ...draft, choice: { ...choice }, notice: t(menu, 'planListChanged') };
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

/** Make the result file of a list again from the saved answers, without asking any app. */
export async function rebuildScreen(menu: MenuContext, params: ScreenParams['rebuild']): Promise<Nav> {
  const cfg = configOrReport(menu);
  if (cfg === undefined) return back;
  return withList(menu, cfg, { known: params?.list, fallback: menu.lastCsv, purpose: t(menu, 'reportIntro') }, (draft) => planResult(menu, cfg, draft));
}
