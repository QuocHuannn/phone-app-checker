import { execFile } from 'node:child_process';
import { closeSync, copyFileSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, rmdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { cp, rm } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as pause } from 'node:timers/promises';
import { promisify } from 'node:util';
import { HOME_ENV, loadConfig } from '../../src/config.ts';
import { packageVersion } from '../../src/home.ts';
import { CATALOGS } from '../../src/i18n/index.ts';
import { acquireLifecycleExclusive, CommandsRunningError, LIFECYCLE_SHARED, lifecycleDir } from '../../src/lock.ts';
import { assertSafeAppRoot, canonicalPath, installTreeRoot, isSameOrInside, userHomeDir } from '../../src/paths.ts';
import { localAppData, powershellCall } from '../../src/platform.ts';
import { writePrivateFileAtomic } from '../../src/private-file.ts';
import { UserError, userMessage } from '../../src/user-error.ts';

/*
 * "Tao bieu tuong Desktop.cmd" and "Go cai dat.cmd": puts the program where Windows keeps the programs of one user, with an
 * icon on the Desktop, and removes both again. No administrator rights, no registry.
 *
 *   %LOCALAPPDATA%\Programs\phone-app-checker\
 *     0.4.0\                  a whole copy; the next version, or the same one again, gets a folder of its own
 *     current.txt             the name of the folder in use; writing it is the one step that switches
 *     Phone App Checker.cmd   starts the version in use, and so does Go cai dat.cmd
 *
 * Whatever stops an installation before current.txt is written, the version in use is untouched.
 *
 * Somebody may keep files of their own anywhere, also in these folders. So what is copied and deleted is what has a name of
 * ours in a place of ours; all else stays, and the user is told where. Nothing here blocks the process for long: Windows
 * gives it 5 seconds when the window is closed, and the lock has to be given back in that time.
 */

const run = promisify(execFile);

const LAUNCHER = 'Phone App Checker.cmd';
const UNINSTALLER = 'Go cai dat.cmd';
const CURRENT = 'current.txt';
const SHORTCUT = 'Phone App Checker.lnk';
const PICTURE = 'phone-app-checker.ico';
/** What is in the zip, and so in the folder of a version. */
const PROGRAM = ['runtime', LAUNCHER, 'Tao bieu tuong Desktop.cmd', UNINSTALLER, 'HUONG DAN.txt', 'LICENSE.txt', 'THIRD_PARTY_LICENSES.txt', 'app'];
/** A folder is a version of ours as long as it has this file, so it is copied first and deleted last. */
const ENTRY = join('app', 'bin', 'phone-app-checker.js');
const VERSION_NAME = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]+)?$/;
/** In every icon of ours, so that a file of the same name that is not ours is never replaced and never deleted. */
const ICON_MARK = 'phone-app-checker desktop icon';

/** What Windows answers while another program still has something open. */
const IN_USE: ReadonlySet<string> = new Set(['EBUSY', 'EPERM', 'ENOTEMPTY']);
/**
 * Delete a file or a folder with all in it. A virus scanner may still be reading it, so it is tried for three seconds. Not
 * with `maxRetries` of `rm`: that waits again in every folder on the way up, which makes minutes of one locked file.
 */
async function remove(path: string): Promise<void> {
  for (const delay of [200, 400, 800, 1_600, undefined]) {
    try {
      await rm(path, { recursive: true, force: true });
      return;
    } catch (error) {
      if (delay === undefined || !IN_USE.has((error as NodeJS.ErrnoException).code ?? '')) throw error;
      await pause(delay);
    }
  }
}

/** What only a person or the real Windows can answer; tests put something else here. */
export interface SetupHost {
  /** The extracted program: the folder with `app` and `runtime`. */
  source: string;
  say: (text: string) => void;
  ask: (question: string) => Promise<string>;
  /** What a PowerShell script printed; undefined when it failed or is not allowed. */
  powershell: (script: string, values?: Record<string, string>) => Promise<string | undefined>;
}

/** Something the user has to do first, in Vietnamese and English. */
export class SetupError extends Error {
  readonly vi: string;
  constructor(vi: string, en: string) {
    super(en);
    this.name = 'SetupError';
    this.vi = vi;
  }
}

