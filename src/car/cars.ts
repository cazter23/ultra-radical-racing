// Node-safe content registry. Definitions are templates; CarPhysics copies stats once at setup.
import { CAR_COLORS } from './carConfig';
import type { CarStats } from './carStats';
import type { CarModelId } from './models/modelMeta';

export interface EngineVoiceSpec {
  readonly pitch: number;
  readonly cylinders: number;
  readonly cutoff: number;
  readonly turbo: number;
  readonly hybrid: number;
  readonly harmonics: readonly number[];
  /** Add an exhaust crackle on upshifts instead of only on downshifts. */
  readonly upshiftCrackle?: boolean;
  /** RPM where the induction tone opens up for a cam crossover. */
  readonly camCrossoverRpm?: number;
}

export const CAR_CLASS_IDS = ['street', 'tuner', 'super'] as const;
export type CarClassId = (typeof CAR_CLASS_IDS)[number];

export interface CarMarque {
  readonly name: string;
  readonly crestPath: string;
}

const MARQUE_AOMI: CarMarque = { name: 'Aomi', crestPath: 'M0 30 28 2H46L18 30ZM25 30 48 7 65 30H49L46 24H34Z' };
const MARQUE_KUROI: CarMarque = { name: 'Kuroi', crestPath: 'M0 2H16V14L36 2H56L30 17L58 32H38L16 19V32H0Z' };
const MARQUE_SHUTO: CarMarque = { name: 'Shuto Motors', crestPath: 'M0 10H28L23 16H4ZM38 10H66L62 16H43ZM33 3L43 17L33 31L23 17Z' };
const MARQUE_REDLINE: CarMarque = { name: 'Redline Works', crestPath: 'M0 4H63L55 12H36L32 17H51L36 32H22L28 24H13L21 14H9Z' };
const MARQUE_KAZAN: CarMarque = { name: 'Kazan', crestPath: 'M4 32L24 2H40L60 32H44L32 13L20 32ZM24 22H40L32 32Z' };
const MARQUE_KORU: CarMarque = { name: 'Koru', crestPath: 'M4 2H18L13 32H0ZM24 2H42L27 16L40 32H22L14 17ZM48 2H64L50 17L62 32H46L34 17Z' };
const MARQUE_VELORA: CarMarque = { name: 'Velora', crestPath: 'M0 1H19L30 20 45 1H64L36 31H25ZM24 1H40L31 13Z' };
const MARQUE_VELOCE: CarMarque = { name: 'Scuderia Veloce', crestPath: 'M0 6L24 6L30 16L18 16ZM42 6L66 6L48 16L36 16ZM16 20H50L33 33Z' };
const MARQUE_VELUNE: CarMarque = { name: 'Velune', crestPath: 'M2 30L20 2H34L16 30ZM26 30L42 12L32 12L46 2H64L42 20L52 20L38 32Z' };

export type CarBadgeStyle = 'solid' | 'skew' | 'double' | 'outline' | 'stripe' | 'top';

export interface CarUiMeta {
  readonly brand: string;
  readonly angle: string;
  readonly compactName?: boolean;
  readonly badgeStyle: CarBadgeStyle;
}

export interface CarDef {
  id: string;
  name: string;
  tagline: string;
  class: CarClassId;
  stats: CarStats;
  model: CarModelId;
  paints: number[];
  readonly price: number;
  readonly marque: CarMarque;
  readonly voice: EngineVoiceSpec;
  readonly ui: CarUiMeta;
}

