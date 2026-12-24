// Temporary: how does a key get lost after a question on Windows?
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { translator } from '../../src/i18n/index.ts';
import { homeEnv } from '../helpers/home-env.ts';
import { screenGrid } from '../helpers/screen-grid.ts';
import { offlineProgram, systemPty } from '../helpers/pty.ts';

const vi = translator('vi');
let dir: string;
beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'pac-diag-')));
  mkdirSync(join(dir, 'app', 'data', 'sessions', 'telegram', 'a'), { recursive: true });
  writeFileSync(join(dir, 'app', 'checker.config.json'), JSON.stringify({ configVersion: 3, dataDir: 'data', apps: {} }));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe.runIf(process.platform === 'win32')('diagnose', () => {
  it.each([0, 20, 300, 1000])('Esc at a question, then Esc after %d ms, five times', async (delay) => {
    const program = offlineProgram('menu-child.ts', ['--lang', 'vi']);
    const pty = systemPty.start({ ...program, env: { ...homeEnv(dir), PATH: process.env.PATH ?? '', TERM: 'xterm-256color', PHONE_APP_CHECKER_HOME: join(dir, 'app'), NETWORK_LOG: join(dir, 'n.log') }, cwd: dir, columns: 80, rows: 24 });
    const grid = screenGrid({ columns: 80, rows: 24 });
    let bytes = 0;
    pty.onData((text) => { bytes += text.length; grid.feed(text); });
    const started = Date.now();
    const report: string[] = [];
    const until = async (text: string, limit: number): Promise<number | undefined> => {
      const from = Date.now();
      while (Date.now() - from < limit) {
        if (grid.snapshot().includes(text)) return Date.now() - from;
        await wait(5);
      }
      return undefined;
    };
    report.push(`menu after ${await until(vi('menuCheck'), 60_000)} ms`);
    for (let round = 1; round <= 5; round += 1) {
      await wait(delay);
      pty.write('2');
      const question = await until('Số điện thoại (', 5000);
      await wait(delay);
      pty.write('\u001b');
      const back = await until(vi('menuCheck'), 5000);
      await wait(delay);
      // The key that may get lost: open the guide and come back.
      pty.write('h');
      let guide = await until(vi('guideTitle'), 3000);
      let presses = 1;
      while (guide === undefined && presses < 4) {
        presses += 1;
        pty.write('h');
        guide = await until(vi('guideTitle'), 3000);
      }
      report.push(`round ${round}: question ${question} ms, back ${back} ms, guide ${guide} ms after ${presses} presses`);
      if (guide === undefined) break;
      await wait(delay);
      pty.write('\u001b');
      const home = await until(vi('menuCheck'), 5000);
      report.push(`   home ${home} ms`);
    }
    console.log(`DIAG delay ${delay}: total ${Date.now() - started} ms, ${bytes} bytes\n${report.map((line) => `DIAG   ${line}`).join('\n')}\nDIAG last screen:\n${grid.snapshot().trim()}`);
    pty.kill();
    await pty.exited;
    expect(true).toBe(true);
  }, 120_000);
});
