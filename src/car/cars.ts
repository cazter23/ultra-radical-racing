// Node-safe content registry. Definitions are templates; CarPhysics copies stats once at setup.
import { CAR_COLORS } from './carConfig';
import type { CarStats } from './carStats';

export interface CarDef {
  id: string;
  name: string;
  tagline: string;
  class: string;
  stats: CarStats;
  model: string;
  paints: number[];
}

export const DEFAULT_CAR: CarDef = {
  id: 'shinkai-rs',
  name: 'Shinkai RS',
  tagline: 'Balanced pace and predictable slides.',
  class: 'street',
  model: 'arcade-coupe',
  paints: [...CAR_COLORS],
  stats: {
    maxSpeed: 70, // m/s (~250 km/h)
    accel: 34, // m/s² from standstill
    brake: 55,
    reverseMax: 14,
    drag: 0.12, // fraction of speed lost per second when coasting
    steerRateLow: 2.4, // rad/s yaw at low speed
    steerRateHigh: 1.15, // rad/s yaw at max speed (keeps turns wide)
    steerResponse: 18, // how quickly steering input ramps in (1/s)
    steerReturn: 30, // how quickly steering recentres on release (1/s)
    yawResponse: 30, // how quickly the car's rotation follows the steering (1/s)
    driftSteerResponse: 28, // quicker turn-in during a deliberate handbrake drift
    driftSteerReturn: 40, // quicker release and countersteering during that drift
    driftYawResponse: 42,
    grip: 22, // how fast travel direction snaps to the nose (1/s) — high = planted
    handbrakeGrip: 1.5, // more tyre bite while Shift is held; still permits a full drift
    driftHoldGrip: 4, // grip while still sliding after Shift is released
    driftSteerBoost: 1.3, // extra yaw authority while drifting
    driftDrag: 0.05, // extra speed loss per second while sliding
    maxSlip: 0.6, // rad (~35°) — drift angle cap, prevents spin-outs
    slideScrub: 0.12, // speed loss per second per radian of slip
    handbrakeDrag: 0.16, // a little more speed scrub gives the slide a firmer bite
    driftSlipAngle: 0.16, // rad of slip before it counts as a drift
    wallBounce: 0.25,
    wallScrub: 0.25, // tangential speed lost on a head-on hit (scaled by impact angle)
    bodyRoll: 0.0012, // visual lean per (yaw rate × speed)
    bodyRollMax: 0.045, // rad (~2.6°)
    drainRate: 0.33, // full tank lasts ~3 s
    speedMult: 1.35,
    extraAccel: 26,
    startingNitro: 0.35, // initial meter fraction, also restored on race restart
  },
};

export const CIVILIAN_CAR: CarDef = {
  ...DEFAULT_CAR, id: 'civilian', name: 'Civilian', tagline: 'Built for the daily drive.',
  stats: { ...DEFAULT_CAR.stats }, paints: [...CAR_COLORS],
};

const BREAKER_GT: CarDef = {
  ...DEFAULT_CAR,
  id: 'breaker-gt',
  name: 'Breaker GT',
  class: 'tuner',
  model: 'bay-muscle',
  tagline: 'Hard launches and long slides.',
  paints: [...CAR_COLORS],
  stats: {
    ...DEFAULT_CAR.stats,
    maxSpeed: 71.2,
    accel: 41.5,
    grip: 19,
    steerRateLow: 2.78,
    steerRateHigh: 1.09,
    handbrakeGrip: 1,
    driftHoldGrip: 3.1,
    maxSlip: 0.67,
    slideScrub: 0.035,
    bodyRoll: 0.0015,
    speedMult: 1.36,
    extraAccel: 32,
  },
};

const VECTOR_S: CarDef = {
  ...DEFAULT_CAR,
  id: 'vector-s',
  name: 'Vector S',
  class: 'super',
  model: 'vector-wedge',
  tagline: 'Planted at speed, with room to stretch its legs.',
  paints: [...CAR_COLORS],
  stats: {
    ...DEFAULT_CAR.stats,
    maxSpeed: 78.6,
    accel: 37,
    drag: 0.115,
    grip: 23,
    steerRateLow: 2.15,
    steerRateHigh: 1.18,
    handbrakeGrip: 2.3,
    maxSlip: 0.5,
    slideScrub: 0.14,
    driftSlipAngle: 0.17,
    bodyRoll: 0.0009,
    speedMult: 1.29,
    extraAccel: 25,
    drainRate: 0.31,
  },
};

const KANJO_R: CarDef = {
  ...DEFAULT_CAR,
  id: 'kanjo-r',
  name: 'Kanjo R',
  class: 'street',
  model: 'kanjo-hatch',
  tagline: 'Featherweight hot-hatch with razor turn-in.',
  paints: [...CAR_COLORS],
  stats: {
    ...DEFAULT_CAR.stats,
    maxSpeed: 66,
    accel: 37.5,
    brake: 62,
    drag: 0.12,
    grip: 25,
    steerRateLow: 2.85,
    steerRateHigh: 1.18,
    handbrakeGrip: 1.8,
    driftHoldGrip: 4.4,
    maxSlip: 0.56,
    slideScrub: 0.1,
    bodyRoll: 0.0014,
    speedMult: 1.34,
    extraAccel: 28,
  },
};

