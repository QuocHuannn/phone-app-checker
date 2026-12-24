// Clean-room verification of the Windows zip, checks W1 to W20.
// Usage: npm run release:verify:windows [-- path/to/phone-app-checker-<version>-windows-x64.zip]
//
// Everything happens in a temporary folder, with the profile of a user who has a Vietnamese name and no Node.js. Only the
// place of the Desktop comes from the registry, so that is changed for W15 and put back: this script is for a machine
// that is thrown away afterwards, and refuses any other Windows.
//
// Only a run on Windows can pass. On a Mac the checks that do not need Windows run too, some with the Node.js of the Mac
// instead of the launcher; all but the ones about the file itself are then reported as OPEN.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { translator } from '../src/i18n/index.ts';
import { acquireLifecycleExclusive, acquireLifecycleShared, LIFECYCLE_BARRIER, LIFECYCLE_DIR_NAME } from '../src/lock.ts';
import { powershellCall } from '../src/platform.ts';
import { APPS } from '../src/types.ts';
import { dropped } from '../tests/helpers/dropped.ts';
import { allow, deny } from '../tests/helpers/permissions.ts';
import { openTerminal } from '../tests/helpers/pty.ts';
import { filesIn, LAUNCHERS, longestPath, NODE, ROOT, sha256, wrongContents, wrongMachineCode, wrongNames } from './windows-release.mjs';

const IS_WINDOWS = process.platform === 'win32';
const repository = resolve(import.meta.dirname, '..');
const vi = translator('vi');
const en = translator('en');
const [OPEN_APP, INSTALL, UNINSTALL] = LAUNCHERS;

if (IS_WINDOWS && process.env.CI !== 'true') {
  console.error('verify-release-windows: this changes where the Desktop of the user is, so it only runs on a machine for tests (CI=true).');
  process.exit(1);
}

const { version } = JSON.parse(readFileSync(join(repository, 'package.json'), 'utf8'));
const zip = resolve(process.argv[2] ?? join(repository, 'dist', `phone-app-checker-${version}-windows-x64.zip`));
if (!existsSync(zip)) {
  console.error(`verify-release-windows: ${zip} not found (run npm run release:build:windows)`);
  process.exit(1);
}

// --- the clean room ------------------------------------------------------------------------------------------------

const T = realpathSync.native(mkdtempSync(join(tmpdir(), 'pac-verify-')));
/** Where a user might extract it: blanks and Vietnamese letters. */
const downloads = join(T, 'Khách hàng tháng 12');
const program = join(downloads, ROOT);
const system = (...parts) => join(process.env.SystemRoot ?? 'C:\\Windows', ...parts);

/** A new user. `path(...)` is in their profile, `local(...)` in the folder where Windows keeps the data of programs. */
function newUser(name) {
  const home = join(T, name);
  const local = (...parts) => join(home, 'AppData', 'Local', ...parts);
  mkdirSync(local('Temp'), { recursive: true });
  const windows = {
    SystemRoot: system(),
    windir: system(),
    SystemDrive: system().slice(0, 2),
    ComSpec: system('System32', 'cmd.exe'),
    PATHEXT: '.COM;.EXE;.BAT;.CMD',
    PATH: [system('System32'), system(), system('System32', 'Wbem'), system('System32', 'WindowsPowerShell', 'v1.0')].join(';'),
    OS: 'Windows_NT',
    PROCESSOR_ARCHITECTURE: 'AMD64',
    USERNAME: 'An',
    USERPROFILE: home,
    LOCALAPPDATA: local(),
    APPDATA: join(home, 'AppData', 'Roaming'),
    TEMP: local('Temp'),
    TMP: local('Temp'),
  };
  // Elsewhere the variables that the launcher would set.
  const others = { HOME: home, PATH: '/usr/bin:/bin', PHONE_APP_CHECKER_HOME: local('phone-app-checker'), PHONE_APP_CHECKER_DEFAULT_LANG: 'vi' };
  const user = { home, local, data: (...parts) => local('phone-app-checker', ...parts), path: (...parts) => join(home, ...parts), env: IS_WINDOWS ? windows : others };
  user.programs = (...parts) => local('Programs', 'phone-app-checker', ...parts);
  return user;
}

/** What the current check has started and what is still running, to be shown and ended when its time is over. */
const running = new Set();

/** End a program and all that it started: the end of cmd.exe alone leaves the program in it. */
function endTree(child) {
  if (IS_WINDOWS) spawnSync(system('System32', 'taskkill.exe'), ['/T', '/F', '/PID', String(child.pid)], { windowsHide: true, timeout: 20_000 });
  child.kill('SIGKILL');
}

const quoted = (part) => `"${part}"`;

/** What a double-click runs, or the same program with the Node.js of this computer where there is no Windows. */
function commandOf(folder, file, args, isTyped = false) {
  if (IS_WINDOWS) return { command: system('System32', 'cmd.exe'), args: ['/d', '/s', '/c', `"${[isTyped ? file : join(folder, file), ...args].map(quoted).join(' ')}"`] };
  return { command: process.execPath, args: [join(folder, 'app', 'release', 'windows', 'start.js'), ...args] };
}

/**
 * Run a launcher in `folder` to its end; nobody is at the keyboard unless `input` says what was typed. `isTyped`: by its
 * name alone, in a Command Prompt that is in that folder.
 */
async function launch(user, args = [], { folder = program, file = OPEN_APP, env = {}, cwd = user.home, input = '', isTyped = false } = {}) {
  const call = commandOf(folder, file, args, isTyped);
  const child = spawn(call.command, call.args, { cwd: isTyped ? folder : cwd, windowsHide: true, windowsVerbatimArguments: true, env: { ...user.env, ...env } });
  let text = '';
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (part) => (text += part));
  child.stdin.on('error', () => {});
  child.stdin.end(input);
  const entry = { name: [file, ...args].join(' '), said: () => text, destroy: () => endTree(child) };
  running.add(entry);
  try {
    // Not at "exit": there may be more to read by then.
    const code = await new Promise((done, failed) => child.once('error', failed).once('close', done));
    return { code, text };
  } finally {
    running.delete(entry);
  }
}

/** A launcher, or a script of the test, in a real console. */
function openWindow(user, args = [], { folder = program, file = OPEN_APP, env = {}, rows = 40 } = {}) {
  const call = IS_WINDOWS ? { command: join(folder, file), args } : commandOf(folder, file, args);
  // Large enough: otherwise the launcher asks for more, and the picture that the test keeps of the window is wrong.
  const window = openTerminal({ ...call, env: { ...user.env, ...(IS_WINDOWS ? {} : { TERM: 'xterm-256color' }), ...env }, cwd: user.home, columns: 100, rows });
  const entry = { name: `window of ${[file, ...args].join(' ')}`, said: () => window.screen().join('\n').trimEnd(), destroy: window.destroy };
  running.add(entry);
  void window.exited.finally(() => running.delete(entry)).catch(() => {});
  return window;
}

