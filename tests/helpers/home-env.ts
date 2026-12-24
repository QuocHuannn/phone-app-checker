import { join } from 'node:path';

/** The environment variables that make `dir` the home of a process: `HOME`, and on Windows what is used there instead. */
export function homeEnv(dir: string): Record<string, string> {
  if (process.platform !== 'win32') return { HOME: dir };
  return { HOME: dir, USERPROFILE: dir, LOCALAPPDATA: join(dir, 'AppData', 'Local'), APPDATA: join(dir, 'AppData', 'Roaming') };
}
