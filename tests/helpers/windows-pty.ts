import { spawn } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';
import { windowsProgram } from '../../src/platform.ts';
import type { PtyDriver } from './pty.ts';

/**
 * Starts the program in a pseudo console (ConPTY, what Windows Terminal uses too), copies bytes both ways until it ends,
 * and ends with its exit code. When the input ends, the console is closed as a window is.
 */
const BRIDGE = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;

public static class Bridge {
  [StructLayout(LayoutKind.Sequential)] struct Coord { public short X; public short Y; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct StartupInfo {
    public int Size; public string Reserved; public string Desktop; public string Title;
    public int X; public int Y; public int XSize; public int YSize; public int XCountChars; public int YCountChars; public int FillAttribute; public int Flags;
    public short ShowWindow; public short Reserved2Size; public IntPtr Reserved2; public IntPtr StdInput; public IntPtr StdOutput; public IntPtr StdError;
  }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct StartupInfoEx { public StartupInfo Info; public IntPtr Attributes; }
  [StructLayout(LayoutKind.Sequential)] struct ProcessInfo { public IntPtr Process; public IntPtr Thread; public int ProcessId; public int ThreadId; }

  [DllImport("kernel32.dll", SetLastError = true)] static extern bool CreatePipe(out SafeFileHandle read, out SafeFileHandle write, IntPtr security, int size);
  [DllImport("kernel32.dll")] static extern int CreatePseudoConsole(Coord size, SafeFileHandle input, SafeFileHandle output, uint flags, out IntPtr console);
  [DllImport("kernel32.dll")] static extern void ClosePseudoConsole(IntPtr console);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, IntPtr attribute, IntPtr value, IntPtr size, IntPtr previous, IntPtr returned);
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool CreateProcess(string application, StringBuilder command, IntPtr process, IntPtr thread, bool inherit, uint flags, IntPtr environment, string directory, ref StartupInfoEx startup, out ProcessInfo info);
  [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);
  [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr process, out int code);

  static void Check(bool done, string step) { if (!done) throw new Exception(step + " failed: " + Marshal.GetLastWin32Error()); }

  static void Copy(Stream from, Stream to) {
    byte[] buffer = new byte[65536];
    try {
      for (int read = from.Read(buffer, 0, buffer.Length); read > 0; read = from.Read(buffer, 0, buffer.Length)) { to.Write(buffer, 0, read); to.Flush(); }
    } catch (IOException) { } catch (ObjectDisposedException) { }
  }

  public static int Run(string command, string directory, short columns, short rows) {
    SafeFileHandle inputRead, inputWrite, outputRead, outputWrite;
    Check(CreatePipe(out inputRead, out inputWrite, IntPtr.Zero, 0), "CreatePipe");
    Check(CreatePipe(out outputRead, out outputWrite, IntPtr.Zero, 0), "CreatePipe");
    IntPtr console;
    int result = CreatePseudoConsole(new Coord { X = columns, Y = rows }, inputRead, outputWrite, 0, out console);
    if (result != 0) throw new Exception("CreatePseudoConsole failed: " + result);

    IntPtr size = IntPtr.Zero;
    InitializeProcThreadAttributeList(IntPtr.Zero, 1, 0, ref size);
    StartupInfoEx startup = new StartupInfoEx();
    startup.Info.Size = Marshal.SizeOf(typeof(StartupInfoEx));
    // Without this the program would get our own redirected handles instead of the console.
    startup.Info.Flags = 0x100;
    startup.Attributes = Marshal.AllocHGlobal(size);
    Check(InitializeProcThreadAttributeList(startup.Attributes, 1, 0, ref size), "InitializeProcThreadAttributeList");
    Check(UpdateProcThreadAttribute(startup.Attributes, 0, (IntPtr)0x20016, console, (IntPtr)IntPtr.Size, IntPtr.Zero, IntPtr.Zero), "UpdateProcThreadAttribute");
    ProcessInfo info;
    Check(CreateProcess(null, new StringBuilder(command), IntPtr.Zero, IntPtr.Zero, false, 0x80000, IntPtr.Zero, directory, ref startup, out info), "CreateProcess");
    inputRead.Close();
    outputWrite.Close();

    object gate = new object();
    bool open = true;
    Action close = () => { lock (gate) { if (open) { open = false; ClosePseudoConsole(console); } } };
    Thread reader = new Thread(() => Copy(new FileStream(outputRead, FileAccess.Read, 1), Console.OpenStandardOutput()));
    reader.Start();
    Thread writer = new Thread(() => { Copy(Console.OpenStandardInput(), new FileStream(inputWrite, FileAccess.Write, 1)); close(); });
    writer.IsBackground = true;
    writer.Start();

    WaitForSingleObject(info.Process, 0xFFFFFFFF);
    int code;
    GetExitCodeProcess(info.Process, out code);
    close();
    reader.Join();
    return code;
  }
}
'@
[Environment]::Exit([Bridge]::Run($env:PTY_COMMAND, $env:PTY_FOLDER, [int]$env:PTY_COLUMNS, [int]$env:PTY_ROWS))
`;

export const windowsPty: PtyDriver = {
  available: () => process.platform === 'win32',
  start: ({ command, args, env, cwd, columns, rows }) => {
    const encoded = Buffer.from(BRIDGE, 'utf16le').toString('base64');
    const child = spawn(windowsProgram('System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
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
    };
  },
};
