import { AI } from './aiConfig';
import { CAR_HALF_WIDTH, LAND_EPS, LAUNCH_LOOKAHEAD } from '../car/carBody';
import { CAR } from '../car/carConfig';
import type { CarPhysics } from '../car/CarPhysics';
import { emptyInput, type DriveInput } from '../input/Keyboard';
import { createProjection, createSection, type RaceRoute } from '../track/route';

type MistakeKind = 'none' | 'earlyBrake' | 'lift' | 'wideLine';

/**
 * Start-of-step obstacle view of an active civilian or wreck on the shared route (decision 0012 §4).
 * Preallocated and updated in place by `TrafficRuntime` once per fixed step so AI avoidance
 * allocates nothing on the hot path and `world.physList` stays strictly entrant-only.
 */
export interface TrafficObstacle {
  readonly phys: CarPhysics;
  /** Wrapped route distance along the shared edge (m). */
  s: number;
  /** World vertical height (m); ready for 2.5 m deck isolation. */
  y: number;
  /** Signed lateral centre offset from route centreline (m, + = right). */
  lateral: number;
  /** Effective lateral half-width on the track from the rotated capsule footprint (m). */
  halfWidth: number;
  /** Effective longitudinal half-length along the track from the rotated capsule footprint (m). */
  halfLength: number;
  /** Signed speed along the track tangent (m/s). */
  speedAlong: number;
  /** Signed lateral velocity along the track normal (m/s, + = right). */
  latVel: number;
  /** True when the civilian is in the Rapier-owned wreck state. */
  wrecked: boolean;
}

/** Signed shortest wrapped delta from `fromS` to `toS` on a closed route of length `length`. */
function wrapDelta(fromS: number, toS: number, length: number): number {
  let ds = toS - fromS;
  if (ds < -length / 2) ds += length;
  if (ds > length / 2) ds -= length;
  return ds;
}

/**
 * Pure-pursuit racing AI with per-driver character, clean side-by-side overtaking,
 * wall-safe small mistakes, straight-line nitro, and a self-contained seeded RNG
 * so deterministic restarts stay bit-identical. Hot path is allocation-free.
 */
export class AIDriver {
  private out = emptyInput();
  private pt = createSection();
  private section = createSection();
  private aheadSection = createSection();
  private airProjection = createProjection();

  private lane: number;
  private avoid = 0; // used by the reference autopilot path
  private stuckT = 0;
  private phase: number;

  // Deterministic per-driver RNG (Mulberry32). Never calls Math.random() inside drive().
  private initialSeed: number;
  private rngState = 0;

  // Per-driver personality draws in [-1, 1], derived from the seeded RNG on init/reset.
  private archetype = 0; // +1 = straight-line charger, -1 = cornering specialist
  private brakeBias = 0;
  private nitroEagerness = 0;

  // Overtaking state with side hysteresis.
  private passSide: -1 | 0 | 1 = 0;
  private passHoldT = 0;
  /** After a committed side closes, wait this long before committing to any side again (stops pack chatter). */
  private reopenT = 0;
  /** The side that closed; during `reopenT` only this side may be re-committed. */
  private droppedSide: -1 | 0 | 1 = 0;
  private lastSwitchClosed = false;

  // Hysteresis for which side of the nearest alongside neighbour we hold.
  private alongsideCar: CarPhysics | null = null;
  private alongsideSign: -1 | 0 | 1 = 0;

  // Small mistake state (rivals only).
  private mistakeKind: MistakeKind = 'none';
  private mistakeT = 0;
  private mistakeCooldown = 0;
  private mistakeWideSign = 0;

  // Nitro latch, burst timer & cooldown so boosts don't flicker or dump the whole tank on lap 1.
  private nitroActive = false;
  private nitroBurstT = 0;
  private nitroCooldown = 0;

  /** Player autopilot (skill >= 1) keeps today's reference behaviour so `?autopilot` tests stay comparable. */
  private readonly isAutopilot: boolean;

  constructor(
    private track: RaceRoute,
    private baseLane: number,
    readonly skill: number,
    phase?: number,
    seed?: number,
  ) {
    this.isAutopilot = skill >= 1;
    this.lane = baseLane;
    this.phase = phase ?? Math.random() * Math.PI * 2;
    // Derive the per-driver RNG seed from `phase` unless explicitly supplied, consuming the same
    // single Math.random() call per driver at construction (and zero calls when `phase` is fixed).
    const rawSeed = seed ?? Math.imul(Math.floor(this.phase * 1e8) ^ 0x5f3759df, 2654435761);
    this.initialSeed = rawSeed >>> 0;
    this.initFromSeed();
  }

  /** Current chosen passing side (-1 left, 0 none, +1 right); read-only diagnostic for tests. */
  get currentPassSide(): -1 | 0 | 1 {
    return this.passSide;
  }

