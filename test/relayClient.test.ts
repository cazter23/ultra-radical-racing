import { afterEach, describe, expect, it, vi } from 'vitest';
import { probeRelay, RelayClient } from '../src/net/RelayClient';
import { NET_PROTOCOL_VERSION, type LobbyMessage, type RoomState } from '../src/net/protocol';
// @ts-expect-error ESM relay script without declaration file
import { startRelayServer } from '../scripts/mp-relay.mjs';

const car = { carId: 'shinkai-rs', slots: {} };
function message(client: RelayClient, type: LobbyMessage['type']): Promise<LobbyMessage> {
  return new Promise((resolve) => {
    const off = client.onJson(msg => { if (msg.type === type) { off(); resolve(msg); } });
  });
}
function state(client: RelayClient, accept: (room: RoomState) => boolean): Promise<RoomState> {
  if (client.roomState && accept(client.roomState)) return Promise.resolve(client.roomState);
  return new Promise(resolve => {
    const off = client.onJson(msg => {
      if (msg.type === 'room:state' && accept(msg.state)) { off(); resolve(msg.state); }
    });
  });
}

it('probes real WebSockets and runs four-player rooms, rematch, isolation and departures', async () => {
  const { server, port } = await startRelayServer(0);
  const base = `ws://127.0.0.1:${port}`;
  const clients = Array.from({ length: 6 }, () => new RelayClient());
  const [host, guest, p3, p4, extra, other] = clients;
  try {
    expect((await probeRelay(base)).ok).toBe(true);
    const room = await host.createRoom(base, 'Host', car, { aiCount: 0 });
    await guest.joinRoom(base, room.code, 'Guest', car);
    await p3.joinRoom(base, room.code, 'P3', car);
    await p4.joinRoom(base, room.code, 'P4', car);
    await expect(extra.joinRoom(base, room.code, 'Extra', car)).rejects.toThrow(/full/i);
    expect(extra.connected).toBe(false);
    await expect(extra.joinRoom(base, '0000', 'Extra', car)).rejects.toThrow(/not found/i);
    const isolated = await other.createRoom(base, 'Other', car);
    expect(isolated.code).not.toBe(room.code);
    for (const c of [guest, p3, p4]) c.sendJson({ type: 'lobby:ready', ready: true });
    await state(host, r => r.peers.length === 4 && r.peers.every(p => p.ready));
    for (let race = 0; race < 2; race++) {
      const loaded = message(guest, 'race:load');
      host.sendJson({ type: 'race:load', seed: race + 1, carMap: [],
        setup: { mode: 'race', trackId: 'test', entrants: [], laps: 1, difficulty: 'normal' } });
      await loaded;
      const hostLoaded = message(host, 'race:loaded');
      guest.sendJson({ type: 'race:loaded' });
      expect(await hostLoaded).toMatchObject({ peerId: guest.peerId });
      const go = message(guest, 'race:go');
      host.sendJson({ type: 'race:go', hostTime: 0 });
      await go;
      const event = new Promise<ArrayBuffer>(resolve => {
        const off = guest.onBinary(b => { off(); resolve(b); });
      });
      host.sendBinary(new Uint8Array([3, 1, 2]).buffer);
      expect(new Uint8Array(await event)).toEqual(new Uint8Array([3, 1, 2]));
      const lobby = message(guest, 'race:rematch');
      host.sendJson({ type: 'race:rematch', action: 'lobby' });
      await lobby;
      await state(guest, r => r.phase === 'lobby' && r.peers.filter(p => p.ready).length === 1);
    }
    expect(other.roomState?.peers).toHaveLength(1);
    const left = message(host, 'peer:left');
    const guestSawLeft = message(guest, 'peer:left');
    p4.close();
    expect(await left).toMatchObject({ isHost: false });
    await guestSawLeft;
    const hostLeft = message(guest, 'peer:left');
    host.close();
    expect(await hostLeft).toMatchObject({ isHost: true });
  } finally {
    clients.forEach(c => c.close());
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

class SilentSocket extends EventTarget {
  static OPEN = 1;
  static instances: SilentSocket[] = [];
  readyState = 0;
  binaryType = '';
  closed = false;
  constructor(_url: string) { super(); SilentSocket.instances.push(this); }
  send() {}
  close() { this.closed = true; this.readyState = 3; this.dispatchEvent(new Event('close')); }
  open() { this.readyState = 1; this.dispatchEvent(new Event('open')); }
}
describe('connection failures', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); SilentSocket.instances = []; });
  function setup() { vi.useFakeTimers(); vi.stubGlobal('WebSocket', SilentSocket); }

  it('closes a silent handshake at five seconds and permits retry', async () => {
    setup();
    const client = new RelayClient();
    const failed = expect(client.createRoom('wss://silent.example', 'P1', car)).rejects.toThrow(/timed out/);
    await vi.advanceTimersByTimeAsync(5000);
    await failed;
    expect(SilentSocket.instances[0].closed).toBe(true);
    const retried = expect(client.createRoom('wss://silent.example', 'P1', car)).rejects.toThrow(/cancelled/);
    client.close();
    await retried;
    expect(SilentSocket.instances[1].closed).toBe(true);
  });

  it('bounds the handshake and room response by one five-second deadline', async () => {
    setup();
    const client = new RelayClient();
    const failed = expect(client.createRoom('wss://silent.example', 'P1', car)).rejects.toThrow(/timed out/);
    await vi.advanceTimersByTimeAsync(4000);
    SilentSocket.instances[0].open();
    await vi.advanceTimersByTimeAsync(1000);
    await failed;
    expect(SilentSocket.instances[0].closed).toBe(true);
    expect(client.connected).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not report ready when WebSocket opens but never answers ping', async () => {
    setup();
    const result = probeRelay('wss://silent.example', 1000);
    SilentSocket.instances[0].open();
    await vi.advanceTimersByTimeAsync(1000);
    expect(await result).toMatchObject({ ok: false });
    expect(SilentSocket.instances[0].closed).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});

it('rejects room:create and room:join on mismatched protocolVersion', async () => {
  const { server, port } = await startRelayServer(0);
  const url = `ws://127.0.0.1:${port}`;
  const sendAndAwaitError = (payload: LobbyMessage) =>
    new Promise<LobbyMessage>((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(url);
      ws.addEventListener('open', () => ws.send(JSON.stringify(payload)));
      ws.addEventListener('message', (ev) => {
        settled = true;
        ws.close();
        resolve(JSON.parse(String(ev.data)) as LobbyMessage);
      });
      ws.addEventListener('close', () => {
        if (!settled) reject(new Error('WebSocket closed before sending response'));
      });
      ws.addEventListener('error', () => {
        if (!settled) {
          settled = true;
          reject(new Error('WebSocket error'));
        }
      });
    });

  const host = new RelayClient();
  try {
    const createErr = await sendAndAwaitError({
      type: 'room:create',
      name: 'OldClient',
      loadout: car,
      protocolVersion: NET_PROTOCOL_VERSION + 1,
    });
    expect(createErr).toMatchObject({ type: 'room:error', code: 'VERSION_MISMATCH' });

    const room = await host.createRoom(url, 'Host', car, { aiCount: 0 });
    expect(room.config.stockFairPlay).toBe(true);
    const joinErr = await sendAndAwaitError({
      type: 'room:join',
      code: room.code,
      name: 'OldGuest',
      loadout: car,
      protocolVersion: NET_PROTOCOL_VERSION + 1,
    });
    expect(joinErr).toMatchObject({ type: 'room:error', code: 'VERSION_MISMATCH' });
  } finally {
    host.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
