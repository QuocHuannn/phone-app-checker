import { readTelegramCredentials } from '../adapters/telegram-credentials.ts';
import { LISTS_DEVICES } from '../accounts.ts';
import { assertAccountName, type Config } from '../config.ts';
import { parseTelegramApiHash, parseTelegramApiId } from '../config-write.ts';
import { withLeaveKeys } from '../idle-keys.ts';
import { translator, type Translator } from '../i18n/index.ts';
import { TELEGRAM_APPS_URL } from '../open-url.ts';
import { normalizePhone } from '../phone.ts';
import { qrWindowNeed, type QrStream } from '../qr.ts';
import { APP_NAMES } from '../result-workbook.ts';
import { canSelect } from '../select.ts';
import { APPS, type App, type LoginMethod } from '../types.ts';
import { formatDuration, formatLocalTime, type Ui, type UiStream } from '../ui.ts';
import { UNLINK_PATHS } from './accounts.ts';
import { configOrReport, errorText, runCommand, shown, t, type CommandResult, type MenuContext } from './context.ts';
import type { AccountView } from './data.ts';
import { back, go, replace, type LoginParams, type Nav } from './nav.ts';
import { askLine, askText, confirm, isInteractive } from './prompts.ts';
import { showPanel, type Panel, type PanelAction, type PanelRow } from './widgets.ts';

/**
 * Largest QR side (modules) a login is expected to show, per app: the window is checked with it before any code exists.
 * WhatsApp's documented ceiling is 61 (docs/reference.md); Telegram's deep links are short and LINE's are URLs, so theirs
 * are estimated: being off by a version step changes the announced need by a couple of rows, never the flow.
 */
const QR_MAX_MODULES = { telegram: 49, whatsapp: 61, zalo: 61, line: 45 } as const;
type QrApp = keyof typeof QR_MAX_MODULES;

/** What a login needs that a phone with the app does not already give. */
const LOGIN_HINTS: Partial<Record<App, 'hintViber' | 'hintLine' | 'hintThreema' | 'hintMatrix'>> = {
  viber: 'hintViber',
  line: 'hintLine',
  threema: 'hintThreema',
  matrix: 'hintMatrix',
};

/** What the first free name of an app starts with. */
const NAME_PREFIXES: Partial<Record<App, string>> = { telegram: 'tg', whatsapp: 'wa' };

/** `wa1`, or the next number that no account of the app has. */
export function freeName(app: App, taken: readonly string[]): string {
  let number = 1;
  while (taken.includes(`${NAME_PREFIXES[app] ?? app}${number}`)) number += 1;
  return `${NAME_PREFIXES[app] ?? app}${number}`;
}

function needOf(app: App, tr: Translator): string {
  switch (app) {
    case 'viber':
      return tr('acctNeedViber');
    case 'threema':
      return tr('acctNeedThreema');
    case 'matrix':
      return tr('acctNeedMatrix');
    default:
      return tr('acctNeedPhone', { app: APP_NAMES[app] });
  }
}

const spareWarning = (ui: Ui, tr: Translator): string => `${ui.icons.warn} ${tr('acctSpare')}`;

/** Which app: how many accounts each has, and what has to be at hand for another one. */
export function appsPanel(accounts: readonly AccountView[], ui: Ui, tr: Translator): Panel<App> {
  return {
    title: tr('loginPickApp'),
    body: accounts.length === 0 ? [tr('emptyAccounts')] : [],
    columns: [{ title: tr('dashColApp') }, { title: tr('acctColHave') }, { title: tr('acctColNeeds') }],
    rows: APPS.map((app, index): PanelRow<App> => {
      const count = accounts.filter((account) => account.app === app && account.state !== 'no_session').length;
      return { value: app, key: String(index + 1), cells: [app, count === 0 ? tr('accountsNone') : tr('accountsWord', { count }), needOf(app, tr)] };
    }),
    notes: [{ text: spareWarning(ui, tr), paint: ui.yellow }],
  };
}

export interface WindowNeed {
  columns: number;
  rows: number;
  fits: boolean;
}

