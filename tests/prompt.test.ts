import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { askHidden, askVisible, PromptBack, PromptCancelled, type PromptIo } from '../src/prompt.ts';

function terminal() {
  const setRawMode = vi.fn();
  const input = Object.assign(new PassThrough(), { isTTY: true, setRawMode });
  const output = new PassThrough();
  const written: string[] = [];
  output.on('data', (chunk: Buffer) => written.push(chunk.toString('utf8')));
  const io: PromptIo = { input, output };
  return { io, input, setRawMode, written: () => written.join('') };
}

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('askHidden on a terminal', () => {
  it('never echoes the secret, honours backspace, and restores the terminal', async () => {
    const t = terminal();
    const answer = askHidden('Password: ', t.io);
    expect(t.setRawMode).toHaveBeenLastCalledWith(true);

    t.input.write('s3cr');
    t.input.write('3x');
    t.input.write('\u007f');
    t.input.write('T\r');

    expect(await answer).toBe('s3cr3T');
    expect(t.written()).toBe('Password: \n');
    expect(t.setRawMode.mock.calls.map((call) => call[0])).toEqual([true, false]);
  });

  it('cancels on Ctrl-C and Ctrl-D and restores the terminal', async () => {
    for (const key of ['\u0003', '\u0004']) {
      const t = terminal();
      const answer = askHidden('Code: ', t.io);
      t.input.write(`12${key}34\r`);
      await expect(answer).rejects.toBeInstanceOf(PromptCancelled);
      expect(t.setRawMode.mock.calls.map((call) => call[0])).toEqual([true, false]);
      expect(t.written()).not.toContain('12');
    }
  });

  it('restores the terminal when the input stream ends or fails', async () => {
    const ended = terminal();
    const first = askHidden('Code: ', ended.io);
    ended.input.end();
    await expect(first).rejects.toBeInstanceOf(PromptCancelled);
    expect(ended.setRawMode).toHaveBeenLastCalledWith(false);

    const failing = terminal();
    const second = askHidden('Code: ', failing.io);
    await tick();
    failing.input.emit('error', new Error('tty gone'));
    await expect(second).rejects.toThrow('tty gone');
    expect(failing.setRawMode).toHaveBeenLastCalledWith(false);
  });

  it('stops listening once settled so later input is not captured', async () => {
    const t = terminal();
    const answer = askHidden('Code: ', t.io);
    t.input.write('1\r');
    await answer;
    expect(t.input.listenerCount('data')).toBe(0);
    expect(t.input.listenerCount('error')).toBe(0);
  });
});

describe('Esc and b go back at every prompt', () => {
  it.each([['askVisible', askVisible], ['askHidden', askHidden]] as const)('%s: Esc at once and a lone b, in any case, with nothing left behind', async (_name, ask) => {
    for (const keys of ['\u001b', 'b\r', ' B \r']) {
      const t = terminal();
      const answer = ask('File: ', t.io);
      t.input.write(keys);
      await expect(answer, JSON.stringify(keys)).rejects.toBeInstanceOf(PromptBack);
      expect(t.setRawMode).toHaveBeenLastCalledWith(false);
      expect(t.input.listenerCount('keypress')).toBe(0);
      expect(t.written().endsWith('\n')).toBe(true);
    }
  });

  it.each([['askVisible', askVisible], ['askHidden', askHidden]] as const)('%s: b inside a longer answer and a lone q are ordinary letters', async (_name, ask) => {
    for (const text of ['bob', 'b b', 'q']) {
      const t = terminal();
      const answer = ask('Name: ', t.io);
      t.input.write(`${text}\r`);
      expect(await answer).toBe(text);
    }
  });

  it('an arrow key is not Esc, and leaves nothing in a secret', async () => {
    // readline has no cursor keys on a dumb terminal, which is what a test runner may have.
    vi.stubEnv('TERM', 'xterm-256color');
    const shown = terminal();
    const name = askVisible('Name: ', shown.io);
    shown.input.write('ac');
    shown.input.write('\u001b[D');
    shown.input.write('b\r');
    expect(await name).toBe('abc');

    const hidden = terminal();
    const code = askHidden('Code: ', hidden.io);
    hidden.input.write('12');
    hidden.input.write('\u001b[A');
    hidden.input.write('\u001b[200~34\u001b[201~\r');
    expect(await code).toBe('1234');
    vi.unstubAllEnvs();
  });

  it('only the first line of a paste answers; the rest is not kept for the next question', async () => {
    const t = terminal();
    const first = askVisible('File: ', t.io);
    t.input.write('/a.csv\nyes\n');
    expect(await first).toBe('/a.csv');
    const second = askVisible('Overwrite? ', t.io);
    t.input.write('n\r');
    expect(await second).toBe('n');
  });

  it('Ctrl+C read together with the answer before it still stops; other keys were pressed when nothing was asked', async () => {
    vi.stubEnv('TERM', 'xterm-256color');
    const t = terminal();
    const first = askVisible('File: ', t.io).catch(() => 'back');
    t.input.write('/a.csv\r\u0003');
    await first;
    await expect(askVisible('Name: ', t.io)).rejects.toBeInstanceOf(PromptCancelled);
    for (const keys of ['/a.csv\r\u001b', '\u001b\u001b', '1\r2\r']) {
      const hidden = askHidden('Code: ', t.io).catch(() => 'back');
      t.input.write(keys);
      await hidden;
      const next = askHidden('Password: ', t.io);
      t.input.write('ok\r');
      expect(await next, JSON.stringify(keys)).toBe('ok');
    }
    vi.unstubAllEnvs();
  });

  it('going back counts as cancelling for a caller that does not know about it', () => {
    expect(new PromptBack()).toBeInstanceOf(PromptCancelled);
  });
});

describe('prompts on piped input', () => {
  it('reads a hidden answer as one line and writes only the question', async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    const written: string[] = [];
    output.on('data', (chunk: Buffer) => written.push(chunk.toString('utf8')));
    const answer = askHidden('Password: ', { input, output });
    input.write('hunter2\nignored\n');
    expect(await answer).toBe('hunter2');
    expect(written.join('')).toBe('Password: ');
  });

  it('askVisible resolves the typed answer and rejects when input ends early', async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    const answer = askVisible('Phone: ', { input, output });
    input.write('+84901234567\n');
    expect(await answer).toBe('+84901234567');

    const closed = new PassThrough();
    const early = askVisible('Phone: ', { input: closed, output });
    closed.end();
    await expect(early).rejects.toBeInstanceOf(PromptCancelled);
  });
});
