import { numbersToCheck } from '../csv.ts';
import { appsWithResults } from '../report.ts';
import { APPS, type App } from '../types.ts';
import { closeRun } from './closing.ts';
import { configOrReport, recentsFor, t, type MenuContext } from './context.ts';
import { loggedInApps } from './data.ts';
import { pickList } from './input.ts';
import { back, type Nav, type ScreenParams } from './nav.ts';
import { askReportPath } from './output.ts';
import { runRebuild } from './run.ts';

/** Make the result file of a list again from the saved answers, without asking any app. */
export async function rebuildScreen(menu: MenuContext, params: ScreenParams['rebuild']): Promise<Nav> {
  const { host } = menu;
  const cfg = configOrReport(menu);
  if (cfg === undefined) return back;
  const input = await pickList(menu, cfg, { first: params?.list, fallback: menu.lastCsv, purpose: t(menu, 'reportIntro') });
  if (input === undefined) return back;
  const target = await askReportPath(menu, input);
  if (target === undefined) return back;
  menu.lastCsv = input.path;
  recentsFor(menu, cfg)?.add(input.path);
  // Saved answers belong in the report whether or not the app still has an account.
  let saved: App[] = [];
  try {
    saved = host.readStore?.(cfg, (store) => appsWithResults(store, numbersToCheck(input.parsed))) ?? [];
  } catch {
    // The command below opens the same database and says what is wrong with it.
  }
  const logged = loggedInApps(cfg);
  const apps = APPS.filter((app) => logged.has(app) || saved.includes(app));
  const result = await runRebuild(menu, { input, apps, ...target });
  return closeRun(menu, target.out, result, false, input);
}
