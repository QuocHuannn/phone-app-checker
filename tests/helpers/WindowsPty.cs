using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;

/// <summary>
/// Starts PTY_COMMAND in a pseudo console (ConPTY, what Windows Terminal uses too), copies bytes both ways until it ends,
/// and ends with its exit code. When the input ends, the console is closed as a window is.
/// </summary>
public static class WindowsPty {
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

  [DllImport("kernel32.dll")] static extern bool SetConsoleCtrlHandler(IntPtr handler, bool add);

  static void Check(bool done, string step) { if (!done) throw new Exception(step + " failed: " + Marshal.GetLastWin32Error()); }

  static void Copy(Stream from, Stream to) {
    byte[] buffer = new byte[65536];
    try {
      for (int read = from.Read(buffer, 0, buffer.Length); read > 0; read = from.Read(buffer, 0, buffer.Length)) { to.Write(buffer, 0, read); to.Flush(); }
    } catch (IOException) { } catch (ObjectDisposedException) { }
  }

  static string Setting(string name) { return Environment.GetEnvironmentVariable(name); }

  public static int Main() {
    string command = Setting("PTY_COMMAND"), directory = Setting("PTY_FOLDER");
    short columns = short.Parse(Setting("PTY_COLUMNS")), rows = short.Parse(Setting("PTY_ROWS"));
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
    // Whoever started this may ignore Ctrl+C, as a test runner often does, and that is handed on. A window of a person does not.
    SetConsoleCtrlHandler(IntPtr.Zero, false);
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