/** The two ways to log in to Telegram or WhatsApp; the first one is what Enter takes. Telegram's two codes can be changed here. */
export function methodPanel({ app, title, need }: { app: 'telegram' | 'whatsapp'; title: string; need: WindowNeed }, ui: Ui, tr: Translator): Panel<LoginMethod | 'codes'> {
  const isTelegram = app === 'telegram';
  const code: PanelAction<LoginMethod> = {
    value: 'code',
    label: tr(isTelegram ? 'telegramMethodCode' : 'whatsappMethodCode'),
    detail: [tr(isTelegram ? 'hintTelegram' : 'whatsappMethodCodeDetail')],
  };
  const qr: PanelAction<LoginMethod> = {
    value: 'qr',
    label: tr(isTelegram ? 'telegramMethodQr' : 'whatsappMethodQr'),
    detail: [
      tr(isTelegram ? 'hintTelegramQr' : 'whatsappQrSteps'),
      ...(need.fits ? [] : [{ text: `${ui.icons.warn} ${tr('acctQrNeeds', { columns: need.columns, rows: need.rows })}`, paint: ui.yellow }]),
    ],
  };
  // WhatsApp's pairing code linked a real phone on the first try, while a QR link only completes when WhatsApp accepts the
  // re-drawn code after a scan (see the adapter). A QR code that this window cannot show is never what Enter takes.
  const order = isTelegram && need.fits ? [qr, code] : [code, qr];
  const codes = { value: 'codes' as const, label: tr('tgChangeCodes'), detail: [tr('tgChangeCodesWhy')] };
  return {
    title,
    body: [tr(isTelegram ? 'telegramMethodIntro' : 'whatsappMethodIntro')],
    actions: [...order, ...(isTelegram ? [codes] : [])].map((action, index) => ({ ...action, key: String(index + 1) })),
  };
}

/** The window is too small for the code. `typed`: the label of the way in that needs no QR code, where the app has one. */
export function qrRoomPanel({ need, columns, rows, typed }: { need: WindowNeed; columns: number; rows: number; typed?: string }, tr: Translator): Panel<LoginMethod> {
  return {
    title: tr('acctQrTitle'),
    tone: 'warn',
    body: [tr('qrGateTooSmall', { cols: columns, rows, needCols: need.columns, needRows: need.rows }), tr('qrGateEnlarge')],
    actions: [{ value: 'qr', label: tr('acctQrRetry'), key: '1' }, ...(typed === undefined ? [] : [{ value: 'code' as const, label: typed, key: '2' }])],
  };
}

export interface LoginDone {
  app: App;
  account: string;
  /** When the account may work again, if it still rests. */
  restEndsAt: number | undefined;
  /** What it can look up today. */
  roomToday: number;
  /** The app is turned on in the settings. */
  enabled: boolean;
  /** Something went wrong beside the login itself. */
  warning?: string | undefined;
}

/** The end of a login: what the account can do now, and what comes next. */
export function donePanel({ app, account, restEndsAt, roomToday, enabled, warning }: LoginDone, ui: Ui, tr: Translator, now: number): Panel<'check' | 'add' | 'back'> {
  const standing =
    restEndsAt === undefined
      ? tr('acctDoneRoom', { count: roomToday })
      : { text: `${ui.icons.waiting} ${tr('acctDoneRests', { time: formatLocalTime(restEndsAt, tr, now), left: formatDuration(restEndsAt - now, tr) })}`, paint: ui.yellow };
  return {
    title: tr('acctDoneTitle', { app, account: shown(account) }),
    tone: 'ok',
    body: [
      standing,
      ...[...(enabled ? [] : [tr('acctDoneOff', { app: APP_NAMES[app] })]), ...(warning === undefined ? [] : [warning])].map((text) => ({
        text: `${ui.icons.warn} ${text}`,
        paint: ui.yellow,
      })),
    ],
    actions: [
      { value: 'check', label: tr('acctDoneCheck'), key: '1' },
      { value: 'add', label: tr('acctAddMore'), key: '2' },
      { value: 'back', label: tr('acctBack'), key: '0' },
    ],
  };
}

interface LoginEnded {
  app: App;
  account: string;
  /** Telegram's two codes were typed and still wait for a login that works. */
  hasPendingCodes: boolean;
}

