import { describe, expect, it, vi } from 'vitest';
import { readIdleKeys, withLeaveKeys, type IdleProcess } from '../src/idle-keys.ts';
import { askVisible, PromptCancelled } from '../src/prompt.ts';
import { fakeProcess, fakeTty } from './helpers/fake-tty.ts';

const ESC = '\u001b';
const CTRL_C = '\u0003';
const CTRL_Z = '\u001a';

function setup() {
  const tty = fakeTty();
  const kill = vi.fn();
  const proc = Object.assign(fakeProcess(), { kill, platform: 'darwin' });
  const stop = readIdleKeys(tty.io.input, proc as unknown as IdleProcess);
  return { tty, proc, kill, stop };
}

describe('keys between two questions', () => {
  it('never answer the next one, and one that is open loses none', async () => {
    const { tty, stop } = setup();
    await tty.send(`old\r${ESC}b`);
    const name = askVisible('Name: ', tty.io);
    // Typed after the answer before it, while the question is still on its way to the screen.
    tty.io.input.push('early\r');
    await vi.waitFor(() => expect(tty.screen()).toContain('Name: '));
    await tty.send('Lan');
    await tty.send('\r');
    expect(await name).toBe('Lan');
    await tty.send('left\r');
    const next = askVisible('Again: ', tty.io);
    await vi.waitFor(() => expect(tty.screen()).toContain('Again: '));
    await tty.send('Minh\r');
    expect(await next).toBe('Minh');
    stop();
    expect(tty.rawModes.at(-1)).toBe(false);
    expect(tty.flowing()).toBe(false);
  });

  it('Ctrl+C is the signal for whatever runs, and ends the program when nothing does; the terminal is given back first', async () => {
    const { tty, proc } = setup();
    const running = vi.fn();
    proc.on('SIGINT', running);
    await tty.send(CTRL_C);
    expect(running).toHaveBeenCalledOnce();
    expect(proc.exits).toEqual([]);
    proc.off('SIGINT', running);
    await tty.send(CTRL_C);
    expect(proc.exits).toEqual([130]);
    expect(tty.rawModes.at(-1)).toBe(false);
  });

  it.each([['SIGTERM', 143], ['SIGHUP', 129]])('%s and the end of the process give the terminal back', (signal, code) => {
    const { tty, proc } = setup();
    proc.emit(signal);
    expect(proc.exits).toEqual([code]);
    expect(tty.rawModes.at(-1)).toBe(false);
    const other = setup();
    other.proc.emit('exit');
    expect(other.tty.rawModes.at(-1)).toBe(false);
  });

  it('Ctrl+Z gives the terminal back for as long as the program is stopped', async () => {
    const { tty, proc, kill, stop } = setup();
    await tty.send(CTRL_Z);
    expect(tty.rawModes.at(-1)).toBe(false);
    expect(kill).toHaveBeenCalledWith(0, 'SIGTSTP');
    proc.emit('SIGCONT');
    expect(tty.rawModes.at(-1)).toBe(true);
    stop();
  });

  it('a window that was closed meanwhile cancels the next question instead of leaving it open', async () => {
    const { tty, stop } = setup();
    tty.io.input.push(null);
    await expect(askVisible('Name: ', tty.io)).rejects.toBeInstanceOf(PromptCancelled);
    stop();
  });

  it('while something can be left, Esc, b, Ctrl+C and Ctrl+D leave it and nothing else; a question in between has its own keys', async () => {
    const { tty, proc, stop } = setup();
    const left = vi.fn();
    const end = Promise.withResolvers<void>();
    const work = withLeaveKeys(tty.io.input, left, async () => {
      const code = await askVisible('Code: ', tty.io);
      await end.promise;
      return code;
    });
    await vi.waitFor(() => expect(tty.screen()).toContain('Code: '));
    await tty.send('b1\r');
    expect(left).not.toHaveBeenCalled();
    for (const key of ['x', '\r', `${ESC}[A`, 'abc']) await tty.send(key);
    expect(left).not.toHaveBeenCalled();
    for (const key of [ESC, 'b', 'B', CTRL_C, '\u0004']) await tty.send(key);
    expect(left).toHaveBeenCalledTimes(5);
    expect(proc.exits).toEqual([]);
    end.resolve();
    expect(await work).toBe('b1');
    await tty.send(ESC);
    expect(left).toHaveBeenCalledTimes(5);
    stop();
  });

  it('without a reader the work just runs', async () => {
    expect(await withLeaveKeys(fakeTty().io.input, () => {}, async () => 5)).toBe(5);
  });
});
