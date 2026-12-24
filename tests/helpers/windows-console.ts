import { spawn, type ChildProcess } from 'node:child_process';
import { windowsProgram } from '../../src/platform.ts';

/*
 * What a person does to a console window of Windows. `child.kill()` is no stand-in there: whatever the signal, it ends the
 * process at once and no handler runs.
 */

const NATIVE = `
$ErrorActionPreference = 'Stop'
Add-Type -Namespace Native -Name Console -MemberDefinition @'
[DllImport("kernel32.dll")] public static extern bool FreeConsole();
[DllImport("kernel32.dll", SetLastError = true)] public static extern bool AttachConsole(uint pid);
[DllImport("kernel32.dll")] public static extern bool SetConsoleCtrlHandler(IntPtr handler, bool add);
[DllImport("kernel32.dll", SetLastError = true)] public static extern bool GenerateConsoleCtrlEvent(uint type, uint group);
[DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
[DllImport("user32.dll", SetLastError = true)] public static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);
'@
`;

const POWERSHELL = windowsProgram('System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

/** Joins the console of the process `$target`, as only a process that shares it may touch it. */
const ATTACH = `${NATIVE}$ignored = [Native.Console]::FreeConsole()
if (-not [Native.Console]::AttachConsole([uint32]$env:TARGET_PID)) { exit 21 }
`;

const CTRL_C = `${ATTACH}
$ignored = [Native.Console]::SetConsoleCtrlHandler([IntPtr]::Zero, $true)
if (-not [Native.Console]::GenerateConsoleCtrlEvent(0, 0)) { exit 22 }
Start-Sleep -Milliseconds 200
`;

const WM_CLOSE = 0x10;
const CLOSE_WINDOW = `${ATTACH}
$window = [Native.Console]::GetConsoleWindow()
if ($window -eq [IntPtr]::Zero) { exit 23 }
if (-not [Native.Console]::PostMessage($window, ${WM_CLOSE}, [IntPtr]::Zero, [IntPtr]::Zero)) { exit 24 }
$ignored = [Native.Console]::FreeConsole()
`;

function powershell(script: string, env: Record<string, string>): ChildProcess {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return spawn(POWERSHELL, ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
    windowsHide: true,
  });
}

async function send(script: string, pid: number): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  powershell(script, { TARGET_PID: String(pid) })
    .once('error', reject)
    .once('exit', (code) => (code === 0 ? resolve() : reject(new Error(`the console event was not sent (step ${code})`))));
  await promise;
}

/** Press Ctrl+C in the console of `pid`, a process from `openWindow`. */
export const pressCtrlC = (pid: number): Promise<void> => send(CTRL_C, pid);

/** Close the console window of `pid`, a process from `openWindow`. */
export const closeWindow = (pid: number): Promise<void> => send(CLOSE_WINDOW, pid);

export interface WindowProcess {
  pid: number;
  exited: Promise<number>;
}

/** Start Node in a console window of its own, with its output going to files. */
export async function openWindow(args: readonly string[], env: Record<string, string>, files: { stdout: string; stderr: string }): Promise<WindowProcess> {
  const quoted = args.map((arg) => `"${arg}"`).join(' ');
  const host = powershell(
    // A program may be started so that it ignores Ctrl+C, and hands that on to what it starts: a test runner often is.
    `${NATIVE}
$ignored = [Native.Console]::SetConsoleCtrlHandler([IntPtr]::Zero, $false)
$child = Start-Process -FilePath $env:WINDOW_NODE -ArgumentList $env:WINDOW_ARGS -WindowStyle Minimized -PassThru -RedirectStandardOutput $env:WINDOW_STDOUT -RedirectStandardError $env:WINDOW_STDERR
$ignored = $child.Handle
[Console]::Out.WriteLine("PID $($child.Id)")
$child.WaitForExit()
[Console]::Out.WriteLine("EXIT $($child.ExitCode)")`,
    { ...env, WINDOW_NODE: process.execPath, WINDOW_ARGS: quoted, WINDOW_STDOUT: files.stdout, WINDOW_STDERR: files.stderr },
  );
  let output = '';
  const pid = Promise.withResolvers<number>();
  const exited = Promise.withResolvers<number>();
  host.stdout?.on('data', (chunk: Buffer) => {
    output += chunk.toString();
    const started = /PID (\d+)/.exec(output);
    if (started !== null) pid.resolve(Number(started[1]));
  });
  host.once('close', () => {
    const ended = /EXIT (-?\d+)/.exec(output);
    if (ended !== null) exited.resolve(Number(ended[1]));
    pid.reject(new Error(`the window did not open: ${output}`));
  });
  return { pid: await pid.promise, exited: exited.promise };
}
