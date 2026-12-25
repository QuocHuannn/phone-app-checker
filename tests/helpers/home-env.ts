import { join } from 'node:path';

/** The environment variables that make `dir` the home of a process: `HOME`, and on Windows what is used there instead. */
export function homeEnv(dir: string): Record<string, string> {
  if (process.platform !== 'win32') return { HOME: dir };
  return { HOME: dir, USERPROFILE: dir, LOCALAPPDATA: join(dir, 'AppData', 'Local'), APPDATA: join(dir, 'AppData', 'Roaming') };
}

/** Make `dir` the home of this process, until the function it returns is called. */
export function useHome(dir: string): () => void {
  const wanted = homeEnv(dir);
  const before = Object.keys(wanted).map((name) => [name, process.env[name]] as const);
  Object.assign(process.env, wanted);
  return () => {
    for (const [name, value] of before) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  };
}
