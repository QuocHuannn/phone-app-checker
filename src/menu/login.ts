import { readTelegramCredentials } from '../adapters/telegram-credentials.ts';
import { assertAccountName, listAccountNames, type Config } from '../config.ts';
import { parseTelegramApiHash, parseTelegramApiId } from '../config-write.ts';
import type { MessageKey } from '../i18n/index.ts';
import { TELEGRAM_APPS_URL } from '../open-url.ts';
import { normalizePhone } from '../phone.ts';
import { qrWindowNeed, type QrStream } from '../qr.ts';
import { canSelect, type SelectItem } from '../select.ts';
import { APPS, type App, type LoginMethod } from '../types.ts';
import type { UiStream } from '../ui.ts';
import { configOrReport, errorText, reportCommandResult, runCommand, shown, t, type MenuContext } from './context.ts';
import { loggedInApps } from './data.ts';
import { back, replace, type LoginParams, type Nav } from './nav.ts';
import { askLine, backHint, confirm, isInteractive, pickRow } from './prompts.ts';

const DEFAULT_ACCOUNT = 'default';

/**
 * Largest QR side (modules) a login is expected to show, per app: the pre-login window check (r3 §3.4 M10)
 * uses it before any code exists. WhatsApp's documented ceiling is 61 (docs/reference.md); Telegram's
 * deep links are short and LINE's are URLs, so theirs are estimated — being off by a version step changes
 * the announced need by a couple of rows, never the flow. Viber pairs over adb: no QR at all.
 */
const QR_MAX_MODULES: Record<App, number> = { telegram: 49, whatsapp: 61, zalo: 61, line: 45, viber: 0, threema: 0, matrix: 0 };

/** What to tell the user before a login that does not explain itself on screen. */
const LOGIN_HINTS: Partial<Record<App, MessageKey>> = {
  telegram: 'hintTelegram',
  viber: 'hintViber',
  line: 'hintLine',
  threema: 'hintThreema',
  matrix: 'hintMatrix',
};

/** The status text of one app in the login list: "not set up" or "logged in: n accounts (names)". */
function appStatusText(menu: MenuContext, names: string[] | undefined): string {
  return names === undefined ? t(menu, 'appNotSetUp') : t(menu, 'appLoggedIn', { count: names.length, names: names.map(shown).join(', ') });
}

/** One line per app: number, app name and status; no padding, since CJK/Hangul text has no fixed width. */
function appStatusLine(menu: MenuContext, app: App, index: number, names: string[] | undefined): string {
  return `  ${index + 1}. ${app}: ${appStatusText(menu, names)}`;
}

/** `Step n/m - title`: the same header on every login screen. */
function stepHeader(menu: MenuContext, n: number, m: number, title: MessageKey): void {
  const { ui } = menu;
  menu.say(`${ui.bold(ui.accent(`${t(menu, 'stepLabel', { n, m })} -`))} ${ui.bold(t(menu, title))}`);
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
 * Step 2 of the Telegram login, when the api_id / api_hash are not known yet: ask for them here — the
 * api_id as digits, the api_hash hidden (a mask character per typed character, never the value) — and
 * save them in the config file. True when login may go ahead; an empty answer goes back too.
 */
async function telegramKeysAsked(menu: MenuContext): Promise<boolean> {
  stepHeader(menu, 2, 3, 'tgStepSave');
  menu.say(`  ${t(menu, 'telegramStep3')}`);
  menu.say(`  ${t(menu, 'telegramSecretNote')}`);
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
  menu.say(t(menu, 'telegramHashAccepted', { count: apiHash.length }));
  try {
    menu.host.saveTelegramCredentials(apiId, apiHash);
  } catch (error) {
    menu.say(t(menu, 'telegramSaveFailed', { reason: errorText(menu, error) }));
    return false;
  }
  menu.say(t(menu, 'telegramCredentialsSaved', { path: shown(menu.host.configFile()) }));
  return true;
}

/** `undefined` when the user goes back; the name (or the default) otherwise. */
async function askAccountName(menu: MenuContext): Promise<string | undefined> {
  for (;;) {
    const answer = await askLine(menu, t(menu, 'askAccountPrompt', { name: DEFAULT_ACCOUNT }));
    if (answer === undefined) return undefined;
    const name = answer === '' ? DEFAULT_ACCOUNT : answer;
    try {
      assertAccountName(name);
      return name;
    } catch {
      menu.say(t(menu, 'accountNameInvalid'));
    }
  }
}

/**
 * Two ways to log in (`order` says which method is first); the numbered prompt, where Enter = option 1
 * and `b` goes back, or an arrow-key list on a rich terminal. `details` adds a dimmed sub-line under a
 * method (it carries the why/where the single line used to lose to the window edge).
 */
async function chooseLoginMethod(
  menu: MenuContext,
  lines: readonly [MessageKey, MessageKey, MessageKey],
  order: readonly [LoginMethod, LoginMethod] = ['qr', 'code'],
  details?: Partial<Record<MessageKey, string>>,
): Promise<LoginMethod | undefined> {
  if (canSelect(menu.host.io, menu.ui)) {
    const rows = [lines[1], lines[2]].map((key, index): SelectItem<LoginMethod> => {
      const detail = details?.[key];
      return {
        value: order[index] ?? order[0],
        label: t(menu, key).replace(/^\d\)\s*/, ''),
        ...(detail === undefined ? {} : { detail }),
        key: String(index + 1),
      };
    });
    return pickRow(menu, t(menu, lines[0]), rows, backHint(menu));
  }
  menu.say(t(menu, lines[0]));
  [lines[1], lines[2]].forEach((key, index) => {
    menu.say(`  ${index + 1}. ${t(menu, key).replace(/^\d\)\s*/, '')}`);
    const detail = details?.[key];
    if (detail !== undefined) menu.say(`     ${detail}`);
  });
  for (;;) {
    const answer = await askLine(menu, t(menu, 'loginMethodPrompt', { max: 2 }));
    if (answer === undefined) return undefined;
    if (answer === '') return order[0];
    if (answer === '1' || answer === '2') return order[Number(answer) - 1] ?? order[0];
    menu.say(t(menu, 'loginMethodInvalid', { max: 2 }));
  }
}

