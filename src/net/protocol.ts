import type { RaceDifficulty } from '../ai/aiConfig';
import type { CarLoadout } from '../car/customization';
import type { DriveInput } from '../input/Keyboard';
import type { RaceSetup } from '../game/raceSetup';
import type { LookPresetId } from '../render/lookPresets';

export const NET_PROTOCOL_VERSION = 1;

export const PACKET_CLIENT_INPUT = 0x01;
export const PACKET_WORLD_SNAPSHOT = 0x02;
export const PACKET_RACE_EVENT = 0x03;

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

export interface LobbyConfig {
  trackId: string;
  laps: number;
  difficulty: RaceDifficulty;
  look: LookPresetId;
  aiCount: number;
  mpCatchup: boolean;
  /** When true (default), performance tunes are equalized to stock while keeping cosmetics. */
  stockFairPlay?: boolean;
}

export interface LobbyPeer {
  peerId: number;
  name: string;
  loadout: CarLoadout;
  ready: boolean;
  rttMs: number;
}

export interface RoomState {
  code: string;
  hostId: number;
  phase: 'lobby' | 'racing';
  config: LobbyConfig;
  peers: LobbyPeer[];
}

export interface CarAssignment {
  entrantIndex: number;
  playerIndex?: number;
  peerId: number | 'ai';
}

export type LobbyMessage =
  | { type: 'room:create'; code?: string; name: string; loadout: CarLoadout; config?: Partial<LobbyConfig>; protocolVersion?: number }
  | { type: 'room:join'; code: string; name: string; loadout: CarLoadout; protocolVersion?: number }
  | { type: 'room:joined'; peerId: number; code: string }
  | { type: 'room:state'; state: RoomState }
  | { type: 'room:error'; code: string; message: string }
  | { type: 'lobby:config'; config: Partial<LobbyConfig> }
  | { type: 'lobby:car'; loadout: CarLoadout }
  | { type: 'lobby:ready'; ready: boolean }
  | { type: 'race:load'; setup: RaceSetup; seed: number; carMap: CarAssignment[] }
  | { type: 'race:loaded'; peerId?: number }
  | { type: 'race:go'; hostTime: number }
  | { type: 'race:rematch'; action: 'rematch' | 'lobby' }
  | { type: 'net:ping'; t0: number; rttMs?: number }
  | { type: 'net:pong'; t0: number; serverNow: number }
  | { type: 'peer:left'; peerId: number; isHost: boolean };

export interface ClientInputPacket {
  playerIndex: number;
  seq: number;
  input: DriveInput;
  resetPressed: boolean;
}

export interface SnapshotCarState {
  entrantIndex: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  vx: number;
  vy: number;
  vz: number;
  progress: number;
  steer: number;
  nitro: number;
  gear: number;
  boosting: boolean;
  drifting: boolean;
  grounded: boolean;
  wrongWay: boolean;
  aiTakeover: boolean;
  placementRev: number;
  position: number;
  lap: number;
}

export interface WorldSnapshotPacket {
  hostTick: number;
  raceElapsed: number;
  racePhase: 'countdown' | 'racing' | 'finished';
  countdownLeftCeil: number;
  cars: SnapshotCarState[];
}

export type RaceEventPacket =
  | { kind: 'countdown'; secondsLeft: number }
  | { kind: 'raceStart' }
  | { kind: 'lapComplete'; entrantIndex: number; lap: number; lapTime: number }
  | { kind: 'carFinished'; entrantIndex: number; position: number; time: number }
  | { kind: 'wallHit'; entrantIndex: number; impact: number }
  | { kind: 'carHit'; aIndex: number; bIndex: number; impulse: number }
  | { kind: 'wrongWay'; entrantIndex: number; on: boolean }
  | {
      kind: 'raceFinish';
      results: {
        entrantIndex: number;
        position: number;
        finishTime: number | null;
        progress: number;
        lapTimes: number[];
      }[];
    };

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Encodes a compact 14-byte `CLIENT_INPUT` binary packet. Node-safe. */
export function encodeClientInput(pkt: ClientInputPacket): ArrayBuffer {
  const buf = new ArrayBuffer(14);
  const view = new DataView(buf);
  view.setUint8(0, PACKET_CLIENT_INPUT);
  view.setUint8(1, pkt.playerIndex & 0xff);
  view.setUint32(2, pkt.seq >>> 0, true);
  view.setUint16(6, Math.round(clamp(pkt.input.throttle, 0, 1) * 65535), true);
  view.setUint16(8, Math.round(clamp(pkt.input.brake, 0, 1) * 65535), true);
  view.setInt16(10, Math.round(clamp(pkt.input.steer, -1, 1) * 32767), true);
  const flags =
    (pkt.input.nitro ? 1 : 0)
    | (pkt.input.handbrake ? 2 : 0)
    | (pkt.resetPressed ? 4 : 0);
  view.setUint8(12, flags);
  view.setUint8(13, 0);
  return buf;
}

/** Decodes a 14-byte `CLIENT_INPUT` binary packet, or null if malformed. Node-safe. */
export function decodeClientInput(buf: ArrayBuffer | Uint8Array): ClientInputPacket | null {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (bytes.byteLength < 14 || bytes[0] !== PACKET_CLIENT_INPUT) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const flags = view.getUint8(12);
  return {
    playerIndex: view.getUint8(1),
    seq: view.getUint32(2, true),
    input: {
      throttle: view.getUint16(6, true) / 65535,
      brake: view.getUint16(8, true) / 65535,
      steer: view.getInt16(10, true) / 32767,
      nitro: (flags & 1) !== 0,
      handbrake: (flags & 2) !== 0,
    },
    resetPressed: (flags & 4) !== 0,
  };
}

