// What "Phone App Checker.cmd" starts: the program, in a window that is large enough for a login QR code (68 x 39).
// The console asks for its size itself: `mode con` changes only the text behind the window of Windows Terminal.
// A console that does not know this sequence ignores it.
const { stdout } = process;
if (process.argv.length === 2 && stdout.isTTY && (stdout.rows < 40 || stdout.columns < 100)) {
  stdout.write(`\u001b[8;40;${Math.max(100, stdout.columns)}t`);
}
await import('../../bin/phone-app-checker.js');
