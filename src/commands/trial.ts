import { basename, resolve } from 'node:path';
import type { Command } from 'commander';
import type { Config } from '../config.ts';
import { describeConsent } from '../csv.ts';
import { translator, type Translator } from '../i18n/index.ts';
import { runLookups } from '../lookup-run.ts';
import { leftReasons } from '../outcome.ts';
import { ProgressRenderer } from '../progress.ts';
import { padDisplay } from '../report.ts';
import { describeRun } from '../scheduler.ts';
import { parseTrial, readTrialTable, scoreTrial, TRIAL_MIN_ANSWERS, TRIAL_MIN_EACH, trialScope, writeTrialTemplate, type TrialScore } from '../trial.ts';
import { APPS, type App } from '../types.ts';
import { displayWidth, formatLocalTime } from '../ui.ts';
import { UserError } from '../user-error.ts';
import type { CommandContext } from './context.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

interface TrialOptions {
  template?: string;
  apps?: string;
  column?: string;
  sheet?: string;
  consentColumn?: string;
  consentYes?: string;
  askAgain?: boolean;
  wait: boolean;
}

/** One line per app, then what the figures mean and which rows to look at. */
function describeScores(scores: readonly TrialScore[], tr: Translator): string[] {
  const table = [
    [tr('cliColApp'), tr('trialColAsked'), tr('trialColJudged'), tr('trialColAgree'), tr('trialColWrongYes'), tr('trialColWrongNotFound'), tr('trialColUnknown')],
    ...scores.map((score) => [
      score.app,
      ...[score.asked, score.judged, score.agree, score.wrongYes.length, score.wrongNotFound.length, score.unknown.length].map(String),
    ]),
  ];
  const widths = (table[0] ?? []).map((_, column) => Math.max(...table.map((row) => displayWidth(row[column] ?? ''))));
  const lines = table.map((row) => row.map((cell, column) => padDisplay(cell, widths[column] ?? 0, column === 0 ? 'left' : 'right')).join('  '));
  for (const { app, judged, wrongYes, wrongNotFound, unknown, outOfScope, verdict } of scores) {
    const verdictText = {
      wrong: () => tr('trialVerdictWrong', { app, wrong: wrongYes.length + wrongNotFound.length, judged }),
      right: () => tr('trialVerdictRight', { app, judged }),
      too_few: () => tr('trialVerdictTooFew', { app, judged, least: TRIAL_MIN_ANSWERS, each: TRIAL_MIN_EACH }),
      no_answer: () => tr('trialVerdictNoAnswer', { app }),
    }[verdict];
    lines.push('', verdictText());
    if (wrongNotFound.length > 0) lines.push(`  ${tr('trialRowsWrongNotFound', { rows: wrongNotFound.join(', ') })}`);
    if (wrongYes.length > 0) lines.push(`  ${tr('trialRowsWrongYes', { rows: wrongYes.join(', ') })}`);
    if (unknown.length > 0) lines.push(`  ${tr('trialRowsUnknown', { rows: unknown.join(', ') })}`);
    if (outOfScope.length > 0) lines.push(`  ${tr('trialRowsOutOfScope', { rows: outOfScope.join(', ') })}`);
  }
  const saved = scores.reduce((sum, score) => sum + score.saved, 0);
  if (saved > 0) lines.push('', tr('trialSaved', { count: saved }));
  return lines;
}