/**
 * The terminal the QR renderer will draw into (the menu's own output), for the pre-login fit check.
 * `getColorDepth` travels with it: it decides colour or plain drawing, and the two need very different window sizes.
 */
function qrStreamFor(menu: MenuContext): Pick<QrStream, 'isTTY' | 'columns' | 'rows' | 'getColorDepth'> {
  const out = menu.host.io.output as UiStream & Pick<QrStream, 'getColorDepth'>;
  const depth = out.getColorDepth;
  return {
    isTTY: out.isTTY,
    columns: out.columns,
    rows: out.rows,
    ...(typeof depth === 'function' ? { getColorDepth: (env?: NodeJS.ProcessEnv) => depth.call(out, env) } : {}),
  };
}

/**
 * The pre-login QR gate (r3 §3.4 M10): when the window cannot hold the code at all, say the size it
 * needs before anything is drawn, then Enter re-checks after the user enlarges it, `c` switches to the
 * non-QR method when the app has one (WhatsApp pairing code, Telegram login code) and `b` stops.
 */
async function qrGate(menu: MenuContext, app: App, altKey: 'qrGateAltWhatsapp' | 'qrGateAltTelegram' | undefined): Promise<'ok' | 'alt' | 'back'> {
  if (qrStreamFor(menu).isTTY !== true) return 'ok';
  for (;;) {
    // Read the window again each time: the user enlarges it between the question and the Enter.
    const stream = qrStreamFor(menu);
    const need = qrWindowNeed(QR_MAX_MODULES[app] || 61, stream, menu.host.env);
    if (need.fits) return 'ok';
    menu.say(t(menu, 'qrGateTooSmall', { cols: menu.ui.columns, rows: menu.ui.rows, needCols: need.columns, needRows: need.rows }));
    menu.say(`  ${menu.ui.icons.bullet} ${t(menu, 'qrGateEnlarge')}`);
    const answer = await askLine(menu, t(menu, 'qrGatePrompt', { alt: altKey === undefined ? '' : t(menu, altKey) }));
    if (answer === undefined) return 'back';
    if (answer.toLowerCase() === 'c' && altKey !== undefined) return 'alt';
    // Enter (and anything else) re-checks the window.
  }
}

/** WhatsApp's pairing code needs the number of the account being linked; undefined = the user went back. */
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

/** 'Account already exists' confirm; true = go ahead, false = the user backed out. */
async function confirmRelogin(menu: MenuContext, cfg: Config, app: App, account: string): Promise<boolean> {
  if (!listAccountNames(cfg, app).includes(account)) return true;
  menu.say(t(menu, 'accountExists', { account, app }));
  return (await confirm(menu, t(menu, 'loginAgainConfirm'), false)) === true;
}

/** Which app to log in to: an arrow-key list on a rich terminal, else the numbered list and prompt. `undefined` = the user went back. */
async function chooseLoginApp(menu: MenuContext, logged: Map<App, string[]>): Promise<App | undefined> {
  const { host, say } = menu;
  if (canSelect(host.io, menu.ui)) {
    const rows = APPS.map((app, index): SelectItem<App> => ({
      value: app,
      label: `${app}: ${appStatusText(menu, logged.get(app))}`,
      key: String(index + 1),
    }));
    return pickRow(menu, t(menu, 'loginPickApp'), rows, backHint(menu));
  }
  say(t(menu, 'loginAppsHeader'));
  APPS.forEach((app, index) => say(appStatusLine(menu, app, index, logged.get(app))));
  for (;;) {
    const answer = (await askLine(menu, t(menu, 'loginAppPrompt', { max: APPS.length })))?.toLowerCase();
    if (answer === undefined || answer === '') return undefined;
    const picked = /^\d+$/.test(answer) ? APPS[Number(answer) - 1] : APPS.find((candidate) => candidate === answer);
    if (picked !== undefined) return picked;
    say(t(menu, 'loginUnknown', { input: shown(answer), max: APPS.length }));
  }
}

