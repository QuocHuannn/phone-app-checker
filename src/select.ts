import { whileAsking } from './idle-keys.ts';
import { KEY_SEQUENCES, PromptCancelled, putBack, type PromptIo } from './prompt.ts';
import { CURSOR, displayWidth, truncate, wrap, type Ui } from './ui.ts';

/** A key press, decoded from the bytes a terminal sends in raw mode, or a text that was dropped or pasted. */
export type Key =
  | { name: 'up' | 'down' | 'home' | 'end' | 'pageup' | 'pagedown' | 'enter' | 'esc' | 'backspace' | 'ctrl-c' | 'ctrl-d' }
  | { name: 'char'; char: string }
  | { name: 'text'; text: string };

const PASTE_START = '\u001b[200~';

/** Final byte (and number) of the escape sequences we know: `ESC [ A`, `ESC O A`, `ESC [ 5 ~`. */
const SEQUENCES: Readonly<Record<string, 'up' | 'down' | 'home' | 'end' | 'pageup' | 'pagedown'>> = {
  A: 'up',
  B: 'down',
  H: 'home',
  F: 'end',
  '1~': 'home',
  '4~': 'end',
  '5~': 'pageup',
  '6~': 'pagedown',
};

/**
 * True when a chunk is a dropped or pasted text: a key press is one character, so two or more that arrive together were
 * not typed. Without this a file dropped on a list would press a hotkey with every letter of its path.
 */
function isPasted(chunk: string): boolean {
  if (chunk.includes(PASTE_START)) return true;
  return chunk.split(KEY_SEQUENCES).some((part) => Array.from(part).filter((char) => char >= ' ' && char !== '\u007f').length > 1);
}

/**
 * Decode one chunk of raw-mode input into key presses. A lone ESC is the Esc key; ESC with another character (Alt and a
 * key) means nothing. A chunk that was pasted comes back whole, as one `text`.
 */
export const parseKeys = (chunk: string): Key[] => readKeys(chunk).map(({ key }) => key);

/** The same, each key with what came after it. */
function readKeys(chunk: string): { key: Key; rest: string }[] {
  if (isPasted(chunk)) return [{ key: { name: 'text', text: chunk }, rest: '' }];
  const keys: { key: Key; rest: string }[] = [];
  const chars = Array.from(chunk);
  const add = (key: Key, end: number): void => void keys.push({ key, rest: chars.slice(end + 1).join('') });
  for (let i = 0; i < chars.length; i += 1) {
    const char = chars[i] as string;
    if (char === '\u001b') {
      const next = chars[i + 1];
      if (next === undefined || next === '\u001b') {
        add({ name: 'esc' }, i);
        continue;
      }
      if (next !== '[' && next !== 'O') {
        i += 1;
        continue;
      }
      // CSI / SS3 sequence: parameters, then one final byte in @..~.
      let j = i + 2;
      while (j < chars.length && !/[@-~]/.test(chars[j] as string)) j += 1;
      const name = SEQUENCES[chars[j] === '~' ? chars.slice(i + 2, j + 1).join('') : (chars[j] ?? '')];
      if (name !== undefined) add({ name }, j);
      i = j;
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && chars[i + 1] === '\n') i += 1;
      add({ name: 'enter' }, i);
    } else if (char === '\u0003') add({ name: 'ctrl-c' }, i);
    else if (char === '\u0004') add({ name: 'ctrl-d' }, i);
    else if (char === '\u007f' || char === '\b') add({ name: 'backspace' }, i);
    else if (char >= ' ') add({ name: 'char', char }, i);
  }
  return keys;
}

/** What the guard needs from `process`: events and exit. Tests pass an EventEmitter with an `exit` spy. */
export interface GuardProcess {
  on(event: string, listener: () => void): unknown;
  off(event: string, listener: () => void): unknown;
  exit(code?: number): unknown;
}

const GUARDED_SIGNALS = [
  ['SIGINT', 130],
  ['SIGTERM', 143],
  ['SIGHUP', 129],
] as const;

