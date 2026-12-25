import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { powershellCall } from './platform.ts';

export interface KeepAwakeDeps {
  platform?: NodeJS.Platform;
  /** The process whose life the guard is tied to (default: this one). */
  pid?: number;
  /** Process spawner (a test seam). */
  spawn?: (command: string, args: string[], options: SpawnOptions) => Pick<ChildProcess, 'once' | 'unref' | 'kill'>;
}

const NOT_HELD = (): void => {};

/**
 * Asks Windows not to fall asleep (0x80000001: "the system is needed, until I say otherwise") for as long as the script runs.
 * Windows forgets the request with the thread that made it. The screen may still turn off.
 */
const STAY_AWAKE = `$ErrorActionPreference = 'Stop'
$power = Add-Type -PassThru -Namespace PhoneAppChecker -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);'
if ($power::SetThreadExecutionState(2147483649) -eq 0) { exit 1 }
while ($true) { Start-Sleep -Seconds 3600 }`;

function helper(platform: NodeJS.Platform, pid: number): [command: string, args: string[], options: SpawnOptions] | undefined {
  // In a process group of its own: Ctrl+C reaches the whole group of the terminal, and the batch that is
  // still out after it must be able to finish. `-w` ends it as well when our process disappears.
  if (platform === 'darwin') return ['/usr/bin/caffeinate', ['-i', '-w', String(pid)], { stdio: 'ignore', detached: true }];
  if (platform !== 'win32') return undefined;
  // A hidden console of its own keeps Ctrl+C away here. Not detached: then Windows ends it with our process.
  const { command, args, env } = powershellCall(STAY_AWAKE);
  return [command, args, { stdio: 'ignore', windowsHide: true, env }];
}

/**
 * Keep the computer from falling asleep on its own while a check waits between batches: with `/usr/bin/caffeinate` on
 * macOS, with the PowerShell of the system on Windows. The display may still turn off, and closing the lid still puts a
 * laptop to sleep. Returns what ends it.
 * Elsewhere, or when the helper is missing or not allowed to do this (a company can forbid it on Windows), nothing is held:
 * the check itself does not depend on it, and no screen says that the computer stays awake.
 */
export function keepAwake(deps: KeepAwakeDeps = {}): () => void {
  const call = helper(deps.platform ?? process.platform, deps.pid ?? process.pid);
  if (call === undefined) return NOT_HELD;
  try {
    const child = (deps.spawn ?? spawn)(...call);
    child.once('error', NOT_HELD);
    child.unref();
    return () => void child.kill();
  } catch {
    return NOT_HELD;
  }
}