/** A login that did not work: why, and that nothing changed. */
export function failedPanel({ app, account, hasPendingCodes, error }: LoginEnded & { error: string | undefined }, tr: Translator): Panel<'retry' | 'back'> {
  return {
    title: tr('acctFailTitle', { app, account: shown(account) }),
    tone: 'error',
    body: [...(error === undefined ? [] : [error]), tr('acctFailNothing'), ...(hasPendingCodes ? [tr('tgCodesPending')] : [])],
    actions: [
      { value: 'retry', label: tr('acctFailRetry'), key: '1' },
      { value: 'back', label: tr('acctBack'), key: '0' },
    ],
  };
}

/** Telegram does not accept the two codes. `typed`: they were typed in this session; `hasSaved`: there are saved ones. */
export function refusedPanel({ typed, hasSaved }: { typed: boolean; hasSaved: boolean }, tr: Translator): Panel<'retry' | 'back'> {
  return {
    title: tr('tgCodesRefusedTitle'),
    tone: 'error',
    body: [tr('tgCodesRefusedWhy'), tr(!typed ? 'tgCodesOldRefused' : hasSaved ? 'tgCodesOldKept' : 'tgCodesNotKept')],
    actions: [
      { value: 'retry', label: tr('tgCodesRetype'), key: '1' },
      { value: 'back', label: tr('acctBack'), key: '0' },
    ],
  };
}

/** A login that was left when the app may have linked this computer already: only the person can look, on the phone. */
export function leftPanel({ app, account, hasPendingCodes }: LoginEnded, tr: Translator): Panel<'back'> {
  const path = UNLINK_PATHS[app];
  return {
    title: tr('acctFailTitle', { app, account: shown(account) }),
    tone: 'warn',
    body: [
      tr('loginInterrupted'),
      ...(hasPendingCodes ? [tr('tgCodesPending')] : []),
      '',
      tr('loginCheckDevices', { app: APP_NAMES[app] }),
      ...(path === undefined ? [] : [`  ${tr(path)}`]),
    ],
    actions: [{ value: 'back', label: tr('acctBack'), key: '0' }],
  };
}

/** True when the Telegram api_id / api_hash are already known (config file or environment). */
function telegramKeysSaved(menu: MenuContext, cfg: Config): boolean {
  try {
    readTelegramCredentials(cfg.apps.telegram.options, menu.host.env);
    return true;
  } catch {
    return false;
  }
}

/**
 * Offer to open the Telegram API page in the browser; only on a terminal, only after a yes, only that one fixed address.
 * False when the user goes back.
 */
async function offerBrowser(menu: MenuContext): Promise<boolean> {
  const { host } = menu;
  if (host.openUrl === undefined || !isInteractive(host.io)) return true;
  const open = await confirm(menu, t(menu, 'tgOpenPrompt'), false);
  if (open === true) menu.say(t(menu, (await host.openUrl(TELEGRAM_APPS_URL)) ? 'tgOpened' : 'tgOpenFailed'));
  return open !== undefined;
}

/** Friendly reason why `answer` is not an api_id (a pasted api_hash is the usual mistake). */
function apiIdProblem(menu: MenuContext, answer: string): string {
  return /^[0-9a-f]{32}$/i.test(answer) ? t(menu, 'telegramApiIdLooksLikeHash') : t(menu, 'telegramApiIdInvalid');
}

/** Friendly reason why `answer` is not an api_hash (the api_id pasted, or the wrong length). */
function apiHashProblem(menu: MenuContext, answer: string): string {
  if (/^\d{1,12}$/.test(answer)) return t(menu, 'telegramApiHashLooksLikeId');
  if (/^[0-9a-f]+$/i.test(answer)) return t(menu, 'telegramApiHashLength', { count: answer.length });
  return t(menu, 'telegramApiHashInvalid');
}

/**
 * The step of a Telegram login that is needed only once: where to get the api_id / api_hash, then both of them (the
 * api_hash hidden, a mask character per typed character). They are saved once Telegram has accepted them. True when the
 * login may go ahead; an empty answer goes back too.
 */