  /** True on the step a committed passing side was dropped/switched because that side truly closed. */
  get lastPassSideClosed(): boolean {
    return this.lastSwitchClosed;
  }

  /** Mulberry32 PRNG in [0, 1). Deterministic for any 32-bit seed. */
  private nextRand(): number {
    let t = (this.rngState = (this.rngState + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Initialises RNG-derived personality traits and initial timers from `initialSeed`. */
  private initFromSeed() {
    this.rngState = this.initialSeed;
    if (this.isAutopilot) {
      this.archetype = 0;
      this.brakeBias = 0;
      this.nitroEagerness = 0;
      this.mistakeCooldown = Infinity;
      this.nitroCooldown = 0;
    } else {
      // Contrasting archetype: +1 favours straight speed, -1 favours cornering grip & late braking.
      this.archetype = this.nextRand() * 2 - 1;
      this.brakeBias = this.archetype * 0.5 + (this.nextRand() * 2 - 1) * 0.5;
      this.nitroEagerness = this.nextRand(); // [0, 1)
      this.mistakeCooldown = 5 + this.nextRand() * 12;
      // Stagger initial nitro readiness so rivals don't all dump their starting tank on the first straight.
      this.nitroCooldown = 1.5 + this.nitroEagerness * 28;
    }
  }

  /**
   * Resets dynamic driving state back to a fresh start.
   * With `reroll = false` (default), restores the original seed and `phase` for bit-identical restarts.
   * With `reroll = true`, draws a fresh seed and wobble `phase` so each race unfolds differently.
   */
  reset(reroll = false) {
    if (reroll) {
      this.phase = Math.random() * Math.PI * 2;
      this.initialSeed = Math.floor(Math.random() * 0x100000000) >>> 0;
    }
    this.out = emptyInput();
    this.pt = createSection();
    this.section = createSection();
    this.aheadSection = createSection();
    this.airProjection = createProjection();
    this.lane = this.baseLane;
    this.avoid = 0;
    this.stuckT = 0;
    this.passSide = 0;
    this.passHoldT = 0;
    this.reopenT = 0;
    this.droppedSide = 0;
    this.lastSwitchClosed = false;
    this.alongsideCar = null;
    this.alongsideSign = 0;
    this.mistakeKind = 'none';
    this.mistakeT = 0;
    this.mistakeWideSign = 0;
    this.nitroActive = false;
    this.nitroBurstT = 0;
    this.nitroCooldown = 0;
    this.initFromSeed();
  }

  /**
   * Snaps the target lane to the car's current lateral position (smooth takeover on post-finish
   * cool-down), kept inside the local road widths at route distance `s`.
   */
  snapLane(lateral: number, s: number) {
    const p = this.track.sampleAt(s, this.section);
    const margin = AI.wallMargin;
    this.lane = Math.max(-(p.leftWidth - margin), Math.min(p.rightWidth - margin, lateral));
    this.avoid = 0;
    this.passSide = 0;
    this.passHoldT = 0;
    this.reopenT = 0;
    this.droppedSide = 0;
    this.alongsideCar = null;
    this.alongsideSign = 0;
  }

  drive(
    car: CarPhysics,
    others: CarPhysics[],
    time: number,
    dt: number,
    speedMul = 1,
    traffic?: readonly TrafficObstacle[],
  ): DriveInput {
    if (this.isAutopilot) {
      return this.driveAutopilot(car, others, time, dt, speedMul, traffic);
    }
    return this.driveRival(car, others, time, dt, speedMul, traffic);
  }

  /** Pursuit follows the road below a flight without confirming race progress in the air. */
  private guidanceS(car: CarPhysics): number {
    if (!this.track.verticalCurvatureAt || car.grounded) return car.s;
    const road = this.track.sampleAt(car.s + car.airTime * car.speed, this.section);
    return this.track.project(car.x, road.position.y, car.z, car.routeProjection.hint, this.airProjection)?.s ?? car.s;
  }

  /** Sample densely enough to catch the fixture's 4 m crest inside the braking horizon. */
  private crestSpeed(s: number, horizon: number): number {
    const t = this.track;
    if (t.isJumpAt?.(s)) return Infinity;
    const launchAccel = CAR.gravity + CAR.crestStick + 2 * LAND_EPS / (LAUNCH_LOOKAHEAD * LAUNCH_LOOKAHEAD);
    let cap = Infinity;
    for (let k = 0; k <= horizon; k += 1) {
      const at = s + k;
      const curvature = t.verticalCurvatureAt!(at);
      if (curvature > 0 && !t.isJumpAt?.(at)) cap = Math.min(cap, Math.sqrt(0.9 * launchAccel / curvature));
    }
    return cap;
  }

  /** Reference autopilot path; flat routes retain the baseline behavior. */
  private driveAutopilot(
    car: CarPhysics,
    others: CarPhysics[],
    time: number,
    dt: number,
    speedMul: number,
    _traffic?: readonly TrafficObstacle[],
  ): DriveInput {
    const t = this.track;
    const o = this.out;
    const v = Math.max(0, car.fwdSpeed);
    const s = this.guidanceS(car);
    const L = AI.lookAheadBase + v * AI.lookAheadPerSpeed;
    const section = t.sampleAt(s, this.section);
    const p = t.sampleAt(s + L, this.pt);
    let left = Math.min(section.leftWidth, p.leftWidth) - 3;
    let right = Math.min(section.rightWidth, p.rightWidth) - 3;
    if (t.verticalCurvatureAt) {
      // The network fixture has R=50 corners. Give reference autopilots the same
      // inside-wall chord allowance rivals already use, preserving flat routes.
      let nearC = 0;
      for (let k = 0; k <= L + 24; k += 6) {
        const c = t.curvatureAt(s + k);
        if (Math.abs(c) > Math.abs(nearC)) nearC = c;
      }
      const extra = Math.min(AI.tightCornerMarginMax, Math.max(0, Math.abs(nearC) - AI.tightCornerCurv) * AI.tightCornerGain);
      if (nearC < 0) left = Math.max(0, left - extra);
      if (nearC > 0) right = Math.max(0, right - extra);
    }

    let lane = this.baseLane + Math.sin(time * 0.11 + this.phase) * 4;

    let blocker: CarPhysics | null = null;
    let blockGap = Infinity;
    for (let i = 0; i < others.length; i++) {
      const other = others[i];
      if (other === car) continue;
      const ds = wrapDelta(s, other.s, t.length);
      if (ds > 0 && ds < 28 && Math.abs(other.proj.lateral - (lane + this.avoid)) < 3.6 && ds < blockGap) {
        blocker = other;
        blockGap = ds;
      }
    }
    let avoidTarget = 0;
    if (blocker) {
      const bl = blocker.proj.lateral;
      const goLeft = bl > 0 ? bl - 5.5 > -left : !(bl + 5.5 < right);
      avoidTarget = (goLeft ? bl - 5.5 : bl + 5.5) - lane;
    }
    this.avoid += (avoidTarget - this.avoid) * Math.min(1, 1.8 * dt);
    lane = Math.max(-left, Math.min(right, lane + this.avoid));
    this.lane += (lane - this.lane) * Math.min(1, 2 * dt);

    const tx = p.x - p.tz * this.lane;
    const tz = p.z + p.tx * this.lane;
    const dx = tx - car.x;
    const dz = tz - car.z;
    const fx = Math.sin(car.heading);
    const fz = Math.cos(car.heading);
    const f = dx * fx + dz * fz;
    const r = dx * -fz + dz * fx;
    const angle = Math.atan2(r, f);
    o.steer = Math.max(-1, Math.min(1, angle * AI.steerGain));

    let maxC = 0;
    const horizon = 30 + v * 1.1;
    for (let k = 0; k <= horizon; k += 6) maxC = Math.max(maxC, Math.abs(t.curvatureAt(s + k)));
    let cornerTarget = Math.sqrt(AI.lateralGrip / Math.max(maxC, 1e-4));
    const crestCap = t.verticalCurvatureAt ? this.crestSpeed(s, horizon) : Infinity;
    if (t.verticalCurvatureAt) cornerTarget = Math.min(cornerTarget, crestCap);
    let target = Math.min(CAR.maxSpeed * this.skill * speedMul, cornerTarget);
    if (blocker && blockGap < 12) target = Math.min(target, blocker.fwdSpeed + 2);

    o.throttle = v < target ? 1 : 0;
    const brakeRef =
      speedMul < 1 ? Math.min(cornerTarget, blocker && blockGap < 12 ? blocker.fwdSpeed + 2 : Infinity) : target;
    o.brake = v > brakeRef + 4 ? Math.min(1, (v - brakeRef) / 10) : 0;
    if (v > crestCap) o.brake = Math.max(o.brake, Math.min(1, (v - crestCap) / AI.brakeRamp));
    o.nitro = false;
    o.handbrake = false;

    if (v < 2) this.stuckT += dt;
    else this.stuckT = 0;
    if (this.stuckT > 3) {
      car.placeAt(s, this.lane);
      this.stuckT = 0;
    }
    return o;
  }

  private isLaneFree(
    car: CarPhysics,
    blocker: CarPhysics,
    others: CarPhysics[],
    s: number,
    blockGap: number,
    candLane: number,
    clearance: number,
  ): boolean {
    const len = this.track.length;
    const behind = -AI.alongsideBehind;
    const ahead = blockGap + 14;
    for (let i = 0; i < others.length; i++) {
      const other = others[i];
      if (other === car || other === blocker) continue;
      const ds = wrapDelta(s, other.s, len);
      if (ds > behind && ds < ahead && Math.abs(other.proj.lateral - candLane) < clearance) {
        return false;
      }
    }
    return true;
  }

  private driveRival(
    car: CarPhysics,
    others: CarPhysics[],
    time: number,
    dt: number,
    speedMul: number,
    _traffic?: readonly TrafficObstacle[],
  ): DriveInput {
    const t = this.track;
    const o = this.out;
    const v = Math.max(0, car.fwdSpeed);
    const s = this.guidanceS(car);
    const myLat = car.proj.lateral;
    const coolingDown = speedMul < 1;
    this.lastSwitchClosed = false;

    const L = AI.lookAheadBase + v * AI.lookAheadPerSpeed;
    const section = t.sampleAt(s, this.section);
    const p = t.sampleAt(s + L, this.pt);
    const ahead = t.sampleAt(s + Math.max(L + 22, AI.passRoomAhead), this.aheadSection);

    // --- 1. Per-driver character & curvature scan ----------------------------
    const deficit = Math.max(0, 1 - this.skill);
    // Anchor straight cap near the car's drag-limited speed (~0.884 × CAR.maxSpeed) and trade speed
    // against cornering grip via `archetype` so rivals battle on both straights and bends.
    const speedShare = Math.max(
      0.76,
      Math.min(1, AI.topSpeedBase - Math.max(0, deficit - 0.04) * AI.topSpeedSpread + this.archetype * AI.speedJitter),
    );
    const cornerShare = Math.max(
      0.74,
      Math.min(0.99, 1 - deficit * AI.cornerSkillSpread - this.archetype * AI.traitJitter),
    );
    const brakeScale = Math.max(
      1.0,
      Math.min(1.45, 1 + deficit * AI.brakePointSpread + (this.brakeBias + 1) * 0.5 * AI.traitJitter * 1.4),
    );
    const straightCap = CAR.maxSpeed * speedShare * speedMul;

    const baseHorizon = (30 + v * 1.1) * brakeScale;
    const effectiveHorizon =
      this.mistakeKind === 'earlyBrake' && this.mistakeT > 0
        ? baseHorizon * (1 + 0.4 * AI.mistakeStrength)
        : baseHorizon;
    let maxC = 0;
    let peakSignedC = 0;
    let nearMaxC = 0;
    let nearSignedC = 0;
    const nearWindow = L + 24;
    for (let k = 0; k <= effectiveHorizon; k += 6) {
      const c = t.curvatureAt(s + k);
      const ac = Math.abs(c);
      if (ac > maxC) {
        maxC = ac;
        peakSignedC = c;
      }
      if (k <= nearWindow && ac > nearMaxC) {
        nearMaxC = ac;
        nearSignedC = c;
      }
    }

    // Road bounds with extra inside-wall margin on tight bends (e.g. 40 m hairpin) because
    // pure-pursuit chord-cuts toward the inside of a tight curve.
    const wallMargin = AI.wallMargin;
    const tightExtra =
      nearMaxC > AI.tightCornerCurv
        ? Math.min(AI.tightCornerMarginMax, (nearMaxC - AI.tightCornerCurv) * AI.tightCornerGain)
        : 0;
    const leftMargin = wallMargin + (nearSignedC < 0 ? tightExtra : 0); // left turn → inside is left
    const rightMargin = wallMargin + (nearSignedC > 0 ? tightExtra : 0); // right turn → inside is right
    // Pure-pursuit chord-cuts toward the inside of tight bends by ~chordShift, so aiming at `lane`
    // places the car at `lat ≈ lane + chordShift`. Subtract `chordShift` when turning physical
    // neighbour offsets (`oLat ± clear`) into lookahead lanes.
    const chordShift =
      nearSignedC > 0 ? tightExtra * AI.tightCornerChordComp : nearSignedC < 0 ? -tightExtra * AI.tightCornerChordComp : 0;
    const left = Math.max(0, Math.min(section.leftWidth, p.leftWidth) - leftMargin);
    const right = Math.max(0, Math.min(section.rightWidth, p.rightWidth) - rightMargin);
    const passLeft = Math.max(0, Math.min(left, ahead.leftWidth - leftMargin));
    const passRight = Math.max(0, Math.min(right, ahead.rightWidth - rightMargin));

    // --- 2. Small mistakes (rivals only, during active racing) ---------------
    this.updateMistakes(dt, v, maxC, peakSignedC, coolingDown, deficit);

    const effectiveGrip = AI.lateralGrip * cornerShare;
    let cornerTarget = Math.sqrt(effectiveGrip / Math.max(maxC, 1e-4));
    if (this.mistakeT > 0) {
      if (this.mistakeKind === 'earlyBrake') {
        cornerTarget *= Math.max(0.88, 1 - 0.06 * AI.mistakeStrength);
      } else if (this.mistakeKind === 'lift' && Math.abs(t.curvatureAt(s + 10)) > 0.003) {
        cornerTarget *= Math.max(0.86, 1 - 0.09 * AI.mistakeStrength);
      } else if (this.mistakeKind === 'wideLine') {
        cornerTarget *= Math.max(0.92, 1 - 0.03 * AI.mistakeStrength);
      }
    }

    const crestCap = t.verticalCurvatureAt ? this.crestSpeed(s, effectiveHorizon) : Infinity;
    if (t.verticalCurvatureAt) cornerTarget = Math.min(cornerTarget, crestCap);
    const baseTarget = Math.min(straightCap, cornerTarget);

    // --- 3. Overtaking & side-by-side lane selection -------------------------
    if (this.passHoldT > 0) this.passHoldT = Math.max(0, this.passHoldT - dt);
    if (this.reopenT > 0) this.reopenT = Math.max(0, this.reopenT - dt);

    let desiredLane = this.baseLane + Math.sin(time * 0.11 + this.phase) * 4;

    // Wide-line mistake nudges toward the outside of the turn, strictly inside an extra wall safety buffer.
    if (
      this.mistakeT > 0 &&
      this.mistakeKind === 'wideLine' &&
      this.mistakeWideSign !== 0 &&
      nearMaxC < AI.wideLineMaxCurv
    ) {
      const safeLeft = Math.max(0, left - AI.wideLineWallBuffer);
      const safeRight = Math.max(0, right - AI.wideLineWallBuffer);
      desiredLane = Math.max(
        -safeLeft,
        Math.min(safeRight, desiredLane + this.mistakeWideSign * AI.wideLineOffset * AI.mistakeStrength),
      );
    }
    desiredLane = Math.max(-left, Math.min(right, desiredLane));

    const minBodyGap = CAR_HALF_WIDTH * 2;
    const passClear = Math.max(minBodyGap + 0.8, AI.passClearance);
    const sideClear = Math.max(minBodyGap + 0.6, AI.sideClearance);
    const minPassRoom = minBodyGap + AI.passMinGap;

    // Detect closest blocker ahead (works at low speeds too for stopped/crashed cars or closing traffic,
    // while avoiding launch swerves when the grid accelerates together at matched speeds).
    let blocker: CarPhysics | null = null;
    let blockGap = Infinity;
    for (let i = 0; i < others.length; i++) {
      const other = others[i];
      if (other === car) continue;
      const ds = wrapDelta(s, other.s, t.length);
      if (ds <= 0 || ds >= AI.passLookAhead) continue;
      const oLat = other.proj.lateral;
      const blocksPath = Math.abs(oLat - myLat) < passClear * 0.9 || Math.abs(oLat - desiredLane) < passClear * 0.9;
      if (!blocksPath) continue;
      const closing = v > other.fwdSpeed + 0.5;
      const slowObstacle = v > 2 && other.fwdSpeed < 5;
      const fasterPace = v > baseTarget - 4 && baseTarget > other.fwdSpeed + 1.5 && ds < AI.passLookAhead * 0.8;
      if (closing || slowObstacle || fasterPace) {
        if (ds < blockGap) {
          blocker = other;
          blockGap = ds;
        }
      }
    }

    let passingCleanly = false;
    let activelyAvoiding = false;
    let yieldCap = Infinity;

    if (blocker) {
      const bl = blocker.proj.lateral;
      const leftPhys = bl - passClear;
      const rightPhys = bl + passClear;
      const leftLane = leftPhys - chordShift;
      const rightLane = rightPhys - chordShift;

      // Full-clearance check for starting a new pass or switching sides.
      const leftOpen = leftLane >= -passLeft && this.isLaneFree(car, blocker, others, s, blockGap, leftPhys, sideClear);
      const rightOpen =
        rightLane <= passRight && this.isLaneFree(car, blocker, others, s, blockGap, rightPhys, sideClear);
      const leftRoom = bl - chordShift - -passLeft;
      const rightRoom = passRight - (bl - chordShift);

      // "Truly closed" check for an already-committed passing side: only closed when the car
      // physically cannot fit on that side (not merely when the other side has slightly more room).
      const leftHoldPhys = Math.max(-left + chordShift, leftPhys);
      const rightHoldPhys = Math.min(right + chordShift, rightPhys);
      const leftStillFits =
        bl - chordShift - -left >= minPassRoom &&
        bl - chordShift - -passLeft >= minPassRoom &&
        this.isLaneFree(car, blocker, others, s, blockGap, leftHoldPhys, minBodyGap + 0.5);
      const rightStillFits =
        right - (bl - chordShift) >= minPassRoom &&
        passRight - (bl - chordShift) >= minPassRoom &&
        this.isLaneFree(car, blocker, others, s, blockGap, rightHoldPhys, minBodyGap + 0.5);

      let chosen: -1 | 0 | 1 = this.passSide;
      if (chosen === -1) {
        if (!leftStillFits) {
          this.lastSwitchClosed = true;
          // Side truly closed: drop behind unless the other side is cleanly open and hold expired.
          if (rightOpen && this.passHoldT <= 0) {
            chosen = 1;
            this.passHoldT = AI.passHoldTime;
          } else {
            this.droppedSide = chosen;
            chosen = 0;
            this.passHoldT = 0;
            this.reopenT = AI.passReopenDelay;
          }
        } else if (rightOpen && this.passHoldT <= 0 && rightRoom > leftRoom + AI.passHysteresis) {
          chosen = 1;
          this.passHoldT = AI.passHoldTime;
        }
      } else if (chosen === 1) {
        if (!rightStillFits) {
          this.lastSwitchClosed = true;
          if (leftOpen && this.passHoldT <= 0) {
            chosen = -1;
            this.passHoldT = AI.passHoldTime;
          } else {
            this.droppedSide = chosen;
            chosen = 0;
            this.passHoldT = 0;
            this.reopenT = AI.passReopenDelay;
          }
        } else if (leftOpen && this.passHoldT <= 0 && leftRoom > rightRoom + AI.passHysteresis) {
          chosen = -1;
          this.passHoldT = AI.passHoldTime;
        }
      } else {
        // Right after a side closed, only that same side may be re-committed (no left-right chatter).
        // Never commit to the far side of a close blocker: that means cutting across its line.
        const tooCloseToCross = blockGap < AI.passCrossGap;
        const leftAllowed =
          leftOpen && !(this.reopenT > 0 && this.droppedSide === 1) && !(tooCloseToCross && myLat > bl + 1);
        const rightAllowed =
          rightOpen && !(this.reopenT > 0 && this.droppedSide === -1) && !(tooCloseToCross && myLat < bl - 1);
        if (leftAllowed && rightAllowed) {
          if (myLat < bl - 0.6 && leftRoom >= rightRoom - 1.5) chosen = -1;
          else if (myLat > bl + 0.6 && rightRoom >= leftRoom - 1.5) chosen = 1;
          else chosen = leftRoom >= rightRoom ? -1 : 1;
          this.passHoldT = AI.passHoldTime;
        } else if (leftAllowed) {
          chosen = -1;
          this.passHoldT = AI.passHoldTime;
        } else if (rightAllowed) {
          chosen = 1;
          this.passHoldT = AI.passHoldTime;
        }
      }

      this.passSide = chosen;
      if (chosen !== 0) {
        desiredLane = Math.max(-left, Math.min(right, chosen === -1 ? leftLane : rightLane));
        passingCleanly = true;
        activelyAvoiding = true;
      }
    } else if (this.passHoldT <= 0) {
      this.passSide = 0;
    }

    // --- 4. Side-by-side protection (strict alongside window, hysteresis, yield on squeeze) ---
    // Excludes cars behind (-alongsideBehind) and blockers further ahead (+alongsideAhead).
    let minAllowed = -left;
    let maxAllowed = right;
    let nearestAlongside: CarPhysics | null = null;
    let nearestAlongsideDist = Infinity;
    let nearestAlongsideSign: -1 | 0 | 1 = 0;
    let squeezed = false;
    let squeezeYieldSpeed = Infinity;

    for (let i = 0; i < others.length; i++) {
      const other = others[i];
      if (other === car) continue;
      const ds = wrapDelta(s, other.s, t.length);
      if (ds <= -AI.alongsideBehind || ds >= AI.alongsideAhead) continue;
      // Exclude the blocker ahead when our noses haven't overlapped yet (overtaking handles it).
      if (other === blocker && ds > minBodyGap + 0.6) continue;

      const oLat = other.proj.lateral;
      // Determine which side of this neighbour we are on, with hysteresis against sign flips.
      let sign: -1 | 1;
      if (other === this.alongsideCar && this.alongsideSign !== 0) {
        if (this.alongsideSign === -1) {
          sign = myLat > oLat + AI.sideHysteresis ? 1 : -1;
        } else {
          sign = myLat < oLat - AI.sideHysteresis ? -1 : 1;
        }
      } else if (Math.abs(myLat - oLat) < AI.sideHysteresis && this.passSide !== 0) {
        sign = this.passSide;
      } else {
        sign = myLat < oLat ? -1 : 1;
      }

      const dAbs = Math.abs(ds);
      if (dAbs < nearestAlongsideDist) {
        nearestAlongsideDist = dAbs;
        nearestAlongside = other;
        nearestAlongsideSign = sign;
      }

      if (sign === -1) {
        // We are on the neighbour's LEFT; keep our lane <= oLat - sideClear - chordShift.
        const cap = oLat - sideClear - chordShift;
        if (cap < -left) {
          squeezed = true;
          if (ds > -0.3) squeezeYieldSpeed = Math.min(squeezeYieldSpeed, other.fwdSpeed - 3);
        }
        maxAllowed = Math.min(maxAllowed, cap);
      } else {
        // We are on the neighbour's RIGHT; keep our lane >= oLat + sideClear - chordShift.
        const floor = oLat + sideClear - chordShift;
        if (floor > right) {
          squeezed = true;
          if (ds > -0.3) squeezeYieldSpeed = Math.min(squeezeYieldSpeed, other.fwdSpeed - 3);
        }
        minAllowed = Math.max(minAllowed, floor);
      }

      // Narrow road ahead while side-by-side: trailing car yields cleanly before entering the funnel.
      if (passLeft + passRight < sideClear + 1.2 && ds > -0.2) {
        squeezed = true;
        squeezeYieldSpeed = Math.min(squeezeYieldSpeed, other.fwdSpeed - 3.5);
      }

      if (Math.abs(oLat - desiredLane) < sideClear) activelyAvoiding = true;
    }

    this.alongsideCar = nearestAlongside;
    this.alongsideSign = nearestAlongsideSign;

    if (minAllowed <= maxAllowed) {
      desiredLane = Math.max(minAllowed, Math.min(maxAllowed, desiredLane));
    } else {
      // Truly squeezed (two cars on both sides or car + narrow wall): do NOT cross the neighbour
      // or take the midpoint into its door — hold OUR side's wall and yield behind the leading car.
      squeezed = true;
      if (nearestAlongside) {
        desiredLane = nearestAlongsideSign < 0 ? -left : right;
        if (wrapDelta(s, nearestAlongside.s, t.length) > -0.4) {
          squeezeYieldSpeed = Math.min(squeezeYieldSpeed, nearestAlongside.fwdSpeed - 4);
        }
      } else {
        desiredLane = Math.max(-left, Math.min(right, myLat));
      }
    }
    desiredLane = Math.max(-left, Math.min(right, desiredLane));

    if (squeezed && squeezeYieldSpeed < Infinity) {
      yieldCap = Math.min(yieldCap, Math.max(0, squeezeYieldSpeed));
      if (this.passSide !== 0) {
        this.droppedSide = this.passSide;
        this.reopenT = AI.passReopenDelay;
      }
      this.passSide = 0;
      this.passHoldT = 0;
    }

    // Never let a stale lagged `this.lane` keep aiming *into* an alongside neighbour's side.
    if (minAllowed <= maxAllowed) {
      if (this.lane < minAllowed && myLat > this.lane) this.lane = Math.min(minAllowed, myLat);
      if (this.lane > maxAllowed && myLat < this.lane) this.lane = Math.max(maxAllowed, myLat);
    }
    const outsideCorridor = minAllowed <= maxAllowed && (this.lane < minAllowed || this.lane > maxAllowed);
    const trackRate = outsideCorridor ? AI.laneChangeRate * 2.4 : activelyAvoiding ? AI.laneChangeRate : 2.0;
    this.lane += (desiredLane - this.lane) * Math.min(1, trackRate * dt);
    this.lane = Math.max(-left, Math.min(right, this.lane));

    // --- 5. Pure-pursuit steering --------------------------------------------
    const tx = p.x - p.tz * this.lane;
    const tz = p.z + p.tx * this.lane;
    const dx = tx - car.x;
    const dz = tz - car.z;
    const fx = Math.sin(car.heading);
    const fz = Math.cos(car.heading);
    const f = dx * fx + dz * fz;
    const r = dx * -fz + dz * fx;
    const angle = Math.atan2(r, f);
    o.steer = Math.max(-1, Math.min(1, angle * AI.steerGain));

    // --- 6. Speed control: coast above straight cap, brake only for corners or blockers ---
    if (blocker) {
      const latGap = Math.abs(blocker.proj.lateral - myLat);
      const noseToTailRisk = latGap < minBodyGap + 0.7;
      const closeBlocked = !passingCleanly && blockGap < AI.yieldRange;
      const closeBehind = noseToTailRisk && blockGap < Math.max(AI.followGap + 5, 12);
      if (closeBlocked || closeBehind) {
        // Gap-proportional following speed: slow gently below blocker when closer than followGap so
        // we never push its rear bumper (capsules touch at 3.0 m) without over-braking in corners.
        const gapErr = blockGap - AI.followGap;
        const followSpeed = Math.max(0, blocker.fwdSpeed + Math.max(-2.2, Math.min(0.6, gapErr * 0.75)));
        yieldCap = Math.min(yieldCap, followSpeed);
      }
    }

    const target = Math.min(baseTarget, yieldCap);
    // Brake ONLY for corners or blockers/squeezes — never brake on a straight just because
    // post-nitro speed is above straightCap (lift throttle and coast down smoothly instead).
    const cornerBrake =
      v > cornerTarget + AI.brakeMargin ? Math.min(1, (v - cornerTarget) / AI.brakeRamp) : 0;
    const yieldBrake =
      yieldCap < Infinity && v > yieldCap + AI.yieldBrakeMargin
        ? Math.min(1, (v - yieldCap) / AI.brakeRamp)
        : 0;
    const crestBrake = v > crestCap ? Math.min(1, (v - crestCap) / AI.brakeRamp) : 0;
    const brake = Math.max(cornerBrake, yieldBrake, crestBrake);

    // --- 7. AI nitro (rivals only, on clear straights, never overrides braking) ---
    const useNitro =
      brake > 0 || yieldCap < Infinity
        ? this.stopNitro()
        : this.updateNitro(car, others, dt, v, s, myLat, cornerTarget, coolingDown, blocker !== null && !passingCleanly);

    o.nitro = useNitro;
    o.throttle = useNitro || v < target ? 1 : 0;
    o.brake = brake;
    o.handbrake = false;

    // --- 8. Stuck recovery ---------------------------------------------------
    if (v < 2) this.stuckT += dt;
    else this.stuckT = 0;
    if (this.stuckT > 3) {
      car.placeAt(s, this.lane);
      this.stuckT = 0;
    }
    return o;
  }

  private stopNitro(): boolean {
    if (this.nitroActive) {
      this.nitroActive = false;
      this.nitroBurstT = 0;
      this.nitroCooldown = Math.max(this.nitroCooldown, AI.nitroCooldown);
    }
    return false;
  }

  private updateMistakes(
    dt: number,
    v: number,
    maxC: number,
    peakSignedC: number,
    coolingDown: boolean,
    deficit: number,
  ) {
    if (coolingDown || AI.mistakeRate <= 0) {
      this.mistakeKind = 'none';
      this.mistakeT = 0;
      return;
    }

    if (this.mistakeT > 0) {
      this.mistakeT = Math.max(0, this.mistakeT - dt);
      if (this.mistakeT === 0) {
        this.mistakeKind = 'none';
        this.mistakeWideSign = 0;
      }
      return;
    }

    this.mistakeCooldown -= dt;
    if (this.mistakeCooldown <= 0 && v > 25 && maxC > 0.004) {
      const roll = this.nextRand();
      if (roll < 0.35) {
        this.mistakeKind = 'earlyBrake';
        this.mistakeT = 1.1 + this.nextRand() * 0.9;
      } else if (roll < 0.7) {
        this.mistakeKind = 'lift';
        this.mistakeT = 0.7 + this.nextRand() * 0.7;
      } else {
        this.mistakeKind = 'wideLine';
        this.mistakeT = 1.0 + this.nextRand() * 0.8;
        this.mistakeWideSign = peakSignedC > 0 ? -1 : 1; // outside of the turn
      }
      const ratePerMin = AI.mistakeRate * (0.75 + deficit * 3.0);
      const meanWait = 60 / Math.max(0.1, ratePerMin);
      this.mistakeCooldown = (0.45 + this.nextRand() * 1.1) * meanWait;
    }
  }

  private updateNitro(
    car: CarPhysics,
    others: CarPhysics[],
    dt: number,
    v: number,
    s: number,
    myLat: number,
    cornerTarget: number,
    coolingDown: boolean,
    blocked: boolean,
  ): boolean {
    if (this.nitroCooldown > 0) this.nitroCooldown = Math.max(0, this.nitroCooldown - dt);

    if (coolingDown || this.mistakeT > 0 || blocked) {
      return this.stopNitro();
    }

    if (car.nitro <= 0.02) {
      return this.stopNitro();
    }

    const t = this.track;
    let straightMaxC = 0;
    const look = AI.nitroStraightAhead;
    for (let k = 0; k <= look; k += 10) {
      straightMaxC = Math.max(straightMaxC, Math.abs(t.curvatureAt(s + k)));
    }
    const straightOk = straightMaxC <= AI.nitroMaxCurvature;

    let clearAhead = true;
    const latCheck = CAR_HALF_WIDTH * 2 + 1.0;
    for (let i = 0; i < others.length; i++) {
      const other = others[i];
      if (other === car) continue;
      const ds = wrapDelta(s, other.s, t.length);
      if (ds > 0 && ds < AI.nitroClearAhead) {
        if (Math.abs(other.proj.lateral - myLat) < latCheck || Math.abs(other.proj.lateral - this.lane) < latCheck) {
          clearAhead = false;
          break;
        }
      }
    }

    if (this.nitroActive) {
      this.nitroBurstT += dt;
      if (!straightOk || !clearAhead || cornerTarget < v + 3 || this.nitroBurstT >= AI.nitroBurstMax) {
        return this.stopNitro();
      }
      return true;
    }

    const startTank = Math.min(0.9, AI.nitroMinTank + this.nitroEagerness * 0.14);
    if (
      this.nitroCooldown <= 0 &&
      car.nitro >= startTank &&
      v >= AI.nitroMinSpeed &&
      straightOk &&
      clearAhead &&
      cornerTarget > v + 8
    ) {
      this.nitroActive = true;
      this.nitroBurstT = 0;
    }
    return this.nitroActive;
  }
}