/**
 * A script in the PowerShell of the system; its answer comes as Base64, because a console may not have all letters.
 * Quotes make a text of the answer: a script without one gives a nothing that `[string]` leaves as it is.
 */
function powershell(script, values) {
  const { command, args, env } = powershellCall(`$ErrorActionPreference = 'Stop'\n$answer = & {\n${script}\n}\n[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("$answer"))`, values);
  return Buffer.from(execFileSync(command, args, { env, encoding: 'utf8', windowsHide: true, timeout: 120_000 }).trim(), 'base64').toString('utf8');
}

// --- saying what happened ------------------------------------------------------------------------------------------

class Failure extends Error {}

function must(condition, why, { text } = {}) {
  if (!condition) throw new Failure(text === undefined ? why : `${why}\n--- output ---\n${text.trimEnd().split('\n').slice(-40).join('\n')}\n--------------`);
}

/** Every process of the clean room, by what its command line says: which one a check waits for is seen in no other way. */
function processesHere() {
  if (!IS_WINDOWS) return '';
  try {
    return powershell(
      `Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(node|cmd|conhost|OpenConsole|powershell|pac-pty.*)\\.exe$' } |
       ForEach-Object { "$($_.ProcessId) (from $($_.ParentProcessId)) $($_.Name): $($_.CommandLine)" } | Out-String -Width 400`,
    );
  } catch (error) {
    return `(${String(error.message).split('\n')[0]})`;
  }
}

const TIME_IS_UP = Symbol('time is up');
/** Run `body`. When it takes too long, end what it started and say what was to be seen. */
async function withinTime(body, minutes, notes) {
  const timeUp = Promise.withResolvers();
  const timer = setTimeout(timeUp.resolve, minutes * 60_000, TIME_IS_UP);
  const work = body((note) => notes.push(note));
  try {
    if ((await Promise.race([work, timeUp.promise])) !== TIME_IS_UP) return;
  } finally {
    clearTimeout(timer);
  }
  const shown = [...running].map(({ name, said }) => `--- ${name} ---\n${said().split('\n').slice(-60).join('\n')}`);
  const processes = processesHere();
  for (const { destroy } of running) destroy();
  // What waited for them fails now, and puts back what it had changed.
  await Promise.race([Promise.resolve(work).catch(() => {}), new Promise((done) => setTimeout(done, 30_000).unref())]);
  throw new Failure([`not done after ${minutes} minutes; done before that: ${notes.join('; ') || 'nothing noted'}`, ...shown, '--- processes ---', processes].join('\n'));
}

const results = [];
/**
 * `needs`: 'nothing' (the same everywhere), 'part' (a part of it can be tried elsewhere) or 'windows'. `minutes`: far more
 * than it takes; without a limit one program that hangs would hide the result of every check.
 */
async function check(id, title, needs, body, minutes = 10) {
  let result;
  if (!IS_WINDOWS && needs === 'windows') result = { state: 'OPEN', note: 'needs Windows, not tried' };
  else {
    const notes = [];
    try {
      await withinTime(async (note) => await body(note), minutes, notes);
      const note = notes.join('; ');
      result = IS_WINDOWS || needs === 'nothing' ? { state: 'PASS', note } : { state: 'OPEN', note: `needs Windows; the part without it is fine${note === '' ? '' : `: ${note}`}` };
    } catch (error) {
      result = { state: 'FAIL', note: error instanceof Failure ? error.message : (error.stack ?? String(error)) };
    }
    // A check that failed in the middle leaves its windows open.
    for (const { destroy } of running) destroy();
  }
  results.push({ id, title, ...result });
  console.log(`${result.state} ${id} ${title}${result.note === '' ? '' : `: ${result.note}`}`);
}

// --- things that several checks need -------------------------------------------------------------------------------

/** Settings and one Telegram account, as after a login, without waiting between lookups. */
function withAccount(user) {
  mkdirSync(user.data('data', 'sessions', 'telegram', 'tg1'), { recursive: true });
  const telegram = { enabled: true, minIntervalMs: 0, jitterMs: 0, batchSize: 1, dailyCap: 1000 };
  writeFileSync(user.data('checker.config.json'), JSON.stringify({ configVersion: 3, dataDir: 'data', apps: { telegram } }));
  writeFileSync(user.data('menu-language'), 'vi\n', { mode: 0o600 });
}

/** The same program as version `next`, in a folder of its own. */
function otherVersion(next) {
  const folder = join(T, `ban ${next}`, ROOT);
  cpSync(program, folder, { recursive: true });
  const file = join(folder, 'app', 'package.json');
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), version: next }));
  return folder;
}

/** What stands in a folder that should be gone, how old it is, and whether it can be deleted by now: that tells what held it. */
function whatIsIn(folder) {
  const age = (path) => `${Math.round((Date.now() - statSync(path).mtimeMs) / 1000)} seconds old`;
  const inside = statSync(folder).isDirectory() ? filesIn(folder).map((name) => `    ${name}: ${statSync(join(folder, name)).size} bytes, ${age(join(folder, name))}`) : [];
  const about = `  ${folder}, ${age(folder)}, ${inside.length === 0 ? 'empty' : 'with'}`;
  let now = 'can be deleted now, so it was held for a while only';
  try {
    rmSync(folder, { recursive: true });
  } catch (error) {
    now = `cannot be deleted now either: ${error.message}`;
  }
  return [about, ...inside, `    ${now}`].join('\n');
}

const foldersIn = (folder) => readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
const current = (user) => readFileSync(user.programs('current.txt'), 'utf8').trim();

const DESKTOP_KEY = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders';
const desktopSetting = () => powershell(`(Get-Item '${DESKTOP_KEY}').GetValue('Desktop', '', 'DoNotExpandEnvironmentNames')`);
const setDesktop = (folder) => powershell(`Set-ItemProperty -Path '${DESKTOP_KEY}' -Name Desktop -Type ExpandString -Value $env:PAC_VALUE`, { PAC_VALUE: folder });
const linkTarget = (file) =>
  powershell('(New-Object -ComObject Shell.Application).NameSpace($env:PAC_FOLDER).ParseName($env:PAC_NAME).GetLink.Path', { PAC_FOLDER: dirname(file), PAC_NAME: basename(file) });

