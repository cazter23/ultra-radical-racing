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
    maxSpeed: 67.5,
    accel: 41.5,
    grip: 19,
    steerRateLow: 2.78,
    steerRateHigh: 1.09,
    handbrakeGrip: 1,
    driftHoldGrip: 3.1,
    maxSlip: 0.67,
    slideScrub: 0.035,
    bodyRoll: 0.0015,
    speedMult: 1.4,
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
    maxSpeed: 78,
    accel: 25,
    drag: 0.13,
    grip: 22,
    steerRateLow: 1.95,
    steerRateHigh: 1.18,
    handbrakeGrip: 4.2,
    maxSlip: 0.42,
    slideScrub: 0.2,
    driftSlipAngle: 0.22,
    bodyRoll: 0.0009,
    speedMult: 1.24,
    extraAccel: 17,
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
    speedMult: 1.34,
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

/** Estimates from the handling template on a fixed scale for street cars. */
export function carRatings({ stats }: CarDef) {
  // Estimate 0–100 time from the net acceleration halfway to 100 km/h.
  const midpoint = 50 / 3.6;
  const launchAccel = stats.accel * (1 - (midpoint / stats.maxSpeed) ** 2) - stats.drag * midpoint;
  const zero100 = (100 / 3.6) / Math.max(0, launchAccel);
  // High-speed yaw authority gives a tighter turn. Grip keeps the path close to the nose.
  const cornering = stats.steerRateHigh * stats.grip;
  // More slip above the drift threshold and less bite make slides easier to start and hold.
  const drift = (stats.maxSlip - stats.driftSlipAngle) / (stats.handbrakeGrip + 0.25 * stats.driftHoldGrip);
  // Real no-boost top speed: where thrust (accel·(1-(v/max)²)) equals drag·v, not the nominal cap.
  let lo = 0, hi = stats.maxSpeed;
  for (let i = 0; i < 40; i++) {
    const v = (lo + hi) / 2;
    if (stats.accel * (1 - (v / stats.maxSpeed) ** 2) > stats.drag * v) lo = v; else hi = v;
  }
  return {
    speed: rating(lo * 3.6, 208, 256),
    acceleration: rating(-zero100, -1.25, -0.65),
    handling: rating(cornering, 16, 32),
    drift: rating(drift, 0, 0.32),
  };
}
