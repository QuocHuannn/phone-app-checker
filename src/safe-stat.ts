import { statSync, type Stats } from 'node:fs';

/**
 * `stat` for a path a person typed, pasted or used last week: `undefined` for whatever cannot be looked at.
 * `throwIfNoEntry: false` alone still throws for a name that is too long, a folder without permission and a link loop.
 */
export function safeStat(path: string): Stats | undefined {
  try {
    return statSync(path, { throwIfNoEntry: false });
  } catch {
    return undefined;
  }
}
