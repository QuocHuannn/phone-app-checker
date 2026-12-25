import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vitest';
import { homeEnv } from '../helpers/home-env.ts';

/**
 * Vitest setupFile (every test file): HOME (on Windows USERPROFILE and the AppData folders too) points at a throwaway directory, so anything that resolves
 * the user's home from the environment (lifecycle registrations, default app home, child processes that
 * inherit process.env) stays out of the real `~/Library/Application Support`. PHONE_APP_CHECKER_HOME
 * would override the home, so it is cleared. Tests that need their own HOME set and restore it themselves.
 */
const isolatedHome = mkdtempSync(join(tmpdir(), 'pac-test-home-'));
Object.assign(process.env, homeEnv(isolatedHome));
delete process.env.PHONE_APP_CHECKER_HOME;

afterAll(() => {
  rmSync(isolatedHome, { recursive: true, force: true });
});
