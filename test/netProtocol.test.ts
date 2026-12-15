import { describe, expect, it } from 'vitest';
import { SnapshotBuffer, type SampledCarPose } from '../src/net/interp';
import { NET, relayHealthHttpUrl, relayRoomWsUrl, resolveRelayUrl } from '../src/net/netConfig';
import {
  decodeClientInput,
  decodeRaceEvent,
  decodeWorldSnapshot,
  encodeClientInput,
  encodeRaceEvent,
  encodeWorldSnapshot,
  type LobbyMessage,
  type WorldSnapshotPacket,
} from '../src/net/protocol';
// @ts-expect-error ESM relay script without declaration file
import { startRelayServer } from '../scripts/mp-relay.mjs';

function openWs(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.binaryType = 'arraybuffer';
    ws.addEventListener('open', () => resolve(ws));
    ws.addEventListener('error', (e) => reject(e));
  });
}

function nextJson(ws: WebSocket, matchType?: string): Promise<LobbyMessage> {
  return new Promise((resolve) => {
    const handler = (ev: MessageEvent) => {
      if (typeof ev.data !== 'string') return;
      const msg = JSON.parse(ev.data) as LobbyMessage;
      if (!matchType || msg.type === matchType) {
        ws.removeEventListener('message', handler);
        resolve(msg);
      }
    };
    ws.addEventListener('message', handler);
  });
}

function nextBinary(ws: WebSocket): Promise<ArrayBuffer> {
  return new Promise((resolve) => {
    const handler = (ev: MessageEvent) => {
      if (typeof ev.data === 'string') return;
      ws.removeEventListener('message', handler);
      if (ev.data instanceof ArrayBuffer) resolve(ev.data);
      else if (ev.data instanceof Blob) void ev.data.arrayBuffer().then(resolve);
    };
    ws.addEventListener('message', handler);
  });
}

