import { replaceFile, writeAll } from './replace-file.ts';

/** Replace `file` with `text`: see `replaceFile`. The directory must already exist and be validated by the caller. */
export function writePrivateFileAtomic(file: string, text: string): void {
  replaceFile(file, (fd) => writeAll(fd, Buffer.from(text)));
}
