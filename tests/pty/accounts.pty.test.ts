import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { translate, translator } from '../../src/i18n/index.ts';
import { localDay, Store, type AccountState } from '../../src/store.ts';
import type { App } from '../../src/types.ts';
import { displayWidth } from '../../src/ui.ts';
import { homeEnv } from '../helpers/home-env.ts';
import { HOME, offlineProgram, openTerminal, systemPty, type Terminal } from '../helpers/pty.ts';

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

const start = (columns: number, rows: number, { program = 'menu-child.ts', args = ['--lang', 'vi'], env = {} }: { program?: string; args?: string[]; env?: Record<string, string> } = {}): Terminal =>
  (terminal = openTerminal({
    ...offlineProgram(program, args),
    env: { ...homeEnv(dir), PATH: process.env.PATH ?? '', TERM: 'xterm-256color', PHONE_APP_CHECKER_HOME: join(dir, 'app'), NETWORK_LOG: join(dir, 'network.log'), ...env },
    cwd: dir,
    columns,
    rows,
  }));

const accountsOf = (app: App): string[] => readdirSync(join(data, 'sessions', app));

describe.skipIf(!systemPty.available())('accounts and login in a real terminal, Vietnamese', () => {
  it('80x24: adds a WhatsApp account, then removes the Zalo account that was logged out', async () => {
    const { play, exited, said, screen } = start(80, 24);
    await play([
      { see: HOME, type: '3' },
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
    await play([{ see: vi('acctAdd'), press: 'esc' }, { see: HOME, type: '0' }, { see: vi('goodbye') }]);
    expect(await exited).toBe(0);
    expect(accountsOf('whatsapp').sort()).toEqual(['wa1', 'wa2']);
    expect(accountsOf('zalo')).toEqual([]);
    expect(said()).not.toMatch(/undefined|Error/);
    expect(existsSync(join(dir, 'network.log'))).toBe(false);
  });

  it('60x18: going back at every step changes nothing and leaves no half account', async () => {
    const { play, exited, screen } = start(60, 18);
    await play([
      { see: HOME, type: '3' },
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
      { see: HOME, type: '0' },
      { see: vi('goodbye') },
    ]);
    expect(await exited).toBe(0);
    expect(accountsOf('zalo')).toEqual(['zalo1']);
    expect(accountsOf('whatsapp')).toEqual(['wa1']);
  });
});

describe.skipIf(!systemPty.available())('leaving a login that waits, in a real terminal, Vietnamese', () => {
  const WAITS = { program: 'login-child.ts' };

  it('Esc, b and Ctrl+C lead from the QR code back to the menu, without an account and with a look at the phone', async () => {
    const { play, exited, screen } = start(100, 45, WAITS);
    await play([{ see: vi('menuAccounts'), type: '3' }, { see: vi('acctAdd'), type: 'n' }]);
    for (const leave of [{ press: 'esc' }, { type: 'b' }, { press: 'ctrl+c' }] as const) {
      await play([
        { see: vi('loginPickApp'), type: '3' },
        { see: 'Tên tài khoản (Enter = zalo2', press: 'enter' },
        { see: vi('spinWaitingLeave'), ...leave },
        { see: vi('loginCheckDevices', { app: 'Zalo' }) },
      ]);
      // The code is gone, so that nobody scans it now.
      expect(screen().join('\n')).not.toMatch(/[▀▄█]{3}|Đang chờ bạn quét mã/);
      expect(accountsOf('zalo')).toEqual(['zalo1']);
      await play([{ see: vi('acctUnlinkZalo'), type: '0' }]);
    }
    await play([
      { see: vi('loginPickApp'), press: 'esc' },
      { see: vi('acctAdd'), press: 'esc' },
      { see: vi('menuCheck'), type: '0' },
      { see: vi('goodbye') },
    ]);
    expect(await exited).toBe(0);
  });

  it('60x18: b leaves a pairing code, and the next login can start at once', async () => {
    const { play, exited, screen } = start(60, 18, WAITS);
    await play([
      { see: vi('menuAccounts'), type: '3' },
      { see: vi('acctAdd'), type: 'n' },
      { see: vi('loginPickApp'), type: '2' },
      { see: 'Tên tài khoản (Enter = wa2', press: 'enter' },
      { see: '❯ 1 Liên kết bằng số điện thoại', press: 'enter' },
      { see: 'có mã quốc gia', type: '0901234567', press: 'enter' },
      { see: 'ABCD-1234' },
    ]);
    expect(screen().join(' ').replace(/\s+/g, ' ')).toContain(vi('acctLeaveHint'));
    await play([
      { see: vi('whatsappPairingSteps'), type: 'b' },
      { see: vi('acctUnlinkWhatsapp') },
    ]);
    for (const row of screen()) expect(displayWidth(row)).toBeLessThanOrEqual(60);
    // Viber waits without showing anything: there is nothing to look at on the phone then.
    await play([
      { see: vi('acctBack'), type: '0' },
      { see: vi('loginPickApp'), type: '4' },
      { see: 'Tên tài khoản (Enter = viber1', press: 'enter' },
      { see: vi('acctLeaveHint'), press: 'esc' },
      { see: vi('loginPickApp'), press: 'esc' },
      { see: vi('acctAdd'), press: 'esc' },
      { see: vi('menuCheck'), type: '0' },
      { see: vi('goodbye') },
    ]);
    expect(await exited).toBe(0);
    expect(accountsOf('whatsapp')).toEqual(['wa1']);
    expect(accountsOf('viber')).toEqual([]);
  });

  it('without colours Ctrl+C leads back to the menu; on the command line it ends the program with 130', async () => {
    const plain = start(80, 24, { ...WAITS, env: { NO_COLOR: '1' } });
    await plain.play([
      { see: vi('menuAccounts'), type: '3', press: 'enter' },
      { see: vi('acctAdd'), type: 'n', press: 'enter' },
      { see: vi('loginPickApp'), type: '4', press: 'enter' },
      { see: 'Tên tài khoản (Enter = viber1', press: 'enter' },
      { see: vi('acctLeaveHintPlain'), press: 'ctrl+c' },
      { see: vi('loginPickApp'), type: 'b', press: 'enter' },
      { see: vi('acctAdd'), type: 'b', press: 'enter' },
      { see: vi('menuCheck'), type: '0', press: 'enter' },
    ]);
    expect(await plain.exited).toBe(0);

    const command = start(80, 24, { ...WAITS, args: ['login', 'whatsapp', '--account', 'wa2', '--lang', 'vi'] });
    await command.play([{ see: 'ABCD-1234', press: 'ctrl+c' }]);
    expect(await command.exited).toBe(130);
    expect(command.said()).toContain(vi('loginInterrupted'));
    expect(command.said()).not.toContain('Esc hoặc b');
    expect(accountsOf('whatsapp')).toEqual(['wa1']);
  });

  it('80x24: codes that Telegram refuses are asked again, and only those that work are saved', async () => {
    const { play, exited, screen } = start(80, 24, WAITS);
    const hash = '0123456789abcdef0123456789abcdef';
    const saved = (): unknown => (JSON.parse(readFileSync(join(dir, 'app', 'checker.config.json'), 'utf8')) as { apps?: { telegram?: { options?: unknown } } }).apps?.telegram?.options;
    const codes = (apiId: string) =>
      [
        { see: 'my.telegram.org/apps trong trình duyệt', type: 'n', press: 'enter' },
        { see: vi('telegramApiIdPrompt').trim(), type: apiId, press: 'enter' },
        { see: vi('telegramApiHashPrompt').trim(), type: hash, press: 'enter' },
        { see: '❯ 1 Nhập mã đăng nhập Telegram gửi đến', press: 'enter' },
      ] as const;
    await play([
      { see: vi('menuAccounts'), type: '3' },
      { see: vi('acctAdd'), type: 'n' },
      { see: vi('loginPickApp'), type: '1' },
      { see: 'Tên tài khoản (Enter = tg1', press: 'enter' },
      ...codes('1111111'),
      { see: vi('tgCodesNotKept') },
    ]);
    expect(saved()).toBeUndefined();
    expect(screen().join('\n')).toContain(vi('tgCodesRefusedTitle'));
    await play([{ see: vi('tgCodesRetype'), press: 'enter' }, ...codes('2222222'), { see: 'Đã đăng nhập tài khoản "tg1" của telegram', type: '0' }]);
    expect(saved()).toEqual({ apiId: 2222222, apiHash: hash });
    await play([{ see: vi('acctAdd'), press: 'esc' }, { see: vi('menuCheck'), type: '0' }, { see: vi('goodbye') }]);
    expect(await exited).toBe(0);
  });
});