/** Versions in `base`, also those that were copied only in part. A link is none, wherever it leads. */
const versionsIn = (base: string): string[] =>
  readdirSync(base, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && VERSION_NAME.test(entry.name) && existsSync(join(base, entry.name, ENTRY)))
    .map((entry) => entry.name);

/**
 * Whether the program in `folder` is running. Windows lets nobody write to a program file while it runs; opening it for
 * that changes nothing. A virus scanner can cause the same for a moment, so it is asked a few times.
 */
async function isRunning(folder: string): Promise<boolean> {
  for (const delay of [200, 400, 800, undefined]) {
    try {
      closeSync(openSync(join(folder, 'runtime', 'node.exe'), 'r+'));
      return false;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
      if (delay !== undefined) await pause(delay);
    }
  }
  return true;
}

/** The folder in the temporary folder of Windows from which `Go cai dat.cmd` runs its copy of node.exe. */
const WORK_NAME = /^phone-app-checker-\d{1,10}$/;
const WORK_IS_OLD_MS = 60 * 60_000;

/**
 * Delete what an earlier uninstallation could not: its window was closed too soon, or something held the copy of node.exe.
 * Only a folder with that name and nothing but that file in it, and not a new one, which may be at work right now.
 */
function removeOldWork(): void {
  const temporary = tmpdir();
  let names: string[];
  try {
    names = readdirSync(temporary).filter((name) => WORK_NAME.test(name));
  } catch {
    return;
  }
  for (const name of names) {
    const folder = join(temporary, name);
    try {
      const stat = lstatSync(folder);
      if (!stat.isDirectory() || Date.now() - stat.mtimeMs < WORK_IS_OLD_MS) continue;
      const files = readdirSync(folder, { withFileTypes: true });
      if (!files.every((file) => file.isFile() && file.name === 'node.exe')) continue;
      for (const file of files) unlinkSync(join(folder, file.name));
      rmdirSync(folder);
    } catch {
      // Still in use: the next time.
    }
  }
}

const isLink = (path: string): boolean => lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() === true;

/**
 * Delete the program in `folder`, the folder of a version, and that folder when nothing else is in it. A link in place of
 * one of its folders is deleted itself: what it leads to may be anything, and is never even listed.
 */
async function removeVersion(folder: string): Promise<void> {
  // Not a version of ours, see `versionsIn`.
  if (isLink(folder)) return;
  // node.exe first: should it be running after all, the rest is still there for it.
  for (const name of PROGRAM.filter((part) => part !== 'app')) await remove(join(folder, name));
  const app = join(folder, 'app');
  const bin = dirname(join(folder, ENTRY));
  for (const [parent, keep] of [[app, 'bin'], [bin, basename(ENTRY)]] as const) {
    if (isLink(parent)) {
      await remove(parent);
      break;
    }
    if (!existsSync(parent)) continue;
    for (const name of readdirSync(parent)) if (name !== keep) await remove(join(parent, name));
  }
  await remove(join(folder, ENTRY));
  for (const empty of [bin, app, folder]) removeIfEmpty(empty);
}

function removeIfEmpty(folder: string): void {
  try {
    rmdirSync(folder);
  } catch {
    // Something is in it, or a window shows it.
  }
}

/** What is in the installation and is not ours, once ours is gone. */
function othersIn(base: string): string[] {
  if (!existsSync(base)) return [];
  return readdirSync(base, { withFileTypes: true }).flatMap((entry) => {
    const path = join(base, entry.name);
    return entry.isDirectory() && VERSION_NAME.test(entry.name) ? readdirSync(path).map((name) => join(path, name)) : [path];
  });
}

function sayWhatStays({ say }: SetupHost, paths: readonly string[]): void {
  if (paths.length > 0) say(`\nNhững thứ này không phải của chương trình nên được giữ lại:\nThese are not part of the program and were kept:\n${paths.map((path) => `  ${path}`).join('\n')}`);
}

/** Delete every version but `keep`. One that is still running stays; the next installation tries again. */
async function removeOtherVersions(base: string, keep: string | undefined, host: SetupHost): Promise<void> {
  for (const name of versionsIn(base)) {
    const folder = join(base, name);
    if (name === keep || (await isRunning(folder))) continue;
    try {
      await removeVersion(folder);
      if (existsSync(folder)) sayWhatStays(host, readdirSync(folder).map((other) => join(folder, other)));
    } catch {
      // It only takes space.
    }
  }
}

