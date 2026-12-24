import type { RemovedAccount } from '../accounts.ts';
import { CATALOGS, LANGS, translator, type Lang, type MessageKey, type Translator } from '../i18n/index.ts';
import { APP_NAMES } from '../result-workbook.ts';
import type { App } from '../types.ts';
import { formatDuration, formatLocalTime, type Ui } from '../ui.ts';
import { configOrReport, errorText, runCommand, shown, t, type MenuContext } from './context.ts';
import type { AccountView } from './data.ts';
import { back, go, replace, type Nav } from './nav.ts';
import { showPanel, type Panel, type PanelRow, type Text } from './widgets.ts';
import { withoutCommands } from './wording.ts';

/** Why an app no longer lets an account work, as far as it changes what the person has to do. */
type Trouble = 'signedOut' | 'blocked' | 'limited' | 'taken' | 'outdated' | 'noCredit' | 'newTerms' | 'unknown';

/** The messages a run records when an app shuts an account out. `code`: what the app said, where the message has it as fixed text. */
const RECORDED: readonly { key: MessageKey; trouble: Trouble; code?: string }[] = [
  { key: 'telegramErrSession', trouble: 'signedOut' },
  { key: 'telegramErrLimited', trouble: 'limited' },
  { key: 'telegramErrBanned', trouble: 'blocked' },
  { key: 'whatsappErrLoggedOut', trouble: 'signedOut', code: '401' },
  { key: 'whatsappErrNotLinked', trouble: 'signedOut' },
  { key: 'whatsappErrForbidden', trouble: 'blocked', code: '403' },
  { key: 'whatsappErrReplaced', trouble: 'taken', code: '440' },
  { key: 'zaloErrSession', trouble: 'signedOut' },
  { key: 'lineErrSession', trouble: 'signedOut' },
  { key: 'lineErrOutdated', trouble: 'outdated' },
  { key: 'threemaErrSession', trouble: 'signedOut' },
  { key: 'threemaErrNoCredits', trouble: 'noCredit', code: '402' },
  { key: 'matrixErrSession', trouble: 'signedOut' },
  { key: 'matrixErrTerms', trouble: 'newTerms' },
];

/** Stands around the name of a value while a message is turned into a pattern; no message contains it. */
const SLOT = '\u0000';

/** Matches what `key` said in `lang`; the first group is what the app itself answered. */
function patternOf(lang: Lang, key: MessageKey): RegExp {
  const message = CATALOGS[lang][key] as string | ((values: Record<string, string>) => string);
  const slot = (name: string): string => `${SLOT}${name}${SLOT}`;
  const text = typeof message === 'string' ? message : message({ account: slot('account'), code: slot('code'), reason: slot('reason') });
  const parts = text.split(SLOT).map((part, i) => {
    if (i % 2 === 0) return part.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
    return part === 'account' ? '.+' : '(.+)';
  });
  return new RegExp(`^${parts.join('')}`);
}

/**
 * What a recorded reason means. It was written in the language of that run, with commands to type, so it is recognised
 * and said again for the menu. A text nobody knows (an older version, a new error) is passed on, without the commands in it.
 */
export function explainReason(app: App, reason: string): { trouble: Trouble; said?: string } {
  for (const { key, trouble, code } of RECORDED) {
    for (const lang of LANGS) {
      const match = patternOf(lang, key).exec(reason);
      if (match === null) continue;
      const said = match[1] ?? code;
      return { trouble, ...(said === undefined ? {} : { said }) };
    }
  }
  // Viber gives an account up only when the app on the Android device is no longer logged in.
  return { trouble: app === 'viber' ? 'signedOut' : 'unknown', said: withoutCommands(reason) };
}

/** For each trouble: the state in a word or two, what happened, and what to do now. */
const TROUBLES: Record<Trouble, (tr: Translator, app: string) => { state: string; why: string; next: string }> = {
  signedOut: (tr, app) => ({ state: tr('acctStateSignedOut'), why: tr('acctWhySignedOut', { app }), next: tr('acctNextPhone', { app }) }),
  blocked: (tr, app) => ({ state: tr('acctStateBlocked'), why: tr('acctWhyBlocked', { app }), next: tr('acctNextPhone', { app }) }),
  limited: (tr, app) => ({ state: tr('acctStateLimited'), why: tr('acctWhyLimited', { app }), next: tr('acctNextLimited') }),
  taken: (tr, app) => ({ state: tr('acctStateTaken'), why: tr('acctWhyTaken', { app }), next: tr('acctNextTaken') }),
  outdated: (tr, app) => ({ state: tr('acctStateOutdated'), why: tr('acctWhyOutdated', { app }), next: tr('acctNextOutdated') }),
  noCredit: (tr) => ({ state: tr('acctStateNoCredit'), why: tr('acctWhyNoCredit'), next: tr('acctNextNoCredit') }),
  newTerms: (tr) => ({ state: tr('acctStateNewTerms'), why: tr('acctWhyNewTerms'), next: tr('acctNextNewTerms') }),
  unknown: (tr, app) => ({ state: tr('dashDisabled'), why: tr('acctWhyUnknown', { app }), next: tr('acctNextPhone', { app }) }),
};

