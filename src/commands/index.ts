import type { Command } from 'commander';
import { registerAccountRemove } from './account-remove.ts';
import { registerCheckNumber } from './check-number.ts';
import type { CommandContext } from './context.ts';
import { registerErase } from './erase.ts';
import { registerPurge } from './purge.ts';
import { registerTrial } from './trial.ts';

/** Add the commands that live in files of their own. */
export function registerCommands(program: Command, context: CommandContext): void {
  registerCheckNumber(program, context);
  registerTrial(program, context);
  registerAccountRemove(program, context);
  registerErase(program, context);
  registerPurge(program, context);
}