/**
 * Refuse an installation folder that is not surely one, before anything is changed: behind a link are the files of somebody
 * else, and a zip that was extracted here is what would be deleted. Returns whether `source` is an installed version.
 */
function checkPlace(base: string, source: string): boolean {
  const stat = lstatSync(base, { throwIfNoEntry: false });
  if (stat !== undefined && !stat.isDirectory()) {
    throw new SetupError(
      `${base} là liên kết tới chỗ khác, không phải thư mục thường. Chưa thay đổi gì. Hãy xóa hoặc đổi tên liên kết đó rồi thử lại.`,
      `${base} is a link to somewhere else, not a normal folder; nothing was changed. Delete or rename that link, then try again.`,
    );
  }
  const real = canonicalPath(base);
  const from = canonicalPath(source);
  if (dirname(from) === real && VERSION_NAME.test(basename(from))) return true;
  if (isSameOrInside(from, real) || isSameOrInside(real, from)) {
    throw new SetupError(
      `File zip đã được giải nén đúng vào chỗ dành cho bản cài đặt (${base}). Chưa thay đổi gì. Hãy chuyển thư mục đã giải nén sang chỗ khác, ví dụ Downloads, rồi thử lại.`,
      `The zip was extracted to the place where the program gets installed (${base}); nothing was changed. Move the extracted folder somewhere else, for example to Downloads, then try again.`,
    );
  }
  return false;
}

function currentVersion(base: string): string | undefined {
  try {
    return readFileSync(join(base, CURRENT), 'utf8').trim() || undefined;
  } catch {
    return undefined;
  }
}

/** Copy the program into a new folder of `base` and try it there. Returns the name of the folder. */
async function copyVersion(source: string, base: string): Promise<string> {
  const version = packageVersion();
  let name = version;
  for (let n = 2; existsSync(join(base, name)); n += 1) name = `${version}-${n}`;
  const folder = join(base, name);
  try {
    await cp(join(source, ENTRY), join(folder, ENTRY));
    for (const part of PROGRAM.filter((entry) => existsSync(join(source, entry)))) await cp(join(source, part), join(folder, part), { recursive: true });
    const { stdout } = await run(join(folder, 'runtime', 'node.exe'), [join(folder, ENTRY), '--version'], { windowsHide: true });
    const answer = stdout.trim();
    if (answer !== version) throw new Error(`the copy in ${folder} says that it is version ${answer}, not ${version}`);
  } catch (error) {
    await removeVersion(folder);
    throw error;
  }
  return name;
}

/** Windows knows where the Desktop is; OneDrive often moves it. As Base64, because a console may not have all letters of the path. */
const ASK_DESKTOP = "[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([Environment]::GetFolderPath('DesktopDirectory')))";

async function desktopFolder({ powershell }: SetupHost): Promise<string | undefined> {
  const answer = Buffer.from((await powershell(ASK_DESKTOP))?.trim() ?? '', 'base64').toString('utf8');
  const guesses = [process.env.OneDrive, userHomeDir()].flatMap((folder) => (folder ? [join(folder, 'Desktop')] : []));
  return [answer, ...guesses].find((folder) => folder !== '' && existsSync(folder));
}

/** Fills the empty shortcut PAC_LINK. Explorer does it, because the usual way (WScript.Shell) fails on letters like those of "Nguyễn". */
const FILL_SHORTCUT = `$ErrorActionPreference = 'Stop'
$link = (New-Object -ComObject Shell.Application).NameSpace($env:PAC_FOLDER).ParseName($env:PAC_LINK).GetLink
$link.Path = $env:PAC_TARGET
$link.WorkingDirectory = $env:USERPROFILE
$link.Description = $env:PAC_MARK
$link.SetIconLocation($env:PAC_PICTURE, 0)
$link.Save()`;

function isOurIcon(file: string): boolean {
  try {
    const content = readFileSync(file);
    return content.includes(ICON_MARK) || content.includes(Buffer.from(ICON_MARK, 'utf16le'));
  } catch {
    return false;
  }
}

