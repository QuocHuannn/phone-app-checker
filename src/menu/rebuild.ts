import { numbersToCheck } from '../csv.ts';
import { appsWithResults } from '../report.ts';
import { APPS, type App } from '../types.ts';
import { closeRun } from './closing.ts';
import { configOrReport, recentsFor, t, type MenuContext } from './context.ts';
import { loggedInApps } from './data.ts';
import { pickCsvAndPreview } from './input.ts';
import { back, type Nav } from './nav.ts';
import { askReportPath } from './output.ts';
import { runRebuild } from './run.ts';

/** "4 Rebuild the latest report" from the saved answers, without checking anything. */
export async function rebuildScreen(menu: MenuContext): Promise<Nav> {
  const { host, say } = menu;
  const cfg = configOrReport(menu);
  if (cfg === undefined) return back;
  say(t(menu, 'reportIntro'));
  const input = await pickCsvAndPreview(menu, cfg, menu.lastCsv);
  if (input === undefined) return back;
  const target = await askReportPath(menu, cfg, input);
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
  await closeRun(menu, target.out, result, false);
  return back;
}