/** Install for `user` from `folder`; the text that was printed. */
async function install(user, folder = program) {
  const { code, text } = await launch(user, [], { folder, file: INSTALL });
  must(code === 0, `the installation ended with ${code}`, { text });
  return text;
}

// --- the checks ----------------------------------------------------------------------------------------------------

let files = [];
let realDesktop = '';

await check('W1', 'the SHA-256 file matches the zip', 'nothing', async (note) => {
  const expected = readFileSync(`${zip}.sha256`, 'utf8');
  const hash = await sha256(zip);
  must(expected === `${hash}  ${basename(zip)}\n`, `the zip has ${hash}, the file says ${expected}`);
  note(`${statSync(zip).size} bytes, ${hash}`);
});

mkdirSync(downloads);
execFileSync(IS_WINDOWS ? system('System32', 'tar.exe') : '/usr/bin/tar', ['-xf', zip, '-C', downloads], { stdio: 'inherit' });
files = filesIn(program);

await check('W2', 'what has to be in it is there, and nothing private, no sources, no tests', 'nothing', async (note) => {
  must(readdirSync(downloads).join() === ROOT, `the zip has more than the folder ${ROOT}: ${readdirSync(downloads).join(', ')}`);
  const wrong = wrongContents(files);
  must(wrong.length === 0, wrong.join('\n'));
  must(/^\uFEFF?[^]{0,250}1\. [^\r\n]*UNBLOCK/.test(readFileSync(join(program, 'HUONG DAN.txt'), 'utf8')), 'HUONG DAN.txt does not begin with "Unblock"');
  note(`${files.length} files`);
});

await check('W3', 'node.exe is the official one, and its signature is valid', 'part', async (note) => {
  const hash = await sha256(join(program, 'runtime', 'node.exe'));
  must(hash === NODE.exeSha256, `node.exe has SHA-256 ${hash}, published for ${NODE.version} is ${NODE.exeSha256}`);
  note(`SHA-256 as published for ${NODE.version}`);
  if (!IS_WINDOWS) return;
  const signature = JSON.parse(
    powershell(
      `$s = Get-AuthenticodeSignature -LiteralPath $env:PAC_FILE
       @{ status = [string]$s.Status; publisher = $s.SignerCertificate.Subject; issuer = $s.SignerCertificate.Issuer; until = $s.SignerCertificate.NotAfter.ToString('yyyy-MM-dd'); stamped = $null -ne $s.TimeStamperCertificate } | ConvertTo-Json -Compress`,
      { PAC_FILE: join(program, 'runtime', 'node.exe') },
    ),
  );
  must(signature.status === 'Valid', `the signature is ${signature.status}`);
  note(`publisher ${signature.publisher}; issuer ${signature.issuer}; certificate until ${signature.until}; ${signature.stamped ? 'with' : 'WITHOUT'} a time stamp`);
});

await check('W4', 'no other machine code', 'nothing', async () => {
  const wrong = await wrongMachineCode(program, files);
  must(wrong.length === 0, wrong.join('\n'));
});

await check('W5', 'paths are short, names are possible, scripts have the line endings of Windows', 'nothing', async (note) => {
  const wrong = wrongNames(program, files);
  must(wrong.length === 0, wrong.join('\n'));
  const longest = `${ROOT}/${longestPath(files)}`;
  note(`longest path ${longest.length}: ${longest}`);
});

await check('W6', 'extracted where the path has blanks and Vietnamese letters, every file marked as from the internet', 'windows', async (note) => {
  for (const name of files) writeFileSync(`${join(program, name)}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n');
  for (const name of [OPEN_APP, 'runtime/node.exe', files.at(-1)]) must(readFileSync(`${join(program, name)}:Zone.Identifier`, 'utf8').includes('ZoneId=3'), `${name} is not marked`);
  const user = newUser('mark');
  const { code, text } = await launch(user, ['--version']);
  must(code === 0, `the marked program ended with ${code}`, { text });
  note('cmd.exe runs it; the warning of Explorer and Smart App Control are M-1 and M-2');
  // How Explorer itself reads the zip, and whether "Unblock" keeps the mark away. Told, not judged: a server may do without.
  try {
    for (const isBlocked of [true, false]) {
      const folder = join(T, isBlocked ? 'explorer 1' : 'explorer 2');
      mkdirSync(folder);
      const copy = join(folder, 'a.zip');
      cpSync(zip, copy);
      if (isBlocked) writeFileSync(`${copy}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n');
      powershell(
        `$shell = New-Object -ComObject Shell.Application
         $item = $shell.NameSpace((Join-Path $env:PAC_ZIP $env:PAC_ROOT)).ParseName($env:PAC_NAME)
         $shell.NameSpace($env:PAC_FOLDER).CopyHere($item, 1044)
         foreach ($i in 1..60) { if (Test-Path -LiteralPath (Join-Path $env:PAC_FOLDER $env:PAC_NAME)) { break }; Start-Sleep -Milliseconds 500 }`,
        { PAC_ZIP: copy, PAC_ROOT: ROOT, PAC_NAME: OPEN_APP, PAC_FOLDER: folder },
      );
      const isMarked = existsSync(`${join(folder, OPEN_APP)}:Zone.Identifier`);
      note(`Explorer, zip ${isBlocked ? 'with' : 'without'} the mark: file ${existsSync(join(folder, OPEN_APP)) ? `extracted ${isMarked ? 'with' : 'without'} it` : 'NOT extracted'}`);
    }
  } catch (error) {
    note(`Explorer could not be asked here (${String(error.message).split('\n')[0]})`);
  }
});

