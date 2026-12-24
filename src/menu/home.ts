import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Config } from '../config.ts';
import { LANGUAGE_LABEL, LANGUAGE_NAMES, translate, translator, type Lang } from '../i18n/index.ts';
import { writePrivateFileAtomic } from '../private-file.ts';
import { canSelect, selectMenu, type SelectItem } from '../select.ts';
import { APPS, terminalSafe, type App } from '../types.ts';
import { box, formatLocalTime, strip, type BoxLine, type Ui } from '../ui.ts';
import { errorText, shown, t, type MenuContext } from './context.ts';
import { loggedInApps, type AccountView } from './data.ts';
import { go, quit, type Nav } from './nav.ts';
import { askLine } from './prompts.ts';

const APP_TITLE = 'Phone App Checker';

/** The welcome flag file inside the data directory (mode 600); its existence means the box was shown once. */
const WELCOMED_FILE = 'welcomed.json';

/** What the home screen says above the rows; without accounts the configuration cannot be used, and `problem` says why. */
interface HomeState {
  accounts?: AccountView[];
  problem: string[];
}

/**
 * First-run welcome: shown once, when no account is logged in and no check has run (no results database
 * yet), then a private flag file is written to the data directory so it never shows again. A broken
 * config or an unwritable data directory only means the box may appear again next time.
 */
export function maybeWelcome(menu: MenuContext, cfg: Config | undefined): void {
  if (cfg === undefined) return;
  const flag = join(cfg.dataDir, WELCOMED_FILE);
  if (existsSync(flag)) return;
  if (loggedInApps(cfg).size > 0 || existsSync(join(cfg.dataDir, 'checker.db'))) return;
  if (menu.ui.rich) {
    for (const line of box(menu.ui, t(menu, 'welcomeTitle'), [t(menu, 'welcomeBody'), t(menu, 'welcomeLogin'), t(menu, 'welcomeGuide')])) menu.say(line);
  } else {
    menu.say(t(menu, 'welcomeBody'));
    menu.say(`  ${t(menu, 'welcomeLogin')} ${t(menu, 'welcomeGuide')}`);
  }
  try {
    mkdirSync(cfg.dataDir, { recursive: true, mode: 0o700 });
    writePrivateFileAtomic(flag, '{"welcomed":true}\n');
  } catch {
    // Nothing is recorded: the welcome shows again on the next first-run start.
  }
}

/**
 * One entry per app, icon + word: `✔ whatsapp 1 account`, `◷ telegram resting until 16:32`, `✖ zalo disabled`,
 * `○ line none`. An app with some accounts ready counts those and names the rest: `✔ telegram 1 account (1 resting)`.
 */
function statusStrip(ui: Ui, lang: Lang, accounts: readonly AccountView[], now: number): string[] {
  const entry = (app: App): string => {
    const own = accounts.filter((account) => account.app === app && account.state !== 'no_session');
    if (own.length === 0) return `${ui.icons.empty} ${app} ${translate(lang, 'accountsNone')}`;
    const ready = own.filter((account) => account.state === 'ready').length;
    const disabled = own.filter((account) => account.state === 'disabled').length;
    const restingUntil = own.flatMap(({ restEndsAt }) => (restEndsAt === undefined ? [] : [restEndsAt]));
    const others: string[] = [];
    if (ready > 0 && restingUntil.length > 0) others.push(translate(lang, 'homeRestingCount', { count: restingUntil.length }));
    if (disabled > 0 && disabled < own.length) others.push(translate(lang, 'homeDisabledCount', { count: disabled }));
    const more = others.length === 0 ? '' : ` (${others.join(', ')})`;
    if (ready > 0) return `${ui.icons.ready} ${app} ${translate(lang, 'accountsWord', { count: ready })}${more}`;
    if (restingUntil.length === 0) return `${ui.icons.fail} ${app} ${translate(lang, 'dashDisabled')}`;
    const clock = formatLocalTime(Math.min(...restingUntil), translator(lang), now);
    return `${ui.icons.waiting} ${app} ${translate(lang, 'progressRestingUntil', { clock })}${more}`;
  };
  return strip(ui, APPS.map(entry));
}

/** The header banner of the main menu: app name and version, then the accounts, or `problem` when the config cannot be used. */
function banner(ui: Ui, lang: Lang, version: string, home: HomeState, now: number): string[] {
  const body: (string | BoxLine)[] = home.problem.map((text) => ({ text, paint: ui.red }));
  if (home.accounts !== undefined) {
    body.push({ text: translate(lang, 'bannerAccounts'), paint: ui.dim }, ...statusStrip(ui, lang, home.accounts, now));
  }
  return box(ui, `${APP_TITLE} ${terminalSafe(version, 40)}`, body, home.problem.length > 0 ? 'error' : 'info');
}

/** The persistent hint line under the main menu's arrow-key list: the row keys (1-7, L, 0) are named too. */
function menuHint(menu: MenuContext): string {
  return `${t(menu, 'keyHintNavigate')} · ${t(menu, 'keyHintSelect')} · ${t(menu, 'keyHintQuit')} · 1-7, L, 0`;
}

