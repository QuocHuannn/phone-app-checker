import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { explain, install, uninstall, type SetupHost } from '../release/windows/setup.ts';
import { packageVersion } from '../src/home.ts';
import { acquireLifecycleShared, lifecycleDir } from '../src/lock.ts';
import { installTreeRoot } from '../src/paths.ts';
import { useHome } from './helpers/home-env.ts';

/*
 * What installing and uninstalling do with files, on every system. What Windows itself decides (the shortcut, the Desktop,
 * a program that is running) is checked by scripts/verify-release-windows.mjs.
 */

const VERSION = packageVersion();
const RELEASE = resolve('release', 'windows');

let root: string;
let desktop: string;
let data: string;
let source: string;
let restoreHome: () => void;
let printed: string[];
let answers: string[];
let host: SetupHost;

beforeEach(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'pac-setup-')));
  const home = join(root, 'Nguyễn Văn Ẩn');
  desktop = join(home, 'Desktop');
  data = join(home, 'data', 'phone-app-checker');
  mkdirSync(desktop, { recursive: true });
  mkdirSync(join(data, 'data'), { recursive: true });
  writeFileSync(join(data, 'checker.config.json'), JSON.stringify({ configVersion: 3, dataDir: 'data' }));
  restoreHome = useHome(home);
  vi.stubEnv('PHONE_APP_CHECKER_HOME', data);
  vi.stubEnv('OneDrive', '');
  source = program(VERSION);
  printed = [];
  answers = [];
  // No PowerShell: as on a computer where it is forbidden.
  host = { source, say: (text) => printed.push(text), ask: async () => answers.shift() ?? '', powershell: () => undefined };
});

afterEach(() => {
  restoreHome();
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

/** An extracted zip whose program only says that it is version `says`. */
function program(says: string): string {
  const folder = join(root, `phone-app-checker ${says}`);
  for (const part of ['runtime', 'app/bin', 'app/release/windows', 'app/docs/assets']) mkdirSync(join(folder, part), { recursive: true });
  const node = join(folder, 'runtime', 'node.exe');
  if (process.platform === 'win32') copyFileSync(process.execPath, node);
  else symlinkSync(process.execPath, node);
  writeFileSync(join(folder, 'app', 'bin', 'phone-app-checker.js'), `console.log(${JSON.stringify(says)});`);
  for (const name of ['current.cmd', 'desktop.cmd']) copyFileSync(join(RELEASE, name), join(folder, 'app', 'release', 'windows', name));
  writeFileSync(join(folder, 'app', 'docs', 'assets', 'favicon.ico'), '');
  return folder;
}

const inUse = (): string => readFileSync(join(installTreeRoot(), 'current.txt'), 'utf8').trim();
const versions = (): string[] => readdirSync(installTreeRoot(), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);

describe('installing', () => {
  it('again goes into a folder of its own, switches to it, and then removes the one before', async () => {
    await install(host);
    expect([inUse(), versions()]).toEqual([VERSION, [VERSION]]);
    await install(host);
    expect([inUse(), versions()]).toEqual([`${VERSION}-2`, [`${VERSION}-2`]]);
    expect(readdirSync(installTreeRoot()).sort()).toEqual([`${VERSION}-2`, 'Go cai dat.cmd', 'Phone App Checker.cmd', 'current.txt', 'phone-app-checker.ico']);
  });

  it('from the installed copy only puts the icon back', async () => {
    await install(host);
    rmSync(join(desktop, 'Phone App Checker.cmd'));
    await install({ ...host, source: join(installTreeRoot(), VERSION) });
    expect([inUse(), versions()]).toEqual([VERSION, [VERSION]]);
    expect(existsSync(join(desktop, 'Phone App Checker.cmd'))).toBe(true);
  });

  it('a copy that does not start leaves the version in use as it was', async () => {
    await install(host);
    await expect(install({ ...host, source: program('0.0.0') })).rejects.toThrow(/says that it is version 0\.0\.0/);
    expect([inUse(), versions()]).toEqual([VERSION, [VERSION]]);
    await install(host); // and the lock was given back
  });

  it('puts a script on the Desktop where Windows makes no shortcut, but never over a file of somebody else', async () => {
    await install(host);
    const icon = join(desktop, 'Phone App Checker.cmd');
    expect(readFileSync(icon, 'utf8')).toBe(readFileSync(join(RELEASE, 'desktop.cmd'), 'utf8'));
    writeFileSync(icon, 'mine');
    await install(host);
    expect(readFileSync(icon, 'utf8')).toBe('mine');
    expect(printed.join('\n')).toContain('Không đặt được biểu tượng');
    await uninstall(host);
    expect(readFileSync(icon, 'utf8')).toBe('mine');
  });

  it('waits for nobody: while a command runs it says so, in Vietnamese first', async () => {
    const running = acquireLifecycleShared(lifecycleDir());
    const refusal = await install(host).then(() => undefined, (error: unknown) => error);
    running.release();
    expect(explain(refusal)).toMatch(/^Phone App Checker đang chạy\./);
    expect(existsSync(installTreeRoot())).toBe(false);
  });
});

describe('uninstalling', () => {
  it.each(['', 'x', 'xoa di', 'y', 'không xóa'])('keeps the data after the answer "%s"', async (answer) => {
    await install(host);
    answers = [answer];
    await uninstall(host);
    expect(existsSync(installTreeRoot())).toBe(false);
    expect(readdirSync(desktop)).toEqual([]);
    expect(existsSync(join(data, 'checker.config.json'))).toBe(true);
    expect(printed.at(-1)).toContain(data);
    expect(existsSync(lifecycleDir())).toBe(false);
  });

  it.each(['XOA', ' xoa ', 'xóa', 'XO\u0301A', 'delete'])('deletes the data after "%s"', async (answer) => {
    await install(host);
    answers = [answer];
    await uninstall(host);
    expect(existsSync(data)).toBe(false);
  });

  it('data that the settings put elsewhere stays, and the user is told where', async () => {
    const outside = join(root, 'elsewhere');
    mkdirSync(outside);
    writeFileSync(join(data, 'checker.config.json'), JSON.stringify({ configVersion: 3, dataDir: outside }));
    answers = ['XOA'];
    await uninstall(host);
    expect([existsSync(data), existsSync(outside)]).toEqual([false, true]);
    expect(printed.at(-1)).toContain(outside);
  });

  it('never offers to delete a folder that is not surely its own', async () => {
    const mine = join(root, 'Customers');
    mkdirSync(mine);
    writeFileSync(join(mine, 'checker.config.json'), '{}');
    const nameless = join(root, 'x', 'phone-app-checker');
    mkdirSync(nameless, { recursive: true });
    writeFileSync(join(nameless, 'mine.txt'), '');
    writeFileSync(join(data, 'checker.config.json'), '{ broken');
    const ask = vi.fn(async () => 'XOA');
    for (const folder of [mine, nameless, data]) {
      vi.stubEnv('PHONE_APP_CHECKER_HOME', folder);
      await uninstall({ ...host, ask });
      expect(readdirSync(folder).length, folder).toBeGreaterThan(0);
    }
    expect(ask).not.toHaveBeenCalled();
  });
});
