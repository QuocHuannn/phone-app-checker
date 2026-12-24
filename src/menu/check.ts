import type { Config } from '../config.ts';
import { askVisible } from '../prompt.ts';
import { canSelect, selectMany, type SelectItem } from '../select.ts';
import type { App } from '../types.ts';
import { closeRun } from './closing.ts';
import { configOrReport, recentsFor, runCommand, shown, t, type MenuContext } from './context.ts';
import { loggedInApps } from './data.ts';
import { inputArgs, pickCsvAndPreview } from './input.ts';
import { back, go, replace, type Nav } from './nav.ts';
import { askReportPath } from './output.ts';
import { BACK_CHAR, confirm } from './prompts.ts';

/**
 * Pick apps by number or name ("1,3", "telegram zalo") out of `available`; Enter = `preselected`.
 * Returns an error message for input that names nothing usable.
 */
function parseAppSelection(menu: MenuContext, answer: string, available: readonly App[], preselected: readonly App[]): App[] | string {
  const tokens = answer.split(/[\s,;]+/).filter((token) => token !== '');
  if (tokens.length === 0) return [...preselected];
  const picked = new Set<App>();
  for (const token of tokens) {
    const name = token.toLowerCase();
    const app = /^\d+$/.test(token) ? available[Number(token) - 1] : available.find((candidate) => candidate === name);
    if (app === undefined) return t(menu, 'appSelectionUnknown', { token: shown(token) });
    picked.add(app);
  }
  return available.filter((app) => picked.has(app));
}

/**
 * Which logged-in apps the check uses. A checklist on a rich terminal (space ticks, Enter runs),
 * the numbered prompt elsewhere; `b` goes back. `undefined` when the user backs out. Apps turned off in the config are
 * offered but never preselected: pressing Enter must not contact them.
 */
async function chooseApps(menu: MenuContext, cfg: Config, logged: Map<App, string[]>): Promise<App[] | undefined> {
  const available = [...logged.keys()];
  if (available.length === 1) return [...available];
  const enabled = available.filter((app) => cfg.apps[app].enabled);
  const names = (app: App): string => (logged.get(app) ?? []).map(shown).join(', ');
  const off = (app: App): string => (cfg.apps[app].enabled ? '' : ` · ${t(menu, 'appsOff')}`);
  if (canSelect(menu.host.io, menu.ui)) {
    const items: SelectItem<App>[] = available.map((app) => ({
      value: app,
      label: app,
      detail: `${names(app)}${off(app)}`,
    }));
    for (;;) {
      const result = await selectMany(menu.host.io, menu.ui, {
        title: t(menu, 'appsTitle'),
        items,
        checked: enabled,
        hint: t(menu, 'appsHint'),
      });
      if (!result.picked) return undefined;
      if (result.values.length > 0) return result.values;
      menu.say(t(menu, 'appsPickNone'));
    }
  }
  menu.say(t(menu, 'appsLoggedInHeader'));
  available.forEach((app, index) => {
    menu.say(`  ${index + 1}. ${app} (${names(app)})${off(app)}`);
  });
  const question =
    enabled.length === available.length
      ? t(menu, 'appsChoosePrompt')
      : enabled.length === 0
        ? t(menu, 'appsChooseNumbers')
        : t(menu, 'appsChoosePromptOn', { apps: enabled.join(', ') });
  for (;;) {
    const answer = await askVisible(question, menu.host.io);
    if (BACK_CHAR.test(answer.trim())) return undefined;
    const picked = parseAppSelection(menu, answer, available, enabled);
    if (typeof picked === 'string') menu.say(picked);
    else if (picked.length > 0) return picked;
  }
}

/** "1 Check a CSV file": the list, the apps and the report, then the run. Without an account it leads to a login that comes back here. */
export async function checkScreen(menu: MenuContext): Promise<Nav> {
  const { say } = menu;
  const cfg = configOrReport(menu);
  if (cfg === undefined) return back;
  const logged = loggedInApps(cfg);
  if (logged.size === 0) {
    say(t(menu, 'checkNoAccounts'));
    // In place of this screen: whoever gives up the login wants the main menu, not the same question again.
    return (await confirm(menu, t(menu, 'checkLoginNow'), true)) ? replace(go('login', { then: go('check') })) : back;
  }
  const input = await pickCsvAndPreview(menu, cfg);
  if (input === undefined) return back;
  const apps = await chooseApps(menu, cfg, logged);
  if (apps === undefined) return back;
  const target = await askReportPath(menu, cfg, input);
  if (target === undefined) return back;
  menu.lastCsv = input.path;
  recentsFor(menu, cfg)?.add(input.path);

  say(t(menu, 'checkStarting', { apps: apps.join(', ') }));
  const result = await runCommand(menu, ['check', '--out', target.out, ...(target.force ? ['--force'] : []), '--apps', apps.join(','), ...inputArgs(input), '--', input.path]);
  await closeRun(menu, target.out, result, true);
  return back;
}
