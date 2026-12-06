import { AI } from './aiConfig';
import { CAR_HALF_WIDTH } from '../car/carBody';
import { CAR } from '../car/carConfig';
import type { CarPhysics } from '../car/CarPhysics';
import { emptyInput, type DriveInput } from '../input/Keyboard';
import { createSection, type RaceRoute } from '../track/route';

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
 * so deterministic restarts stay bit-identical.
 */
export class AIDriver {
  private out = emptyInput();
  private pt = createSection();
  private section = createSection();
  private aheadSection = createSection();

  private lane: number;
  private avoid = 0; // used by the reference autopilot path
  private stuckT = 0;
  private phase: number;

  // Deterministic per-driver RNG (Mulberry32). Never calls Math.random() inside drive().
  private initialSeed: number;
  private rngState = 0;

  // Per-driver personality draws in [-1, 1], derived from the seeded RNG on init/reset.
  private cornerBias = 0;
  private brakeBias = 0;
  private nitroEagerness = 0;

  // Overtaking state with side hysteresis.
  private passSide: -1 | 0 | 1 = 0;
  private passHoldT = 0;

  // Small mistake state (rivals only).
  private mistakeKind: MistakeKind = 'none';
  private mistakeT = 0;
  private mistakeCooldown = 0;
  private mistakeWideSign = 0;