async function telegramKeysAsked(menu: MenuContext): Promise<boolean> {
  for (const key of ['telegramIntro', 'telegramStep1', 'telegramStep2', 'telegramStep3'] as const) menu.say(t(menu, key));
  if (!(await offerBrowser(menu))) return false;
  menu.say(t(menu, 'telegramSecretNote'));
  let apiId: number | undefined;
  while (apiId === undefined) {
    const answer = await askLine(menu, t(menu, 'telegramApiIdPrompt'));
    if (answer === undefined || answer === '') return false;
    apiId = parseTelegramApiId(answer);
    if (apiId === undefined) menu.say(apiIdProblem(menu, answer));
  }
  let apiHash: string | undefined;
  while (apiHash === undefined) {
    const answer = await askLine(menu, t(menu, 'telegramApiHashPrompt'), { secret: true });
    if (answer === undefined || answer === '') return false;
    apiHash = parseTelegramApiHash(answer);
    if (apiHash === undefined) menu.say(apiHashProblem(menu, answer));
  }
  menu.telegramCodes = { apiId, apiHash };
  menu.say(t(menu, 'tgCodesTaken'));
  return true;
}

/** Telegram has accepted the codes that were typed: save them. What to say when that does not work. */
function saveTelegramCodes(menu: MenuContext): string | undefined {
  if (menu.telegramCodes === undefined) return undefined;
  try {
    menu.host.saveTelegramCredentials(menu.telegramCodes.apiId, menu.telegramCodes.apiHash);
  } catch (error) {
    return t(menu, 'telegramSaveFailed', { reason: errorText(menu, error) });
  }
  delete menu.telegramCodes;
  return undefined;
}

/** WhatsApp's pairing code needs the number of the account being linked; `undefined` when the user goes back. */
async function askWhatsappPhone(menu: MenuContext, cfg: Config): Promise<string | undefined> {
  for (;;) {
    const answer = await askLine(menu, t(menu, 'whatsappPhonePrompt'));
    if (answer === undefined) return undefined;
    if (answer === '') continue;
    const phone = normalizePhone(answer, cfg.defaultRegion);
    if (phone !== null) return phone.e164;
    menu.say(t(menu, 'whatsappPhoneInvalid'));
  }
}

/** Logging in to an account that still has its login throws that login away, so it is asked first. */
async function replaceAgreed(menu: MenuContext, app: App, account: string): Promise<boolean> {
  menu.say(t(menu, 'accountExists', { account: shown(account), app }));
  return (await confirm(menu, t(menu, 'loginAgainConfirm'), false)) === true;
}

/** A name for the account; `undefined` when the user goes back. `accounts` are those of the app. */
async function askAccountName(menu: MenuContext, app: App, accounts: readonly AccountView[]): Promise<string | undefined> {
  menu.say(t(menu, 'acctNameHelp'));
  for (;;) {
    const account = await askText(menu, {
      question: t(menu, 'acctNameAsk'),
      fallback: freeName(app, accounts.map(({ name }) => name)),
      problem: (answer) => {
        try {
          assertAccountName(answer);
          return undefined;
        } catch (error) {
          return errorText(menu, error);
        }
      },
    });
    if (account === undefined) return undefined;
    const isTaken = accounts.some(({ name, state }) => name === account && state !== 'no_session');
    if (!isTaken || (await replaceAgreed(menu, app, account))) return account;
  }
}

/** Whether the window can show the largest QR code of the app, read anew each time: the user may have enlarged it. */
function windowNeed(menu: MenuContext, app: QrApp): WindowNeed {
  const out = menu.host.io.output as UiStream & Pick<QrStream, 'getColorDepth'>;
  const depth = out.getColorDepth;
  const stream = {
    isTTY: out.isTTY,
    columns: out.columns,
    rows: out.rows,
    // It decides between colour and plain drawing, and the two need very different window sizes.
    ...(typeof depth === 'function' ? { getColorDepth: (env?: NodeJS.ProcessEnv) => depth.call(out, env) } : {}),
  };
  return qrWindowNeed(QR_MAX_MODULES[app], stream, menu.host.env);
}