const SNAPSHOT_HEADER = 12;
const SNAPSHOT_CAR_BYTES = 40;
const PHASE_TO_BYTE: Record<WorldSnapshotPacket['racePhase'], number> = {
  countdown: 0,
  racing: 1,
  finished: 2,
};
const BYTE_TO_PHASE: readonly WorldSnapshotPacket['racePhase'][] = ['countdown', 'racing', 'finished'];

/** Encodes `WORLD_SNAPSHOT` (`12 + N * 40` bytes). Node-safe. */
export function encodeWorldSnapshot(snap: WorldSnapshotPacket): ArrayBuffer {
  const carCount = Math.min(255, snap.cars.length);
  const buf = new ArrayBuffer(SNAPSHOT_HEADER + carCount * SNAPSHOT_CAR_BYTES);
  const view = new DataView(buf);
  view.setUint8(0, PACKET_WORLD_SNAPSHOT);
  view.setUint8(1, PHASE_TO_BYTE[snap.racePhase] ?? 0);
  view.setUint8(2, clamp(Math.round(snap.countdownLeftCeil), 0, 255));
  view.setUint8(3, carCount);
  view.setUint32(4, snap.hostTick >>> 0, true);
  view.setFloat32(8, snap.raceElapsed, true);

  let off = SNAPSHOT_HEADER;
  for (let i = 0; i < carCount; i++) {
    const c = snap.cars[i];
    view.setFloat32(off + 0, c.x, true);
    view.setFloat32(off + 4, c.y, true);
    view.setFloat32(off + 8, c.z, true);
    view.setFloat32(off + 12, c.heading, true);
    view.setFloat32(off + 16, c.vx, true);
    view.setFloat32(off + 20, c.vy, true);
    view.setFloat32(off + 24, c.vz, true);
    view.setFloat32(off + 28, c.progress, true);
    view.setInt8(off + 32, Math.round(clamp(c.steer, -1, 1) * 127));
    view.setUint8(off + 33, Math.round(clamp(c.nitro, 0, 1) * 255));
    view.setUint8(off + 34, clamp(c.gear, 0, 255));
    const flags =
      (c.boosting ? 1 : 0)
      | (c.drifting ? 2 : 0)
      | (c.grounded ? 4 : 0)
      | (c.wrongWay ? 8 : 0)
      | (c.aiTakeover ? 16 : 0);
    view.setUint8(off + 35, flags);
    view.setUint8(off + 36, c.placementRev & 0xff);
    view.setUint8(off + 37, c.position & 0xff);
    view.setUint8(off + 38, c.lap & 0xff);
    view.setUint8(off + 39, c.entrantIndex & 0xff);
    off += SNAPSHOT_CAR_BYTES;
  }
  return buf;
}

/** Decodes `WORLD_SNAPSHOT` packet, or null if malformed. Node-safe. */
export function decodeWorldSnapshot(buf: ArrayBuffer | Uint8Array): WorldSnapshotPacket | null {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (bytes.byteLength < SNAPSHOT_HEADER || bytes[0] !== PACKET_WORLD_SNAPSHOT) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const racePhase = BYTE_TO_PHASE[view.getUint8(1)] ?? 'racing';
  const countdownLeftCeil = view.getUint8(2);
  const carCount = view.getUint8(3);
  if (bytes.byteLength < SNAPSHOT_HEADER + carCount * SNAPSHOT_CAR_BYTES) return null;
  const hostTick = view.getUint32(4, true);
  const raceElapsed = view.getFloat32(8, true);

  const cars: SnapshotCarState[] = [];
  let off = SNAPSHOT_HEADER;
  for (let i = 0; i < carCount; i++) {
    const flags = view.getUint8(off + 35);
    cars.push({
      x: view.getFloat32(off + 0, true),
      y: view.getFloat32(off + 4, true),
      z: view.getFloat32(off + 8, true),
      heading: view.getFloat32(off + 12, true),
      vx: view.getFloat32(off + 16, true),
      vy: view.getFloat32(off + 20, true),
      vz: view.getFloat32(off + 24, true),
      progress: view.getFloat32(off + 28, true),
      steer: view.getInt8(off + 32) / 127,
      nitro: view.getUint8(off + 33) / 255,
      gear: view.getUint8(off + 34),
      boosting: (flags & 1) !== 0,
      drifting: (flags & 2) !== 0,
      grounded: (flags & 4) !== 0,
      wrongWay: (flags & 8) !== 0,
      aiTakeover: (flags & 16) !== 0,
      placementRev: view.getUint8(off + 36),
      position: view.getUint8(off + 37),
      lap: view.getUint8(off + 38),
      entrantIndex: view.getUint8(off + 39),
    });
    off += SNAPSHOT_CAR_BYTES;
  }
  return { hostTick, raceElapsed, racePhase, countdownLeftCeil, cars };
}

const textEnc = new TextEncoder();
const textDec = new TextDecoder();

/** Encodes a reliable discrete `RACE_EVENT` packet (`0x03` + UTF-8 JSON). Node-safe. */
export function encodeRaceEvent(ev: RaceEventPacket): ArrayBuffer {
  const jsonBytes = textEnc.encode(JSON.stringify(ev));
  const out = new Uint8Array(1 + jsonBytes.byteLength);
  out[0] = PACKET_RACE_EVENT;
  out.set(jsonBytes, 1);
  return out.buffer;
}

/** Decodes a `RACE_EVENT` packet, or null if malformed. Node-safe. */
export function decodeRaceEvent(buf: ArrayBuffer | Uint8Array): RaceEventPacket | null {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (bytes.byteLength < 2 || bytes[0] !== PACKET_RACE_EVENT) return null;
  try {
    return JSON.parse(textDec.decode(bytes.subarray(1))) as RaceEventPacket;
  } catch {
    return null;
  }
}
