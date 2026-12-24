import type { Command } from 'commander';
import { translator } from '../i18n/index.ts';
import { findOlder, purgeOlder } from '../privacy.ts';
import { assertCanAsk, confirm } from './ask.ts';
import type { CommandContext } from './context.ts';
import { describeTraces } from './traces.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

export function registerPurge(program: Command, context: CommandContext): void {
  const { guarded, config, lang, print, now, shownPath } = context;
  program
    .command('purge')
    .description('Delete stored answers, run history and logs older than a number of days, and the copies kept by upgrades')
    .requiredOption('--older-than <days>', 'age in days', context.parseNonNegative)
    .option('--yes', 'do not ask for confirmation (for scripts)')
    .action(guarded(async (options: { olderThan: number; yes?: boolean }) => {
      if (options.yes !== true) assertCanAsk(context, 'privNeedYes');
      const { dataDir } = config();
      const tr = translator(lang());
      const days = options.olderThan;
      const before = now() - days * DAY_MS;

      const found = describeTraces(findOlder(dataDir, before, context.openStore), tr, { people: true });
      if (found.length === 0) {
        print(tr('privNothingOlder', { days }));
        return;
      }
      if (options.yes !== true) {
        print([tr('privFoundOlder', { days }), ...found].join('\n'));
        if (!(await confirm(context, tr('privPurgeAsk')))) {
          print(tr('privCancelled'));
          return;
        }
      }

      const outcome = purgeOlder(dataDir, before);
      const lines = [tr('privRemoved'), ...describeTraces(outcome.removed, tr, { people: true })];
      if (outcome.databaseProblem !== undefined) lines.push(tr('privDatabaseProblem', { reason: outcome.databaseProblem }));
      for (const path of outcome.notDeleted) lines.push(tr('privNotDeleted', { path: shownPath(path) }));
      if (outcome.databaseProblem !== undefined || outcome.notDeleted.length > 0) process.exitCode = 1;
      if (outcome.userFiles.length > 0) lines.push('', tr('privForgottenFiles'), ...outcome.userFiles.map((path) => `  ${shownPath(path)}`));
      print(lines.join('\n'));
    }));
}