/** The shortcut, made in `base`; undefined when Windows did not make it. */
async function makeShortcut(base: string, { powershell }: SetupHost): Promise<string | undefined> {
  const file = join(base, SHORTCUT);
  writeFileSync(file, '');
  await powershell(FILL_SHORTCUT, { PAC_FOLDER: base, PAC_LINK: SHORTCUT, PAC_TARGET: join(base, LAUNCHER), PAC_PICTURE: join(base, PICTURE), PAC_MARK: ICON_MARK });
  if (isOurIcon(file)) return file;
  rmSync(file, { force: true });
  return undefined;
}

/** Put the icon on the Desktop: a shortcut, or a small script where Windows does not let us make one. Returns where it is. */
async function putIcon(base: string, folder: string, host: SetupHost): Promise<string | undefined> {
  const desktop = await desktopFolder(host);
  if (desktop === undefined) return undefined;
  const made = await makeShortcut(base, host);
  const icon = made ?? join(folder, 'app', 'release', 'windows', 'desktop.cmd');
  const [place, other] = made === undefined ? [LAUNCHER, SHORTCUT] : [SHORTCUT, LAUNCHER];
  const target = join(desktop, place);
  if (lstatSync(target, { throwIfNoEntry: false }) !== undefined && !isOurIcon(target)) return undefined;
  try {
    copyFileSync(icon, target);
    if (isOurIcon(join(desktop, other))) rmSync(join(desktop, other), { force: true });
    return target;
  } catch {
    return undefined; // A company can forbid changes to the Desktop. The program is installed all the same.
  }
}

export async function install(host: SetupHost): Promise<void> {
  const { say } = host;
  const base = installTreeRoot();
  const isInstalled = checkPlace(base, host.source);
  const hold = await acquireLifecycleExclusive(lifecycleDir());
  try {
    say('Đang chép chương trình vào máy, có thể mất một hai phút...\nCopying the program, this can take a minute or two...\n');
    mkdirSync(base, { recursive: true });
    if (!isInstalled) await removeOtherVersions(base, currentVersion(base), host);
    const name = isInstalled ? basename(canonicalPath(host.source)) : await copyVersion(host.source, base);
    const folder = join(base, name);
    const starter = readFileSync(join(folder, 'app', 'release', 'windows', 'current.cmd'), 'utf8');
    for (const file of [LAUNCHER, UNINSTALLER]) writePrivateFileAtomic(join(base, file), starter);
    copyFileSync(join(folder, 'app', 'docs', 'assets', 'favicon.ico'), join(base, PICTURE));
    writePrivateFileAtomic(join(base, CURRENT), `${name}\r\n`);
    await removeOtherVersions(base, name, host);
    removeOldWork();
    const icon = await putIcon(base, folder, host);
    say(`Đã cài đặt Phone App Checker ${packageVersion()}. / Installed.`);
    say(
      icon === undefined
        ? `Không đặt được biểu tượng trên Desktop. Hãy mở chương trình bằng file này:\nThe icon could not be put on the Desktop. Open the program with this file:\n  ${join(base, LAUNCHER)}`
        : `Từ nay hãy bấm đúp biểu tượng này để mở:\nFrom now on, open it with this icon:\n  ${icon}`,
    );
    if (!isInstalled) say('Bạn có thể xóa thư mục đã giải nén.\nYou can delete the extracted folder.');
  } finally {
    hold.release();
  }
}

type DataFolder =
  | { state: 'none' }
  /** It may be deleted; `outside` is a data directory elsewhere that stays. */
  | { state: 'ours'; path: string; dataDir: string; outside?: string }
  | { state: 'kept'; path: string };

/**
 * What may be deleted with the program: only a folder of its own, with its name and its files in it. The settings say where
 * the data is, so a folder whose settings cannot be read stays: nobody could find the data without them.
 */