/** Before a QR login: `qr` once the window can show the code, `code` when the user takes the other way, `undefined` when they go back. */
async function roomForQr(menu: MenuContext, app: QrApp): Promise<LoginMethod | undefined> {
  const typed = app === 'telegram' ? t(menu, 'telegramMethodCode') : app === 'whatsapp' ? t(menu, 'whatsappMethodCode') : undefined;
  for (;;) {
    const need = windowNeed(menu, app);
    if (need.fits) return 'qr';
    const { columns, rows } = menu.ui;
    const picked = await showPanel(menu, qrRoomPanel({ need, columns, rows, ...(typed === undefined ? {} : { typed }) }, translator(menu.lang)));
    if (picked?.value !== 'qr') return picked?.value;
  }
}

async function chooseMethod(menu: MenuContext, app: 'telegram' | 'whatsapp', title: string): Promise<LoginMethod | undefined> {
  for (;;) {
    const picked = await showPanel(menu, methodPanel({ app, title, need: windowNeed(menu, app) }, menu.ui, translator(menu.lang)));
    if (picked?.value === 'codes') {
      // Going back from there leads here again, with the codes as they were.
      await telegramKeysAsked(menu);
      continue;
    }
    if (picked?.value !== 'qr') return picked?.value;
    const method = await roomForQr(menu, app);
    if (method !== undefined) return method;
  }
}

/**
 * Everything the user has to answer before the login of `app` runs: the account and the options of the command. `undefined`:
 * they went back. `asksCodes`: Telegram did not accept the two codes there are.
 */
async function askLogin(menu: MenuContext, cfg: Config, app: App, params: LoginParams, asksCodes: boolean): Promise<{ account: string; options: string[] } | undefined> {
  const { say, ui } = menu;
  const accounts = menu.data.accountViews().filter((account) => account.app === app);
  const needsKeys = app === 'telegram' && (asksCodes || (menu.telegramCodes === undefined && !telegramKeysSaved(menu, cfg)));
  const steps = 1 + (params.account === undefined ? 1 : 0) + (needsKeys ? 1 : 0);
  let step = 0;
  const nextStep = (title: string): string => {
    step += 1;
    return steps === 1 ? title : `${t(menu, 'stepLabel', { n: step, m: steps })} - ${title}`;
  };
  const header = (title: string): void => {
    say();
    say(ui.bold(ui.accent(nextStep(title))));
  };

  const hint = LOGIN_HINTS[app];
  if (hint !== undefined) say(`\n${t(menu, hint)}`);
  // The list of the apps has already said it.
  if (params.app !== undefined && params.account === undefined) say(ui.yellow(spareWarning(ui, translator(menu.lang))));

  let { account } = params;
  if (account === undefined) {
    header(t(menu, 'loginStepAccount', { app: APP_NAMES[app] }));
    account = await askAccountName(menu, app, accounts);
    if (account === undefined) return undefined;
  } else if (params.replaceSession !== true && accounts.some(({ name, state }) => name === account && state !== 'no_session')) {
    if (!(await replaceAgreed(menu, app, account))) return undefined;
  }

  if (needsKeys) {
    header(t(menu, 'tgStepKeys'));
    if (!(await telegramKeysAsked(menu))) return undefined;
  }

  const signIn = t(menu, 'loginStepLink', { app: APP_NAMES[app] });
  if (app === 'telegram' || app === 'whatsapp') {
    const method = await chooseMethod(menu, app, nextStep(signIn));
    if (method === undefined) return undefined;
    const options = ['--method', method];
    if (app === 'whatsapp' && method === 'code') {
      const phone = await askWhatsappPhone(menu, cfg);
      if (phone === undefined) return undefined;
      options.push('--phone', phone);
    }
    return { account, options };
  }
  header(signIn);
  if ((app === 'zalo' || app === 'line') && (await roomForQr(menu, app)) === undefined) return undefined;
  return { account, options: [] };
}

