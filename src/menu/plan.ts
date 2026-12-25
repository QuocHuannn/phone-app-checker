import { safeLabel } from '../csv.ts';
import { combineEstimates } from '../estimate.ts';
import type { Translator } from '../i18n/index.ts';
import type { AppPlan } from '../plan.ts';
import { isWorkbookPath } from '../report.ts';
import { wrapAfter } from '../select.ts';
import type { App } from '../types.ts';
import { displayWidth, formatDuration, formatLocalTime, wrap, type Paint, type Ui } from '../ui.ts';
import { columnLabel, consentLookingColumn } from './columns.ts';
import type { CheckPlan, Job } from './data.ts';
import type { Panel, PanelAction, PanelColumn, PanelRow, Text } from './widgets.ts';

/** What the user can do with a plan. */
export type PlanAction = 'start' | 'wait' | 'apps' | 'column' | 'consent' | 'unclear' | 'sheet' | 'place' | 'more' | 'login';

/** Everything the plan screen shows, as plain data. */
export interface PlanView {
  plan: CheckPlan;
  /** The apps the check would ask, a part of those in the plan. */
  ticked: readonly App[];
  /** Apps turned off in the settings. */
  off: ReadonlySet<App>;
  /** Names that can be shown: the list, and where the result goes. */
  listName: string;
  resultName: string;
  /** The folder of the result is copied to the cloud. Many office computers do that with the Desktop, unknown to the user. */
  isSynced?: boolean;
  /** The user agreed to replace the file that is there. */
  force: boolean;
  /** Why the result cannot be saved there. */
  placeProblem?: string | undefined;
  /** The job this goes on with. */
  job?: Job | undefined;
  /** What the last answer led to. */
  notice?: string | undefined;
  /** The result is only written again: nobody is looked up. */
  isRebuild?: boolean;
}

const tickedApps = ({ plan, ticked }: Pick<PlanView, 'plan' | 'ticked'>): AppPlan[] => plan.apps.filter(({ app }) => ticked.includes(app));

/** `khoảng 28 phút`, or `khoảng 4 ngày` when the daily limits spread the work over days. */
function finishCell(plan: AppPlan, at: number, ui: Ui, tr: Translator): Text {
  const { finishAt, stopping, today } = plan.estimate;
  if (plan.toAsk === 0) return tr('planNothingToAsk');
  if (finishAt === undefined) return '-';
  if ((stopping?.days ?? 1) > 1 && today < plan.toAsk) return { text: tr('durationAbout', { time: tr('durationDays', { count: stopping?.days ?? 1 }) }), paint: ui.yellow };
  return tr('durationAbout', { time: formatDuration(finishAt - at, tr) });
}

function appColumns(tr: Translator): PanelColumn[] {
  return [
    { title: tr('dashColApp') },
    { title: tr('planColAsk').toLocaleUpperCase(), align: 'right' },
    { title: tr('planColReused').toLocaleUpperCase(), align: 'right' },
    { title: tr('planColPerDay').toLocaleUpperCase(), align: 'right' },
    { title: tr('planColFinish').toLocaleUpperCase() },
  ];
}

const numbersOf = ({ toAsk, reused, dailyCap }: AppPlan): string[] => [toAsk, reused, dailyCap].map(String);

/** The table of the plan: each app with its tick, the ones left out dimmed and with the reason. */
function planRows({ plan, ticked, off }: PlanView, ui: Ui, tr: Translator): PanelRow<never>[] {
  return plan.apps.map((app) => {
    const isTicked = ticked.includes(app.app);
    const name = `${isTicked ? ui.icons.ticked : ui.icons.unticked} ${app.app}`;
    if (isTicked) return { cells: [name, ...numbersOf(app), finishCell(app, plan.at, ui, tr)] };
    const why = app.accounts === 0 ? tr('planAccountDead') : off.has(app.app) ? tr('planAppOff') : tr('planNotChosen');
    return { cells: [name, ...numbersOf(app), why].map((text) => ({ text, paint: ui.dim })) };
  });
}

