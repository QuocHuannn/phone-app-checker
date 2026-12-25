import { readSync, writeSync } from 'node:fs';
import { constants, crc32, deflateRawSync, inflateRawSync } from 'node:zlib';
import { writeAll } from './replace-file.ts';

/** The bytes are not a zip archive this program can read: cut off, damaged, encrypted or packed in an unusual way. */
export class ZipError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'ZipError';
  }
}

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_RECORD = 0x06054b50;
const END_RECORD_64 = 0x06064b50;
const END_LOCATOR_64 = 0x07064b50;
const LOCAL_SIZE = 30;
const CENTRAL_SIZE = 46;
const END_SIZE = 22;
const MAX_COMMENT = 0xffff;
const MAX_32 = 0xffffffff;
/** Names of all files together; a workbook with thousands of pictures stays far below. */
const MAX_DIRECTORY = 32 * 1024 * 1024;
const STORED = 0;
const DEFLATED = 8;
const FLAG_ENCRYPTED = 1;
const FLAG_UTF8 = 1 << 11;

export interface ZipEntry {
  /** As written, with forward slashes. */
  name: string;
  /** Unpacked size according to the directory; `read` refuses a file that turns out to be any other size. */
  size: number;
  packedSize: number;
  method: number;
  flags: number;
  crc: number;
  offset: number;
}

/** Some writers use backslashes or other letter case than the paths inside the workbook do. */
const entryKey = (name: string): string => name.replaceAll('\\', '/').replace(/^\/+/, '').toLowerCase();

/** Reads the files of a zip archive one by one from an open file; nothing is unpacked before it is asked for. */
export class ZipReader {
  private readonly fd: number;
  private readonly fileSize: number;
  private readonly entries = new Map<string, ZipEntry>();
  private readonly listed: ZipEntry[] = [];

  constructor(fd: number, fileSize: number) {
    this.fd = fd;
    this.fileSize = fileSize;
    this.readDirectory();
  }

  entry(name: string): ZipEntry | undefined {
    return this.entries.get(entryKey(name));
  }

  /** Every file in the archive, also one that another file of the same name hides from `entry`. */
  all(): readonly ZipEntry[] {
    return this.listed;
  }

  /** The unpacked content, checked against the size and checksum in the directory. The caller has judged `entry.size` first. */
  read(entry: ZipEntry): Buffer {
    if ((entry.flags & FLAG_ENCRYPTED) !== 0) throw new ZipError(`${entry.name} is encrypted`);
    const header = this.bytes(entry.offset, LOCAL_SIZE);
    if (header.readUInt32LE(0) !== LOCAL_HEADER) throw new ZipError(`${entry.name} has no header`);
    const start = entry.offset + LOCAL_SIZE + header.readUInt16LE(26) + header.readUInt16LE(28);
    const packed = this.bytes(start, entry.packedSize);
    let content: Buffer;
    if (entry.method === STORED) content = packed;
    else if (entry.method === DEFLATED) {
      try {
        // One piece of the right size: joining many small ones would need twice the memory for a large sheet.
        content = inflateRawSync(packed, { maxOutputLength: Math.max(1, entry.size), chunkSize: Math.max(64, entry.size) });
      } catch (error) {
        throw new ZipError(`${entry.name} cannot be unpacked`, { cause: error });
      }
    } else throw new ZipError(`${entry.name} is packed with method ${entry.method}`);
    if (content.length !== entry.size || crc32(content) !== entry.crc) throw new ZipError(`${entry.name} is damaged`);
    return content;
  }

  private bytes(position: number, length: number): Buffer {
    if (position < 0 || length < 0 || position + length > this.fileSize) throw new ZipError('the file is cut off');
    const buffer = Buffer.allocUnsafe(length);
    for (let filled = 0; filled < length; ) {
      const read = readSync(this.fd, buffer, filled, length - filled, position + filled);
      if (read === 0) throw new ZipError('the file is cut off');
      filled += read;
    }
    return buffer;
  }

