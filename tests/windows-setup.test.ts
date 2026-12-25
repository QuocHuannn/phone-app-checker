import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { explain, install, uninstall, type SetupHost } from '../release/windows/setup.ts';
import { packageVersion } from '../src/home.ts';
import { acquireLifecycleShared, lifecycleDir } from '../src/lock.ts';
import { installTreeRoot } from '../src/paths.ts';
import { useHome } from './helpers/home-env.ts';
import { allow, deny } from './helpers/permissions.ts';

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
  host = { source, say: (text) => printed.push(text), ask: async () => answers.shift() ?? '', powershell: async () => undefined };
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
  else writeFileSync(node, `#!/bin/sh\nexec '${process.execPath}' "$@"\n`, { mode: 0o755 });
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

  it('deletes nothing in its folder that is not the program, and says what stayed', async () => {
    await install(host);
    const mine = [join(installTreeRoot(), 'Khách hàng', 'danh sach.csv'), join(installTreeRoot(), VERSION, 'report.csv'), join(installTreeRoot(), '1.0.0', 'photo.png'), join(installTreeRoot(), 'notes.txt')];
    for (const file of mine) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, 'mine');
    }
    await install(host);
    expect(mine.filter((file) => !existsSync(file))).toEqual([]);
    expect(existsSync(join(installTreeRoot(), VERSION, 'app'))).toBe(false);
    expect(printed.join('\n')).toContain(mine[1]);
    printed.length = 0;
    await uninstall(host);
    expect(mine.filter((file) => !existsSync(file))).toEqual([]);
    expect(existsSync(join(installTreeRoot(), 'current.txt'))).toBe(false);
    for (const file of [join(installTreeRoot(), 'Khách hàng'), mine[1], mine[3]]) expect(printed.join('\n')).toContain(file);
  });

  it('copies the program only, not the lists somebody keeps beside it', async () => {
    writeFileSync(join(source, 'khach hang.csv'), 'mine');
    await install(host);
    expect(readdirSync(join(installTreeRoot(), VERSION)).sort()).toEqual(['app', 'runtime']);
  });

  it.each([
    ['is a link to another folder', (base: string) => {
      const elsewhere = join(root, 'D');
      mkdirSync(join(elsewhere, '1.2.3', 'app', 'bin'), { recursive: true });
      writeFileSync(join(elsewhere, '1.2.3', 'app', 'bin', 'phone-app-checker.js'), '');
      symlinkSync(elsewhere, base, 'junction');
      return source;
    }],
    ['is where the zip was extracted', (base: string) => {
      renameSync(source, base);
      return base;
    }],
    ['holds the folder where the zip was extracted', (base: string) => {
      mkdirSync(base);
      renameSync(source, join(base, 'phone-app-checker'));
      return join(base, 'phone-app-checker');
    }],
  ])('changes nothing when its folder %s', async (_name, prepare) => {
    mkdirSync(dirname(installTreeRoot()), { recursive: true });
    const from = prepare(installTreeRoot());
    const before = readdirSync(installTreeRoot(), { recursive: true }).sort();
    for (const work of [install, uninstall]) {
      await expect(work({ ...host, source: from })).rejects.toThrow(/nothing was changed/);
      expect(readdirSync(installTreeRoot(), { recursive: true }).sort()).toEqual(before);
    }
  });

  it('a window that is closed while Windows is slow gives the lock back at once', async () => {
    const answer = Promise.withResolvers<string | undefined>();
    const asked = Promise.withResolvers<void>();
    const running = install({ ...host, powershell: () => (asked.resolve(), answer.promise) });
    await asked.promise;
    // The event loop is free here: what runs when the window is closed gets its turn.
    expect(existsSync(join(lifecycleDir(), 'maintenance.lock'))).toBe(true);
    answer.resolve(undefined);
    await running;
    expect(existsSync(join(lifecycleDir(), 'maintenance.lock'))).toBe(false);
  });

  it('knows a version again whose deletion was cut off, and deletes the rest', { timeout: 60_000 }, async () => {
    await install(host);
    const app = join(installTreeRoot(), VERSION, 'app');
    mkdirSync(join(app, 'node_modules'));
    const locked = join(app, 'node_modules', 'locked');
    mkdirSync(locked);
    writeFileSync(join(locked, 'a.js'), '');
    deny(locked, 'changes');
    try {
      await install(host);
      expect(inUse()).toBe(`${VERSION}-2`);
      expect(existsSync(join(app, 'bin', 'phone-app-checker.js'))).toBe(true);
    } finally {
      allow(locked);
    }
    await uninstall(host);
    expect(existsSync(installTreeRoot())).toBe(false);
  });

  it.each([['install', install], ['uninstall', uninstall]])('%s deletes the copy of node.exe that an earlier uninstallation left, and nothing else', async (_name, work) => {
    if (work === uninstall) await install(host);
    const temporary = join(root, 'temp');
    mkdirSync(temporary);
    for (const name of ['TEMP', 'TMP', 'TMPDIR']) vi.stubEnv(name, temporary);
    const mine = join(root, 'mine');
    const folder = (path: string, files: string[], hoursOld = 2): void => {
      mkdirSync(path);
      for (const file of files) writeFileSync(join(path, file), 'x');
      const then = new Date(Date.now() - hoursOld * 3_600_000);
      utimesSync(path, then, then);
    };
    folder(join(temporary, 'phone-app-checker-1234512345'), ['node.exe']);
    folder(join(temporary, 'phone-app-checker-7'), []);
    folder(join(temporary, 'phone-app-checker-11'), ['node.exe'], 0);
    folder(join(temporary, 'phone-app-checker-22'), ['node.exe', 'mine.txt']);
    folder(join(temporary, 'phone-app-checker-33'), ['mine.txt']);
    folder(join(temporary, 'phone-app-checker-notes'), ['node.exe']);
    folder(mine, ['node.exe']);
    symlinkSync(mine, join(temporary, 'phone-app-checker-44'), 'junction');
    const files = (): string[] => readdirSync(temporary, { recursive: true }).map(String).filter((name) => !name.includes('44')).sort();
    const kept = files().filter((name) => !/1234512345|-7/.test(name));

    await work(host);
    expect(files()).toEqual(kept);
    expect(existsSync(join(temporary, 'phone-app-checker-44', 'node.exe'))).toBe(true);
  });

  it.each([
    ['app', install],
    ['app', uninstall],
    ['app/bin', install],
    ['app/bin', uninstall],
  ])('deletes a link in place of %s, never what it leads to (%o)', async (part, work) => {
    await install(host);
    const checkout = join(root, 'checkout');
    for (const file of ['.git/HEAD', 'src/mine.ts', 'bin/phone-app-checker.js', 'bin/mine.js']) {
      mkdirSync(dirname(join(checkout, file)), { recursive: true });
      writeFileSync(join(checkout, file), 'mine');
    }
    const before = readdirSync(checkout, { recursive: true }).sort();
    const link = join(installTreeRoot(), VERSION, part);
    rmSync(link, { recursive: true });
    symlinkSync(part === 'app' ? checkout : join(checkout, 'bin'), link, 'junction');

    await work(host);
    expect(readdirSync(checkout, { recursive: true }).sort()).toEqual(before);
    expect(existsSync(join(installTreeRoot(), VERSION))).toBe(false);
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

  it('files in the data folder that the program does not know stay, and are named', async () => {
    const known = ['menu-language', 'checker.config.json.v2.bak', 'data/checker.db', 'data/checker.db-wal', 'data/checker.db.v3.bak', 'data/runs.json', 'data/recent-files.json', 'data/welcomed.json', 'data/check-2026-12-24T10-00-00-000Z.log', 'data/sessions/zalo/shop/credentials.json'];
    const mine = ['khach hang.xlsx', 'data/report.csv', 'anh/1.png'];
    for (const name of [...known, ...mine]) {
      mkdirSync(dirname(join(data, name)), { recursive: true });
      writeFileSync(join(data, name), '');
    }
    answers = ['XOA'];
    await uninstall(host);
    expect(known.filter((name) => existsSync(join(data, name)))).toEqual([]);
    expect(mine.filter((name) => !existsSync(join(data, name)))).toEqual([]);
    for (const name of ['khach hang.xlsx', join('data', 'report.csv'), 'anh']) expect(printed.join('\n')).toContain(join(data, name));
  });

  it('never goes through a link in the data folder', async () => {
    const elsewhere = join(root, 'pictures');
    mkdirSync(elsewhere);
    writeFileSync(join(elsewhere, '1.png'), 'mine');
    mkdirSync(join(data, 'data', 'sessions', 'zalo'), { recursive: true });
    symlinkSync(elsewhere, join(data, 'data', 'sessions', 'zalo', 'link'), 'junction');
    answers = ['XOA'];
    await uninstall(host);
    expect(existsSync(data)).toBe(false);
    expect(readdirSync(elsewhere)).toEqual(['1.png']);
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