/**
 * Run `restore` when the process is about to die while the terminal is in a special mode: on SIGINT / SIGTERM / SIGHUP
 * (then exit with 128 + signal, which is what the default action would have reported) and on exit. Returns the disposer.
 */
export function guardTerminal(restore: () => void, proc: GuardProcess = process): () => void {
  const handlers = GUARDED_SIGNALS.map(([signal, code]) => {
    const handler = (): void => {
      restore();
      dispose();
      proc.exit(code);
    };
    return [signal, handler] as const;
  });
  const onExit = (): void => restore();
  for (const [signal, handler] of handlers) proc.on(signal, handler);
  proc.on('exit', onExit);
  function dispose(): void {
    for (const [signal, handler] of handlers) proc.off(signal, handler);
    proc.off('exit', onExit);
  }
  return dispose;
}

/** True when arrow-key selection can run: a rich output and an input that supports raw mode. */
export function canSelect(io: PromptIo, ui: Ui): boolean {
  return ui.rich && io.input.isTTY === true && typeof io.input.setRawMode === 'function';
}

/** What a screen answers to a key that ends it; `echo` stays on the terminal as a dim trace of the choice. */
export interface Closing<R> {
  result: R;
  echo?: string;
}

/** A screen driven by single key presses. */
export interface KeyScreen<R> {
  /** The whole screen, one string per row: never wider than `ui.columns - 1` and never taller than `ui.rows - 1`. */
  lines: () => string[];
  /** Handle one key; `undefined` keeps the screen open and draws it again. Ctrl+C and Ctrl+D never get here. */
  onKey: (key: Exclude<Key, { name: 'text' }>) => Closing<R> | undefined;
  /** Handle a dropped or pasted text. Absent: it is ignored, never read as keys. */
  onText?: (text: string) => Closing<R> | undefined;
  /** Called once the screen is there, with what draws it again when `lines` has something new to say; it does nothing once the screen is closed. */
  onOpen?: (redraw: () => void) => void;
}

/** A long paste can arrive in several chunks: whatever follows within this time still belongs to it. */
const PASTE_WAIT_MS = 40;

/**
 * Show a screen until one of its keys ends it. Redraws in place, also when the window is resized, hides the cursor
 * while it is open, and always restores the terminal (raw mode off, cursor back) on a result, Ctrl+C / Ctrl+D (rejects
 * with `PromptCancelled`), stream errors, thrown errors, SIGINT / SIGTERM / SIGHUP and process exit. Call only when
 * `canSelect` is true.
 */
export function runKeys<R>(io: PromptIo, ui: Ui, screen: KeyScreen<R>, proc: GuardProcess = process): Promise<R> {
  return whileAsking(io.input, () => readKeyScreen(io, ui, screen, proc));
}

