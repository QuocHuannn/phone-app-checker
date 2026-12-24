import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { cp } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { HOME_ENV, loadConfig } from '../../src/config.ts';
import { packageVersion } from '../../src/home.ts';
import { CATALOGS } from '../../src/i18n/index.ts';
import { acquireLifecycleExclusive, CommandsRunningError, LIFECYCLE_SHARED, lifecycleDir } from '../../src/lock.ts';
import { assertSafeAppRoot, canonicalPath, installTreeRoot, isSameOrInside, userHomeDir } from '../../src/paths.ts';
import { localAppData, powershellCall } from '../../src/platform.ts';
import { writePrivateFileAtomic } from '../../src/private-file.ts';
import { renameWithRetry } from '../../src/replace-file.ts';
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
 */

const LAUNCHER = 'Phone App Checker.cmd';
const UNINSTALLER = 'Go cai dat.cmd';
const CURRENT = 'current.txt';
const SHORTCUT = 'Phone App Checker.lnk';
const PICTURE = 'phone-app-checker.ico';
/** In every icon of ours, so that a file of the same name that is not ours is never replaced and never deleted. */
const ICON_MARK = 'phone-app-checker desktop icon';
/** A virus scanner may still be reading what is to be deleted. */
const DELETE = { recursive: true, force: true, maxRetries: 10, retryDelay: 200 } as const;