  private readDirectory(): void {
    const { count, size, offset } = this.findDirectory();
    if (size > MAX_DIRECTORY) throw new ZipError('the list of files is too long');
    const directory = this.bytes(offset, size);
    let at = 0;
    for (let n = 0; n < count; n += 1) {
      if (at + CENTRAL_SIZE > size || directory.readUInt32LE(at) !== CENTRAL_HEADER) throw new ZipError('the list of files is damaged');
      const nameEnd = at + CENTRAL_SIZE + directory.readUInt16LE(at + 28);
      const extraEnd = nameEnd + directory.readUInt16LE(at + 30);
      const next = extraEnd + directory.readUInt16LE(at + 32);
      if (next > size) throw new ZipError('the list of files is damaged');
      const entry: ZipEntry = {
        name: directory.toString('utf8', at + CENTRAL_SIZE, nameEnd).replaceAll('\\', '/'),
        flags: directory.readUInt16LE(at + 8),
        method: directory.readUInt16LE(at + 10),
        crc: directory.readUInt32LE(at + 16),
        packedSize: directory.readUInt32LE(at + 20),
        size: directory.readUInt32LE(at + 24),
        offset: directory.readUInt32LE(at + 42),
      };
      readLargeSizes(entry, directory.subarray(nameEnd, extraEnd));
      this.entries.set(entryKey(entry.name), entry);
      this.listed.push(entry);
      at = next;
    }
  }

  private findDirectory(): { count: number; size: number; offset: number } {
    const tailSize = Math.min(this.fileSize, END_SIZE + MAX_COMMENT);
    const tailStart = this.fileSize - tailSize;
    const tail = this.bytes(tailStart, tailSize);
    for (let at = tailSize - END_SIZE; at >= 0; at -= 1) {
      // The record ends with a comment of a stated length: the same four bytes inside such a comment do not count.
      if (tail.readUInt32LE(at) !== END_RECORD || at + END_SIZE + tail.readUInt16LE(at + 20) > tailSize) continue;
      const found = { count: tail.readUInt16LE(at + 10), size: tail.readUInt32LE(at + 12), offset: tail.readUInt32LE(at + 16) };
      if (found.count !== 0xffff && found.size !== MAX_32 && found.offset !== MAX_32) return found;
      const locator = this.bytes(tailStart + at - 20, 20);
      if (locator.readUInt32LE(0) !== END_LOCATOR_64) return found;
      const record = this.bytes(readLarge(locator, 8), 56);
      if (record.readUInt32LE(0) !== END_RECORD_64) throw new ZipError('the list of files is damaged');
      return { count: readLarge(record, 32), size: readLarge(record, 40), offset: readLarge(record, 48) };
    }
    throw new ZipError('there is no list of files');
  }
}

/** A 64-bit number; anything a file cannot really hold is out of range for `bytes` anyway. */
function readLarge(buffer: Buffer, at: number): number {
  return Number(buffer.readBigUInt64LE(at));
}

/** Zip64: the values that do not fit in 32 bits stand in an extra field, in this order, and only those. Some writers always use it. */
function readLargeSizes(entry: ZipEntry, extra: Buffer): void {
  for (let at = 0; at + 4 <= extra.length; ) {
    const id = extra.readUInt16LE(at);
    const end = at + 4 + extra.readUInt16LE(at + 2);
    if (end > extra.length) return;
    if (id === 1) {
      let value = at + 4;
      for (const field of ['size', 'packedSize', 'offset'] as const) {
        if (entry[field] !== MAX_32 || value + 8 > end) continue;
        entry[field] = readLarge(extra, value);
        value += 8;
      }
      return;
    }
    at = end;
  }
}

interface WrittenEntry {
  name: Buffer;
  method: number;
  crc: number;
  packedSize: number;
  size: number;
  offset: number;
}

/** 1 January 1980, the first day a zip can name: the same content always gives the same bytes. */
const DOS_DATE = 0x0021;

