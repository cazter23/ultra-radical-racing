import { expect, it } from 'vitest';
import { EventBus, type GameEvents } from '../src/game/events';
import { buildMultiplayerSetup, buildRaceWorld } from '../src/game/raceSetup';
import { emptyInput } from '../src/input/Keyboard';
import { ClientSession } from '../src/net/ClientSession';
import { HostSession } from '../src/net/HostSession';
import { encodeClientInput, type LobbyMessage, type CarAssignment } from '../src/net/protocol';
import type { NetTransport } from '../src/net/RelayClient';
import { stepCars } from '../src/car/CarPhysics';

const carMap: CarAssignment[] = [
  { peerId: 0, playerIndex: 0, entrantIndex: 0 },
  { peerId: 1, playerIndex: 1, entrantIndex: 1 },
];
function transport(peerId: number) {
  const binary = new Set<(buf: ArrayBuffer) => void>();
  const json = new Set<(msg: LobbyMessage) => void>();
  const t: NetTransport = {
    peerId, isHost: peerId === 0, roomState: null,
    sendJson() {}, sendBinary() {},
    onBinary(fn) { binary.add(fn); return () => { binary.delete(fn); }; },
    onJson(fn) { json.add(fn); return () => { json.delete(fn); }; },
    onClose: () => () => {},
  };
  return { t, receive: (b: ArrayBuffer) => binary.forEach(fn => fn(b)),
    message: (m: LobbyMessage) => json.forEach(fn => fn(m)) };
}
function world(localPlayerIndex = 0) {
  return buildRaceWorld(buildMultiplayerSetup({ trackId: 'test', players: [{}, {}],
    aiCount: 0, laps: 1, difficulty: 'normal', seed: 10, localPlayerIndex }));
}

it('neutralizes every stale control and accepts fresh controls afterwards', () => {
  const tr = transport(0);
  const host = new HostSession(tr.t, carMap);
  const send = (seq: number) => tr.receive(encodeClientInput({ playerIndex: 1, seq,
    input: { throttle: 1, brake: 1, steer: 1, nitro: true, handbrake: true }, resetPressed: false }));
  try {
    send(1);
    expect(host.readRemoteInput(1).brake).toBe(1);
    expect(host.readRemoteInput(1, Date.now() + 1000)).toEqual(emptyInput());
    send(2);
    expect(host.readRemoteInput(1).handbrake).toBe(true);
  } finally { host.detach(); }
});

it('persists soft guest corrections in Rapier without a placement revision or lost interpolation', () => {
  const tr = transport(1), hostTr = transport(0);
  const client = new ClientSession(tr.t, carMap);
  const host = new HostSession(hostTr.t, carMap);
  const guestWorld = world(1), hostWorld = world();
  try {
    hostTr.t.sendBinary = tr.receive;
    const step = client.createStepSystem(guestWorld, emptyInput);
    guestWorld.race!.phase = 'racing';
    const p = guestWorld.player.phys;
    const auth = hostWorld.players[1].phys;
    auth.correctNetPose(p.x + 1, p.y, p.z, p.heading, 0, 0, 0);
    host.broadcastSnapshot(hostWorld);
    const rev = p.placementRevision;
    step.step!(1 / 120);
    const correctedX = p.x;
    expect(correctedX).toBeCloseTo(p.body.translation().x, 4);
    expect(correctedX).toBeGreaterThan(auth.x - 1 + 0.05);
    expect(p.placementRevision).toBe(rev);
    p.drive(emptyInput(), 1 / 120);
    stepCars(guestWorld.physics, [p], 1 / 120);
    expect(p.x).toBeCloseTo(correctedX, 4);

    const xDelta = p.x - p.prevX, hDelta = p.heading - p.prevHeading;
    p.correctNetPose(p.x + 0.3, p.y, p.z, p.heading + 0.1, p.vx, p.vy, p.vz);
    expect(p.x - p.prevX).toBeCloseTo(xDelta, 6);
    expect(p.heading - p.prevHeading).toBeCloseTo(hDelta, 6);
    expect(p.placementRevision).toBe(rev);
  } finally {
    client.detach(); host.detach(); guestWorld.physics.free(); hostWorld.physics.free();
  }
});

it('hard guest snaps synchronize the body and disconnects give the host an AI takeover', () => {
  const tr = transport(1), hostTr = transport(0);
  const client = new ClientSession(tr.t, carMap), host = new HostSession(hostTr.t, carMap);
  const guestWorld = world(1), hostWorld = world();
  const detach = host.attach(hostWorld, new EventBus<GameEvents>());
  try {
    hostTr.t.sendBinary = tr.receive;
    const step = client.createStepSystem(guestWorld, emptyInput);
    guestWorld.race!.phase = 'racing';
    const p = guestWorld.player.phys, auth = hostWorld.players[1].phys;
    auth.correctNetPose(p.x + 8, p.y, p.z, p.heading, 0, 0, 0);
    const rev = p.placementRevision;
    host.broadcastSnapshot(hostWorld);
    step.step!(1 / 120);
    expect(p.x).toBeCloseTo(auth.x, 4);
    expect(p.body.translation().x).toBeCloseTo(auth.x, 4);
    expect(p.placementRevision).toBe(rev + 1);
    hostTr.message({ type: 'peer:left', peerId: 1, isHost: false });
    expect(host.takeovers.has(hostWorld.players[1])).toBe(true);
  } finally {
    detach(); client.detach(); host.detach(); guestWorld.physics.free(); hostWorld.physics.free();
  }
});
