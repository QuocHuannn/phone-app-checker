import { translator, type Translator } from '../i18n/index.ts';
import { formatDuration, formatLocalTime, type Ui } from '../ui.ts';
import { configOrReport, reportCommandResult, runCommand, shown, t, type MenuContext } from './context.ts';
import type { AccountView } from './data.ts';
import { back, go, replace, type Nav } from './nav.ts';
import { confirm } from './prompts.ts';
import { showPanel, type Panel, type PanelRow, type Text } from './widgets.ts';

/**
 * `r` on an account: say why it is not in use and what ending that early means, then ask, defaulting to no. The rest and
 * the disabled flag protect the account, and only a new login helps one the platform has shut out, so that comes first.
 */
async function resetAccount(menu: MenuContext, { app, name: account, reason, restEndsAt }: AccountView): Promise<'login' | 'done'> {
  if (restEndsAt === undefined) {
    menu.say(t(menu, 'resetDisabledWhy', { app, account, reason: reason ?? '' }));
    const login = await confirm(menu, t(menu, 'resetLoginInstead'), true);
    if (login === undefined) return 'done';
    if (login) return 'login';
  } else {
    const now = menu.now();
    const tr = translator(menu.lang);
    menu.say(t(menu, 'resetRestingWhy', { app, account, time: formatLocalTime(restEndsAt, tr, now), left: formatDuration(restEndsAt - now, tr) }));
  }
  if (await confirm(menu, t(menu, 'resetConfirm'), false)) reportCommandResult(menu, await runCommand(menu, ['account-reset', app, account]));
  return 'done';
}

function standing({ state, restEndsAt }: AccountView, ui: Ui, tr: Translator, now: number): Text {
  const { icons } = ui;
  if (restEndsAt !== undefined) return { text: `${icons.waiting} ${tr('progressRestingUntil', { clock: formatLocalTime(restEndsAt, tr, now) })}`, paint: ui.yellow };
  if (state === 'disabled') return { text: `${icons.fail} ${tr('dashDisabled')}`, paint: ui.red };
  if (state === 'no_session') return { text: `${icons.empty} ${tr('cliAccountNoSession')}`, paint: ui.dim };
  return { text: `${icons.ready} ${tr('cliAccountReady')}`, paint: ui.green };
}

/** The accounts as a table. `r` is offered only where there is a rest or a flag to end. */
export function accountsPanel(accounts: readonly AccountView[], ui: Ui, tr: Translator, now: number): Panel<AccountView> {
  const seconds = (ms: number | null): string => (ms === null ? '-' : `${(ms / 1000).toFixed(1)}s`);
  return {
    title: tr('accountsTitle'),
    columns: [{ title: tr('cliColApp') }, { title: tr('cliColAccount') }, { title: tr('cliColUsedToday'), align: 'right' }, { title: tr('cliColState') }],
    rows: accounts.map((account): PanelRow<AccountView> => {
      const { app, name, state, reason, usedToday, dailyCap, avgBatchMs, lastBatchMs } = account;
      const canReset = state === 'resting' || state === 'disabled';
      return {
        value: account,
        cells: [app, shown(name), `${usedToday}/${dailyCap}`, standing(account, ui, tr, now)],
        detail: [...(reason === undefined ? [] : [reason]), `${tr('cliColBatchTime')}: ${seconds(avgBatchMs)} / ${seconds(lastBatchMs)}`],
        keys: [{ key: 'l', label: tr('keyHintAddAccount') }, ...(canReset ? [{ key: 'r', label: tr('keyHintEndRest') }] : [])],
      };
    }),
    enterLabel: tr('keyHintLogInAgain'),
  };
}

/** "3 View logged-in accounts": Enter logs the highlighted account in again, `l` adds another one for its app, `r` ends its rest or clears its flag after a question. */
export async function accountsScreen(menu: MenuContext): Promise<Nav> {
  if (configOrReport(menu) === undefined) return back;
  let last: AccountView | undefined;
  for (;;) {
    const accounts = menu.data.accountViews();
    if (accounts.every(({ state }) => state === 'no_session')) {
      menu.say(t(menu, 'emptyAccounts'));
      return back;
    }
    const focus = accounts.find(({ app, name }) => app === last?.app && name === last.name);
    const result = await showPanel(menu, accountsPanel(accounts, menu.ui, translator(menu.lang), menu.now()), { focus });
    if (result === undefined) return back;
    last = result.value;
    const { app, name: account } = last;
    // After a login the main menu follows, not this list.
    if (result.key === undefined) return replace(go('login', { app, account }));
    if (result.key === 'l') return replace(go('login', { app }));
    if ((await resetAccount(menu, last)) === 'login') return replace(go('login', { app, account, replaceSession: true }));
  }
}
