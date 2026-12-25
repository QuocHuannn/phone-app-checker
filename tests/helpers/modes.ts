import { statSync } from 'node:fs';
import { expect } from 'vitest';

/** `path` exists with exactly these permissions. Windows has none (every file reads as 666): there it only has to exist. */
export function expectMode(path: string, mode: number, message?: string): void {
  const stat = statSync(path);
  if (process.platform !== 'win32') expect(stat.mode & 0o777, message).toBe(mode);
}

/** Nobody but the owner may use `path`. On Windows it only has to exist: privacy comes from the folder. */
export function expectPrivate(path: string): void {
  const stat = statSync(path);
  if (process.platform !== 'win32') expect(stat.mode & 0o077).toBe(0);
}
