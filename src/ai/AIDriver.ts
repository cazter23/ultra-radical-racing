import { AI, acePace, newPacePreset, COMPETITIVE_AI, COMPETITIVE_PACES, CATCHUP, DDA, type RaceDifficulty } from './aiConfig';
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

/** Marks a driver as a Track Ace: one-notch-up pace profile, fixed pace (no DDA), optional catch-up lockout. */
export interface AceDriverMode {
  /** KURO: the bounded rubber-band assist never applies. */
  disableCatchup?: boolean;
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
  // Competitive hairpin handbrake drift state (rivals only; reset deterministically).
  private driftActive = false;
  private driftHoldT = 0;
  private driftCooldownT = 0;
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
    // An Ace holds a fixed share of the assist budget instead of adapting to the player.
    if (this.ace) { this.difficulty = AI.ace.assist[this.raceDifficulty]; return; }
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
    if (!this.competitive || this.isAutopilot || !CATCHUP.enabled || CATCHUP.strength <= 0 || this.ace?.disableCatchup) {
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
  /** True for a Track Ace driver. */
  get isAce() { return this.ace !== undefined; }

  constructor(
    private track: RaceRoute,
    private baseLane: number,
    readonly skill: number,
    phase?: number,
    seed?: number,
    private readonly competitive = false,
    readonly raceDifficulty: RaceDifficulty = 'normal',
    readonly personality?: DriverPersonality,
    readonly ace?: AceDriverMode,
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
  private readonly acePaceScratch = newPacePreset();
  private get profile() {
    return this.ace ? acePace(this.raceDifficulty, this.acePaceScratch) : COMPETITIVE_PACES[this.raceDifficulty];
  }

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
      this.pursuit = advancePursuit(this.pursuit, speedMul < 1 ? 0 : gapAhead, dt);
      if (this.ace) this.pursuit = Math.max(this.pursuit, AI.ace.pursuitFloor[this.raceDifficulty]);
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
  ): DriveInput {
    const t = this.track;
    const o = this.out;
    const v = Math.max(0, car.fwdSpeed);
    const s = this.guidanceS(car);
    if (this.hasLegalSplits) this.updateSplitCommitment(car, s, others);
    const myLat = car.proj.lateral;
    const coolingDown = speedMul < 1;
    this.lastSwitchClosed = false;

    const closeRacing = this.closeRacing(car, others, s);
    const profile = closeRacing ? COMPETITIVE_PACES.easy : this.profile;
    const gripScale = this.carCornerScale(car);
    const rawBudget = closeRacing
      ? Math.min(this.cornerPlanningBudget, this.profile.closeRacingBudget)
      : this.cornerPlanningBudget;
    const planningBudget = this.scaledCornerBudget(car, rawBudget);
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
    const wallMargin = this.competitive
      ? (!closeRacing && car.stats.maxSpeed > 70 ? Math.max(profile.wallMargin, COMPETITIVE_AI.wallMargin) : profile.wallMargin)
      : AI.wallMargin;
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
    const chordShift =
      nearSignedC > 0 ? tightExtra * AI.tightCornerChordComp : nearSignedC < 0 ? -tightExtra * AI.tightCornerChordComp : 0;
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
    let cornerTarget = this.competitive
      ? cornerApproachSpeed(curvView, s, effectiveHorizon, v, car.stats.brake, effectiveGrip,
          sustainedBudget * cornerShare)
      : Math.sqrt(effectiveGrip / Math.max(maxC, 1e-4));
    if (this.competitive && car.grounded && car.y < -0.1 && nearMaxC > AI.tightCornerCurv && minLeftW + minRightW <= 12.5) {
      const n = car.support;
      const slopeFwd = -(n.nx * Math.sin(car.heading) + n.nz * Math.cos(car.heading)) / n.ny;
      if (slopeFwd < -0.03) {
        cornerTarget = Math.min(cornerTarget, (car.stats.steerRateHigh / nearMaxC) * 1.04);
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
    if (this.competitive && !closeRacing) {
      // When pure-pursuit chord margin exceeds road half-width on tight bends (e.g. j2Turn), shift desiredLane
      // slightly across centreline (capped at 1.2 m) so fast cars never clip the inside apex wall.
      if (nearSignedC < 0 && leftMargin > minLeftW) {
        desiredLane = Math.max(desiredLane, Math.min(right, Math.min(1.2, leftMargin - minLeftW)));
      } else if (nearSignedC > 0 && rightMargin > minRightW) {
        desiredLane = Math.min(desiredLane, -Math.min(left, Math.min(1.2, rightMargin - minRightW)));
      }
    }

    const minBodyGap = CAR_HALF_WIDTH * 2;
    const passClear = Math.max(minBodyGap + 0.8, this.competitive ? COMPETITIVE_AI.passClearance : AI.passClearance);
    const sideClear = Math.max(minBodyGap + 0.6, this.competitive ? COMPETITIVE_AI.sideClearance : AI.sideClearance);
    const minPassRoom = minBodyGap + AI.passMinGap;

    // Detect closest blocker ahead (works at low speeds too for stopped/crashed cars,
    // while avoiding launch swerves when the grid accelerates together at matched speeds).
    let blocker: CarPhysics | null = null;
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

    let passingCleanly = false;
    let activelyAvoiding = false;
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
    const trackRate = outsideCorridor ? AI.laneChangeRate * 2.4 : activelyAvoiding ? AI.laneChangeRate : 2.0;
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
      steerGain = profile.steerGain * (lowSpeedDamp + (1 - lowSpeedDamp) * speedBlend);
    }
    o.steer = Math.max(-1, Math.min(1, angle * steerGain));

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

    const wallClear = Math.min(section.leftWidth + myLat, section.rightWidth - myLat);
    // --- 7. AI nitro (rivals only, on clear straights, never overrides braking) ---
    const useNitro =
      brake > 0 || yieldCap < Infinity || (this.competitive && (wallClear < 2.2 || car.drifting))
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
        const c = this.activeBranchSplit ? this.curvatureTargetAt(s + k) : t.curvatureAt(s + k);
        if (Math.abs(c) > Math.abs(driftSignedC)) driftSignedC = c;
      }
      const driftCurv = Math.abs(driftSignedC);
      const outsideClear = driftSignedC < 0 ? section.rightWidth - myLat : section.leftWidth + myLat;
      const driftEager = this.personality?.driftEagerness;
      // Keep hairpin drift strictly inside the validated safety envelope (never looser than COMPETITIVE_AI).
      const driftMinCurv = driftEager !== undefined
        ? Math.max(COMPETITIVE_AI.driftMinCurv, Math.min(0.05, COMPETITIVE_AI.driftMinCurv / Math.min(1, Math.max(0.4, driftEager))))
        : COMPETITIVE_AI.driftMinCurv;
      const driftHoldMax = driftEager !== undefined
        ? COMPETITIVE_AI.driftHoldMax * Math.max(0.7, Math.min(1, driftEager))
        : COMPETITIVE_AI.driftHoldMax;
      const driftCooldown = driftEager !== undefined
        ? COMPETITIVE_AI.driftCooldown / Math.max(0.5, Math.min(1.5, driftEager))
        : COMPETITIVE_AI.driftCooldown;
      const canDrift =
        !coolingDown &&
        !closeRacing &&
        !squeezed &&
        !activelyAvoiding &&
        !useNitro &&
        yieldCap === Infinity &&
        brake < 0.35 &&
        car.grounded &&
        !car.airborne &&
        !car.touchingWall &&
        car.touching.size === 0 &&
        this.mistakeT <= 0 &&
        driftCurv >= driftMinCurv &&
        v >= COMPETITIVE_AI.driftMinSpeed &&
        wallClear >= COMPETITIVE_AI.driftWallClearance &&
        outsideClear >= COMPETITIVE_AI.driftWallClearance + 2.0 &&
        angle * driftSignedC > 0 &&
        Math.abs(angle) > COMPETITIVE_AI.driftMinHeadingErr &&
        car.slip < COMPETITIVE_AI.driftMaxAngle;

      if (this.driftActive) {
        this.driftHoldT += dt;
        if (!canDrift || car.slip >= COMPETITIVE_AI.driftTargetSlip || this.driftHoldT >= driftHoldMax) {
          this.driftActive = false;
          this.driftHoldT = 0;
          this.driftCooldownT = driftCooldown;
        } else {
          useHandbrake = true;
        }
      } else if (canDrift && !car.drifting && this.driftCooldownT <= 0) {
        this.driftActive = true;
        this.driftHoldT = 0;
        useHandbrake = true;
      }
    }

    this.modifiers.speed = this.modifiers.acceleration = 1;
    if (catchupSafe && brake === 0 && yieldCap === Infinity && !useNitro) {
      this.modifiers.speed = 1 + speedBonus;
      this.modifiers.acceleration = 1 + accelBonus;
    }
    o.nitro = useNitro;
    o.throttle = useNitro || v < target ? 1 : 0;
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

    const deficit = Math.max(0, 1 - this.skill);
    const cornerShare = Math.max(0.74, Math.min(0.99, 1 - deficit * this.profile.cornerSkillSpread - this.archetype * AI.traitJitter));
    const closeRacing = this.closeRacing(car, others, s);
    const gripScale = this.carCornerScale(car);
    const rawBudget = closeRacing
      ? Math.min(this.cornerPlanningBudget, this.profile.closeRacingBudget) : this.cornerPlanningBudget;
    const budget = this.scaledCornerBudget(car, rawBudget);
    const sustainedBudget = Math.min(budget, (closeRacing ? this.profile.closeSustainedBudget : this.profile.sustainedCornerBudget) * gripScale);
    const curvView = this.activeBranchSplit ? this.branchCurvatureView : this.track;
    const runway = nitroRunwayTime(curvView, s, v, car.stats, budget * cornerShare, sustainedBudget * cornerShare);
    const burstLimit = (COMPETITIVE_AI.nitroBurstMax + tactical * COMPETITIVE_AI.nitroTacticalBurstBonus)
      * (this.personality ? this.personality.nitroBurstScale : 1);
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
