import { execFileSync } from 'node:child_process';
import { chmodSync, statSync } from 'node:fs';
import { windowsProgram } from '../../src/platform.ts';

/** Everyone, by security ID: Windows translates the name. */
const EVERYONE = '*S-1-1-0';

function icacls(path: string, ...change: string[]): void {
  execFileSync(windowsProgram('System32', 'icacls.exe'), [path, ...change], { stdio: 'ignore', windowsHide: true });
}

/**
 * Take a right away from everybody, this user included, until `allow`: `reading` (and entering a folder), or `changes` to
 * a file or to what a folder holds. Not even an administrator of Windows gets past it; root of macOS and Linux does.
 */
export function deny(path: string, what: 'reading' | 'changes'): void {
  const folder = statSync(path).isDirectory();
  if (process.platform !== 'win32') chmodSync(path, what === 'reading' ? 0o000 : folder ? 0o500 : 0o400);
  else if (what === 'reading') icacls(path, '/deny', `${EVERYONE}:${folder ? '(OI)(CI)' : ''}(RD,RA,REA,X)`);
  else if (folder) icacls(path, '/deny', `${EVERYONE}:(CI)(WD,AD,DC)`, `${EVERYONE}:(OI)(CI)(IO)(DE)`);
  else icacls(path, '/deny', `${EVERYONE}:(WD,AD)`);
}

/** Give back what `deny` took. */
export function allow(path: string): void {
  if (process.platform === 'win32') icacls(path, '/remove:d', EVERYONE);
  else chmodSync(path, statSync(path).isDirectory() ? 0o700 : 0o600);
}

/** How the system says that a file or folder may not be used. */
export const DENIED = process.platform === 'win32' ? 'EPERM' : 'EACCES';
