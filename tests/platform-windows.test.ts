import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { closeSync, constants, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDiscardedLogins, discardLogin } from '../src/accounts.ts';
import { assertAccountName, DISCARDED_LOGIN, ensureAccountDir, listAccountNames, loadConfig, type Config } from '../src/config.ts';
import { groupsLetIn, runDoctor } from '../src/doctor.ts';
import { bootstrapHome } from '../src/home.ts';
import { readPhoneFile } from '../src/input.ts';
import { isRunning } from '../src/job.ts';
import { keepAwake } from '../src/keep-awake.ts';
import { acquireRunLock, LOCK_FILE } from '../src/lock.ts';
import { revealPath } from '../src/open-url.ts';
import { assertSafeAppRoot, googleDriveOf, syncedFolderOf } from '../src/paths.ts';
import { assertWritableFolder, isPossibleFileName, localAppData, openNoFollow, windowsProgram } from '../src/platform.ts';
import { isOpenInSpreadsheet } from '../src/replace-file.ts';
import { checkReportFolder, checkReportTarget, writeReport } from '../src/report.ts';
import { Store } from '../src/store.ts';
import { createUi, truncatePath } from '../src/ui.ts';
import { userMessage } from '../src/user-error.ts';
import { allow, deny } from './helpers/permissions.ts';
import { POWERSHELL, POWERSHELL_ENV } from './helpers/powershell.ts';
import { reportRows } from './helpers/report-rows.ts';
import { writeTestWorkbook } from './helpers/workbook.ts';

/* What only Windows does. The rules that can be told apart by an argument are tested on every system. */

const WINDOWS = process.platform === 'win32';

let dir: string;
const helpers: ChildProcess[] = [];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pac-windows-'));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  for (const helper of helpers.splice(0)) {
    if (helper.exitCode !== null || helper.signalCode !== null) continue;
    const gone = new Promise((resolve) => helper.once('exit', resolve));
    helper.kill();
    await gone;
  }
  rmSync(dir, { recursive: true, force: true });
});

describe('the terminal tier and its icons', () => {
  const TTY = { isTTY: true, columns: 100, rows: 30 };

  it('Windows sets no TERM: its consoles are rich all the same, unless the user said otherwise', () => {
    expect(createUi(TTY, {}, 'neutral', 'win32').rich).toBe(true);
    expect(createUi(TTY, {}, 'neutral', 'linux').rich).toBe(false);
    for (const env of [{ TERM: 'dumb' }, { NO_COLOR: '1' }, { PHONE_APP_CHECKER_PLAIN: '1' }]) expect(createUi(TTY, env, 'neutral', 'win32').rich).toBe(false);
    expect(createUi({ ...TTY, isTTY: false }, {}, 'neutral', 'win32').rich).toBe(false);
  });

  it('the classic console gets icons its font has; Windows Terminal and VS Code get all of them', () => {
    // Missing from Consolas: they would show as boxes.
    const missing = /[✔⚠✖❯◷╭╰\u2800-\u28ff]/u;
    const classic = createUi(TTY, {}, 'neutral', 'win32');
    expect(Object.values(classic.icons).flat().join('')).not.toMatch(missing);
    expect(classic.icons.ok).toBe('√');
    const full = createUi(TTY, { TERM: 'xterm-256color' }, 'neutral', 'darwin').icons;
    expect(createUi(TTY, { WT_SESSION: 'a-b-c' }, 'neutral', 'win32').icons).toEqual(full);
    expect(createUi(TTY, { TERM_PROGRAM: 'vscode' }, 'neutral', 'win32').icons).toEqual(full);
  });
});

