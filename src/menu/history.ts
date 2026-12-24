import { basename } from 'node:path';
import { openRunHistory, readReportRows, stampOf, summaryOf, type RunEntry } from '../history.ts';
import { translator, type Translator } from '../i18n/index.ts';
import { inputState, isRunning } from '../job.ts';
import { summarize, type ReportSummary } from '../report.ts';
import { safeStat } from '../safe-stat.ts';
import { formatLocalTime, type Ui } from '../ui.ts';
import { fileActions, fileChoices, progressOf, resultTable, tableNotes, useFile, type AppResult, type FileAction } from './closing.ts';
import { configOrReport, shown, type MenuContext } from './context.ts';
import { choiceOf, type Job } from './data.ts';
import { back, go, replace, type Nav } from './nav.ts';
import { showPanel, type Panel, type PanelRow, type Text } from './widgets.ts';

/** An earlier check as the screens show it. */
export interface SavedRun {
  run: RunEntry;
  /**
   * `running`: in another window, now. `interrupted`: ended before it wrote its result. `unread`: recorded by a version
   * that kept no numbers, so only the result file can tell.
   */
  state: 'counted' | 'running' | 'interrupted' | 'unread';
  /** The numbers the run ended with; only when `counted`. */
  summary: ReportSummary | undefined;
  /** The result file, compared with what the run wrote. */
  file: 'same' | 'changed' | 'missing';
}

/** A file that can be looked at; permission errors, ENOTDIR and link loops all read as absent. */
const fileExists = (path: string): boolean => safeStat(path)?.isFile() === true;

function savedRun(run: RunEntry, dataDir: string): SavedRun {
  const { counts, reportStamp, report } = run;
  let file: SavedRun['file'] = 'missing';
  if (fileExists(report)) {
    const stamp = stampOf(report);
    file = reportStamp === undefined || (stamp?.size === reportStamp.size && stamp.mtimeMs === reportStamp.mtimeMs) ? 'same' : 'changed';
  }
  if (counts !== undefined) return { run, state: 'counted', summary: summaryOf(counts), file };
  return { run, state: run.id === undefined ? 'unread' : isRunning(run, dataDir) ? 'running' : 'interrupted', summary: undefined, file };
}

const resultsOf = ({ perApp, stale }: ReportSummary, { apps }: RunEntry): AppResult[] =>
  apps.map((app) => {
    const { yes, not_found: notFound, unknown, skipped } = perApp[app];
    return { app, yes, notFound, unknown, skipped, stale: stale[app] };
  });

/** How complete a run is, in a few words. */
function standing({ run, state, summary }: SavedRun, ui: Ui, tr: Translator): Text {
  if (state === 'running') return tr('savedRunning');
  if (state === 'interrupted') return { text: tr('savedInterrupted'), paint: ui.yellow };
  if (summary === undefined) return tr('savedUnread');
  const { done, total } = progressOf(resultsOf(summary, run));
  return done === total ? { text: tr('savedAll', { total }), paint: ui.green } : { text: tr('savedPart', { done, total }), paint: ui.yellow };
}

/** What is wrong with the result file of a run, if anything. A run without a result has none to miss. */
function fileProblem({ state, file }: SavedRun, tr: Translator): string | undefined {
  if (state === 'running' || state === 'interrupted' || file === 'same') return undefined;
  return tr(file === 'missing' ? 'historyReportMissing' : 'historyReportChanged');
}

export type SavedChoice = SavedRun | 'remake';

/** The earlier checks, newest first. */
export function savedRunsPanel(runs: readonly SavedRun[], ui: Ui, tr: Translator, now: number): Panel<SavedChoice> {
  return {
    title: tr('historyTitle'),
    body: [tr(runs.length === 0 ? 'historyEmpty' : 'savedIntro')],
    ...(runs.length === 0 ? {} : { columns: [{ title: tr('savedColWhen') }, { title: tr('savedColList') }, { title: tr('dashColApp') }, { title: tr('savedColResult') }] }),
    rows: runs.map((saved): PanelRow<SavedChoice> => {
      const { run } = saved;
      const problem = fileProblem(saved, tr);
      return {
        value: saved,
        cells: [formatLocalTime(run.at, tr, now), shown(basename(run.csv)), run.apps.join(', '), standing(saved, ui, tr)],
        ...(problem === undefined ? {} : { detail: [problem] }),
      };
    }),
    actions: [{ value: 'remake', key: 'R', label: tr('savedRemake') }],
    enterLabel: tr('savedEnter'),
  };
}

export type SavedAction = FileAction | 'continue' | 'remake' | 'log';

export interface SavedRunFacts extends SavedRun {
  /** The rest of this check can still be done. */
  canContinue: boolean;
  /** The log of the run is still there. */
  hasLog: boolean;
  files: readonly FileAction[];
  notice?: Text | undefined;
}

