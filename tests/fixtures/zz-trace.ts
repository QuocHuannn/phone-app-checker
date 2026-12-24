// Temporary: logs what happens to the keyboard. DIAG_FIX=late leaves raw mode only when nothing asked for it again.
import { appendFileSync } from 'node:fs';
const file = process.env.DIAG_LOG ?? '';
const log = (text: string): void => appendFileSync(file, `${Date.now()} ${text}\n`);
log(`node started at ${Math.round(performance.timeOrigin)}`);
const stdin = process.stdin as any;
const { setRawMode, pause, resume, push } = stdin;
const reading = (): string => `reading=${stdin._handle?.reading} raw=${stdin.isRaw} flowing=${stdin.readableFlowing} paused=${stdin.isPaused()} data=${stdin.listenerCount('data')} keypress=${stdin.listenerCount('keypress')} len=${stdin.readableLength}`;
let wanted = false;
stdin.setRawMode = (mode: boolean) => {
  log(`setRawMode ${mode} ${reading()}`);
  if (process.env.DIAG_FIX !== 'late') return setRawMode.call(stdin, mode);
  wanted = mode;
  if (mode) { if (!stdin.isRaw) setRawMode.call(stdin, true); }
  else setImmediate(() => { if (!wanted && stdin.isRaw) { log(`raw off now ${reading()}`); setRawMode.call(stdin, false); } });
  return stdin;
};
stdin.pause = () => { log(`pause ${reading()}`); return pause.call(stdin); };
stdin.resume = () => { log(`resume ${reading()}`); return resume.call(stdin); };
stdin.push = (chunk: Buffer | null, encoding?: BufferEncoding) => { log(`got ${JSON.stringify(chunk?.toString())}`); return push.call(stdin, chunk, encoding); };
let first = true;
const write = process.stdout.write.bind(process.stdout) as any;
process.stdout.write = ((...args: unknown[]) => { if (first) { first = false; log('first output'); } return write(...args); }) as any;
setInterval(() => log(`alive ${reading()}`), 2000).unref();
