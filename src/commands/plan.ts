import type { Translator } from '../i18n/index.ts';
import type { Plan } from '../plan.ts';
import { padDisplay } from '../report.ts';
import { displayWidth, formatLocalTime } from '../ui.ts';

/** The plan of `check --dry-run` as text: what the rows are, then one line per app. */
export function describePlan({ at, counts, apps, storedWithoutConsent }: Plan, tr: Translator): string {
  const table = [
    [tr('cliColApp'), tr('planColAsk'), tr('planColReused'), tr('planColSkipped'), tr('planColRoom'), tr('planColFinish'), tr('planColDays')],
    ...apps.map(({ app, toAsk, reused, outOfScope, accounts, roomToday, estimate: { finishAt, stopping } }) => {
      const finish = toAsk === 0 ? tr('planNothingToAsk') : accounts === 0 ? tr('planNoAccount') : finishAt === undefined ? '-' : formatLocalTime(finishAt, tr, at);
      return [app, ...[toAsk, reused, outOfScope, roomToday].map(String), finish, stopping === undefined ? '-' : String(stopping.days)];
    }),
  ];
  const widths = (table[0] ?? []).map((_, column) => Math.max(...table.map((row) => displayWidth(row[column] ?? ''))));
  return [
    tr('planNothingAsked'),
    tr('planRows', counts),
    '',
    ...table.map((row) => row.map((cell, column) => padDisplay(cell, widths[column] ?? 0, column === 0 ? 'left' : 'right')).join('  ')),
    '',
    tr('planNote'),
    ...(storedWithoutConsent === 0 ? [] : [tr('consentStored', { count: storedWithoutConsent })]),
  ].join('\n');
}