const STRADA_EVO: CarDef = {
  ...DEFAULT_CAR,
  id: 'strada-evo',
  name: 'Strada EVO',
  class: 'tuner',
  model: 'rally-sedan',
  tagline: 'AWD street-rally weapon with ferocious launch and bite.',
  paints: [...CAR_COLORS],
  stats: {
    ...DEFAULT_CAR.stats,
    maxSpeed: 74,
    accel: 43.5,
    brake: 63,
    drag: 0.115,
    grip: 24.5,
    steerRateLow: 2.65,
    steerRateHigh: 1.17,
    handbrakeGrip: 1.4,
    driftHoldGrip: 3.6,
    maxSlip: 0.62,
    slideScrub: 0.08,
    bodyRoll: 0.0013,
    speedMult: 1.38,
    extraAccel: 33,
    drainRate: 0.31,
  },
};

const SOLSTICE_LM: CarDef = {
  ...DEFAULT_CAR,
  id: 'solstice-lm',
  name: 'Solstice LM',
  class: 'super',
  model: 'solstice-gt',
  tagline: 'Roof-scoop track hypercar built to shatter lap records.',
  paints: [...CAR_COLORS],
  stats: {
    ...DEFAULT_CAR.stats,
    maxSpeed: 79,
    accel: 40.5,
    brake: 66,
    drag: 0.115,
    grip: 25.5,
    steerRateLow: 2.5,
    steerRateHigh: 1.21,
    handbrakeGrip: 2.0,
    driftHoldGrip: 4.5,
    maxSlip: 0.54,
    slideScrub: 0.09,
    bodyRoll: 0.0008,
    speedMult: 1.3, // boosted cap 102.7 m/s, clear of the shutoRamp crest launch (~105.75 m/s held)
    extraAccel: 34,
    drainRate: 0.3,
  },
};

export const ROSTER: string[] = [
  DEFAULT_CAR.id,
  KANJO_R.id,
  BREAKER_GT.id,
  STRADA_EVO.id,
  VECTOR_S.id,
  SOLSTICE_LM.id,
];

export const CARS: Record<string, CarDef> = {
  [DEFAULT_CAR.id]: DEFAULT_CAR,
  [KANJO_R.id]: KANJO_R,
  [BREAKER_GT.id]: BREAKER_GT,
  [STRADA_EVO.id]: STRADA_EVO,
  [VECTOR_S.id]: VECTOR_S,
  [SOLSTICE_LM.id]: SOLSTICE_LM,
  [CIVILIAN_CAR.id]: CIVILIAN_CAR,
  // Legacy dev URLs and loadouts.
  default: DEFAULT_CAR,
  'test-quick': BREAKER_GT,
  'test-fast': VECTOR_S,
};

/** Unknown dev ids safely use the default car. */
export function getCar(id: string | null | undefined): CarDef {
  return id && Object.hasOwn(CARS, id) ? CARS[id] : DEFAULT_CAR;
}

function rating(value: number, min: number, max: number): number {
  return 1 + Math.round(9 * Math.max(0, Math.min(1, (value - min) / (max - min))));
}

/** Real no-boost top speed (m/s): where thrust (accel·(1-(v/max)²)) equals drag·v, not the nominal cap. */
function noBoostTop(stats: CarStats): number {
  let lo = 0, hi = stats.maxSpeed;
  for (let i = 0; i < 40; i++) {
    const v = (lo + hi) / 2;
    if (stats.accel * (1 - (v / stats.maxSpeed) ** 2) > stats.drag * v) lo = v; else hi = v;
  }
  return lo;
}

/**
 * 1–10 bars on one fixed scale for every car and upgrade build. The ranges leave room above the
 * stock roster so Street parts never pin a bar at 10; only full Pro/Radical builds near the top reach it.
 */
export function carRatings({ stats }: CarDef) {
  // Speed: real no-boost top plus a quarter of the boosted cap (km/h), so Engine and boost both count.
  // One Engine tier adds at least ~10.7 on this index, more than one bar (10).
  const speedIndex = (noBoostTop(stats) + 0.25 * stats.maxSpeed * stats.speedMult) * 3.6;
  // Acceleration: net launch thrust halfway to 100 km/h, plus nitro punch (boost thrust × full-tank
  // seconds, the speed one tank can add). Log scale: every Turbo tier multiplies punch by at least
  // 1.17 (ln = 0.157, × 6.5 = 1.02 bars), so each tier shows at least one more bar than stock.
  const midpoint = 50 / 3.6;
  const launchAccel = stats.accel * (1 - (midpoint / stats.maxSpeed) ** 2) - stats.drag * midpoint;
  const punch = stats.extraAccel / stats.drainRate;
  const accelIndex = 7 * Math.log(Math.max(1, launchAccel)) + 6.5 * Math.log(Math.max(1, punch));
  // Handling: high-speed yaw authority gives a tighter turn; grip keeps the path close to the nose.
  // Log scale: each Tyre tier (≥ ×1.11) is more than one bar (0.1).
  const cornering = Math.log(stats.steerRateHigh * stats.grip);
  // More slip above the drift threshold and less bite make slides easier to start and hold.
  const drift = (stats.maxSlip - stats.driftSlipAngle) / (stats.handbrakeGrip + 0.25 * stats.driftHoldGrip);
  return {
    speed: rating(speedIndex, 285, 375),
    acceleration: rating(accelIndex, 51.4, 60.4),
    handling: rating(cornering, Math.log(19), Math.log(19) + 0.9),
    drift: rating(drift, 0, 0.42),
  };
}
