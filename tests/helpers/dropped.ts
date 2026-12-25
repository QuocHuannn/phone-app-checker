/** What a terminal types when the file `path` is dropped on it. */
export function dropped(path: string): string {
  if (process.platform === 'win32') return path.includes(' ') ? `"${path}"` : path;
  return `${path.replace(/[ ()]/g, (char) => `\\${char}`)} `;
}