/** Apps whose logins do not live on a phone: there is nothing to look at there. */
const WITHOUT_PHONE: readonly App[] = ['threema', 'matrix'];

/** The state cell of an account, and what is said about it while its row is highlighted. */
function standing({ app, state, reason, restEndsAt, usedToday, dailyCap, roomToday, usageResetsAt }: AccountView, ui: Ui, tr: Translator, now: number): { cell: Text; detail: Text[] } {
  const { icons } = ui;
  // Room is left and still none can be used: the clock shows a day before the one its usage counts for.
  if ((state === 'ready' || state === 'resting') && roomToday === 0 && usedToday < dailyCap && usageResetsAt > (restEndsAt ?? 0)) {
    const until = { clock: formatLocalTime(usageResetsAt, tr, now), left: formatDuration(usageResetsAt - now, tr) };
    return { cell: { text: `${icons.waiting} ${tr('acctWaitUntil', until)}`, paint: ui.yellow }, detail: [tr('acctWaitWhy')] };
  }
  if (restEndsAt !== undefined) {
    const until = { clock: formatLocalTime(restEndsAt, tr, now), left: formatDuration(restEndsAt - now, tr) };
    return { cell: { text: `${icons.waiting} ${tr('acctRestUntil', until)}`, paint: ui.yellow }, detail: [tr('acctRestWhy'), tr('acctRestWait')] };
  }
  if (state === 'disabled') {
    const { trouble, said } = explainReason(app, reason ?? '');
    const { state: words, why, next } = TROUBLES[trouble](tr, APP_NAMES[app]);
    return {
      cell: { text: `${icons.fail} ${words}`, paint: ui.red },
      detail: [
        why,
        trouble === 'signedOut' && WITHOUT_PHONE.includes(app) ? tr('acctNextLogin') : next,
        ...(said === undefined ? [] : [{ text: tr('acctAppSaid', { text: said }), paint: ui.dim }]),
      ],
    };
  }
  if (state === 'no_session') {
    return { cell: { text: `${icons.fail} ${tr('acctStateNoLogin')}`, paint: ui.red }, detail: [tr('acctWhyNoLogin'), tr('acctNextLogin')] };
  }
  const time = formatLocalTime(usageResetsAt, tr, now);
  if (roomToday === 0) return { cell: { text: `${icons.waiting} ${tr('dashCapped')}`, paint: ui.dim }, detail: [tr('acctUsedUp', { time })] };
  return { cell: { text: `${icons.ready} ${tr('cliAccountReady')}`, paint: ui.green }, detail: [tr('acctRoomToday', { count: roomToday, time })] };
}

/** The accounts as a table; `message` is how the last action went. `r` is offered only where there is a rest to end. */
export function accountsPanel(accounts: readonly AccountView[], ui: Ui, tr: Translator, now: number, message?: Text): Panel<AccountView | 'add'> {
  return {
    title: tr('accountsTitle'),
    body: message === undefined ? [] : [message],
    columns: [{ title: tr('dashColApp') }, { title: tr('acctColName') }, { title: tr('acctColToday'), align: 'right' }, { title: tr('acctColState') }],
    rows: accounts.map((account): PanelRow<AccountView> => {
      const { app, name, restEndsAt, usedToday, dailyCap } = account;
      const { cell, detail } = standing(account, ui, tr, now);
      return {
        value: account,
        cells: [app, shown(name), `${usedToday}/${dailyCap}`, cell],
        detail,
        keys: [{ key: 'x', label: tr('acctKeyRemove') }, ...(restEndsAt === undefined ? [] : [{ key: 'r', label: tr('keyHintEndRest') }])],
      };
    }),
    actions: [{ value: 'add', label: tr('acctAdd'), key: 'n' }],
    enterLabel: tr('keyHintLogInAgain'),
  };
}

