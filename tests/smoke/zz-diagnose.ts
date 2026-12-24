// Temporary: why do keys stop on Windows, and what takes so long at the start?
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { homeEnv } from '../helpers/home-env.ts';
import { offlineProgram } from '../helpers/pty.ts';
import { windowsPty } from '../helpers/windows-pty.ts';

process.stdout.write(`probe started\n`);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const fixture = (name: string) => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));

async function session(name: string, program: { command: string; args: readonly string[] }, extra: Record<string, string>, ready: string): Promise<void> {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pac-diag-')));
  mkdirSync(join(dir, 'app', 'data', 'sessions', 'telegram', 'a'), { recursive: true });
  writeFileSync(join(dir, 'app', 'checker.config.json'), JSON.stringify({ configVersion: 3, dataDir: 'data', apps: {} }));
  const log = join(dir, 'trace.log');
  const from = Date.now();
  const lines: string[] = [];
  const say = (text: string) => lines.push(`${String(Date.now() - from).padStart(6)} ${text}`);
  let seen = '';
  const pty = windowsPty.start({ command: program.command, args: [...program.args], env: { ...homeEnv(dir), PATH: process.env.PATH ?? '', TERM: 'xterm-256color', PHONE_APP_CHECKER_HOME: join(dir, 'app'), NETWORK_LOG: join(dir, 'n.log'), DIAG_LOG: log, ...extra }, cwd: dir, columns: 80, rows: 24 });
  let ended = false;
  void pty.exited.then(() => { ended = true; });
  pty.onData((text) => { if (seen === '') say('first byte'); seen += text; say(`out ${text.length} ${JSON.stringify(text.slice(0, 70))}`); });
  while (!seen.includes(ready) && Date.now() - from < 90_000) await wait(10);
  say('READY');
  for (const [key, label] of [['2', '2'], ['\u001b', 'Esc'], ['h', 'h'], ['\u001b', 'Esc'], ['h', 'h'], ['\r', 'Enter'], ['\u001b', 'Esc'], ['h', 'h']] as const) {
    await wait(1000);
    if (ended) break;
    say(`>>> ${label}`);
    pty.write(key);
  }
  await wait(1500);
  pty.kill();
  await Promise.race([pty.exited, wait(10_000)]);
  console.log(`\n######## ${name}\n${lines.join('\n')}`);
  if (existsSync(log)) console.log(`---- trace\n${readFileSync(log, 'utf8').trim().split('\n').map((line) => line.replace(/^\d+/, (at) => String(Number(at) - from).padStart(6))).join('\n')}`);
}

const menu = offlineProgram('menu-child.ts', ['--lang', 'vi']);
const traced = { command: menu.command, args: ['--import', pathToFileURL(fixture('zz-trace.ts')).href, ...menu.args] };
const keys = { command: process.execPath, args: ['--disable-warning=ExperimentalWarning', fixture('zz-keys.ts')] };
for (const round of [1, 2]) {
  await session(`menu as it is, ${round}`, traced, {}, 'Excel');
  await session(`menu, raw mode left late, ${round}`, traced, { DIAG_FIX: 'late' }, 'Excel');
  await session(`menu without trace, ${round}`, menu, {}, 'Excel');
  await session(`keys question, ${round}`, keys, { DIAG_MODE: 'question' }, 'READY');
  await session(`keys question-toggle, ${round}`, keys, { DIAG_MODE: 'question-toggle' }, 'READY');
}
process.exit(0);
