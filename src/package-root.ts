import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installTreeRoot } from './paths.ts';
import { IS_WINDOWS } from './platform.ts';

/**
 * Directory that holds the package files (`package.json`, `checker.config.example.json`,
 * `BUILD-INFO.json`). A source checkout keeps this module in `src/` (parent is the root);
 * `npm run build` emits it to `build/js/src/` (root is `build/js`) and the release bundle
 * stages it in `app/src/` (root is `app`). Walk up to the nearest package.json named
 * `phone-app-checker` so all three layouts resolve.
 */
const findPackageRoot = (): string => {
  let dir = fileURLToPath(new URL('.', import.meta.url));
  for (;;) {
    const file = join(dir, 'package.json');
    if (existsSync(file)) {
      try {
        const pkg: unknown = JSON.parse(readFileSync(file, 'utf8'));
        if (typeof pkg === 'object' && pkg !== null && 'name' in pkg && pkg.name === 'phone-app-checker') return dir;
      } catch {
        // Unreadable or malformed package.json: keep walking up.
      }
    }
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`no phone-app-checker package.json found above ${fileURLToPath(import.meta.url)}`);
    dir = parent;
  }
};
let packageRootDir: string | undefined;
export const packageRoot = (name: string): string => join((packageRootDir ??= findPackageRoot()), name);

/** Only a build of a release writes this file. */
const isReleased = (): boolean => existsSync(packageRoot('BUILD-INFO.json'));

/** Whether this is the program out of the Windows zip, which its launcher always tells where the data is. */
export const isWindowsRelease = (): boolean => IS_WINDOWS && isReleased();

/**
 * Folders that belong to the program and are emptied by an update, by uninstalling, or by the user who throws an extracted
 * archive away: where it gets installed and, for a release, where it runs. No file of the user is safe there.
 */
export function programFolders(): string[] {
  return [installTreeRoot(), ...(isReleased() ? [dirname(dirname(packageRoot('package.json')))] : [])];
}
