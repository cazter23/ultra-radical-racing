import type { GameBus } from '../game/events';
import { resetLateral } from '../game/resetSpot';
import type { CarEntity, World } from '../game/world';
import { emptyInput, type DriveInput } from '../input/Keyboard';
import { NetworkRoute } from '../track/NetworkRoute';
import { NET } from './netConfig';
import {
  decodeClientInput,
  encodeRaceEvent,
  encodeWorldSnapshot,
  type CarAssignment,
  type LobbyMessage,
  type RaceEventPacket,
  type SnapshotCarState,
} from './protocol';
import type { NetTransport } from './RelayClient';

interface BufferedRemoteInput {
  input: DriveInput;
  lastSeq: number;
  lastRecvMs: number;
  resetQueued: boolean;
}

/**
 * Host-authoritative session bridge:
 * - Receives binary `CLIENT_INPUT` from remote guests and feeds `drivingSystem`
 * - Handles guest `R` resets safely on the host's authoritative `World`
 * - Hands disconnected guests seamlessly to `AIDriver` (`takeovers`)
 * - Broadcasts binary `WORLD_SNAPSHOT` (25 Hz) and discrete `RACE_EVENT` packets
 */
export class HostSession {
  readonly kind = 'host' as const;
  readonly localPlayerIndex: number;
  readonly takeovers = new Set<CarEntity>();
  readonly peerToPlayer = new Map<number, number>();
  private readonly remoteInputs = new Map<number, BufferedRemoteInput>();
  private readonly loadedPeers = new Set<number>();
  private readonly expectedGuests = new Set<number>();
  private unsubs: (() => void)[] = [];
  private world: World | null = null;
  private hostTick = 0;
  private snapAcc = 0;
  private readyResolve: (() => void) | null = null;

  constructor(
    readonly transport: NetTransport,
    readonly carMap: readonly CarAssignment[],
  ) {
    const hostPeerId = transport.roomState?.hostId ?? 0;
    let hostPIdx = 0;
    for (const entry of carMap) {
      if (typeof entry.peerId === 'number' && entry.playerIndex !== undefined) {
        this.peerToPlayer.set(entry.peerId, entry.playerIndex);
        if (entry.peerId === hostPeerId) hostPIdx = entry.playerIndex;
        else {
          this.expectedGuests.add(entry.peerId);
          this.remoteInputs.set(entry.playerIndex, {
            input: emptyInput(),
            lastSeq: 0,
            lastRecvMs: 0,
            resetQueued: false,
          });
        }
      }
    }
    this.localPlayerIndex = hostPIdx;

    this.unsubs.push(
      transport.onBinary((buf) => this.handleBinary(buf)),
      transport.onJson((msg) => this.handleJson(msg)),
    );
  }

  private handleBinary(buf: ArrayBuffer) {
    const pkt = decodeClientInput(buf);
    if (!pkt) return;
    const slot = this.remoteInputs.get(pkt.playerIndex);
    if (!slot) return;
    if ((pkt.seq - slot.lastSeq) >>> 0 < 0x80000000 || slot.lastSeq === 0) {
      slot.lastSeq = pkt.seq;
      slot.input.throttle = pkt.input.throttle;
      slot.input.brake = pkt.input.brake;
      slot.input.steer = pkt.input.steer;
      slot.input.nitro = pkt.input.nitro;
      slot.input.handbrake = pkt.input.handbrake;
      slot.lastRecvMs = Date.now();
    }
    if (pkt.resetPressed) slot.resetQueued = true;
  }

  private handleJson(msg: LobbyMessage) {
    if (msg.type === 'race:loaded' && msg.peerId !== undefined) {
      this.loadedPeers.add(msg.peerId);
      if (this.allGuestsLoaded()) this.readyResolve?.();
    } else if (msg.type === 'peer:left' && !msg.isHost) {
      this.expectedGuests.delete(msg.peerId);
      const pIdx = this.peerToPlayer.get(msg.peerId);
      if (pIdx !== undefined && this.world) {
        const car = this.world.players[pIdx];
        if (car) this.takeovers.add(car);
      }
      if (this.allGuestsLoaded()) this.readyResolve?.();
    }
  }

  private allGuestsLoaded(): boolean {
    for (const peerId of this.expectedGuests) {
      if (!this.loadedPeers.has(peerId)) return false;
    }
    return true;
  }