export const DEFAULT_CAR: CarDef & { id: 'shinkai-rs' } = {
  id: 'shinkai-rs',
  name: 'Shinkai RS',
  tagline: 'Balanced pace and predictable slides.',
  class: 'street',
  model: 'arcade-coupe',
  ui: { brand: '#56eeff', angle: '-10deg', badgeStyle: 'solid' },
  paints: [...CAR_COLORS],
  price: 0,
  marque: MARQUE_AOMI,
  voice: { pitch: 1, cylinders: 4, cutoff: 3900, turbo: 0.8, hybrid: 0, harmonics: [1, 0.48, 0.27, 0.44, 0.12, 0.18] },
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

const BREAKER_GT: CarDef & { id: 'breaker-gt' } = {
  ...DEFAULT_CAR,
  id: 'breaker-gt',
  name: 'Breaker GT',
  class: 'tuner',
  model: 'bay-muscle',
  ui: { brand: '#ff853d', angle: '0deg', badgeStyle: 'outline' },
  tagline: 'Hard launches and long slides.',
  paints: [...CAR_COLORS],
  price: 18000,
  marque: MARQUE_REDLINE,
  voice: { pitch: 0.8, cylinders: 6, cutoff: 2350, turbo: 1, hybrid: 0, harmonics: [1, 0.24, 0.1, 0.08, 0.03] },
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

const VECTOR_S: CarDef & { id: 'vector-s' } = {
  ...DEFAULT_CAR,
  id: 'vector-s',
  name: 'Vector S',
  class: 'super',
  model: 'vector-wedge',
  ui: { brand: '#c1afff', angle: '-6deg', badgeStyle: 'stripe' },
  tagline: 'Planted at speed, with room to stretch its legs.',
  paints: [...CAR_COLORS],
  price: 45000,
  marque: MARQUE_VELORA,
  voice: { pitch: 1.08, cylinders: 10, cutoff: 4900, turbo: 0, hybrid: 0.55, harmonics: [1, 0.54, 0.35, 0.15, 0.16] },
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

const KANJO_R: CarDef & { id: 'kanjo-r' } = {
  ...DEFAULT_CAR,
  id: 'kanjo-r',
  name: 'Kanjo R',
  class: 'street',
  model: 'kanjo-hatch',
  ui: { brand: '#ff5269', angle: '-19deg', badgeStyle: 'skew' },
  tagline: 'Featherweight hot-hatch with razor turn-in.',
  paints: [...CAR_COLORS],
  price: 9000,
  marque: MARQUE_KUROI,
  voice: { pitch: 1.14, cylinders: 4, cutoff: 5400, turbo: 0, hybrid: 0, harmonics: [0.7, 1, 0.58, 0.24, 0.4, 0.34, 0.2], camCrossoverRpm: 5300 },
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

const STRADA_EVO: CarDef & { id: 'strada-evo' } = {
  ...DEFAULT_CAR,
  id: 'strada-evo',
  name: 'Strada EVO',
  class: 'tuner',
  model: 'rally-sedan',
  ui: { brand: '#ffe448', angle: '-15deg', badgeStyle: 'double' },
  tagline: 'AWD street-rally weapon with ferocious launch and bite.',
  paints: [...CAR_COLORS],
  price: 28000,
  marque: MARQUE_KAZAN,
  voice: { pitch: 0.93, cylinders: 4, cutoff: 4300, turbo: 0.95, hybrid: 0, harmonics: [0.85, 0.23, 0.72, 0.18, 0.29, 0.24, 0.17, 0.1], upshiftCrackle: true },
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

const SOLSTICE_LM: CarDef & { id: 'solstice-lm' } = {
  ...DEFAULT_CAR,
  id: 'solstice-lm',
  name: 'Solstice LM',
  class: 'super',
  model: 'solstice-gt',
  ui: { brand: '#c1afff', angle: '-6deg', compactName: true, badgeStyle: 'top' },
  tagline: 'Roof-scoop track hypercar built to shatter lap records.',
  paints: [...CAR_COLORS],
  price: 75000,
  marque: MARQUE_VELORA,
  voice: { pitch: 1.16, cylinders: 8, cutoff: 5200, turbo: 0.32, hybrid: 1, harmonics: [1, 0.36, 0.49, 0.24, 0.05, 0.14] },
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

const KITSUNE: CarDef & { id: 'kitsune' } = {
  ...DEFAULT_CAR,
  id: 'kitsune',
  name: 'Kitsune',
  class: 'street',
  model: 'kitsune-fastback',
  ui: { brand: '#ff4d6d', angle: '-14deg', badgeStyle: 'skew' },
  tagline: 'Pop-up touge fastback built to hold long, effortless slides.',
  paints: [...CAR_COLORS],
  price: 7500,
  marque: MARQUE_KUROI,
  voice: { pitch: 0.97, cylinders: 4, cutoff: 4100, turbo: 0.85, hybrid: 0, harmonics: [0.95, 0.44, 0.32, 0.38, 0.22, 0.16, 0.09] },
  stats: {
    ...DEFAULT_CAR.stats,
    maxSpeed: 68.4,
    accel: 36,
    brake: 57,
    drag: 0.12,
    grip: 20,
    steerRateLow: 2.68,
    steerRateHigh: 1.12,
    handbrakeGrip: 1.15,
    driftHoldGrip: 3.3,
    driftSteerBoost: 1.38,
    maxSlip: 0.65,
    slideScrub: 0.055,
    bodyRoll: 0.0014,
    speedMult: 1.35,
    extraAccel: 27,
    drainRate: 0.33,
  },
};

const SORA_SPYDER: CarDef & { id: 'sora-spyder' } = {
  ...DEFAULT_CAR,
  id: 'sora-spyder',
  name: 'Sora Spyder',
  class: 'street',
  model: 'sora-spyder',
  ui: { brand: '#26f7ff', angle: '-11deg', badgeStyle: 'solid' },
  tagline: 'Mid-engine pocket targa that snaps through the pack on endless boost.',
  paints: [...CAR_COLORS],
  price: 11000,
  marque: MARQUE_AOMI,
  voice: { pitch: 1.19, cylinders: 4, cutoff: 5100, turbo: 0.25, hybrid: 0, harmonics: [0.78, 0.92, 0.52, 0.3, 0.36, 0.28, 0.18] },
  stats: {
    ...DEFAULT_CAR.stats,
    maxSpeed: 67.2,
    accel: 38.5,
    brake: 63,
    drag: 0.12,
    grip: 25,
    steerRateLow: 2.82,
    steerRateHigh: 1.18,
    handbrakeGrip: 1.5,
    driftHoldGrip: 3.2,
    maxSlip: 0.57,
    slideScrub: 0.095,
    bodyRoll: 0.0011,
    speedMult: 1.35,
    extraAccel: 27,
    drainRate: 0.28,
    startingNitro: 0.4,
  },
};

const BAYSIDE_280: CarDef & { id: 'bayside-280' } = {
  ...DEFAULT_CAR,
  id: 'bayside-280',
  name: 'Bayside 280',
  class: 'street',
  model: 'bayside-gt',
  ui: { brand: '#ffb338', angle: '-6deg', compactName: true, badgeStyle: 'top' },
  tagline: 'Long-hood bay highway classic with clean top-end legs.',
  paints: [...CAR_COLORS],
  price: 13500,
  marque: MARQUE_SHUTO,
  voice: { pitch: 0.88, cylinders: 6, cutoff: 3200, turbo: 0, hybrid: 0, harmonics: [1, 0.42, 0.62, 0.2, 0.14, 0.18, 0.06] },
  stats: {
    ...DEFAULT_CAR.stats,
    maxSpeed: 70.1,
    accel: 34.5,
    brake: 54,
    drag: 0.114,
    grip: 21.5,
    steerRateLow: 2.25,
    steerRateHigh: 1.14,
    handbrakeGrip: 1.45,
    driftHoldGrip: 3.8,
    maxSlip: 0.61,
    slideScrub: 0.09,
    bodyRoll: 0.0013,
    speedMult: 1.34,
    extraAccel: 27,
    drainRate: 0.33,
  },
};

const RONIN_RX: CarDef & { id: 'ronin-rx' } = {
  ...DEFAULT_CAR,
  id: 'ronin-rx',
  name: 'Ronin RX',
  class: 'tuner',
  model: 'ronin-coupe',
  ui: { brand: '#ff8c24', angle: '-16deg', badgeStyle: 'stripe' },
  tagline: 'High-revving rotary scalpel engineered for flat-out sweepers.',
  paints: [...CAR_COLORS],
  price: 24000,
  marque: MARQUE_KORU,
  voice: { pitch: 1.24, cylinders: 6, cutoff: 5800, turbo: 0.7, hybrid: 0, harmonics: [0.35, 0.52, 1, 0.68, 0.55, 0.48, 0.36, 0.28], camCrossoverRpm: 5300 },
  stats: {
    ...DEFAULT_CAR.stats,
    maxSpeed: 73.2,
    accel: 39.5,
    brake: 64,
    drag: 0.115,
    grip: 26,
    steerRateLow: 2.7,
    steerRateHigh: 1.22,
    handbrakeGrip: 1.7,
    driftHoldGrip: 4.1,
    maxSlip: 0.59,
    slideScrub: 0.085,
    bodyRoll: 0.001,
    speedMult: 1.35,
    extraAccel: 30,
    drainRate: 0.31,
  },
};

const KUROGANE_TOURER: CarDef & { id: 'kurogane-tourer' } = {
  ...DEFAULT_CAR,
  id: 'kurogane-tourer',
  name: 'Kurogane Tourer',
  class: 'tuner',
  model: 'kurogane-wagon',
  ui: { brand: '#ff3b3b', angle: '-5deg', compactName: true, badgeStyle: 'double' },
  tagline: 'Widebody twin-turbo sport wagon that shrugs off walls and holds big arcs.',
  paints: [...CAR_COLORS],
  price: 31000,
  marque: MARQUE_KAZAN,
  voice: { pitch: 0.84, cylinders: 6, cutoff: 2900, turbo: 0.9, hybrid: 0, harmonics: [1, 0.34, 0.46, 0.16, 0.08, 0.06] },
  stats: {
    ...DEFAULT_CAR.stats,
    maxSpeed: 72.4,
    accel: 42.5,
    brake: 59,
    drag: 0.118,
    grip: 22.5,
    steerRateLow: 2.48,
    steerRateHigh: 1.13,
    handbrakeGrip: 1.25,
    driftHoldGrip: 3.4,
    maxSlip: 0.63,
    slideScrub: 0.065,
    wallBounce: 0.18,
    wallScrub: 0.16,
    bodyRoll: 0.0015,
    speedMult: 1.36,
    extraAccel: 32,
    drainRate: 0.31,
  },
};

const KORU_SPEC_V: CarDef & { id: 'koru-spec-v' } = {
  ...DEFAULT_CAR,
  id: 'koru-spec-v',
  name: 'Koru Spec-V',
  class: 'tuner',
  model: 'koru-gt',
  ui: { brand: '#4e9dff', angle: '-12deg', badgeStyle: 'outline' },
  tagline: 'Twin-turbo Wangan missile with forged punch on long straights.',
  paints: [...CAR_COLORS],
  price: 36000,
  marque: MARQUE_KORU,
  voice: { pitch: 1.03, cylinders: 6, cutoff: 4600, turbo: 1, hybrid: 0, harmonics: [0.92, 0.36, 0.82, 0.28, 0.34, 0.24, 0.12], upshiftCrackle: true },
  stats: {
    ...DEFAULT_CAR.stats,
    maxSpeed: 75.2,
    accel: 42,
    brake: 60,
    drag: 0.112,
    grip: 23,
    steerRateLow: 2.35,
    steerRateHigh: 1.16,
    handbrakeGrip: 1.55,
    driftHoldGrip: 3.9,
    maxSlip: 0.58,
    slideScrub: 0.1,
    bodyRoll: 0.0011,
    speedMult: 1.35,
    extraAccel: 34,
    drainRate: 0.31,
  },
};

const SIROCCO: CarDef & { id: 'sirocco' } = {
  ...DEFAULT_CAR,
  id: 'sirocco',
  name: 'Sirocco',
  class: 'super',
  model: 'sirocco-gt',
  ui: { brand: '#ff5e3a', angle: '-13deg', badgeStyle: 'skew' },
  tagline: 'Long-hood V12 exotic that dances sideways at supercar speed.',
  paints: [...CAR_COLORS],
  price: 54000,
  marque: MARQUE_VELOCE,
  voice: { pitch: 1.11, cylinders: 12, cutoff: 5500, turbo: 0, hybrid: 0, harmonics: [0.65, 0.38, 0.76, 0.48, 0.28, 0.66, 0.34, 0.22, 0.16] },
  stats: {
    ...DEFAULT_CAR.stats,
    maxSpeed: 78.6,
    accel: 41,
    brake: 62,
    drag: 0.114,
    grip: 20.8,
    steerRateLow: 2.55,
    steerRateHigh: 1.15,
    handbrakeGrip: 1.2,
    driftHoldGrip: 3.2,
    maxSlip: 0.64,
    slideScrub: 0.06,
    bodyRoll: 0.0011,
    speedMult: 1.3,
    extraAccel: 32,
    drainRate: 0.31,
  },
};

const VELUNE_45: CarDef & { id: 'velune-45' } = {
  ...DEFAULT_CAR,
  id: 'velune-45',
  name: 'Velune 45',
  class: 'super',
  model: 'velune-gt',
  ui: { brand: '#00f0ff', angle: '-8deg', badgeStyle: 'stripe' },
  tagline: 'All-electric hyper-GT with instant hairpin launch and deep boost reserves.',
  paints: [...CAR_COLORS],
  price: 64000,
  marque: MARQUE_VELUNE,
  voice: { pitch: 1.28, cylinders: 2, cutoff: 6000, turbo: 0, hybrid: 1.6, harmonics: [0.18, 0.06, 0.04, 0.02] },
  stats: {
    ...DEFAULT_CAR.stats,
    maxSpeed: 76.4,
    accel: 45,
    brake: 65,
    drag: 0.112,
    grip: 25,
    steerRateLow: 2.45,
    steerRateHigh: 1.18,
    handbrakeGrip: 1.9,
    driftHoldGrip: 4.2,
    maxSlip: 0.55,
    slideScrub: 0.1,
    bodyRoll: 0.0009,
    speedMult: 1.33,
    extraAccel: 31,
    drainRate: 0.27,
    startingNitro: 0.42,
  },
};

const HELIOS_9: CarDef & { id: 'helios-9' } = {
  ...DEFAULT_CAR,
  id: 'helios-9',
  name: 'Helios-9',
  class: 'super',
  model: 'helios-lt',
  ui: { brand: '#a875ff', angle: '-17deg', compactName: true, badgeStyle: 'outline' },
  tagline: 'Endurance longtail prototype sculpted to dominate high-speed expressways.',
  paints: [...CAR_COLORS],
  price: 85000,
  marque: MARQUE_VELORA,
  voice: { pitch: 1.06, cylinders: 8, cutoff: 5300, turbo: 0.45, hybrid: 0.7, harmonics: [0.9, 0.45, 0.32, 0.68, 0.24, 0.32, 0.18, 0.14] },
  stats: {
    ...DEFAULT_CAR.stats,
    maxSpeed: 79.8,
    accel: 38,
    brake: 64,
    drag: 0.109,
    grip: 24.5,
    steerRateLow: 2.08,
    steerRateHigh: 1.22,
    handbrakeGrip: 2.2,
    driftHoldGrip: 4.6,
    maxSlip: 0.51,
    slideScrub: 0.13,
    bodyRoll: 0.0007,
    speedMult: 1.26,
    extraAccel: 31,
    drainRate: 0.31,
  },
};

const ROSTER_DEFS = [
  // Street
  DEFAULT_CAR,
  KANJO_R,
  KITSUNE,
  SORA_SPYDER,
  BAYSIDE_280,
  // Tuner
  BREAKER_GT,
  STRADA_EVO,
  RONIN_RX,
  KUROGANE_TOURER,
  KORU_SPEC_V,
  // Super
  VECTOR_S,
  SOLSTICE_LM,
  SIROCCO,
  VELUNE_45,
  HELIOS_9,
] as const;

export type RosterCarId = (typeof ROSTER_DEFS)[number]['id'];

export const ROSTER: readonly string[] = ROSTER_DEFS.map((def) => def.id);

export const CARS: Record<string, CarDef> = Object.fromEntries([
  ...ROSTER_DEFS.map((def) => [def.id, def] as const),
  // Legacy dev URLs and loadouts.
  ['default', DEFAULT_CAR],
  ['test-quick', BREAKER_GT],
  ['test-fast', VECTOR_S],
] as const);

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
