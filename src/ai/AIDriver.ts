import { AI, COMPETITIVE_AI, COMPETITIVE_PACES, CATCHUP, DDA, type RaceDifficulty } from './aiConfig';
import { advancePursuit, cornerApproachSpeed, nitroRunwayTime, yieldsToRacer } from './racing';
import { advanceDifficulty } from './dda';
import { CAR_HALF_LENGTH, CAR_HALF_WIDTH, LAND_EPS, LAUNCH_LOOKAHEAD } from '../car/carBody';
import { CAR } from '../car/carConfig';
import type { CarPhysics, DriveModifiers } from '../car/CarPhysics';
import { emptyInput, type DriveInput } from '../input/Keyboard';
import { createProjection, createSection, type RaceRoute, type Section } from '../track/route';
import { NetworkRoute, type CompiledLegalSplit } from '../track/NetworkRoute';

/** Mulberry32 output for an already advanced 32-bit state. */
function mulberry32(state: number): number {
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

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
  private rerollRng: number;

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

  // Nitro latch, burst timer & cooldown. Pursuit affects decisions, never car physics.
  private nitroActive = false;
  private nitroBurstT = 0;
  private nitroCooldown = 0;
  private pursuit = 0;
  private readonly airborneSection = createSection();
  private readonly hasLegalSplits: boolean;
  private activeSplitId: string | null = null;
  private activeSplitChoice: 'main' | 'branch' | null = null;
  private activeBranchSplit: CompiledLegalSplit | null = null;
  private stepSplit: CompiledLegalSplit | null = null;
  private stepOnBranch = false;
  private readonly branchCurvatureView: Pick<RaceRoute, 'curvatureAt'> = {
    curvatureAt: (s: number) => this.curvatureTargetAt(s),
  };
  private difficulty = 0;
  private difficultyRevision = -1;
  get difficultyAdjustment() { return this.difficulty; }
  /** Planning allowance only: shared by corner targets and nitro braking runway. */
  get cornerPlanningBudget() {
    if (!this.competitive) return AI.lateralGrip;
    const adaptation = DDA.enabled ? Math.max(0, this.difficulty) * Math.max(0, Math.min(1, DDA.strength)) : 0;
    return Math.min(this.profile.cornerBudgetMax, this.profile.lateralGrip + Math.max(0, Math.min(3, DDA.cornerBudgetBonus)) * adaptation);
  }
  clearDifficulty() { this.difficulty = 0; this.difficultyRevision = -1; }
  updateDifficulty(car: CarPhysics, target: number, dt: number, freeze: boolean, inactive = false) {
    if (this.difficultyRevision !== car.placementRevision) this.clearDifficulty();
    this.difficultyRevision = car.placementRevision;
    if (!DDA.enabled || DDA.strength <= 0 || !this.competitive || this.isAutopilot || inactive) {
      this.clearDifficulty(); return;
    }
    this.difficulty = advanceDifficulty(this.difficulty, Math.max(-1, Math.min(1, target)), dt, freeze);
  }
  private catchup = 0;
  private catchupRevision = -1;
  private readonly modifiers: DriveModifiers = { speed: 1, acceleration: 1 };
  get catchupPressure() { return this.catchup; }
  clearCatchup() {
    this.catchup = 0;
    this.modifiers.speed = this.modifiers.acceleration = 1;
  }
  updateCatchup(car: CarPhysics, gap: number, dt: number) {
    if (this.catchupRevision !== car.placementRevision) this.clearCatchup();
    this.catchupRevision = car.placementRevision;
    this.modifiers.speed = this.modifiers.acceleration = 1;
    if (!this.competitive || this.isAutopilot || !CATCHUP.enabled || CATCHUP.strength <= 0) {
      this.clearCatchup(); return;
    }
    const raw = Math.max(0, Math.min(1, (gap - CATCHUP.startGap) / Math.max(1, CATCHUP.fullGap - CATCHUP.startGap)));
    const seconds = raw > this.catchup ? CATCHUP.riseSeconds : CATCHUP.fallSeconds;
    const step = dt / Math.max(dt, seconds);
    this.catchup = Math.min(raw, this.catchup + Math.max(-step, Math.min(step, raw - this.catchup)));
  }
  driveModifiers(car: CarPhysics): Readonly<DriveModifiers> {
    if (this.catchupRevision !== car.placementRevision) this.clearCatchup();
    if (this.difficultyRevision !== -1 && this.difficultyRevision !== car.placementRevision) { this.clearDifficulty(); this.modifiers.speed = this.modifiers.acceleration = 1; }
    return this.modifiers;
  }


  /** Player autopilot (skill >= 1) keeps today's reference behaviour so `?autopilot` tests stay comparable. */
  private readonly isAutopilot: boolean;
  private readonly hasOncoming: boolean;

  constructor(
    private track: RaceRoute,
    private baseLane: number,
    readonly skill: number,
    phase?: number,
    seed?: number,
    private readonly competitive = false,
    readonly raceDifficulty: RaceDifficulty = 'normal',
  ) {
    this.isAutopilot = skill >= 1;
    this.hasOncoming = track.edges.some(e => e.profile.lanes.some(l => l.direction === -1));
    this.hasLegalSplits = track instanceof NetworkRoute && track.legalSplits.length > 0;
    if (this.hasOncoming) this.prepareRouteOutputs();
    this.lane = baseLane;
    this.phase = phase ?? Math.random() * Math.PI * 2;
    // Derive the per-driver RNG seed from `phase` unless explicitly supplied, consuming the same
    // single Math.random() call per driver at construction (and zero calls when `phase` is fixed).
    const rawSeed = seed ?? Math.imul(Math.floor(this.phase * 1e8) ^ 0x5f3759df, 2654435761);
    this.initialSeed = rawSeed >>> 0;
    this.rerollRng = (this.initialSeed ^ 0x517cc1b7) >>> 0;
    this.initFromSeed();
  }

  private get pace() { return this.competitive ? COMPETITIVE_AI : AI; }
  private get profile() { return COMPETITIVE_PACES[this.raceDifficulty]; }

  /** Current chosen passing side (-1 left, 0 none, +1 right); read-only diagnostic for tests. */
  get currentPassSide(): -1 | 0 | 1 {
    return this.passSide;
  }

  /** Smoothed chasing intent, for diagnostics; it never changes physical car stats. */
  get pursuitPressure(): number { return this.pursuit; }

  /** True on the step a committed passing side was dropped/switched because that side truly closed. */
  get lastPassSideClosed(): boolean {
    return this.lastSwitchClosed;
  }

  /** Mulberry32 PRNG in [0, 1). Deterministic for any 32-bit seed. */
  private nextRand(): number {
    this.rngState = (this.rngState + 0x6d2b79f5) >>> 0;
    return mulberry32(this.rngState) / 0x100000000;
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
      this.nitroCooldown = Math.min(this.pace.nitroInitialDelayMax, 1.5 + this.nitroEagerness * 28);
    }
  }

  /**
   * Resets dynamic driving state back to a fresh start.
   * With `reroll = false` (default), restores the current race seed and `phase` for bit-identical restarts.
   * With `reroll = true`, draws a fresh seed and wobble `phase` so each race unfolds differently.
   */
  reset(reroll = false) {
    if (reroll) {
      // Keep rerolls independent of how many random draws the driver made during the race.
      this.rerollRng = (this.rerollRng + 0x6d2b79f5) >>> 0;
      this.phase = (mulberry32(this.rerollRng) / 0x100000000) * Math.PI * 2;
      this.rerollRng = (this.rerollRng + 0x6d2b79f5) >>> 0;
      this.initialSeed = mulberry32(this.rerollRng);
    }
    this.out = emptyInput();
    this.pt = createSection();
    this.section = createSection();
    this.aheadSection = createSection();
    this.airProjection = createProjection();
    if (this.hasOncoming) this.prepareRouteOutputs();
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
    this.pursuit = 0;
    this.activeSplitId = null;
    this.activeSplitChoice = null;
    this.activeBranchSplit = null;
    this.stepSplit = null;
    this.stepOnBranch = false;
    this.clearCatchup();
    this.clearDifficulty();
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
    this.pursuit = 0;
    this.activeSplitId = null;
    this.activeSplitChoice = null;
    this.activeBranchSplit = null;
    this.stepSplit = null;
    this.stepOnBranch = false;
    this.clearCatchup();
    this.clearDifficulty();
  }

  drive(
    car: CarPhysics,
    others: CarPhysics[],
    time: number,
    dt: number,
    speedMul = 1,
    traffic?: readonly TrafficObstacle[],
    gapAhead = 0,
  ): DriveInput {
    if (this.isAutopilot) {
      return this.driveAutopilot(car, others, time, dt, speedMul, traffic);
    }
    if (this.competitive) {
      this.pursuit = advancePursuit(this.pursuit, speedMul < 1 ? 0 : gapAhead, dt);
      // Count real fixed-step time, including corners and following, rather than eligible boost time.
      this.nitroCooldown = Math.max(0, this.nitroCooldown - dt);
    }
    return this.driveRival(car, others, time, dt, speedMul, traffic);
  }

  /** Pursuit follows the road below a flight without confirming race progress in the air. */
  private guidanceS(car: CarPhysics): number {
    if (!this.track.verticalCurvatureAt || car.grounded) return car.s;
    const road = this.track.sampleAt(car.s + car.airTime * car.speed, this.airborneSection);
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

  private updateSplitCommitment(
    car: CarPhysics,
    s: number,
    others: CarPhysics[],
    traffic?: readonly TrafficObstacle[],
  ): CompiledLegalSplit | null {
    if (!this.hasLegalSplits) {
      this.activeBranchSplit = null;
      this.stepSplit = null;
      this.stepOnBranch = false;
      return null;
    }
    const nr = this.track as NetworkRoute;
    const physSplitId = nr.legalSplitIdForHint(car.routeProjection.hint);
    if (physSplitId) {
      this.activeSplitId = physSplitId;
      this.activeSplitChoice = 'branch';
      this.activeBranchSplit = nr.legalSplitById(physSplitId) ?? null;
      this.stepSplit = this.activeBranchSplit;
      this.stepOnBranch = true;
      return this.activeBranchSplit;
    }
    this.stepOnBranch = false;
    if (this.activeSplitId !== null) {
      const existing = nr.legalSplitById(this.activeSplitId) ?? null;
      if (!existing) {
        this.activeSplitId = null;
        this.activeSplitChoice = null;
        this.activeBranchSplit = null;
        this.stepSplit = null;
        return null;
      }
      const ws = nr.wrapS(s);
      const pastEnd = wrapDelta(existing.mainEndS, ws, nr.length);
      const beforeApproach = wrapDelta(ws, existing.mainStartS, nr.length);
      if ((pastEnd > 1 && pastEnd < nr.length * 0.5) || beforeApproach > 130) {
        this.activeSplitId = null;
        this.activeSplitChoice = null;
        this.activeBranchSplit = null;
        this.stepSplit = null;
        return null;
      }
      this.activeBranchSplit = this.activeSplitChoice === 'branch' ? existing : null;
      this.stepSplit = existing;
      return existing;
    }

    const ws = nr.wrapS(s);
    for (let i = 0; i < nr.legalSplits.length; i++) {
      const split = nr.legalSplits[i];
      const dsToStart = wrapDelta(ws, split.mainStartS, nr.length);
      const inside = ws >= split.mainStartS && ws < split.mainEndS - 10;
      if (!inside && (dsToStart < 0 || dsToStart > 100)) continue;
      if (this.isAutopilot) {
        this.activeSplitId = split.id;
        this.activeSplitChoice = 'main';
        this.activeBranchSplit = null;
        this.stepSplit = split;
        return split;
      }
      let leftClearScore = 0;
      let rightClearScore = 0;
      const v = Math.max(0, car.fwdSpeed);
      for (let k = 0; k < others.length; k++) {
        const other = others[k];
        if (other === car) continue;
        const ds = wrapDelta(ws, other.s, nr.length);
        if (ds > 0 && ds < 90 && other.fwdSpeed < v - 4) {
          if (other.proj.lateral < 0) leftClearScore -= 0.15;
          else rightClearScore -= 0.15;
        }
      }
      if (traffic) {
        for (let k = 0; k < traffic.length; k++) {
          const obs = traffic[k];
          const ds = wrapDelta(ws, obs.s, nr.length);
          if (ds > 0 && ds < 90) {
            if (obs.lateral < 0) leftClearScore -= 0.12;
            else rightClearScore -= 0.12;
          }
        }
      }
      const pBranch = Math.max(0.15, Math.min(0.85, 0.5 + this.archetype * 0.22 + rightClearScore - leftClearScore));
      this.activeSplitId = split.id;
      this.activeSplitChoice = this.nextRand() < pBranch ? 'branch' : 'main';
      this.activeBranchSplit = this.activeSplitChoice === 'branch' ? split : null;
      this.stepSplit = split;
      return split;
    }
    this.activeBranchSplit = null;
    this.stepSplit = null;
    return null;
  }

  private sampleTargetAt(unwrappedS: number, out: Section): Section {
    const split = this.activeBranchSplit;
    if (split && this.activeSplitChoice === 'branch') {
      const ws = this.track.wrapS(unwrappedS);
      if (ws >= split.mainStartS - 1e-6 && ws <= split.mainEndS + 1e-6) {
        return (this.track as NetworkRoute).sampleBranchAtCanonicalS(split.id, ws, out);
      }
    }
    return this.track.sampleAt(unwrappedS, out);
  }

  private curvatureTargetAt(unwrappedS: number): number {
    const split = this.activeBranchSplit;
    if (split && this.activeSplitChoice === 'branch') {
      const ws = this.track.wrapS(unwrappedS);
      if (ws >= split.mainStartS - 1e-6 && ws <= split.mainEndS + 1e-6) {
        return (this.track as NetworkRoute).branchCurvatureAtCanonicalS(split.id, ws);
      }
    }
    return this.track.curvatureAt(unwrappedS);
  }

  private sameSplitLeg(myS: number, myOnBranch: boolean, other: CarPhysics, split: CompiledLegalSplit | null): boolean {
    if (!split) return true;
    if (myS <= split.mainStartS + 6 || myS >= split.mainEndS - 6) return true;
    const oS = this.competitive ? this.guidanceS(other) : other.s;
    if (oS <= split.mainStartS + 6 || oS >= split.mainEndS - 6) return true;
    const otherOnBranch = (this.track as NetworkRoute).legalSplitIdForHint(other.routeProjection.hint) === split.id;
    return myOnBranch === otherOnBranch;
  }

  private splitTrafficVisible(myS: number, myOnBranch: boolean, obsS: number, split: CompiledLegalSplit | null): boolean {
    if (!split || !myOnBranch) return true;
    if (myS <= split.mainStartS + 6 || myS >= split.mainEndS - 6) return true;
    return !(obsS > split.mainStartS + 6 && obsS < split.mainEndS - 6);
  }

  /** Reference autopilot path; flat routes retain the baseline behavior when traffic is off. */
  private driveAutopilot(
    car: CarPhysics,
    others: CarPhysics[],
    time: number,
    dt: number,
    speedMul: number,
    traffic?: readonly TrafficObstacle[],
  ): DriveInput {
    if (traffic && traffic.length > 0) {
      return this.driveAutopilotTraffic(car, others, traffic, time, dt, speedMul);
    }
    const t = this.track;
    const o = this.out;
    const v = Math.max(0, car.fwdSpeed);
    const s = this.guidanceS(car);
    if (this.hasLegalSplits) this.updateSplitCommitment(car, s, others);
    const L = AI.lookAheadBase + v * AI.lookAheadPerSpeed;
    const section = this.activeBranchSplit ? this.sampleTargetAt(s, this.section) : t.sampleAt(s, this.section);
    const p = this.activeBranchSplit ? this.sampleTargetAt(s + L, this.pt) : t.sampleAt(s + L, this.pt);
    let left = Math.min(section.leftWidth, p.leftWidth) - 3;
    let right = Math.min(section.rightWidth, p.rightWidth) - 3;
    if (t.verticalCurvatureAt) {
      // The network fixture has R=50 corners. Give reference autopilots the same
      // inside-wall chord allowance rivals already use, preserving flat routes.
      let nearC = 0;
      for (let k = 0; k <= L + 24; k += 6) {
        const c = this.activeBranchSplit ? this.curvatureTargetAt(s + k) : t.curvatureAt(s + k);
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
    for (let k = 0; k <= horizon; k += 6) maxC = Math.max(maxC, Math.abs(this.activeBranchSplit ? this.curvatureTargetAt(s + k) : t.curvatureAt(s + k)));
    let cornerTarget = Math.sqrt(AI.lateralGrip / Math.max(maxC, 1e-4));
    const crestCap = t.verticalCurvatureAt ? this.crestSpeed(s, horizon) : Infinity;
    if (t.verticalCurvatureAt) cornerTarget = Math.min(cornerTarget, crestCap);
    let target = Math.min(car.stats.maxSpeed * this.skill * speedMul, cornerTarget);
    if (blocker && blockGap < 12) target = Math.min(target, blocker.fwdSpeed + 2);

    o.throttle = v < target ? 1 : 0;
    const brakeRef =
      speedMul < 1 ? Math.min(cornerTarget, blocker && blockGap < 12 ? blocker.fwdSpeed + 2 : Infinity) : target;
    o.brake = v > brakeRef + 4 ? Math.min(1, (v - brakeRef) / 10) : 0;
    if (v > crestCap) o.brake = Math.max(o.brake, Math.min(1, (v - crestCap) / AI.brakeRamp));
    o.nitro = false;
    o.handbrake = false;

    if (v < 2 && o.throttle > 0 && o.brake === 0) this.stuckT += dt;
    else this.stuckT = 0;
    if (this.stuckT > 3) {
      const splitId = this.hasLegalSplits ? (this.track as NetworkRoute).legalSplitIdForHint(car.routeProjection.hint) : undefined;
      car.placeAt(s, this.lane, splitId);
      this.stuckT = 0;
    }
    return o;
  }

  /** Prime reusable flat-profile outputs at setup/reset rather than on the first driving tick. */
  private prepareRouteOutputs(): void {
    this.track.sampleAt(0, this.section);
    this.track.sampleAt(0, this.pt);
    this.track.sampleAt(0, this.aheadSection);
  }

  private forwardPreference(section: ReturnType<typeof createSection>, desired: number, min: number, max: number): number {
    let reverse = false;
    let best = desired;
    let distance = Infinity;
    for (let i = 0; i < section.lanes.length; i++) {
      const lane = section.lanes[i];
      if (lane.direction === -1) { reverse = true; continue; }
      const d = Math.abs(lane.centre - desired);
      if (d < distance) { distance = d; best = lane.centre; }
    }
    return reverse ? Math.max(min, Math.min(max, best)) : desired;
  }

  private oncomingReturn(
    car: CarPhysics, traffic: readonly TrafficObstacle[], s: number, v: number,
    myLat: number, desired: number, section: ReturnType<typeof createSection>, min: number, max: number,
  ): number {
    if (!this.hasOncoming) return NaN;
    for (let i = 0; i < traffic.length; i++) {
      const obs = traffic[i];
      if (obs.speedAlong >= 0 || Math.abs(obs.y - car.y) > 2.5) continue;
      const ds = wrapDelta(s, obs.s, this.track.length);
      if (ds <= 0 || ds > (v - obs.speedAlong) * AI.oncomingReturnTime + AI.followGap) continue;
      const clearance = CAR_HALF_WIDTH + obs.halfWidth + 0.8;
      if (Math.abs(obs.lateral - myLat) >= clearance && Math.abs(obs.lateral - desired) >= clearance) continue;
      const home = this.forwardPreference(section, desired, min, max);
      if (Math.abs(home - obs.lateral) >= clearance) return home;
    }
    return NaN;
  }

  /**
   * Required forward sight distance (m) for a traffic obstacle given our speed `v` and its
   * route-tangent speed `obsSpeed`, reserving braking distance + lane-change lead margin.
   */
  private trafficSightDistance(v: number, obsSpeed: number, wrecked: boolean): number {
    const dv = v > obsSpeed ? v - obsSpeed : 0;
    const decel = Math.max(10, AI.trafficBrakeDecel);
    const stopDist = (dv * dv) / (2 * decel);
    const lead = dv * AI.trafficSightTime;
    const extra = wrecked ? 14 : 10;
    const needed = stopDist + lead + AI.followGap + extra;
    // Opposing travel must cover the full closing-speed braking horizon, not T3's 145 m cap.
    const maxSight = this.hasOncoming && obsSpeed < 0 ? Math.max(AI.trafficMaxLookAhead, needed) : AI.trafficMaxLookAhead;
    return needed <= AI.passLookAhead ? AI.passLookAhead : needed > maxSight ? maxSight : needed;
  }

  /**
   * Kinematic safe speed cap (m/s) for an obstacle `ds` metres ahead (centre-to-centre) with
   * half-length `obsHalfLen` and route-tangent speed `obsSpeed`. Returns `Infinity` if clear.
   */
  private trafficSafeApproachSpeed(
    ds: number,
    obsHalfLen: number,
    obsSpeed: number,
    wrecked: boolean,
    decel: number,
  ): number {
    const safeBumperGap = (AI.followGap - CAR_HALF_LENGTH * 2) + (wrecked ? 2.5 : 1.2);
    const bumperGap = ds - CAR_HALF_LENGTH - obsHalfLen;
    const avail = bumperGap - safeBumperGap;
    const vObs = this.hasOncoming ? obsSpeed : Math.max(0, obsSpeed);
    if (avail <= 0) {
      return Math.max(0, vObs - Math.min(2.5, -avail * 0.6));
    }
    return Math.max(0, vObs + Math.sqrt(2 * Math.max(10, decel) * avail));
  }

  /**
   * Checks whether `candLane` (physical lateral offset) is clear of all entrants AND active
   * traffic/wrecks for passing `blocker` at `blockGap`, rejecting gaps a civilian or sliding
   * wreck is about to close (0012 §4 item 1). Zero allocations.
   */
  private isTrafficLaneFree(
    car: CarPhysics,
    blocker: CarPhysics | null,
    others: CarPhysics[],
    traffic: readonly TrafficObstacle[],
    s: number,
    v: number,
    blockGap: number,
    blockerSpeed: number,
    candLane: number,
    clearance: number,
  ): boolean {
    const len = this.track.length;
    const behind = -AI.alongsideBehind;
    const baseAhead = blockGap + 14;
    for (let i = 0; i < others.length; i++) {
      const other = others[i];
      if (other === car || other === blocker) continue;
      if (this.stepSplit && !this.sameSplitLeg(s, this.stepOnBranch, other, this.stepSplit)) continue;
      const ds = wrapDelta(s, other.s, len);
      if (ds > behind && ds < baseAhead && Math.abs(other.proj.lateral - candLane) < clearance) {
        return false;
      }
    }

    const dvBlock = v - blockerSpeed > 1 ? v - blockerSpeed : 1;
    const tPass = blockGap / dvBlock < 2.0 ? blockGap / dvBlock : 2.0;
    const tLat = tPass < 0.6 ? tPass : 0.6;
    const myY = car.y;

    for (let i = 0; i < traffic.length; i++) {
      const obs = traffic[i];
      if (obs.phys === blocker) continue;
      if (Math.abs(obs.y - myY) > 2.5) continue;
      if (this.stepSplit && !this.splitTrafficVisible(s, this.stepOnBranch, obs.s, this.stepSplit)) continue;

      // Never use the narrow squeeze margin to slip between a leader and an oncoming car.
      const effClear = (this.hasOncoming && obs.speedAlong < 0 ? Math.max(clearance, AI.passClearance + 0.8) : clearance)
        + (obs.halfWidth - CAR_HALF_WIDTH) + (obs.wrecked ? 0.25 : 0);
      const lat0 = obs.lateral;
      const lat1 = lat0 + obs.latVel * tLat;
      const latMin = lat0 < lat1 ? lat0 : lat1;
      const latMax = lat0 > lat1 ? lat0 : lat1;
      if (candLane < latMin - effClear || candLane > latMax + effClear) continue;

      const ds = wrapDelta(s, obs.s, len);
      if (this.hasOncoming && obs.speedAlong < 0 && ds > behind) {
        // Reserve the complete pass AND return, including both footprints. A slow follower
        // may accelerate, but cannot assume that the oncoming car will stop for the pass.
        const passTime = Math.max(0.8, (blockGap + CAR_HALF_LENGTH * 2 + AI.followGap) / dvBlock) + AI.oncomingReturnTime;
        if (ds < (v - obs.speedAlong) * passTime + AI.followGap) return false;
      }
      const dvObs = v > obs.speedAlong ? v - obs.speedAlong : 0;
      const extraAhead = dvObs * 0.35 + (obs.wrecked ? 4 : 0);
      if (ds > behind && ds < baseAhead + extraAhead) return false;

      // Predict longitudinal gap at pass completion so we don't commit to a gap a slower
      // civilian or stopped wreck ahead is closing onto the pass point.
      const dsAtPass = ds - blockGap + (obs.speedAlong - blockerSpeed) * tPass;
      const postPassMargin = 16 + dvObs * 0.25;
      if (dsAtPass > behind && dsAtPass < postPassMargin) return false;
      if (ds > behind && dsAtPass <= behind) return false;
    }
    return true;
  }

  /**
   * Scans evenly spaced physical lanes across `[minPhys, maxPhys]` to find an open corridor
   * closest to `prefPhys` when the immediate sides of a traffic blocker are occupied (e.g. two
   * staggered civilians in adjacent lanes). Returns `NaN` when the whole width is blocked.
   */
  private findOpenTrafficCorridor(
    car: CarPhysics,
    others: CarPhysics[],
    traffic: readonly TrafficObstacle[],
    s: number,
    v: number,
    blockGap: number,
    blockerSpeed: number,
    minPhys: number,
    maxPhys: number,
    prefPhys: number,
    clearance: number,
  ): number {
    if (minPhys > maxPhys) return NaN;
    const steps = 6;
    let best = NaN;
    let bestDist = Infinity;
    const span = maxPhys - minPhys;
    for (let k = 0; k <= steps; k++) {
      const cand = steps > 0 ? minPhys + (span * k) / steps : (minPhys + maxPhys) * 0.5;
      if (!this.isTrafficLaneFree(car, null, others, traffic, s, v, blockGap, blockerSpeed, cand, clearance)) {
        continue;
      }
      const d = Math.abs(cand - prefPhys);
      if (d < bestDist) {
        bestDist = d;
        best = cand;
      }
    }
    return best;
  }

  /**
   * Traffic-aware autopilot path (`?traffic&autopilot`): shares the same closing-speed sight
   * distance, rotated wreck footprint, multi-car corridor clearance, alongside protection and
   * kinematic braking as rivals so `?autopilot` threads and brakes cleanly through traffic.
   */
  private driveAutopilotTraffic(
    car: CarPhysics,
    others: CarPhysics[],
    traffic: readonly TrafficObstacle[],
    time: number,
    dt: number,
    speedMul: number,
  ): DriveInput {
    const t = this.track;
    const o = this.out;
    const v = Math.max(0, car.fwdSpeed);
    const s = this.guidanceS(car);
    if (this.hasLegalSplits) this.updateSplitCommitment(car, s, others, traffic);
    const myLat = car.proj.lateral;
    const L = AI.lookAheadBase + v * AI.lookAheadPerSpeed;
    const section = this.activeBranchSplit ? this.sampleTargetAt(s, this.section) : t.sampleAt(s, this.section);
    const p = this.activeBranchSplit ? this.sampleTargetAt(s + L, this.pt) : t.sampleAt(s + L, this.pt);
    const ahead = this.activeBranchSplit
      ? this.sampleTargetAt(s + Math.max(L + 22, AI.passRoomAhead), this.aheadSection)
      : t.sampleAt(s + Math.max(L + 22, AI.passRoomAhead), this.aheadSection);

    let maxC = 0;
    let nearMaxC = 0;
    let nearSignedC = 0;
    const horizon = 30 + v * 1.1;
    const nearWindow = L + 24;
    for (let k = 0; k <= horizon; k += 6) {
      const c = this.activeBranchSplit ? this.curvatureTargetAt(s + k) : t.curvatureAt(s + k);
      const ac = Math.abs(c);
      if (ac > maxC) maxC = ac;
      if (k <= nearWindow && ac > nearMaxC) {
        nearMaxC = ac;
        nearSignedC = c;
      }
    }

    const wallMargin = AI.wallMargin;
    const tightExtra =
      nearMaxC > AI.tightCornerCurv
        ? Math.min(AI.tightCornerMarginMax, (nearMaxC - AI.tightCornerCurv) * AI.tightCornerGain)
        : 0;
    const leftMargin = wallMargin + (nearSignedC < 0 ? tightExtra : 0);
    const rightMargin = wallMargin + (nearSignedC > 0 ? tightExtra : 0);
    const chordShift =
      nearSignedC > 0 ? tightExtra * AI.tightCornerChordComp : nearSignedC < 0 ? -tightExtra * AI.tightCornerChordComp : 0;
    const left = Math.max(0, Math.min(section.leftWidth, p.leftWidth) - leftMargin);
    const right = Math.max(0, Math.min(section.rightWidth, p.rightWidth) - rightMargin);
    const passLeft = Math.max(0, Math.min(left, ahead.leftWidth - leftMargin));
    const passRight = Math.max(0, Math.min(right, ahead.rightWidth - rightMargin));

    const tightLeftMargin = AI.trafficTightWallMargin + (nearSignedC < 0 ? tightExtra : 0);
    const tightRightMargin = AI.trafficTightWallMargin + (nearSignedC > 0 ? tightExtra : 0);
    const tightLeft = Math.max(left, Math.min(section.leftWidth, p.leftWidth, ahead.leftWidth) - tightLeftMargin);
    const tightRight = Math.max(right, Math.min(section.rightWidth, p.rightWidth, ahead.rightWidth) - tightRightMargin);

    let cornerTarget = Math.sqrt(AI.lateralGrip / Math.max(maxC, 1e-4));
    const crestCap = t.verticalCurvatureAt ? this.crestSpeed(s, horizon) : Infinity;
    if (t.verticalCurvatureAt) cornerTarget = Math.min(cornerTarget, crestCap);
    const baseTarget = Math.min(car.stats.maxSpeed * this.skill * speedMul, cornerTarget);

    if (this.passHoldT > 0) this.passHoldT = Math.max(0, this.passHoldT - dt);
    if (this.reopenT > 0) this.reopenT = Math.max(0, this.reopenT - dt);

    let desiredLane = Math.max(-left, Math.min(right, this.baseLane + Math.sin(time * 0.11 + this.phase) * 4));
    desiredLane = this.forwardPreference(section, desiredLane, -left, right);
    const minBodyGap = CAR_HALF_WIDTH * 2;
    const passClear = Math.max(minBodyGap + 0.8, AI.passClearance);
    const sideClear = Math.max(minBodyGap + 0.6, AI.sideClearance);

    // Find closest blocking entrant or traffic obstacle ahead.
    let blocker: CarPhysics | null = null;
    let blockerObs: TrafficObstacle | null = null;
    let blockGap = Infinity;
    let blockerLat = 0;
    let blockerSpeed = 0;
    let blockerExtraHalfW = 0;

    for (let i = 0; i < others.length; i++) {
      const other = others[i];
      if (other === car) continue;
      const ds = wrapDelta(s, other.s, t.length);
      if (ds <= 0 || ds >= AI.passLookAhead) continue;
      const oLat = other.proj.lateral;
      if (Math.abs(oLat - myLat) >= passClear * 0.9 && Math.abs(oLat - desiredLane) >= passClear * 0.9) continue;
      if (v > other.fwdSpeed + 0.5 || (v > 2 && other.fwdSpeed < 5)) {
        if (ds < blockGap) {
          blocker = other;
          blockerObs = null;
          blockGap = ds;
          blockerLat = oLat;
          blockerSpeed = other.fwdSpeed;
          blockerExtraHalfW = 0;
        }
      }
    }

    for (let i = 0; i < traffic.length; i++) {
      const obs = traffic[i];
      if (Math.abs(obs.y - car.y) > 2.5) continue;
      const ds = wrapDelta(s, obs.s, t.length);
      if (ds <= 0) continue;
      const sight = this.trafficSightDistance(v, obs.speedAlong, obs.wrecked);
      if (ds >= sight) continue;
      const extraHalfW = obs.halfWidth - CAR_HALF_WIDTH;
      const blockW = passClear * 0.9 + extraHalfW + (obs.wrecked ? 0.35 : 0);
      const ttc = ds / Math.max(1, v - obs.speedAlong);
      const predLat = obs.lateral + obs.latVel * (ttc < 0.5 ? ttc : 0.5);
      const blocks =
        Math.abs(obs.lateral - myLat) < blockW ||
        Math.abs(obs.lateral - this.lane) < blockW ||
        Math.abs(obs.lateral - desiredLane) < blockW ||
        Math.abs(predLat - myLat) < blockW;
      if (!blocks) continue;
      const closing = v > obs.speedAlong + 0.5 || obs.wrecked || (v > 2 && obs.speedAlong < 5)
        || (this.hasOncoming && baseTarget > obs.speedAlong + 1.5);
      if (closing && ds < blockGap) {
        blocker = obs.phys;
        blockerObs = obs;
        blockGap = ds;
        blockerLat = obs.lateral;
        blockerSpeed = obs.speedAlong;
        blockerExtraHalfW = extraHalfW;
      }
    }

    let passingCleanly = false;
    let activelyAvoiding = false;
    let tightSqueeze = false;
    let yieldCap = Infinity;

    if (blocker) {
      const effPassClear = passClear + blockerExtraHalfW + (blockerObs?.wrecked ? 0.35 : 0);
      const leftPhys = blockerLat - effPassClear;
      const rightPhys = blockerLat + effPassClear;
      const leftLane = leftPhys - chordShift;
      const rightLane = rightPhys - chordShift;
      const leftOpen =
        leftLane >= -passLeft &&
        this.isTrafficLaneFree(car, blocker, others, traffic, s, v, blockGap, blockerSpeed, leftPhys, sideClear);
      const rightOpen =
        rightLane <= passRight &&
        this.isTrafficLaneFree(car, blocker, others, traffic, s, v, blockGap, blockerSpeed, rightPhys, sideClear);
      const leftRoom = blockerLat - chordShift - -passLeft;
      const rightRoom = passRight - (blockerLat - chordShift);

      let chosen: -1 | 0 | 1 = 0;
      if (this.passSide === -1 && leftOpen) chosen = -1;
      else if (this.passSide === 1 && rightOpen) chosen = 1;
      else if (leftOpen && rightOpen) {
        if (myLat < blockerLat - 0.6 && leftRoom >= rightRoom - 1.5) chosen = -1;
        else if (myLat > blockerLat + 0.6 && rightRoom >= leftRoom - 1.5) chosen = 1;
        else chosen = leftRoom >= rightRoom ? -1 : 1;
      } else if (leftOpen) chosen = -1;
      else if (rightOpen) chosen = 1;

      if (chosen !== 0) {
        this.passSide = chosen;
        this.passHoldT = AI.passHoldTime;
        desiredLane = Math.max(-left, Math.min(right, chosen === -1 ? leftLane : rightLane));
        passingCleanly = true;
        activelyAvoiding = true;
      } else {
        // Check open multi-lane corridor across normal road bounds, then narrow-street squeeze fallback.
        const altPhys = this.findOpenTrafficCorridor(
          car, others, traffic, s, v, blockGap, blockerSpeed,
          -passLeft + chordShift, passRight + chordShift, myLat, sideClear,
        );
        if (!Number.isNaN(altPhys)) {
          desiredLane = Math.max(-left, Math.min(right, altPhys - chordShift));
          this.passSide = altPhys < blockerLat ? -1 : 1;
          this.passHoldT = AI.passHoldTime * 0.5;
          passingCleanly = true;
          activelyAvoiding = true;
        } else {
          const tightClear = minBodyGap + AI.trafficTightPassGap;
          const squeezePhys = this.findOpenTrafficCorridor(
            car, others, traffic, s, v, blockGap, blockerSpeed,
            -tightLeft + chordShift, tightRight + chordShift, myLat, tightClear,
          );
          if (!Number.isNaN(squeezePhys)) {
            desiredLane = Math.max(-tightLeft, Math.min(tightRight, squeezePhys - chordShift));
            this.passSide = squeezePhys < blockerLat ? -1 : 1;
            passingCleanly = true;
            activelyAvoiding = true;
            tightSqueeze = true;
          } else {
            this.passSide = 0;
          }
        }
      }
    } else if (this.passHoldT <= 0) {
      this.passSide = 0;
    }

    // Alongside side-by-side protection (entrants + traffic).
    const boundLeft = tightSqueeze ? tightLeft : left;
    const boundRight = tightSqueeze ? tightRight : right;
    let minAllowed = -boundLeft;
    let maxAllowed = boundRight;
    let squeezed = false;
    let squeezeYieldSpeed = Infinity;

    for (let i = 0; i < others.length; i++) {
      const other = others[i];
      if (other === car) continue;
      const ds = wrapDelta(s, other.s, t.length);
      if (ds <= -AI.alongsideBehind || ds >= AI.alongsideAhead) continue;
      if (other === blocker && ds > minBodyGap + 0.6) continue;
      const oLat = other.proj.lateral;
      const sign = myLat < oLat ? -1 : 1;
      if (sign === -1) {
        const cap = oLat - sideClear - chordShift;
        if (cap < -boundLeft) {
          squeezed = true;
          if (ds > -0.3) squeezeYieldSpeed = Math.min(squeezeYieldSpeed, other.fwdSpeed - 3);
        }
        maxAllowed = Math.min(maxAllowed, cap);
      } else {
        const floor = oLat + sideClear - chordShift;
        if (floor > boundRight) {
          squeezed = true;
          if (ds > -0.3) squeezeYieldSpeed = Math.min(squeezeYieldSpeed, other.fwdSpeed - 3);
        }
        minAllowed = Math.max(minAllowed, floor);
      }
    }

    for (let i = 0; i < traffic.length; i++) {
      const obs = traffic[i];
      if (Math.abs(obs.y - car.y) > 2.5) continue;
      const ds = wrapDelta(s, obs.s, t.length);
      const lenDelta = obs.halfLength - CAR_HALF_LENGTH;
      if (ds <= -(AI.alongsideBehind + lenDelta) || ds >= AI.alongsideAhead + lenDelta) continue;
      if (obs.phys === blocker && ds > minBodyGap + 0.6) continue;
      const effSide = (tightSqueeze ? minBodyGap + AI.trafficTightPassGap : sideClear) + (obs.halfWidth - CAR_HALF_WIDTH);
      const oLat = obs.lateral;
      const sign = myLat < oLat ? -1 : 1;
      if (sign === -1) {
        const cap = oLat - effSide - chordShift;
        if (cap < -boundLeft) {
          squeezed = true;
          if (ds > -0.3) squeezeYieldSpeed = Math.min(squeezeYieldSpeed, Math.max(0, obs.speedAlong - 2));
        }
        maxAllowed = Math.min(maxAllowed, cap);
      } else {
        const floor = oLat + effSide - chordShift;
        if (floor > boundRight) {
          squeezed = true;
          if (ds > -0.3) squeezeYieldSpeed = Math.min(squeezeYieldSpeed, Math.max(0, obs.speedAlong - 2));
        }
        minAllowed = Math.max(minAllowed, floor);
      }
      if (Math.abs(oLat - desiredLane) < effSide) activelyAvoiding = true;
    }

    if (minAllowed <= maxAllowed) {
      desiredLane = Math.max(minAllowed, Math.min(maxAllowed, desiredLane));
      if (this.lane < minAllowed && myLat > this.lane) this.lane = Math.min(minAllowed, myLat);
      if (this.lane > maxAllowed && myLat < this.lane) this.lane = Math.max(maxAllowed, myLat);
    } else {
      squeezed = true;
      desiredLane = Math.max(-boundLeft, Math.min(boundRight, myLat));
    }

    if (squeezed && squeezeYieldSpeed < Infinity) {
      yieldCap = Math.min(yieldCap, Math.max(0, squeezeYieldSpeed));
    }
    if (tightSqueeze) {
      yieldCap = Math.min(yieldCap, Math.max(blockerSpeed + 14, 30));
    }

    const returnLane = this.oncomingReturn(car, traffic, s, v, myLat, desiredLane, section, -boundLeft, boundRight);
    if (Number.isFinite(returnLane)) {
      desiredLane = returnLane;
      activelyAvoiding = true;
      this.passSide = 0;
      passingCleanly = true;
    }
    const outsideCorridor = minAllowed <= maxAllowed && (this.lane < minAllowed || this.lane > maxAllowed);
    const trackRate = outsideCorridor ? AI.laneChangeRate * 2.4 : activelyAvoiding ? AI.laneChangeRate * 1.15 : 2.0;
    this.lane += (desiredLane - this.lane) * Math.min(1, trackRate * dt);
    this.lane = Math.max(-boundLeft, Math.min(boundRight, this.lane));

    // Steering (shorten look-ahead when actively evading a close traffic blocker so the car turns crisply around it)
    const steerP =
      Number.isFinite(returnLane)
        ? (this.activeBranchSplit ? this.sampleTargetAt(s + Math.min(L, 12), this.aheadSection) : t.sampleAt(s + Math.min(L, 12), this.aheadSection))
        : blockerObs && passingCleanly && blockGap < L
        ? (this.activeBranchSplit ? this.sampleTargetAt(s + Math.max(7, Math.min(L, blockGap + 2)), this.aheadSection) : t.sampleAt(s + Math.max(7, Math.min(L, blockGap + 2)), this.aheadSection))
        : p;
    const tx = steerP.x - steerP.tz * this.lane;
    const tz = steerP.z + steerP.tx * this.lane;
    const dx = tx - car.x;
    const dz = tz - car.z;
    const fx = Math.sin(car.heading);
    const fz = Math.cos(car.heading);
    const f = dx * fx + dz * fz;
    const r = dx * -fz + dz * fx;
    const angle = Math.atan2(r, f);
    o.steer = Math.max(-1, Math.min(1, angle * AI.steerGain));

    // Closing-speed braking against all threatening traffic obstacles in our path or target lane.
    yieldCap = Math.min(
      yieldCap,
      this.computeTrafficYieldCap(car, traffic, s, v, myLat, desiredLane, blocker, passingCleanly),
    );
    if (blocker && !blockerObs && blockGap < 12) {
      yieldCap = Math.min(yieldCap, blocker.fwdSpeed + 2);
    }

    const target = Math.min(baseTarget, yieldCap);
    o.throttle = v < target ? 1 : 0;
    const cornerBrake =
      v > cornerTarget + AI.brakeMargin ? Math.min(1, (v - cornerTarget) / AI.brakeRamp) : 0;
    const yieldBrake =
      yieldCap < Infinity && v > yieldCap + AI.yieldBrakeMargin
        ? Math.min(1, (v - yieldCap) / AI.brakeRamp)
        : 0;
    const crestBrake = v > crestCap ? Math.min(1, (v - crestCap) / AI.brakeRamp) : 0;
    o.brake = Math.max(cornerBrake, yieldBrake, crestBrake);
    o.nitro = false;
    o.handbrake = false;

    if (v < 2 && o.throttle > 0 && o.brake === 0) this.stuckT += dt;
    else this.stuckT = 0;
    if (this.stuckT > 3) {
      const splitId = this.hasLegalSplits ? (this.track as NetworkRoute).legalSplitIdForHint(car.routeProjection.hint) : undefined;
      car.placeAt(s, this.lane, splitId);
      this.stuckT = 0;
    }
    return o;
  }

  /**
   * Computes the strictest kinematic approach speed cap across all active traffic obstacles
   * ahead in our current or target lateral corridor (0012 §4 item 1). Zero allocations.
   */
  private computeTrafficYieldCap(
    car: CarPhysics,
    traffic: readonly TrafficObstacle[],
    s: number,
    v: number,
    myLat: number,
    desiredLane: number,
    blocker: CarPhysics | null,
    passingCleanly: boolean,
  ): number {
    const len = this.track.length;
    const myY = car.y;
    const minBodyGap = CAR_HALF_WIDTH * 2;
    const baseDecel = AI.trafficBrakeDecel;
    let cap = Infinity;

    for (let i = 0; i < traffic.length; i++) {
      const obs = traffic[i];
      if (Math.abs(obs.y - myY) > 2.5) continue;
      if (this.stepSplit && !this.splitTrafficVisible(s, this.stepOnBranch, obs.s, this.stepSplit)) continue;
      const ds = wrapDelta(s, obs.s, len);
      // Obstacles with `ds <= 2.2` are already alongside our nose (handled by alongside protection).
      if (ds <= 2.2) continue;
      const sight = this.trafficSightDistance(v, obs.speedAlong, obs.wrecked);
      if (ds >= sight) continue;

      const extraHalfW = obs.halfWidth - CAR_HALF_WIDTH;
      const physWidth = minBodyGap + extraHalfW;
      const targetRiskW = physWidth + (obs.wrecked ? 0.65 : 0.45);
      // When already committed to an open passing lane, only treat genuine bumper overlap as in-path
      // so we never stall at low speed beside an obstacle we are already steering clear of.
      const currentRiskW = passingCleanly ? physWidth + 0.25 : targetRiskW;
      const latGapNow = Math.abs(obs.lateral - myLat);
      const latGapAim = Math.abs(obs.lateral - desiredLane);
      const inCurrentPath = latGapNow < currentRiskW;
      const inTargetPath = latGapAim < targetRiskW;
      if (!inCurrentPath && !inTargetPath) continue;

      const isPrimary = obs.phys === blocker;
      const bumperGap = ds - CAR_HALF_LENGTH - obs.halfLength;
      if (inTargetPath && (!isPrimary || !passingCleanly)) {
        // Either we cannot pass (boxed in) or another obstacle sits in our target lane:
        // obey the full smooth stopping curve down to `obs.speedAlong`.
        const vSafe = this.trafficSafeApproachSpeed(ds, obs.halfLength, obs.speedAlong, obs.wrecked, baseDecel);
        if (vSafe < cap) cap = vSafe;
      } else if (inCurrentPath) {
        // Actively steering around this obstacle into a clear target lane, but still laterally
        // overlapping its bumper: scrub speed if closing too fast to clear laterally, while
        // keeping enough crawl speed (`>= 8 m/s` when `bumperGap > 1.5 m`) so steering stays live.
        const dv = v > obs.speedAlong ? v - obs.speedAlong : 0;
        const needLat = currentRiskW - latGapNow;
        const tClear = needLat / 6.0;
        if (bumperGap < dv * (tClear + 0.16) + 3.0) {
          let vSafe = this.trafficSafeApproachSpeed(ds, obs.halfLength, obs.speedAlong, obs.wrecked, baseDecel * 1.25);
          if ((passingCleanly || (this.hasOncoming && obs.speedAlong < 0 && obs.speedAlong > -4 && !inTargetPath)) && vSafe < 8) {
            vSafe = bumperGap > 1.2 ? 9 : 6.5;
          }
          if (vSafe < cap) cap = vSafe;
        }
      }
    }
    return cap;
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
      if (this.stepSplit && !this.sameSplitLeg(s, this.stepOnBranch, other, this.stepSplit)) continue;
      const ds = wrapDelta(s, other.s, len);
      if (ds > behind && ds < ahead && Math.abs(other.proj.lateral - candLane) < clearance) {
        return false;
      }
    }
    return true;
  }

  /** Keep the established pack envelope; the faster free-road profile never forces a pass. */
  private closeRacing(car: CarPhysics, others: CarPhysics[], s: number): boolean {
    if (!this.competitive) return false;
    for (const other of others) {
      if (other === car || Math.abs(other.y - car.y) > 2.5) continue;
      if (this.stepSplit && !this.sameSplitLeg(s, this.stepOnBranch, other, this.stepSplit)) continue;
      if (Math.abs(wrapDelta(s, this.guidanceS(other), this.track.length)) < COMPETITIVE_AI.closeRacingRange) return true;
    }
    return false;
  }

  private driveRival(
    car: CarPhysics,
    others: CarPhysics[],
    time: number,
    dt: number,
    speedMul: number,
    traffic?: readonly TrafficObstacle[],
  ): DriveInput {
    const t = this.track;
    const o = this.out;
    const v = Math.max(0, car.fwdSpeed);
    const s = this.guidanceS(car);
    if (this.hasLegalSplits) this.updateSplitCommitment(car, s, others, traffic);
    const myLat = car.proj.lateral;
    const coolingDown = speedMul < 1;
    const hasTraffic = traffic !== undefined && traffic.length > 0;
    this.lastSwitchClosed = false;

    const closeRacing = this.closeRacing(car, others, s);
    const profile = closeRacing ? COMPETITIVE_PACES.easy : this.profile;
    const planningBudget = closeRacing ? Math.min(this.cornerPlanningBudget, COMPETITIVE_AI.closeRacingBudget) : this.cornerPlanningBudget;
    const rawL = AI.lookAheadBase + v * (this.competitive ? profile.lookAheadPerSpeed : AI.lookAheadPerSpeed);
    const L = this.competitive && (car.stats.maxSpeed > 70 || car.stats.accel > 35) ? Math.min(48, rawL) : rawL;
    const section = this.activeBranchSplit ? this.sampleTargetAt(s, this.section) : t.sampleAt(s, this.section);
    const p = this.activeBranchSplit ? this.sampleTargetAt(s + L, this.pt) : t.sampleAt(s + L, this.pt);
    const ahead = this.activeBranchSplit
      ? this.sampleTargetAt(s + Math.max(L + 22, AI.passRoomAhead), this.aheadSection)
      : t.sampleAt(s + Math.max(L + 22, AI.passRoomAhead), this.aheadSection);

    // --- 1. Per-driver character & curvature scan ----------------------------
    const deficit = Math.max(0, 1 - this.skill);
    // Anchor straight cap near the car's drag-limited speed (~0.884 × car.stats.maxSpeed) and trade speed
    // against cornering grip via `archetype` so rivals battle on both straights and bends.
    const topBase = this.competitive ? this.profile.topSpeedBase : AI.topSpeedBase;
    const topSpread = this.competitive ? this.profile.topSpeedSpread : AI.topSpeedSpread;
    const cornerSpread = this.competitive ? this.profile.cornerSkillSpread : AI.cornerSkillSpread;
    const speedShare = Math.max(
      0.76,
      Math.min(1, topBase - Math.max(0, deficit - 0.04) * topSpread + this.archetype * AI.speedJitter),
    );
    const cornerShare = Math.max(
      0.74,
      Math.min(0.99, 1 - deficit * cornerSpread - this.archetype * AI.traitJitter),
    );
    const brakeScale = Math.max(
      1.0,
      Math.min(1.45, 1 + deficit * this.pace.brakePointSpread + (this.brakeBias + 1) * 0.5 * AI.traitJitter * 1.4),
    );
    let straightCap = car.stats.maxSpeed * speedShare * speedMul;
    const rawCatchup = this.raceDifficulty === 'hard' ? CATCHUP.strength * 2.2 : CATCHUP.strength;
    const catchupStrength = CATCHUP.enabled ? Math.max(0, Math.min(2, rawCatchup)) : 0;
    const pressure = this.catchupRevision === car.placementRevision ? this.catchup * catchupStrength : 0;
    const difficulty = DDA.enabled && this.difficultyRevision === car.placementRevision
      ? this.difficulty * Math.max(0, Math.min(1, DDA.strength)) : 0;
    const speedBonus = Math.max(-DDA.speedBonus, Math.min(Math.max(DDA.speedBonus, CATCHUP.speedBonus * catchupStrength),
      CATCHUP.speedBonus * pressure + DDA.speedBonus * difficulty));
    const accelBonus = Math.max(-DDA.accelBonus, Math.min(Math.max(DDA.accelBonus, CATCHUP.accelBonus * catchupStrength),
      CATCHUP.accelBonus * pressure + DDA.accelBonus * difficulty));
    const assistedCap = straightCap + (car.stats.maxSpeed - straightCap) * Math.min(1, pressure)
      + car.stats.maxSpeed * speedBonus;
    const peak = Math.max(v, car.stats.maxSpeed * (1 + speedBonus));

    const baseHorizon = (30 + v * 1.1) * brakeScale;
    let effectiveHorizon =
      this.mistakeKind === 'earlyBrake' && this.mistakeT > 0
        ? baseHorizon * (1 + 0.4 * AI.mistakeStrength)
        : baseHorizon;
    if (speedBonus > 0 || (this.competitive && (car.stats.maxSpeed > 70 || car.stats.accel > 35))) {
      effectiveHorizon = Math.max(
        effectiveHorizon,
        peak * peak / (2 * Math.max(1, car.stats.brake * AI.brakeDecelFraction)) + AI.brakeBuffer + peak * AI.brakeReactionTime,
      );
    }
    let maxC = 0;
    let peakSignedC = 0;
    let nearMaxC = 0;
    let nearSignedC = 0;
    const nearWindow = L + 24;
    for (let k = 0; k <= effectiveHorizon; k += 6) {
      const c = this.activeBranchSplit ? this.curvatureTargetAt(s + k) : t.curvatureAt(s + k);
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
    const wallMargin = this.competitive ? profile.wallMargin : AI.wallMargin;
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
    this.updateMistakes(dt, v, maxC, peakSignedC, coolingDown || closeRacing, deficit);

    const effectiveGrip = planningBudget * cornerShare;
    const curvView = this.activeBranchSplit ? this.branchCurvatureView : t;
    let cornerTarget = this.competitive
      ? cornerApproachSpeed(curvView, s, effectiveHorizon, v, car.stats.brake, effectiveGrip,
          Math.min(planningBudget, closeRacing ? COMPETITIVE_AI.closeSustainedBudget : this.profile.sustainedCornerBudget) * cornerShare)
      : Math.sqrt(effectiveGrip / Math.max(maxC, 1e-4));
    if (this.mistakeT > 0) {
      if (this.mistakeKind === 'earlyBrake') {
        cornerTarget *= Math.max(0.88, 1 - 0.06 * AI.mistakeStrength);
      } else if (this.mistakeKind === 'lift' && Math.abs(this.activeBranchSplit ? this.curvatureTargetAt(s + 10) : t.curvatureAt(s + 10)) > 0.003) {
        cornerTarget *= Math.max(0.86, 1 - 0.09 * AI.mistakeStrength);
      } else if (this.mistakeKind === 'wideLine') {
        cornerTarget *= Math.max(0.92, 1 - 0.03 * AI.mistakeStrength);
      }
    }

    const crestCap = t.verticalCurvatureAt ? this.crestSpeed(s, effectiveHorizon) : Infinity;
    if (t.verticalCurvatureAt) cornerTarget = Math.min(cornerTarget, crestCap);
    let catchupSafe = (pressure > 0 || difficulty !== 0) && car.grounded && !car.airborne && v >= CATCHUP.minSpeed
      && !car.touchingWall && car.touching.size === 0 && car.slip < 0.12 && !car.drifting
      && this.mistakeT <= 0 && cornerTarget >= assistedCap;
    if (catchupSafe) {
      for (let ahead = 0; ahead <= effectiveHorizon; ahead += 1) {
        if (t.isJumpAt?.(s + ahead)) { catchupSafe = false; break; }
      }
    }
    if (catchupSafe) straightCap = assistedCap;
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
    if (hasTraffic) desiredLane = this.forwardPreference(section, desiredLane, -left, right);

    const minBodyGap = CAR_HALF_WIDTH * 2;
    const passClear = Math.max(minBodyGap + 0.8, this.competitive ? COMPETITIVE_AI.passClearance : AI.passClearance);
    const sideClear = Math.max(minBodyGap + 0.6, this.competitive ? COMPETITIVE_AI.sideClearance : AI.sideClearance);
    const minPassRoom = minBodyGap + AI.passMinGap;

    // Detect closest blocker ahead (works at low speeds too for stopped/crashed cars or closing traffic,
    // while avoiding launch swerves when the grid accelerates together at matched speeds).
    let blocker: CarPhysics | null = null;
    let blockerObs: TrafficObstacle | null = null;
    let blockGap = Infinity;
    for (let i = 0; i < others.length; i++) {
      const other = others[i];
      if (other === car) continue;
      if (this.stepSplit && !this.sameSplitLeg(s, this.stepOnBranch, other, this.stepSplit)) continue;
      const ds = wrapDelta(s, this.competitive ? this.guidanceS(other) : other.s, t.length);
      if (ds <= 0 || ds >= AI.passLookAhead) continue;
      if (this.competitive && ds <= AI.yieldTieDistance && !yieldsToRacer(car, other, others, ds)) continue;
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

    if (hasTraffic) {
      const myY = car.y;
      for (let i = 0; i < traffic.length; i++) {
        const obs = traffic[i];
        if (Math.abs(obs.y - myY) > 2.5) continue;
        if (this.stepSplit && !this.splitTrafficVisible(s, this.stepOnBranch, obs.s, this.stepSplit)) continue;
        const ds = wrapDelta(s, obs.s, t.length);
        if (ds <= 0) continue;
        const sight = this.trafficSightDistance(v, obs.speedAlong, obs.wrecked);
        if (ds >= sight) continue;
        const extraHalfW = obs.halfWidth - CAR_HALF_WIDTH;
        const blockW = passClear * 0.9 + extraHalfW + (obs.wrecked ? 0.35 : 0);
        const ttc = ds / Math.max(1, v - obs.speedAlong);
        const predLat = obs.lateral + obs.latVel * (ttc < 0.5 ? ttc : 0.5);
        const blocksPath =
          Math.abs(obs.lateral - myLat) < blockW ||
          Math.abs(obs.lateral - this.lane) < blockW ||
          Math.abs(obs.lateral - desiredLane) < blockW ||
          Math.abs(predLat - myLat) < blockW;
        if (!blocksPath) continue;
        const closing = v > obs.speedAlong + 0.5;
        const slowObstacle = obs.wrecked || (v > 2 && obs.speedAlong < 5);
        const fasterPace = v > baseTarget - 4 && baseTarget > obs.speedAlong + 1.5 && ds < sight * 0.85;
        if (closing || slowObstacle || fasterPace || (this.hasOncoming && baseTarget > obs.speedAlong + 1.5)) {
          if (ds < blockGap) {
            blocker = obs.phys;
            blockerObs = obs;
            blockGap = ds;
          }
        }
      }
    }

    let passingCleanly = false;
    let activelyAvoiding = false;
    let tightSqueeze = false;
    let yieldCap = Infinity;
    let boundLeft = left;
    let boundRight = right;

    if (blocker) {
      const bl = blockerObs ? blockerObs.lateral : blocker.proj.lateral;
      const blockerSpeed = blockerObs ? blockerObs.speedAlong : blocker.fwdSpeed;
      const extraHalfW = blockerObs ? blockerObs.halfWidth - CAR_HALF_WIDTH : 0;
      const effPassClear = blockerObs ? passClear + extraHalfW + (blockerObs.wrecked ? 0.35 : 0) : passClear;
      const effMinPassRoom = blockerObs ? minPassRoom + extraHalfW : minPassRoom;
      const leftPhys = bl - effPassClear;
      const rightPhys = bl + effPassClear;
      const leftLane = leftPhys - chordShift;
      const rightLane = rightPhys - chordShift;

      // Full-clearance check for starting a new pass or switching sides.
      const leftOpen =
        leftLane >= -passLeft &&
        (hasTraffic
          ? this.isTrafficLaneFree(car, blocker, others, traffic, s, v, blockGap, blockerSpeed, leftPhys, sideClear)
          : this.isLaneFree(car, blocker, others, s, blockGap, leftPhys, sideClear));
      const rightOpen =
        rightLane <= passRight &&
        (hasTraffic
          ? this.isTrafficLaneFree(car, blocker, others, traffic, s, v, blockGap, blockerSpeed, rightPhys, sideClear)
          : this.isLaneFree(car, blocker, others, s, blockGap, rightPhys, sideClear));
      const leftRoom = bl - chordShift - -passLeft;
      const rightRoom = passRight - (bl - chordShift);

      // "Truly closed" check for an already-committed passing side: only closed when the car
      // physically cannot fit on that side (not merely when the other side has slightly more room).
      const leftHoldPhys = Math.max(-left + chordShift, leftPhys);
      const rightHoldPhys = Math.min(right + chordShift, rightPhys);
      const leftStillFits =
        bl - chordShift - -left >= effMinPassRoom &&
        bl - chordShift - -passLeft >= effMinPassRoom &&
        (hasTraffic
          ? this.isTrafficLaneFree(car, blocker, others, traffic, s, v, blockGap, blockerSpeed, leftHoldPhys, minBodyGap + 0.5)
          : this.isLaneFree(car, blocker, others, s, blockGap, leftHoldPhys, minBodyGap + 0.5));
      const rightStillFits =
        right - (bl - chordShift) >= effMinPassRoom &&
        passRight - (bl - chordShift) >= effMinPassRoom &&
        (hasTraffic
          ? this.isTrafficLaneFree(car, blocker, others, traffic, s, v, blockGap, blockerSpeed, rightHoldPhys, minBodyGap + 0.5)
          : this.isLaneFree(car, blocker, others, s, blockGap, rightHoldPhys, minBodyGap + 0.5));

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
        // Against a slow/stopped traffic wreck, allow steering around once slowed down so we never jam.
        const slowTrafficBlocker = blockerObs !== null && blockerSpeed < 10 && (v < 18 || (blockerObs.wrecked && blockGap > 5));
        const tooCloseToCross = !slowTrafficBlocker && blockGap < AI.passCrossGap;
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
      } else if (hasTraffic && blockerObs) {
        // Immediate sides of a traffic blocker are occupied: search for an open multi-lane
        // corridor first, then a narrow-street squeeze fallback (preserving A10 tightExtra).
        const altPhys = this.findOpenTrafficCorridor(
          car, others, traffic, s, v, blockGap, blockerSpeed,
          -passLeft + chordShift, passRight + chordShift, myLat, sideClear,
        );
        if (!Number.isNaN(altPhys)) {
          desiredLane = Math.max(-left, Math.min(right, altPhys - chordShift));
          this.passSide = altPhys < bl ? -1 : 1;
          this.passHoldT = AI.passHoldTime * 0.5;
          passingCleanly = true;
          activelyAvoiding = true;
        } else {
          const tightLeftMargin = AI.trafficTightWallMargin + (nearSignedC < 0 ? tightExtra : 0);
          const tightRightMargin = AI.trafficTightWallMargin + (nearSignedC > 0 ? tightExtra : 0);
          const tightLeft = Math.max(left, Math.min(section.leftWidth, p.leftWidth, ahead.leftWidth) - tightLeftMargin);
          const tightRight = Math.max(right, Math.min(section.rightWidth, p.rightWidth, ahead.rightWidth) - tightRightMargin);
          const tightClear = minBodyGap + AI.trafficTightPassGap;
          const squeezePhys = this.findOpenTrafficCorridor(
            car, others, traffic, s, v, blockGap, blockerSpeed,
            -tightLeft + chordShift, tightRight + chordShift, myLat, tightClear,
          );
          if (!Number.isNaN(squeezePhys)) {
            boundLeft = tightLeft;
            boundRight = tightRight;
            desiredLane = Math.max(-boundLeft, Math.min(boundRight, squeezePhys - chordShift));
            this.passSide = squeezePhys < bl ? -1 : 1;
            passingCleanly = true;
            activelyAvoiding = true;
            tightSqueeze = true;
            yieldCap = Math.min(yieldCap, Math.max(blockerSpeed + 14, 30));
          }
        }
      }
    } else if (this.passHoldT <= 0) {
      this.passSide = 0;
    }

    // --- 4. Side-by-side protection (strict alongside window, hysteresis, yield on squeeze) ---
    // Excludes cars behind (-alongsideBehind) and blockers further ahead (+alongsideAhead).
    let minAllowed = -boundLeft;
    let maxAllowed = boundRight;
    let nearestAlongside: CarPhysics | null = null;
    let nearestAlongsideSpeed = 0;
    let nearestAlongsideDist = Infinity;
    let nearestAlongsideSign: -1 | 0 | 1 = 0;
    let squeezed = false;
    let squeezeYieldSpeed = Infinity;

    for (let i = 0; i < others.length; i++) {
      const other = others[i];
      if (other === car) continue;
      if (this.stepSplit && !this.sameSplitLeg(s, this.stepOnBranch, other, this.stepSplit)) continue;
      const ds = wrapDelta(s, this.competitive ? this.guidanceS(other) : other.s, t.length);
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
        nearestAlongsideSpeed = other.fwdSpeed;
        nearestAlongsideSign = sign;
      }

      if (sign === -1) {
        // We are on the neighbour's LEFT; keep our lane <= oLat - sideClear - chordShift.
        const cap = oLat - sideClear - chordShift;
        if (cap < -boundLeft) {
          squeezed = true;
          if (this.competitive ? yieldsToRacer(car, other, others, ds) : ds > -0.3) squeezeYieldSpeed = Math.min(squeezeYieldSpeed, other.fwdSpeed - 3);
        }
        maxAllowed = Math.min(maxAllowed, cap);
      } else {
        // We are on the neighbour's RIGHT; keep our lane >= oLat + sideClear - chordShift.
        const floor = oLat + sideClear - chordShift;
        if (floor > boundRight) {
          squeezed = true;
          if (this.competitive ? yieldsToRacer(car, other, others, ds) : ds > -0.3) squeezeYieldSpeed = Math.min(squeezeYieldSpeed, other.fwdSpeed - 3);
        }
        minAllowed = Math.max(minAllowed, floor);
      }

      // Narrow road ahead while side-by-side: trailing car yields cleanly before entering the funnel.
      // A stable tie-break makes exactly one of two level entrants yield, preventing mutual stops.
      if (passLeft + passRight < sideClear + 1.2 && (this.competitive ? yieldsToRacer(car, other, others, ds) : (t.verticalCurvatureAt ? ds > 0 : ds > -0.2))) {
        squeezed = true;
        squeezeYieldSpeed = Math.min(squeezeYieldSpeed, other.fwdSpeed - 3.5);
      }

      if (Math.abs(oLat - desiredLane) < sideClear) activelyAvoiding = true;
    }

    if (hasTraffic) {
      const myY = car.y;
      const baseSide = tightSqueeze ? minBodyGap + AI.trafficTightPassGap : sideClear;
      for (let i = 0; i < traffic.length; i++) {
        const obs = traffic[i];
        if (Math.abs(obs.y - myY) > 2.5) continue;
        if (this.stepSplit && !this.splitTrafficVisible(s, this.stepOnBranch, obs.s, this.stepSplit)) continue;
        const ds = wrapDelta(s, obs.s, t.length);
        const lenDelta = obs.halfLength - CAR_HALF_LENGTH;
        if (ds <= -(AI.alongsideBehind + lenDelta) || ds >= AI.alongsideAhead + lenDelta) continue;
        if (obs.phys === blocker && ds > minBodyGap + 0.6) continue;

        const effSide = baseSide + (obs.halfWidth - CAR_HALF_WIDTH) + (obs.wrecked ? 0.2 : 0);
        const oLat = obs.lateral;
        let sign: -1 | 1;
        if (obs.phys === this.alongsideCar && this.alongsideSign !== 0) {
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
          nearestAlongside = obs.phys;
          nearestAlongsideSpeed = obs.speedAlong;
          nearestAlongsideSign = sign;
        }

        const obsSpd = obs.speedAlong > 0 ? obs.speedAlong : 0;
        // A wreck or stopped civilian alongside will never go first: yielding to its speed holds the
        // rival at zero for good when it narrows the road (network routes only, as the funnel rule below).
        const stoppedAlongside = (obs.wrecked || obs.speedAlong < AI.trafficFunnelStoppedSpeed) && !!t.verticalCurvatureAt;
        if (sign === -1) {
          const cap = oLat - effSide - chordShift;
          if (cap < -boundLeft) {
            squeezed = true;
            if (ds > -0.3 && !stoppedAlongside) squeezeYieldSpeed = Math.min(squeezeYieldSpeed, Math.max(0, obsSpd - 2));
          }
          maxAllowed = Math.min(maxAllowed, cap);
        } else {
          const floor = oLat + effSide - chordShift;
          if (floor > boundRight) {
            squeezed = true;
            if (ds > -0.3 && !stoppedAlongside) squeezeYieldSpeed = Math.min(squeezeYieldSpeed, Math.max(0, obsSpd - 2));
          }
          minAllowed = Math.max(minAllowed, floor);
        }

        // A wreck or stopped civilian alongside is passed at a crawl, not yielded behind: it will never
        // go first, so on a 12 m deck in a tight corner this funnel rule held the rival at zero forever
        // (T5, network routes only).
        if (passLeft + passRight < effSide + 1.2 && ds > -0.2 && !stoppedAlongside) {
          squeezed = true;
          squeezeYieldSpeed = Math.min(squeezeYieldSpeed, Math.max(0, obsSpd - 2.5));
        }

        if (Math.abs(oLat - desiredLane) < effSide) activelyAvoiding = true;
      }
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
        desiredLane = nearestAlongsideSign < 0 ? -boundLeft : boundRight;
        const gap = wrapDelta(s, nearestAlongside.s, t.length);
        // Civilians retain traffic-specific yielding; network entrants share one tie-break rule.
        const yieldToNeighbour = this.competitive && others.includes(nearestAlongside)
          ? yieldsToRacer(car, nearestAlongside, others, gap)
          : gap > -0.4;
        if (yieldToNeighbour) {
          squeezeYieldSpeed = Math.min(squeezeYieldSpeed, nearestAlongsideSpeed - 4);
        }
      } else {
        desiredLane = Math.max(-boundLeft, Math.min(boundRight, myLat));
      }
    }
    desiredLane = Math.max(-boundLeft, Math.min(boundRight, desiredLane));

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
    const returnLane = hasTraffic
      ? this.oncomingReturn(car, traffic, s, v, myLat, desiredLane, section, -boundLeft, boundRight)
      : NaN;
    if (Number.isFinite(returnLane)) {
      desiredLane = returnLane;
      activelyAvoiding = true;
      this.passSide = 0;
      passingCleanly = true;
    }
    const outsideCorridor = minAllowed <= maxAllowed && (this.lane < minAllowed || this.lane > maxAllowed);
    const trackRate = outsideCorridor ? AI.laneChangeRate * 2.4 : activelyAvoiding ? AI.laneChangeRate : 2.0;
    this.lane += (desiredLane - this.lane) * Math.min(1, trackRate * dt);
    this.lane = Math.max(-boundLeft, Math.min(boundRight, this.lane));

    // --- 5. Pure-pursuit steering --------------------------------------------
    const steerP =
      Number.isFinite(returnLane)
        ? (this.activeBranchSplit ? this.sampleTargetAt(s + Math.min(L, 12), this.aheadSection) : t.sampleAt(s + Math.min(L, 12), this.aheadSection))
        : hasTraffic && blockerObs && passingCleanly && blockGap < L
        ? (this.activeBranchSplit ? this.sampleTargetAt(s + Math.max(7, Math.min(L, blockGap + 2)), this.aheadSection) : t.sampleAt(s + Math.max(7, Math.min(L, blockGap + 2)), this.aheadSection))
        : p;
    const tx = steerP.x - steerP.tz * this.lane;
    const tz = steerP.z + steerP.tx * this.lane;
    const dx = tx - car.x;
    const dz = tz - car.z;
    const fx = Math.sin(car.heading);
    const fz = Math.cos(car.heading);
    const f = dx * fx + dz * fz;
    const r = dx * -fz + dz * fx;
    const angle = Math.atan2(r, f);
    const steerGain = this.competitive
      ? profile.steerGain * Math.min(1, 2.4 / Math.max(1, car.stats.steerRateLow))
      : AI.steerGain;
    o.steer = Math.max(-1, Math.min(1, angle * steerGain));

    // --- 6. Speed control: coast above straight cap, brake only for corners or blockers ---
    if (blocker && !blockerObs) {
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
    if (hasTraffic) {
      yieldCap = Math.min(
        yieldCap,
        this.computeTrafficYieldCap(car, traffic, s, v, myLat, desiredLane, blocker, passingCleanly),
      );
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
        : this.updateNitro(
            car,
            others,
            dt,
            v,
            s,
            myLat,
            cornerTarget,
            coolingDown,
            blocker !== null && !passingCleanly,
            traffic,
          );

    this.modifiers.speed = this.modifiers.acceleration = 1;
    if (catchupSafe && brake === 0 && yieldCap === Infinity && !useNitro) {
      this.modifiers.speed = 1 + speedBonus;
      this.modifiers.acceleration = 1 + accelBonus;
    }
    o.nitro = useNitro;
    o.throttle = useNitro || v < target ? 1 : 0;
    o.brake = brake;
    o.handbrake = false;

    // --- 8. Stuck recovery: a deliberate traffic stop is not a failed attempt to move. ---
    if (v < 2 && o.throttle > 0 && o.brake === 0) this.stuckT += dt;
    else this.stuckT = 0;
    if (this.stuckT > 3) {
      const splitId = this.hasLegalSplits ? (this.track as NetworkRoute).legalSplitIdForHint(car.routeProjection.hint) : undefined;
      car.placeAt(s, this.lane, splitId);
      this.stuckT = 0;
    }
    return o;
  }

  private stopNitro(): boolean {
    if (this.nitroActive) {
      this.nitroActive = false;
      this.nitroBurstT = 0;
      const cooldown = this.pace.nitroCooldown * (this.competitive ? 1 - this.pursuit * COMPETITIVE_AI.pursuitCooldownReduction : 1);
      this.nitroCooldown = Math.max(this.nitroCooldown, cooldown);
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
    const mistakeRate = this.competitive ? this.profile.mistakeRate : AI.mistakeRate;
    if (coolingDown || mistakeRate <= 0) {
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

    this.mistakeCooldown -= dt * (this.competitive ? 1 - this.pursuit * COMPETITIVE_AI.pursuitMistakeReduction : 1);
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
      const ratePerMin = mistakeRate * (0.75 + deficit * 3.0);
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
    traffic?: readonly TrafficObstacle[],
  ): boolean {
    if (this.competitive) return this.updateCompetitiveNitro(car, others, dt, v, s, myLat, cornerTarget, coolingDown, blocked, traffic);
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
      straightMaxC = Math.max(straightMaxC, Math.abs(this.activeBranchSplit ? this.curvatureTargetAt(s + k) : t.curvatureAt(s + k)));
    }
    const straightOk = straightMaxC <= AI.nitroMaxCurvature;

    let clearAhead = true;
    const latCheck = CAR_HALF_WIDTH * 2 + 1.0;
    for (let i = 0; i < others.length; i++) {
      const other = others[i];
      if (other === car) continue;
      if (this.stepSplit && !this.sameSplitLeg(s, this.stepOnBranch, other, this.stepSplit)) continue;
      const ds = wrapDelta(s, other.s, t.length);
      if (ds > 0 && ds < AI.nitroClearAhead) {
        if (Math.abs(other.proj.lateral - myLat) < latCheck || Math.abs(other.proj.lateral - this.lane) < latCheck) {
          clearAhead = false;
          break;
        }
      }
    }
    if (clearAhead && traffic && traffic.length > 0) {
      const myY = car.y;
      const trafficClearBase = Math.max(AI.nitroClearAhead, AI.trafficNitroClearAhead);
      for (let i = 0; i < traffic.length; i++) {
        const obs = traffic[i];
        if (Math.abs(obs.y - myY) > 2.5) continue;
        const ds = wrapDelta(s, obs.s, t.length);
        const clearDist = this.hasOncoming && obs.speedAlong < 0 ? Math.max(trafficClearBase, (v - obs.speedAlong) * AI.oncomingReturnTime)
          : obs.wrecked ? trafficClearBase + 25 : trafficClearBase;
        if (ds > 0 && ds < clearDist) {
          const obsLatCheck = CAR_HALF_WIDTH + obs.halfWidth + 1.2;
          if (Math.abs(obs.lateral - myLat) < obsLatCheck || Math.abs(obs.lateral - this.lane) < obsLatCheck) {
            clearAhead = false;
            break;
          }
        }
      }
    }

    if (this.nitroActive) {
      this.nitroBurstT += dt;
      if (!straightOk || !clearAhead || cornerTarget < v + 3 || this.nitroBurstT >= this.pace.nitroBurstMax) {
        return this.stopNitro();
      }
      return true;
    }

    const startTank = Math.min(0.9, this.pace.nitroMinTank + this.nitroEagerness * 0.14);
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

  /** Plan a useful attack/defence burst with enough runway left to brake; share ordinary fuel rules. */
  private updateCompetitiveNitro(
    car: CarPhysics, others: CarPhysics[], dt: number, v: number, s: number, myLat: number,
    cornerTarget: number, coolingDown: boolean, blocked: boolean, traffic?: readonly TrafficObstacle[],
  ): boolean {
    if (coolingDown || this.mistakeT > 0 || blocked || car.nitro < car.stats.drainRate * dt) return this.stopNitro();

    let tactical = this.pursuit;
    const latCheck = CAR_HALF_WIDTH * 2 + 1;
    for (const other of others) {
      if (other === car || Math.abs(other.y - car.y) > 2.5) continue;
      if (this.stepSplit && !this.sameSplitLeg(s, this.stepOnBranch, other, this.stepSplit)) continue;
      const ds = wrapDelta(s, this.guidanceS(other), this.track.length);
      if (ds > 0 && ds < COMPETITIVE_AI.jumpRacerClearAhead) {
        for (let ahead = 0; ahead <= COMPETITIVE_AI.jumpRacerClearAhead; ahead += 1) {
          if (this.track.isJumpAt?.(s + ahead)) return this.stopNitro();
        }
      }
      if (ds > 0 && ds < AI.nitroClearAhead &&
          (Math.abs(other.proj.lateral - myLat) < latCheck || Math.abs(other.proj.lateral - this.lane) < latCheck)) {
        return this.stopNitro();
      }
      if ((ds > 0 && ds < COMPETITIVE_AI.nitroAttackRange) ||
          (ds < 0 && ds > -COMPETITIVE_AI.nitroDefendRange && other.fwdSpeed > v + 2)) tactical = 1;
    }
    if (traffic) {
      for (const obs of traffic) {
        if (Math.abs(obs.y - car.y) > 2.5) continue;
        if (this.stepSplit && !this.splitTrafficVisible(s, this.stepOnBranch, obs.s, this.stepSplit)) continue;
        const ds = wrapDelta(s, obs.s, this.track.length);
        const clearBase = Math.max(AI.nitroClearAhead, AI.trafficNitroClearAhead);
        const clearDist = this.hasOncoming && obs.speedAlong < 0 ? Math.max(clearBase, (v - obs.speedAlong) * AI.oncomingReturnTime)
          : obs.wrecked ? clearBase + 25 : clearBase;
        const latGap = CAR_HALF_WIDTH + obs.halfWidth + 1.2;
        if (ds > 0 && ds < clearDist &&
            (Math.abs(obs.lateral - myLat) < latGap || Math.abs(obs.lateral - this.lane) < latGap)) return this.stopNitro();
      }
    }

    const deficit = Math.max(0, 1 - this.skill);
    const cornerShare = Math.max(0.74, Math.min(0.99, 1 - deficit * this.profile.cornerSkillSpread - this.archetype * AI.traitJitter));
    const closeRacing = this.closeRacing(car, others, s);
    const budget = closeRacing
      ? Math.min(this.cornerPlanningBudget, COMPETITIVE_AI.closeRacingBudget) : this.cornerPlanningBudget;
    const curvView = this.activeBranchSplit ? this.branchCurvatureView : this.track;
    const runway = nitroRunwayTime(curvView, s, v, car.stats, budget * cornerShare,
      Math.min(budget, closeRacing ? COMPETITIVE_AI.closeSustainedBudget : this.profile.sustainedCornerBudget) * cornerShare);
    const burstLimit = COMPETITIVE_AI.nitroBurstMax + tactical * COMPETITIVE_AI.nitroTacticalBurstBonus;
    if (this.nitroActive) {
      this.nitroBurstT += dt;
      if (runway < dt || cornerTarget < v + 3 || this.nitroBurstT >= burstLimit) return this.stopNitro();
      return true;
    }
    const startTank = COMPETITIVE_AI.nitroMinTank + this.nitroEagerness * 0.04 * (1 - tactical * 0.5);
    if (this.nitroCooldown <= 0 && car.nitro >= startTank && v >= COMPETITIVE_AI.nitroMinSpeed &&
        runway >= COMPETITIVE_AI.nitroMinWindow && cornerTarget > v + 8) {
      this.nitroActive = true;
      this.nitroBurstT = 0;
    }
    return this.nitroActive;
  }
}
