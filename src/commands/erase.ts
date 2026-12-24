import { join } from 'node:path';
import type { Command } from 'commander';
import { translator } from '../i18n/index.ts';
import { NumberTrace } from '../number-trace.ts';
import { erasePerson, findPerson, isErased } from '../privacy.ts';
import { askNumber, assertCanAsk, confirm } from './ask.ts';
import type { CommandContext } from './context.ts';
import { describeTraces } from './traces.ts';

export function registerErase(program: Command, context: CommandContext): void {
  const { guarded, config, lang, print, shownPath } = context;
  program
    .command('erase')
    .description('Erase everything stored about one person (asks for the number, or reads it from standard input)')
    .option('--yes', 'do not ask for confirmation (for scripts)')
    .action(guarded(async (options: { yes?: boolean }) => {
      if (options.yes !== true) assertCanAsk(context, 'privNeedYes');
      const cfg = config();
      const { dataDir } = cfg;
      const tr = translator(lang());
      const phone = await askNumber(context, cfg, tr('privNumberPrompt'));
      const trace = new NumberTrace(phone);
      const number = trace.masked;

      if (options.yes !== true) {
        const found = describeTraces(findPerson(dataDir, phone, context.openStore), tr, { people: false });
        print(found.length === 0 ? tr('privNothingFound', { number }) : [tr('privFound', { number }), ...found].join('\n'));
        if (!(await confirm(context, tr('privEraseAsk', { number })))) {
          print(tr('privCancelled'));
          return;
        }
      }

      const outcome = await erasePerson(dataDir, phone);
      const removed = describeTraces(outcome.removed, tr, { people: false });
      const lines = removed.length === 0 ? [] : [tr('privRemoved'), ...removed];
      if (outcome.databaseProblem !== undefined) lines.push(tr('privDatabaseProblem', { reason: outcome.databaseProblem }));
      if (isErased(outcome)) lines.push(tr('privErased', { number }));
      else {
        lines.push(tr('privNotErased', { number }));
        for (const { app, name } of outcome.left.accounts) lines.push(`  ${tr('privLeftInLogin', { app, account: trace.mask(name) })}`);
        for (const file of outcome.left.files) lines.push(`  ${trace.mask(shownPath(join(dataDir, file)))}`);
        process.exitCode = 1;
      }

      const toOpen = outcome.userFiles.filter((file) => file.contains !== false);
      if (toOpen.length > 0) {
        lines.push('', tr('privOwnFiles'));
        for (const { path, contains } of toOpen) {
          const shown = trace.mask(shownPath(path));
          lines.push(`  ${contains === true ? tr('privFileContains', { path: shown }) : tr('privFileUnsearched', { path: shown })}`);
        }
      }
      const clean = outcome.userFiles.length - toOpen.length;
      if (clean > 0) lines.push(tr('privFilesClean', { count: clean }));
      lines.push('', tr('privElsewhere'), tr('privLookedUpAgain'));
      print(lines.join('\n'));
    }));
}