/** What only a person or the real Windows can answer; tests put something else here. */
export interface SetupHost {
  /** The extracted program: the folder with `app` and `runtime`. */
  source: string;
  say: (text: string) => void;
  ask: (question: string) => Promise<string>;
  /** What a PowerShell script printed; undefined when it failed or is not allowed. */
  powershell: (script: string, values?: Record<string, string>) => string | undefined;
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

/** Versions in `base`, also those that were copied only in part. */
const versionsIn = (base: string): string[] =>
  readdirSync(base, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

/**
 * Whether a program in `folder` is running: Windows does not rename a folder while anything in it is open. Deleting would
 * not tell, it would take away half of the files first.
 */
function isInUse(folder: string): boolean {
  const aside = `${folder}.aside`;
  try {
    renameWithRetry(folder, aside);
  } catch {
    return true;
  }
  renameWithRetry(aside, folder);
  return false;
}

/** Delete every version but `keep`. One that is still running stays; the next installation tries again. */
function removeOtherVersions(base: string, keep: string | undefined): void {
  for (const name of versionsIn(base)) {
    const folder = join(base, name);
    if (name === keep || isInUse(folder)) continue;
    try {
      rmSync(folder, DELETE);
    } catch {
      // It only takes space.
    }
  }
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
    // Not the synchronous copy: that the window is closed has to be noticed meanwhile.
    await cp(source, folder, { recursive: true });
    const entry = join(folder, 'app', 'bin', 'phone-app-checker.js');
    const answer = execFileSync(join(folder, 'runtime', 'node.exe'), [entry, '--version'], { encoding: 'utf8', windowsHide: true }).trim();
    if (answer !== version) throw new Error(`the copy in ${folder} says that it is version ${answer}, not ${version}`);
  } catch (error) {
    rmSync(folder, DELETE);
    throw error;
  }
  return name;
}

/** Windows knows where the Desktop is; OneDrive often moves it. As Base64, because a console may not have all letters of the path. */
const ASK_DESKTOP = "[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([Environment]::GetFolderPath('DesktopDirectory')))";

function desktopFolder({ powershell }: SetupHost): string | undefined {
  const answer = Buffer.from(powershell(ASK_DESKTOP)?.trim() ?? '', 'base64').toString('utf8');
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
function makeShortcut(base: string, { powershell }: SetupHost): string | undefined {
  const file = join(base, SHORTCUT);
  writeFileSync(file, '');
  powershell(FILL_SHORTCUT, { PAC_FOLDER: base, PAC_LINK: SHORTCUT, PAC_TARGET: join(base, LAUNCHER), PAC_PICTURE: join(base, PICTURE), PAC_MARK: ICON_MARK });
  if (isOurIcon(file)) return file;
  rmSync(file, { force: true });
  return undefined;
}

/** Put the icon on the Desktop: a shortcut, or a small script where Windows does not let us make one. Returns where it is. */
function putIcon(base: string, folder: string, host: SetupHost): string | undefined {
  const desktop = desktopFolder(host);
  if (desktop === undefined) return undefined;
  const made = makeShortcut(base, host);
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
  const source = canonicalPath(host.source);
  const hold = await acquireLifecycleExclusive(lifecycleDir());
  try {
    say('Đang chép chương trình vào máy, có thể mất một hai phút...\nCopying the program, this can take a minute or two...\n');
    mkdirSync(base, { recursive: true });
    const isInstalled = dirname(source) === canonicalPath(base);
    if (!isInstalled) removeOtherVersions(base, currentVersion(base));
    const name = isInstalled ? basename(source) : await copyVersion(source, base);
    const folder = join(base, name);
    const starter = readFileSync(join(folder, 'app', 'release', 'windows', 'current.cmd'), 'utf8');
    for (const file of [LAUNCHER, UNINSTALLER]) writePrivateFileAtomic(join(base, file), starter);
    copyFileSync(join(folder, 'app', 'docs', 'assets', 'favicon.ico'), join(base, PICTURE));
    writePrivateFileAtomic(join(base, CURRENT), `${name}\r\n`);
    removeOtherVersions(base, name);
    const icon = putIcon(base, folder, host);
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
  | { state: 'ours'; path: string; outside?: string }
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
    return { state: 'ours', path, ...(isOutside ? { outside: dataDir } : {}) };
  } catch {
    return kept;
  }
}

/** Only the word itself counts, however the keyboard put the accents on it. */
const isClearYes = (answer: string): boolean => ['XOA', 'DELETE'].includes(answer.normalize('NFD').replace(/\p{M}/gu, '').trim().toUpperCase());

const askAboutData = (path: string): string => `
Có xóa luôn dữ liệu không? / Delete the data as well?
  ${path}
Trong đó có các tài khoản đã đăng nhập, cài đặt và kết quả đã lưu. Xóa rồi không lấy lại được.
It holds the logged-in accounts, the settings and the saved answers. This cannot be undone.
Các file kết quả bạn đã lưu ở nơi khác không bị xóa. / Result files that you saved elsewhere stay.
Xóa ở đây không đăng xuất các tài khoản: hãy gỡ thiết bị này trong từng app.
This does not log the accounts out: unlink this computer in each app.

Gõ XOA rồi nhấn Enter để xóa dữ liệu. Chỉ nhấn Enter để giữ lại.
Type DELETE and press Enter to delete it, or only press Enter to keep it: `;

/** Remove the icon from the Desktop, whichever of the two it is. */
function removeIcon(host: SetupHost): void {
  const desktop = desktopFolder(host);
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
  const hold = await acquireLifecycleExclusive(lifecycle);
  try {
    const isInstalled = existsSync(base);
    if (isInstalled && versionsIn(base).some((name) => isInUse(join(base, name)))) {
      throw new SetupError(
        'Phone App Checker đang mở, chưa gỡ gì. Hãy đóng mọi cửa sổ của chương trình rồi thử lại.',
        'Phone App Checker is open; nothing was removed. Close all its windows, then try again.',
      );
    }
    const data = dataFolder();
    const isDeleting = data.state === 'ours' && isClearYes(await ask(askAboutData(data.path)));
    if (isInstalled) {
      removeIcon(host);
      rmSync(base, DELETE);
      say('\nĐã gỡ chương trình. / The program was removed.');
    } else {
      say('\nChương trình chưa được cài vào máy. Để bỏ nó, chỉ cần xóa thư mục đã giải nén.\nThe program is not installed. To get rid of it, delete the extracted folder.');
    }
    if (data.state === 'none') return;
    if (!isDeleting) {
      say(`Dữ liệu vẫn được giữ ở: / The data is still in:\n  ${data.path}`);
      return;
    }
    rmSync(data.path, DELETE);
    say('Đã xóa dữ liệu. / The data was deleted.');
    if (data.outside !== undefined) say(`Dữ liệu ở thư mục khác vẫn còn, hãy tự xóa nếu không cần nữa:\nData in another folder is still there, delete it yourself when you no longer need it:\n  ${data.outside}`);
  } finally {
    hold.release();
    for (const folder of [join(lifecycle, LIFECYCLE_SHARED), lifecycle]) {
      try {
        rmdirSync(folder);
      } catch {
        // Something is in it, or it is gone.
      }
    }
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

function runPowerShell(script: string, values?: Record<string, string>): string | undefined {
  const { command, args, env } = powershellCall(script, values);
  try {
    return execFileSync(command, args, { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60_000, windowsHide: true });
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
