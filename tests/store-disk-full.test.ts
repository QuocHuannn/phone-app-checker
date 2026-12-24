import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Store } from '../src/store.ts';

/** What the disk says about its free space; undefined = it cannot say. */
let free: number | undefined;
vi.mock('node:fs', async (original) => ({
  ...(await original<typeof import('node:fs')>()),
  statfsSync: () => {
    if (free === undefined) throw new Error('no such call here');
    return { bavail: free / 4096, bsize: 4096 };
  },
}));

const dirs: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** The message of an open that fails with this SQLite code. */
function failure(errcode: number): string {
  const dir = mkdtempSync(join(tmpdir(), 'checker-full-'));
  dirs.push(dir);
  vi.spyOn(DatabaseSync.prototype, 'exec').mockImplementation(() => {
    throw Object.assign(new Error('low-level reason'), { code: 'ERR_SQLITE_ERROR', errcode });
  });
  try {
    Store.open(dir).close();
  } catch (error) {
    return (error as Error).message;
  }
  return '';
}

describe('a full disk that SQLite reports as something else', () => {
  // The WAL index cannot be created on a full disk; which code that gives depends on the file system.
  it.each([[4874], [4618], [14]])('code %i is called a full disk when no space is left', (code) => {
    free = 8192;
    expect(failure(code)).toMatch(/disk is full.*intact.*free some space/);
  });

  it.each([[4874], [4618], [14]])('code %i is an access problem when there is space, or nobody knows', (code) => {
    for (free of [10 ** 9, undefined]) {
      expect(failure(code)).toMatch(/cannot be read or written here.*intact.*not full/);
    }
  });

  it('leaves the other codes alone', () => {
    free = 0;
    expect(failure(5)).toMatch(/Another program is using it/);
    expect(failure(8)).toMatch(/cannot be read or written here/);
    expect(failure(26)).toMatch(/damaged/);
  });
});
