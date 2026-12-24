import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { constants, gunzipSync } from 'node:zlib';
import { IntermediatePacketCodec, type TelegramClient } from '@mtcute/node';
import { createAesIgeForMessage, NodeCryptoProvider } from '@mtcute/node/utils.js';
import type * as Mtcute from '@mtcute/node';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { telegramAdapter } from '../src/adapters/telegram.ts';
import { PromptCancelled } from '../src/prompt.ts';
import type { AdapterContext, PhoneNumber } from '../src/types.ts';
import { expectMode } from './helpers/modes.ts';

// The real adapter on the real mtcute client and the real session file; only the TCP connection is replaced, so what is
// counted here is what Telegram would receive. Nothing answers: `getMe`, the one call `open()` needs answered, is a stub.
const wire = vi.hoisted(() => ({
  clients: [] as TelegramClient[],
  lines: [] as { address: string; drop: () => void }[],
  /** The packets as they leave, still encrypted with the session's key. */
  packets: [] as Uint8Array[],
}));

vi.mock('@mtcute/node', async (importOriginal) => {
  const real = await importOriginal<typeof Mtcute>();
  class WiredClient extends real.TelegramClient {
    override getMe = async () => ({ id: 1 }) as never;

    constructor(options: ConstructorParameters<typeof real.BaseTelegramClient>[0]) {
      const connect = async (dc: { ipAddress: string }) => {
        const lost = Promise.withResolvers<never>();
        lost.promise.catch(() => undefined);
        const drop = (): void => lost.reject(new Error('read ECONNRESET'));
        wire.lines.push({ address: dc.ipAddress, drop });
        return { localAddress: null, remoteAddress: dc, read: () => lost.promise, write: async () => undefined, close: drop };
      };
      const packetCodec = () => {
        const codec = new IntermediatePacketCodec();
        const encode = codec.encode.bind(codec);
        codec.encode = (packet, into) => {
          wire.packets.push(Uint8Array.from(packet));
          return encode(packet, into);
        };
        return codec;
      };
      super({ ...options, logLevel: 0, transport: { connect, packetCodec } as never, network: { floodControl: false } });
      wire.clients.push(this);
    }
  }
  return { ...real, TelegramClient: WiredClient };
});

const A: PhoneNumber = { e164: '+84901234567', country: 'VN' };
const crypto = new NodeCryptoProvider();
/** The key in the fixtures: made for this test, no account has it. */
const AUTH_KEY = Uint8Array.from({ length: 256 }, (_, i) => (i * 7) % 256);
/** TL constructor numbers, as they appear on the wire. */
const METHODS = { resolvePhone: 0x8af94344, importContacts: 0x2c800be5, deleteByPhones: 0x1013fd9e };

/** The lookups that left, and anything that would change the contact list, in order. A packet that AUTH_KEY does not open makes this throw or miss them. */
function sent(): string[] {
  return wire.packets.flatMap((packet) => {
    const plain = Buffer.from(createAesIgeForMessage(crypto, AUTH_KEY, packet.subarray(8, 24), true).decrypt(packet.subarray(24)));
    // Longer requests travel gzipped inside the message.
    const zipped = plain.indexOf(Buffer.from([0x1f, 0x8b, 0x08]));
    const body = zipped === -1 ? plain : Buffer.concat([plain, gunzipSync(plain.subarray(zipped), { finishFlush: constants.Z_SYNC_FLUSH })]);
    return Object.entries(METHODS)
      .filter(([, id]) => body.includes(Buffer.from(Uint32Array.of(id).buffer)))
      .map(([name]) => name);
  });
}

let dir: string;
let logs: string[];

function ctx(): AdapterContext {
  return {
    app: 'telegram',
    account: 'tg1',
    accountDir: dir,
    pacing: { enabled: true, batchSize: 10, dailyCap: 200, minIntervalMs: 0, jitterMs: 0, rateLimitCooldownMs: 1000, errorCooldownMs: 1000 },
    options: { apiId: 1, apiHash: 'hash' },
    log: (message) => logs.push(message),
  };
}

/**
 * A session written by mtcute's own driver on better-sqlite3 12.11.1 (phone-app-checker 0.3.0 and earlier), with one
 * cached person in it. "closed" was closed properly; "interrupted" is what a killed run leaves: everything, the key
 * included, is still in the write-ahead log.
 */
function useOldSession(state: 'closed' | 'interrupted'): void {
  for (const file of readdirSync(join(import.meta.dirname, 'fixtures', 'telegram-better-sqlite3'))) {
    if (!file.startsWith(state)) continue;
    const bytes = gunzipSync(readFileSync(join(import.meta.dirname, 'fixtures', 'telegram-better-sqlite3', file)));
    writeFileSync(join(dir, file.replace(state, 'session').replace('.gz', '')), bytes);
  }
}

const exitListeners = () => ['SIGINT', 'SIGTERM', 'beforeExit', 'exit'].map((event) => process.listenerCount(event));
/** Before any session was opened: a hook that is installed once and stays must not go unnoticed. */
const listenersAtStart = exitListeners();

beforeAll(() => crypto.initialize());

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tg-wire-'));
  logs = [];
  wire.clients.length = 0;
  wire.lines.length = 0;
  wire.packets.length = 0;
});