export function registerTrial(program: Command, context: CommandContext): void {
  const { guarded, config, lang, log, print, now, shownPath, display, loadAdapter, sleep, random, exit } = context;

  function writeTemplate(cfg: Config, path: string, flag: string | undefined, tr: Translator): void {
    writeTrialTemplate(path, context.resolveApps(cfg, flag), tr);
    print([tr('trialTemplateWritten', { path: shownPath(resolve(path)) }), tr('trialTemplateHow')].join('\n'));
  }

  program
    .command('trial [file]')
    .description('Compare the apps with answers you already know: a CSV or Excel file with a phone column and one column per app (yes, no or empty)')
    .option('--template <file>', 'write an empty trial file to fill in, and stop')
    .option('--apps <list>', 'comma-separated apps to try; default: enabled apps in config')
    .option('--column <name|index>', 'phone column header or 1-based index (default: auto-detect)')
    .option('--sheet <name|index>', 'sheet of an Excel file (default: the only one with phone numbers)')
    .option('--consent-column <name|index>', 'column that says who agreed; only numbers with a clear yes are looked up')
    .option('--consent-yes <values>', 'more answers in that column that mean yes, separated by commas')
    .option('--ask-again', 'ask the apps again even where a recent answer is stored')
    .option('--no-wait', 'stop instead of sleeping when every account is cooling down or at its daily cap')
    .action(guarded(async (file: string | undefined, options: TrialOptions) => {
      const cfg = config();
      const tr = translator(lang());
      if (options.template !== undefined) {
        writeTemplate(cfg, options.template, options.apps, tr);
        return;
      }
      if (file === undefined) throw new UserError('trialNeedsFile', []);
      const { column, sheet, consentColumn, consentYes } = options;
      const table = await readTrialTable(file, { column, sheet, consentColumn, consentYes, defaultRegion: cfg.defaultRegion });
      if (table.consent !== undefined) for (const line of describeConsent(table.consent, tr)) log(line);
      const trial = parseTrial(table, cfg.defaultRegion, tr);
      const inScope = trialScope(trial);
      const known = (app: App): boolean => trial.people.some(({ expected }) => expected[app] !== undefined);
      const apps = context.resolveApps(cfg, options.apps).filter(known);
      if (apps.length === 0) throw new UserError('trialNothingToJudge', []);
      const off = options.apps === undefined ? APPS.filter((app) => known(app) && !apps.includes(app)) : [];
      if (off.length > 0 && !context.embedded) log(tr('trialAppsOff', { apps: off.join(', ') }));
      if (trial.invalidRows.length > 0 && !context.embedded) log(tr('trialInvalidRows', { rows: trial.invalidRows.join(', ') }));
      const numbers = trial.people.map(({ phone }) => phone).filter((phone) => apps.some((app) => inScope(app, phone)));

      const maxAgeMs = options.askAgain === true ? 0 : cfg.maxAgeDays * DAY_MS;
      const ui = context.ui(cfg);
      const mode = display?.isTTY !== true ? undefined : ui.rich ? 'bar' : 'plain';
      const progress =
        display === undefined || mode === undefined
          ? undefined
          : new ProgressRenderer({
              mode,
              ui,
              stream: display,
              line: log,
              now,
              tr,
              title: tr('dashTitle', { file: shownPath(basename(file)), numbers: numbers.length }),
              stopHint: tr('trialHintStop'),
            });
      const { store, lock } = context.openLockedStore(cfg.dataDir);
      // The menu says in its own words how a trial ended; the reasons one by one are for whoever looks into it.
      const runLog = context.embedded ? context.openRunLog('trial', cfg.dataDir, file, numbers.length) : undefined;
      const say = progress?.wrapLog(log) ?? log;
      const watchAccounts = context.services?.watchDisabledAccounts(tr);
      const letSleep = context.services?.keepAwake();
      try {
        context.outliveTerminal();
        const { summaries, startedAt, stopped } = await runLookups({
          loadAdapter,
          now,
          sleep,
          random,
          exit,
          store,
          config: cfg,
          numbers,
          apps,
          maxAgeMs,
          wait: options.wait,
          inScope,
          log: runLog?.write ?? say,
          say,
          // The dashboard shows what the lines about batches say.
          ...(mode === 'bar' ? { logDetail: runLog?.write ?? (() => {}) } : {}),
          tr,
          lang: lang(),
          onProgress: (event) => {
            watchAccounts?.(event);
            progress?.update(event);
          },
          ...(progress === undefined ? {} : { onStopping: () => progress.stopping() }),
        });
        progress?.finish();
        const finished = now();
        const run = describeRun(summaries, tr, finished);
        const scores = scoreTrial(trial, summaries, { startedAt, now: finished, maxAgeMs });
        const left = summaries.filter(({ inconclusive }) => inconclusive > 0).map((summary) => ({ app: summary.app, reasons: leftReasons(summary) }));
        context.onTrial?.({ scores, left, stopped, resumeAt: run.resumeAt });
        if (!context.embedded) {
          // The banner's own lines are about a report; the indented ones are the reasons, app by app.
          for (const line of run.banner.filter((text) => text.startsWith('  '))) log(line.slice(2));
          if (run.resumeAt !== undefined) log(tr('finalResumeAt', { time: formatLocalTime(run.resumeAt, tr, finished) }));
          print(describeScores(scores, tr).join('\n'));
        }
        const total = summaries.reduce((sum, { needed }) => sum + needed, 0);
        const missing = summaries.reduce((sum, { inconclusive }) => sum + inconclusive, 0);
        context.services?.notifyCheckEnded({ state: context.endState(stopped, summaries), done: total - missing, total }, tr);
        if (stopped) process.exitCode = 130;
      } finally {
        letSleep?.();
        progress?.finish();
        runLog?.close();
        store.close();
        lock.release();
      }
    }));
}
