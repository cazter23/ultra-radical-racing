import { AI } from './aiConfig';
import { CAR } from '../car/carConfig';
import type { CarPhysics } from '../car/CarPhysics';
import { emptyInput, type DriveInput } from '../input/Keyboard';
import { createSection, type RaceRoute } from '../track/route';

/** Pure-pursuit line follower with curvature-based speed control and simple traffic avoidance. */
export class AIDriver {
  private out = emptyInput();
  private pt = createSection();
  private section = createSection();
  private lane: number;
  private avoid = 0;
  private stuckT = 0;
  private phase: number;

  constructor(
    private track: RaceRoute,
    private baseLane: number,
    readonly skill: number,
    phase = Math.random() * Math.PI * 2,
  ) {
    this.lane = baseLane;
    this.phase = phase;
  }

  /** Resets dynamic driving state back to a fresh start (keeps `phase` for deterministic restarts). */
  reset() {
    this.out = emptyInput();
    this.pt = createSection();
    this.section = createSection();
    this.lane = this.baseLane;
    this.avoid = 0;
    this.stuckT = 0;
  }

  /**
   * Snaps the target lane to the car's current lateral position (smooth takeover on post-finish
   * cool-down), kept inside the local road widths at route distance `s`.
   */
  snapLane(lateral: number, s: number) {
    const p = this.track.sampleAt(s, this.section);
    this.lane = Math.max(-(p.leftWidth - 3), Math.min(p.rightWidth - 3, lateral));
  }

  drive(car: CarPhysics, others: CarPhysics[], time: number, dt: number, speedMul = 1): DriveInput {
    const t = this.track;
    const o = this.out;
    const v = Math.max(0, car.fwdSpeed);
    const s = car.s;
    const L = AI.lookAheadBase + v * AI.lookAheadPerSpeed;
    const section = t.sampleAt(s, this.section);
    const p = t.sampleAt(s + L, this.pt);
    const left = Math.min(section.leftWidth, p.leftWidth) - 3;
    const right = Math.min(section.rightWidth, p.rightWidth) - 3;

    // Lane wanders slowly so the pack spreads out and looks alive.
    let lane = this.baseLane + Math.sin(time * 0.11 + this.phase) * 4;

    // Traffic: if someone is just ahead in our lane, pick the roomier side.
    let blocker: CarPhysics | null = null;
    let blockGap = Infinity;
    for (const other of others) {
      if (other === car) continue;
      let ds = other.s - s;
      if (ds < -t.length / 2) ds += t.length;
      if (ds > t.length / 2) ds -= t.length;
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

    // Steering: aim at a look-ahead point on our lane.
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

    // Speed: slowest corner within the braking horizon sets the target.
    let maxC = 0;
    const horizon = 30 + v * 1.1;
    for (let k = 0; k <= horizon; k += 6) maxC = Math.max(maxC, Math.abs(t.curvatureAt(s + k)));
    const cornerTarget = Math.sqrt(AI.lateralGrip / Math.max(maxC, 1e-4));
    let target = Math.min(CAR.maxSpeed * this.skill * speedMul, cornerTarget);
    if (blocker && blockGap < 12) target = Math.min(target, blocker.fwdSpeed + 2);

    o.throttle = v < target ? 1 : 0;
    // When cruising at a lower post-finish speed (`speedMul < 1`), coast gently instead of slamming
    // the brakes on the straight, while still braking normally for corners and slower cars ahead.
    const brakeRef =
      speedMul < 1 ? Math.min(cornerTarget, blocker && blockGap < 12 ? blocker.fwdSpeed + 2 : Infinity) : target;
    o.brake = v > brakeRef + 4 ? Math.min(1, (v - brakeRef) / 10) : 0;
    o.nitro = false;
    o.handbrake = false;

    // Recover if wedged against something.
    if (v < 2) this.stuckT += dt;
    else this.stuckT = 0;
    if (this.stuckT > 3) {
      car.placeAt(s, this.lane);
      this.stuckT = 0;
    }
    return o;
  }
}
