import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import {
  aesDecryptGCM,
  aesEncryptGCM,
  Curve,
  decodeBinaryNode,
  encodeBinaryNode,
  getBinaryNodeChild,
  hkdf,
  hmacSign,
  NOISE_MODE,
  NOISE_WA_HEADER,
  proto,
  S_WHATSAPP_NET,
  sha256,
  WA_ADV_ACCOUNT_SIG_PREFIX,
  type BinaryNode,
} from 'baileys';

/** The little of the `ws` package used here. It is Baileys' own copy: the project does not depend on it. */
interface Socket {
  on(event: 'message', handler: (data: Buffer) => void): void;
  send(data: Uint8Array): void;
  terminate(): void;
}
type SocketServer = new (options: { server: Server }) => { on(event: 'connection', handler: (socket: Socket) => void): void };

const { WebSocketServer } = createRequire(createRequire(import.meta.url).resolve('baileys/package.json'))('ws') as { WebSocketServer: SocketServer };

const NO_DATA = Buffer.alloc(0);

function counterIv(counter: number): Uint8Array {
  const iv = Buffer.alloc(12);
  iv.writeUInt32BE(counter, 8);
  return iv;
}

/** The server's half of WhatsApp's Noise XX handshake and of the encrypted stream that follows it. */
class NoiseServer {
  private hash = Buffer.from(NOISE_MODE);
  private salt = this.hash;
  private key = this.hash;
  private counter = 0;
  private stream: { readKey: Buffer; writeKey: Buffer; read: number; written: number } | undefined;

  authenticate(data: Uint8Array): void {
    this.hash = sha256(Buffer.concat([this.hash, data]));
  }

  private derive(shared: Uint8Array): [Buffer, Buffer] {
    const key = Buffer.from(hkdf(Buffer.from(shared), 64, { salt: this.salt, info: '' }));
    return [key.subarray(0, 32), key.subarray(32)];
  }

  mix(shared: Uint8Array): void {
    [this.salt, this.key] = this.derive(shared) as [Buffer<ArrayBuffer>, Buffer<ArrayBuffer>];
    this.counter = 0;
  }

  /** The client writes with the first key, so the server reads with it. */
  finish(): void {
    const [readKey, writeKey] = this.derive(NO_DATA);
    this.stream = { readKey, writeKey, read: 0, written: 0 };
  }

  encrypt(data: Uint8Array): Buffer {
    if (this.stream !== undefined) return aesEncryptGCM(data, this.stream.writeKey, counterIv(this.stream.written++), NO_DATA);
    const sealed = aesEncryptGCM(data, this.key, counterIv(this.counter++), this.hash);
    this.authenticate(sealed);
    return sealed;
  }

  decrypt(sealed: Uint8Array): Buffer {
    if (this.stream !== undefined) return aesDecryptGCM(sealed, this.stream.readKey, counterIv(this.stream.read++), NO_DATA);
    const data = aesDecryptGCM(sealed, this.key, counterIv(this.counter++), this.hash);
    this.authenticate(sealed);
    return data;
  }
}

/** One device that connected: who it says it is, and everything it sent. */
export class Connection {
  /** What the device logs in with; `devicePairingData` is set only while it is not linked yet. */
  login: proto.ClientPayload | undefined;
  /** The device's long-lived public key, proved by the handshake. */
  deviceKey: Buffer | undefined;
  readonly received: BinaryNode[] = [];
  private readonly socket: Socket;
  private readonly noise = new NoiseServer();
  /** The server's one-time key for this connection, once it has answered the device's hello. */
  private ephemeral: Uint8Array | undefined;

  constructor(socket: Socket) {
    this.socket = socket;
  }

  write(data: Uint8Array): void {
    const frame = Buffer.alloc(3 + data.length);
    frame.writeUIntBE(data.length, 0, 3);
    frame.set(data, 3);
    this.socket.send(frame);
  }

  send(node: BinaryNode): void {
    this.write(this.noise.encrypt(encodeBinaryNode(node)));
  }

  answer(request: BinaryNode, content: BinaryNode[], type = 'result'): void {
    this.send({ tag: 'iq', attrs: { id: request.attrs.id ?? '', type, from: S_WHATSAPP_NET }, content });
  }

  /** The network goes away without a goodbye. */
  drop(): void {
    this.socket.terminate();
  }