afterEach(async () => {
  for (const client of wire.clients) await client.destroy();
  rmSync(dir, { recursive: true, force: true });
});

/** The first lookup of a session leaves 3 seconds after it was opened. */
const FIRST_LOOKUP = { timeout: 5_000 };

describe('a Telegram session written by an earlier version', () => {
  it.each(['closed', 'interrupted'] as const)('opens and is used with its own key and server, without the cached people (%s)', async (state) => {
    useOldSession(state);
    const session = await telegramAdapter.open(ctx());
    const check = session.check([A]).catch(() => undefined);
    await vi.waitFor(() => expect(sent()).toEqual(['resolvePhone']), FIRST_LOOKUP);
    expect(wire.lines[0]?.address).toBe('149.154.167.41');
    expect(logs.join('\n')).toContain('removed 1 cached peer profile');

    await wire.clients[0]?.destroy();
    await check;
    // One plain file again, for the owner only, still holding the login.
    expect(readdirSync(dir)).toEqual(['session.sqlite']);
    expectMode(join(dir, 'session.sqlite'), 0o600);
    const db = new DatabaseSync(join(dir, 'session.sqlite'), { readOnly: true });
    try {
      expect(db.prepare('SELECT dc, key FROM auth_keys').all()).toEqual([{ dc: 2, key: AUTH_KEY }]);
      expect(db.prepare('SELECT key FROM key_value ORDER BY key').all().map((row) => row.key)).toEqual(expect.arrayContaining(['current_user', 'dc_main']));
      expect(db.prepare('SELECT COUNT(*) AS n FROM peers').get()).toEqual({ n: 0 });
    } finally {
      db.close();
    }
  });
});

describe('a Telegram lookup is sent once', () => {
  beforeEach(() => useOldSession('closed'));

  it('when the connection breaks before the answer: nothing goes out again', async () => {
    const session = await telegramAdapter.open(ctx());
    const check = session.check([A]).catch((e: unknown) => e);
    await vi.waitFor(() => expect(sent()).toEqual(['resolvePhone']), FIRST_LOOKUP);
    wire.lines[0]?.drop();
    expect((await check as Error).message).toContain('The connection to Telegram dropped during a lookup');
    // mtcute connects again by itself, and that is when it would send what is unanswered.
    await vi.waitFor(() => expect(wire.lines).toHaveLength(2));
    expect(sent()).toEqual(['resolvePhone']);
  });

  it('when Telegram has a server error: the error is reported instead of asking every second', async () => {
    const session = await telegramAdapter.open(ctx());
    const calls: string[] = [];
    // Below mtcute's retry layer: what is counted here is what that layer lets through.
    const { network } = (wire.clients[0] as unknown as { _client: { mt: { network: { _call: unknown } } } })._client.mt;
    network._call = async (request: { _: string }) => {
      calls.push(request._);
      return { _: 'mt_rpc_error', errorCode: 500, errorMessage: 'RPC_CALL_FAIL' };
    };
    await expect(session.check([A])).rejects.toThrow('RPC_CALL_FAIL');
    expect(calls).toEqual(['contacts.resolvePhone']);
  });
});

it('one Ctrl-C stays one Ctrl-C while a Telegram session is open', async () => {
  // mtcute's exit hook closes the session file and sends the signal again, which the app takes for "stop at once".
  useOldSession('closed');
  await telegramAdapter.open(ctx());
  expect(exitListeners()).toEqual(listenersAtStart);
});

describe('a login with the real client and the real session file', () => {
  const left = async (stop: AbortController): Promise<unknown> =>
    telegramAdapter.login({ ...ctx(), signal: stop.signal, loginChoice: { method: 'qr' } }).then(() => 'logged in', (error: unknown) => error);

  it.each(['at once', 'while Telegram is asked'])('left %s: nothing is written afterwards, and nothing more is sent', async (when) => {
    const stop = new AbortController();
    const running = left(stop);
    if (when !== 'at once') await vi.waitFor(() => expect(wire.lines.length).toBeGreaterThan(0));
    stop.abort();
    expect(await running).toBeInstanceOf(PromptCancelled);
    const { length } = wire.lines;
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(readdirSync(dir)).toEqual([]);
    expect(wire.lines).toHaveLength(length);
  });

  it('that works leaves the new key in one file, in the place of the old one', async () => {
    useOldSession('interrupted');
    const NEW_KEY = AUTH_KEY.map((byte) => 255 - byte);
    const { TelegramClient: Client } = await import('@mtcute/node');
    const start = vi.spyOn(Client.prototype, 'start').mockImplementation(async function (this: TelegramClient) {
      const { storage } = (this as unknown as { _client: { mt: { storage: { provider: { authKeys: { set: (dc: number, key: Uint8Array) => unknown } } } } } })._client.mt;
      await storage.provider.authKeys.set(4, NEW_KEY);
      return undefined as never;
    });
    await telegramAdapter.login(ctx());
    start.mockRestore();
    expect(readdirSync(dir)).toEqual(['session.sqlite']);
    const db = new DatabaseSync(join(dir, 'session.sqlite'), { readOnly: true });
    try {
      expect(db.prepare('SELECT dc, key FROM auth_keys').all()).toEqual([{ dc: 4, key: NEW_KEY }]);
    } finally {
      db.close();
    }
  });
});