/** What happens today and what takes longest, in one sentence that promises nothing the limits do not allow. */
export function outlook(view: Pick<PlanView, 'plan' | 'ticked'>, ui: Ui, tr: Translator): Text[] {
  const apps = tickedApps(view);
  if (apps.length === 0 || view.plan.counts.check === 0) return [];
  if (apps.every(({ toAsk }) => toAsk === 0)) return [tr('planAllKnown')];
  const warn = (text: string): Text => ({ text: `${ui.icons.warn} ${text}`, paint: ui.yellow });
  const late = apps
    .filter(({ estimate: { stopping } }) => (stopping?.days ?? 0) > 1)
    .sort((a, b) => (b.estimate.stopping?.days ?? 0) - (a.estimate.stopping?.days ?? 0) || (b.estimate.finishAt ?? 0) - (a.estimate.finishAt ?? 0))[0];
  if (late !== undefined) {
    const count = late.estimate.stopping?.firstRun.numbers ?? 0;
    return [warn(count === 0 ? tr('planLateNow', { app: late.app }) : tr('planLate', { app: late.app, count, left: late.toAsk - count }))];
  }
  const { finishAt, slowest } = combineEstimates(apps.map(({ estimate }) => estimate));
  if (finishAt === undefined || slowest === undefined) return [warn(tr('planEndUnknown'))];
  const clock = formatLocalTime(finishAt, tr, view.plan.at);
  return [apps.filter(({ toAsk }) => toAsk > 0).length === 1 ? tr('planDone', { clock }) : tr('planDoneSlowest', { clock, app: slowest })];
}

/** Why nothing can be started, and why the default start has nothing to do now although waiting would. */
function startProblem(view: PlanView, tr: Translator): { all?: string; now?: string } {
  const { plan, ticked } = view;
  const apps = tickedApps(view);
  if (plan.apps.every(({ accounts }) => accounts === 0)) return { all: tr('planOffNoAccount') };
  if (ticked.length === 0) return { all: tr('planOffNoApp') };
  if (plan.counts.check === 0) return { all: tr('planOffNobody') };
  if (view.placeProblem !== undefined) return { all: tr('planOffPlace') };
  const toAsk = apps.some((app) => app.toAsk > 0);
  return toAsk && apps.every(({ toAsk: left, estimate }) => left === 0 || (estimate.stopping?.firstRun.numbers ?? 0) === 0) ? { now: tr('planOffResting') } : {};
}

function startActions(view: PlanView, tr: Translator): PanelAction<PlanAction>[] {
  const { all, now } = startProblem(view, tr);
  if (view.plan.apps.every(({ accounts }) => accounts === 0)) {
    return [{ value: 'start', label: tr('planStart'), off: tr('planOffNoAccount') }, { value: 'login', label: tr('planLogin') }];
  }
  const apps = tickedApps(view);
  const isLong = apps.some(({ estimate }) => (estimate.stopping?.days ?? 0) > 1);
  const isKnown = all === undefined && apps.every(({ toAsk }) => toAsk === 0);
  const label = tr(isKnown ? 'planStartWrite' : isLong ? 'planStartToday' : 'planStart');
  const reason = all ?? now;
  return [
    { value: 'start', label, ...(reason === undefined ? {} : { off: reason }) },
    // When it ends today anyway, waiting is no other choice.
    ...(isLong && all === undefined ? [{ value: 'wait' as const, label: tr('planStartWait') }] : []),
  ];
}

function changeActions({ plan: { input, apps } }: PlanView, tr: Translator): PanelAction<PlanAction>[] {
  return [
    ...(apps.length > 1 || apps.some(({ accounts }) => accounts > 0) ? [{ value: 'apps' as const, label: tr('planPickApps') }] : []),
    ...(input.titles.length > 1 ? [{ value: 'column' as const, label: tr('planPickColumn') }, { value: 'consent' as const, label: tr('planPickAgree') }] : []),
    ...((input.consent?.unclear.length ?? 0) > 0 ? [{ value: 'unclear' as const, label: tr('planPickUnclear') }] : []),
    ...(input.sheet === undefined ? [] : [{ value: 'sheet' as const, label: tr('planPickSheet') }]),
    { value: 'place', label: tr('planPickPlace') },
  ];
}

/** Columns or answers named in a warning; all of them are in the list to choose from. */
const NAMED = 3;

const named = (names: readonly string[], count = names.length): string => `${names.slice(0, NAMED).join(', ')}${count > NAMED ? ', ...' : ''}`;