  /** One frame from the device: its hello, then who it is, then requests, which are returned. */
  async receive(frame: Buffer, certificate: Certificate): Promise<BinaryNode | undefined> {
    if (this.ephemeral === undefined) return void this.hello(frame, certificate);
    if (this.login === undefined) return void this.finish(frame, this.ephemeral);
    const node = await decodeBinaryNode(this.noise.decrypt(frame));
    this.received.push(node);
    return node;
  }

  private hello(frame: Buffer, certificate: Certificate): void {
    const { clientHello } = proto.HandshakeMessage.decode(frame);
    const clientEphemeral = Buffer.from(clientHello?.ephemeral ?? NO_DATA);
    const ephemeral = Curve.generateKeyPair();
    this.ephemeral = ephemeral.private;
    this.noise.authenticate(NOISE_WA_HEADER);
    this.noise.authenticate(clientEphemeral);
    this.noise.authenticate(ephemeral.public);
    this.noise.mix(Curve.sharedKey(ephemeral.private, clientEphemeral));
    const sealedKey = this.noise.encrypt(certificate.key.public);
    this.noise.mix(Curve.sharedKey(certificate.key.private, clientEphemeral));
    const payload = this.noise.encrypt(certificate.chain);
    this.write(proto.HandshakeMessage.encode({ serverHello: { ephemeral: ephemeral.public, static: sealedKey, payload } }).finish());
  }

  private finish(frame: Buffer, ephemeral: Uint8Array): void {
    const { clientFinish } = proto.HandshakeMessage.decode(frame);
    this.deviceKey = this.noise.decrypt(clientFinish?.static ?? NO_DATA);
    this.noise.mix(Curve.sharedKey(ephemeral, this.deviceKey));
    this.login = proto.ClientPayload.decode(this.noise.decrypt(clientFinish?.payload ?? NO_DATA));
    this.noise.finish();
  }
}

/** The server's long-lived key and the proof, back to the root, that it may use it. */
interface Certificate {
  key: { public: Uint8Array; private: Uint8Array };
  chain: Uint8Array;
}

export interface WhatsAppServerScript {
  /** A device said who it is. Default: its saved login is accepted. */
  onLogin?: (connection: Connection) => void;
  /** Something the device sent; return true when it has been dealt with. */
  onNode?: (node: BinaryNode, connection: Connection) => boolean | void;
}

/** Tells a device that its saved login is accepted. */
export const accept = (connection: Connection): void => {
  connection.send({ tag: 'success', attrs: { t: '1766000000', lid: '123456789012345:12@lid' } });
};

/** Gives a device that is not linked yet the references for its login codes. */
export const offerCodes = (connection: Connection, refs: string[]): void => {
  connection.send({
    tag: 'iq',
    attrs: { id: 'pair-1', type: 'set', from: S_WHATSAPP_NET, xmlns: 'md' },
    content: [{ tag: 'pair-device', attrs: {}, content: refs.map((ref) => ({ tag: 'ref', attrs: {}, content: Buffer.from(ref) })) }],
  });
};

/**
 * What WhatsApp sends once the phone scanned `qr`: the account signed the device's identity, and the whole is sealed
 * with the secret in the code the phone saw. Baileys rejects it when that is not the secret the device holds.
 */
export function pairSuccess(qr: string): BinaryNode {
  const [, , identity = '', secret = ''] = qr.slice(qr.indexOf('#') + 1).split(',');
  const account = Curve.generateKeyPair();
  const details = proto.ADVDeviceIdentity.encode({ rawId: 1, timestamp: 1_766_000_000, keyIndex: 1 }).finish();
  const signed = proto.ADVSignedDeviceIdentity.encode({
    details,
    accountSignatureKey: account.public,
    accountSignature: Curve.sign(account.private, Buffer.concat([WA_ADV_ACCOUNT_SIG_PREFIX, details, Buffer.from(identity, 'base64')])),
  }).finish();
  const sealed = proto.ADVSignedDeviceIdentityHMAC.encode({ details: signed, hmac: hmacSign(signed, Buffer.from(secret, 'base64')) }).finish();
  return {
    tag: 'iq',
    attrs: { id: 'pair-2', type: 'set', from: S_WHATSAPP_NET, xmlns: 'md' },
    content: [
      {
        tag: 'pair-success',
        attrs: {},
        content: [
          { tag: 'device-identity', attrs: {}, content: sealed },
          { tag: 'device', attrs: { jid: '84901234567:12@s.whatsapp.net', lid: '123456789012345:12@lid' } },
          { tag: 'platform', attrs: { name: 'android' } },
        ],
      },
    ],
  };
}

