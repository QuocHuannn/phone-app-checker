// Builds the Windows x64 zip: dist/phone-app-checker-<version>-windows-x64.zip (+ .sha256).
// Inputs are pinned: Node.js in scripts/windows-release.mjs, everything else in package-lock.json. Needs the network
// (Node.js, npm, JSR, audit). Usage: npm run release:build:windows
//
// Only what is built on Windows is for users: there the bundled node.exe itself is tried. On a Mac the same zip is put
// together for a look at its contents, and the end of the output says what was not checked.
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { release, type } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { filesIn, LAUNCHERS, longestPath, NODE, ROOT, sha256, wrongContents, wrongMachineCode, wrongNames } from './windows-release.mjs';

const IS_WINDOWS = process.platform === 'win32';
const repository = resolve(import.meta.dirname, '..');
const dist = join(repository, 'dist');

/** The same code again for browsers and other loaders, with the longest names of all. Our `require` of this package uses `build`. */
const OTHER_BUILDS = /^libphonenumber-js\/(?:es6-modern|commonjs|bundle|source)\//;

function step(title) {
  console.log(`\n==> ${title}`);
}

/** Node reads these before the first line of a program. */
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^NODE_(?:OPTIONS|PATH)$/i.test(name)));

function run(command, args, cwd, options = {}) {
  return execFileSync(command, args, { cwd, env, stdio: 'inherit', ...options });
}

function mustBeFine(problems) {
  if (problems.length > 0) throw new Error(problems.slice(0, 20).join('\n'));
  console.log('fine');
}

/** The tar of Windows and of macOS (bsdtar), which also reads and writes zip files. */
const tar = IS_WINDOWS ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : '/usr/bin/tar';

/** The official zip of Node.js, checked and extracted. Returns its folder. */
async function officialNode() {
  const name = `node-v${NODE.version}-win-x64`;
  const cache = join(dist, '.cache');
  const zip = join(cache, `${name}.zip`);
  mkdirSync(cache, { recursive: true });
  if (!existsSync(zip)) {
    const url = `https://nodejs.org/dist/v${NODE.version}/${name}.zip`;
    console.log(`Downloading ${url}`);
    const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    writeFileSync(`${zip}.part`, Buffer.from(await response.arrayBuffer()));
    renameSync(`${zip}.part`, zip);
  }
  const hash = await sha256(zip);
  if (hash !== NODE.zipSha256) {
    rmSync(zip);
    throw new Error(`${name}.zip has SHA-256 ${hash}, expected ${NODE.zipSha256}; the file was deleted.`);
  }
  console.log(`SHA-256 as published: ${hash}`);
  const folder = join(cache, name);
  rmSync(folder, { recursive: true, force: true });
  run(tar, ['-xf', zip, '-C', cache]);
  return folder;
}

/** Text files get the line endings of Windows, whatever the checkout has. */
function copyText(from, to) {
  writeFileSync(to, readFileSync(from, 'utf8').replace(/\r?\n/g, '\r\n'));
}

/** npm links the stub of better-sqlite3 to its folder in the sources; a zip has no links, and Explorer would not make them. */
function replaceLinks(modules) {
  for (const entry of readdirSync(modules, { recursive: true, withFileTypes: true })) {
    if (!entry.isSymbolicLink()) continue;
    const path = join(entry.parentPath, entry.name);
    const target = realpathSync(path);
    if (!target.startsWith(realpathSync(resolve(modules, '..')) + sep)) throw new Error(`${path} leads out of the program: ${target}`);
    unlinkSync(path);
    cpSync(target, path, { recursive: true });
    console.log(`A folder instead of a link: ${entry.name}`);
  }
}

