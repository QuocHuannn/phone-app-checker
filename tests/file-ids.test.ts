import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync, type BigIntStats, type Stats } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { assertSafeAppRoot } from '../src/paths.ts';
import { ancestorInodeKeys } from '../src/report.ts';
import { useHome } from './helpers/home-env.ts';

/** Numbers as Windows gives them. Rounded to what a double holds, both are 2^53. */
const IDS: Record<string, bigint> = { Documents: 2n ** 53n, 'phone-checks': 2n ** 53n + 1n };

vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>();
  const statSync = (path: string, options?: { bigint?: boolean }): Stats | BigIntStats | undefined => {
    const stat = real.statSync(path, options);
    const id = IDS[basename(path)];
    return stat === undefined || id === undefined ? stat : Object.assign(stat, { ino: options?.bigint === true ? id : Number(id) });
  };
  return { ...real, statSync };
});

let home: string;
let restoreHome: () => void;
beforeEach(() => {
  home = realpathSync.native(mkdtempSync(join(tmpdir(), 'pac-ids-')));
  for (const name of Object.keys(IDS)) mkdirSync(join(home, name));
  restoreHome = useHome(home);
});
afterEach(() => {
  restoreHome();
  rmSync(home, { recursive: true, force: true });
});

it('two folders whose numbers differ only beyond 2^53 are two folders', () => {
  expect(() => assertSafeAppRoot(join(home, 'Documents'), 'data directory')).toThrow(/Documents folder/);
  expect(() => assertSafeAppRoot(join(home, 'phone-checks'), 'data directory')).not.toThrow();
  writeFileSync(join(home, 'phone-checks', 'a'), '');
  const own = ancestorInodeKeys(join(home, 'phone-checks'));
  expect([...ancestorInodeKeys(join(home, 'Documents'))].filter((key) => !own.has(key))).toHaveLength(1);
});
