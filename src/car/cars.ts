// Node-safe content registry. Definitions are templates; CarPhysics copies stats once at setup.
import { CAR_COLORS } from './carConfig';
import type { CarStats } from './carStats';

export interface CarDef {
  id: string;
  name: string;
  stats: CarStats;
  model: string;
  paints: number[];
}

export const DEFAULT_CAR: CarDef = {
  id: 'default',
  name: 'Arcade Coupe',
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
  ...DEFAULT_CAR, id: 'civilian', name: 'Civilian',
  stats: { ...DEFAULT_CAR.stats }, paints: [...CAR_COLORS],
};

// Temporary test placeholders: the real roster and whether cars have classes are undecided.
export const CARS: Record<string, CarDef> = {
  default: DEFAULT_CAR,
  civilian: CIVILIAN_CAR,
  'test-quick': {
    ...DEFAULT_CAR, id: 'test-quick', model: 'bay-muscle', name: 'Test Quick (placeholder)', paints: [...CAR_COLORS],
    stats: { ...DEFAULT_CAR.stats, maxSpeed: 62, accel: 42, steerRateLow: 2.7, steerRateHigh: 1.3 },
  },
  'test-fast': {
    ...DEFAULT_CAR, id: 'test-fast', model: 'vector-wedge', name: 'Test Fast (placeholder)', paints: [...CAR_COLORS],
    stats: { ...DEFAULT_CAR.stats, maxSpeed: 80, accel: 28, grip: 19, steerRateLow: 2.1, steerRateHigh: 1.0 },
  },
};

/** Unknown dev ids safely use the default car. */
export function getCar(id: string | null | undefined): CarDef {
  return id && Object.hasOwn(CARS, id) ? CARS[id] : DEFAULT_CAR;
}
