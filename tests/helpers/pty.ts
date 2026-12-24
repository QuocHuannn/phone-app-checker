import { spawn, spawnSync } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';
import { screenGrid } from './screen-grid.ts';
import { windowsPty } from './windows-pty.ts';

/* Programs under test in a real terminal: raw mode, echo, window size and signals are those of the system. */

export interface PtyCommand {
  command: string;
  args: readonly string[];
  /** The whole environment: nothing is inherited, so that no test sees the real home. */
  env: Record<string, string>;
  cwd: string;
  columns: number;
  rows: number;
}

/** A program that runs in a terminal. */
export interface PtyProcess {
  write: (keys: string) => void;
  onData: (listener: (text: string) => void) => void;
  /** Its exit code. */
  exited: Promise<number>;
  kill: () => void;
  /** End the program and all that it started, whether they answer or not. */
  destroy: () => void;
}

/** How a system gives a program a terminal. Windows needs another one than the one below. */
export interface PtyDriver {
  /** False where it cannot work: the tests are skipped then. */
  available: () => boolean;
  start: (command: PtyCommand) => PtyProcess;
  /**
   * The bytes are not those of the program: the console draws the screen itself, and sends only the cells that changed.
   * What stands on two screens in the same place is then never printed a second time.
   */
  sendsChangesOnly?: boolean;
}

/** Sets the size before the program starts, then copies bytes both ways until it ends, and ends with its exit code. */
const BRIDGE = `
import fcntl, os, pty, select, struct, sys, termios
columns, rows = int(sys.argv[1]), int(sys.argv[2])
pid, master = pty.fork()
if pid == 0:
    fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack('HHHH', rows, columns, 0, 0))
    os.execvp(sys.argv[3], sys.argv[3:])
sources = [0, master]
while True:
    ready, _, _ = select.select(sources, [], [])
    if master in ready:
        try:
            data = os.read(master, 65536)
        except OSError:
            data = b''
        if not data:
            break
        os.write(1, data)
    if 0 in ready:
        data = os.read(0, 65536)
        if data:
            os.write(master, data)
        else:
            os.close(master)
            break
_, status = os.waitpid(pid, 0)
sys.exit(os.waitstatus_to_exitcode(status) & 255)
`;

export const pythonPty: PtyDriver = {
  available: () => process.platform !== 'win32' && spawnSync('python3', ['-c', 'import pty, os; os.waitstatus_to_exitcode'], { stdio: 'ignore' }).status === 0,
  start: ({ command, args, env, cwd, columns, rows }) => {
    const child = spawn('python3', ['-c', BRIDGE, String(columns), String(rows), command, ...args], { env, cwd, stdio: ['pipe', 'pipe', 'inherit'] });
    // Writing to a program that has just ended is no failure of the test: what it does see decides.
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
      // Closing the terminal ends the program in it, as closing a window does.
      kill: () => child.stdin.end(),
      destroy: () => void child.kill('SIGKILL'),
    };
  },
};

/** The driver of this system. */
export const systemPty: PtyDriver = process.platform === 'win32' ? windowsPty : pythonPty;

/** Keys by name, so that a journey can be read, and replayed by another driver. */
const KEYS = { enter: '\r', esc: '\u001b', up: '\u001b[A', down: '\u001b[B', space: ' ', 'ctrl+c': '\u0003' } as const;
export type KeyName = keyof typeof KEYS;

/** What to wait for on the screen, and what to do then: press a key, or type (paste) a text. */
export interface Step {
  see: string;
  press?: KeyName;
  type?: string;
  /** Look at the screen for this long first, as a person does: what starts a check takes no key in its first moment. */
  after?: number;
}

/** On the main menu and nowhere else: the names of its rows also stay on the screen as a trace of what was chosen. */
export const HOME = '╭─ Phone App Checker';

/** A guard against a hang only; every wait ends as soon as the screen shows the text. */
const PATIENCE_MS = 30_000;
/** A frame can arrive in pieces, with nothing in between: after this long without a new one it is all there. */
const QUIET_MS = 20;
/** Windows gives a program five seconds when its window is closed. */
const CLOSING_MS = 10_000;