async function main() {
  if (!IS_WINDOWS && process.platform !== 'darwin') throw new Error('This needs Windows (or macOS, to look at the contents).');
  if (IS_WINDOWS && process.arch !== 'x64') throw new Error('This needs Windows on x64: the build runs the node.exe that it ships.');

  step(`Node.js ${NODE.version} (win-x64)`);
  const official = await officialNode();
  const node = IS_WINDOWS ? join(official, 'node.exe') : process.execPath;
  const npm = join(official, 'node_modules', 'npm', 'bin', 'npm-cli.js');
  run(node, [join('scripts', 'generate-third-party-licenses.mjs'), '--check'], repository);

  step('Compile TypeScript');
  const compiled = join(repository, 'build');
  rmSync(compiled, { recursive: true, force: true });
  run(node, [join('node_modules', 'typescript', 'bin', 'tsc'), '-p', 'tsconfig.build.json'], repository);

  step('Stage');
  const { version } = JSON.parse(readFileSync(join(repository, 'package.json'), 'utf8'));
  if (!/^[0-9A-Za-z._-]+$/.test(version)) throw new Error(`The version in package.json cannot be used in a file name: ${version}`);
  const parent = join(dist, 'stage-windows');
  const stage = join(parent, ROOT);
  const app = join(stage, 'app');
  rmSync(parent, { recursive: true, force: true });
  mkdirSync(join(stage, 'runtime'), { recursive: true });
  cpSync(join(compiled, 'js'), app, { recursive: true });
  cpSync(join(repository, 'docs'), join(app, 'docs'), { recursive: true, filter: (path) => !path.endsWith('.DS_Store') });
  const sources = join(repository, 'release', 'windows');
  for (const name of [...LAUNCHERS, 'HUONG DAN.txt']) copyText(join(sources, name), join(stage, name));
  for (const name of ['environment.cmd', 'stopped.cmd', 'current.cmd', 'desktop.cmd']) copyText(join(sources, name), join(app, 'release', 'windows', name));
  copyText(join(repository, 'LICENSE'), join(stage, 'LICENSE.txt'));
  copyText(join(repository, 'THIRD_PARTY_LICENSES.md'), join(stage, 'THIRD_PARTY_LICENSES.txt'));
  copyFileSync(join(official, 'node.exe'), join(stage, 'runtime', 'node.exe'));
  copyFileSync(join(official, 'LICENSE'), join(stage, 'runtime', 'LICENSE'));
  copyFileSync(join(repository, 'checker.config.example.json'), join(app, 'checker.config.example.json'));

  // No package needs its install script, so none runs: nothing outside the lock file is downloaded or compiled.
  step('npm ci (production, no scripts)');
  const onlyForNpm = ['package-lock.json', '.npmrc', join('release', 'stubs')];
  for (const name of ['package.json', ...onlyForNpm]) cpSync(join(repository, name), join(app, name), { recursive: true });
  const npmEnv = { ...env, npm_config_update_notifier: 'false' };
  run(node, [npm, 'ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund', '--os=win32', '--cpu=x64'], app, { env: npmEnv });
  run(node, [npm, 'audit', '--omit=dev', '--audit-level=low'], app, { env: npmEnv });
  const lockSha256 = await sha256(join(app, 'package-lock.json'));
  const modules = join(app, 'node_modules');
  rmSync(join(modules, '.bin'), { recursive: true, force: true });
  replaceLinks(modules);
  for (const name of onlyForNpm) rmSync(join(app, name), { recursive: true });

  // Node never loads these from here: it refuses TypeScript in node_modules, and nobody asks for source maps. They are
  // more than half of the files, and every file costs time in Explorer and in a virus scanner.
  step('Leave out what Node cannot load');
  const all = filesIn(modules);
  const unused = all.filter((name) => /\.(?:map|ts|mts|cts)$|(?:^|\/)\.[^/]+$/.test(name) || OTHER_BUILDS.test(name));
  for (const name of unused) rmSync(join(modules, name));
  console.log(`${unused.length} of ${all.length} files`);

  step('Load everything');
  const shipped = IS_WINDOWS ? join(stage, 'runtime', 'node.exe') : process.execPath;
  const home = join(parent, 'phone-app-checker home');
  run(shipped, [join('bin', 'phone-app-checker.js'), 'doctor', '--deep'], app, { env: { ...env, PHONE_APP_CHECKER_HOME: home } });
  rmSync(home, { recursive: true });
  const said = run(shipped, [join('bin', 'phone-app-checker.js'), '--version'], app, { stdio: 'pipe', encoding: 'utf8' }).trim();
  if (said !== version) throw new Error(`--version says ${said}, expected ${version}`);

  const info = { version, platform: 'win32-x64', node: NODE.version, nodeSha256: NODE.zipSha256, lockSha256, builtAt: new Date().toISOString(), builder: `${type()} ${release()}` };
  writeFileSync(join(app, 'BUILD-INFO.json'), `${JSON.stringify(info, null, 2)}\n`);

  step('Contents');
  const files = filesIn(stage);
  mustBeFine([...wrongContents(files), ...(await wrongMachineCode(stage, files)), ...wrongNames(stage, files)]);

  step('Zip');
  const name = `phone-app-checker-${version}-windows-x64.zip`;
  const zip = join(dist, name);
  rmSync(zip, { force: true });
  // Without this and the variable, macOS would add its own notes about every file.
  run(tar, ['-a', '-c', '-f', zip, ...(IS_WINDOWS ? [] : ['--no-mac-metadata']), '-C', parent, ROOT], dist, { env: { ...env, COPYFILE_DISABLE: '1' } });
  const hash = await sha256(zip);
  writeFileSync(`${zip}.sha256`, `${hash}  ${name}\n`);
  const longest = `${ROOT}/${longestPath(files)}`;
  console.log(`${zip}\nSize    : ${statSync(zip).size} bytes, ${files.length} files\nSHA-256 : ${hash}\nLongest : ${longest.length} characters, ${longest}`);
  if (!IS_WINDOWS) console.log('\nNOT FOR USERS: built without Windows, so nobody has tried the node.exe in it. The archive of a release comes from the workflow.');
}

try {
  await main();
} catch (error) {
  console.error(`\nBUILD FAILED: ${error.message}`);
  process.exitCode = 1;
}