await check('W7', 'needs no Node.js on the computer, ignores its variables, and starts from any folder and prompt', 'windows', async () => {
  const user = newUser('W7');
  must(spawnSync(system('System32', 'where.exe'), ['node'], { env: user.env }).status !== 0, 'the clean room has a node.exe on its PATH');
  const env = { NODE_OPTIONS: '--require=C:\\nowhere\\hostile.js', NODE_PATH: 'C:\\nowhere', NODE_TLS_REJECT_UNAUTHORIZED: '0' };
  // Past the launcher each of these two does harm, so the launcher has something to prevent. Not with `--version`: Node
  // answers that before it loads anything.
  const node = (variables) => spawnSync(join(program, 'runtime', 'node.exe'), ['-e', '0'], { env: { ...user.env, ...variables }, cwd: user.home, timeout: 60_000, windowsHide: true }).status;
  must(node({}) === 0, 'node.exe does not even run without the variables');
  must(node(env) !== 0, 'NODE_OPTIONS does no harm even without the launcher, so this proves nothing');
  const { code, text } = await launch(user, ['--version'], { env });
  must(code === 0 && text.includes(version), `ended with ${code}`, { text });
  const [written, clean] = [user.path('written'), user.path('clean')];
  must(node({ NODE_V8_COVERAGE: written }) === 0 && existsSync(written), 'NODE_V8_COVERAGE writes nothing even without the launcher, so this proves nothing');
  const quiet = await launch(user, ['--version'], { env: { NODE_V8_COVERAGE: clean } });
  must(quiet.code === 0 && !existsSync(clean), 'NODE_V8_COVERAGE reached the program', quiet);
  // What is left when somebody opens the launcher inside the zip: Windows takes out that one file.
  for (const name of LAUNCHERS) {
    const alone = join(T, 'one file of the zip');
    mkdirSync(alone, { recursive: true });
    cpSync(join(program, name), join(alone, name));
    const lonely = await launch(user, [], { folder: alone, file: name });
    must(lonely.code === 1 && lonely.text.includes('Hay giai nen file zip truoc'), `${name} alone does not say what to do (${lonely.code})`, lonely);
  }

  // Characters that mean something to cmd.exe, in the folder that it was extracted to.
  // `R&D` has no blank before its `&`, so what follows would be a command wherever a path stands without quotes.
  for (const [n, name] of ['50% ^ & ! (Giảm) 100%', 'R&D'].entries()) {
    const odd = join(T, name);
    renameSync(downloads, odd);
    try {
      const folder = join(odd, ROOT);
      for (const isTyped of [false, true]) {
        const how = `${name}, ${isTyped ? 'typed in its folder' : 'by its path'}`;
        const visitor = newUser(`W7 ${n} ${isTyped}`);
        const doctor = await launch(visitor, ['doctor'], { folder, isTyped, env });
        must(doctor.code === 0 && existsSync(visitor.data('checker.config.json')), `${how}: doctor ended with ${doctor.code}, or its data is not in LOCALAPPDATA`, doctor);
        // Without arguments it goes to the folder of the user first. Nobody is at the keyboard, so it says how it is used.
        const bare = await launch(visitor, [], { folder, isTyped, env });
        must(!/is not recognized/i.test(`${doctor.text}${bare.text}`), `${how}: cmd.exe took a part of the path for a command`, bare);
        must(bare.text.includes('Usage: phone-app-checker'), `${how}: the program did not start (${bare.code})`, bare);
        must(!existsSync(visitor.path('data')) && !existsSync(join(folder, 'data')), `${how}: data in the wrong folder`);
        const installed = await launch(visitor, [], { folder, isTyped, env, file: INSTALL });
        must(installed.code === 0 && existsSync(visitor.programs('current.txt')), `${how}: the installation ended with ${installed.code}`, installed);
        const again = await launch(visitor, ['--version'], { folder: visitor.programs(), isTyped });
        must(again.code === 0 && again.text.trim() === version, `${how}: the installed program ended with ${again.code}`, again);
        const removed = await launch(visitor, [], { folder, isTyped, env, file: UNINSTALL });
        must(removed.code === 0 && !existsSync(visitor.programs()), `${how}: uninstalling ended with ${removed.code}`, removed);
      }
    } finally {
      renameSync(odd, downloads);
    }
  }

  // Without a place for the data nothing starts, with the launcher or past it.
  const { LOCALAPPDATA: _place, ...homeless } = user.env;
  for (const name of LAUNCHERS) {
    const refused = await launch({ ...user, env: homeless }, [], { file: name });
    must(refused.code === 1 && refused.text.includes('LOCALAPPDATA'), `${name} went on without a place for the data (${refused.code})`, refused);
  }
  const past = spawnSync(join(program, 'runtime', 'node.exe'), [join(program, 'app', 'bin', 'phone-app-checker.js'), 'accounts'], { env: user.env, cwd: user.home, encoding: 'utf8', timeout: 60_000, windowsHide: true });
  must(past.status === 1 && past.stderr.includes('Phone App Checker.cmd') && !existsSync(user.path('data')), 'started past the launcher, the program put data into the current folder', { text: past.stderr });
});

await check('W8', 'the first start creates the settings and proposes Vietnamese; a choice of English stays', 'part', async () => {
  const user = newUser('Nguyễn Văn Ẩn');
  const first = openWindow(user);
  await first.play([{ see: vi('languageLater'), press: 'enter' }, { see: vi('welcomeOnlyAsks'), press: 'esc' }, { see: vi('homeNoAccountNext'), type: 'l' }]);
  must(readFileSync(user.data('menu-language'), 'utf8') === 'vi\n', 'Vietnamese was not proposed or not saved');
  await first.play([{ see: vi('languageNow'), type: '1' }, { see: en('homeNoAccountNext'), type: '0' }, { see: en('goodbye') }]);
  must((await first.exited) === 0, 'the first start did not end with 0');
  must(readFileSync(user.data('checker.config.json'), 'utf8') === readFileSync(join(program, 'app', 'checker.config.example.json'), 'utf8'), 'the settings are not those of the example');
  const second = openWindow(user);
  await second.play([{ see: en('homeNoAccountNext'), type: '0' }]);
  must((await second.exited) === 0 && !second.said().includes(en('languageLater')), 'the second start asked for the language again');
});

await check('W9', 'works from a folder that cannot be written', 'part', async () => {
  const user = newUser('W9');
  const before = filesIn(program).length;
  deny(program, 'changes');
  try {
    let isWritable = true;
    try {
      writeFileSync(join(program, 'probe'), '');
    } catch {
      isWritable = false;
    }
    must(!isWritable, 'the folder can still be written, so this proves nothing');
    const { code, text } = await launch(user, ['doctor', '--deep']);
    must(code === 0, `doctor ended with ${code}`, { text });
  } finally {
    allow(program);
  }
  must(filesIn(program).length === before, 'the program left files in its own folder');
});

await check('W10', '--version', 'part', async () => {
  const { code, text } = await launch(newUser('W10'), ['--version']);
  must(code === 0 && text.trim() === version, `printed "${text.trim()}" (${code}), expected ${version}`);
});

