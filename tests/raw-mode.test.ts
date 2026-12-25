import { EventEmitter } from 'node:events';
import { setImmediate as turn } from 'node:timers/promises';
import { expect, it } from 'vitest';
import { leaveRawModeLate } from '../src/raw-mode.ts';

/** A console as Windows has it: `stuck` when raw mode ended during a read. */
function windowsConsole() {
  const input = {
    isRaw: false,
    reading: false,
    stuck: false,
    changes: [] as boolean[],
    setRawMode(mode: boolean): unknown {
      input.changes.push(mode);
      if (!mode && input.reading) input.stuck = true;
      input.isRaw = mode;
      return input;
    },
    resume: () => void (input.reading = true),
    pause: () => process.nextTick(() => (input.reading = false)),
  };
  const proc = new EventEmitter();
  leaveRawModeLate(input, proc);
  return { input, proc };
}

it('raw mode ends after the read, whichever of the two is asked for first', async () => {
  for (const close of [['setRawMode', 'pause'], ['pause', 'setRawMode']] as const) {
    const { input } = windowsConsole();
    input.setRawMode(true);
    input.resume();
    for (const step of close) step === 'pause' ? input.pause() : input.setRawMode(false);
    expect(input.isRaw).toBe(true);
    await turn();
    expect(input).toMatchObject({ isRaw: false, reading: false, stuck: false });
  }
});

it('stays raw from one screen to the next', async () => {
  const { input } = windowsConsole();
  input.setRawMode(true);
  input.setRawMode(false);
  input.setRawMode(true);
  await turn();
  expect(input.isRaw).toBe(true);
  expect(input.changes).toEqual([true]);
});

it('gives the console back when the program ends at once', () => {
  const { input, proc } = windowsConsole();
  input.setRawMode(true);
  input.setRawMode(false);
  proc.emit('exit');
  expect(input.isRaw).toBe(false);
});
