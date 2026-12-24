// Child process for tests/xlsx.test.ts: writes and reads a large workbook and prints the memory it took, in MB.
//   argv: <folder>
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPhoneFile } from '../../src/input.ts';
import { writeTestWorkbook } from '../helpers/workbook.ts';

const [folder, step] = process.argv.slice(2);
if (folder === undefined) throw new Error('usage: large-workbook <folder>');
const path = join(folder, 'large.xlsx');
const row = (n: number) => [`Nguyễn Văn ${n}`, `09${String(n % 95_000).padStart(8, '0')}`, `user${n}@example.com`, 'trùng & số', new Date(Date.UTC(2026, 0, 1 + (n % 300))), n * 1.5, n, `${n} Đường Lê Lợi, Quận 1`, `Nhóm ${n % 7}`, n % 2 === 0];
if (step === 'write') {
  const titles = ['Tên', 'SĐT', 'Email', 'Ghi chú', 'Ngày', 'Số tiền', 'Mã', 'Địa chỉ', 'Nhóm', 'OK'];
  writeTestWorkbook(path, [{ name: 'Dữ liệu', rows: [titles, ...Array.from({ length: 100_000 }, (_, n) => row(n))] }]);
} else {
  // In a process of its own, so that writing does not count.
  const written = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', fileURLToPath(import.meta.url), folder, 'write'], { stdio: 'inherit' });
  if (written.status !== 0) process.exit(1);
  // Counted right after a garbage collection, so the numbers are what is really held and the same in every run.
  // One collection is not enough: it can finish a marking that began while a buffer was still in use, and count that buffer as held.
  const used = () => {
    for (let n = 0; n < 5; n += 1) globalThis.gc?.();
    return process.memoryUsage();
  };
  // The heap limit does not cover buffers and long texts. Most of them are alive when the library turns the sheet into text.
  let buffers = 0;
  const { decode } = TextDecoder.prototype;
  TextDecoder.prototype.decode = function (...args) {
    const text = decode.apply(this, args);
    if (text.length > 1e6) buffers = Math.max(buffers, used().external / 1e6);
    return text;
  };
  const before = used();
  const input = await readPhoneFile(path, { defaultRegion: 'VN', table: true });
  // Memory of buffers and long texts is only given back after a turn of the event loop.
  await new Promise((resolve) => setImmediate(resolve));
  const after = used();
  const kept = (after.heapUsed + after.external - before.heapUsed - before.external) / 1e6;
  const same = input.table?.rows.slice(1).every((cells, n) => JSON.stringify(cells) === JSON.stringify(row(n)));
  console.log(JSON.stringify({ rows: input.rows, same, kept, buffers }));
}
