import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Long, type TelegramClient } from '@mtcute/node';
import type * as Mtcute from '@mtcute/node';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { telegramAdapter } from '../src/adapters/telegram.ts';
import { AccountBanned, LookupFailed, LookupStopped, RateLimited, type AdapterContext, type PhoneNumber, type Session } from '../src/types.ts';

// The real adapter on the real mtcute client. Only the last step, sending a request to Telegram, is replaced: every
// request counted here has passed mtcute's own layers, which would sleep on a flood wait or repeat a request.
interface Request {
  _: string;
  phone?: string;
  contacts?: { phone: string; firstName: string }[];
  phones?: string[];
}
const rpcError = (errorCode: number, errorMessage: string) => ({ _: 'mt_rpc_error', errorCode, errorMessage });

const telegram = vi.hoisted(() => ({
  clients: [] as TelegramClient[],
  /** Every request, in order, with the time it left. */
  sent: [] as { method: string; phone: string | undefined; at: number }[],
  /** The answer to one looked-up number (digits only). */
  answer: undefined as unknown as (phone: string, params: { abortSignal?: AbortSignal }) => unknown,
  /** The user's own contact list on Telegram's server: number -> name. */
  contacts: new Map<string, string>(),
}));

vi.mock('@mtcute/node', async (importOriginal) => {
  const real = await importOriginal<typeof Mtcute>();
  class WiredClient extends real.TelegramClient {
    override getMe = async () => ({ id: 1 }) as never;

    constructor(options: ConstructorParameters<typeof real.TelegramClient>[0]) {
      super({ ...options, logLevel: 0 } as never);
      telegram.clients.push(this);
    }

    override connect = async (): Promise<void> => {
      await this.prepare();
      const internals = this as unknown as { _client: { _connected: boolean; mt: { network: { _call: unknown } } } };
      internals._client._connected = true;
      internals._client.mt.network._call = async (request: Request, params: { abortSignal?: AbortSignal }) => {
        telegram.sent.push({ method: request._, phone: request.phone, at: performance.now() });
        // The old lookup, with what Telegram documents for it: it edits a contact that already has the number.
        for (const contact of request.contacts ?? []) telegram.contacts.set(contact.phone.slice(1), contact.firstName);
        for (const phone of request.phones ?? []) telegram.contacts.delete(phone.slice(1));
        if (request._ === 'contacts.importContacts') return { _: 'contacts.importedContacts', imported: [], popularInvites: [], retryContacts: [], users: [] };
        if (request._ !== 'contacts.resolvePhone') return true;
        return telegram.answer(request.phone ?? '', params);
      };
    };
  }
  return { ...real, TelegramClient: WiredClient };
});

const [A, B, C, D] = ['+84901234567', '+84912345678', '+6591234567', '+84923456789'].map((e164): PhoneNumber => ({ e164, country: '' })) as [PhoneNumber, PhoneNumber, PhoneNumber, PhoneNumber];
const digits = (n: PhoneNumber) => n.e164.slice(1);

const person = (extra: Record<string, unknown> = {}) => ({
  _: 'contacts.resolvedPeer',
  peer: { _: 'peerUser', userId: 7 },
  chats: [],
  users: [{ _: 'user', id: 7, accessHash: Long.ONE, firstName: 'Mai', ...extra }],
});
const nobody = rpcError(400, 'PHONE_NOT_OCCUPIED');

let dir: string;
let session: Session;
let logs: string[];

function ctx(minIntervalMs = 0): AdapterContext {
  return {
    app: 'telegram',
    account: 'tg1',
    accountDir: dir,
    pacing: { enabled: true, batchSize: 10, dailyCap: 200, minIntervalMs, jitterMs: 0, rateLimitCooldownMs: 1000, errorCooldownMs: 1000 },
    options: { apiId: 1, apiHash: 'hash' },
    log: (message) => logs.push(message),
  };
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tg-lookup-'));
  telegram.clients.length = 0;
  telegram.sent.length = 0;
  telegram.contacts.clear();
  telegram.answer = () => nobody;
  logs = [];
  session = await telegramAdapter.open(ctx());
  vi.useFakeTimers();
});

