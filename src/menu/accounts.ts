import { canSelect, selectMenu, type SelectItem } from '../select.ts';
import { formatDuration, formatLocalTime } from '../ui.ts';
import { configOrReport, reportCommandResult, runCommand, shown, t, type MenuContext } from './context.ts';
import type { AccountView } from './data.ts';
import { back, go, replace, type Nav } from './nav.ts';
import { confirm, pauseForMenu } from './prompts.ts';

/**
 * `r` on an account: say why it is not in use and what ending that early means, then ask, defaulting to no. The rest and
 * the disabled flag protect the account, and only a new login helps one the platform has shut out, so that comes first.
 */
async function resetAccount(menu: MenuContext, { app, name: account, state, reason, restEndsAt }: AccountView): Promise<'login' | 'reset' | 'kept'> {
  if (state === 'disabled') {
    menu.say(t(menu, 'resetDisabledWhy', { app, account, reason: reason ?? '' }));
    if (await confirm(menu, t(menu, 'resetLoginInstead'), true)) return 'login';
  } else if (restEndsAt !== undefined) {
    const now = menu.now();
    menu.say(t(menu, 'resetRestingWhy', { app, account, time: formatLocalTime(restEndsAt, now), left: formatDuration(restEndsAt - now) }));
  } else {
    menu.say(t(menu, 'resetNothing', { app, account }));
    return 'kept';
  }
  if (!(await confirm(menu, t(menu, 'resetConfirm'), false))) return 'kept';
  reportCommandResult(menu, await runCommand(menu, ['account-reset', app, account]));
  return 'reset';
}

/** The second line of an account in the list: only when it is not ready. */
function standingDetail(menu: MenuContext, { state, restEndsAt }: AccountView): string | undefined {
  if (state === 'disabled') return `${menu.ui.icons.fail} ${t(menu, 'dashDisabled')}`;
  if (restEndsAt === undefined) return undefined;
  return `${menu.ui.icons.waiting} ${t(menu, 'progressRestingUntil', { clock: formatLocalTime(restEndsAt, menu.now()) })}`;
}

/**
 * `accounts` plus actions on a rich terminal: `r` ends the highlighted account's rest or clears its disabled flag, after
 * a question, through the existing `account-reset` command, `l` starts a fresh login, Enter logs the highlighted account in again.
 */
export async function accountsScreen(menu: MenuContext): Promise<Nav> {
  const { host, say, data } = menu;
  if (configOrReport(menu) === undefined) return back;
  const loggedIn = (): AccountView[] => data.accountViews().filter((account) => account.state !== 'no_session');
  if (loggedIn().length === 0) {
    say(t(menu, 'emptyAccounts'));
    return back;
  }
  reportCommandResult(menu, await runCommand(menu, ['accounts']));
  if (!canSelect(host.io, menu.ui)) {
    await pauseForMenu(menu);
    return back;
  }
  for (;;) {
    const items = loggedIn().map((account): SelectItem<AccountView> => {
      const detail = standingDetail(menu, account);
      return { value: account, label: `${account.app}: ${shown(account.name)}`, ...(detail === undefined ? {} : { detail }) };
    });
    const result = await selectMenu(host.io, menu.ui, {
      title: t(menu, 'accountsTitle'),
      items,
      hint: t(menu, 'accountsActionHint'),
      actions: [{ key: 'r' }, { key: 'l' }],
    });
    // After a login the main menu follows, not this list.
    if (result.picked) return replace(go('login', { app: result.value.app, account: result.value.name }));
    const row = result.action === undefined ? undefined : items[result.action.index];
    if (row === undefined) return back;
    const { app, name } = row.value;
    if (result.action?.key === 'l') return replace(go('login', { app }));
    const outcome = await resetAccount(menu, row.value);
    if (outcome === 'login') return replace(go('login', { app, account: name, replaceSession: true }));
    // The table above the list still shows the old state: print it again.
    if (outcome === 'reset') reportCommandResult(menu, await runCommand(menu, ['accounts']));
  }
}