/** One earlier check with its own numbers, whatever became of its files. */
export function savedRunPanel(facts: SavedRunFacts, ui: Ui, tr: Translator, now: number): Panel<SavedAction> {
  const { run, state, summary, file, canContinue, hasLog, files, notice } = facts;
  const results = summary === undefined ? [] : resultsOf(summary, run);
  const { done, total } = progressOf(results);
  const problem = fileProblem(facts, tr);
  const hasResult = state === 'counted' || state === 'unread';
  // What the run left out for want of consent was not written down, so it is only known when no consent was asked for.
  const withheld = run.input !== undefined && run.input.consentColumn === undefined ? 0 : undefined;
  return {
    title: `${shown(basename(run.csv))} · ${formatLocalTime(run.at, tr, now)}`,
    tone: summary !== undefined && done === total && file === 'same' ? 'ok' : 'warn',
    body: [
      ...(notice === undefined ? [] : [notice]),
      ...(problem === undefined ? [] : [{ text: `${ui.icons.warn} ${problem}`, paint: ui.yellow }]),
      ...(summary === undefined ? [] : [tr('savedNumbers', { rows: run.rows, valid: summary.valid, invalid: summary.invalid, done, total })]),
      ...(state === 'running' ? [tr('savedRunningWhy')] : state === 'interrupted' ? [tr('savedInterruptedWhy')] : state === 'unread' && file !== 'missing' ? [tr('historyFromFile')] : []),
    ],
    ...(summary === undefined ? {} : resultTable(results, ui, tr)),
    notes: [
      ...tableNotes(results, withheld, ui, tr),
      ...(hasResult && file !== 'missing' ? [tr('closeFile', { path: shown(run.report) })] : []),
      ...(hasLog ? [{ text: tr('dashDetailsFile', { path: shown(run.log) }), paint: ui.dim }] : []),
    ],
    actions: [
      ...(hasResult && file !== 'missing' ? fileChoices(files, tr) : []),
      ...(canContinue ? [{ value: 'continue' as const, key: 'C', label: tr('savedContinue') }] : []),
      ...(state === 'running' ? [] : [{ value: 'remake' as const, key: 'R', label: tr('savedRemakeThis') }]),
      ...(hasLog && files.includes('reveal') ? [{ value: 'log' as const, key: 'L', label: tr('savedLog') }] : []),
    ],
  };
}

/** One run until the user leaves it; `undefined`: back to the list. */
async function openRun(menu: MenuContext, saved: SavedRun, job: Job | undefined): Promise<Nav | undefined> {
  const { run } = saved;
  let facts: SavedRunFacts = { ...saved, canContinue: job !== undefined, hasLog: run.log !== '' && fileExists(run.log), files: fileActions(menu) };
  if (saved.state === 'unread' && saved.file !== 'missing') {
    try {
      facts = { ...facts, summary: summarize(readReportRows(run.report)) };
    } catch {
      // Another file stands there by now.
      facts = { ...facts, file: 'missing' };
    }
  }
  let focus: SavedAction | undefined;
  for (;;) {
    const picked = await showPanel(menu, savedRunPanel(facts, menu.ui, translator(menu.lang), menu.now()), { focus });
    focus = picked?.value;
    switch (focus) {
      case 'open':
      case 'reveal':
        facts = { ...facts, notice: await useFile(menu, focus, run.report) };
        break;
      case 'log':
        facts = { ...facts, notice: await useFile(menu, 'reveal', run.log) };
        break;
      case 'continue':
        // In place of this list: after the check the main menu follows, as its closing screen says.
        return replace(go('check', { job }));
      case 'remake':
        // In a list that was changed the columns may stand elsewhere.
        return go('rebuild', { list: run.input !== undefined && inputState(run) === 'same' ? choiceOf(run.csv, run.input) : { path: run.csv } });
      default:
        return undefined;
    }
  }
}

/** The last twenty checks, newest first: Enter shows one with its own numbers and what can be done with it. */
export async function historyScreen(menu: MenuContext): Promise<Nav> {
  const cfg = configOrReport(menu);
  if (cfg === undefined) return back;
  let last = 0;
  for (;;) {
    // Read again each time: a check in another window may have ended, and a file may be gone.
    const runs = (openRunHistory(cfg.dataDir)?.list() ?? []).map((run) => savedRun(run, cfg.dataDir));
    const picked = await showPanel<SavedChoice>(menu, savedRunsPanel(runs, menu.ui, translator(menu.lang), menu.now()), { focus: runs[last] });
    if (picked === undefined) return back;
    const { value } = picked;
    if (value === 'remake') return go('rebuild');
    last = runs.indexOf(value);
    const job = await menu.data.lastJob();
    const nav = await openRun(menu, value, job?.id === value.run.id ? job : undefined);
    if (nav !== undefined) return nav;
  }
}