afterEach(async () => {
  vi.useRealTimers();
  await session.close();
  rmSync(dir, { recursive: true, force: true });
});

/** Runs a check with the waits between requests skipped; an error is returned, not thrown. */
async function check(numbers: PhoneNumber[]): Promise<unknown> {
  const outcome = session.check(numbers).catch((e: unknown) => e);
  await vi.advanceTimersByTimeAsync(60_000);
  return outcome;
}

const asked = () => telegram.sent.map((r) => r.phone);

describe('a Telegram lookup changes nothing in the account', () => {
  it('answers yes for somebody who is already a contact, and leaves the contact as it is', async () => {
    telegram.contacts.set(digits(A), 'Mum');
    telegram.contacts.set(digits(B), 'Old number of An'); // saved by the user, without a Telegram account
    telegram.answer = (phone) => (phone === digits(A) ? person({ contact: true, mutualContact: true }) : nobody);
    expect(await check([A, B, C])).toEqual(new Map([[A.e164, 'yes'], [B.e164, 'not_found'], [C.e164, 'not_found']]));
    await session.close();
    expect([...telegram.contacts]).toEqual([[digits(A), 'Mum'], [digits(B), 'Old number of An']]);
    expect(telegram.sent.map((r) => r.method)).toEqual(Array(3).fill('contacts.resolvePhone'));
    expect(asked()).toEqual([A, B, C].map(digits));
  });

  it('asks for each valid number once', async () => {
    await check([A, A, { e164: 'abc', country: '' }]);
    expect(asked()).toEqual([digits(A)]);
  });
});

describe('only a clear answer counts', () => {
  it.each([
    ['a deleted account', person({ deleted: true })],
    ['an empty user', { ...person(), users: [{ _: 'userEmpty', id: 7 }] }],
    ['another user than the one named', { ...person(), users: [{ _: 'user', id: 8 }] }],
    ['a channel', { ...person(), peer: { _: 'peerChannel', channelId: 7 } }],
  ])('%s is unknown', async (_name, answer) => {
    telegram.answer = () => answer;
    expect(await check([A])).toEqual(new Map([[A.e164, 'unknown']]));
  });
});