function dataFolder(): DataFolder {
  const path = process.env[HOME_ENV] || join(localAppData(), 'phone-app-checker');
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat === undefined) return { state: 'none' };
  const kept = { state: 'kept', path } as const;
  const isFile = (file: string): boolean => lstatSync(join(path, file), { throwIfNoEntry: false })?.isFile() === true;
  if (!stat.isDirectory() || basename(canonicalPath(path)).toLowerCase() !== 'phone-app-checker') return kept;
  if (!isFile('checker.config.json') && !isFile(join('data', 'checker.db'))) return kept;
  try {
    assertSafeAppRoot(path, 'app home');
    const { dataDir } = loadConfig(undefined, path, () => {});
    const isOutside = existsSync(dataDir) && !isSameOrInside(canonicalPath(dataDir), canonicalPath(path));
    return { state: 'ours', path, dataDir, ...(isOutside ? { outside: dataDir } : {}) };
  } catch {
    return kept;
  }
}

/** What the program writes into its home, into its data folder (`dataDir`), and what its writing leaves when it is cut off. */
const HOME_FILE = /^(?:checker\.config\.json(?:\.v\d+(?:-\d+)?\.bak)?|menu-language|\..+\.tmp)$/;
const DATA_FILE =
  /^(?:checker\.db(?:-wal|-shm|-journal|\.v\d+(?:-\d+)?\.bak|\.backup\.tmp(?:-wal|-shm|-journal)?)?|(?:runs|recent-files|welcomed)\.json|check\.lock(?:\.reclaim)?(?:\.tmp\..+)?|check-.+\.log|\..+\.tmp)$/;
const LOGINS = 'sessions';

/** Delete the data of the program; returns what else is there. A link among it is deleted itself, never what it leads to. */
async function removeData({ path, dataDir, outside }: Extract<DataFolder, { state: 'ours' }>): Promise<string[]> {
  const removeFrom = async (folder: string, isOurs: (name: string) => boolean): Promise<void> => {
    for (const name of readdirSync(folder)) if (isOurs(name)) await remove(join(folder, name));
    removeIfEmpty(folder);
  };
  const isInside = outside === undefined && existsSync(dataDir);
  if (isInside) await removeFrom(dataDir, (name) => name === LOGINS || DATA_FILE.test(name));
  // The usual data folder: it stands empty when the settings name another one.
  removeIfEmpty(join(path, 'data'));
  if (existsSync(path)) await removeFrom(path, (name) => HOME_FILE.test(name));
  const inHome = existsSync(path) ? readdirSync(path).map((name) => join(path, name)) : [];
  if (!isInside || !existsSync(dataDir)) return inHome;
  return [...inHome.filter((other) => !isSameOrInside(dataDir, other)), ...(dataDir === path ? [] : readdirSync(dataDir).map((name) => join(dataDir, name)))];
}

/** Only the word itself counts, however the keyboard put the accents on it. */
const isClearYes = (answer: string): boolean => ['XOA', 'DELETE'].includes(answer.normalize('NFD').replace(/\p{M}/gu, '').trim().toUpperCase());

const askAboutData = (path: string): string => `
Có xóa luôn dữ liệu không? / Delete the data as well?
  ${path}
Trong đó có các tài khoản đã đăng nhập, cài đặt và kết quả đã lưu. Xóa rồi không lấy lại được.
It holds the logged-in accounts, the settings and the saved answers. This cannot be undone.
File của bạn, như danh sách và kết quả, không bị xóa. / Your own files, such as lists and results, stay.
Xóa ở đây không đăng xuất các tài khoản: hãy gỡ thiết bị này trong từng app.
This does not log the accounts out: unlink this computer in each app.

Gõ XOA rồi nhấn Enter để xóa dữ liệu. Chỉ nhấn Enter để giữ lại.
Type DELETE and press Enter to delete it, or only press Enter to keep it: `;

/** Remove the icon from the Desktop, whichever of the two it is. */
async function removeIcon(host: SetupHost): Promise<void> {
  const desktop = await desktopFolder(host);
  if (desktop === undefined) return;
  for (const name of [SHORTCUT, LAUNCHER]) {
    if (isOurIcon(join(desktop, name))) rmSync(join(desktop, name), { force: true });
  }
}

