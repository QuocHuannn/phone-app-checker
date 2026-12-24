import { setImmediate as turn } from 'node:timers/promises';
import type { PromptIo } from './prompt.ts';

/*
 * What is typed while no question is open. Left in the terminal it would be the answer to the next question, before anybody
 * has read that one: a second Enter while a file is read would start the check. So one reader takes the keys for as long as
 * the menu runs. It steps aside while a question is open and drops everything else, except the keys that stop something.
 */

type Input = PromptIo['input'];

/** What the reader needs from `process`. */
export interface IdleProcess {
  on(event: string, listener: () => void): unknown;
  once(event: string, listener: () => void): unknown;
  off(event: string, listener: () => void): unknown;
  emit(event: string): unknown;
  listenerCount(event: string): number;
  kill(pid: number, signal: string): unknown;
  exit(code?: number): unknown;
  platform: string;
}

const SIGNALS = [
  ['SIGINT', 130],
  ['SIGTERM', 143],
  ['SIGHUP', 129],
] as const;

const readers = new WeakMap<Input, IdleKeys>();

/** The terminal is in raw mode all the while, so that nothing typed is shown either, not even over a dashboard. */
class IdleKeys {
  onLeave: (() => void) | undefined;
  private readonly input: Input;
  private readonly proc: IdleProcess;
  private readonly handlers: readonly (readonly [string, () => void])[];
  private isReading = false;
  private isGone = false;

  constructor(input: Input, proc: IdleProcess) {
    this.input = input;
    this.proc = proc;
    this.handlers = [
      ...SIGNALS.map(([signal, code]) => {
        const end = (): void => {
          // A running check or an open panel has its own way to end.
          if (proc.listenerCount(signal) > 1) return;
          this.setRawMode(false);
          proc.exit(code);
        };
        return [signal, end] as const;
      }),
      ['exit', () => this.setRawMode(false)],
    ];
    for (const [event, handler] of this.handlers) proc.on(event, handler);
    input.on('error', this.onGone);
    input.on('end', this.onGone);
    this.read();
  }

  /** Let a question have the keys, but none that were pressed before it is on the screen. */
  async aside<T>(ask: () => Promise<T>): Promise<T> {
    // What was typed is read between two turns of the event loop, and the first of them may have looked before something
    // long kept the program busy.
    await turn();
    await turn();
    this.isReading = false;
    this.input.off('data', this.onData);
    try {
      return await ask();
    } finally {
      this.read();
    }
  }

  stop(): void {
    for (const [event, handler] of this.handlers) this.proc.off(event, handler);
    this.input.off('data', this.onData);
    this.input.off('error', this.onGone);
    this.input.off('end', this.onGone);
    this.setRawMode(false);
    this.input.pause();
    readers.delete(this.input);
  }

  private read(): void {
    if (this.isGone) return;
    this.isReading = true;
    this.setRawMode(true);
    this.input.on('data', this.onData);
    this.input.resume();
  }

  private setRawMode(mode: boolean): void {
    if (!this.isGone) this.input.setRawMode?.(mode);
  }

  /** The window was closed. A check that is running ends in its own way; the next question finds the input at its end. */
  private readonly onGone = (): void => {
    this.isGone = true;
  };

  private readonly onData = (chunk: Buffer | string): void => {
    const text = chunk.toString('utf8');
    if (this.onLeave !== undefined && (/^\u001b+$|[\u0003\u0004]/.test(text) || text.toLowerCase() === 'b')) this.onLeave();
    else if (text.includes('\u0003')) this.proc.emit('SIGINT');
    else if (text.includes('\u001a') && this.proc.platform !== 'win32') this.suspend();
  };

  /** Ctrl+Z, which a terminal in raw mode only passes on: the shell gets it back as it was, `fg` goes on from there. */
  private suspend(): void {
    this.setRawMode(false);
    this.proc.once('SIGCONT', () => {
      if (this.isReading) this.setRawMode(true);
    });
    // The whole group, as the terminal does it: what waits for this program stops with it.
    this.proc.kill(0, 'SIGTSTP');
  }
}

/** Read the keys of `input` between the questions, until the function it returns is called. */
export function readIdleKeys(input: Input, proc: IdleProcess = process as IdleProcess): () => void {
  const reader = new IdleKeys(input, proc);
  readers.set(input, reader);
  return () => reader.stop();
}

/** Ask something on `input`. Where its keys are read between the questions, the ones pressed before this one are gone by then. */
export function whileAsking<T>(input: Input, ask: () => Promise<T>): Promise<T> {
  const reader = readers.get(input);
  return reader === undefined ? ask() : reader.aside(ask);
}

/**
 * While `work` runs and no question is open, Esc, `b`, Ctrl+C and Ctrl+D call `onLeave`, each time they are pressed, instead
 * of ending the program. Without a reader (piped input, a terminal without single keys) Ctrl+C is the signal it always was.
 */
export async function withLeaveKeys<T>(input: Input, onLeave: () => void, work: () => Promise<T>): Promise<T> {
  const reader = readers.get(input);
  if (reader === undefined) return work();
  reader.onLeave = onLeave;
  try {
    return await work();
  } finally {
    reader.onLeave = undefined;
  }
}