describe('the name of a result', () => {
  it('is refused where Windows would not make the file, or hide the content in a part of another one', () => {
    for (const name of ['kết quả: tháng 12.xlsx', 'a?.csv', 'a|b.csv', '24/12.xlsx', 'nul.xlsx', 'COM1', 'a.xlsx.', `${'x'.repeat(300)}.csv`]) {
      expect(isPossibleFileName(name, 'win32'), name).toBe(false);
      expect(isPossibleFileName(name, 'darwin'), name).toBe(true);
    }
    for (const name of ['kết quả tháng 12 (mới), 100%.xlsx', 'console.csv', '.hidden', 'a.b.c.xlsx']) expect(isPossibleFileName(name, 'win32'), name).toBe(true);
  });
});

describe('the drive of Google Drive', () => {
  it('is known by the folder that Google puts into it; any other drive is left alone', () => {
    const exists = (path: string): boolean => path === 'G:\\.shortcut-targets-by-id';
    expect(googleDriveOf('G:\\My Drive\\phone-checks', exists)).toBe('G:\\');
    expect(googleDriveOf('D:\\phone-checks', exists)).toBeUndefined();
  });
});

describe('who may open a folder', () => {
  it('names the groups of other people that Windows lets in, however it writes them, and nobody else', () => {
    // The user, SYSTEM and the administrators: a normal profile folder.
    expect(groupsLetIn('data\r\nD:AI(A;OICIID;FA;;;SY)(A;OICIID;FA;;;BA)(A;OICIID;FA;;;S-1-5-21-1-2-3-1001)\r\n')).toEqual([]);
    expect(groupsLetIn('D:(A;OICIID;0x1200a9;;;BU)(A;ID;LC;;;BU)(A;OICIIOID;SDGXGWGR;;;AU)(A;;FR;;;S-1-1-0)')).toEqual(['Users', 'Authenticated Users', 'Everyone']);
    expect(groupsLetIn('D:(D;OICI;FA;;;WD)(A;OICI;FA;;;SY)')).toEqual([]); // a refusal lets nobody in
    // C:\\Users\\Public, a computer of a company, and groups that a company made.
    expect(groupsLetIn('D:(A;OICI;0x1301bf;;;IU)(A;;FR;;;S-1-5-4)(A;OICI;FR;;;DU)(A;;FR;;;S-1-5-21-1-2-3-513)(A;;FR;;;BG)')).toEqual(['Interactive', 'Domain Users', 'Guests']);
  });
});

describe('a login that was given up while its files are open', () => {
  let config: Config;
  beforeEach(() => {
    const file = join(dir, 'config.json');
    writeFileSync(file, JSON.stringify({ configVersion: 3, dataDir: join(dir, 'data') }));
    config = loadConfig(file);
  });

  it('is no account from then on, and the next command that takes the lock deletes it', () => {
    const account = ensureAccountDir(config, 'telegram', 'fresh');
    ensureAccountDir(config, 'telegram', 'kept');
    writeFileSync(join(account, 'session.sqlite'), '');
    // On Windows an open database keeps its folder from being deleted; elsewhere a folder without write access does.
    const db = WINDOWS ? new DatabaseSync(join(account, 'session.sqlite')) : undefined;
    db?.exec('CREATE TABLE t (x)');
    if (!WINDOWS) mkdirSync(join(account, 'inner')), writeFileSync(join(account, 'inner', 'file'), ''), deny(join(account, 'inner'), 'changes');
    try {
      discardLogin(account);
      expect(existsSync(join(account, DISCARDED_LOGIN))).toBe(true);
      expect(listAccountNames(config, 'telegram')).toEqual(['kept']);
      clearDiscardedLogins(config.dataDir); // still open: nothing changes, nothing is thrown
      expect(listAccountNames(config, 'telegram')).toEqual(['kept']);
    } finally {
      db?.close();
      if (!WINDOWS) allow(join(account, 'inner'));
    }
    clearDiscardedLogins(config.dataDir);
    expect(readdirSync(join(config.dataDir, 'sessions', 'telegram'))).toEqual(['kept']);
  });
});