export async function uninstall(host: SetupHost): Promise<void> {
  const { say, ask } = host;
  const base = installTreeRoot();
  const lifecycle = lifecycleDir();
  // A language is read from its file when it is first needed, and by then the file may be deleted.
  void CATALOGS.vi;
  checkPlace(base, host.source);
  const hold = await acquireLifecycleExclusive(lifecycle);
  try {
    const isInstalled = existsSync(base);
    const versions = isInstalled ? versionsIn(base).map((name) => join(base, name)) : [];
    for (const folder of versions) {
      if (!(await isRunning(folder))) continue;
      throw new SetupError(
        'Phone App Checker đang mở, chưa gỡ gì. Hãy đóng mọi cửa sổ của chương trình rồi thử lại.',
        'Phone App Checker is open; nothing was removed. Close all its windows, then try again.',
      );
    }
    const data = dataFolder();
    const isDeleting = data.state === 'ours' && isClearYes(await ask(askAboutData(data.path)));
    if (isInstalled) {
      await removeIcon(host);
      for (const folder of versions) await removeVersion(folder);
      for (const name of [CURRENT, LAUNCHER, UNINSTALLER, SHORTCUT, PICTURE]) await remove(join(base, name));
      removeIfEmpty(base);
      say('\nĐã gỡ chương trình. / The program was removed.');
      sayWhatStays(host, othersIn(base));
    } else {
      say('\nChương trình chưa được cài vào máy. Để bỏ nó, chỉ cần xóa thư mục đã giải nén.\nThe program is not installed. To get rid of it, delete the extracted folder.');
    }
    removeOldWork();
    if (data.state === 'none') return;
    if (data.state !== 'ours' || !isDeleting) {
      say(`Dữ liệu vẫn được giữ ở: / The data is still in:\n  ${data.path}`);
      return;
    }
    const others = await removeData(data);
    say('Đã xóa dữ liệu. / The data was deleted.');
    sayWhatStays(host, others);
    if (data.outside !== undefined) say(`Dữ liệu ở thư mục khác vẫn còn, hãy tự xóa nếu không cần nữa:\nData in another folder is still there, delete it yourself when you no longer need it:\n  ${data.outside}`);
  } finally {
    hold.release();
    for (const folder of [join(lifecycle, LIFECYCLE_SHARED), lifecycle]) removeIfEmpty(folder);
  }
}

/** Why it did not work, in Vietnamese and English. */
export function explain(error: unknown): string {
  if (error instanceof SetupError) return `${error.vi}\n${error.message}`;
  if (error instanceof CommandsRunningError) {
    return 'Phone App Checker đang chạy. Hãy chờ kiểm tra xong hoặc dừng lại, đóng mọi cửa sổ của chương trình rồi thử lại.\nPhone App Checker is running. Wait for it or stop it, close all its windows, then try again.';
  }
  return `${userMessage(error, 'vi')}\n${error instanceof UserError ? error.message : userMessage(error, 'en')}`;
}

/** One line from the keyboard; an empty one when there is nobody to answer. */
function askPerson(question: string): Promise<string> {
  const lines = createInterface({ input: process.stdin, output: process.stdout, terminal: false });
  const { promise, resolve: answer } = Promise.withResolvers<string>();
  lines.once('close', () => answer(''));
  lines.question(question, (line) => {
    answer(line);
    lines.close();
  });
  return promise;
}

async function runPowerShell(script: string, values?: Record<string, string>): Promise<string | undefined> {
  const { command, args, env } = powershellCall(script, values);
  try {
    const answer = run(command, args, { env, timeout: 60_000, windowsHide: true });
    // It would wait for input that never comes.
    answer.child.stdin?.end();
    return (await answer).stdout;
  } catch {
    return undefined;
  }
}

if (import.meta.main) {
  // Ending like this gives the lock back, so that a closed window does not leave "an installation was interrupted" behind.
  for (const signal of ['SIGINT', 'SIGHUP', 'SIGBREAK'] as const) process.on(signal, () => process.exit(130));
  const host: SetupHost = { source: resolve(import.meta.dirname, '..', '..', '..'), say: (text) => console.log(text), ask: askPerson, powershell: runPowerShell };
  try {
    await (process.argv[2] === 'uninstall' ? uninstall : install)(host);
    // The window closes with this program.
    if (process.stdin.isTTY) await askPerson('\nNhấn Enter để đóng cửa sổ này. / Press Enter to close this window. ');
  } catch (error) {
    console.error(`\n${explain(error)}`);
    process.exitCode = 1;
  }
}
