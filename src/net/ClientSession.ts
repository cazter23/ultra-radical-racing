import { senseCars, stepCars } from '../car/CarPhysics';
import { createDrivetrain, displayRpm, presentationSpeed, stepDrivetrain } from '../car/drivetrain';
import type { GameBus } from '../game/events';
import { RACE } from '../game/raceConfig';
import type { System } from '../game/system';
import type { CarRaceState, PlayerRaceMeta, RaceResult, RaceState } from '../game/systems/race';
import type { CarEntity, World } from '../game/world';
import type { DriveInput } from '../input/Keyboard';
import { lerpAngle, SnapshotBuffer, type SampledCarPose } from './interp';
import { NET } from './netConfig';
import {
  decodeRaceEvent,
  decodeWorldSnapshot,
  encodeClientInput,
  PACKET_RACE_EVENT,
  PACKET_WORLD_SNAPSHOT,
  type CarAssignment,
  type LobbyMessage,
  type RaceEventPacket,
  type WorldSnapshotPacket,
} from './protocol';
import type { NetTransport } from './RelayClient';

/**
 * Guest client session bridge:
 * - Sends `CLIENT_INPUT` at `NET.inputSendHz`
 * - Runs local prediction on `world.player` for 0 ms steering latency + smooth host reconciliation
 * - Interpolates all remote cars & AI from buffered snapshots at ~90 ms delay
 * - Syncs `world.race` / `world.drivetrains` and emits host `RACE_EVENT`s onto local `bus`
 */
export class ClientSession {
  readonly kind = 'client' as const;
  readonly localPlayerIndex: number;
  readonly localEntrantIndex: number;
  readonly buffer = new SnapshotBuffer(10);
  private readonly eventQueue: RaceEventPacket[] = [];
  private unsubs: (() => void)[] = [];
  private inputSeq = 0;
  private sendAcc = 0;
  private resetPending = false;
  private lastLocalPlacementRev = -1;
  private readonly lastRemotePlacementRev = new Map<number, number>();
  private latestSnapshot: WorldSnapshotPacket | null = null;
  private interpHostTime = 0;
  private hasSyncedTime = false;
  private goPromiseResolve: (() => void) | null = null;
  private goReceived = false;

  private readonly sampleOut: SampledCarPose = {
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    steer: 0,
    nitro: 1,
    gear: 1,
    boosting: false,
    drifting: false,
    grounded: true,
    placementRev: 0,
    snap: false,
  };

  constructor(
    readonly transport: NetTransport,
    carMap: readonly CarAssignment[],
  ) {
    const myPeerId = transport.peerId;
    const mine = carMap.find((c) => c.peerId === myPeerId);
    this.localPlayerIndex = mine?.playerIndex ?? 0;
    this.localEntrantIndex = mine?.entrantIndex ?? 0;

    this.unsubs.push(
      transport.onBinary((buf) => this.handleBinary(buf)),
      transport.onJson((msg) => this.handleJson(msg)),
    );
  }

  private handleBinary(buf: ArrayBuffer) {
    const bytes = new Uint8Array(buf);
    if (bytes.length < 1) return;
    if (bytes[0] === PACKET_WORLD_SNAPSHOT) {
      const snap = decodeWorldSnapshot(bytes);
      if (!snap) return;
      this.latestSnapshot = snap;
      this.buffer.push(snap, performance.now() / 1000);
      if (!this.hasSyncedTime) {
        this.interpHostTime = snap.hostTick / 120;
        this.hasSyncedTime = true;
      }
    } else if (bytes[0] === PACKET_RACE_EVENT) {
      const ev = decodeRaceEvent(bytes);
      if (ev) this.eventQueue.push(ev);
    }
  }

  private handleJson(msg: LobbyMessage) {
    if (msg.type === 'race:go') {
      this.goReceived = true;
      this.goPromiseResolve?.();
    }
  }

