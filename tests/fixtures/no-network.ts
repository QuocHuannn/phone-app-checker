// Preloaded (`node --import`) into programs under test: every connection is refused and written down, so that a test
// can never reach a messaging platform and can tell that something tried.
import { appendFileSync } from 'node:fs';
import { Socket } from 'node:net';
import { Socket as DatagramSocket } from 'node:dgram';

const log = process.env.NETWORK_LOG;

function refuse(what: string): never {
  if (log !== undefined) appendFileSync(log, `${what}\n`);
  throw new Error(`the network is off in this test (${what})`);
}

Socket.prototype.connect = function connect(...args: unknown[]) {
  return refuse(`connect ${JSON.stringify(args[0])}`);
};
DatagramSocket.prototype.send = function send() {
  return refuse('datagram');
};