await check('W11', 'doctor --deep finds nothing wrong and gives no advice for other systems', 'part', async () => {
  const user = newUser('W11');
  await launch(user, ['doctor']);
  const settings = JSON.parse(readFileSync(user.data('checker.config.json'), 'utf8'));
  settings.apps.threema.enabled = true;
  writeFileSync(user.data('checker.config.json'), JSON.stringify(settings));
  mkdirSync(user.data('data', 'sessions', 'threema', 'a'), { recursive: true });
  writeFileSync(user.data('data', 'sessions', 'threema', 'a', 'credentials.json'), '{}', { mode: 0o600 });
  const { code, text } = await launch(user, ['doctor', '--deep']);
  must(code === 0 && !/^FAIL/m.test(text), `doctor ended with ${code}`, { text });
  const runtime = IS_WINDOWS ? `node ${NODE.version}, win32/x64` : `node ${process.versions.node}, ${process.platform}`;
  must(text.includes(runtime), `doctor does not show ${runtime}`, { text });
  must(!/chmod/.test(text), 'doctor advises chmod', { text });
  for (const app of APPS) must(new RegExp(`^(?:OK|WARN) +${app} `, 'm').test(text), `doctor has no row for ${app}`, { text });
});

await check('W12', 'a report without a network, and again while another program has it open', 'part', async () => {
  const user = newUser('W12');
  const work = user.path('Công việc');
  mkdirSync(work);
  writeFileSync(join(work, 'numbers.csv'), 'phone\n+84901234567\n0901234568\nabc\n');
  const args = ['report', 'numbers.csv', '--apps', 'telegram,zalo'];
  const first = await launch(user, args, { cwd: work });
  const report = join(work, 'report.csv');
  must(first.code === 0 && existsSync(report), `report ended with ${first.code}`, first);
  must(/(?:^|,)abc(?:,|$)[^\n]*invalid/m.test(readFileSync(report, 'utf8')), '"abc" is not marked as invalid', { text: readFileSync(report, 'utf8') });
  const before = readFileSync(report, 'utf8');
  let excel;
  if (IS_WINDOWS) {
    const { command, args: script, env } = powershellCall("$f = [IO.File]::Open($env:PAC_FILE, 'Open', 'ReadWrite', 'Read'); [Console]::Out.WriteLine('open'); Start-Sleep -Seconds 120", { PAC_FILE: report });
    excel = spawn(command, script, { env, stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
    await new Promise((done, failed) => {
      excel.stdout.once('data', done);
      excel.once('exit', (code) => failed(new Failure(`the program that plays Excel ended with ${code}`)));
    });
  } else writeFileSync(join(work, '.~lock.report.csv#'), '');
  let second;
  try {
    second = await launch(user, args, { cwd: work });
  } finally {
    if (excel !== undefined) {
      const gone = new Promise((done) => excel.once('exit', done));
      excel.kill();
      await gone;
    }
  }
  must(second.code === 0 && existsSync(join(work, 'report-2.csv')), `the second report ended with ${second.code}`, second);
  must(second.text.includes('đang mở trong chương trình khác'), 'nothing says that the file is open', second);
  must(readFileSync(report, 'utf8') === before, 'the open file was changed');
  // In a Command Prompt that is in the folder of the program the usual name would lead into it.
  const inside = await launch(user, ['report', join(work, 'numbers.csv')], { cwd: program });
  must(inside.code === 1 && /folder of the program/.test(inside.text) && !existsSync(join(program, 'report.csv')), `a report in the folder of the program was not refused (${inside.code})`, inside);
});

await check('W13', 'accounts', 'part', async () => {
  const { code, text } = await launch(newUser('W13'), ['accounts']);
  must(code === 0 && text.includes(vi('cliNoAccounts')), `accounts ended with ${code}`, { text });
});

await check('W14', 'a login without keys fails and leaves nothing', 'part', async () => {
  const user = newUser('W14');
  const { code, text } = await launch(user, ['login', 'telegram']);
  must(code === 1 && /apiId|TELEGRAM_API_ID/.test(text), `login ended with ${code}`, { text });
  if (IS_WINDOWS) must(text.includes('da dung vi co loi (ma 1)'), 'the window would close before the message is read', { text });
  const sessions = user.data('data', 'sessions', 'telegram');
  must(!existsSync(sessions) || readdirSync(sessions).length === 0, `left behind: ${existsSync(sessions) ? readdirSync(sessions).join() : ''}`);
});

/** Move the Desktop, as OneDrive does, to a new folder that has somebody's own file with the name of our script. */
function moveDesktop(name) {
  if (realDesktop === '') realDesktop = desktopSetting();
  const desktop = join(T, `OneDrive - ${name}`, 'Màn hình nền');
  mkdirSync(desktop, { recursive: true });
  writeFileSync(join(desktop, OPEN_APP), 'mine');
  setDesktop(desktop);
  return { desktop, icon: join(desktop, 'Phone App Checker.lnk') };
}

await check('W15', 'installed twice; the icon starts the version in use, also on a Desktop that was moved', 'windows', async (note) => {
  const an = newUser('Trần Thị Bưởi');
  // Windows may answer with the Desktop of the account that runs this, or with that of the profile made up here.
  mkdirSync(an.path('Desktop'));
  const desktops = [powershell("[Environment]::GetFolderPath('DesktopDirectory')"), an.path('Desktop')];
  await install(an);
  const made = desktops.flatMap((folder) => readdirSync(folder).filter((name) => name.startsWith('Phone App Checker.')).map((name) => join(folder, name)));
  must(made.length === 1 && made[0].endsWith('.lnk'), `icons: ${made.join(', ') || 'none'}`);
  must(linkTarget(made[0]) === an.programs(OPEN_APP), `the icon leads to ${linkTarget(made[0])}`);
  rmSync(made[0]);
  must(current(an) === version && foldersIn(an.programs()).join() === version, `installed: ${foldersIn(an.programs()).join(', ')}; in use: ${current(an)}`);

  const { desktop, icon } = moveDesktop('Công ty');
  await install(an);
  must(existsSync(icon), `no icon on the moved Desktop, there is: ${readdirSync(desktop).join(', ')}`);
  must(linkTarget(icon) === an.programs(OPEN_APP), `the icon leads to ${linkTarget(icon)}`);
  must(readFileSync(join(desktop, OPEN_APP), 'utf8') === 'mine', "a file that is not ours was replaced");
  must(current(an) === `${version}-2` && foldersIn(an.programs()).join() === `${version}-2`, `installed: ${foldersIn(an.programs()).join(', ')}; in use: ${current(an)}`);
  const { code, text } = await launch(an, ['--version'], { folder: an.programs() });
  must(code === 0 && text.trim() === version, `the installed program ended with ${code}`, { text });
  // What stands on the Desktop where Windows makes no shortcut.
  const instead = join(T, 'instead of the icon');
  mkdirSync(instead);
  cpSync(join(program, 'app', 'release', 'windows', 'desktop.cmd'), join(instead, OPEN_APP));
  const started = await launch(an, ['--version'], { folder: instead });
  must(started.code === 0 && started.text.trim() === version, `the script in place of the icon ended with ${started.code}`, started);
  note('the picture of the icon and a double-click on it are for a person to look at');
});

await check('W16', 'a new version while the old one is open: both work, the data stays', 'windows', async () => {
  const an = newUser('Phạm Văn Đức');
  await install(an);
  withAccount(an);
  const settings = readFileSync(an.data('checker.config.json'), 'utf8');
  const old = openWindow(an, [], { folder: an.programs() });
  try {
    await old.play([{ see: 'tg1' }]);
    const before = current(an);
    await install(an, otherVersion('99.0.0'));
    must(current(an) === '99.0.0', `in use: ${current(an)}`);
    must(foldersIn(an.programs()).join() === [before, '99.0.0'].sort().join(), `installed: ${foldersIn(an.programs()).join(', ')}`);
    must((await launch(an, ['--version'], { folder: an.programs() })).text.trim() === '99.0.0', 'the icon does not start the new version');
    // Screens of the old one that were not loaded yet still have to be there.
    await old.play([{ see: 'tg1', type: 'h' }, { see: vi('guideStartWhat'), press: 'esc' }, { see: 'tg1', type: '0' }, { see: vi('goodbye') }]);
    must((await old.exited) === 0, 'the old version did not end well');
  } finally {
    await old.end();
  }
  must(readFileSync(an.data('checker.config.json'), 'utf8') === settings && existsSync(an.data('data', 'sessions', 'telegram', 'tg1')), 'the data was changed');
  await install(an, join(T, 'ban 99.0.0', ROOT));
  must(foldersIn(an.programs()).length === 1, `old versions are still there: ${foldersIn(an.programs()).join(', ')}`);
});

await check('W17', 'uninstalling keeps the data, and deletes it only after a clear yes', 'windows', async () => {
  const an = newUser('Đỗ Thị Hằng');
  const { desktop, icon } = moveDesktop('Nhà');
  withAccount(an);
  await install(an);
  const inUse = openWindow(an, [], { folder: an.programs() });
  let refused;
  try {
    await inUse.play([{ see: 'tg1' }]);
    refused = await launch(an, [], { folder: an.programs(), file: UNINSTALL });
  } finally {
    await inUse.end();
  }
  must(refused.code === 1 && refused.text.includes('đang mở') && existsSync(an.programs('current.txt')), 'uninstalling did not refuse because the program is open', refused);

  // Enter only, and nobody at the keyboard.
  for (const input of ['\r\n', '', 'xoa di\r\n']) {
    const kept = await launch(an, [], { folder: an.programs(), file: UNINSTALL, input });
    must(kept.code === 0 && !existsSync(an.programs()), `uninstalling ended with ${kept.code}`, kept);
    must(existsSync(an.data('checker.config.json')), 'the data was deleted without a yes', kept);
    must(!existsSync(icon) && readFileSync(join(desktop, OPEN_APP), 'utf8') === 'mine', 'the icon is still there, or a file that is not ours is gone');
    await install(an);
  }
  // A junction in place of a folder of the program, to somebody's source code: the junction goes, the code stays.
  const code = an.path('Mã nguồn');
  const sources = ['.git/HEAD', 'src/mine.ts', 'bin/phone-app-checker.js', 'bin/mine.js'];
  for (const file of sources) {
    mkdirSync(dirname(join(code, file)), { recursive: true });
    writeFileSync(join(code, file), 'mine');
  }
  const mustBeWhole = (how) => {
    for (const file of sources) must(existsSync(join(code, file)), `${how} deleted ${file} through a junction`);
  };
  const linked = an.programs(current(an));
  rmSync(join(linked, 'app'), { recursive: true });
  symlinkSync(code, join(linked, 'app'), 'junction');
  await install(an);
  mustBeWhole('installing');
  must(!existsSync(linked), 'the version with a junction in it is still there');
  rmSync(an.programs(current(an), 'app', 'bin'), { recursive: true });
  symlinkSync(join(code, 'bin'), an.programs(current(an), 'app', 'bin'), 'junction');
  const unlinked = await launch(an, [], { folder: an.programs(), file: UNINSTALL });
  mustBeWhole('uninstalling');
  must(unlinked.code === 0 && !existsSync(an.programs()), `uninstalling with a junction in the program ended with ${unlinked.code}`, unlinked);
  await install(an);
  // Files of the user in all the wrong places, and a junction in the data that leads to more of them.
  const pictures = an.path('Pictures');
  mkdirSync(pictures);
  writeFileSync(join(pictures, '1.png'), 'mine');
  symlinkSync(pictures, an.data('data', 'sessions', 'link'), 'junction');
  const mine = [an.programs('khach hang.csv'), an.programs(current(an), 'report.csv'), an.data('danh sach.xlsx')];
  for (const file of mine) writeFileSync(file, 'mine');
  const careful = await launch(an, [], { folder: an.programs(), file: UNINSTALL, input: 'XOA\r\n' });
  must(careful.code === 0 && !existsSync(an.data('data')) && !existsSync(an.programs('current.txt')), `uninstalling next to files of the user ended with ${careful.code}`, careful);
  for (const file of mine) {
    must(existsSync(file), `a file of the user was deleted: ${file}`, careful);
    must(careful.text.includes(file), `nothing says that a file stayed: ${file}`, careful);
    rmSync(file);
  }
  must(readFileSync(join(pictures, '1.png'), 'utf8') === 'mine', 'uninstalling went through a junction');
  rmSync(an.programs(), { recursive: true });
  rmSync(an.data(), { recursive: true });

  // A junction in place of the installation: what it leads to is not ours.
  const elsewhere = an.path('Phần mềm');
  mkdirSync(join(elsewhere, '1.2.3', 'app', 'bin'), { recursive: true });
  writeFileSync(join(elsewhere, '1.2.3', 'app', 'bin', 'phone-app-checker.js'), 'mine');
  symlinkSync(elsewhere, an.programs(), 'junction');
  for (const file of [INSTALL, UNINSTALL]) {
    const stopped = await launch(an, [], { file });
    must(stopped.code === 1 && stopped.text.includes('Chưa thay đổi gì') && existsSync(join(elsewhere, '1.2.3', 'app', 'bin', 'phone-app-checker.js')), `${file} followed a junction (${stopped.code})`, stopped);
  }
  rmSync(an.programs());

  withAccount(an);
  await install(an);
  // Something holds the copy of node.exe for a few seconds after it has ended, as a virus scanner does.
  const { command, args, env } = powershellCall(
    `foreach ($i in 1..1200) {
       $file = Get-ChildItem -Path (Join-Path $env:PAC_TEMP 'phone-app-checker-*\\node.exe') -ErrorAction SilentlyContinue | Select-Object -First 1
       if ($file) {
         try { $held = [IO.File]::Open($file.FullName, 'Open', 'Read', 'Read') } catch { [Threading.Thread]::Sleep(20); continue }
         # First until it runs, then until it has ended.
         foreach ($isRunning in $true, $false) {
           foreach ($n in 1..1200) {
             $found = Get-Process -Name node -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $file.FullName }
             if ([bool]$found -eq $isRunning) { break }
             [Threading.Thread]::Sleep(50)
           }
         }
         [Threading.Thread]::Sleep(3000)
         [Console]::Out.WriteLine("held $(Test-Path -LiteralPath $file.FullName)")
         $held.Close()
         exit 0
       }
       [Threading.Thread]::Sleep(50)
     }`,
    { PAC_TEMP: an.local('Temp') },
  );
  const scanner = spawn(command, args, { env, stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  let scanned = '';
  scanner.stdout.on('data', (part) => (scanned += part));
  const entry = { name: 'the program that plays a virus scanner', said: () => scanned, destroy: () => endTree(scanner) };
  running.add(entry);
  const scannerEnded = new Promise((done) => scanner.once('close', done)).then(() => running.delete(entry));
  const deleted = await launch(an, [], { folder: an.programs(), file: UNINSTALL, input: 'XOA\r\n' });
  await scannerEnded;
  must(scanned.includes('held True'), `nothing held the copy of node.exe, so this proves nothing: ${scanned}`, deleted);
  must(deleted.code === 0 && !existsSync(an.data()), `uninstalling with data ended with ${deleted.code}`, deleted);
  const left = [an.local(), an.local('Temp'), an.local('Programs')].flatMap((folder) => readdirSync(folder).filter((name) => name.startsWith('phone-app-checker')).map((name) => join(folder, name)));
  must(left.length === 0, `left behind:\n${left.map(whatIsIn).join('\n')}`);
});

await check('W18', 'refuses while a check or an installation runs, not for ever after one that was killed, and in Documents or OneDrive', 'part', async () => {
  const user = newUser('W18');
  const lifecycle = IS_WINDOWS ? user.local(LIFECYCLE_DIR_NAME) : user.path('Library', 'Application Support', LIFECYCLE_DIR_NAME);
  if (IS_WINDOWS) await install(user);
  const refuses = async (file, folder, expected) => {
    const answer = await launch(user, file === OPEN_APP ? ['accounts'] : [], { file, folder, input: 'XOA\r\n' });
    must(answer.code === 1 && expected.test(answer.text), `${file} did not refuse (${answer.code})`, answer);
  };
  if (IS_WINDOWS) {
    const running = acquireLifecycleShared(lifecycle);
    await refuses(INSTALL, program, /đang chạy/);
    await refuses(UNINSTALL, user.programs(), /đang chạy/);
    running.release();
    const installing = await acquireLifecycleExclusive(lifecycle);
    await refuses(OPEN_APP, program, /in progress/);
    await refuses(INSTALL, program, /đang được cài đặt/);
    await refuses(UNINSTALL, user.programs(), /đang được cài đặt/);
    must(existsSync(user.programs('current.txt')), 'a refused command removed something');
    installing.release();
  }
  mkdirSync(lifecycle, { recursive: true });
  const barrier = join(lifecycle, LIFECYCLE_BARRIER);
  // As after a power cut, and with a process number that belongs to somebody else by now.
  writeFileSync(barrier, JSON.stringify({ pid: IS_WINDOWS ? process.pid : spawnSync(process.execPath, ['-e', '0']).pid }));
  if (IS_WINDOWS) {
    const after = await launch(user, ['accounts']);
    must(after.code === 0 && !existsSync(barrier), `an installation that was killed locks the user out (${after.code})`, after);
  } else {
    await refuses(OPEN_APP, program, /interrupted/);
    rmSync(barrier);
  }

  const documents = user.path('Documents');
  mkdirSync(documents);
  writeFileSync(join(documents, 'mine.txt'), 'mine');
  writeFileSync(join(documents, 'checker.config.json'), '{}');
  const oneDrive = join(T, 'OneDrive - Công ty', 'phone-app-checker');
  const cases = [[documents, /Documents folder/, {}], ...(IS_WINDOWS ? [[oneDrive, /synced folder/, { OneDriveCommercial: join(T, 'OneDrive - Công ty') }]] : [[user.path('OneDrive', 'x'), /synced folder/, {}]])];
  for (const [folder, expected, env] of cases) {
    const answer = await launch(user, ['accounts'], { env: { ...env, PHONE_APP_CHECKER_HOME: folder } });
    must(answer.code === 1 && expected.test(answer.text), `${folder} was accepted (${answer.code})`, answer);
  }
  if (!IS_WINDOWS) return;
  const answer = await launch(user, [], { file: UNINSTALL, folder: user.programs(), input: 'XOA\r\n', env: { PHONE_APP_CHECKER_HOME: documents } });
  must(answer.code === 0 && existsSync(join(documents, 'mine.txt')), 'uninstalling deleted Documents', answer);
});

await check('W19', 'data of 0.1.0 and 0.2.0 is upgraded, with a copy of what was there', 'part', async () => {
  const fixtures = join(repository, 'tests', 'fixtures', 'v0.1.0');
  const node = IS_WINDOWS ? join(program, 'runtime', 'node.exe') : process.execPath;
  const user = newUser('W19');
  mkdirSync(user.data('data'), { recursive: true });
  const config = user.data('checker.config.json');
  const database = user.data('data', 'checker.db');
  execFileSync(node, ['--disable-warning=ExperimentalWarning', join(fixtures, 'seed-checker-db.mjs'), database], { env: user.env });
  const read = `
    import { DatabaseSync } from 'node:sqlite';
    const { Store } = await import('./src/store.js');
    const fresh = new Store(':memory:');
    const versionOf = (db) => db.prepare('PRAGMA user_version').get().user_version;
    const wanted = versionOf(fresh.db);
    const db = new DatabaseSync(process.argv[1]);
    const count = (table) => db.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n;
    console.log(versionOf(db) === wanted, count('results'), count('accounts'));`;
  for (const old of [1, 2]) {
    const settings = JSON.parse(readFileSync(join(fixtures, 'checker.config.json'), 'utf8'));
    writeFileSync(config, JSON.stringify(old === 1 ? settings : { ...settings, configVersion: old }));
    const { code, text } = await launch(user, ['doctor', '--deep']);
    must(code === 0 && !/^FAIL/m.test(text), `doctor ended with ${code} for version ${old}`, { text });
    must(existsSync(`${config}.v${old}.bak`) && text.includes(`checker.config.json.v${old}.bak`), `no copy of the settings of version ${old}, or nothing said about it`, { text });
    const upgraded = JSON.parse(readFileSync(config, 'utf8'));
    must(upgraded.configVersion === 3 && upgraded.theme === 'auto', `the settings were not upgraded: ${JSON.stringify(upgraded).slice(0, 200)}`);
    const state = execFileSync(node, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', read, database], { cwd: join(program, 'app'), env: user.env, encoding: 'utf8', timeout: 60_000 }).trim();
    must(state === 'true 3 1', `the database is not what it should be: ${state}`);
  }
});

await check('W20', 'the menu in a real console: drop a file, check, Ctrl+C, no question of cmd.exe', 'part', async (note) => {
  // Nobody can be looked up here, so the apps are played by a stand-in. All else is what is in the zip.
  const adapters = join(program, 'app', 'src', 'adapters', 'index.js');
  const real = join(program, 'app', 'src', 'adapters', 'index-real.js');
  renameSync(adapters, real);
  writeFileSync(
    adapters,
    `export { APP_SCOPE } from './index-real.js';
     const check = async (batch) => { await new Promise((done) => setTimeout(done, 700)); return new Map(batch.map(({ e164 }) => [e164, 'yes'])); };
     // Long enough for a person to press Ctrl+C.
     const wait = async () => { console.log('PAC_SLOW'); await new Promise((done) => setTimeout(done, 60_000)); };
     export const loadAdapter = async (app) => process.env.PAC_SLOW === '1' ? wait() : ({ app, login: async () => {}, open: async () => ({ check, close: async () => {} }) });`,
  );
  const QUESTION = /Terminate batch job/i;
  const user = newUser('Lê Văn Ổi');
  withAccount(user);
  const list = user.path('danh sách khách.csv');
  writeFileSync(list, ['SĐT', ...Array.from({ length: 40 }, (_, n) => `09${10_000_001 + 2 * n}`)].join('\n'));
  let window;
  try {
    window = openWindow(user);
    await window.play([
      { see: 'tg1', type: '1' },
      { see: `${vi('listAsk')} (${vi('keyHintBack')}):`, type: dropped(list), press: 'enter' },
      { see: vi('planStart'), after: 700, press: 'enter' },
      { see: 'Ctrl+C', after: 2_000, press: 'ctrl+c' },
      { see: vi('closeToMenu'), type: '0' },
      { see: 'tg1', press: 'ctrl+c' },
      { see: vi('goodbye') },
    ]);
    const code = await window.exited;
    must(code === 0, `the menu ended with ${code}`, { text: window.said() });
    must(!QUESTION.test(window.said()), 'cmd.exe asked whether to end the script', { text: window.said() });
    must(readdirSync(user.home).some((name) => name.endsWith('.xlsx')), 'there is no result file beside the list');
    note('the menu ended after Ctrl+C');

    // The same for a command, where Ctrl+C is no key of a screen: Windows sends it to every program in the window.
    window = openWindow(user, ['check', list, '--apps', 'telegram', '--plain', '--max-age', '0', '--out', user.path('lan 2.csv'), '--progress', 'lines']);
    await window.play([{ see: 'telegram', after: 2_500, press: 'ctrl+c' }]);
    const ended = await window.exited;
    must(ended === 130 && existsSync(user.path('lan 2.csv')), `the check ended with ${ended}`, { text: window.said() });
    must(!QUESTION.test(window.said()), 'cmd.exe asked whether to end the script', { text: window.said() });
    note('so did a command');

    // And for one that has no answer of its own to Ctrl+C: Windows ends it, with a code of its own.
    window = openWindow(user, ['doctor', '--deep'], { env: { PAC_SLOW: '1' } });
    await window.play([{ see: 'PAC_SLOW', after: 1_000, press: 'ctrl+c' }]);
    const stopped = await window.exited;
    must(!QUESTION.test(window.said()) && !window.said().includes('da dung vi co loi'), `Ctrl+C was taken for an error, or cmd.exe asked whether to end the script (${stopped})`, { text: window.said() });
    must(!IS_WINDOWS || [130, 0xc000013a].includes(stopped), `doctor ended with ${stopped} after Ctrl+C`, { text: window.said() });
    note(`and one without an answer of its own to it (${stopped})`);
    if (!IS_WINDOWS) return;

    // An ordinary script does get the question here: otherwise its absence above would prove nothing.
    // cmd.exe reads a script in the old code page of the system, so the path with Vietnamese letters comes in a variable.
    writeFileSync(join(user.home, 'ordinary.cmd'), '@echo off\r\necho waiting\r\n"%PAC_NODE%" -e "setTimeout(() => {}, 60000)"\r\necho after\r\n');
    window = openWindow(user, [], { folder: user.home, file: 'ordinary.cmd', env: { PAC_NODE: join(program, 'runtime', 'node.exe') } });
    await window.play([{ see: 'waiting', after: 2_000, press: 'ctrl+c' }, { see: 'Terminate batch job', type: 'Y', press: 'enter' }]);
    // Answered, because cmd.exe may go on asking when its window is closed instead.
    await window.exited;
    note('an ordinary script does get the question');
  } finally {
    await window?.end();
    renameSync(real, adapters);
  }
});

// --- the end -------------------------------------------------------------------------------------------------------

if (realDesktop !== '') setDesktop(realDesktop);
for (let tries = 5; tries > 0; tries -= 1) {
  try {
    rmSync(T, { recursive: true, force: true });
    break;
  } catch (error) {
    if (tries === 1) console.log(`The temporary folder could not be deleted: ${error.message}`);
    else await new Promise((done) => setTimeout(done, 1_000));
  }
}
const count = (state) => results.filter((result) => result.state === state).length;
console.log(`\n${basename(zip)}: ${count('PASS')} passed, ${count('OPEN')} open, ${count('FAIL')} failed`);
for (const { id, state, title } of results) console.log(`  ${id.padEnd(4)}${state}  ${title}`);
// A window of the console may still be there; its helper would keep this process waiting.
process.exit(count('FAIL') > 0 ? 1 : 0);