  /** Announces `race:loaded` and waits for the host's synchronized `race:go` (capped at timeout). */
  async signalLoadedAndWait(signal?: AbortSignal): Promise<void> {
    this.transport.sendJson({ type: 'race:loaded' });
    if (this.goReceived) return;
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', done);
        this.goPromiseResolve = null;
        resolve();
      };
      this.goPromiseResolve = done;
      const timer = setTimeout(done, (NET.loadTimeoutSec + 2) * 1000);
      signal?.addEventListener('abort', done);
    });
  }

  queueReset(): void {
    this.resetPending = true;
  }

  /** Replaces `createStepSystems` on Guest PCs: runs local car prediction + input streaming + reconciliation. */
  createStepSystem(world: World, readLocalInput: () => DriveInput): System {
    const localCar = world.player;
    const singleCarList = [localCar.phys];

    // Seed initial `world.race` cleanly so HUD never sees null on frame 0.
    const carsMap = new Map<CarEntity, CarRaceState>();
    const byPlayer = new Map<CarEntity, PlayerRaceMeta>();
    const standings: CarRaceState[] = world.cars.map((car, idx) => {
      const st: CarRaceState = {
        car,
        progress: 0,
        lap: 1,
        lapTimes: [],
        finishTime: null,
        position: idx + 1,
      };
      carsMap.set(car, st);
      if (car.role === 'player') {
        byPlayer.set(car, { wrongWay: false, gapAhead: null, gapBehind: null });
      }
      return st;
    });
    const initialRace: RaceState = {
      phase: 'countdown',
      countdownLeft: RACE.countdownSeconds,
      elapsed: 0,
      gapAhead: null,
      gapBehind: null,
      wrongWay: false,
      byPlayer,
      cars: carsMap,
      standings,
      results: null,
    };
    world.race = initialRace;

    return {
      step: (dt) => {
        const input = readLocalInput();
        world.inputs.set(localCar, input);

        this.sendAcc += dt;
        const sendInterval = 1 / Math.max(1, NET.inputSendHz);
        if (this.sendAcc >= sendInterval) {
          this.sendAcc -= sendInterval;
          this.transport.sendBinary(encodeClientInput({
            playerIndex: this.localPlayerIndex,
            seq: ++this.inputSeq,
            input,
            resetPressed: this.resetPending,
          }));
          this.resetPending = false;
        }

        const race = world.race!;
        if (race.phase === 'racing' && carsMap.get(localCar)?.finishTime === null) {
          localCar.phys.drive(input, dt);
          stepCars(world.physics, singleCarList, dt);
          senseCars(singleCarList, dt);

          let train = world.drivetrains.get(localCar);
          if (!train) {
            train = createDrivetrain();
            world.drivetrains.set(localCar, train);
          }
          stepDrivetrain(train, presentationSpeed(localCar.phys.speed, localCar.phys.stats), input.throttle, dt);
        }

        // Reconcile local car against latest authoritative snapshot from Host.
        const auth = this.buffer.latest?.byEntrant.get(this.localEntrantIndex);
        if (!auth) return;
        const p = localCar.phys;
        if (race.phase === 'countdown') {
          p.applyNetPose(
            auth.x, auth.y, auth.z, auth.heading,
            auth.vx, auth.vy, auth.vz, auth.steer, auth.nitro,
            auth.boosting, auth.drifting, auth.grounded,
            this.lastLocalPlacementRev !== auth.placementRev,
          );
          this.lastLocalPlacementRev = auth.placementRev;
          return;
        }

        if (this.lastLocalPlacementRev !== -1 && this.lastLocalPlacementRev !== auth.placementRev) {
          p.applyNetPose(
            auth.x, auth.y, auth.z, auth.heading,
            auth.vx, auth.vy, auth.vz, auth.steer, auth.nitro,
            auth.boosting, auth.drifting, auth.grounded,
            true,
          );
          this.lastLocalPlacementRev = auth.placementRev;
          return;
        }
        this.lastLocalPlacementRev = auth.placementRev;

        const err = Math.hypot(auth.x - p.x, auth.z - p.z, auth.y - p.y);
        if (err > NET.reconcileSnapM) {
          p.applyNetPose(
            auth.x, auth.y, auth.z, auth.heading,
            auth.vx, auth.vy, auth.vz, auth.steer, auth.nitro,
            auth.boosting, auth.drifting, auth.grounded,
            true,
          );
        } else if (err > NET.reconcileDeadzoneM) {
          const alpha = 1 - Math.exp(-NET.reconcileRate * dt);
          const dx = (auth.x - p.x) * alpha;
          const dy = (auth.y - p.y) * alpha;
          const dz = (auth.z - p.z) * alpha;
          const nh = lerpAngle(p.heading, auth.heading, alpha);
          p.x += dx; p.prevX += dx;
          p.y += dy; p.prevY += dy;
          p.z += dz; p.prevZ += dz;
          const dh = Math.atan2(Math.sin(nh - p.heading), Math.cos(nh - p.heading));
          p.heading += dh; p.prevHeading += dh;
          p.vx += (auth.vx - p.vx) * alpha;
          p.vy += (auth.vy - p.vy) * alpha;
          p.vz += (auth.vz - p.vz) * alpha;
        }
      },
    };
  }

  /** Frame system running before `visualsSystem`: interpolates remote cars & hydrates HUD/events. */
  createFrameSystem(world: World, bus: GameBus): System {
    const interpDelaySec = NET.interpDelayMs / 1000;
    return {
      frame: (dt) => {
        if (this.hasSyncedTime) {
          this.interpHostTime += Math.min(dt, 0.1);
          const newest = this.buffer.newestHostTime;
          if (Math.abs(newest - this.interpHostTime) > 0.25) {
            this.interpHostTime = newest;
          } else {
            this.interpHostTime += (newest - this.interpHostTime) * (1 - Math.exp(-6 * Math.min(dt, 0.1)));
          }
          const renderTime = this.interpHostTime - interpDelaySec;
          for (let i = 0; i < world.cars.length; i++) {
            if (i === this.localEntrantIndex) continue;
            const car = world.cars[i];
            if (!this.buffer.sampleCar(i, renderTime, this.sampleOut)) continue;
            const prevRev = this.lastRemotePlacementRev.get(i);
            const revJump = prevRev !== undefined && prevRev !== this.sampleOut.placementRev;
            this.lastRemotePlacementRev.set(i, this.sampleOut.placementRev);
            car.phys.applyNetPose(
              this.sampleOut.x, this.sampleOut.y, this.sampleOut.z, this.sampleOut.heading,
              this.sampleOut.vx, this.sampleOut.vy, this.sampleOut.vz, this.sampleOut.steer,
              this.sampleOut.nitro, this.sampleOut.boosting, this.sampleOut.drifting,
              this.sampleOut.grounded, this.sampleOut.snap || revJump,
            );
            const rpm = displayRpm(this.sampleOut.gear, presentationSpeed(car.phys.speed, car.phys.stats), 0.8);
            const train = world.drivetrains.get(car);
            if (train) {
              train.gear = this.sampleOut.gear;
              train.rpm = rpm;
            } else {
              world.drivetrains.set(car, { gear: this.sampleOut.gear, rpm, sinceShift: Infinity, initialised: true });
            }
          }
        }

        const snap = this.latestSnapshot;
        const race = world.race;
        if (snap && race) {
          race.phase = snap.racePhase;
          race.countdownLeft = snap.countdownLeftCeil;
          race.elapsed = snap.raceElapsed;
          for (const cs of snap.cars) {
            const car = world.cars[cs.entrantIndex];
            if (!car) continue;
            const st = race.cars.get(car);
            if (st) {
              st.progress = cs.progress;
              st.position = cs.position;
              st.lap = cs.lap;
            }
            if (car.role === 'player') {
              const meta = race.byPlayer.get(car);
              if (meta) meta.wrongWay = cs.wrongWay;
              if (car === world.player) race.wrongWay = cs.wrongWay;
            }
            if (cs.aiTakeover && car.role === 'player') {
              car.label = `${car.label?.replace(/\s*\[AI\]$/, '') ?? 'Racer'} [AI]`;
            }
          }
          race.standings.sort((a, b) => a.position - b.position);
        }

        while (this.eventQueue.length > 0) {
          const ev = this.eventQueue.shift()!;
          this.dispatchEvent(world, bus, ev);
        }
      },
    };
  }

  private dispatchEvent(world: World, bus: GameBus, ev: RaceEventPacket) {
    switch (ev.kind) {
      case 'countdown':
        bus.emit('countdown', { secondsLeft: ev.secondsLeft });
        break;
      case 'raceStart':
        if (world.race) world.race.phase = 'racing';
        bus.emit('raceStart');
        break;
      case 'lapComplete': {
        const car = world.cars[ev.entrantIndex];
        if (!car) return;
        world.race?.cars.get(car)?.lapTimes.push(ev.lapTime);
        bus.emit('lapComplete', { car, lap: ev.lap, lapTime: ev.lapTime });
        break;
      }
      case 'carFinished': {
        const car = world.cars[ev.entrantIndex];
        if (!car) return;
        const st = world.race?.cars.get(car);
        if (st) st.finishTime = ev.time;
        bus.emit('carFinished', { car, position: ev.position, time: ev.time });
        break;
      }
      case 'wallHit': {
        const car = world.cars[ev.entrantIndex];
        if (car) bus.emit('wallHit', { car, impact: ev.impact });
        break;
      }
      case 'carHit': {
        const a = world.cars[ev.aIndex];
        const b = world.cars[ev.bIndex];
        if (a && b) bus.emit('carHit', { a, b, impulse: ev.impulse });
        break;
      }
      case 'wrongWay': {
        const car = world.cars[ev.entrantIndex];
        if (car) bus.emit('wrongWay', { car, on: ev.on });
        break;
      }
      case 'raceFinish': {
        const results: RaceResult[] = ev.results.map((r) => {
          const car = world.cars[r.entrantIndex] ?? world.player;
          const st = world.race?.cars.get(car);
          if (st) {
            st.position = r.position;
            st.finishTime = r.finishTime;
            st.progress = r.progress;
            st.lapTimes = [...r.lapTimes];
          }
          return {
            car,
            position: r.position,
            finishTime: r.finishTime,
            progress: r.progress,
            lapTimes: [...r.lapTimes],
          };
        });
        if (world.race) {
          world.race.phase = 'finished';
          world.race.results = results;
        }
        bus.emit('raceFinish', { results });
        break;
      }
    }
  }

  detach(): void {
    for (const off of this.unsubs) off();
    this.unsubs = [];
    this.buffer.clear();
    this.eventQueue.length = 0;
    this.goPromiseResolve = null;
  }
}
