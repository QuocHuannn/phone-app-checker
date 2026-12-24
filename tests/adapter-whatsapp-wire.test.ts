import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getBinaryNodeChild, S_WHATSAPP_NET, type BinaryNode, type UserFacingSocketConfig } from 'baileys';
import type * as Baileys from 'baileys';
import { whatsappAdapter } from '../src/adapters/whatsapp.ts';
import { QrScreen } from '../src/qr.ts';
import type { AdapterContext, PhoneNumber } from '../src/types.ts';
import { accept, offerCodes, pairSuccess, WhatsAppServer, type Connection } from './helpers/whatsapp-server.ts';

// The real adapter on the real Baileys, over a real socket, against an offline stand-in for WhatsApp's servers. What is
// counted here is what WhatsApp would receive. Only the server's address and the page that names the web version are replaced.
const target = vi.hoisted(() => ({ server: undefined as undefined | { url: string; root: { publicKey: Uint8Array; serial: number } } }));

vi.mock('baileys', async (importOriginal) => {
  const real = await importOriginal<typeof Baileys>();
  return {
    ...real,
    default: (config: UserFacingSocketConfig) =>
      real.default({ ...config, waWebSocketUrl: target.server?.url ?? 'ws://127.0.0.1:1', noiseCertificateRoot: target.server?.root }),
    fetchLatestWaWebVersion: async () => ({ version: real.DEFAULT_CONNECTION_CONFIG.version, isLatest: false }),
  };
});

const A: PhoneNumber = { e164: '+84901234567', country: 'VN' };
const B: PhoneNumber = { e164: '+84912345678', country: 'VN' };
const C: PhoneNumber = { e164: '+6591234567', country: 'SG' };

let dir: string;
let logs: string[];
let server: WhatsAppServer;

function ctx(extra: Partial<AdapterContext> = {}): AdapterContext {
  return {
    app: 'whatsapp',
    account: 'wa1',
    accountDir: dir,
    pacing: { enabled: true, batchSize: 20, dailyCap: 300, minIntervalMs: 0, jitterMs: 0, rateLimitCooldownMs: 1000, errorCooldownMs: 1000 },
    options: {},
    log: (message) => logs.push(message),
    ...extra,
  };
}

/**
 * The account directory as Baileys 7.0.0-rc14 (phone-app-checker 0.3.0 and earlier) left it. The files were written by
 * that version's own `useMultiFileAuthState`; the keys were made for this test and belong to nobody.
 */
function useSavedLogin(): void {
  cpSync(join(import.meta.dirname, 'fixtures', 'whatsapp-rc14'), dir, { recursive: true });
}

const savedCreds = () => JSON.parse(readFileSync(join(dir, 'creds.json'), 'utf8'));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'wa-wire-'));
  logs = [];
  server = new WhatsAppServer();
  target.server = server;
});

afterEach(async () => {
  vi.restoreAllMocks();
  await server.stop();
  rmSync(dir, { recursive: true, force: true });
});

describe('a WhatsApp login saved by an earlier version', () => {
  it('opens without linking again, as the same device, and keeps its keys', async () => {
    useSavedLogin();
    const before = savedCreds();
    await server.start({
      onNode(node, connection) {
        if (getBinaryNodeChild(node, 'usync') === undefined) return false;
        connection.answer(node, [answers([{ number: A.e164, type: 'in' }, { number: B.e164, type: 'out' }])]);
        return true;
      },
    });

    const session = await whatsappAdapter.open(ctx());
    // C got no answer at all: it must not be mistaken for a number without WhatsApp.
    expect([...(await session.check([A, B, C]))]).toEqual([[A.e164, 'yes'], [B.e164, 'not_found']]);
    await session.close();

    const [connection] = server.connections;
    expect(server.connections).toHaveLength(1);
    expect(Number(connection?.login?.username)).toBe(84901234567);
    expect(connection?.login?.device).toBe(12);
    expect(connection?.login?.devicePairingData ?? null).toBeNull(); // asks to log in, not to be linked
    expect(connection?.deviceKey?.toString('base64')).toBe(before.noiseKey.public.data);
    expect(server.requests('usync')).toHaveLength(1);

    const after = savedCreds();
    for (const key of ['noiseKey', 'signedIdentityKey', 'signedPreKey', 'registrationId', 'advSecretKey', 'account']) {
      expect(after[key], key).toEqual(before[key]);
    }
  });
});

describe('a WhatsApp lookup is sent once', () => {
  it('when the connection breaks before the answer: no second request and no new connection', async () => {
    useSavedLogin();
    await server.start({
      onNode(node, connection) {
        if (getBinaryNodeChild(node, 'usync') === undefined) return false;
        connection.drop();
        return true;
      },
    });
    const session = await whatsappAdapter.open(ctx());
    await expect(session.check([A, B])).rejects.toThrow('WhatsApp connection failed');
    await expect(session.check([A, B])).rejects.toThrow('WhatsApp connection failed');
    await session.close();
    expect(server.requests('usync')).toHaveLength(1);
    expect(server.connections).toHaveLength(1);
  });
});

