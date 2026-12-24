import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writePrivateFileAtomic } from '../src/private-file.ts';
import { isOpenInSpreadsheet, replaceFile, writeAll } from '../src/replace-file.ts';

/* Another program holding the file open, the way Windows reports it: the rename onto the target is refused. */
const faults = vi.hoisted(() => ({ refuse: undefined as undefined | ((to: string) => string | undefined), renames: 0 }));
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return {
    ...actual,
    renameSync: (from: string, to: string) => {
      faults.renames += 1;
      const code = faults.refuse?.(to);
      if (code !== undefined) throw Object.assign(new Error(`${code}: rename`), { code });
      actual.renameSync(from, to);
    },
  };
});

let dir: string;
let dest: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pac-replace-'));
  dest = join(dir, 'result.xlsx');
  faults.refuse = undefined;
  faults.renames = 0;
  // The pauses between attempts are real waiting; the attempts are what counts here.
  vi.spyOn(Atomics, 'wait').mockReturnValue('timed-out');
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

const text = (content: string) => (fd: number) => writeAll(fd, Buffer.from(content));
const sibling = () => join(dir, 'result-2.xlsx');

describe('replacing a file another program may have open', () => {
  it('tries again when the file is only locked for a moment', () => {
    writeFileSync(dest, 'old');
    let left = 3;
    faults.refuse = () => (left-- > 0 ? 'EBUSY' : undefined);
    expect(replaceFile(dest, text('new'), sibling)).toBe(dest);
    expect(readFileSync(dest, 'utf8')).toBe('new');
    expect(readdirSync(dir)).toEqual(['result.xlsx']);
  });

  it.each(['EPERM', 'EACCES', 'EBUSY'])('puts the finished file beside one that stays locked (%s), and leaves that one alone', (code) => {
    writeFileSync(dest, 'old');
    faults.refuse = (to) => (to === dest ? code : undefined);
    expect(replaceFile(dest, text('new'), sibling)).toBe(sibling());
    expect(readFileSync(dest, 'utf8')).toBe('old');
    expect(readFileSync(sibling(), 'utf8')).toBe('new');
    expect(readdirSync(dir).sort()).toEqual(['result-2.xlsx', 'result.xlsx']);
  });

  it.each(['~$result.xlsx', '.~lock.result.xlsx#'])('does not touch a file while %s says it is open, although the system would allow it', (marker) => {
    writeFileSync(dest, 'old');
    writeFileSync(join(dir, marker), '');
    expect(isOpenInSpreadsheet(dest)).toBe(true);
    expect(replaceFile(dest, text('new'), sibling)).toBe(sibling());
    expect(readFileSync(dest, 'utf8')).toBe('old');
  });

  it('any other failure is thrown at once and leaves nothing behind', () => {
    writeFileSync(dest, 'old');
    faults.refuse = () => 'EXDEV';
    expect(() => replaceFile(dest, text('new'), sibling)).toThrow('EXDEV');
    expect(faults.renames).toBe(1);
    expect(readdirSync(dir)).toEqual(['result.xlsx']);
  });

  it('a private file has no other name to go to: it keeps its old content and the caller hears why', () => {
    const file = join(dir, 'runs.json');
    writeFileSync(file, 'old');
    faults.refuse = () => 'EPERM';
    expect(() => writePrivateFileAtomic(file, 'new')).toThrow('EPERM');
    expect(readFileSync(file, 'utf8')).toBe('old');
    expect(readdirSync(dir)).toEqual(['runs.json']);
  });
});