describe('Phase 3: network protocol, interpolation & local room relay', () => {
  it('resolves relay URLs cleanly across search flags, settings, and localhost defaults', () => {
    expect(resolveRelayUrl('?relay=wss://custom.example.com', 'wss://saved.example.com', 'localhost')).toBe('wss://custom.example.com');
    expect(resolveRelayUrl('', 'wss://saved.example.com', 'user.github.io')).toBe('wss://saved.example.com');
    expect(resolveRelayUrl('', '', 'localhost')).toBe('ws://localhost:8787');
    expect(resolveRelayUrl('', '', 'game.example', 'https://game.example')).toBe('wss://game.example');
    expect(resolveRelayUrl('?relay=wss://other.example', '', 'game.example', 'https://game.example')).toBe('wss://other.example');
    expect(relayRoomWsUrl('https://relay.example.com/', 'k9tx')).toBe('wss://relay.example.com/room/K9TX');
    expect(relayHealthHttpUrl('wss://relay.example.com/room/K9TX')).toBe('https://relay.example.com/health');
  });

  it('round-trips binary CLIENT_INPUT, WORLD_SNAPSHOT (8 cars), and RACE_EVENT packets', () => {
    const pkt = {
      playerIndex: 2,
      seq: 123456,
      input: { throttle: 0.8, brake: 0.2, steer: -0.65, nitro: true, handbrake: false },
      resetPressed: true,
    };
    const decodedIn = decodeClientInput(encodeClientInput(pkt))!;
    expect(decodedIn.playerIndex).toBe(2);
    expect(decodedIn.seq).toBe(123456);
    expect(decodedIn.input.throttle).toBeCloseTo(0.8, 3);
    expect(decodedIn.input.brake).toBeCloseTo(0.2, 3);
    expect(decodedIn.input.steer).toBeCloseTo(-0.65, 3);
    expect(decodedIn.input.nitro).toBe(true);
    expect(decodedIn.input.handbrake).toBe(false);
    expect(decodedIn.resetPressed).toBe(true);

    const snap: WorldSnapshotPacket = {
      hostTick: 960,
      raceElapsed: 8.0,
      racePhase: 'racing',
      countdownLeftCeil: 0,
      cars: Array.from({ length: 8 }, (_, i) => ({
        entrantIndex: i,
        x: i * 10.5,
        y: i * 0.25,
        z: -i * 4.5,
        heading: -Math.PI + i * 0.7,
        vx: 20 + i,
        vy: -0.5,
        vz: 15 - i,
        progress: 120 + i * 12,
        steer: (i - 3.5) / 4,
        nitro: (i + 1) / 8,
        gear: (i % 6) + 1,
        boosting: i % 2 === 0,
        drifting: i % 3 === 0,
        grounded: i !== 5,
        wrongWay: i === 7,
        aiTakeover: i === 6,
        placementRev: i + 1,
        position: 8 - i,
        lap: (i % 3) + 1,
      })),
    };
    const encodedSnap = encodeWorldSnapshot(snap);
    expect(encodedSnap.byteLength).toBe(12 + 8 * 40);
    const decodedSnap = decodeWorldSnapshot(encodedSnap)!;
    expect(decodedSnap.hostTick).toBe(960);
    expect(decodedSnap.racePhase).toBe('racing');
    expect(decodedSnap.cars).toHaveLength(8);
    expect(decodedSnap.cars[7].wrongWay).toBe(true);
    expect(decodedSnap.cars[6].aiTakeover).toBe(true);
    expect(decodedSnap.cars[5].grounded).toBe(false);
    expect(decodedSnap.cars[4].heading).toBeCloseTo(snap.cars[4].heading, 4);

    const ev = {
      kind: 'raceFinish' as const,
      results: [{ entrantIndex: 4, position: 1, finishTime: 41.25, progress: 3000, lapTimes: [41.25] }],
    };
    expect(decodeRaceEvent(encodeRaceEvent(ev))).toEqual(ev);
  });

  it('interpolates poses, wraps heading across +-PI, caps extrapolation, and flags placementRev snaps', () => {
    const buf = new SnapshotBuffer(6);
    const makeSnap = (tick: number, x: number, heading: number, rev: number): WorldSnapshotPacket => ({
      hostTick: tick,
      raceElapsed: tick / 120,
      racePhase: 'racing',
      countdownLeftCeil: 0,
      cars: [{
        entrantIndex: 1,
        x,
        y: 0,
        z: 0,
        heading,
        vx: 20,
        vy: 0,
        vz: 0,
        progress: x,
        steer: 0,
        nitro: 1,
        gear: 3,
        boosting: false,
        drifting: false,
        grounded: true,
        wrongWay: false,
        aiTakeover: false,
        placementRev: rev,
        position: 1,
        lap: 1,
      }],
    });

    buf.push(makeSnap(120, 10, Math.PI - 0.1, 1), 1.0);
    buf.push(makeSnap(240, 30, -Math.PI + 0.1, 1), 2.0);
    const out: SampledCarPose = {
      x: 0, y: 0, z: 0, heading: 0, vx: 0, vy: 0, vz: 0,
      steer: 0, nitro: 0, gear: 1, boosting: false, drifting: false, grounded: true, placementRev: 0, snap: false,
    };

    // Halfway between t=1.0s and t=2.0s: x = 20, heading crosses +-PI cleanly near PI
    expect(buf.sampleCar(1, 1.5, out)).toBe(true);
    expect(out.x).toBeCloseTo(20, 4);
    expect(Math.abs(Math.abs(out.heading) - Math.PI)).toBeLessThan(0.01);
    expect(out.snap).toBe(false);

    // Extrapolation capped at NET.maxExtrapMs
    expect(buf.sampleCar(1, 2.0 + 1.0, out)).toBe(true);
    expect(out.x).toBeCloseTo(30 + 20 * (NET.maxExtrapMs / 1000), 4);

    // placementRev jump forces snap = true without blending
    buf.push(makeSnap(252, 99, 0.5, 2), 2.1);
    expect(buf.sampleCar(1, 2.05, out)).toBe(true);
    expect(out.x).toBe(99);
    expect(out.snap).toBe(true);
  });

  it('runs full Host + Guest room lifecycle and binary forwarding over scripts/mp-relay.mjs', async () => {
    const { server, port } = await startRelayServer(0);
    const baseUrl = `ws://127.0.0.1:${port}`;
    let hostWs: WebSocket | undefined;
    let guestWs: WebSocket | undefined;
    try {
      hostWs = await openWs(`${baseUrl}/room/TEST`);
      const hostJoinedP = nextJson(hostWs, 'room:joined');
      const hostStateP = nextJson(hostWs, 'room:state');
      hostWs.send(JSON.stringify({
        type: 'room:create',
        code: 'TEST',
        name: 'Alice',
        loadout: { carId: 'shinkai-rs', slots: {} },
      }));
      const hostJoined = await hostJoinedP as Extract<LobbyMessage, { type: 'room:joined' }>;
      const hostState = await hostStateP as Extract<LobbyMessage, { type: 'room:state' }>;
      expect(hostJoined.peerId).toBe(0);
      expect(hostState.state.code).toBe('TEST');

      // Guest joins
      guestWs = await openWs(`${baseUrl}/room/TEST`);
      const guestJoinedP = nextJson(guestWs, 'room:joined');
      const hostSawGuestP = nextJson(hostWs, 'room:state');
      guestWs.send(JSON.stringify({
        type: 'room:join',
        code: 'TEST',
        name: 'Bob',
        loadout: { carId: 'kanjo-r', slots: {} },
      }));
      const guestJoined = await guestJoinedP as Extract<LobbyMessage, { type: 'room:joined' }>;
      const hostSawGuest = await hostSawGuestP as Extract<LobbyMessage, { type: 'room:state' }>;
      expect(guestJoined.peerId).toBe(1);
      expect(hostSawGuest.state.peers).toHaveLength(2);

      // Binary CLIENT_INPUT: Guest -> Host
      const hostGotInputP = nextBinary(hostWs);
      guestWs.send(encodeClientInput({
        playerIndex: 1,
        seq: 42,
        input: { throttle: 1, brake: 0, steer: 0.5, nitro: true, handbrake: false },
        resetPressed: false,
      }));
      const decodedIn = decodeClientInput(await hostGotInputP)!;
      expect(decodedIn.playerIndex).toBe(1);
      expect(decodedIn.seq).toBe(42);
      expect(decodedIn.input.steer).toBeCloseTo(0.5, 3);

      // Binary WORLD_SNAPSHOT: Host -> Guest
      const guestGotSnapP = nextBinary(guestWs);
      hostWs.send(encodeWorldSnapshot({
        hostTick: 120,
        raceElapsed: 1.0,
        racePhase: 'racing',
        countdownLeftCeil: 0,
        cars: [{
          entrantIndex: 0, x: 5, y: 0, z: 10, heading: 0.2, vx: 12, vy: 0, vz: 25,
          progress: 50, steer: 0, nitro: 1, gear: 2, boosting: false, drifting: false,
          grounded: true, wrongWay: false, aiTakeover: false, placementRev: 1, position: 1, lap: 1,
        }],
      }));
      const decodedSnap = decodeWorldSnapshot(await guestGotSnapP)!;
      expect(decodedSnap.cars[0].progress).toBeCloseTo(50, 4);

      // Guest disconnects -> Host gets peer:left
      const peerLeftP = nextJson(hostWs, 'peer:left');
      guestWs.close();
      const left = await peerLeftP as Extract<LobbyMessage, { type: 'peer:left' }>;
      expect(left.peerId).toBe(1);
      expect(left.isHost).toBe(false);
    } finally {
      hostWs?.close();
      guestWs?.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
