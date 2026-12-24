import { isWorkbookPath } from '../report.ts';
import type { App, PhoneNumber } from '../types.ts';
import { runCommand, type CommandResult, type MenuContext } from './context.ts';
import type { InputChoice } from './data.ts';

/** The options that make a command read a list as the user chose it. */
function inputArgs({ column, sheet, consentColumn, consentYes }: Omit<InputChoice, 'path'>): string[] {
  const options = { column, sheet, 'consent-column': consentColumn, 'consent-yes': consentYes };
  return Object.entries(options).flatMap(([name, value]) => (value === undefined ? [] : [`--${name}=${value}`]));
}

export interface ResultRequest {
  input: InputChoice;
  apps: readonly App[];
  /** Absolute path; `.xlsx` for a workbook, which gets a CSV with the same answers beside it. */
  out: string;
  /** The user agreed to replace a file that is not an earlier result of this list. */
  force?: boolean;
}

export interface CheckRequest extends ResultRequest {
  /** Go on through rests and daily limits for as many days as it takes; else stop there, to be continued another day. */
  wait: boolean;
  /** `Job.id` of the job to continue. */
  resume?: string;
}

const resultArgs = ({ input, apps, out, force }: ResultRequest): string[] => [
  '--out',
  out,
  ...(force === true ? ['--force'] : []),
  ...(apps.length > 0 ? ['--apps', apps.join(',')] : []),
  ...inputArgs(input),
  ...(isWorkbookPath(out) ? ['--with-csv'] : []),
];

/** Check a list. The dashboard is drawn meanwhile; how it ended is in `outcome` and `report`. */
export function runCheck(menu: MenuContext, request: CheckRequest): Promise<CommandResult> {
  const { input, wait, resume } = request;
  return runCommand(menu, ['check', ...resultArgs(request), ...(wait ? [] : ['--no-wait']), ...(resume === undefined ? [] : [`--resume=${resume}`]), '--', input.path]);
}

/** Write the result again from the saved answers, without asking any app; `outcome` and `report` like a check. */
export function runRebuild(menu: MenuContext, request: ResultRequest): Promise<CommandResult> {
  return runCommand(menu, ['report', ...resultArgs(request), '--', request.input.path]);
}

export interface TrialRequest {
  input: Pick<InputChoice, 'path' | 'sheet' | 'column'>;
  apps: readonly App[];
  /** Ask again even where a recent answer is stored. */
  askAgain?: boolean;
  wait: boolean;
}

/** Compare the apps with known answers. The dashboard is drawn meanwhile; the scores are in `trial`. */
export function runTrial(menu: MenuContext, { input, apps, askAgain, wait }: TrialRequest): Promise<CommandResult> {
  return runCommand(menu, ['trial', '--apps', apps.join(','), ...inputArgs(input), ...(askAgain === true ? ['--ask-again'] : []), ...(wait ? [] : ['--no-wait']), '--', input.path]);
}

/** Look one number up. Only after the user confirmed that the person agreed. The answers are in `answers`; nothing is written to the history. */
export function runSingleCheck(menu: MenuContext, phone: PhoneNumber, apps: readonly App[]): Promise<CommandResult> {
  // Piped in: a number is never an argument.
  return runCommand(menu, ['check-number', '--consent', '--apps', apps.join(',')], phone.e164);
}
