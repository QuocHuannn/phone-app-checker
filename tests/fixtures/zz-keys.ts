// Temporary: a program that only reads keys. DIAG_MODE: raw (never leaves raw mode), toggle (as our screens do), late.
import { setTimeout as wait } from 'node:timers/promises';
const mode = process.env.DIAG_MODE;
const { stdin, stdout } = process;
stdin.setRawMode(true);
stdin.resume();
stdout.write('READY\r\n');
stdin.on('data', (chunk) => {
  stdout.write(`KEY ${JSON.stringify(chunk.toString())}\r\n`);
  if (mode !== 'toggle') return;
  stdin.setRawMode(false);
  stdin.pause();
  void Promise.resolve().then(() => { stdin.setRawMode(true); stdin.resume(); });
});
await wait(60_000);
