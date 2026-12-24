// Temporary: a program that only reads keys. DIAG_MODE: raw (never leaves raw mode), toggle (as our screens do), late.
import { setTimeout as wait } from 'node:timers/promises';
import { askVisible } from '../../src/prompt.ts';
const mode = process.env.DIAG_MODE;
const { stdin, stdout } = process;
if (mode?.startsWith('question')) {
  stdout.write('READY\r\n');
  await askVisible('QUESTION ').then((answer) => stdout.write(`ANSWER ${answer}\r\n`), () => stdout.write('BACK\r\n'));
}
stdin.setRawMode(true);
stdin.resume();
stdout.write('READY\r\n');
stdin.on('data', (chunk) => {
  stdout.write(`KEY ${JSON.stringify(chunk.toString())}\r\n`);
  if (mode !== 'toggle' && mode !== 'question-toggle') return;
  stdin.setRawMode(false);
  stdin.pause();
  void Promise.resolve().then(() => { stdin.setRawMode(true); stdin.resume(); });
});
await wait(60_000);