function localHeader(entry: WrittenEntry): Buffer {
  const header = Buffer.alloc(LOCAL_SIZE);
  header.writeUInt32LE(LOCAL_HEADER, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(FLAG_UTF8, 6);
  header.writeUInt16LE(entry.method, 8);
  header.writeUInt16LE(DOS_DATE, 12);
  header.writeUInt32LE(entry.crc, 14);
  header.writeUInt32LE(entry.packedSize, 18);
  header.writeUInt32LE(entry.size, 22);
  header.writeUInt16LE(entry.name.length, 26);
  return Buffer.concat([header, entry.name]);
}

function directoryOf(entries: readonly WrittenEntry[], offset: number): Buffer {
  const parts: Buffer[] = [];
  let size = 0;
  for (const entry of entries) {
    const header = Buffer.alloc(CENTRAL_SIZE);
    header.writeUInt32LE(CENTRAL_HEADER, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(FLAG_UTF8, 8);
    header.writeUInt16LE(entry.method, 10);
    header.writeUInt16LE(DOS_DATE, 14);
    header.writeUInt32LE(entry.crc, 16);
    header.writeUInt32LE(entry.packedSize, 20);
    header.writeUInt32LE(entry.size, 24);
    header.writeUInt16LE(entry.name.length, 28);
    header.writeUInt32LE(entry.offset, 42);
    parts.push(header, entry.name);
    size += header.length + entry.name.length;
  }
  const end = Buffer.alloc(END_SIZE);
  end.writeUInt32LE(END_RECORD, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, end]);
}

/** Text is packed in pieces of about this many characters, so a large sheet is never in memory as a whole. */
const CHUNK = 256 * 1024;

/** Writes a zip archive from the start of an empty file, one entry after the other. */
export class ZipWriter {
  private readonly fd: number;
  private readonly written: WrittenEntry[] = [];
  private position = 0;

  constructor(fd: number) {
    this.fd = fd;
  }

  add(name: string, content: Iterable<string>): void {
    const entry: WrittenEntry = { name: Buffer.from(name), method: DEFLATED, crc: 0, packedSize: 0, size: 0, offset: this.position };
    this.append(localHeader(entry));
    const flush = (text: string, last: boolean): void => {
      const data = Buffer.from(text);
      entry.crc = crc32(data, entry.crc);
      entry.size += data.length;
      // Pieces packed on their own join into one stream when all but the last end on a byte boundary without closing it.
      const packed = deflateRawSync(data, { finishFlush: last ? constants.Z_FINISH : constants.Z_SYNC_FLUSH });
      entry.packedSize += packed.length;
      this.append(packed);
    };
    let pending = '';
    for (const text of content) {
      pending += text;
      if (pending.length >= CHUNK) {
        flush(pending, false);
        pending = '';
      }
    }
    flush(pending, true);
    if (entry.size > MAX_32 || this.position > MAX_32) throw new RangeError('the workbook would be larger than 4 GB');
    // Now that the checksum and sizes are known, they go into the header that is already there.
    const header = localHeader(entry);
    writeSync(this.fd, header, 14, 12, entry.offset + 14);
    this.written.push(entry);
  }

  finish(): void {
    this.append(directoryOf(this.written, this.position));
  }

  private append(data: Buffer): void {
    writeAll(this.fd, data);
    this.position += data.length;
  }
}

/** An archive in memory with its files not packed, for a library that only takes archives. */
export function storedZip(files: readonly (readonly [name: string, content: Buffer])[]): Buffer {
  const entries: WrittenEntry[] = [];
  const parts: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of files) {
    const entry: WrittenEntry = { name: Buffer.from(name), method: STORED, crc: crc32(content), packedSize: content.length, size: content.length, offset };
    const header = localHeader(entry);
    entries.push(entry);
    parts.push(header, content);
    offset += header.length + content.length;
  }
  return Buffer.concat([...parts, directoryOf(entries, offset)]);
}
