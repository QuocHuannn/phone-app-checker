import type { Translator } from '../i18n/index.ts';
import type { App } from '../types.ts';
import { formatLocalTime, type Ui } from '../ui.ts';
import { t, type CommandResult, type MenuContext } from './context.ts';
import type { AccountView, HostData } from './data.ts';
import { back, go, replace, type Nav, type Target } from './nav.ts';
import { showPanel, type Text } from './widgets.ts';

/* What the single check and the trial share: they ask the same accounts, within the same limits as a check. */

/** What one app can still be asked today. */
export interface AppChoice {
  app: App;
  /** Turned on in the settings: only then it is ticked at first. */
  enabled: boolean;
  /** `none`: nobody is logged in. `unusable`: the app shut every account out. */
  state: 'ready' | 'resting' | 'used_up' | 'unusable' | 'none';
  /** Numbers its accounts may still ask about today; 0 unless `ready`. */
  room: number;
  /** When it can be asked again; only when `resting` or `used_up`. */
  again: number | undefined;
}

export function appChoice(app: App, enabled: boolean, accounts: readonly AccountView[]): AppChoice {
  const own = accounts.filter((account) => account.app === app && account.state !== 'no_session');
  if (own.length === 0) return { app, enabled, state: 'none', room: 0, again: undefined };
  const room = own.reduce((sum, { state, roomToday }) => sum + (state === 'ready' ? roomToday : 0), 0);
  if (room > 0) return { app, enabled, state: 'ready', room, again: undefined };
  let first: { state: 'resting' | 'used_up'; again: number } | undefined;
  for (const { state, roomToday, restEndsAt = 0, usageResetsAt } of own) {
    if (state === 'disabled') continue;
    const again = roomToday > 0 ? restEndsAt : Math.max(restEndsAt, usageResetsAt);
    if (first === undefined || again < first.again) first = { state: again === restEndsAt ? 'resting' : 'used_up', again };
  }
  return first === undefined ? { app, enabled, state: 'unusable', room: 0, again: undefined } : { app, enabled, room: 0, ...first };
}

/** The apps a person here may want: turned on, or with an account. */
export function appChoices(data: HostData): AppChoice[] {
  const accounts = data.accountViews();
  return data
    .appSettings()
    .map(({ app, enabled }) => appChoice(app, enabled, accounts))
    .filter(({ enabled, state }) => enabled || state !== 'none');
}

/** Why the app cannot be asked at all. One that rests or has used up its limit can: it may have a saved answer. */
export function whyNotAsked({ state }: AppChoice, tr: Translator): string | undefined {
  if (state === 'none') return tr('planNoAccount');
  return state === 'unusable' ? tr('oneWhyAccount') : undefined;
}

/** The "left today" cell of an app. */
export function roomCell(choice: AppChoice, ui: Ui, tr: Translator, now: number): Text {
  const { state, room, again = now, enabled } = choice;
  const why = whyNotAsked(choice, tr);
  if (why !== undefined) return why;
  const time = formatLocalTime(again, tr, now);
  const text = state === 'ready' ? tr('oneRoom', { count: room }) : state === 'resting' ? tr('dashResting', { clock: time }) : tr('oneRoomUsedUp', { time });
  return { text: enabled ? text : `${text} · ${tr('planAppOff')}`, ...(state === 'ready' ? {} : { paint: ui.yellow }) };
}

/** Instead of a screen that has no account to ask with. `then`: that screen, to come back to after a login. */
export async function showNoAccounts(menu: MenuContext, title: string, choices: readonly AppChoice[], then: Target): Promise<Nav> {
  const shutOut = choices.some(({ state }) => state === 'unusable');
  const result = await showPanel(menu, {
    title,
    tone: 'warn',
    body: [t(menu, shutOut ? 'oneAccountsShutOut' : 'checkNoAccounts')],
    actions: [
      ...(shutOut ? [{ value: 'accounts' as const, label: t(menu, 'oneSeeAccounts') }] : []),
      { value: 'login' as const, label: t(menu, 'oneLogIn') },
    ],
  });
  if (result === undefined) return back;
  // In place of this screen: whoever gives up the login wants the main menu, not the same question again.
  return replace(result.value === 'login' ? go('login', { then }) : go('accounts'));
}

/** A command that ended without a result: why, and whether to try again. */
export async function shouldRetry(menu: MenuContext, { error, code }: CommandResult): Promise<boolean> {
  const result = await showPanel(menu, {
    title: t(menu, 'oneFailedTitle'),
    tone: 'error',
    body: [error ?? t(menu, 'commandFailed', { code })],
    actions: [{ value: 'again', label: t(menu, 'oneTryAgain') }],
  });
  return result !== undefined;
}
