import { powershellCall } from '../../src/platform.ts';

const { command, env } = powershellCall('');

/** The PowerShell that comes with Windows. */
export const POWERSHELL = command;

/**
 * Its own modules only. It looks through every folder of modules for a command that it does not know yet, and remembers
 * that in the home: with the fresh home of a test this took 20 s on a hosted runner.
 */
export const POWERSHELL_ENV = { PSModulePath: env.PSModulePath ?? '' };