  /** Waits until all connected guests have loaded their race world (or `NET.loadTimeoutSec` elapses). */
  async waitForGuestsReady(signal?: AbortSignal): Promise<void> {
    if (this.allGuestsLoaded()) {
      this.transport.sendJson({ type: 'race:go', hostTime: 0 });
      return;
    }
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', done);
        this.readyResolve = null;
        resolve();
      };
      this.readyResolve = done;
      const timer = setTimeout(done, NET.loadTimeoutSec * 1000);
      signal?.addEventListener('abort', done);
    });
    if (!signal?.aborted) {
      this.transport.sendJson({ type: 'race:go', hostTime: 0 });
    }
  }

  /** Reads latest remote guest input; decays controls to neutral if input stops arriving. */
  readRemoteInput(playerIndex: number, nowMs = Date.now()): DriveInput {
    const slot = this.remoteInputs.get(playerIndex);
    if (!slot) return emptyInput();
    if (slot.lastRecvMs > 0 && nowMs - slot.lastRecvMs > NET.staleInputMs) {
      slot.input.throttle = 0;
      slot.input.brake = 0;
      slot.input.steer = 0;
      slot.input.nitro = false;
      slot.input.handbrake = false;
    }
    return slot.input;
  }

  private sendEvent(ev: RaceEventPacket) {
    this.transport.sendBinary(encodeRaceEvent(ev));
  }

  /** Hooks into the authoritative `World` + `EventBus` for one race lifetime. */
  attach(world: World, bus: GameBus): () => void {
    this.world = world;
    this.hostTick = 0;
    this.snapAcc = 0;
    this.takeovers.clear();
    const indexOfCar = new Map<CarEntity, number>();
    world.cars.forEach((c, idx) => indexOfCar.set(c, idx));

    const offEvents = [
      bus.on('countdown', ({ secondsLeft }) => this.sendEvent({ kind: 'countdown', secondsLeft })),
      bus.on('raceStart', () => this.sendEvent({ kind: 'raceStart' })),
      bus.on('lapComplete', ({ car, lap, lapTime }) => {
        const entrantIndex = indexOfCar.get(car);
        if (entrantIndex !== undefined) this.sendEvent({ kind: 'lapComplete', entrantIndex, lap, lapTime });
      }),
      bus.on('carFinished', ({ car, position, time }) => {
        const entrantIndex = indexOfCar.get(car);
        if (entrantIndex !== undefined) this.sendEvent({ kind: 'carFinished', entrantIndex, position, time });
      }),
      bus.on('wallHit', ({ car, impact }) => {
        const entrantIndex = indexOfCar.get(car);
        if (entrantIndex !== undefined && impact > 2.5) this.sendEvent({ kind: 'wallHit', entrantIndex, impact });
      }),
      bus.on('carHit', ({ a, b, impulse }) => {
        const aIndex = indexOfCar.get(a);
        const bIndex = indexOfCar.get(b);
        if (aIndex !== undefined && bIndex !== undefined && impulse > 1.5) {
          this.sendEvent({ kind: 'carHit', aIndex, bIndex, impulse });
        }
      }),
      bus.on('wrongWay', ({ car, on }) => {
        const entrantIndex = indexOfCar.get(car);
        if (entrantIndex !== undefined) this.sendEvent({ kind: 'wrongWay', entrantIndex, on });
      }),
      bus.on('raceFinish', ({ results }) => {
        this.sendEvent({
          kind: 'raceFinish',
          results: results.map((r) => ({
            entrantIndex: indexOfCar.get(r.car) ?? 0,
            position: r.position,
            finishTime: r.finishTime,
            progress: r.progress,
            lapTimes: [...r.lapTimes],
          })),
        });
      }),
    ];

    return () => {
      for (const off of offEvents) off();
      this.world = null;
    };
  }

  /** Runs once per authoritative 120 Hz step: applies pending remote resets and emits snapshots at 25 Hz. */
  afterFixedStep(dt: number): void {
    const world = this.world;
    if (!world) return;
    this.hostTick++;

    if (world.race?.phase !== 'countdown') {
      for (const [playerIndex, slot] of this.remoteInputs) {
        if (!slot.resetQueued) continue;
        slot.resetQueued = false;
        const pCar = world.players[playerIndex];
        if (!pCar) continue;
        const p = pCar.phys;
        const splitId = world.track instanceof NetworkRoute
          ? world.track.legalSplitIdForHint(p.routeProjection.hint)
          : undefined;
        p.placeAt(p.s, resetLateral(world, p, p.s), splitId);
      }
    } else {
      for (const slot of this.remoteInputs.values()) slot.resetQueued = false;
    }

    this.snapAcc += dt;
    const interval = 1 / Math.max(1, NET.snapshotHz);
    if (this.snapAcc >= interval) {
      this.snapAcc -= interval;
      this.broadcastSnapshot(world);
    }
  }

  broadcastSnapshot(world: World): void {
    const race = world.race;
    const cars: SnapshotCarState[] = world.cars.map((car, idx) => {
      const p = car.phys;
      const st = race?.cars.get(car);
      const gear = world.drivetrains.get(car)?.gear ?? 1;
      const meta = car.role === 'player' ? race?.byPlayer.get(car) : undefined;
      return {
        entrantIndex: idx,
        x: p.x,
        y: p.y,
        z: p.z,
        heading: p.heading,
        vx: p.vx,
        vy: p.vy,
        vz: p.vz,
        progress: st?.progress ?? 0,
        steer: p.steer,
        nitro: p.nitro,
        gear,
        boosting: p.boosting,
        drifting: p.drifting,
        grounded: p.grounded,
        wrongWay: meta?.wrongWay ?? false,
        aiTakeover: this.takeovers.has(car),
        placementRev: p.placementRevision & 0xff,
        position: st?.position ?? idx + 1,
        lap: st?.lap ?? 1,
      };
    });

    this.transport.sendBinary(encodeWorldSnapshot({
      hostTick: this.hostTick,
      raceElapsed: race?.elapsed ?? 0,
      racePhase: race?.phase ?? 'countdown',
      countdownLeftCeil: Math.ceil(race?.countdownLeft ?? 0),
      cars,
    }));
  }

  /** Detaches session listeners at race end while keeping the underlying room connection alive. */
  detach(): void {
    for (const off of this.unsubs) off();
    this.unsubs = [];
    this.world = null;
    this.readyResolve = null;
  }
}
