import { AI, COMPETITIVE_AI, COMPETITIVE_PACES, CATCHUP, DDA, type RaceDifficulty } from './aiConfig';
import type { DriverPersonality } from './personality';
import { advancePursuit, cornerApproachSpeed, nitroRunwayTime, yieldsToRacer } from './racing';
import { advanceDifficulty } from './dda';
import { CAR_HALF_WIDTH, LAND_EPS, LAUNCH_LOOKAHEAD } from '../car/carBody';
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
  // Competitive hairpin handbrake drift state (rivals only; reset deterministically).
  private driftActive = false;
  private driftHoldT = 0;
  private driftCooldownT = 0;
  private landingLaneT = 0;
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
    this.catchupRevision = -1;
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
    if (this.catchupRevision !== -1 && this.catchupRevision !== car.placementRevision) this.clearCatchup();
    if (this.difficultyRevision !== -1 && this.difficultyRevision !== car.placementRevision) { this.clearDifficulty(); this.modifiers.speed = this.modifiers.acceleration = 1; }
    return this.modifiers;
  }


  /** Player autopilot (skill >= 1) keeps today's reference behaviour so `?autopilot` tests stay comparable. */
  private readonly isAutopilot: boolean;

  constructor(
    private track: RaceRoute,
    private baseLane: number,
    readonly skill: number,
    phase?: number,
    seed?: number,
    private readonly competitive = false,
    readonly raceDifficulty: RaceDifficulty = 'normal',
    readonly personality?: DriverPersonality,
  ) {
    this.isAutopilot = skill >= 1;
    this.hasLegalSplits = track instanceof NetworkRoute && track.legalSplits.length > 0;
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

  /** Clamped physical cornering capability ratio vs DEFAULT_CAR (competitive rivals only). */
  private carCornerScale(car: CarPhysics): number {
    if (!this.competitive) return 1;
    const raw = (car.stats.grip / 22) * (car.stats.steerRateHigh / 1.15);
    return Math.min(COMPETITIVE_AI.gripScaleMax, Math.max(COMPETITIVE_AI.gripScaleMin, raw));
  }

  /** Effective planning budget scaled by physical grip/steer authority (competitive rivals only). */
  private scaledCornerBudget(car: CarPhysics, rawBudget: number): number {
    if (!this.competitive) return rawBudget;
    const gripScale = this.carCornerScale(car);
    let budget = Math.min(this.profile.cornerBudgetMax, rawBudget * gripScale);
    if (car.stats.maxSpeed > 70 || car.stats.accel > 35) {
      const yawCap = 96 * (car.stats.steerRateHigh / 1.15) * Math.sqrt(car.stats.grip / 22);
      budget = Math.min(budget, yawCap);
    }
    return budget;
  }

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
    } else if (this.personality) {
      // Authored driving personality with small seeded per-race variance so drivers feel distinct yet alive.
      const aJitter = (this.nextRand() * 2 - 1) * 0.12;
      const bJitter = (this.nextRand() * 2 - 1) * 0.12;
      const nJitter = (this.nextRand() * 2 - 1) * 0.1;
      this.archetype = Math.max(-1, Math.min(1, this.personality.archetype + aJitter));
      this.brakeBias = Math.max(-1, Math.min(1, this.personality.brakeBias + bJitter));
      // Lower internal nitroEagerness means shorter wait & lower tank threshold; invert authored eagerness.
      this.nitroEagerness = Math.max(0, Math.min(1, (1 - this.personality.nitroEagerness) + nJitter));
      this.mistakeCooldown = (5 + this.nextRand() * 12) / Math.max(0.25, this.personality.mistakeScale);
      this.nitroCooldown = Math.min(this.pace.nitroInitialDelayMax, 1.5 + this.nitroEagerness * 28);
    } else {
      // Contrasting archetype: +1 favours straight speed, -1 favours cornering grip & late braking.
      this.archetype = this.nextRand() * 2 - 1;
      this.brakeBias = this.archetype * 0.5 + (this.nextRand() * 2 - 1) * 0.5;
      this.nitroEagerness = this.nextRand(); // [0, 1)
      this.mistakeCooldown = 5 + this.nextRand() * 12;
      // Stagger initial nitro readiness so rivals don't all dump their starting tank on the first straight.
      this.nitroCooldown = Math.min(this.pace.nitroInitialDelayMax, 1.5 + this.nitroEagerness * 28);
    }
    if (this.competitive && !this.isAutopilot) {
      this.mistakeCooldown /= Math.min(1, Math.max(0.05, this.profile.mistakeRate));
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
    this.driftActive = false;
    this.driftHoldT = 0;
    this.driftCooldownT = 0;
    this.landingLaneT = 0;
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
    this.driftActive = false;
    this.driftHoldT = 0;
    this.driftCooldownT = 0;
    this.landingLaneT = 0;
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
    gapAhead = 0,
  ): DriveInput {
    if (this.isAutopilot) {
      return this.driveAutopilot(car, others, time, dt, speedMul);
    }
    if (this.competitive) {
      this.pursuit = advancePursuit(this.pursuit, speedMul < 1 ? 0 : gapAhead, dt, this.profile.pursuitResponseScale);
      // Count real fixed-step time, including corners and following, rather than eligible boost time.
      this.nitroCooldown = Math.max(0, this.nitroCooldown - dt);
    }
    return this.driveRival(car, others, time, dt, speedMul);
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
      const styleSplitBias = this.personality ? this.personality.splitBias : this.archetype * 0.22;
      const pBranch = Math.max(0.15, Math.min(0.85, 0.5 + styleSplitBias + rightClearScore - leftClearScore));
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
    const rejoinMargin = this.competitive ? 24 : 6;
    if (myS <= split.mainStartS + 6 || myS >= split.mainEndS - rejoinMargin) return true;
    const oS = this.competitive ? this.guidanceS(other) : other.s;
    if (oS <= split.mainStartS + 6 || oS >= split.mainEndS - rejoinMargin) return true;
    const otherOnBranch = (this.track as NetworkRoute).legalSplitIdForHint(other.routeProjection.hint) === split.id;
    return myOnBranch === otherOnBranch;
  }

  /** Reference autopilot path. */
  private driveAutopilot(
    car: CarPhysics,
    others: CarPhysics[],
    time: number,
    dt: number,
    speedMul: number,
  ): DriveInput {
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

  private isLaneFree(
    car: CarPhysics,
    blocker: CarPhysics,
    others: CarPhysics[],
    s: number,
    blockGap: number,
    candLane: number,
    clearance: number,
    ahead = blockGap + 14,
  ): boolean {
    const len = this.track.length;
    const behind = -AI.alongsideBehind;
    for (let i = 0; i < others.length; i++) {
      const other = others[i];
      if (other === car || other === blocker) continue;
      if (this.stepSplit && !this.sameSplitLeg(s, this.stepOnBranch, other, this.stepSplit)) continue;
      const ds = wrapDelta(s, other.s, len);
      if (ds > behind && ds < ahead && Math.abs(other.proj.lateral - candLane) < clearance) {
        if (this.competitive && ds > AI.followGap && other.fwdSpeed > car.fwdSpeed + 3 &&
            ds + (other.fwdSpeed - car.fwdSpeed) * 0.6 > ahead) continue;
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

  /** Offset the pursuit target through the bend, in the lane coordinate used by the wall bounds. */
  private apexLane(route: Pick<RaceRoute, 'curvatureAt'>, s: number, lookAhead: number,
    lane: number, left: number, right: number, chordShift: number): number {
    let bend = 0;
    for (let k = 0; k <= 70; k += 6) {
      const c = route.curvatureAt(s + k);
      if (Math.abs(c) > 0.005) { bend = c; break; }
    }
    const sign = Math.sign(bend);
    if (sign === 0) return lane;

    // Average around the pursuit target so the lane moves continuously across piecewise arcs.
    // Curvature farther ahead is used only until this bend ends.
    const targetS = s + lookAhead;
    let middle = 0;
    for (let k = -12; k <= 12; k += 6) {
      middle += Math.max(0, sign * route.curvatureAt(targetS + k)) / 5;
    }
    let exit = 0;
    for (let k = 6; k <= 50; k += 6) {
      const c = sign * route.curvatureAt(targetS + k);
      if (c <= 0.005) break;
      exit += c / 8;
    }
    const sharpness = Math.min(1, Math.abs(bend) / 0.025);
    const apex = Math.min(1, middle / Math.abs(bend), exit / (Math.abs(bend) * 0.45));
    const insideRoom = sign > 0 ? right : left;
    const outsideRoom = sign > 0 ? left : right;
    const phase = 2 * apex - 1;
    const inBend = Math.max(0, sign * route.curvatureAt(s)) > 0.005;
    const room = phase > 0 ? Math.min(2, insideRoom * 0.55) : Math.min(inBend ? 0.4 : 3.8, outsideRoom * 0.8);
    const offset = sign * sharpness * phase * room;
    const aim = Math.max(-left, Math.min(right, offset - chordShift * apex));
    return lane + (aim - lane) * this.profile.apexCommitment;
  }

  /** Check physical overlap as well as route lanes, which have separate origins at split merges. */
  private trafficSpeedCap(car: CarPhysics, others: CarPhysics[], s: number, v: number, fx: number, fz: number): number {
    let target = Infinity;
    for (const other of others) {
      if (other === car || Math.abs(other.y - car.y) > 2.5) continue;
      const x = other.x - car.x;
      const z = other.z - car.z;
      if (Math.abs(x) > 25 || Math.abs(z) > 25) continue;
      const gap = x * fx + z * fz;
      const routeGap = wrapDelta(s, this.guidanceS(other), this.track.length);
      const sameLeg = !this.stepSplit || this.sameSplitLeg(s, this.stepOnBranch, other, this.stepSplit);
      const order = sameLeg && Math.abs(routeGap) < 25 ? routeGap : gap;
      if (gap < -AI.yieldTieDistance || !yieldsToRacer(car, other, others, order)) continue;
      const vx = other.vx - car.vx;
      const vz = other.vz - car.vz;
      const closing = -(vx * fx + vz * fz);
      const lateral = z * fx - x * fz;
      const sideSpeed = vz * fx - vx * fz;
      const clearance = CAR_HALF_WIDTH * 2 + 0.85;
      if (closing <= 0 && (gap > 3.6 || Math.abs(lateral) > clearance)) continue;
      if (gap > 7 + Math.max(0, closing) * 0.85) continue;
      const firstOverlap = Math.max(0, (gap - 7) / Math.max(0.1, closing));
      const reach = Math.min(0.85, Math.max(0, (gap - 3.6) / Math.max(0.1, closing)));
      const enteringSide = lateral + sideSpeed * firstOverlap;
      const projectedSide = lateral + sideSpeed * reach;
      const sideGap = projectedSide * enteringSide <= 0 ? 0 : Math.min(Math.abs(enteringSide), Math.abs(projectedSide));
      if (sideGap > clearance) continue;
      target = Math.min(target, Math.max(0, v - Math.max(0, closing) + Math.min(1, (gap - 7) * 1.35)));
    }
    return target;
  }

  /** A branch entrant reserves room before the two lane origins converge. */
  private mergeSpeedCap(car: CarPhysics, others: CarPhysics[], s: number, v: number): number {
    const split = this.stepSplit;
    if (!split || !this.stepOnBranch) return Infinity;
    const merge = split.mainEndS - 24;
    if (s >= merge || s < merge - COMPETITIVE_AI.mergeLookAhead) return Infinity;
    const approach = split.canonicalToBranchU(merge) - split.canonicalToBranchU(s);
    const arrival = approach / Math.max(15, v);
    const clearance = COMPETITIVE_AI.mergeClearTime;
    const route = this.track as NetworkRoute;
    let cap = Infinity;
    for (const other of others) {
      if (other === car || route.legalSplitIdForHint(other.routeProjection.hint) === split.id) continue;
      const gap = merge - this.guidanceS(other);
      if (gap < -12 || gap > COMPETITIVE_AI.mergeLookAhead || other.fwdSpeed < 15) continue;
      const otherArrival = gap / other.fwdSpeed;
      if (Math.abs(otherArrival - arrival) >= clearance) continue;
      cap = Math.min(cap, approach / Math.max(0.1, otherArrival + clearance));
    }
    return cap;
  }

  /** Leave a lane early for an overtaker before the wall or a jump makes a move too late. */
  private rearTrafficLane(car: CarPhysics, others: CarPhysics[], s: number, v: number,
    lane: number, left: number, right: number, chordShift: number): number {
    const len = this.track.length;
    let nearest = -Infinity;
    let result = lane;
    for (const other of others) {
      if (other === car || Math.abs(other.y - car.y) > 2.5) continue;
      if (this.stepSplit && !this.sameSplitLeg(s, this.stepOnBranch, other, this.stepSplit)) continue;
      const otherS = this.guidanceS(other);
      const gap = wrapDelta(s, otherS, len);
      const observedClosing = other.fwdSpeed - v;
      const speedHeadroom = v > 40 && observedClosing > -2
        ? Math.min(7, (other.stats.maxSpeed - car.stats.maxSpeed) * 0.6) : 0;
      const closing = Math.max(observedClosing, speedHeadroom);
      if (gap > -AI.alongsideBehind || gap < -55 || gap <= nearest || closing < 2.2) continue;
      const centre = other.proj.lateral - chordShift;
      if (Math.abs(centre - lane) > COMPETITIVE_AI.sideClearance) continue;
      let landingTraffic = false;
      for (let k = -36; k <= COMPETITIVE_AI.jumpRacerClearAhead * 1.8; k += 12) {
        if (this.track.isJumpAt?.(s + k)) { landingTraffic = true; break; }
      }
      if (gap < -10 - closing * (landingTraffic ? 4.8 : 2.5)) continue;
      const bodyClearance = CAR_HALF_WIDTH * 2 + 0.6;
      const clearance = landingTraffic ? bodyClearance + 0.25 : COMPETITIVE_AI.sideClearance;
      const leftLane = centre - clearance;
      const rightLane = centre + clearance;
      const nearLeft = car.proj.lateral < other.proj.lateral;
      const onLeft = gap < -10 && landingTraffic ? centre >= 0
        : gap < -17 && Math.abs(left + centre - (right - centre)) > 1.2
        ? left + centre > right - centre : nearLeft;
      const near = onLeft ? leftLane : rightLane;
      const far = onLeft ? rightLane : leftLane;
      const candidate = near >= -left && near <= right ? near : gap < -17 ? far : lane;
      if (candidate === lane || candidate < -left || candidate > right) continue;
      if (!this.isLaneFree(car, other, others, s, 6, candidate + chordShift,
          landingTraffic ? bodyClearance : clearance, landingTraffic ? 9 : 20)) continue;
      result = candidate;
      nearest = gap;
    }
    return result;
  }

  private driveRival(
    car: CarPhysics,
    others: CarPhysics[],
    time: number,
    dt: number,
    speedMul: number,
  ): DriveInput {
    const t = this.track;
    const o = this.out;
    const v = Math.max(0, car.fwdSpeed);
    const s = this.guidanceS(car);
    if (this.hasLegalSplits) this.updateSplitCommitment(car, s, others);
    const myLat = car.proj.lateral;
    const coolingDown = speedMul < 1;
    if (this.competitive) {
      this.landingLaneT = car.airborne ? COMPETITIVE_AI.landingLaneHold : Math.max(0, this.landingLaneT - dt);
    }
    const holdingLandingLane = this.competitive && this.landingLaneT > 0;
    this.lastSwitchClosed = false;

    const closeRacing = this.closeRacing(car, others, s);
    const profile = this.profile;
    const gripScale = this.carCornerScale(car);
    const rawBudget = closeRacing
      ? Math.min(this.cornerPlanningBudget, this.profile.closeRacingBudget)
      : this.cornerPlanningBudget;
    const planningBudget = this.scaledCornerBudget(car, rawBudget);
    const lookAheadPerSpeed = closeRacing ? COMPETITIVE_AI.closeLookAheadPerSpeed
      : this.competitive ? profile.lookAheadPerSpeed : AI.lookAheadPerSpeed;
    const rawL = AI.lookAheadBase + v * lookAheadPerSpeed;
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
    const traitSpread = this.competitive ? profile.traitSpread : 1;
    const speedShare = Math.max(
      0.76,
      Math.min(1, topBase - Math.max(0, deficit - 0.04) * topSpread + this.archetype * AI.speedJitter * traitSpread),
    );
    const cornerShare = Math.max(
      0.74,
      Math.min(0.99, 1 - deficit * cornerSpread - this.archetype * AI.traitJitter * traitSpread),
    );
    const brakeScale = Math.max(
      1.0,
      Math.min(1.45, 1 + deficit * this.pace.brakePointSpread + (this.brakeBias + 1) * 0.5 * AI.traitJitter * 1.4),
    );
    let straightCap = car.stats.maxSpeed * speedShare * speedMul;
    const rawCatchup = this.competitive ? CATCHUP.strength * profile.catchupScale : CATCHUP.strength;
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
    const brakeDecelFraction = this.competitive ? profile.brakeDecelFraction : AI.brakeDecelFraction;
    const brakeBuffer = this.competitive ? profile.brakeBuffer : AI.brakeBuffer;

    const baseHorizon = (30 + v * 1.1) * brakeScale;
    let effectiveHorizon =
      this.mistakeKind === 'earlyBrake' && this.mistakeT > 0
        ? baseHorizon * (1 + 0.4 * AI.mistakeStrength)
        : baseHorizon;
    if (speedBonus > 0 || (this.competitive && (car.stats.maxSpeed > 70 || car.stats.accel > 35))) {
      effectiveHorizon = Math.max(
        effectiveHorizon,
        peak * peak / (2 * Math.max(1, car.stats.brake * brakeDecelFraction)) + brakeBuffer + peak * AI.brakeReactionTime,
      );
    }
    let maxC = 0;
    let peakSignedC = 0;
    let nearMaxC = 0;
    let nearSignedC = 0;
    let nearPeakAt = 0;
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
        nearPeakAt = k;
      }
    }

    // Road bounds with extra inside-wall margin on tight bends (e.g. 40 m hairpin) because
    // pure-pursuit chord-cuts toward the inside of a tight curve.
    const wallMargin = closeRacing ? COMPETITIVE_AI.closeWallMargin
      : this.competitive ? Math.max(profile.wallMargin, car.stats.maxSpeed > 70 ? 3.6 : 0) : AI.wallMargin;
    const tightExtra =
      nearMaxC > AI.tightCornerCurv
        ? Math.min(AI.tightCornerMarginMax, (nearMaxC - AI.tightCornerCurv) * AI.tightCornerGain)
        : 0;
    const insideExtra = this.competitive && nearMaxC > 0.017
      ? Math.max(tightExtra, Math.min(5.2, L * L * nearMaxC * 0.085))
      : tightExtra;
    const driftOutsideExtra =
      this.competitive && (this.driftActive || car.drifting) && nearMaxC >= COMPETITIVE_AI.driftMinCurv
        ? 2.0
        : 0;
    const lowGripOutside =
      this.competitive && car.stats.grip < COMPETITIVE_AI.lowGripThreshold && nearMaxC > COMPETITIVE_AI.lowGripCurv
        ? COMPETITIVE_AI.lowGripOutsideBuffer
        : 0;
    const leftMargin = wallMargin + (nearSignedC < 0 ? insideExtra : 0) + (nearSignedC > 0 ? lowGripOutside + driftOutsideExtra : 0); // left turn → inside is left, right turn → outside is left
    const rightMargin = wallMargin + (nearSignedC > 0 ? insideExtra : 0) + (nearSignedC < 0 ? lowGripOutside + driftOutsideExtra : 0); // right turn → inside is right, left turn → outside is right
    // Pure-pursuit chord-cuts toward the inside of tight bends by ~chordShift, so aiming at `lane`
    // places the car at `lat ≈ lane + chordShift`. Subtract `chordShift` when turning physical
    // neighbour offsets (`oLat ± clear`) into lookahead lanes.
    let chordShift =
      nearSignedC > 0 ? tightExtra * AI.tightCornerChordComp : nearSignedC < 0 ? -tightExtra * AI.tightCornerChordComp : 0;
    if (this.competitive && chordShift !== 0) {
      const here = this.curvatureTargetAt(s);
      if (here * nearSignedC > 0) {
        const mid = this.curvatureTargetAt(s + L * 0.5);
        const exit = this.curvatureTargetAt(s + L);
        const localTurn = Math.max(0, Math.sign(here) * (here + 2 * mid + exit) * 0.25);
        chordShift *= Math.min(1, localTurn / nearMaxC);
      }
    }
    const minLeftW = Math.min(section.leftWidth, p.leftWidth);
    const minRightW = Math.min(section.rightWidth, p.rightWidth);
    const left = Math.max(0, minLeftW - leftMargin);
    const right = Math.max(0, minRightW - rightMargin);
    const passLeft = Math.max(0, Math.min(left, ahead.leftWidth - leftMargin));
    const passRight = Math.max(0, Math.min(right, ahead.rightWidth - rightMargin));

    // --- 2. Small mistakes (rivals only, during active racing) ---------------
    this.updateMistakes(dt, v, maxC, peakSignedC, coolingDown || closeRacing, deficit);

    const effectiveGrip = planningBudget * cornerShare;
    const sustainedBudget = this.competitive
      ? Math.min(planningBudget, (closeRacing ? this.profile.closeSustainedBudget : this.profile.sustainedCornerBudget) * gripScale)
      : planningBudget;
    const curvView = this.activeBranchSplit ? this.branchCurvatureView : t;
    const yawReserve = closeRacing ? Math.min(profile.cornerYawReserve, COMPETITIVE_AI.closeYawReserve) : profile.cornerYawReserve;
    let cornerTarget = this.competitive
      ? cornerApproachSpeed(curvView, s, effectiveHorizon, v, car.stats.brake, effectiveGrip,
          sustainedBudget * cornerShare, brakeDecelFraction, brakeBuffer, car.stats, yawReserve)
      : Math.sqrt(effectiveGrip / Math.max(maxC, 1e-4));
    if (this.competitive && car.grounded && car.y < -0.1 && nearMaxC > AI.tightCornerCurv && minLeftW + minRightW <= 12.5) {
      const n = car.support;
      const slopeFwd = -(n.nx * Math.sin(car.heading) + n.nz * Math.cos(car.heading)) / n.ny;
      if (slopeFwd < -0.03) {
        const tightCap = car.stats.steerRateHigh / nearMaxC * 1.04;
        const reserve = Math.max(0, nearPeakAt - brakeBuffer - v * AI.brakeReactionTime);
        cornerTarget = Math.min(cornerTarget, Math.sqrt(tightCap * tightCap + car.stats.brake * reserve));
      }
    }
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
    let catchupSafe = this.competitive && (pressure > 0 || difficulty !== 0) && car.grounded && !car.airborne && v >= CATCHUP.minSpeed
      && !car.touchingWall && car.touching.size === 0 && car.slip < 0.12 && !car.drifting
      && this.mistakeT <= 0 && cornerTarget >= assistedCap;
    if (catchupSafe && nearMaxC > AI.nitroMaxCurvature) {
      // Use ordinary braking and the close-racing reserve to keep assistance clear of bends.
      const reserve = profile.closeSustainedBudget * gripScale * cornerShare;
      catchupSafe = cornerApproachSpeed(curvView, s, nearWindow, v, car.stats.brake, reserve) >= assistedCap;
    }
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

    let desiredLane = this.baseLane + Math.sin(time * 0.11 + this.phase) * (this.competitive ? 1.8 : 4);
    let lineBlend = 0;
    if (holdingLandingLane) {
      desiredLane = this.lane;
    } else if (closeRacing) {
      // Stay in the occupied lane while the speed planner sorts out right of
      // way. Passing and alongside constraints can still move the target.
      desiredLane = myLat - chordShift;
    }
    if (this.competitive && !holdingLandingLane && !closeRacing && this.passSide === 0 && !this.alongsideCar && v > 20) {
      let trafficRoom = 1;
      for (const other of others) {
        if (other === car || Math.abs(other.y - car.y) > 2.5) continue;
        if (this.stepSplit && !this.sameSplitLeg(s, this.stepOnBranch, other, this.stepSplit)) continue;
        const gap = Math.abs(wrapDelta(s, this.guidanceS(other), t.length));
        trafficRoom = Math.min(trafficRoom, Math.max(0, Math.min(1, (gap - COMPETITIVE_AI.closeRacingRange) / 20)));
      }
      const apexLane = this.apexLane(curvView, s, L, desiredLane, left, right, chordShift);
      lineBlend = Math.min(1, Math.abs(apexLane - desiredLane)) * trafficRoom * profile.apexCommitment;
      desiredLane += (apexLane - desiredLane) * trafficRoom;
    }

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
    if (this.competitive && !closeRacing) {
      // When pure-pursuit chord margin exceeds road half-width on tight bends (e.g. j2Turn), shift desiredLane
      // slightly across centreline (capped at 1.2 m) so fast cars never clip the inside apex wall.
      if (nearSignedC < 0 && leftMargin > minLeftW) {
        desiredLane = Math.max(desiredLane, Math.min(right, Math.min(1.2, leftMargin - minLeftW)));
      } else if (nearSignedC > 0 && rightMargin > minRightW) {
        desiredLane = Math.min(desiredLane, -Math.min(left, Math.min(1.2, rightMargin - minRightW)));
      }
    }

    const rearLane = this.competitive && !holdingLandingLane && v > 20 && car.grounded
      ? this.rearTrafficLane(car, others, s, v, desiredLane, passLeft, passRight, chordShift) : desiredLane;
    const clearingRearTraffic = rearLane !== desiredLane;
    desiredLane = rearLane;
    const minBodyGap = CAR_HALF_WIDTH * 2;
    const passClear = Math.max(minBodyGap + 0.8, this.competitive ? COMPETITIVE_AI.passClearance : AI.passClearance);
    const sideClear = Math.max(minBodyGap + 0.6,
      this.competitive ? COMPETITIVE_AI.sideClearance - (clearingRearTraffic ? 0.95 : 0) : AI.sideClearance);
    const minPassRoom = minBodyGap + AI.passMinGap;

    // Detect closest blocker ahead (works at low speeds too for stopped/crashed cars,
    // while avoiding launch swerves when the grid accelerates together at matched speeds).
    let blocker: CarPhysics | null = null;
    let blockGap = Infinity;
    for (let i = 0; i < others.length && !(holdingLandingLane && car.airborne); i++) {
      const other = others[i];
      if (other === car) continue;
      if (this.stepSplit && !this.sameSplitLeg(s, this.stepOnBranch, other, this.stepSplit)) continue;
      const ds = wrapDelta(s, this.competitive ? this.guidanceS(other) : other.s, t.length);
      if (ds <= 0 || ds >= AI.passLookAhead) continue;
      if (this.competitive && ds <= AI.yieldTieDistance && !yieldsToRacer(car, other, others, ds)) continue;
      const oLat = other.proj.lateral;
      const desiredLat = this.competitive ? desiredLane + chordShift : desiredLane;
      const blocksPath = Math.abs(oLat - myLat) < passClear * 0.9 || Math.abs(oLat - desiredLat) < passClear * 0.9;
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
    let activelyAvoiding = clearingRearTraffic;
    let yieldCap = Infinity;
    const boundLeft = left;
    const boundRight = right;

    if (blocker) {
      const bl = blocker.proj.lateral;
      const leftPhys = bl - passClear;
      const rightPhys = bl + passClear;
      const leftLane = leftPhys - chordShift;
      const rightLane = rightPhys - chordShift;

      // Full-clearance check for starting a new pass or switching sides.
      const leftOpen =
        leftLane >= -passLeft &&
        this.isLaneFree(car, blocker, others, s, blockGap, leftPhys, sideClear);
      const rightOpen =
        rightLane <= passRight &&
        this.isLaneFree(car, blocker, others, s, blockGap, rightPhys, sideClear);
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

    // --- 4. Side-by-side protection with hysteresis and a closing-speed preview ---
    let minAllowed = -boundLeft;
    let maxAllowed = boundRight;
    let nearestAlongside: CarPhysics | null = null;
    let nearestAlongsideSpeed = 0;
    let nearestAlongsideDist = Infinity;
    let nearestAlongsideSign: -1 | 0 | 1 = 0;
    let squeezed = false;
    let squeezeYieldSpeed = Infinity;

    for (let i = 0; i < others.length && !(holdingLandingLane && car.airborne); i++) {
      const other = others[i];
      if (other === car) continue;
      const otherLeg = this.stepSplit && !this.sameSplitLeg(s, this.stepOnBranch, other, this.stepSplit);
      if (otherLeg && (!this.competitive || Math.abs(other.y - car.y) > 2.5 ||
          Math.hypot(other.x - car.x, other.z - car.z) > 10)) continue;
      const ds = otherLeg ? (other.x - car.x) * section.tx + (other.z - car.z) * section.tz
        : wrapDelta(s, this.competitive ? this.guidanceS(other) : other.s, t.length);
      const alongside = ds > -AI.alongsideBehind && ds < AI.alongsideAhead;
      const closingIntoOverlap = this.competitive && v > 20 && Math.abs(ds) < 12
        && Math.abs(other.y - car.y) < 2.5 && ds * (other.fwdSpeed - v) < 0
        && Math.abs(ds + (other.fwdSpeed - v) * 0.48) < (ds < 0 ? AI.alongsideBehind : AI.alongsideAhead);
      if (!alongside && !closingIntoOverlap) continue;
      // Exclude the blocker ahead when our noses haven't overlapped yet (overtaking handles it).
      if (other === blocker && ds > minBodyGap + 0.6) continue;

      const oLat = otherLeg ? myLat + (other.z - car.z) * section.tx - (other.x - car.x) * section.tz
        : other.proj.lateral;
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
        const yieldToNeighbour = this.competitive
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
    const outsideCorridor = minAllowed <= maxAllowed && (this.lane < minAllowed || this.lane > maxAllowed);
    const trackRate = outsideCorridor ? AI.laneChangeRate * 2.4 : activelyAvoiding ? AI.laneChangeRate : 2 + 1.6 * lineBlend;
    this.lane += (desiredLane - this.lane) * Math.min(1, trackRate * dt);
    this.lane = Math.max(-boundLeft, Math.min(boundRight, this.lane));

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
    let steerGain = AI.steerGain;
    if (this.competitive) {
      const lowSpeedDamp = Math.min(1, 2.4 / Math.max(1, car.stats.steerRateLow));
      const speedBlend = Math.min(1, Math.max(0, (v - 25) / 30));
      const gain = closeRacing ? COMPETITIVE_AI.closeSteerGain : profile.steerGain;
      steerGain = gain * (lowSpeedDamp + (1 - lowSpeedDamp) * speedBlend);
    }
    const lateralVelocity = this.competitive ? car.vz * section.tx - car.vx * section.tz : 0;
    let wallBrake = 0;
    let steer = angle * steerGain;
    if (clearingRearTraffic && !passingCleanly) {
      steer += Math.max(-0.19, Math.min(0.19, (desiredLane + chordShift - myLat) * 0.075));
    }
    if (this.competitive && car.grounded && v > 20) {
      const seconds = COMPETITIVE_AI.wallPreviewTime;
      const linear = lateralVelocity * seconds;
      const roadCurvature = curvView.curvatureAt(s + v * seconds * 0.5);
      const currentYaw = -car.yawRate * (1 - Math.min(0.65, Math.abs(car.slip) * 1.5));
      const turning = linear + (v * currentYaw - v * v * roadCurvature) * seconds * seconds * 0.33;
      const future = this.sampleTargetAt(s + v * seconds, this.aheadSection);
      const clearance = CAR_HALF_WIDTH + 1.6;
      const immediate = linear * 0.35;
      const predictedLeft = Math.min(section.leftWidth + Math.min(0, immediate), future.leftWidth + turning) + myLat;
      const predictedRight = Math.min(section.rightWidth - Math.max(0, immediate), future.rightWidth - turning) - myLat;
      const leftRisk = Math.max(0, clearance - predictedLeft);
      const rightRisk = Math.max(0, clearance - predictedRight);
      steer += (leftRisk - rightRisk) * 0.38;
      wallBrake = Math.min(0.75, Math.max(0, leftRisk - 0.6, rightRisk - 0.6) * 0.3);
    }
    o.steer = Math.max(-1, Math.min(1, steer));

    // --- 6. Speed control: coast above straight cap, brake only for corners or blockers ---
    const trafficCap = this.competitive && v > 20
      ? Math.min(this.trafficSpeedCap(car, others, s, v, fx, fz), this.mergeSpeedCap(car, others, s, v)) : Infinity;
    yieldCap = Math.min(yieldCap, trafficCap);
    if (blocker) {
      const latGap = Math.abs(blocker.proj.lateral - myLat);
      const noseToTailRisk = latGap < minBodyGap + (this.competitive ? 1 : 0.7);
      const closeBlocked = !passingCleanly && blockGap < AI.yieldRange;
      const closingRoom = this.competitive ? Math.max(0, v - blocker.fwdSpeed) * 0.38 : 0;
      const closeBehind = noseToTailRisk && blockGap < Math.max(AI.followGap + 5 + closingRoom, 12);
      if (closeBlocked || closeBehind) {
        // Gap-proportional following speed: slow gently below blocker when closer than followGap so
        // we never push its rear bumper (capsules touch at 3.0 m) without over-braking in corners.
        const gapErr = blockGap - (AI.followGap + closingRoom);
        const followSpeed = Math.max(0, blocker.fwdSpeed + Math.max(-2.2, Math.min(0.6, gapErr * 0.75)));
        yieldCap = Math.min(yieldCap, followSpeed);
      }
    }

    const target = Math.min(baseTarget, yieldCap);
    // Brake ONLY for corners or blockers/squeezes — never brake on a straight just because
    // post-nitro speed is above straightCap (lift throttle and coast down smoothly instead).
    const cornerError = v - cornerTarget;
    const brakeScaleAtCorner = this.competitive && Math.abs(curvView.curvatureAt(s)) >= COMPETITIVE_AI.driftMinCurv
      ? COMPETITIVE_AI.brakeMarginScale : 1;
    const cornerBrake = v > cornerTarget + AI.brakeMargin * brakeScaleAtCorner
      ? Math.min(1, cornerError / (AI.brakeRamp * brakeScaleAtCorner)) : 0;
    const yieldBrake =
      yieldCap < Infinity && v > yieldCap + AI.yieldBrakeMargin
        ? Math.min(1, (v - yieldCap) / AI.brakeRamp)
        : 0;
    const crestBrake = v > crestCap ? Math.min(1, (v - crestCap) / AI.brakeRamp) : 0;
    const trafficBrake = Math.min(1, Math.max(0, (v - trafficCap - 0.5) / 5));
    const brake = Math.max(cornerBrake, yieldBrake, crestBrake, wallBrake, trafficBrake);

    const wallClear = Math.min(section.leftWidth + myLat, section.rightWidth - myLat);
    // --- 7. Boost and handbrake decisions share the same braking and traffic vetoes. ---
    const useNitro =
      brake > 0 || yieldCap < Infinity || (this.competitive && (wallClear < 2.2 || car.drifting || this.driftActive))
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
          );

    let useHandbrake = false;
    if (this.competitive) {
      if (this.driftCooldownT > 0) this.driftCooldownT = Math.max(0, this.driftCooldownT - dt);
      let driftSignedC = 0;
      for (let k = 0; k <= 16; k += 8) {
        const c = curvView.curvatureAt(s + k);
        if (Math.abs(c) > Math.abs(driftSignedC)) driftSignedC = c;
      }
      const driftCurv = Math.abs(driftSignedC);
      const hairpin = driftCurv >= COMPETITIVE_AI.driftMinCurv * 1.4;
      const outsideClear = driftSignedC < 0 ? section.rightWidth - myLat : section.leftWidth + myLat;
      const driftEager = (this.personality?.driftEagerness ?? 1) * profile.driftCommitment;
      const driftMinCurv = COMPETITIVE_AI.driftMinCurv / Math.max(0.85, Math.min(1.35, driftEager));
      const driftHoldMax = COMPETITIVE_AI.driftHoldMax * Math.max(0.8, Math.min(1.25, driftEager));
      const driftCooldown = COMPETITIVE_AI.driftCooldown / Math.max(0.75, Math.min(1.5, driftEager));
      const outward = Math.max(0, -Math.sign(driftSignedC) * lateralVelocity);
      const safeOutside = outsideClear - outward * COMPETITIVE_AI.wallPreviewTime;
      const insideClear = driftSignedC < 0 ? section.leftWidth + myLat : section.rightWidth - myLat;
      const insideMargin = COMPETITIVE_AI.driftWallClearance - (this.driftActive ? 0.7 : 0);
      const canDrift =
        !coolingDown &&
        !closeRacing &&
        !squeezed &&
        !activelyAvoiding &&
        !useNitro &&
        yieldCap === Infinity &&
        brake < (hairpin ? 0.47 : 0.35) &&
        car.grounded &&
        !car.airborne &&
        !car.touchingWall &&
        car.touching.size === 0 &&
        !t.isJumpAt?.(s) && !t.isJumpAt?.(s + 12) && !t.isJumpAt?.(s + 24) &&
        this.mistakeT <= 0 &&
        driftCurv >= driftMinCurv * (this.driftActive ? 0.8 : 1) &&
        v >= COMPETITIVE_AI.driftMinSpeed &&
        insideClear >= insideMargin &&
        safeOutside >= COMPETITIVE_AI.driftWallClearance + (this.driftActive ? 0.4 : hairpin ? 0.65 : 1.2)
          + Math.max(0, v - 39) * 0.13 &&
        angle * driftSignedC > 0 &&
        Math.abs(angle) > COMPETITIVE_AI.driftMinHeadingErr * (this.driftActive ? 0.65 : 1) &&
        Math.abs(car.slip) < COMPETITIVE_AI.driftMaxAngle &&
        (!t.verticalCurvatureAt || this.crestSpeed(s, 24) >= v);

      if (this.driftActive) {
        this.driftHoldT += dt;
        if (!canDrift || Math.abs(car.slip) >= COMPETITIVE_AI.driftTargetSlip || this.driftHoldT >= driftHoldMax) {
          this.driftActive = false;
          this.driftHoldT = 0;
          this.driftCooldownT = driftCooldown;
        } else {
          useHandbrake = true;
        }
      } else if (canDrift && !car.drifting && this.driftCooldownT <= 0 &&
          v * v * driftCurv <= COMPETITIVE_AI.driftEntryBudget * Math.min(1, gripScale) * (hairpin ? 1.18 : 1) &&
          (hairpin || Math.sign(driftSignedC) * curvView.curvatureAt(s - 23) < driftMinCurv)) {
        this.driftActive = true;
        this.driftHoldT = 0;
        useHandbrake = true;
      }
      if (!useHandbrake && wallBrake === 0 && car.driftInputActive && car.drifting) {
        const excessSlip = Math.max(0, Math.abs(car.slip) - COMPETITIVE_AI.driftTargetSlip);
        const correction = Math.sign(car.latSpeed) * Math.min(0.3, excessSlip * 2.5);
        o.steer = Math.max(-1, Math.min(1, o.steer + correction));
      }
    }

    this.modifiers.speed = this.modifiers.acceleration = 1;
    if (catchupSafe && brake === 0 && yieldCap === Infinity && !useNitro && !useHandbrake) {
      this.modifiers.speed = 1 + speedBonus;
      this.modifiers.acceleration = 1 + accelBonus;
    }
    o.nitro = useNitro;
    o.throttle = useNitro || (v < target && wallBrake < 0.15) ? 1 : 0;
    o.brake = brake;
    o.handbrake = useHandbrake;

    // --- 8. Stuck recovery: a deliberate stop is not a failed attempt to move. ---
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
      const cooldown = this.pace.nitroCooldown * (this.competitive
        ? (1 - this.pursuit * COMPETITIVE_AI.pursuitCooldownReduction) / this.profile.nitroCommitment : 1);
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
    const baseMistakeRate = this.competitive ? this.profile.mistakeRate : AI.mistakeRate;
    const mistakeRate = this.personality ? baseMistakeRate * this.personality.mistakeScale : baseMistakeRate;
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
  ): boolean {
    if (this.competitive) return this.updateCompetitiveNitro(car, others, dt, v, s, myLat, cornerTarget, coolingDown, blocked);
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

    if (this.nitroActive) {
      this.nitroBurstT += dt;
      const burstMax = this.personality ? this.pace.nitroBurstMax * this.personality.nitroBurstScale : this.pace.nitroBurstMax;
      if (!straightOk || !clearAhead || cornerTarget < v + 3 || this.nitroBurstT >= burstMax) {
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
    cornerTarget: number, coolingDown: boolean, blocked: boolean,
  ): boolean {
    if (coolingDown || this.mistakeT > 0 || blocked || !car.grounded || car.airborne ||
        car.touchingWall || car.touching.size > 0 || Math.abs(car.slip) >= 0.14 ||
        car.nitro < car.stats.drainRate * dt) return this.stopNitro();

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

    const deficit = Math.max(0, 1 - this.skill);
    const cornerShare = Math.max(0.74, Math.min(0.99,
      1 - deficit * this.profile.cornerSkillSpread - this.archetype * AI.traitJitter * this.profile.traitSpread));
    const closeRacing = this.closeRacing(car, others, s);
    const gripScale = this.carCornerScale(car);
    const rawBudget = closeRacing
      ? Math.min(this.cornerPlanningBudget, this.profile.closeRacingBudget) : this.cornerPlanningBudget;
    const budget = this.scaledCornerBudget(car, rawBudget);
    const sustainedBudget = Math.min(budget, (closeRacing ? this.profile.closeSustainedBudget : this.profile.sustainedCornerBudget) * gripScale);
    const curvView = this.activeBranchSplit ? this.branchCurvatureView : this.track;
    const yawReserve = closeRacing ? Math.min(this.profile.cornerYawReserve, COMPETITIVE_AI.closeYawReserve) : this.profile.cornerYawReserve;
    const runway = nitroRunwayTime(curvView, s, v, car.stats, budget * cornerShare, sustainedBudget * cornerShare,
      this.profile.brakeDecelFraction, this.profile.brakeBuffer, yawReserve);
    const burstLimit = (COMPETITIVE_AI.nitroBurstMax + tactical * COMPETITIVE_AI.nitroTacticalBurstBonus)
      * this.profile.nitroCommitment * (this.personality?.nitroBurstScale ?? 1);
    if (this.nitroActive) {
      this.nitroBurstT += dt;
      if (runway < dt || cornerTarget < v + 3 || this.nitroBurstT >= burstLimit) return this.stopNitro();
      return true;
    }
    const grade = -(car.support.nx * Math.sin(car.heading) + car.support.nz * Math.cos(car.heading)) / car.support.ny;
    const climbing = grade > 0.025 && v < car.stats.maxSpeed;
    const unwinding = Math.abs(curvView.curvatureAt(s)) > AI.nitroMaxCurvature;
    const cruising = !unwinding && !climbing && v >= car.stats.maxSpeed * 0.82;
    const reserve = cruising ? 0.08 * (1 - tactical) : 0;
    const startTank = (COMPETITIVE_AI.nitroMinTank + reserve + this.nitroEagerness * 0.04 * (1 - tactical * 0.5))
      / (this.profile.nitroCommitment * (climbing ? 1.2 : 1));
    if (this.nitroCooldown <= 0 && car.nitro >= startTank && v >= COMPETITIVE_AI.nitroMinSpeed &&
        runway * this.profile.nitroCommitment >= COMPETITIVE_AI.nitroMinWindow && cornerTarget > v + (unwinding ? 4 : 8)) {
      this.nitroActive = true;
      this.nitroBurstT = 0;
    }
    return this.nitroActive;
  }
}