function readKeyScreen<R>({ input, output }: PromptIo, ui: Ui, screen: KeyScreen<R>, proc: GuardProcess): Promise<R> {
  // Closed between two screens: the end it would wait for has already come.
  if (input.readableEnded) return Promise.reject(new PromptCancelled());
  const { promise, resolve, reject } = Promise.withResolvers<R>();
  const setRawMode = (input.setRawMode as (mode: boolean) => unknown).bind(input);
  let drawn: string[] = [];
  let pasted = '';
  let pasteTimer: NodeJS.Timeout | undefined;
  let open = true;

  // A window made narrower wraps the rows that are already on screen, so they are counted at the width of now.
  const erase = (): string => CURSOR.upAndClear(drawn.reduce((rows, line) => rows + Math.max(1, Math.ceil(displayWidth(line) / ui.columns)), 0));

  const draw = (): void => {
    const lines = screen.lines();
    output.write(`${erase()}${lines.join('\n')}\n`);
    drawn = lines;
  };

  const restore = (): void => {
    if (!open) return;
    open = false;
    clearTimeout(pasteTimer);
    input.off('data', onData);
    input.off('error', finish);
    input.off('end', onEnd);
    output.off('resize', redraw);
    try {
      setRawMode(false);
    } finally {
      input.pause();
      output.write(`${erase()}${CURSOR.show}`);
    }
  };
  const release = guardTerminal(restore, proc);

  function finish(outcome: Closing<R> | Error): void {
    if (!open) return;
    try {
      restore();
    } catch (error) {
      release();
      reject(error);
      return;
    }
    release();
    if (outcome instanceof Error) {
      reject(outcome);
      return;
    }
    if (outcome.echo !== undefined) {
      const echo = wrap(`${ui.icons.arrow} ${outcome.echo}`, ui.columns - 1).map((part) => ui.dim(part));
      output.write(`${echo.join('\n')}\n`);
    }
    resolve(outcome.result);
  }

  /** Run a handler, then show the result: the screen is closed, or drawn again. Whatever it throws ends the screen. */
  function react(handle: () => Closing<R> | Error | undefined): void {
    try {
      const outcome = handle();
      if (outcome === undefined) draw();
      else finish(outcome);
    } catch (error) {
      finish(error instanceof Error ? error : new Error(String(error)));
    }
  }

  function redraw(): void {
    if (open) react(() => undefined);
  }
  function onEnd(): void {
    finish(new PromptCancelled());
  }
  function onPasted(): void {
    const text = pasted.replace(KEY_SEQUENCES, '').trim();
    pasted = '';
    react(() => (text === '' ? undefined : screen.onText?.(text)));
  }
  function onData(chunk: Buffer | string): void {
    const text = chunk.toString('utf8');
    let after = '';
    react(() => {
      const keys = pasted === '' || text === '\u0003' ? readKeys(text) : [{ key: { name: 'text' as const, text }, rest: '' }];
      for (const { key, rest } of keys) {
        if (key.name === 'ctrl-c' || key.name === 'ctrl-d') return new PromptCancelled();
        if (key.name === 'text') {
          pasted += key.text;
          clearTimeout(pasteTimer);
          pasteTimer = setTimeout(onPasted, PASTE_WAIT_MS);
          continue;
        }
        const closing = screen.onKey(key);
        if (closing !== undefined) {
          after = rest;
          return closing;
        }
      }
      return undefined;
    });
    putBack(input, after);
  }

  react(() => {
    output.write(CURSOR.hide);
    setRawMode(true);
    input.resume();
    input.on('data', onData);
    input.on('error', finish);
    input.on('end', onEnd);
    output.on('resize', redraw);
    return undefined;
  });
  screen.onOpen?.(redraw);
  return promise;
}

/** `text` on the first line after `prefix`, wrapped so every continuation starts under the text (hanging indent). */
export function wrapAfter(prefix: string, text: string, width: number): string[] {
  const indent = displayWidth(prefix);
  return wrap(text, Math.max(4, width - indent)).map((part, index) => `${index === 0 ? prefix : ' '.repeat(indent)}${part}`);
}

/**
 * The part of `lines` that fits in `room` rows and shows rows `from` up to (not including) `to`, in the middle when it can.
 * A dim marker in place of the first or last row says that there is more. `top` is the first of `lines` shown.
 */
export function scrollTo(lines: readonly string[], from: number, to: number, room: number, ui: Ui): { lines: string[]; top: number } {
  if (lines.length <= room) return { lines: [...lines], top: 0 };
  // Too low for markers: the rows asked for are all that can be shown.
  if (room < 3) return { lines: lines.slice(from, from + Math.max(1, room)), top: from };
  const inner = room - 2;
  const last = lines.length - inner;
  const top = Math.max(0, Math.min(from - Math.max(0, Math.floor((inner - (to - from)) / 2)), last));
  const up = ui.dim(`  ${ui.icons.up} ${ui.icons.ellipsis}`);
  const down = ui.dim(`  ${ui.icons.down} ${ui.icons.ellipsis}`);
  if (top <= 1) return { lines: [...lines.slice(0, room - 1), down], top: 0 };
  if (top >= last - 1) return { lines: [up, ...lines.slice(lines.length - room + 1)], top: lines.length - room + 1 };
  return { lines: [up, ...lines.slice(top, top + inner), down], top };
}

