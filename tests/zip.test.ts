import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { storedZip, ZipError, ZipReader, ZipWriter } from '../src/zip.ts';
import { Prng } from './helpers/prng.ts';

let dir: string;
let path: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pac-zip-'));
  path = join(dir, 'a.zip');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function withZip<T>(use: (zip: ZipReader) => T, file = path): T {
  const fd = openSync(file, 'r');
  try {
    return use(new ZipReader(fd, statSync(file).size));
  } finally {
    closeSync(fd);
  }
}
const readAll = (name: string) => withZip((zip) => {
  const entry = zip.entry(name);
  return entry === undefined ? undefined : zip.read(entry).toString('utf8');
});
function write(files: Record<string, Iterable<string>>): void {
  const fd = openSync(path, 'w');
  try {
    const zip = new ZipWriter(fd);
    for (const [name, content] of Object.entries(files)) zip.add(name, content);
    zip.finish();
  } finally {
    closeSync(fd);
  }
}

describe('zip archives', () => {
  it('come back as written: empty, small, Vietnamese, and larger than one piece', () => {
    const large = Array.from({ length: 40_000 }, (_, n) => `dòng ${n}: số điện thoại\n`);
    write({ empty: [], 'thư mục/tên.xml': ['Chị ', 'Lan'], large });
    expect(readAll('empty')).toBe('');
    expect(readAll('thư mục/tên.xml')).toBe('Chị Lan');
    expect(readAll('large')).toBe(large.join(''));
    expect(readAll('missing')).toBeUndefined();
  });

  it('finds a file whose name another program wrote with backslashes or other letters', () => {
    writeFileSync(path, storedZip([['XL\\SharedStrings.xml', Buffer.from('x')]]));
    expect(readAll('xl/sharedStrings.xml')).toBe('x');
  });

  it('is read behind a comment that contains the mark of the directory', () => {
    const zip = storedZip([['a', Buffer.from('content')]]);
    const comment = Buffer.concat([Buffer.from([0x50, 0x4b, 5, 6]), Buffer.alloc(30, 1)]);
    zip.writeUInt16LE(comment.length, zip.length - 2);
    writeFileSync(path, Buffer.concat([zip, comment]));
    expect(readAll('a')).toBe('content');
  });

  it('refuses a file that unpacks to more than the directory says, without unpacking it', () => {
    const bomb = deflateRawSync(Buffer.alloc(50 * 1024 * 1024));
    const zip = storedZip([['a', bomb]]);
    const directory = zip.length - 22 - 47;
    // Deflated, and 100 bytes long: a lie.
    zip.writeUInt16LE(8, directory + 10);
    zip.writeUInt32LE(100, directory + 24);
    writeFileSync(path, zip);
    expect(() => readAll('a')).toThrow(ZipError);
  });

  it('refuses changed content, an encrypted file and an unknown way of packing', () => {
    const good = storedZip([['a', Buffer.from('content')]]);
    const directory = good.length - 22 - 47;
    const changes: ((zip: Buffer) => void)[] = [(zip) => zip.write('X', 31), (zip) => zip.writeUInt16LE(1, directory + 8), (zip) => zip.writeUInt16LE(14, directory + 10)];
    for (const change of changes) {
      const zip = Buffer.from(good);
      change(zip);
      writeFileSync(path, zip);
      expect(() => readAll('a')).toThrow(ZipError);
    }
  });

  it('damaged archives give an error or the right content, never anything else', () => {
    const files: [string, Buffer][] = [['one', Buffer.from('1'.repeat(300))], ['two', Buffer.from('nội dung')]];
    write({ one: ['1'.repeat(300)], two: ['nội dung'] });
    const originals = [readFileSync(path), storedZip(files)];
    let errors = 0;
    for (let seed = 0; seed < 1200; seed += 1) {
      const random = new Prng(seed);
      let zip = Buffer.from(random.pick(originals));
      if (random.chance(0.3)) zip = zip.subarray(0, random.int(zip.length));
      else for (let n = random.range(1, 8); n > 0; n -= 1) zip[random.int(zip.length)] = random.int(256);
      writeFileSync(path, zip);
      try {
        for (const [name, content] of files) {
          const read = readAll(name);
          if (read !== undefined) expect(read, `seed ${seed}`).toBe(content.toString('utf8'));
        }
      } catch (error) {
        if (!(error instanceof ZipError)) throw new Error(`seed ${seed}`, { cause: error });
        errors += 1;
      }
    }
    expect(errors).toBeGreaterThan(400);
  });
});
