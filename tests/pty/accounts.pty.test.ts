import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { translate, translator } from '../../src/i18n/index.ts';
import { localDay, Store, type AccountState } from '../../src/store.ts';
import type { App } from '../../src/types.ts';
import { displayWidth } from '../../src/ui.ts';
import { homeEnv } from '../helpers/home-env.ts';
import { offlineProgram, openTerminal, systemPty, type Terminal } from '../helpers/pty.ts';

let dir: string;
let data: string;
let terminal: Terminal | undefined;

function logIn(app: App, name: string, state: Partial<AccountState>): void {
  mkdirSync(join(data, 'sessions', app, name), { recursive: true });
  const store = Store.open(data);
  store.saveAccount({ ...store.getAccount(app, name), day: localDay(Date.now()), ...state });
  store.close();
}

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'pac-pty-accounts-')));
  data = join(dir, 'app', 'data');
  terminal = undefined;
  mkdirSync(data, { recursive: true });
  writeFileSync(join(dir, 'app', 'checker.config.json'), JSON.stringify({ configVersion: 3, dataDir: 'data' }));
  logIn('whatsapp', 'wa1', { usedToday: 20 });
  logIn('zalo', 'zalo1', { usedToday: 10, disabledReason: translate('en', 'zaloErrSession', { account: 'zalo1', reason: 'E401' }) });
});
afterEach(async () => {
  terminal?.close();
  await terminal?.exited;
  rmSync(dir, { recursive: true, force: true });
});

const vi = translator('vi');

const start = (columns: number, rows: number): Terminal =>
  (terminal = openTerminal({
    ...offlineProgram('menu-child.ts', ['--lang', 'vi']),
    env: { ...homeEnv(dir), PATH: process.env.PATH ?? '', TERM: 'xterm-256color', PHONE_APP_CHECKER_HOME: join(dir, 'app'), NETWORK_LOG: join(dir, 'network.log') },
    cwd: dir,
    columns,
    rows,
  }));

const accountsOf = (app: App): string[] => readdirSync(join(data, 'sessions', app));

describe.skipIf(!systemPty.available())('accounts and login in a real terminal, Vietnamese', () => {
  it('80x24: adds a WhatsApp account, then removes the Zalo account that was logged out', async () => {
    const { play, exited, said, screen } = start(80, 24);
    await play([
      { see: vi('menuAccounts'), type: '3' },
      // The account that needs somebody is highlighted.
      { see: '❯ zalo zalo1 10/30 ✖ đã bị đăng xuất', type: 'n' },
      { see: vi('loginPickApp'), type: '2' },
      { see: 'Tên tài khoản (Enter = wa2', press: 'enter' },
      { see: '❯ 1 Liên kết bằng số điện thoại', press: 'enter' },
      { see: 'có mã quốc gia', type: '0901234567', press: 'enter' },
      { see: 'Đã đăng nhập tài khoản "wa2" của whatsapp', type: '0' },
      { see: 'wa2 0/300 ✔ sẵn sàng', type: 'x' },
      { see: '❯ Không, giữ lại', press: 'down' },
      { see: '❯ Có, gỡ tài khoản này', press: 'enter' },
      { see: 'Zalo > Cá nhân > Cài đặt > Tài khoản và bảo mật', type: '0' },
      { see: '❯ whatsapp wa1 20/300 ✔ sẵn sàng' },
    ]);
    for (const row of screen()) expect(displayWidth(row)).toBeLessThanOrEqual(80);
    await play([{ see: vi('acctAdd'), press: 'esc' }, { see: vi('menuCheck'), type: '0' }, { see: vi('goodbye') }]);
    expect(await exited).toBe(0);
    expect(accountsOf('whatsapp').sort()).toEqual(['wa1', 'wa2']);
    expect(accountsOf('zalo')).toEqual([]);
    expect(said()).not.toMatch(/undefined|Error/);
    expect(existsSync(join(dir, 'network.log'))).toBe(false);
  });

  it('60x18: going back at every step changes nothing and leaves no half account', async () => {
    const { play, exited, screen } = start(60, 18);
    await play([
      { see: vi('menuAccounts'), type: '3' },
      { see: '❯ zalo', type: 'x' },
      { see: '❯ Không, giữ lại', press: 'enter' },
      { see: vi('acctAdd'), type: 'n' },
      { see: vi('loginPickApp'), type: '3' },
      { see: 'Tên tài khoản (Enter = zalo2', press: 'enter' },
      { see: 'Mã QR không vừa cửa sổ này' },
    ]);
    for (const row of screen()) expect(displayWidth(row)).toBeLessThanOrEqual(60);
    await play([
      { see: vi('acctQrRetry'), press: 'esc' },
      { see: vi('loginPickApp'), type: '3' },
      { see: 'Tên tài khoản (Enter = zalo2', press: 'esc' },
      { see: vi('loginPickApp'), press: 'esc' },
      { see: vi('acctAdd'), press: 'esc' },
      { see: vi('menuCheck'), type: '0' },
      { see: vi('goodbye') },
    ]);
    expect(await exited).toBe(0);
    expect(accountsOf('zalo')).toEqual(['zalo1']);
    expect(accountsOf('whatsapp')).toEqual(['wa1']);
  });
});
