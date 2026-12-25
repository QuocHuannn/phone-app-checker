import type { Command } from 'commander';
import { removeAccount, type RemovedAccount } from '../accounts.ts';
import { assertAccountName } from '../config.ts';
import { translator } from '../i18n/index.ts';
import { assertCanAsk, confirm } from './ask.ts';
import type { CommandContext } from './context.ts';

export function registerAccountRemove(program: Command, context: CommandContext): void {
  const { guarded, config, lang, print, now, parseApp } = context;
  program
    .command('account-remove <app> <account>')
    .description('Remove the login of an account from this computer (today\'s usage stays counted)')
    .option('--yes', 'do not ask for confirmation (for scripts)')
    .action(guarded(async (appName: string, account: string, options: { yes?: boolean }) => {
      const app = parseApp(appName);
      assertAccountName(account);
      if (options.yes !== true) assertCanAsk(context, 'privNeedYes');
      const cfg = config();
      const tr = translator(lang());
      if (options.yes !== true && !(await confirm(context, tr('acctRemoveAsk', { app, account })))) {
        print(tr('privCancelled'));
        return;
      }

      const { store, lock } = context.openLockedStore(cfg.dataDir);
      let removed: RemovedAccount;
      try {
        removed = await removeAccount({ config: cfg, store, app, name: account, now: now() });
      } finally {
        store.close();
        lock.release();
      }
      const lines = [tr('acctRemoved', { app, account })];
      if (!removed.deleted) lines.push(tr('acctRemoveLater'));
      if (removed.usedToday > 0) lines.push(tr('acctRemoveUsage', { count: removed.usedToday }));
      if (removed.unlink) lines.push(tr('acctRemoveUnlink', { app }));
      print(lines.join('\n'));
    }));
}
