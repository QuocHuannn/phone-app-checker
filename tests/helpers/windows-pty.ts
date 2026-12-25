import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';
import { windowsProgram } from '../../src/platform.ts';
import type { PtyDriver } from './pty.ts';

/** The program of WindowsPty.cs, made once with the compiler that every Windows has: that takes seconds, starting it does not. */
function bridge(): string {
  const source = fileURLToPath(new URL('./WindowsPty.cs', import.meta.url));
  const program = join(tmpdir(), `pac-pty-${createHash('sha256').update(readFileSync(source)).digest('hex').slice(0, 16)}.exe`);
  if (existsSync(program)) return program;
  const made = join(tmpdir(), `pac-pty-${randomUUID()}.exe`);
  execFileSync(windowsProgram('Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'), ['/nologo', '/target:exe', `/out:${made}`, source], { encoding: 'utf8', windowsHide: true });
  try {
    renameSync(made, program);
  } catch (error) {
    // Another test file was faster, and its program is running.
    rmSync(made, { force: true });
    if (!existsSync(program)) throw error;
  }
  return program;
}

export const windowsPty: PtyDriver = {
  available: () => process.platform === 'win32',
  sendsChangesOnly: true,
  start: ({ command, args, env, cwd, columns, rows }) => {
    const child = spawn(bridge(), [], {
      // The program inherits these too; the paths in a command line of a test hold no quotes.
      env: { ...env, PTY_COMMAND: [command, ...args].map((part) => `"${part}"`).join(' '), PTY_FOLDER: cwd, PTY_COLUMNS: String(columns), PTY_ROWS: String(rows) },
      cwd,
      stdio: ['pipe', 'pipe', 'inherit'],
      windowsHide: true,
    });
    child.stdin.on('error', () => {});
    const { promise, resolve, reject } = Promise.withResolvers<number>();
    child.once('error', reject);
    child.once('close', (code) => resolve(code ?? 1));
    return {
      write: (keys) => void child.stdin.write(keys),
      onData: (listener) => {
        const decoder = new StringDecoder('utf8');
        child.stdout.on('data', (chunk: Buffer) => listener(decoder.write(chunk)));
      },
      exited: promise,
      kill: () => child.stdin.end(),
      destroy: () => {
        // Ending the bridge alone leaves what runs in its console.
        spawnSync(windowsProgram('System32', 'taskkill.exe'), ['/T', '/F', '/PID', String(child.pid)], { windowsHide: true, timeout: 20_000 });
        child.kill();
      },
    };
  },
};