/** The numbered entries of the main menu (plain terminals and rich terminals without raw mode). */
function showMenuRows(menu: MenuContext): void {
  menu.say(`  1. ${t(menu, 'menuCheck')}`);
  menu.say(`  2. ${t(menu, 'menuLogin')}`);
  menu.say(`  3. ${t(menu, 'menuAccounts')}`);
  menu.say(`  4. ${t(menu, 'menuReport')}`);
  menu.say(`  5. ${t(menu, 'menuHistory')}`);
  menu.say(`  6. ${t(menu, 'menuGuide')}`);
  menu.say(`  7. ${t(menu, 'menuSettings')}`);
  // Not translated on purpose: it must stay findable whatever language the menu is stuck in.
  menu.say(`  L. ${LANGUAGE_LABEL}: ${LANGUAGE_NAMES[menu.lang]}`);
  menu.say(`  0. ${t(menu, 'menuQuit')}`);
}

/** What the home screen says above the rows: the accounts, or why the configuration cannot be used and how to mend it. */
function homeState(menu: MenuContext): HomeState {
  try {
    return { accounts: menu.data.accountViews(), problem: [] };
  } catch (error) {
    const reason = errorText(menu, error);
    return { problem: [t(menu, 'homeConfigProblem', { reason }), t(menu, 'configFixHint', { file: shown(menu.host.configFile()) })] };
  }
}

/** The plain-tier menu: title line, the accounts status (same facts as the banner strip), the numbered rows. */
function showMenu(menu: MenuContext): void {
  menu.say();
  menu.say(`=== ${APP_TITLE} ${menu.host.version} ===`);
  const { accounts, problem } = homeState(menu);
  for (const line of problem) menu.say(line);
  if (accounts !== undefined) {
    menu.say(`${t(menu, 'bannerAccounts')} ${statusStrip(menu.ui, menu.lang, accounts, menu.now()).join(' · ')}`);
  }
  showMenuRows(menu);
}

/** The main menu as an arrow-key list: each row has the key that picks it at once (1-7, L, 0). */
function menuItems(menu: MenuContext): SelectItem<string>[] {
  const row = (value: string, key: string, label: string): SelectItem<string> => ({ value, key, label });
  return [
    row('1', '1', t(menu, 'menuCheck')),
    row('2', '2', t(menu, 'menuLogin')),
    row('3', '3', t(menu, 'menuAccounts')),
    row('4', '4', t(menu, 'menuReport')),
    row('5', '5', t(menu, 'menuHistory')),
    row('6', '6', t(menu, 'menuGuide')),
    row('7', '7', t(menu, 'menuSettings')),
    // Not translated on purpose: it must stay findable whatever language the menu is stuck in.
    row('l', 'L', `${LANGUAGE_LABEL}: ${LANGUAGE_NAMES[menu.lang]}`),
    row('0', '0', t(menu, 'menuQuit')),
  ];
}

/**
 * One main-menu choice, as the key of its row. A rich terminal shows the banner (name, version, which
 * apps have accounts) and an arrow-key list (q / Esc / b quit) — dropped for a plain status strip under 20 rows and for
 * the numbered list under 12; anything else gets the numbered list and prompt.
 */
async function readChoice(menu: MenuContext): Promise<string> {
  const { host, ui } = menu;
  if (ui.rich) {
    menu.say();
    const home = homeState(menu);
    if (ui.rows >= 20) {
      for (const line of banner(ui, menu.lang, host.version, home, menu.now())) menu.say(line);
    } else {
      for (const line of home.problem) menu.say(line);
      if (home.accounts !== undefined) for (const line of statusStrip(ui, menu.lang, home.accounts, menu.now())) menu.say(`  ${line}`);
    }
    if (canSelect(host.io, ui) && ui.rows >= 12) {
      const result = await selectMenu(host.io, ui, { items: menuItems(menu), hint: menuHint(menu) });
      return result.picked ? result.value : '0';
    }
    showMenuRows(menu);
  } else {
    showMenu(menu);
  }
  // There is nothing behind the main menu, so going back from it only shows it again.
  return (await askLine(menu, t(menu, 'menuPrompt'))) ?? '';
}

/** The main menu: asks until a row is chosen. */
export async function homeScreen(menu: MenuContext): Promise<Nav> {
  for (;;) {
    const choice = await readChoice(menu);
    switch (choice.toLowerCase()) {
      case '1':
        return go('check');
      case '2':
        return go('login', {});
      case '3':
        return go('accounts');
      case '4':
        return go('rebuild');
      case '5':
        return go('history');
      case '6':
        return go('guide');
      case '7':
        return go('settings');
      case 'l':
        return go('language');
      case '0':
        return quit;
      case '':
        break;
      default:
        menu.say(t(menu, 'menuInvalid', { choice: shown(choice) }));
    }
  }
}