describe('linking a new WhatsApp device', () => {
  const REFRESH: BinaryNode = {
    tag: 'notification',
    attrs: { from: S_WHATSAPP_NET, id: '77', type: 'companion_reg_refresh', t: '1766000000' },
    content: [{ tag: 'companion_reg_refresh', attrs: {} }],
  };
  const secretOf = (qr: string | undefined) => qr?.split(',')[3];

  it('answers a request for a fresh code once, draws it once, and links with the secret on screen', async () => {
    const shown: { qr: string; heading: string | undefined }[] = [];
    let device: Connection;
    vi.spyOn(QrScreen.prototype, 'show').mockImplementation((source, heading) => {
      shown.push({ qr: source as string, heading });
      // The phone scans the first code, WhatsApp retires its secret; then the phone scans the new drawing.
      if (shown.length === 1) device.send(REFRESH);
      if (shown.length === 2) device.send(pairSuccess(source as string));
    });
    await server.start({
      onLogin(connection) {
        device = connection;
        if (server.connections.length === 1) offerCodes(connection, ['2@first', '2@second']);
        else accept(connection);
      },
      onNode(node, connection) {
        if (getBinaryNodeChild(node, 'pair-device-sign') === undefined) return false;
        // Linking ends with WhatsApp asking for a new connection.
        connection.send({ tag: 'stream:error', attrs: { code: '515' } });
        return true;
      },
    });

    // The first sync after a login never comes from this server; do not wait for it.
    const real = globalThis.setTimeout;
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => real(fn, ms === 15_000 ? 0 : ms)) as typeof setTimeout);
    await whatsappAdapter.login(ctx({ loginChoice: { method: 'qr' } }));

    expect(shown).toHaveLength(2);
    expect(shown[1]?.qr.split(',')[0]).toBe(shown[0]?.qr.split(',')[0]);
    expect(secretOf(shown[1]?.qr)).not.toBe(secretOf(shown[0]?.qr));
    expect(shown[1]?.heading).toContain('WhatsApp asked for a fresh code after your scan');
    const acks = server.connections[0]?.received.filter((node) => node.tag === 'ack');
    expect(acks?.map((node) => node.attrs)).toEqual([{ id: '77', to: S_WHATSAPP_NET, class: 'notification', type: 'companion_reg_refresh' }]);
    // Linked, saved, and the second connection logs in as that device.
    expect(savedCreds()).toMatchObject({ me: { id: '84901234567:12@s.whatsapp.net' }, advSecretKey: secretOf(shown[1]?.qr) });
    expect(server.connections).toHaveLength(2);
    expect(Number(server.connections[1]?.login?.username)).toBe(84901234567);
  });

  it.each([
    ['400', 'bad-request'],
    ['429', 'rate-overlimit'],
  ])('says so when WhatsApp refuses a pairing code (%s), asks once, and leaves nothing half linked', async (code, text) => {
    await server.start({
      onLogin: (connection) => offerCodes(connection, ['2@first', '2@second']),
      onNode(node, connection) {
        if (getBinaryNodeChild(node, 'link_code_companion_reg') === undefined) return false;
        connection.answer(node, [{ tag: 'error', attrs: { code, text } }], 'error');
        return true;
      },
    });
    const login = whatsappAdapter.login(ctx({ loginChoice: { method: 'code', phone: A.e164 } }));
    await expect(login).rejects.toThrow(`WhatsApp refused to give a pairing code (${code}). Check that the phone number`);
    expect(server.requests('link_code_companion_reg')).toHaveLength(1);
    expect(server.connections).toHaveLength(1);
    expect(logs.join('\n')).not.toContain('Pairing code:');
    expect(savedCreds().me).toBeUndefined();
  });
});

describe('a damaged WhatsApp credentials file', () => {
  beforeEach(() => {
    writeFileSync(join(dir, 'creds.json'), '{"noiseKey":{"priv');
  });

  it('is reported as "log in again", not as an error to retry', async () => {
    await expect(whatsappAdapter.open(ctx())).rejects.toMatchObject({ name: 'AccountBanned', message: expect.stringContaining('login whatsapp --account wa1') });
    expect(server.connections).toHaveLength(0);
  });

  it('does not stand in the way of a new login', async () => {
    await server.start({ onLogin: (connection) => connection.send({ tag: 'failure', attrs: { reason: '403' } }) });
    // WhatsApp is reached: the login got past the damaged file and started from scratch.
    await expect(whatsappAdapter.login(ctx())).rejects.toThrow('403');
    expect(server.connections[0]?.login?.devicePairingData).toBeTruthy();
    expect(existsSync(join(dir, 'creds.json')) ? savedCreds() : {}).not.toHaveProperty('account');
  });
});

/** WhatsApp's answer to a lookup: each number as it was asked, and "in" (registered) or "out". */
function answers(users: { number: string; type: string }[]): BinaryNode {
  const list = users.map(({ number, type }): BinaryNode => ({
    tag: 'user',
    attrs: { jid: `${number.slice(1)}@s.whatsapp.net` },
    content: [{ tag: 'contact', attrs: { type }, content: Buffer.from(number) }],
  }));
  return { tag: 'usync', attrs: { sid: '1', index: '0', last: 'true' }, content: [{ tag: 'result', attrs: {}, content: [{ tag: 'contact', attrs: {} }] }, { tag: 'list', attrs: {}, content: list }] };
}
