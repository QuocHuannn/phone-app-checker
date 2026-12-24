// The real program, as a user starts it: `node --disable-warning=ExperimentalWarning tests/smoke/program-smoke.ts`
// A fresh home whose path has blanks and Vietnamese letters, no account, no network, one synthetic number.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { homeEnv } from '../helpers/home-env.ts';

const PROGRAM = resolve(import.meta.dirname, '..', '..', 'bin', 'phone-app-checker.js');
const { version } = JSON.parse(readFileSync(resolve(import.meta.dirname, '..', '..', 'package.json'), 'utf8')) as { version: string };

const dir = mkdtempSync(join(tmpdir(), 'pac-program-'));
const user = join(dir, 'Nguyễn Văn An');
const list = join(user, 'khách hàng.csv');

/** Run one command line; it must end with 0 and say everything in `expected`. */
function run(args: string[], expected: string[]): void {
  const { status, stdout, stderr, error } = spawnSync(process.execPath, [PROGRAM, ...args], {
    cwd: user,
    encoding: 'utf8',
    timeout: 60_000,
    env: { ...process.env, ...homeEnv(user), PHONE_APP_CHECKER_HOME: join(user, 'dữ liệu của app') },
  });
  console.log(`$ phone-app-checker ${args.join(' ')}\n${stdout}${stderr}`);
  if (error !== undefined) throw error;
  if (status !== 0) throw new Error(`exit code ${status}`);
  for (const text of expected) if (!`${stdout}${stderr}`.includes(text)) throw new Error(`"${text}" is missing`);
}

try {
  mkdirSync(user);
  writeFileSync(list, 'Tên,SĐT\nChị Lan,0901234567\n');
  run(['--version'], [version]);
  run(['doctor'], [`${process.platform}/${process.arch}`, 'node:sqlite works', 'OK    data']);
  run(['report', list, '--out', join(user, 'kết quả.csv')], ['Report written to']);
  run(['report', list, '--out', join(user, 'kết quả.xlsx')], ['Report written to']);
  if (!readFileSync(join(user, 'kết quả.csv'), 'utf8').includes('+84901234567,VN')) throw new Error('the number is not in the report');
  run(['check', list, '--out', join(user, 'chưa có.csv'), '--dry-run'], []);
  if (existsSync(join(user, 'chưa có.csv'))) throw new Error('a dry run wrote a report');
  console.log('The program works.');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