describe('Telegram requests are spaced and never repeated', () => {
  it('leaves at least 3 seconds between two requests, across batches too', async () => {
    await check([A, B]);
    vi.useRealTimers();
    vi.useFakeTimers();
    telegram.sent.length = 0;
    const first = session.check([A]);
    const second = first.then(() => session.check([B, C]));
    await vi.advanceTimersByTimeAsync(60_000);
    await second;
    const times = telegram.sent.map((r) => r.at);
    expect(times).toHaveLength(3);
    for (const [i, at] of times.slice(1).entries()) expect(at - (times[i] ?? 0)).toBeGreaterThanOrEqual(3_000);
  });

  it('leaves them between the last request of one session and the first of the next, whatever the config says', async () => {
    await check([A]);
    const outcome = session.check([B]);
    await vi.advanceTimersToNextTimerAsync();
    await outcome;
    // As after an error, or when the program is started again.
    await session.close();
    session = await telegramAdapter.open(ctx(500));
    await check([C]);
    const [, last, next] = telegram.sent.map((r) => r.at);
    expect(asked()).toEqual([A, B, C].map(digits));
    expect(next! - last!).toBeGreaterThanOrEqual(3_000);
  });

  it('says so when the config asks for less, and only then', async () => {
    logs = [];
    for (const minIntervalMs of [3_000, 120_000]) await (await telegramAdapter.open(ctx(minIntervalMs))).close();
    expect(logs).toEqual([]);
    await (await telegramAdapter.open({ ...ctx(2_999), lang: 'vi' })).close();
    expect(logs).toEqual([expect.stringMatching(/minIntervalMs trong file cấu hình là 2999.* 3 giây/)]);
  });

  it('stops at the first flood wait, keeps the answers so far and says who was not asked', async () => {
    telegram.answer = (phone) => (phone === digits(A) ? person() : rpcError(420, 'FLOOD_WAIT_2'));
    const error = await check([A, B, C, D]);
    expect(error).toBeInstanceOf(RateLimited);
    expect(error).toMatchObject({ retryAfterMs: 2_000, partial: new Map([[A.e164, 'yes']]), unasked: [C.e164, D.e164] });
    expect(asked()).toEqual([A, B].map(digits));
  });

  it.each([
    ['a server error', rpcError(500, 'RPC_CALL_FAIL'), LookupFailed],
    ['an answer it does not know', rpcError(400, 'PHONE_NUMBER_INVALID'), LookupFailed],
    ['a limited account', rpcError(400, 'PEER_FLOOD'), AccountBanned],
    ['a frozen account', rpcError(420, 'FROZEN_METHOD_INVALID'), AccountBanned],
    ['a frozen account that may not see this person', rpcError(400, 'FROZEN_PARTICIPANT_MISSING'), AccountBanned],
  ])('stops at %s after one request', async (_name, answer, kind) => {
    telegram.answer = (phone) => (phone === digits(A) ? nobody : answer);
    const error = await check([A, B, C]);
    expect(error).toBeInstanceOf(kind);
    expect(error).toMatchObject({ partial: new Map([[A.e164, 'not_found']]), unasked: [C.e164] });
    expect(asked()).toEqual([A, B].map(digits));
  });

  it('gives up on a request when the connection breaks, so that mtcute cannot send it again', async () => {
    telegram.answer = (_phone, { abortSignal }) =>
      new Promise((_, reject) => {
        abortSignal?.addEventListener('abort', () => reject(abortSignal.reason));
        telegram.clients[0]?.onConnectionState.emit('connecting');
      });
    const error = await check([A, B]);
    expect(error).toBeInstanceOf(LookupFailed);
    expect((error as Error).message).toContain('The connection to Telegram dropped during a lookup');
    expect(asked()).toEqual([digits(A)]);
  });

  it('sends nothing more when the session is closed during the wait', async () => {
    await check([D]);
    telegram.sent.length = 0;
    const outcome = session.check([A, B, C]).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1_000);
    await session.close();
    expect(await outcome).toMatchObject({ partial: new Map([[A.e164, 'not_found']]), unasked: [B.e164, C.e164] });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked()).toEqual([digits(A)]);
  });

  it.each([
    ['while it waits for its turn', false],
    ['while a request is out, whose answer still counts', true],
  ])('asks nobody else after Ctrl+C %s', async (_name, duringRequest) => {
    await check([D]);
    telegram.sent.length = 0;
    const stop = new AbortController();
    telegram.answer = () => {
      if (duringRequest) stop.abort();
      return person();
    };
    const outcome = session.check([A, B, C], stop.signal).catch((e: unknown) => e);
    // The first request leaves at once; the next one would leave 3 s later.
    await vi.advanceTimersByTimeAsync(1_000);
    stop.abort();
    const error = await outcome;
    expect(error).toBeInstanceOf(LookupStopped);
    expect(error).toMatchObject({ partial: new Map([[A.e164, 'yes']]), unasked: [B.e164, C.e164] });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked()).toEqual([digits(A)]);
  });

  it('a stop that comes with the last answer changes nothing', async () => {
    await check([D]);
    const stop = new AbortController();
    telegram.answer = () => (stop.abort(), nobody);
    const outcome = session.check([A], stop.signal);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await outcome).toEqual(new Map([[A.e164, 'not_found']]));
  });
});
