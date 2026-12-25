import { spawn, type ChildProcess } from 'node:child_process';

export interface KeepAwakeDeps {
  platform?: NodeJS.Platform;
  /** The process whose life the guard is tied to (default: this one). */
  pid?: number;
  /** Process spawner (a test seam). */
  spawn?: (command: string, args: string[], options: { stdio: 'ignore'; detached: true }) => Pick<ChildProcess, 'once' | 'unref' | 'kill'>;
}

const NOT_HELD = (): void => {};

/**
 * Keep the computer from falling asleep on its own while a check waits between batches, with macOS
 * `/usr/bin/caffeinate`. The display may still turn off, and closing the lid still puts a laptop to sleep.
 * Returns what ends it. `-w` ends it as well when our process disappears without calling that.
 * Elsewhere, or when the program is missing, nothing is held: the check itself does not depend on it.
 */
export function keepAwake(deps: KeepAwakeDeps = {}): () => void {
  if ((deps.platform ?? process.platform) !== 'darwin') return NOT_HELD;
  const start = deps.spawn ?? spawn;
  try {
    // In a process group of its own: Ctrl+C reaches the whole group of the terminal, and the batch that is
    // still out after it must be able to finish.
    const child = start('/usr/bin/caffeinate', ['-i', '-w', String(deps.pid ?? process.pid)], { stdio: 'ignore', detached: true });
    child.once('error', NOT_HELD);
    child.unref();
    return () => void child.kill();
  } catch {
    return NOT_HELD;
  }
}