/** What about the way the list is read the user should look at again before anybody is looked up. */
function doubts({ plan: { input, counts, storedWithoutConsent } }: PlanView, tr: Translator): string[] {
  const { consent, otherPhoneColumns, someoneElse, titles } = input;
  return [
    ...(someoneElse ? [tr('planSomeoneElse', { title: columnLabel(tr, input.column, input.columnNumber) })] : []),
    ...(otherPhoneColumns.length > 0 ? [tr('planOtherPhones', { list: named(otherPhoneColumns.map((column) => columnLabel(tr, titles[column - 1] ?? '', column))) })] : []),
    ...(counts.invalid * 2 > counts.rows ? [tr('planManyWrong')] : []),
    ...(consent === undefined || consent.unclear.length === 0
      ? []
      : [tr('planUnclear', { count: consent.rows.unclear, list: named(consent.unclear.map(({ text }) => `"${safeLabel(text)}"`), consent.unclearKinds) })]),
    ...((consent?.conflicts ?? 0) > 0 ? [tr('consentConflicts', { count: consent?.conflicts ?? 0 })] : []),
    ...(storedWithoutConsent > 0 ? [tr('consentStored', { count: storedWithoutConsent })] : []),
  ];
}

/** Inside the frame of `panelLines`; a numbered list has none. */
const widthOf = (ui: Ui): number => (ui.rich ? Math.min(ui.columns - 1, 100) - 2 : ui.columns - 1);

/** The file, its columns, the numbers and the result, each value under the other. */
function facts(view: PlanView, ui: Ui, tr: Translator): Text[] {
  const { plan, listName, resultName, force, isRebuild = false } = view;
  const { input, counts, target } = plan;
  const { consent, sheet } = input;
  const name = isWorkbookPath(target.path) ? tr('planWithCsv', { name: resultName }) : resultName;
  const state = force ? tr('planResultReplace') : target.state === 'update' ? tr('planResultUpdate') : target.state === 'new' || target.state === 'blocked' ? undefined : tr('planResultTaken');
  const offer = consent === undefined ? consentLookingColumn(input) : undefined;
  const agreed =
    consent !== undefined
      ? tr(isRebuild ? 'remakeLeftOut' : 'planAgreeLeftOut', { title: columnLabel(tr, consent.title, consent.column), count: counts.noConsent })
      : offer === undefined || isRebuild
        ? tr(isRebuild ? 'remakeAgreeNone' : 'planAgreeNone')
        : `${ui.icons.warn} ${tr('planAgreeOffer', { title: columnLabel(tr, input.titles[offer - 1] ?? '', offer) })}`;
  const lines: [label: string, value: string, paint: Paint][] = [
    [tr('planLabelList'), sheet === undefined ? listName : tr('excelFileSheet', { file: listName, sheet: safeLabel(sheet.name) }), String],
    [tr('planLabelColumn'), columnLabel(tr, input.hasHeader ? input.column : '', input.columnNumber), String],
    [tr('planLabelAgree'), agreed, offer === undefined ? String : ui.yellow],
    [tr('planLabelRows'), consent === undefined ? tr('planCounts', counts) : tr('planCountsAgree', counts), String],
    [tr('planLabelResult'), state === undefined ? name : `${name}, ${state}`, String],
  ];
  const indent = Math.max(...lines.map(([label]) => displayWidth(label))) + 3;
  return lines.flatMap(([label, value, paint]) => wrapAfter(`${label}${' '.repeat(indent - displayWidth(label))}`, value, widthOf(ui)).map((text) => ({ text, paint })));
}

/** What the user has to know about the job that goes on. */
function jobLines({ plan, job }: PlanView, tr: Translator): string[] {
  if (job === undefined) return [];
  const time = formatLocalTime(job.startedAt, tr, plan.at);
  return [
    tr(job.interrupted ? 'planJobCut' : 'planJobSince', { time }),
    ...(job.file === 'changed' ? [tr('planJobChanged', { before: job.rows, rows: plan.counts.rows })] : []),
  ];
}