/**
 * The steps of one login after the app is known; false when the user went back or it failed. A given account skips the
 * name question. Telegram keeps its three-step shape - the account name is asked inside step 1 - the other apps use two
 * steps (name, then link).
 */
async function loginFlow(menu: MenuContext, cfg: Config, app: App, { account: presetAccount, replaceSession }: LoginParams): Promise<boolean> {
  const { host, say } = menu;
  const choice: string[] = [];
  let hint: MessageKey | undefined = LOGIN_HINTS[app];
  let account = presetAccount;

  if (app === 'telegram') {
    const keysFound = telegramKeysSaved(menu, cfg);
    say();
    say(menu.ui.bold(t(menu, 'tgLoginTitle')));
    if (keysFound) {
      say(`${menu.ui.green(menu.ui.icons.ok)} ${t(menu, 'tgKeysFound')}`);
    } else {
      stepHeader(menu, 1, 3, 'tgStepKeys');
      say(t(menu, 'telegramIntro'));
      say(`  ${t(menu, 'telegramStep1')}`);
      say(`  ${t(menu, 'telegramStep2')}`);
      say(`  ${t(menu, 'tgFormFields')}`);
      say(`  ${t(menu, 'tgWhyKeys')}`);
      if (!(await offerBrowser(menu))) return false;
    }
    account ??= await askAccountName(menu);
    if (account === undefined) return false;
    if (replaceSession !== true && !(await confirmRelogin(menu, cfg, app, account))) return false;
    if (!keysFound && !(await telegramKeysAsked(menu))) return false;
    stepHeader(menu, 3, 3, 'tgStepSignIn');
    const method = await chooseLoginMethod(menu, ['telegramMethodIntro', 'telegramMethodQr', 'telegramMethodCode']);
    if (method === undefined) return false;
    let picked: LoginMethod = method;
    if (method === 'qr') {
      const gate = await qrGate(menu, app, 'qrGateAltTelegram');
      if (gate === 'back') return false;
      if (gate === 'alt') picked = 'code';
    }
    choice.push('--method', picked);
    hint = picked === 'qr' ? 'hintTelegramQr' : 'hintTelegram';
  } else {
    if (account === undefined) {
      stepHeader(menu, 1, 2, 'loginStepAccount');
      account = await askAccountName(menu);
      if (account === undefined) return false;
    }
    if (replaceSession !== true && !(await confirmRelogin(menu, cfg, app, account))) return false;
    stepHeader(menu, 2, 2, 'loginStepLink');
    if (app === 'whatsapp') {
      // The pairing code is first and the default: it linked a real phone on the first try, while a QR link only completes when
      // WhatsApp accepts the re-drawn code after a scan (see the adapter), which has not been confirmed on a phone yet.
      const qrNeed = qrWindowNeed(QR_MAX_MODULES.whatsapp, qrStreamFor(menu), host.env);
      const method = await chooseLoginMethod(menu, ['whatsappMethodIntro', 'whatsappMethodCode', 'whatsappMethodQr'], ['code', 'qr'], {
        whatsappMethodCode: t(menu, 'whatsappMethodCodeDetail'),
        whatsappMethodQr: t(menu, 'whatsappMethodQrDetail', { need: `${qrNeed.columns} x ${qrNeed.rows}` }),
      });
      if (method === undefined) return false;
      let phone: string | undefined;
      if (method === 'qr') {
        const gate = await qrGate(menu, app, 'qrGateAltWhatsapp');
        if (gate === 'back') return false;
        if (gate === 'ok') choice.push('--method', 'qr');
      }
      if (method === 'code' || (method === 'qr' && choice.length === 0)) {
        phone = await askWhatsappPhone(menu, cfg);
        if (phone === undefined) return false;
        choice.push('--method', 'code', '--phone', phone);
      }
      hint = undefined;
    } else if (app === 'zalo' || app === 'line') {
      // QR is the only way in; the gate still names the size needed and lets the user retry or stop.
      if ((await qrGate(menu, app, undefined)) === 'back') return false;
    }
  }

  // WhatsApp and Zalo print their own instructions together with the code; Telegram, Viber and LINE need an introduction.
  if (hint !== undefined) say(t(menu, hint));
  const result = await runCommand(menu, ['login', app, '--account', account, ...choice, '--lang', menu.lang]);
  reportCommandResult(menu, result);
  // A successful login already printed its own "Logged in ..." line (the command does, in the menu's language); 130: the user went back.
  if (result.code !== 0 && result.code !== 130) say(t(menu, 'loginFailed', { app, account }));
  return result.code === 0;
}

/** "2 Log in an app account", also opened from the accounts list and from a check that has no account to use. */
export async function loginScreen(menu: MenuContext, params: LoginParams): Promise<Nav> {
  const cfg = configOrReport(menu);
  if (cfg === undefined) return back;
  const app = params.app ?? (await chooseLoginApp(menu, loggedInApps(cfg)));
  if (app === undefined || !(await loginFlow(menu, cfg, app, params))) return back;
  if (params.then !== undefined) return replace(params.then);
  menu.say(t(menu, 'loginNextStep'));
  return back;
}