/** Run the login. It can be left at any time, and the screen says how. `mayBeLinked`: the app may have linked this computer, whatever came of it. */
async function runLogin(menu: MenuContext, app: App, account: string, options: string[]): Promise<CommandResult & { mayBeLinked: boolean }> {
  const { io } = menu.host;
  const stop = isInteractive(io) ? new AbortController() : undefined;
  let isShown = false;
  const leave = (): void => stop?.abort();
  if (stop !== undefined) {
    // Where keys are not read one by one Ctrl+C is a signal. It must not end the program from the moment the screen names it;
    // the command listens only once the login is loaded.
    process.on('SIGINT', leave);
    menu.say(`\n${menu.ui.dim(t(menu, canSelect(io, menu.ui) ? 'acctLeaveHint' : 'acctLeaveHintPlain'))}`);
  }
  let result: CommandResult;
  try {
    result = await withLeaveKeys(io.input, leave, () =>
      runCommand(menu, ['login', app, '--account', account, ...options, '--lang', menu.lang], undefined, {
        ...(stop === undefined ? {} : { stop }),
        ...(app === 'telegram' && menu.telegramCodes !== undefined ? { options: menu.telegramCodes } : {}),
        onShown: () => {
          isShown = true;
        },
      }),
    );
  } finally {
    process.off('SIGINT', leave);
  }
  // With a code or a password that was typed nothing is shown first: leaving while the app checks it can be too late as well.
  const isTyped = app === 'matrix' || options.includes('code');
  return { ...result, mayBeLinked: LISTS_DEVICES.includes(app) && (isShown || (isTyped && stop?.signal.aborted === true)) };
}

/**
 * Log an account in: the app, a name, and what that app asks for. Opened from the accounts, from the main menu, and from a
 * screen that needs an account first. Nothing is kept of a login that did not finish.
 */
export async function loginScreen(menu: MenuContext, params: LoginParams): Promise<Nav> {
  const tr = translator(menu.lang);
  // Going back leads to the list of the apps when the app was chosen there, else to whoever opened the login.
  const leave = params.app === undefined ? replace(go('login', params)) : back;
  let { app } = params;
  let known = params;
  let asksCodes = false;
  for (;;) {
    const cfg = configOrReport(menu);
    if (cfg === undefined) return back;
    app ??= (await showPanel(menu, appsPanel(menu.data.accountViews(), menu.ui, tr)))?.value;
    if (app === undefined) return back;
    const login = await askLogin(menu, cfg, app, known, asksCodes);
    if (login === undefined) return leave;
    const { account, options } = login;
    const { code, error, errorKey, mayBeLinked } = await runLogin(menu, app, account, options);
    if (code === 0) return finished(menu, cfg, app, account, params);

    asksCodes = errorKey === 'telegramErrApiId';
    const typed = menu.telegramCodes !== undefined;
    const ended: LoginEnded = { app, account, hasPendingCodes: app === 'telegram' && typed };
    if (code === 130) {
      if (mayBeLinked) await showPanel(menu, leftPanel(ended, tr));
      else if (ended.hasPendingCodes) menu.say(t(menu, 'tgCodesPending'));
      return leave;
    }
    if (asksCodes) delete menu.telegramCodes;
    const panel = asksCodes ? refusedPanel({ typed, hasSaved: telegramKeysSaved(menu, cfg) }, tr) : failedPanel({ ...ended, error }, tr);
    if ((await showPanel(menu, panel))?.value !== 'retry') return back;
    // The account was named and its old login given up already: that is not asked again.
    known = { ...params, app, account, replaceSession: true };
  }
}

/** The login worked: what the account can do now, or on to what needed it. */
async function finished(menu: MenuContext, cfg: Config, app: App, account: string, params: LoginParams): Promise<Nav> {
  const tr = translator(menu.lang);
  const warning = app === 'telegram' ? saveTelegramCodes(menu) : undefined;
  if (params.then !== undefined) {
    menu.say(`${t(menu, 'loginDone', { app, account: shown(account) })} ${t(menu, 'acctDoneThen')}`);
    if (warning !== undefined) menu.say(menu.ui.yellow(`${menu.ui.icons.warn} ${warning}`));
    return replace(params.then);
  }
  const view = menu.data.accountViews().find((candidate) => candidate.app === app && candidate.name === account);
  const { dailyCap, enabled } = cfg.apps[app];
  const done: LoginDone = { app, account, restEndsAt: view?.restEndsAt, roomToday: view?.roomToday ?? dailyCap, enabled, warning };
  const next = await showPanel(menu, donePanel(done, menu.ui, tr, menu.now()));
  if (next?.value === 'check') return replace(go('check'));
  if (next?.value === 'add') return replace(go('login', {}));
  return back;
}