  // Nitro latch + cooldown so boosts don't flicker every tick.
  private nitroActive = false;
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
      this.cornerBias = 0;
      this.brakeBias = 0;
      this.nitroEagerness = 0;
      this.mistakeCooldown = Infinity;
    } else {
      // Paired slightly against each other so some rivals are corner specialists and others straight-line chargers.
      this.cornerBias = this.nextRand() * 2 - 1;
      this.brakeBias = -this.cornerBias * 0.5 + (this.nextRand() * 2 - 1) * 0.5;
      this.nitroEagerness = this.nextRand(); // [0, 1)
      this.mistakeCooldown = 6 + this.nextRand() * 14;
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
    this.lane = this.baseLane;
    this.avoid = 0;
    this.stuckT = 0;
    this.passSide = 0;
    this.passHoldT = 0;
    this.mistakeKind = 'none';
    this.mistakeT = 0;
    this.mistakeWideSign = 0;
    this.nitroActive = false;
    this.nitroCooldown = 0;
    this.initFromSeed();
  }

  /**
   * Snaps the target lane to the car's current lateral position (smooth takeover on post-finish
   * cool-down), kept inside the local road widths at route distance `s`.
   */
  snapLane(lateral: number, s: number) {
    const p = this.track.sampleAt(s, this.section);
    this.lane = Math.max(-(p.leftWidth - 3), Math.min(p.rightWidth - 3, lateral));
    this.avoid = 0;
    this.passSide = 0;
    this.passHoldT = 0;
  }

  drive(car: CarPhysics, others: CarPhysics[], time: number, dt: number, speedMul = 1): DriveInput {
    if (this.isAutopilot) {
      return this.driveAutopilot(car, others, time, dt, speedMul);
    }
    return this.driveRival(car, others, time, dt, speedMul);
  }

  /** Reference autopilot path (unchanged from baseline so `?autopilot` tests stay comparable). */
  private driveAutopilot(car: CarPhysics, others: CarPhysics[], time: number, dt: number, speedMul: number): DriveInput {
    const t = this.track;
    const o = this.out;
    const v = Math.max(0, car.fwdSpeed);
    const s = car.s;
    const L = AI.lookAheadBase + v * AI.lookAheadPerSpeed;
    const section = t.sampleAt(s, this.section);
    const p = t.sampleAt(s + L, this.pt);
    const left = Math.min(section.leftWidth, p.leftWidth) - 3;
    const right = Math.min(section.rightWidth, p.rightWidth) - 3;

    let lane = this.baseLane + Math.sin(time * 0.11 + this.phase) * 4;

    let blocker: CarPhysics | null = null;
    let blockGap = Infinity;
    for (const other of others) {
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
    const cornerTarget = Math.sqrt(AI.lateralGrip / Math.max(maxC, 1e-4));
    let target = Math.min(CAR.maxSpeed * this.skill * speedMul, cornerTarget);
    if (blocker && blockGap < 12) target = Math.min(target, blocker.fwdSpeed + 2);

    o.throttle = v < target ? 1 : 0;
    const brakeRef =
      speedMul < 1 ? Math.min(cornerTarget, blocker && blockGap < 12 ? blocker.fwdSpeed + 2 : Infinity) : target;
    o.brake = v > brakeRef + 4 ? Math.min(1, (v - brakeRef) / 10) : 0;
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

  private driveRival(car: CarPhysics, others: CarPhysics[], time: number, dt: number, speedMul: number): DriveInput {
    const t = this.track;
    const o = this.out;
    const v = Math.max(0, car.fwdSpeed);
    const s = car.s;
    const myLat = car.proj.lateral;
    const coolingDown = speedMul < 1;

    const L = AI.lookAheadBase + v * AI.lookAheadPerSpeed;
    const section = t.sampleAt(s, this.section);
    const p = t.sampleAt(s + L, this.pt);
    const ahead = t.sampleAt(s + Math.max(L + 18, 45), this.aheadSection);

    // --- 1. Per-driver character & curvature scan ----------------------------
    const deficit = Math.max(0, 1 - this.skill);
    const cornerShare = Math.max(
      0.72,
      Math.min(0.99, 1 - deficit * AI.cornerSkillSpread + this.cornerBias * AI.traitJitter),
    );
    const brakeScale = Math.max(
      1.0,
      Math.min(1.45, 1 + deficit * AI.brakePointSpread + (this.brakeBias + 1) * 0.5 * AI.traitJitter * 1.5),
    );
    const straightCap = CAR.maxSpeed * Math.max(0.75, 1 - deficit * AI.topSpeedSpread) * speedMul;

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
    const wallMargin = 3;
    const tightExtra = nearMaxC > 0.012 ? Math.min(4.2, (nearMaxC - 0.012) * 320) : 0;
    const leftMargin = wallMargin + (nearSignedC < 0 ? tightExtra : 0); // left turn → inside is left
    const rightMargin = wallMargin + (nearSignedC > 0 ? tightExtra : 0); // right turn → inside is right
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

    const baseTarget = Math.min(straightCap, cornerTarget);

    // --- 3. Overtaking & side-by-side lane selection -------------------------
    if (this.passHoldT > 0) this.passHoldT = Math.max(0, this.passHoldT - dt);

    let desiredLane = this.baseLane + Math.sin(time * 0.11 + this.phase) * 4;

    // Wide-line mistake nudges toward the outside of the turn, strictly inside an extra wall safety buffer.
    if (this.mistakeT > 0 && this.mistakeKind === 'wideLine' && this.mistakeWideSign !== 0 && nearMaxC < 0.016) {
      const safeLeft = Math.max(0, left - 1.2);
      const safeRight = Math.max(0, right - 1.2);
      desiredLane = Math.max(
        -safeLeft,
        Math.min(safeRight, desiredLane + this.mistakeWideSign * 2.5 * AI.mistakeStrength),
      );
    }
    desiredLane = Math.max(-left, Math.min(right, desiredLane));

    const passClear = Math.max(CAR_HALF_WIDTH * 2 + 0.8, AI.passClearance);
    const sideClear = Math.max(CAR_HALF_WIDTH * 2 + 0.6, AI.sideClearance);
    let blocker: CarPhysics | null = null;
    let blockGap = Infinity;
    for (const other of others) {
      if (other === car) continue;
      const ds = wrapDelta(s, other.s, t.length);
      if (ds <= 0 || ds >= AI.passLookAhead) continue;
      const oLat = other.proj.lateral;
      const blocksPath = Math.abs(oLat - myLat) < passClear * 0.9 || Math.abs(oLat - desiredLane) < passClear * 0.9;
      if (!blocksPath) continue;
      if (v > 20 && (v > other.fwdSpeed + 0.5 || (baseTarget > other.fwdSpeed + 1.5 && ds < 32))) {
        if (ds < blockGap) {
          blocker = other;
          blockGap = ds;
        }
      }
    }

    let passingCleanly = false;
    let activelyAvoiding = false;

    if (blocker) {
      const bl = blocker.proj.lateral;
      const leftLane = bl - passClear;
      const rightLane = bl + passClear;

      const laneFreeOfOthers = (candLane: number) => {
        for (const other of others) {
          if (other === car || other === blocker) continue;
          const ds = wrapDelta(s, other.s, t.length);
          if (ds > -8 && ds < blockGap + 14 && Math.abs(other.proj.lateral - candLane) < sideClear) {
            return false;
          }
        }
        return true;
      };

      const leftOk = leftLane >= -passLeft && laneFreeOfOthers(leftLane);
      const rightOk = rightLane <= passRight && laneFreeOfOthers(rightLane);
      const leftRoom = leftOk ? bl - -passLeft : -Infinity;
      const rightRoom = rightOk ? passRight - bl : -Infinity;

      let chosen: -1 | 0 | 1 = this.passSide;
      if (chosen === -1) {
        if (!leftOk) {
          chosen = rightOk ? 1 : 0;
          this.passHoldT = chosen !== 0 ? AI.passHoldTime : 0;
        } else if (rightOk && this.passHoldT <= 0 && rightRoom > leftRoom + AI.passHysteresis) {
          chosen = 1;
          this.passHoldT = AI.passHoldTime;
        }
      } else if (chosen === 1) {
        if (!rightOk) {
          chosen = leftOk ? -1 : 0;
          this.passHoldT = chosen !== 0 ? AI.passHoldTime : 0;
        } else if (leftOk && this.passHoldT <= 0 && leftRoom > rightRoom + AI.passHysteresis) {
          chosen = -1;
          this.passHoldT = AI.passHoldTime;
        }
      } else {
        if (leftOk && rightOk) {
          if (myLat < bl - 0.6 && leftRoom >= rightRoom - 1.5) chosen = -1;
          else if (myLat > bl + 0.6 && rightRoom >= leftRoom - 1.5) chosen = 1;
          else chosen = leftRoom >= rightRoom ? -1 : 1;
          this.passHoldT = AI.passHoldTime;
        } else if (leftOk) {
          chosen = -1;
          this.passHoldT = AI.passHoldTime;
        } else if (rightOk) {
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

    // Side-by-side protection: never steer into a car alongside us (uses proj.lateral + capsule clearance).
    let minAllowed = -left;
    let maxAllowed = right;
    for (const other of others) {
      if (other === car) continue;
      const ds = wrapDelta(s, other.s, t.length);
      if (ds <= -7.5 || ds >= 9.5) continue;
      const oLat = other.proj.lateral;
      if (oLat >= myLat) {
        maxAllowed = Math.min(maxAllowed, oLat - sideClear);
      } else {
        minAllowed = Math.max(minAllowed, oLat + sideClear);
      }
      if (Math.abs(oLat - desiredLane) < sideClear) activelyAvoiding = true;
    }
    if (minAllowed <= maxAllowed) {
      desiredLane = Math.max(minAllowed, Math.min(maxAllowed, desiredLane));
    } else {
      desiredLane = Math.max(-left, Math.min(right, (minAllowed + maxAllowed) * 0.5));
    }
    desiredLane = Math.max(-left, Math.min(right, desiredLane));

    const trackRate = activelyAvoiding ? AI.laneChangeRate : 2.0;
    this.lane += (desiredLane - this.lane) * Math.min(1, trackRate * dt);
    this.lane = Math.max(-left, Math.min(right, this.lane));

    // --- 4. Pure-pursuit steering --------------------------------------------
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

    // --- 5. Speed control (only yield if blocked with no room or right behind rear bumper) ---
    let target = baseTarget;
    let yieldCap = Infinity;
    if (blocker) {
      const latGap = Math.abs(blocker.proj.lateral - myLat);
      const noseToTailRisk = latGap < CAR_HALF_WIDTH * 2 + 0.5;
      if (!passingCleanly && blockGap < 16) {
        yieldCap = blocker.fwdSpeed + 1.5;
      } else if (noseToTailRisk && blockGap < 9) {
        yieldCap = blocker.fwdSpeed + 1.5;
      }
      target = Math.min(target, yieldCap);
    }

    // --- 6. AI nitro (rivals only, on clear straights) -----------------------
    const useNitro = this.updateNitro(car, others, dt, v, s, myLat, cornerTarget, coolingDown);
    o.nitro = useNitro;

    o.throttle = useNitro || v < target ? 1 : 0;
    const brakeRef = coolingDown ? Math.min(cornerTarget, yieldCap) : target;
    o.brake = !useNitro && v > brakeRef + 4 ? Math.min(1, (v - brakeRef) / 10) : 0;
    o.handbrake = false;

    // --- 7. Stuck recovery ---------------------------------------------------
    if (v < 2) this.stuckT += dt;
    else this.stuckT = 0;
    if (this.stuckT > 3) {
      car.placeAt(s, this.lane);
      this.stuckT = 0;
    }
    return o;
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
  ): boolean {
    if (this.nitroCooldown > 0) this.nitroCooldown = Math.max(0, this.nitroCooldown - dt);

    if (coolingDown || this.mistakeT > 0) {
      this.nitroActive = false;
      return false;
    }

    if (car.nitro <= 0.02) {
      if (this.nitroActive) this.nitroCooldown = 0.8;
      this.nitroActive = false;
      return false;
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
    for (const other of others) {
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
      if (!straightOk || !clearAhead || cornerTarget < v + 3) {
        this.nitroActive = false;
        this.nitroCooldown = 0.8;
      }
      return this.nitroActive;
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
    }
    return this.nitroActive;
  }
}