/** The question before a login is removed. Keeping it comes first. */
export function removalPanel({ app, name, usedToday, dailyCap }: AccountView, tr: Translator): Panel<'keep' | 'remove'> {
  return {
    title: tr('acctRemoveTitle', { app, account: shown(name) }),
    tone: 'warn',
    body: [tr('acctRemoveDeletes'), '', tr('acctRemoveKeeps'), ...(usedToday === 0 ? [] : [tr('acctRemoveCounted', { used: usedToday, cap: dailyCap })])],
    actions: [
      { value: 'keep', label: tr('acctRemoveNo') },
      { value: 'remove', label: tr('acctRemoveYes') },
    ],
  };
}

/** Where each app lists the computers that are logged in. Matrix is missing: its login ends as soon as it has been set up. */
export const UNLINK_PATHS: Partial<Record<App, 'acctUnlinkTelegram' | 'acctUnlinkWhatsapp' | 'acctUnlinkZalo' | 'acctUnlinkLine'>> = {
  telegram: 'acctUnlinkTelegram',
  whatsapp: 'acctUnlinkWhatsapp',
  zalo: 'acctUnlinkZalo',
  line: 'acctUnlinkLine',
};

/** After a removal: what is left to do, which only the person can do, on the phone. */
export function removedPanel({ app, name }: Pick<AccountView, 'app' | 'name'>, { deleted, unlink }: RemovedAccount, tr: Translator): Panel<'back'> {
  const path = unlink ? UNLINK_PATHS[app] : undefined;
  return {
    title: tr('acctRemovedTitle', { app, account: shown(name) }),
    tone: 'ok',
    body: [
      ...(path === undefined ? [] : [tr('acctUnlinkAsk', { app: APP_NAMES[app] }), `  ${tr(path)}`]),
      ...(deleted ? [] : [tr('acctRemoveLater')]),
    ],
    actions: [{ value: 'back', label: tr('acctBack'), key: '0' }],
  };
}

/** The question before a rest is ended early. Letting the account rest comes first. */
export function restPanel({ app, name }: AccountView, restEndsAt: number, tr: Translator, now: number): Panel<'rest' | 'end'> {
  return {
    title: tr('acctRestTitle', { app, account: shown(name) }),
    tone: 'warn',
    body: [
      tr('resetRestingWhy', { time: formatLocalTime(restEndsAt, tr, now), left: formatDuration(restEndsAt - now, tr) }),
      tr('acctRestRisk'),
      tr('acctRestInstead'),
    ],
    actions: [
      { value: 'rest', label: tr('acctRestNo') },
      { value: 'end', label: tr('acctRestYes') },
    ],
  };
}

/** Accounts: Enter logs the highlighted one in again, `n` adds one, `x` removes it and `r` ends its rest, both after a question. */
export async function accountsScreen(menu: MenuContext): Promise<Nav> {
  if (configOrReport(menu) === undefined) return back;
  const tr = translator(menu.lang);
  const { ui } = menu;
  const warning = (text: string): Text => ({ text: `${ui.icons.warn} ${text}`, paint: ui.yellow });
  let accounts = menu.data.accountViews();
  // Nothing to show yet: the only thing to do here is to add the first one.
  if (accounts.length === 0) return replace(go('login', {}));
  let last: AccountView | undefined;
  let message: Text | undefined;
  while (accounts.length > 0) {
    const focus =
      accounts.find(({ app, name }) => app === last?.app && name === last.name) ??
      accounts.find(({ state }) => state === 'disabled' || state === 'no_session') ??
      accounts[0];
    const picked = await showPanel(menu, accountsPanel(accounts, ui, tr, menu.now(), message), { focus });
    if (picked === undefined) return back;
    if (picked.value === 'add') return go('login', {});
    last = picked.value;
    message = undefined;
    const { app, name, state, restEndsAt } = last;
    if (picked.key === undefined) return go('login', { app, account: name, ...(state === 'disabled' ? { replaceSession: true } : {}) });
    if (picked.key === 'x') {
      if ((await showPanel(menu, removalPanel(last, tr)))?.value === 'remove') {
        try {
          const removed = await menu.data.removeAccount(app, name);
          await showPanel(menu, removedPanel(last, removed, tr));
        } catch (error) {
          message = warning(errorText(menu, error));
        }
      }
    } else if (restEndsAt !== undefined && (await showPanel(menu, restPanel(last, restEndsAt, tr, menu.now())))?.value === 'end') {
      const { code, error } = await runCommand(menu, ['account-reset', app, name]);
      message =
        code === 0
          ? { text: `${ui.icons.ok} ${tr('acctRestEnded', { app, account: shown(name) })}`, paint: ui.green }
          : warning(error ?? t(menu, 'commandFailed', { code }));
    }
    accounts = menu.data.accountViews();
  }
  return back;
}
