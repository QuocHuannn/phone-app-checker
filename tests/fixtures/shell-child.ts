// What a shell does: runs the menu in its own terminal, then reads a line from it. argv: the command line of the program.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const menu = fileURLToPath(new URL('./menu-child.ts', import.meta.url));
const { status } = spawnSync(process.execPath, [...process.execArgv, menu, ...process.argv.slice(2)], { stdio: 'inherit' });
process.stdout.write(`ended with ${status}\nshell> `);
process.stdin.once('data', (line: Buffer) => {
  process.stdout.write(`\nread ${JSON.stringify(line.toString().trimEnd())}\n`);
  process.exit(0);
});