/** The one screen before a check: what is read, what each app has to do, how long that takes, where the result goes. */
export function planPanel(view: PlanView, ui: Ui, tr: Translator): Panel<PlanAction> {
  const { plan, job, notice, placeProblem } = view;
  const warn = (text: string): Text => ({ text: `${ui.icons.warn} ${text}`, paint: ui.yellow });
  const about = [...jobLines(view, tr), ...facts(view, ui, tr)];
  const warnings = [
    ...(notice === undefined ? [] : [notice]),
    ...doubts(view, tr),
    ...(placeProblem === undefined ? [] : [placeProblem]),
    ...(plan.target.isOpen ? [tr('planResultOpen')] : []),
  ].map(warn);
  const notes: Text[] = [
    ...outlook(view, ui, tr),
    ...tickedApps(view).flatMap(({ app, outOfScope }) => (outOfScope > 0 ? [tr('planForeign', { app, count: outOfScope })] : [])),
    ...(plan.workbookProblem === undefined ? [] : [tr('planTooBig')]),
    ...(view.isSynced === true ? [tr('planSynced')] : []),
    tr('planOnlyAgreed'),
  ];
  const starts = startActions(view, tr);
  const changes = changeActions(view, tr);
  // The table with its titles, the frame and the line of keys, then every other line as it is wrapped.
  const height = [...about, ...warnings, ...notes].reduce((sum, line) => sum + wrap(typeof line === 'string' ? line : line.text, widthOf(ui)).length, plan.apps.length + 1 + 3) + starts.length;
  // In a low window one choice stands for all the changes. Where that is not enough, what the list looks like goes below:
  // the end of the text is what has to be scrolled to.
  const isTight = ui.rich && height + changes.length > ui.rows - 1;
  const isCut = isTight && height + 1 > ui.rows - 1;
  const isWarning = (line: Text): boolean => typeof line !== 'string' && line.paint === ui.yellow;
  return {
    title: tr(job === undefined ? 'planTitle' : 'planTitleJob'),
    body: isCut ? [...about.filter(isWarning), ...warnings] : [...about, ...warnings],
    columns: appColumns(tr),
    rows: planRows(view, ui, tr),
    notes: isCut ? [...notes, ...about.filter((line) => !isWarning(line))] : notes,
    actions: [...starts, ...(isTight ? [{ value: 'more' as const, label: tr('planPickMore') }] : changes)],
  };
}

/** The one screen before a result is written again: whose answers go into it, read from which columns, and where it goes. */
export function rebuildPanel(plain: PlanView, ui: Ui, tr: Translator): Panel<PlanAction> {
  const view: PlanView = { ...plain, isRebuild: true };
  const { plan, notice, placeProblem } = view;
  const warn = (text: string): Text => ({ text: `${ui.icons.warn} ${text}`, paint: ui.yellow });
  const off = plan.counts.check === 0 ? tr('planOffNobody') : placeProblem === undefined ? undefined : tr('planOffPlace');
  return {
    title: tr('remakeTitle'),
    body: [
      ...facts(view, ui, tr),
      ...[...(notice === undefined ? [] : [notice]), ...doubts(view, tr), ...(placeProblem === undefined ? [] : [placeProblem]), ...(plan.target.isOpen ? [tr('planResultOpen')] : [])].map(warn),
    ],
    notes: [tr('remakeAsksNobody')],
    actions: [{ value: 'start', label: tr('planStartWrite'), ...(off === undefined ? {} : { off }) }, ...changeActions(view, tr)],
  };
}

/** The changes on a screen of their own, with what they change. */
export function morePanel(view: PlanView, ui: Ui, tr: Translator): Panel<PlanAction> {
  return { title: tr('planPickTitle'), body: facts(view, ui, tr), actions: changeActions(view, tr) };
}

/** The apps to tick; the sentence below the table follows every tick. */
export function appsPanel(view: Pick<PlanView, 'plan' | 'off'>, ticked: readonly App[], ui: Ui, tr: Translator): Omit<Panel<App>, 'actions'> {
  // The ticks need room: a narrow window goes without the saved answers, which the plan shows.
  const inRoom = <T>(cells: readonly T[]): T[] => cells.filter((_, column) => column !== 2 || ui.columns >= 72);
  return {
    title: tr('appsTitle'),
    columns: inRoom(appColumns(tr)),
    rows: view.plan.apps.map((app): PanelRow<App> => ({
      value: app.app,
      cells: inRoom<Text>([app.app, ...numbersOf(app), finishCell(app, view.plan.at, ui, tr)]),
      ...(app.accounts === 0 ? { off: tr('planAccountDead') } : view.off.has(app.app) ? { detail: [tr('planTickOff')] } : {}),
    })),
    notes: outlook({ plan: view.plan, ticked }, ui, tr),
  };
}
