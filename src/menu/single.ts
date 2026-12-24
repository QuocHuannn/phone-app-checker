import { APP_SCOPE } from '../adapters/index.ts';
import { translator, type Lang, type Translator } from '../i18n/index.ts';
import { normalizePhone } from '../phone.ts';
import type { NoAnswer, SingleAnswer } from '../single-check.ts';
import type { App, PhoneNumber } from '../types.ts';
import { formatLocalTime, type Ui } from '../ui.ts';
import { configOrReport, shown, t, type MenuContext } from './context.ts';
import { appChoices, roomCell, shouldRetry, showNoAccounts, whyNotAsked, type AppChoice } from './lookup.ts';
import { back, go, type Nav } from './nav.ts';
import { askText } from './prompts.ts';
import { runSingleCheck } from './run.ts';
import { pickMany, showPanel, type Panel, type PanelRow, type Text } from './widgets.ts';

/** `+84901234567 (Việt Nam)`; some numbers belong to no country. */
export function describeNumber({ e164, country }: PhoneNumber, lang: Lang): string {
  return country === '' ? e164 : `${e164} (${new Intl.DisplayNames(lang, { type: 'region' }).of(country)})`;
}

/** Why `app` cannot be asked about `phone`. */
const whyOff = (choice: AppChoice, phone: PhoneNumber, tr: Translator): string | undefined =>
  APP_SCOPE[choice.app](phone) ? whyNotAsked(choice, tr) : tr('oneWhyScope');

/** How the number was understood, and which apps can be asked about it. */
export function singleAppsPanel(
  { typed, phone, choices }: { typed: string; phone: PhoneNumber; choices: readonly AppChoice[] },
  ui: Ui,
  lang: Lang,
  now: number,
): Panel<App> {
  const tr = translator(lang);
  return {
    title: tr('oneTitle'),
    body: [tr('oneUnderstood', { typed: shown(typed), number: describeNumber(phone, lang) }), tr('oneRetype')],
    columns: [{ title: tr('dashColApp') }, { title: tr('oneColRoom') }],
    rows: choices.map((choice): PanelRow<App> => {
      const off = whyOff(choice, phone, tr);
      return { value: choice.app, cells: [choice.app, off ?? roomCell(choice, ui, tr, now)], ...(off === undefined ? {} : { off }) };
    }),
    notes: [tr('oneLimitNote')],
  };
}

const WHY = {
  out_of_scope: 'oneWhyScope',
  no_account: 'oneWhyAccount',
  resting: 'oneWhyResting',
  daily_cap: 'oneWhyUsedUp',
  stopped: 'oneWhyStopped',
  failed: 'oneWhyFailed',
} as const satisfies Record<NoAnswer, string>;

function answerRow({ app, answer, reason = 'failed', checkedAt, saved, older, resumeAt }: SingleAnswer, ui: Ui, tr: Translator, now: number): PanelRow<never> {
  const at = checkedAt === undefined ? '' : formatLocalTime(checkedAt, tr, now);
  if (answer !== undefined) {
    const text: Text = answer === 'yes' ? { text: tr('xlsxYes'), paint: ui.green } : tr('xlsxNotFound');
    return { cells: [app, text, tr(saved ? 'oneSavedAt' : 'oneAskedAt', { time: at })] };
  }
  const details = [
    tr(WHY[reason]),
    ...(resumeAt === undefined ? [] : [tr('oneAgainFrom', { time: formatLocalTime(resumeAt, tr, now) })]),
    ...(older === undefined ? [] : [tr(older === 'yes' ? 'oneOlderYes' : 'oneOlderNotFound', { time: at })]),
  ];
  const text: Text = reason === 'out_of_scope' ? tr('xlsxNotApplicable') : { text: tr('xlsxUnknown'), paint: ui.yellow };
  return { cells: [app, text, details.join(', ')] };
}

/** The answers in words, app by app. */
export function singleResultPanel(phone: PhoneNumber, answers: readonly SingleAnswer[], ui: Ui, tr: Translator, now: number): Panel<'another' | 'accounts' | 'done'> {
  const missing = answers.filter(({ answer, reason }) => answer === undefined && reason !== 'out_of_scope');
  return {
    // The person has just typed this number, so it is not masked: they can see that it is the right one.
    title: tr('oneResultTitle', { number: phone.e164 }),
    tone: missing.length > 0 ? 'warn' : 'ok',
    columns: [{ title: tr('dashColApp') }, { title: tr('oneColAnswer') }, { title: tr('oneColDetails') }],
    rows: answers.map((answer) => answerRow(answer, ui, tr, now)),
    notes: [
      ...(answers.some(({ answer }) => answer === 'not_found') ? [tr('xlsxNoteNotFound')] : []),
      ...(missing.some(({ resumeAt }) => resumeAt !== undefined) ? [tr('oneNoWaiting')] : []),
    ],
    actions: [
      { value: 'another', label: tr('oneAnother') },
      ...(missing.some(({ reason }) => reason === 'no_account') ? [{ value: 'accounts' as const, label: tr('oneSeeAccounts') }] : []),
      { value: 'done', label: tr('oneDone') },
    ],
  };
}

