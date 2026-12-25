import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import { whileAsking } from './idle-keys.ts';

/** Streams a prompt talks to; tests pass fakes, production uses the process TTY. */
export interface PromptIo {
  input: Readable & { isTTY?: boolean; setRawMode?: (mode: boolean) => unknown };
  output: Writable;
}

const defaultIo = (): PromptIo => ({ input: process.stdin, output: process.stdout });

export class PromptCancelled extends Error {
  constructor() {
    super('Input cancelled');
    this.name = 'PromptCancelled';
  }
}

/**
 * The person wants to go back: Esc, or `b` as the whole answer. These two mean the same at every prompt and in every
 * list, so no caller has to look for them. A command that does not handle it ends like one that was cancelled.
 */
export class PromptBack extends PromptCancelled {
  constructor() {
    super();
    this.name = 'PromptBack';
  }
}

const BACK_ANSWER = /^\s*b\s*$/i;

/** What a terminal sends besides text: arrow and function keys, and the marks around a paste. */
export const KEY_SEQUENCES = /\u001b\[[0-?]*[ -/]*[@-~]|\u001bO./g;

/**
 * Put back a Ctrl+C that a busy program read together with the key that ended a question or a screen: it stops whatever comes
 * next. The other keys of `rest` are dropped, they were pressed when nothing was asked.
 */
export function putBack(input: PromptIo['input'], rest: string): void {
  if (rest.includes('\u0003')) input.unshift('\u0003');
}

/** How long to wait for the rest of an arrow key's bytes before a lone ESC counts as the Esc key. */
const ESC_WAIT_MS = 50;

/** Ask a question whose answer may be shown on screen (e.g. the account's own phone number). Rejects with {@link PromptBack} on Esc or a lone `b`. */
export function askVisible(question: string, io: PromptIo = defaultIo()): Promise<string> {
  return whileAsking(io.input, () => readVisible(question, io));
}

function readVisible(question: string, { input, output }: PromptIo): Promise<string> {
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  // Closed between two questions: readline would wait for an end that has already come.
  if (input.readableEnded) return Promise.reject(new PromptCancelled());
  const rl = createInterface({ input, output, terminal: input.isTTY === true, escapeCodeTimeout: ESC_WAIT_MS });
  let ended = false;
  let read = '';
  /** `end`: the key in the last thing read that ended the question. */
  const finish = (outcome: { value: string } | { error: Error }, end?: RegExp): void => {
    if (ended) return;
    ended = true;
    input.off('keypress', onKeypress);
    input.off('data', onRead);
    rl.close();
    const at = end === undefined ? null : end.exec(read);
    if (at !== null && input.isTTY === true) putBack(input, read.slice(at.index + at[0].length));
    if ('error' in outcome) reject(outcome.error);
    else resolve(outcome.value);
  };
  // readline reports key presses only while it drives a terminal; a piped answer can still be a lone `b`.
  const onKeypress = (_text: string | undefined, key: { name?: string }): void => {
    if (key.name !== 'escape') return;
    output.write('\n');
    finish({ error: new PromptBack() }, /\u001b/);
  };
  const onRead = (chunk: Buffer | string): void => {
    read = chunk.toString('utf8');
  };
  input.on('keypress', onKeypress);
  // Before readline, which answers from inside its own listener.
  input.prependListener('data', onRead);
  rl.once('SIGINT', () => finish({ error: new PromptCancelled() }));
  // Back from Ctrl+Z: readline stops listening then, and with nothing else to wait for the program would end.
  rl.on('SIGCONT', () => rl.resume());
  rl.once('close', () => finish({ error: new PromptCancelled() }));
  rl.question(question, (answer) => finish(BACK_ANSWER.test(answer) ? { error: new PromptBack() } : { value: answer }, /\r\n|\r|\n/));
  return promise;
}

/**
 * Ask for a secret (login code, two-step password) without echoing it. On a terminal the input is
 * read in raw mode and nothing but the prompt is written (or, with `options.mask`, one mask character per
 * typed character, so a paste visibly arrived without showing it); the terminal is restored on success,
 * Ctrl-C/Ctrl-D, stream errors and early end of input. Non-terminal input is read as one line.
 * Rejects with {@link PromptBack} on Esc or a lone `b`.
 */
export function askHidden(question: string, io: PromptIo = defaultIo(), options: { mask?: string } = {}): Promise<string> {
  return whileAsking(io.input, () => readHidden(question, io, options));
}

function readHidden(question: string, { input, output }: PromptIo, options: { mask?: string }): Promise<string> {
  if (input.isTTY !== true || typeof input.setRawMode !== 'function') {
    // Piped input never echoes; read a single line without writing it anywhere.
    return readVisible(question, { input, output });
  }
  if (input.readableEnded) return Promise.reject(new PromptCancelled());

  const { promise, resolve, reject } = Promise.withResolvers<string>();
  const setRawMode = input.setRawMode.bind(input);
  let secret = '';
  output.write(question);
  setRawMode(true);
  input.resume();

  const finish = (outcome: { value: string } | { error: Error }, rest = ''): void => {
    input.off('data', onData);
    input.off('error', onError);
    input.off('end', onEnd);
    try {
      setRawMode(false);
    } finally {
      input.pause();
      output.write('\n');
    }
    putBack(input, rest);
    if ('error' in outcome) reject(outcome.error);
    else resolve(outcome.value);
  };
  const onError = (error: Error): void => finish({ error });
  const onEnd = (): void => finish({ error: new PromptCancelled() });
  const onData = (chunk: Buffer | string): void => {
    const text = chunk.toString('utf8').replace(KEY_SEQUENCES, '');
    if (/^\u001b+$/.test(text)) return finish({ error: new PromptBack() }, text.slice(1));
    for (const [i, char] of [...text].entries()) {
      if (char === '\r' || char === '\n') return finish(BACK_ANSWER.test(secret) ? { error: new PromptBack() } : { value: secret }, [...text].slice(i + 1).join(''));
      if (char === '\u0003' || char === '\u0004') return finish({ error: new PromptCancelled() });
      if (char === '\u007f' || char === '\b') {
        if (secret.length > 0 && options.mask !== undefined) output.write('\b \b');
        secret = secret.slice(0, -1);
      } else if (char >= ' ') {
        secret += char;
        if (options.mask !== undefined) output.write(options.mask);
      }
    }
  };
  input.on('data', onData);
  input.on('error', onError);
  input.on('end', onEnd);
  return promise;
}