export interface SelectItem<V> {
  value: V;
  /** Text of the row (the caller makes it terminal-safe); wrapped to the window, never cut. */
  label: string;
  /** Optional second line under the label (dim), e.g. the path of a method the label names. */
  detail?: string;
  /** Pressing this single key picks the row at once ("1", "0", "l"). Compared case-insensitively. */
  key?: string;
  /** False greys the row out: arrows skip nothing (it stays focusable so its detail is readable) but it cannot be picked. */
  enabled?: boolean;
}

export interface SelectOptions<V> {
  title?: string;
  items: readonly SelectItem<V>[];
  /** The hint footer, e.g. "↑↓ move · Enter select · q quit". */
  hint: string;
  /** Row highlighted first (default 0). */
  initial?: number;
  /** The list takes files: a dropped or pasted text is returned as `text`. */
  acceptsText?: boolean;
}

export type SelectResult<V> = { picked: true; value: V; label: string } | { picked: false; text?: string };

/**
 * Show a list and let the user pick with ↑/↓ + Enter, a row's own key, or q / Esc / b (cancel: `{ picked: false }`). The
 * list scrolls inside the window when it is taller. See {@link runKeys} for how it treats the terminal.
 */
export function selectMenu<V>(io: PromptIo, ui: Ui, options: SelectOptions<V>, proc: GuardProcess = process): Promise<SelectResult<V>> {
  const { items } = options;
  let index = Math.min(Math.max(options.initial ?? 0, 0), Math.max(0, items.length - 1));

  const lines = (): string[] => {
    const width = ui.columns - 1;
    const hint = wrap(options.hint, width).map((part) => ui.dim(part));
    const title = options.title === undefined ? [] : [ui.bold(truncate(options.title, width, ui.icons.ellipsis))];
    const rows: string[] = [];
    let from = 0;
    let to = 0;
    for (const [position, item] of items.entries()) {
      const selected = position === index;
      if (selected) from = rows.length;
      const prefix = `${selected ? ui.icons.pointer : ' '} ${item.key === undefined ? '' : `${item.key} `}`;
      const paint = (text: string): string => (selected ? ui.accent(ui.bold(text)) : item.enabled === false ? ui.dim(text) : text);
      rows.push(...wrapAfter(prefix, item.label, width - 1).map(paint));
      if (item.detail !== undefined) rows.push(...wrapAfter(' '.repeat(displayWidth(prefix)), item.detail, width - 1).map((part) => ui.dim(part)));
      if (selected) to = rows.length;
    }
    // One row stays free under the list, or drawing it would scroll its top out of reach.
    const room = Math.max(1, ui.rows - 1 - title.length - hint.length);
    return [...title, ...scrollTo(rows, from, to, room, ui).lines, ...hint];
  };

  const pick = (item: SelectItem<V> | undefined): Closing<SelectResult<V>> | undefined =>
    item === undefined || item.enabled === false ? undefined : { result: { picked: true, value: item.value, label: item.label }, echo: item.label };

  return runKeys<SelectResult<V>>(
    io,
    ui,
    {
      lines,
      ...(options.acceptsText === true ? { onText: (text: string) => ({ result: { picked: false, text } }) } : {}),
      onKey: (key) => {
        switch (key.name) {
          case 'up':
            index = (index + items.length - 1) % items.length;
            break;
          case 'down':
            index = (index + 1) % items.length;
            break;
          case 'home':
            index = 0;
            break;
          case 'end':
            index = items.length - 1;
            break;
          case 'enter':
            return pick(items[index]);
          case 'esc':
            return { result: { picked: false } };
          case 'char': {
            const char = key.char.toLowerCase();
            const byKey = items.find((item) => item.key?.toLowerCase() === char);
            if (byKey !== undefined) return pick(byKey);
            if (char === 'q' || char === 'b') return { result: { picked: false } };
          }
        }
        return undefined;
      },
    },
    proc,
  );
}