/** Answers to what every device asks right after it is let in; anything else gets an empty result. */
function routine(node: BinaryNode, connection: Connection): void {
  if (node.tag !== 'iq' || (node.attrs.type !== 'get' && node.attrs.type !== 'set')) return;
  const asked = Array.isArray(node.content) ? node.content[0]?.tag : undefined;
  const answers: Record<string, BinaryNode> = {
    count: { tag: 'count', attrs: { value: '812' } },
    digest: { tag: 'digest', attrs: {} },
    media_conn: { tag: 'media_conn', attrs: { auth: 'x', ttl: '3600' }, content: [] },
  };
  const answer = asked === undefined ? undefined : answers[asked];
  connection.answer(node, answer === undefined ? [] : [answer]);
}

/**
 * An offline stand-in for WhatsApp's servers: it speaks the real protocol on 127.0.0.1, so the real Baileys can be
 * tested. Pass `url` and `root` to the socket; Baileys has the `root` setting for exactly this.
 */
export class WhatsAppServer {
  readonly connections: Connection[] = [];
  readonly root: { publicKey: Uint8Array; serial: number };
  url = '';
  private readonly http = createServer();
  private readonly certificate: Certificate;
  private script: WhatsAppServerScript = {};

  constructor() {
    const [root, intermediate, key] = [Curve.generateKeyPair(), Curve.generateKeyPair(), Curve.generateKeyPair()];
    this.root = { publicKey: root.public, serial: 0 };
    const certify = (serial: number, issuerSerial: number, subject: Uint8Array, issuer: Uint8Array) => {
      const details = proto.CertChain.NoiseCertificate.Details.encode({ serial, issuerSerial, key: subject }).finish();
      return { details, signature: Curve.sign(issuer, details) };
    };
    this.certificate = {
      key,
      chain: proto.CertChain.encode({ intermediate: certify(1, 0, intermediate.public, root.private), leaf: certify(2, 1, key.public, intermediate.private) }).finish(),
    };
    new WebSocketServer({ server: this.http }).on('connection', (socket) => this.serve(socket));
  }

  async start(script: WhatsAppServerScript = {}): Promise<this> {
    this.script = script;
    this.http.listen(0, '127.0.0.1');
    await once(this.http, 'listening');
    this.url = `ws://127.0.0.1:${(this.http.address() as AddressInfo).port}/ws/chat`;
    return this;
  }

  async stop(): Promise<void> {
    for (const connection of this.connections) connection.drop();
    this.http.close();
    await once(this.http, 'close');
  }

  /** Every request of this kind that reached the server, over all connections. */
  requests(tag: string): BinaryNode[] {
    return this.connections.flatMap((c) => c.received).filter((node) => node.tag === 'iq' && getBinaryNodeChild(node, tag) !== undefined);
  }

  private serve(socket: Socket): void {
    const connection = new Connection(socket);
    this.connections.push(connection);
    let pending: Buffer = NO_DATA;
    let started = false;
    let work = Promise.resolve();
    socket.on('message', (data) => {
      pending = Buffer.concat([pending, data]);
      if (!started) {
        // The very first bytes name the protocol, after an optional routing hint ("ED", version, length, hint).
        const routing = pending.toString('latin1', 0, 2) === 'ED' ? 7 + pending.readUIntBE(4, 3) : 0;
        pending = pending.subarray(routing + NOISE_WA_HEADER.length);
        started = true;
      }
      while (pending.length >= 3 && pending.length >= 3 + pending.readUIntBE(0, 3)) {
        const size = pending.readUIntBE(0, 3);
        const frame = pending.subarray(3, 3 + size);
        pending = pending.subarray(3 + size);
        work = work.then(() => this.handle(connection, frame));
      }
    });
  }

  private async handle(connection: Connection, frame: Buffer): Promise<void> {
    const anonymous = connection.login === undefined;
    const node = await connection.receive(frame, this.certificate);
    if (node !== undefined) {
      if (this.script.onNode?.(node, connection) !== true) routine(node, connection);
    } else if (anonymous && connection.login !== undefined) {
      (this.script.onLogin ?? accept)(connection);
    }
  }
}
