import { isatty } from 'node:tty';
import { IS_WINDOWS } from './platform.ts';

/** The part of a terminal's input that matters here; `process.stdin` is one. */
export interface RawInput {
  isRaw?: boolean;
  setRawMode(mode: boolean): unknown;
}

/**
 * Make `input` leave raw mode only once it has stopped reading, and not at all when the next screen asks for raw mode at
 * once. For Windows: a read that is under way when raw mode ends goes on as the read of a whole line, and after a question
 * such a read takes every key up to the next Enter, so that the menu seems to hang. Replaces the method itself: readline
 * calls it too, and whoever reads keys (questions, screens, src/idle-keys.ts) only says what it needs.
 */
export function leaveRawModeLate(input: RawInput, proc: { once(event: 'exit', listener: () => void): unknown } = process): void {
  const set = input.setRawMode.bind(input);
  let wanted = input.isRaw === true;
  input.setRawMode = (mode) => {
    wanted = mode;
    if (mode && input.isRaw !== true) set(true);
    // A pause takes effect in the next tick.
    if (!mode) setImmediate(() => !wanted && input.isRaw === true && set(false));
    return input;
  };
  // Nothing that waits runs any more then, and the console would stay raw for the shell.
  proc.once('exit', () => input.isRaw === true && set(false));
}

/**
 * Get the console of this process ready for questions and screens. Call once, before the first of them. Other systems do not
 * need it, and there Ctrl+Z has to end raw mode at once.
 */
export function prepareConsole(): void {
  if (IS_WINDOWS && isatty(0)) leaveRawModeLate(process.stdin);
}
