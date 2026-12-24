import { basename } from 'node:path';
import { openRunHistory, readReportRows, stampOf, summaryOf, type RunEntry } from '../history.ts';
import { translator } from '../i18n/index.ts';
import { askVisible } from '../prompt.ts';
import { formatSummary, summarize, type ReportSummary } from '../report.ts';
import { safeStat } from '../safe-stat.ts';
import { canSelect, selectMenu, type SelectItem } from '../select.ts';
import { pauseOrReveal } from './closing.ts';
import { configOrReport, shown, t, type MenuContext } from './context.ts';
import { back, type Nav } from './nav.ts';
import { BACK_CHAR, backHint, pauseForMenu } from './prompts.ts';

/** A file that exists and can be stated; permission errors, ENOTDIR and link loops all read as absent. */
function fileExists(path: string): boolean {
  return safeStat(path)?.isFile() === true;
}

/** `2026-10-12 22:30` in local time — the stamp a history row leads with. */
function historyWhen(at: number): string {
  const date = new Date(at);
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

/**
 * Re-show one remembered run from the counts stored with it, with the run's own app list and the menu's live translator
 * and Ui, then `o` reveals the report; a report that is gone or was changed since is said so. A run recorded before counts
 * were stored is re-read from its report file, which may hold a later run by now - also said. When there is nothing to
 * draw, the run's log is offered instead.
 */
async function showRun(menu: MenuContext, run: RunEntry): Promise<void> {
  const { say } = menu;
  const exists = fileExists(run.report);
  let summary: ReportSummary | undefined;
  if (run.counts !== undefined) summary = summaryOf(run.counts);
  else if (exists) {
    try {
      summary = summarize(readReportRows(run.report));
    } catch {
      // A report that cannot be parsed as ours counts as missing.
    }
  }
  if (summary !== undefined) {
    for (const line of formatSummary(summary, menu.ui, { apps: run.apps, tr: translator(menu.lang) }).split('\n')) say(line);
    if (run.counts === undefined) say(t(menu, 'historyFromFile'));
    else if (exists && run.reportStamp !== undefined) {
      const stamp = stampOf(run.report);
      if (stamp?.size !== run.reportStamp.size || stamp.mtimeMs !== run.reportStamp.mtimeMs) say(t(menu, 'historyReportChanged'));
    }
    if (exists) {
      await pauseOrReveal(menu, run.report);
      return;
    }
  }
  say(t(menu, 'historyReportMissing'));
  if (fileExists(run.log)) {
    say(`  ${shown(run.log)}`);
    await pauseOrReveal(menu, run.log);
  } else {
    say(t(menu, 'historyLogMissing'));
    if (summary !== undefined) await pauseForMenu(menu);
  }
}

/**
 * "5 History": the last twenty check runs, newest first. Enter re-shows the run's summary (`o` reveals
 * its report); when the report is gone the row says so and the log is offered.
 * `b` goes back; on a plain terminal the rows are numbered and Enter leaves.
 */
export async function historyScreen(menu: MenuContext): Promise<Nav> {
  const { host, say } = menu;
  const cfg = configOrReport(menu);
  if (cfg === undefined) return back;
  const runs = openRunHistory(cfg.dataDir)?.list() ?? [];
  if (runs.length === 0) {
    say(t(menu, 'historyEmpty'));
    return back;
  }
  const rows = runs.map((run) => ({
    run,
    exists: fileExists(run.report),
    label: t(menu, 'historyRow', {
      when: historyWhen(run.at),
      csv: shown(basename(run.csv)),
      appCount: run.apps.length,
      rows: run.rows,
      report: shown(basename(run.report)),
    }),
  }));
  if (canSelect(host.io, menu.ui)) {
    for (;;) {
      const result = await selectMenu(host.io, menu.ui, {
        title: t(menu, 'historyTitle'),
        items: rows.map((row): SelectItem<RunEntry> => ({ value: row.run, label: row.label, ...(row.exists ? {} : { detail: t(menu, 'historyReportMissing') }) })),
        hint: backHint(menu),
      });
      if (!result.picked) return back;
      await showRun(menu, result.value);
    }
  }
  for (;;) {
    say(t(menu, 'historyTitle'));
    rows.forEach((row, index) => say(`  ${index + 1}. ${row.label}${row.exists ? '' : ` (${t(menu, 'historyReportMissing')})`}`));
    const answer = (await askVisible(t(menu, 'historyPrompt', { max: rows.length }), host.io)).trim();
    if (answer === '' || BACK_CHAR.test(answer)) return back;
    const num = /^\d+$/.test(answer) ? Number(answer) : 0;
    if (num < 1 || num > rows.length) {
      say(t(menu, 'loginMethodInvalid', { max: rows.length }));
      continue;
    }
    await showRun(menu, (rows[num - 1] as (typeof rows)[number]).run);
  }
}