describe.runIf(WINDOWS)('on a real Windows', () => {
  /** A program that keeps `path` open the way Excel does: others may read it, not write, rename or delete it. */
  async function openLikeExcel(path: string, share: 'Read' | 'None' = 'Read', ms = 60_000): Promise<ChildProcess> {
    // Not Start-Sleep: PowerShell first loads the module that has it, which can take longer than the time asked for.
    const script = `$f = [IO.File]::Open($env:HELD, 'Open', 'ReadWrite', '${share}'); [Console]::Out.WriteLine('open'); [Threading.Thread]::Sleep(${ms}); $f.Close()`;
    const child = spawn(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', script], {
      env: { ...process.env, ...POWERSHELL_ENV, HELD: path },
      stdio: ['ignore', 'pipe', 'inherit'],
      windowsHide: true,
    });
    helpers.push(child);
    await new Promise<void>((resolve, reject) => {
      child.stdout.once('data', () => resolve());
      child.once('exit', (code) => reject(new Error(`the file was not opened (${code})`)));
    });
    return child;
  }

  it('starts in a fresh home whose path has blanks and Vietnamese letters, twice', () => {
    const home = join(dir, 'Nguyễn Văn Ẩn', 'dữ liệu của tôi');
    const logged: string[] = [];
    expect(bootstrapHome(home, (line) => logged.push(line))).toBe(true);
    expect(bootstrapHome(home, () => {})).toBe(false);
    const store = Store.open(join(home, 'data'));
    store.saveResults('telegram', new Map([['+84901234567', 'yes']]), 1);
    store.close();
    const again = Store.open(join(home, 'data'));
    expect(again.allResults('telegram').size).toBe(1);
    again.close();
  });

  it('refuses a link or a junction as a private folder or file, and never opens through one', () => {
    const elsewhere = join(dir, 'elsewhere');
    mkdirSync(elsewhere);
    for (const type of ['junction', 'dir'] as const) {
      const link = join(dir, type);
      symlinkSync(elsewhere, link, type);
      expect(() => bootstrapHome(link, () => {}), type).toThrow(/symlink/);
      expect(() => Store.open(link), type).toThrow(/symbolic link/);
    }
    expect(readdirSync(elsewhere)).toEqual([]);
    writeFileSync(join(dir, 'victim'), 'keep me');
    symlinkSync(join(dir, 'victim'), join(dir, 'file-link'), 'file');
    expect(() => openNoFollow(join(dir, 'file-link'), constants.O_WRONLY | constants.O_TRUNC)).toThrow(/ELOOP/);
    expect(readFileSync(join(dir, 'victim'), 'utf8')).toBe('keep me');
  });

  it('knows a folder under its short 8.3 name', () => {
    const home = join(dir, 'a very long user name');
    mkdirSync(join(home, 'Documents'), { recursive: true });
    const short = execFileSync(windowsProgram('System32', 'cmd.exe'), ['/d', '/c', 'for %I in (.) do @echo %~sI'], { cwd: home, encoding: 'utf8', windowsHide: true }).trim();
    vi.stubEnv('USERPROFILE', home);
    // A drive may have short names turned off: then there is no other spelling to be fooled by.
    expect(realpathSync.native(short)).toBe(realpathSync.native(home));
    expect(() => assertSafeAppRoot(short, 'app home')).toThrow(/home directory/);
    expect(() => assertSafeAppRoot(join(short, 'Documents'), 'app home')).toThrow(/Documents folder/);
    vi.stubEnv('USERPROFILE', short);
    expect(() => assertSafeAppRoot(join(home, 'Documents'), 'app home')).toThrow(/Documents folder/);
    expect(() => assertSafeAppRoot(join(home, 'phone-checks'), 'app home')).not.toThrow();
  });

  it('refuses a drive, the folders of the user, the program and OneDrive on another drive', () => {
    const home = join(dir, 'home');
    mkdirSync(join(home, 'AppData', 'Local'), { recursive: true });
    vi.stubEnv('USERPROFILE', home);
    vi.stubEnv('LOCALAPPDATA', join(home, 'AppData', 'Local'));
    const refused = (path: string) => expect(() => assertSafeAppRoot(path, 'data directory'), path);
    refused('C:\\').toThrow();
    refused('D:\\').toThrow();
    for (const name of ['Documents', 'desktop', 'Videos', 'AppData', 'AppData\\Local', 'appdata\\ROAMING']) refused(join(home, name)).toThrow(/holds your own files/);
    refused(join(localAppData(), 'Programs', 'phone-app-checker', 'data')).toThrow(/installation folder/);
    refused(join(localAppData(), 'phone-app-checker')).not.toThrow();
    const cloud = join(dir, 'Dữ liệu công ty');
    refused(join(cloud, 'x')).not.toThrow();
    vi.stubEnv('OneDriveCommercial', cloud);
    refused(join(cloud, 'x')).toThrow(/synced folder/);
    expect(syncedFolderOf(join(cloud, 'x', 'result.xlsx'))).toBe(cloud);
    expect(syncedFolderOf(join(dir, 'result.xlsx'))).toBeUndefined();
    // Google Drive that keeps its files on the computer: a folder in the profile, named in the language of the user.
    for (const name of ['My Drive', 'Drive của tôi']) refused(join(home, name, 'x')).toThrow(/synced folder/);
    refused(join(home, 'My Drives')).not.toThrow();
  });

  it('cuts a long path at a backslash', () => {
    expect(truncatePath(`C:\\Users\\An\\${'x'.repeat(40)}\\Khách hàng\\danh sách.xlsx`, 32)).toBe('…\\Khách hàng\\danh sách.xlsx');
  });

  it('refuses the names of devices for a new account', () => {
    for (const name of ['con', 'NUL', 'com1', 'Lpt9']) {
      const refusal = (() => { try { assertAccountName(name); return undefined; } catch (error) { return error; } })();
      expect(userMessage(refusal, 'vi')).toBe(`Windows không cho dùng tên "${name}". Hãy chọn tên khác.`);
    }
    for (const name of ['console', 'com', 'com10', 'shop']) expect(() => assertAccountName(name), name).not.toThrow();
  });

  it('a folder without write access is refused before a check, though Windows calls it writable', () => {
    const locked = join(dir, 'locked');
    mkdirSync(locked);
    deny(locked, 'changes');
    try {
      expect(() => assertWritableFolder(locked)).toThrow(/EPERM/);
      expect(() => checkReportFolder(join(locked, 'r.csv'))).toThrow(/not writable/);
    } finally {
      allow(locked);
    }
    expect(() => assertWritableFolder(locked)).not.toThrow();
    expect(readdirSync(locked)).toEqual([]);
  });

  it('a check does not start with a result name that Windows cannot give a file', () => {
    const refusal = (() => { try { checkReportFolder(join(dir, 'kết quả: tháng 12.xlsx')); return undefined; } catch (error) { return error; } })();
    expect(userMessage(refusal, 'vi')).toContain('Hãy bỏ các ký tự < > : " | ? *');
    expect(readdirSync(dir)).toEqual([]);
  });

  it('a report that is open in Excel is kept, and the new one goes beside it', async () => {
    const out = join(dir, 'khách hàng.csv');
    writeReport(out, reportRows(1, 0));
    const before = readFileSync(out, 'utf8');
    expect(isOpenInSpreadsheet(out)).toBe(false);
    await openLikeExcel(out);
    expect(isOpenInSpreadsheet(out)).toBe(true);
    expect(() => checkReportTarget(out, {})).not.toThrow();
    const written = writeReport(out, reportRows(2, 0));
    expect(written).toBe(join(dir, 'khách hàng-2.csv'));
    expect(readFileSync(written, 'utf8')).toContain('writer-2-');
    expect(readFileSync(out, 'utf8')).toBe(before);
    expect(readdirSync(dir).sort()).toEqual(['khách hàng-2.csv', 'khách hàng.csv']);
  });

  it.each(['csv', 'xlsx'] as const)('a phone list (%s) that is open in Excel can be checked; one that nobody else may read says so', async (kind) => {
    const list = join(dir, `khách hàng.${kind}`);
    if (kind === 'csv') writeFileSync(list, 'Tên,SĐT\nChị Lan,0901234567\n');
    else writeTestWorkbook(list, [{ name: 'Tháng 12', rows: [['Tên', 'SĐT'], ['Chị Lan', '0901234567']] }]);
    const excel = await openLikeExcel(list);
    expect((await readPhoneFile(list, { defaultRegion: 'VN' })).entries.map(({ phone }) => phone?.e164)).toEqual(['+84901234567']);
    const closed = new Promise((resolve) => excel.once('exit', resolve));
    excel.kill();
    await closed;
    await openLikeExcel(list, 'None');
    const refusal = await readPhoneFile(list, { defaultRegion: 'VN' }).then(() => undefined, (error: unknown) => error);
    expect(userMessage(refusal, 'vi')).toContain('đang mở ở chương trình khác');
  });

  it('a file that a virus scanner holds for a moment is replaced all the same', async () => {
    const file = join(dir, 'home', 'checker.config.json');
    bootstrapHome(join(dir, 'home'), () => {});
    await openLikeExcel(file, 'Read', 400);
    const { writePrivateFileAtomic } = await import('../src/private-file.ts');
    writePrivateFileAtomic(file, '{}\n');
    expect(readFileSync(file, 'utf8')).toBe('{}\n');
    expect(readdirSync(join(dir, 'home'))).toEqual(['checker.config.json']);
  });

  it('a leftover lock is not taken for a living one when its process number was given to another process', () => {
    const lock = acquireRunLock(dir);
    const content = readFileSync(join(dir, LOCK_FILE), 'utf8');
    const { hold, pid } = JSON.parse(content) as { hold: string; pid: number };
    expect(() => openSync(hold, constants.O_RDONLY)).toThrow(/EBUSY/);
    expect(() => acquireRunLock(dir)).toThrow(/already running/);
    expect(isRunning({ state: 'running', pid }, dir)).toBe(true);
    lock.release();
    expect(existsSync(hold)).toBe(false);
    expect(readdirSync(dir)).toEqual([]);

    // The same lock after a power cut: its number is alive (it is ours), and nobody holds its file any more.
    expect(pid).toBe(process.pid);
    writeFileSync(join(dir, LOCK_FILE), content);
    writeFileSync(hold, '');
    expect(isRunning({ state: 'running', pid }, dir)).toBe(false);
    acquireRunLock(dir).release();
    expect(existsSync(hold)).toBe(false);
  });

  // Only an administrator may see who keeps the computer awake; the one of a hosted runner is.
  it.runIf(process.env.CI === 'true')('a check keeps the computer awake, until it ends or its process is killed', async () => {
    const isHeld = (): boolean => /powershell\.exe/i.test(execFileSync(windowsProgram('System32', 'powercfg.exe'), ['/requests'], { encoding: 'utf8', windowsHide: true }));
    const becomes = (held: boolean) => expect.poll(isHeld, { timeout: 30_000, interval: 500 }).toBe(held);
    expect(isHeld()).toBe(false);
    const stop = keepAwake();
    await becomes(true);
    stop();
    await becomes(false);

    const script = `import { keepAwake } from ${JSON.stringify(new URL('../src/keep-awake.ts', import.meta.url).href)}; keepAwake(); setTimeout(() => {}, 60_000);`;
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', script], { stdio: 'inherit', windowsHide: true });
    helpers.push(child);
    await becomes(true);
    child.kill();
    await becomes(false);
  });

  it('a database next to a second process: both write, and neither loses the other one\'s answers', () => {
    const store = Store.open(dir);
    store.saveResults('telegram', new Map([['+84901234567', 'yes']]), 1);
    const script = `import { Store } from ${JSON.stringify(new URL('../src/store.ts', import.meta.url).href)};
      const store = Store.open(process.argv[1]);
      if (store.allResults('telegram').size !== 1) process.exit(3);
      store.saveResults('telegram', new Map([['+84912345678', 'not_found']]), 2);
      store.close();`;
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', script, dir], { stdio: 'inherit' });
    expect(store.allResults('telegram').size).toBe(2);
    store.close();
  });

  it('doctor says when other people of this computer can open the data folder, and never asks for chmod', async () => {
    const doctor = async (dataDir: string) => {
      const file = join(dir, 'config.json');
      writeFileSync(file, JSON.stringify({ configVersion: 3, dataDir, apps: { threema: { enabled: true } } }));
      mkdirSync(join(dataDir, 'sessions', 'threema', 'a'), { recursive: true });
      writeFileSync(join(dataDir, 'sessions', 'threema', 'a', 'credentials.json'), '{}');
      const checks = await runDoctor({
        home: undefined,
        configFile: file,
        configExists: true,
        loadConfig: () => loadConfig(file),
        loadAdapter: async () => ({}) as never,
        resolveAdapter: () => {},
        listDevices: async () => [],
        env: {},
      });
      return Object.fromEntries(checks.map((check) => [check.name, check]));
    };
    const open = join(dir, 'open to all');
    mkdirSync(open);
    execFileSync(windowsProgram('System32', 'icacls.exe'), [open, '/grant', '*S-1-5-32-545:(OI)(CI)(RX)'], { stdio: 'ignore', windowsHide: true });
    vi.stubEnv('USERPROFILE', join(dir, 'home'));
    const outside = await doctor(open);
    expect(outside.data).toMatchObject({ level: 'warn', detail: expect.stringContaining('can open this folder (Users') as string });
    expect(outside.threema).toMatchObject({ level: 'ok' });
    expect((await doctor(join(dir, 'home', 'data'))).data).toMatchObject({ level: 'ok' });
    vi.stubEnv('SystemRoot', join(dir, 'nowhere')); // no icacls
    expect((await doctor(open)).data).toMatchObject({ level: 'warn', detail: expect.stringContaining('could not tell') as string });
  });

  // It opens a window, so only where nobody is looking. Which row is highlighted the runner does not tell.
  it.runIf(process.env.CI === 'true')('Explorer opens the folder of the result, whatever its path looks like', async () => {
    const folder = join(realpathSync.native(dir), 'Khách hàng, tháng 12 (mới) & cũ');
    const file = join(folder, 'danh sách, 100%-ket-qua.xlsx');
    mkdirSync(folder);
    writeFileSync(file, '');
    expect(await revealPath(file, { stdoutIsTTY: true })).toBe(true);
    // A path that Explorer did not understand would open some other folder.
    const script = `[Console]::OutputEncoding = [Text.Encoding]::UTF8
      $shell = New-Object -ComObject Shell.Application
      foreach ($i in 1..80) {
        foreach ($window in @($shell.Windows())) {
          $path = $window.Document.Folder.Self.Path
          if ($path) { [Console]::Out.WriteLine($path); $window.Quit(); exit 0 }
        }
        Start-Sleep -Milliseconds 250
      }
      exit 1`;
    const shown = execFileSync(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true, env: { ...process.env, ...POWERSHELL_ENV } });
    expect(shown.trim()).toBe(folder);
  });

  it('a second handle on the same file does not stop it from being written (what a reader of a report does)', () => {
    const out = join(dir, 'report.csv');
    writeReport(out, reportRows(1, 0));
    const reader = openSync(out, constants.O_RDONLY);
    try {
      expect(isOpenInSpreadsheet(out)).toBe(false);
    } finally {
      closeSync(reader);
    }
    expect(writeReport(out, reportRows(2, 0))).toBe(out);
  });
});
