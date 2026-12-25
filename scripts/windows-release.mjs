// What building and verifying the Windows zip have in common: the pinned Node.js, and what may be in the zip.
import { createHash } from 'node:crypto';
import { closeSync, createReadStream, openSync, readdirSync, readFileSync, readSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';

/** The only place to change the Node.js of the Windows zip. Hashes from https://nodejs.org/en/blog/release/v24.24.0, 2026-12-24. */
export const NODE = {
  version: '24.24.0',
  zipSha256: '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc',
  exeSha256: '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e',
};

/** The one folder in the zip: short and without a version, because Explorer puts it into a folder named after the zip. */
export const ROOT = 'phone-app-checker';

/**
 * Explorer stops at 260 characters. Before ours come up to about 120 of them, for a Desktop inside OneDrive:
 * `C:\Users\<20>\OneDrive - <30>\Desktop\phone-app-checker-<version>-windows-x64\`.
 */
export const LONGEST_PATH = 135;

export const LAUNCHERS = ['Phone App Checker.cmd', 'Tao bieu tuong Desktop.cmd', 'Go cai dat.cmd'];

const REQUIRED = [
  ...LAUNCHERS,
  'HUONG DAN.txt',
  'LICENSE.txt',
  'THIRD_PARTY_LICENSES.txt',
  'runtime/node.exe',
  'runtime/LICENSE',
  ...['stopped.cmd', 'current.cmd', 'desktop.cmd', 'start.js', 'setup.js'].map((name) => `app/release/windows/${name}`),
  ...['bin/phone-app-checker.js', 'src/cli.js', 'package.json', 'BUILD-INFO.json', 'checker.config.example.json', 'docs/assets/favicon.ico'].map((name) => `app/${name}`),
  'app/node_modules/better-sqlite3/index.js',
];

/** Personal data, settings of the machine that built it, sources and tools. */
const FORBIDDEN =
  /(?:^|\/)(?:checker\.config\.json|\.env(?:\.[^/]*)?|\.DS_Store|\._[^/]*|__MACOSX|\.npmrc|\.bin|login-qr[^/]*\.png)(?:\/|$)|\.(?:csv|xlsx?|db|sqlite3?|map|ts|mts|cts|log|pem|key|p12|pfx|crt|cer|ps1|psm1|vbs|bat|sh|lnk)$|(?:^|\/)id_(?:rsa|dsa|ecdsa|ed25519)[^/]*$|^(?:app\/)?(?:data|tests)\/|^app\/node_modules\/(?:vitest|typescript)\//i;

/** Everything beside the folders. The installation copies and deletes by these names (`PROGRAM` in release/windows/setup.ts). */
const TOP = [...LAUNCHERS, 'HUONG DAN.txt', 'LICENSE.txt', 'THIRD_PARTY_LICENSES.txt', 'runtime', 'app'];

/** Names that Windows keeps for devices, and characters it does not allow. */
const IMPOSSIBLE = /(?:^|\/)(?:con|prn|aux|nul|com\d|lpt\d)(?:\.[^/]*)?(?:\/|$)|[<>:"\\|?*\u0000-\u001f]|[. ](?:\/|$)/i;

/** Every file below `folder` with `/` between the parts, sorted. Links are not followed and not allowed. */
export function filesIn(folder) {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => {
      const path = relative(folder, join(entry.parentPath, entry.name)).split(sep).join('/');
      if (!entry.isFile()) throw new Error(`${path} is a link or something else that is no file`);
      return path;
    })
    .sort();
}

export async function sha256(file) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
}

/** Whether a file holds machine code of any system, judged by how it begins: the name could be anything. */
function isMachineCode(file) {
  const start = Buffer.alloc(8);
  const fd = openSync(file, 'r');
  try {
    readSync(fd, start, 0, 8, 0);
  } finally {
    closeSync(fd);
  }
  return (
    start.toString('latin1', 0, 2) === 'MZ' ||
    start.toString('latin1', 0, 4) === '\x7fELF' ||
    start.toString('latin1', 0, 7) === '!<arch>' ||
    ['feedface', 'feedfacf', 'cefaedfe', 'cffaedfe', 'cafebabe'].includes(start.toString('hex', 0, 4))
  );
}

// Each check returns what is wrong, one line each. `files` are those of `folder`, the root folder of the zip.

export function wrongContents(files) {
  return [
    ...REQUIRED.filter((name) => !files.includes(name)).map((name) => `missing: ${name}`),
    ...new Set(files.map((name) => name.split('/')[0]).filter((name) => !TOP.includes(name)).map((name) => `nobody would copy or delete it with the program: ${name}`)),
    ...files.filter((name) => FORBIDDEN.test(name)).map((name) => `does not belong into the zip: ${name}`),
  ];
}

export async function wrongMachineCode(folder, files) {
  const wrong = files
    .filter((name) => name !== 'runtime/node.exe' && (/\.(?:exe|dll|node|com|msi|scr|sys)$/i.test(name) || isMachineCode(join(folder, name))))
    .map((name) => `machine code besides node.exe: ${name}`);
  const hash = await sha256(join(folder, 'runtime', 'node.exe'));
  return hash === NODE.exeSha256 ? wrong : [...wrong, `runtime/node.exe is not the official one of Node.js ${NODE.version}: SHA-256 ${hash}`];
}

export const longestPath = (files) => files.reduce((longest, name) => (name.length > longest.length ? name : longest), '');

export function wrongNames(folder, files) {
  const longest = `${ROOT}/${longestPath(files)}`;
  const unique = new Set(files.map((name) => name.toLowerCase()));
  return [
    ...(longest.length > LONGEST_PATH ? [`a path of ${longest.length} characters, more than ${LONGEST_PATH}: ${longest}`] : []),
    ...(unique.size === files.length ? [] : ['two names that are the same for Windows']),
    ...files.filter((name) => IMPOSSIBLE.test(name)).map((name) => `not a name for Windows: ${name}`),
    // Other letters come out wrong where the zip is opened with an old program, and in what a script prints.
    ...files.filter((name) => /[^\u0020-\u007e]/.test(name)).map((name) => `not plain ASCII: ${name}`),
    ...files.filter((name) => /\.cmd$|^[^/]*\.txt$/i.test(name)).flatMap((name) => wrongText(name, readFileSync(join(folder, name), 'utf8'))),
  ];
}

function wrongText(name, text) {
  return [
    ...(/(?<!\r)\n/.test(text) ? [`line endings that are not those of Windows: ${name}`] : []),
    // `call` reads % and ^ of its arguments twice, and %~dp0 is right only in a subroutine: both go wrong in some folders.
    ...(name.endsWith('.cmd') && /^\s*call +"?[^:\s]/im.test(text) ? [`a script that calls something by a path: ${name}`] : []),
    // cmd fills in variables even here, and an `&` in the folder then ends the comment.
    ...(name.endsWith('.cmd') && /^\s*rem .*%/im.test(text) ? [`a script with a % in a comment: ${name}`] : []),
    ...(name.endsWith('.cmd') && /^(?!rem |set "PAC_HERE=%~dp0"\r?$).*%~(?:d|p|f|dp|dpn|dpnx)0/im.test(text) ? [`a script that uses %~dp0 outside of :here: ${name}`] : []),
    ...(name.endsWith('.cmd') && /[^\r\n\t\u0020-\u007e]/.test(text) ? [`a script with letters that the console may show wrong: ${name}`] : []),
  ];
}