export interface Terminal {
  /** The rows of the window as they are now. */
  screen: () => string[];
  /** Everything that was ever printed, with blanks folded. */
  said: () => string;
  play: (steps: readonly Step[]) => Promise<void>;
  /** A key, or a letter, whatever is on the screen. */
  press: (key: KeyName | 'b' | 'o' | '0') => void;
  exited: Promise<number>;
  /** Close the window. */
  close: () => void;
  /** Close the window and wait for the end; what does not end by itself is ended. */
  end: () => Promise<void>;
  /** End everything in the window at once. */
  destroy: () => void;
}

/** Folds blanks and drops the bar at the left of a frame, so that a wrapped sentence is found. */
const fold = (text: string): string => text.replace(/\n│ ?/g, '\n').replace(/\s+/g, ' ');

export function openTerminal(command: PtyCommand, driver: PtyDriver = systemPty): Terminal {
  const grid = screenGrid(command);
  const pty = driver.start(command);
  let raw = '';
  let ended = false;
  let wake = Promise.withResolvers<void>();
  /** Length of `raw` at the last key: a step must not take what stood on the screen before it for its own. */
  let sinceKey = 0;
  const arrived = (): void => {
    const { resolve } = wake;
    wake = Promise.withResolvers<void>();
    resolve();
  };
  pty.onData((text) => {
    raw += text;
    grid.feed(text);
    arrived();
  });
  void pty.exited.then(() => {
    ended = true;
    arrived();
  }, arrived);

  /** The screen at the last key, for a driver that sends changes only. */
  let screenAtKey = '';

  // Such a console also skips blanks with cursor moves, and sends the title of its window.
  const readable = (text: string): string =>
    driver.sendsChangesOnly === true ? text.replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, '').replace(/\u001b\[\d*C/g, ' ') : text;
  /** What was printed from there on, without the codes that move the cursor and set colours. */
  const printed = (from: number): string => fold(readable(raw.slice(from)).replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, ''));
  /** Whether the text on the screen came after the last key. Where only changes are sent, some other part of the screen has to be new. */
  const isAnswer = (wanted: string): boolean => printed(sinceKey).includes(wanted) || (driver.sendsChangesOnly === true && grid.snapshot() !== screenAtKey);

  const waitFor = async (text: string): Promise<void> => {
    const wanted = fold(text);
    const deadline = Date.now() + PATIENCE_MS;
    for (;;) {
      const left = deadline - Date.now();
      if (left > 0 && isAnswer(wanted) && fold(grid.snapshot()).includes(wanted)) {
        // The rest of this frame, seen after the next key, would pass for the answer to it.
        const length = raw.length;
        await new Promise((resolve) => setTimeout(resolve, QUIET_MS));
        if (raw.length === length) return;
        continue;
      }
      if (ended || left <= 0) throw new Error(`${ended ? 'the program ended' : 'nothing more came'} before "${text}" was on the screen:\n${grid.snapshot()}`);
      const timer = Promise.withResolvers<void>();
      const alarm = setTimeout(timer.resolve, left);
      await Promise.race([wake.promise, timer.promise]);
      clearTimeout(alarm);
    }
  };

  return {
    screen: () => grid.text(),
    said: () => printed(0),
    play: async (steps) => {
      for (const { see, press, type, after } of steps) {
        await waitFor(see);
        if (after !== undefined) await new Promise((resolve) => setTimeout(resolve, after));
        if (press === undefined && type === undefined) continue;
        sinceKey = raw.length;
        screenAtKey = grid.snapshot();
        pty.write(`${type ?? ''}${press === undefined ? '' : KEYS[press]}`);
      }
    },
    press: (key) => pty.write(key in KEYS ? KEYS[key as KeyName] : key),
    exited: pty.exited,
    close: pty.kill,
    end: async () => {
      pty.kill();
      const timer = setTimeout(pty.destroy, CLOSING_MS);
      await pty.exited.finally(() => clearTimeout(timer));
    },
    destroy: pty.destroy,
  };
}

/** Command and arguments that start a TypeScript fixture with the network off; what tried to connect is written to `NETWORK_LOG`. */
export function offlineProgram(fixture: string, args: readonly string[]): Pick<PtyCommand, 'command' | 'args'> {
  const url = (name: string): URL => new URL(`../fixtures/${name}`, import.meta.url);
  return { command: process.execPath, args: ['--disable-warning=ExperimentalWarning', '--import', url('no-network.ts').href, fileURLToPath(url(fixture)), ...args] };
}