/** Where to go after a number: to the next one, back to its apps, or to another screen. */
type Next = 'number' | 'apps' | Nav;

/** The consent, the lookup and its answers. The consent is asked every time, also after a failed try: it is about this person. */
async function lookUp(menu: MenuContext, phone: PhoneNumber, apps: readonly App[]): Promise<Next> {
  const tr = translator(menu.lang);
  for (;;) {
    const consent = await showPanel<boolean>(menu, {
      title: tr('oneConsentTitle'),
      body: [tr('oneConsentAsk'), '', tr('oneWillAsk', { number: describeNumber(phone, menu.lang), apps: apps.join(', ') })],
      // The first one is highlighted: Enter alone never looks anybody up.
      actions: [
        { value: false, label: tr('oneConsentNo') },
        { value: true, label: tr('oneConsentYes') },
      ],
    });
    if (consent === undefined) return 'apps';
    if (!consent.value) {
      menu.say(tr('oneNotAsked'));
      return 'number';
    }
    menu.say(`${tr('oneAsking', { number: phone.e164, apps: apps.join(', ') })} ${tr('oneStopHint')}`);
    const result = await runSingleCheck(menu, phone, apps);
    if (result.answers === undefined) {
      if (await shouldRetry(menu, result)) continue;
      return 'number';
    }
    const next = await showPanel(menu, singleResultPanel(phone, result.answers, menu.ui, tr, menu.now()));
    if (next?.value === 'another') return 'number';
    return next?.value === 'accounts' ? go('accounts') : back;
  }
}

/** The apps to ask about one number, then the lookup. */
async function checkNumber(menu: MenuContext, typed: string, phone: PhoneNumber, choices: readonly AppChoice[]): Promise<Exclude<Next, 'apps'>> {
  const tr = translator(menu.lang);
  const panel = singleAppsPanel({ typed, phone, choices }, menu.ui, menu.lang, menu.now());
  const usable = choices.filter((choice) => whyOff(choice, phone, tr) === undefined);
  if (usable.length === 0) {
    const result = await showPanel<'another'>(menu, {
      title: panel.title,
      tone: 'warn',
      body: panel.body,
      columns: panel.columns,
      rows: panel.rows?.map(({ cells }) => ({ cells })),
      notes: [tr('oneNoApp')],
      actions: [{ value: 'another', label: tr('oneAnother') }],
    });
    return result === undefined ? back : 'number';
  }
  let ticked = usable.filter(({ enabled }) => enabled).map(({ app }) => app);
  for (;;) {
    const apps = await pickMany(menu, () => panel, { ticked, required: tr('appsPickNone') });
    if (apps === undefined) return 'number';
    ticked = apps;
    const next = await lookUp(menu, phone, apps);
    if (next !== 'apps') return next;
  }
}

/** "2 Check one number": the number, the apps, the consent, the answers; then the next number. */
export async function singleScreen(menu: MenuContext): Promise<Nav> {
  const cfg = configOrReport(menu);
  if (cfg === undefined) return back;
  const tr = translator(menu.lang);
  let isFirst = true;
  for (;;) {
    const choices = appChoices(menu.data);
    if (choices.every((choice) => whyNotAsked(choice, tr) !== undefined)) return showNoAccounts(menu, tr('oneTitle'), choices, go('single'));
    if (isFirst) for (const line of [tr('oneIntro'), tr('oneNoTrace'), '']) menu.say(line);
    isFirst = false;
    const typed = await askText(menu, {
      question: tr('trialColPhone'),
      problem: (answer) => (normalizePhone(answer, cfg.defaultRegion) === null ? t(menu, 'numberInvalid') : undefined),
    });
    const phone = typed === undefined ? null : normalizePhone(typed, cfg.defaultRegion);
    if (typed === undefined || phone === null) return back;
    const next = await checkNumber(menu, typed, phone, choices);
    if (next !== 'number') return next;
  }
}
