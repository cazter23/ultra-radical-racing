import { getCar, type CarDef } from './cars';
import type { CarStats } from './carStats';
import { CREWS, type CrewDefinition } from './crews';

export type PaintFinish = 'gloss' | 'metallic' | 'satin' | 'matte' | 'pearl' | 'chameleon' | 'chrome';
export interface PaintSpec {
  base: number;
  finish: PaintFinish;
  accent?: number;
  flop?: number;
}
export interface PaintOption { id: string; name: string; spec: PaintSpec }
export const PAINTS: PaintOption[] = [
  { id: 'paint:sunset-orange', name: 'Sunset Orange', spec: { base: 0xff6828, finish: 'gloss', accent: 0x202734 } },
  { id: 'paint:bay-blue', name: 'Bay Blue', spec: { base: 0x168bdf, finish: 'metallic', accent: 0xe8edf4 } },
  { id: 'paint:pearl-white', name: 'Pearl White', spec: { base: 0xece7da, finish: 'pearl', accent: 0x162235 } },
  { id: 'paint:graphite', name: 'Graphite', spec: { base: 0x414856, finish: 'matte', accent: 0xf55a25 } },
  { id: 'paint:cherry', name: 'Cherry', spec: { base: 0xb81c3c, finish: 'metallic', accent: 0x171d29 } },
  { id: 'paint:mint', name: 'Mint', spec: { base: 0x69dba6, finish: 'gloss', accent: 0x172d32 } },
  { id: 'paint:midnight', name: 'Midnight', spec: { base: 0x202d62, finish: 'pearl', accent: 0xb9c9da, flop: 0x2a6cff } },
  { id: 'paint:lemon', name: 'Lemon', spec: { base: 0xffce31, finish: 'gloss', accent: 0x242735 } },
  { id: 'paint:violet', name: 'Violet', spec: { base: 0x853ce5, finish: 'pearl', accent: 0xdddcea, flop: 0x00d8ff } },
  { id: 'paint:ice', name: 'Ice', spec: { base: 0x91c8db, finish: 'metallic', accent: 0x243440 } },
  { id: 'paint:sand', name: 'Sand', spec: { base: 0xb99a70, finish: 'matte', accent: 0x272b30 } },
  { id: 'paint:rose', name: 'Rose', spec: { base: 0xe87d9e, finish: 'matte', accent: 0x542638 } },
  { id: 'paint:skyline-silver', name: 'Bayside Silver', spec: { base: 0xc6d0dc, finish: 'metallic', accent: 0x1668ff } },
  { id: 'paint:candy-red', name: 'Candy Crimson', spec: { base: 0xd41838, finish: 'pearl', accent: 0x161a24, flop: 0xff8a1c } },
  { id: 'paint:gold-rush', name: 'Tuner Gold', spec: { base: 0xdba428, finish: 'metallic', accent: 0x1c202a } },
  { id: 'paint:midnight-teal', name: 'Heat Teal', spec: { base: 0x0c7c8e, finish: 'pearl', accent: 0xff246a, flop: 0xff246a } },
  { id: 'paint:obsidian', name: 'Obsidian Black', spec: { base: 0x11151d, finish: 'gloss', accent: 0x00e5ff } },
  { id: 'paint:midnight-purple', name: 'Midnight Purple', spec: { base: 0x3a1468, finish: 'chameleon', accent: 0x00e5ff, flop: 0x0c9cb8 } },
  { id: 'paint:bayside-blue', name: 'Bayside Blue', spec: { base: 0x0c4de6, finish: 'metallic', accent: 0xeef4ff, flop: 0x38b6ff } },
  { id: 'paint:signal-lime', name: 'Signal Lime', spec: { base: 0x66e81c, finish: 'gloss', accent: 0x161b24 } },
  { id: 'paint:deep-emerald', name: 'Emerald Night', spec: { base: 0x0c6b4e, finish: 'pearl', accent: 0xdba428, flop: 0x1ee8a8 } },
  { id: 'paint:copper-bronze', name: 'Copper Blaze', spec: { base: 0xb85622, finish: 'metallic', accent: 0x181c24, flop: 0xffa64d } },
  { id: 'paint:hyper-magenta', name: 'Neon Magenta', spec: { base: 0xe61c72, finish: 'pearl', accent: 0x00e5ff, flop: 0x7b2cff } },
  { id: 'paint:liquid-titanium', name: 'Liquid Titanium', spec: { base: 0x9aa6b4, finish: 'chrome', accent: 0xff246a } },
];

export interface PaintFinishOption { id: string; name: string; finish?: PaintFinish }
export const PAINT_FINISHES: PaintFinishOption[] = [
  { id: 'finish:stock', name: 'Stock' },
  { id: 'finish:gloss', name: 'Gloss', finish: 'gloss' },
  { id: 'finish:metallic', name: 'Metallic Flake', finish: 'metallic' },
  { id: 'finish:satin', name: 'Satin', finish: 'satin' },
  { id: 'finish:matte', name: 'Matte', finish: 'matte' },
  { id: 'finish:pearl', name: 'Pearl', finish: 'pearl' },
  { id: 'finish:chameleon', name: 'Color-Shift', finish: 'chameleon' },
  { id: 'finish:chrome', name: 'Liquid Chrome', finish: 'chrome' },
];

export interface LiveryAccentOption { id: string; name: string; color?: number }
export const LIVERY_ACCENTS: LiveryAccentOption[] = [
  { id: 'accent:stock', name: 'Auto' },
  { id: 'accent:cyan', name: 'Electric Cyan', color: 0x00e5ff },
  { id: 'accent:magenta', name: 'Neon Magenta', color: 0xff246a },
  { id: 'accent:cobalt', name: 'Cobalt Blue', color: 0x1668ff },
  { id: 'accent:white', name: 'Racing White', color: 0xf2f6fb },
  { id: 'accent:gold', name: 'Tuner Gold', color: 0xffbe2e },
  { id: 'accent:lime', name: 'Signal Lime', color: 0x68ff2e },
  { id: 'accent:crimson', name: 'Crimson', color: 0xe81e42 },
  { id: 'accent:carbon', name: 'Shadow', color: 0x1c212c },
  { id: 'accent:chrome', name: 'Silver Chrome', color: 0xd8e2ec },
];

export type RimStyle = 'five-spoke' | 'te37' | 'deep-dish' | 'turbine' | 'mesh' | 'cyber-disc';
export interface WheelOption { id: string; name: string; rim?: RimStyle }
export const WHEELS: WheelOption[] = [
  { id: 'wheel:stock', name: 'Stock' },
  { id: 'wheel:te37', name: '6-Spoke TE37', rim: 'te37' },
  { id: 'wheel:dish', name: 'Deep Dish', rim: 'deep-dish' },
  { id: 'wheel:turbine', name: 'Aero Turbine', rim: 'turbine' },
  { id: 'wheel:mesh', name: '10-Spoke Mesh', rim: 'mesh' },
  { id: 'wheel:cyber', name: '2045 Aero Disc', rim: 'cyber-disc' },
];

export interface RimFinishOption {
  id: string;
  name: string;
  color?: number;
  roughness?: number;
  lipColor?: number;
  lipRoughness?: number;
}
export const RIM_FINISHES: RimFinishOption[] = [
  { id: 'rim:stock', name: 'Stock' },
  { id: 'rim:gunmetal', name: 'Gunmetal', color: 0x7e8896, roughness: 0.24 },
  { id: 'rim:bronze', name: 'Bronze', color: 0xa6804b, roughness: 0.26 },
  { id: 'rim:chrome', name: 'Chrome', color: 0xdce3eb, roughness: 0.1 },
  { id: 'rim:gold', name: 'Gold', color: 0xd4a842, roughness: 0.22 },
  { id: 'rim:white', name: 'White', color: 0xe8eaee, roughness: 0.28 },
  { id: 'rim:matte-black', name: 'Matte Black', color: 0x1c2028, roughness: 0.62 },
  { id: 'rim:bronze-lip', name: 'Bronze / Polish Lip', color: 0x9c723c, roughness: 0.26, lipColor: 0xe2e8f0, lipRoughness: 0.1 },
  { id: 'rim:black-lip', name: 'Black / Chrome Lip', color: 0x161a22, roughness: 0.48, lipColor: 0xe6edf5, lipRoughness: 0.09 },
  { id: 'rim:gunmetal-lip', name: 'Gunmetal / Polish Lip', color: 0x525d6c, roughness: 0.24, lipColor: 0xe4ebf2, lipRoughness: 0.1 },
  { id: 'rim:gold-lip', name: 'Gold / Chrome Lip', color: 0xd4a234, roughness: 0.22, lipColor: 0xebf0f6, lipRoughness: 0.1 },
  { id: 'rim:anodized-cyan', name: 'Anodized Cyan', color: 0x0d7a9c, roughness: 0.2, lipColor: 0x00e5ff, lipRoughness: 0.12 },
];

export type TyreWallStyle = 'stock' | 'tread7' | 'whitewall' | 'neon-cyan' | 'neon-magenta';
export interface TyreWallOption { id: string; name: string; style: TyreWallStyle }
export const TYRE_WALLS: TyreWallOption[] = [
  { id: 'tyre:stock', name: 'Clean', style: 'stock' },
  { id: 'tyre:tread7', name: 'Tread 7 Slick', style: 'tread7' },
  { id: 'tyre:whitewall', name: 'Street Stripe', style: 'whitewall' },
  { id: 'tyre:neon-cyan', name: '2045 Cyan Ring', style: 'neon-cyan' },
  { id: 'tyre:neon-magenta', name: '2045 Magenta Ring', style: 'neon-magenta' },
];

export interface CaliperOption { id: string; name: string; color?: number }
export const CALIPERS: CaliperOption[] = [
  { id: 'caliper:stock', name: 'Stock' },
  { id: 'caliper:red', name: 'Red', color: 0xd92638 },
  { id: 'caliper:gold', name: 'Gold', color: 0xd99b26 },
  { id: 'caliper:cyan', name: 'Cyan', color: 0x00d8f5 },
  { id: 'caliper:magenta', name: 'Magenta', color: 0xff246a },
  { id: 'caliper:yellow', name: 'Yellow', color: 0xf2d129 },
  { id: 'caliper:lime', name: 'Signal Lime', color: 0x66ff28 },
];

export interface StanceOption { id: string; name: string; drop: number; camberAdd: number }
export const STANCES: StanceOption[] = [
  { id: 'stance:stock', name: 'Stock', drop: 0, camberAdd: 0 },
  { id: 'stance:lowered', name: 'Lowered', drop: -0.032, camberAdd: 0.015 },
  { id: 'stance:slammed', name: 'Slammed', drop: -0.055, camberAdd: 0.045 },
  { id: 'stance:track', name: 'Track', drop: -0.025, camberAdd: 0.032 },
];

export type LiveryPattern = CrewDefinition['id'] | 'clean' | 'stripes' | 'kanjo' | 'carbon-hood'
  | 'skyline-twin' | 'heat-split' | 'cyber-circuit' | 'midnight-sweep'
  | 'akiba-drift' | 'two-tone' | 'full-carbon';
export interface LiveryOption { id: string; name: string; pattern: LiveryPattern }
export const LIVERIES: LiveryOption[] = [
  { id: 'livery:clean', name: 'Clean', pattern: 'clean' },
  { id: 'livery:stripes', name: 'Twin Stripes', pattern: 'stripes' },
  { id: 'livery:kanjo', name: 'Kanjo Slash', pattern: 'kanjo' },
  { id: 'livery:skyline-twin', name: 'Bay Twin', pattern: 'skyline-twin' },
  { id: 'livery:heat-split', name: 'Palm Split', pattern: 'heat-split' },
  { id: 'livery:cyber-circuit', name: '2045 Circuit', pattern: 'cyber-circuit' },
  { id: 'livery:midnight-sweep', name: 'Midnight Sweep', pattern: 'midnight-sweep' },
  { id: 'livery:akiba-drift', name: 'Akiba Shard', pattern: 'akiba-drift' },
  { id: 'livery:two-tone', name: 'JDM Two-Tone', pattern: 'two-tone' },
  { id: 'livery:full-carbon', name: 'Exposed Carbon', pattern: 'full-carbon' },
  ...CREWS.map(c => ({ id: 'livery:'+c.id, name:c.name, pattern:c.id })),
  { id: 'livery:carbon-hood', name: 'Carbon Hood', pattern: 'carbon-hood' },
];

export type BodyKitStyle = 'stock' | 'street' | 'widebody' | 'cyber';
export interface BodyKitOption { id: string; name: string; style: BodyKitStyle }
export const BODY_KITS: BodyKitOption[] = [
  { id: 'kit:stock', name: 'Stock', style: 'stock' },
  { id: 'kit:street', name: 'Street Aero', style: 'street' },
  { id: 'kit:widebody', name: 'Widebody', style: 'widebody' },
  { id: 'kit:cyber', name: '2045 Cyber', style: 'cyber' },
];

export type WingStyle = 'stock' | 'ducktail' | 'gt' | 'none';
export interface WingOption { id: string; name: string; style: WingStyle }
export const WINGS: WingOption[] = [
  { id: 'wing:stock', name: 'Stock', style: 'stock' },
  { id: 'wing:ducktail', name: 'Ducktail', style: 'ducktail' },
  { id: 'wing:gt', name: 'GT Wing', style: 'gt' },
  { id: 'wing:none', name: 'Wingless', style: 'none' },
];

export interface HeadlightOption { id: string; name: string; color: number }
export const HEADLIGHTS: HeadlightOption[] = [
  { id: 'head:xenon', name: 'Xenon White', color: 0xf2f8ff },
  { id: 'head:yellow', name: 'JDM Yellow', color: 0xffd23f },
  { id: 'head:ice', name: 'Ice Blue', color: 0x8ce8ff },
  { id: 'head:cyan', name: 'Electric Cyan', color: 0x00e5ff },
  { id: 'head:violet', name: 'Ultraviolet', color: 0xb066ff },
];

export interface UnderglowOption { id: string; name: string; color: number | null; boost: number }
export const UNDERGLOWS: UnderglowOption[] = [
  { id: 'glow:stock', name: 'Subtle', color: null, boost: 1.65 },
  { id: 'glow:blue', name: 'Cobalt Blue', color: 0x1478ff, boost: 4.5 },
  { id: 'glow:cyan', name: 'Electric Cyan', color: 0x00e5ff, boost: 4.5 },
  { id: 'glow:magenta', name: 'Neon Magenta', color: 0xff246a, boost: 4.5 },
  { id: 'glow:purple', name: 'Ultraviolet', color: 0x9c28ff, boost: 4.5 },
  { id: 'glow:lime', name: 'Acid Lime', color: 0x38ff4a, boost: 4.3 },
  { id: 'glow:amber', name: 'Street Amber', color: 0xff7a14, boost: 4.3 },
  { id: 'glow:yellow', name: 'Signal Yellow', color: 0xffda28, boost: 4.2 },
  { id: 'glow:white', name: 'Ice White', color: 0xeaf6ff, boost: 4.0 },
  { id: 'glow:off', name: 'Off', color: 0x000000, boost: 0 },
];

export type UpgradeTier = 0 | 1 | 2 | 3;
export interface UpgradeOption { id: string; name: string; tier: UpgradeTier }
function tiers(prefix: string): UpgradeOption[] {
  return [
    { id: `${prefix}:stock`, name: 'Stock', tier: 0 },
    { id: `${prefix}:street`, name: 'Street', tier: 1 },
    { id: `${prefix}:pro`, name: 'Pro', tier: 2 },
    { id: `${prefix}:radical`, name: 'Radical', tier: 3 },
  ];
}
export const ENGINE_TIERS: UpgradeOption[] = tiers('engine');
export const TURBO_TIERS: UpgradeOption[] = tiers('turbo');
export const TYRE_TIERS: UpgradeOption[] = tiers('tyres');
export const DRIFT_TIERS: UpgradeOption[] = tiers('drift');
/** Single source of truth for performance tune slot keys (order matches the Garage tune cards). */
export const TUNE_SLOTS = ['engine', 'turbo', 'tyres', 'drift'] as const;
export type TuneSlot = (typeof TUNE_SLOTS)[number];
export function isTuneSlot(slotKey: string): boolean {
  return (TUNE_SLOTS as readonly string[]).includes(slotKey);
}

export interface CarMods {
  rim?: RimStyle;
  rimColor?: number;
  rimRoughness?: number;
  rimLipColor?: number;
  rimLipRoughness?: number;
  tyreWall?: TyreWallStyle;
  caliperColor?: number;
  stanceDrop: number;
  camberAdd: number;
  livery: LiveryPattern;
  liveryAccent?: number;
  crewNumber?: string;
  bodyKit?: BodyKitStyle;
  wing: WingStyle;
  headlightColor: number;
  underglowColor: number | null;
  underglowBoost: number;
}

export interface CarLoadout { carId: string; slots: Record<string, string> }
interface SlotOption { id: string }
interface CustomSlot { options: readonly SlotOption[]; default: string }
export const CUSTOM_SLOTS: Record<string, CustomSlot> = {
  paint: { options: PAINTS, default: 'paint:sunset-orange' },
  finish: { options: PAINT_FINISHES, default: 'finish:stock' },
  wheels: { options: WHEELS, default: 'wheel:stock' },
  rimFinish: { options: RIM_FINISHES, default: 'rim:stock' },
  tyreWall: { options: TYRE_WALLS, default: 'tyre:stock' },
  caliper: { options: CALIPERS, default: 'caliper:stock' },
  stance: { options: STANCES, default: 'stance:stock' },
  livery: { options: LIVERIES, default: 'livery:clean' },
  liveryAccent: { options: LIVERY_ACCENTS, default: 'accent:stock' },
  bodyKit: { options: BODY_KITS, default: 'kit:stock' },
  wing: { options: WINGS, default: 'wing:stock' },
  headlights: { options: HEADLIGHTS, default: 'head:xenon' },
  underglow: { options: UNDERGLOWS, default: 'glow:stock' },
  engine: { options: ENGINE_TIERS, default: 'engine:stock' },
  turbo: { options: TURBO_TIERS, default: 'turbo:stock' },
  tyres: { options: TYRE_TIERS, default: 'tyres:stock' },
  drift: { options: DRIFT_TIERS, default: 'drift:stock' },
};

/** Returns a fresh map populated with every registered slot's default id. */
export function defaultSlots(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, slot] of Object.entries(CUSTOM_SLOTS)) out[key] = slot.default;
  return out;
}

/**
 * Boosted top speed (`maxSpeed × speedMult`) that Engine and Turbo upgrades approach but never reach, m/s.
 * A car holding speed over the unflagged shutoRamp crest on Shinkai Bay launches from about 105.75 m/s,
 * below the validator's 109.54 m/s estimate, so this leaves about 2.7 m/s of margin. At 120 Hz,
 * 103 m/s moves 0.86 m a step, inside `CAR_CCD_PREDICTION` (1 m).
 */
export const UPGRADE_BOOST_CEILING = 103;
/** Upgraded boosted tops pass through unchanged up to this knee, then ease toward the ceiling (m/s). */
export const UPGRADE_BOOST_KNEE = 95;
/** Nitro always keeps at least this much headroom over the upgraded no-boost cap. */
const MIN_BOOST_MULT = 1.1;

/** Diminishing returns above the knee; never below the stock boosted top, never at the ceiling. */
export function boundedBoostTop(raw: number, stock: number): number {
  const span = UPGRADE_BOOST_CEILING - UPGRADE_BOOST_KNEE;
  const eased = raw <= UPGRADE_BOOST_KNEE ? raw : UPGRADE_BOOST_KNEE + span * (1 - Math.exp(-(raw - UPGRADE_BOOST_KNEE) / span));
  return Math.max(stock, eased);
}

const ENGINE_SPEED = [1, 1.04, 1.08, 1.12] as const;
const ENGINE_ACCEL = [1, 1.06, 1.12, 1.19] as const;
const TURBO_ACCEL = [1, 1.1, 1.22, 1.35] as const;
const TURBO_SPEED_ADD = [0, 0.03, 0.06, 0.1] as const;
const TURBO_DRAIN = [1, 0.94, 0.87, 0.8] as const;
const TYRE_GRIP = [1, 1.08, 1.16, 1.24] as const;
const TYRE_BRAKE = [1, 1.08, 1.16, 1.25] as const;
const TYRE_STEER_HIGH = [1, 1.04, 1.08, 1.12] as const;
const DRIFT_SLIP_ADD = [0, 0.03, 0.06, 0.09] as const;
const DRIFT_HB_GRIP = [1, 0.9, 0.8, 0.72] as const;
const DRIFT_STEER_ADD = [0, 0.06, 0.12, 0.18] as const;
const DRIFT_SCRUB = [1, 0.88, 0.76, 0.65] as const;

/**
 * Pure Node-safe performance upgrade resolver.
 * When all four performance slots are stock, returns an exact bit-identical copy of `car.stats`.
 */
export function resolveCarStats(car: CarDef, slots: Record<string, string>): CarStats {
  const e = ENGINE_TIERS.find(t => t.id === slots.engine)?.tier ?? 0;
  const tb = TURBO_TIERS.find(t => t.id === slots.turbo)?.tier ?? 0;
  const ty = TYRE_TIERS.find(t => t.id === slots.tyres)?.tier ?? 0;
  const dr = DRIFT_TIERS.find(t => t.id === slots.drift)?.tier ?? 0;
  const s = { ...car.stats };
  if (e === 0 && tb === 0 && ty === 0 && dr === 0) return s;
  if (e > 0) {
    s.maxSpeed *= ENGINE_SPEED[e];
    s.accel *= ENGINE_ACCEL[e];
  }
  if (tb > 0) {
    s.extraAccel *= TURBO_ACCEL[tb];
    s.speedMult += TURBO_SPEED_ADD[tb];
    s.drainRate *= TURBO_DRAIN[tb];
  }
  if (e > 0 || tb > 0) {
    // Engine keeps its no-boost cap gain; the boosted cap eases toward UPGRADE_BOOST_CEILING.
    const top = boundedBoostTop(s.maxSpeed * s.speedMult, car.stats.maxSpeed * car.stats.speedMult);
    s.maxSpeed = Math.min(s.maxSpeed, top / MIN_BOOST_MULT);
    s.speedMult = top / s.maxSpeed;
  }
  if (ty > 0) {
    s.grip *= TYRE_GRIP[ty];
    s.brake *= TYRE_BRAKE[ty];
    s.steerRateHigh *= TYRE_STEER_HIGH[ty];
  }
  if (dr > 0) {
    s.maxSlip += DRIFT_SLIP_ADD[dr];
    s.handbrakeGrip *= DRIFT_HB_GRIP[dr];
    s.driftSteerBoost += DRIFT_STEER_ADD[dr];
    s.slideScrub *= DRIFT_SCRUB[dr];
  }
  return s;
}

function complementaryFlop(base: number): number {
  const r = (base >> 16) & 255;
  const g = (base >> 8) & 255;
  const b = base & 255;
  return r > b + 35 ? 0x00d8ff : g > r + 35 ? 0x7b2cff : 0xff246a;
}

/** Resolve every registered slot independently; future/unknown saved ids are harmless. */
export function resolveLoadout(loadout: CarLoadout) {
  const slots: Record<string, string> = {};
  for (const [key, slot] of Object.entries(CUSTOM_SLOTS)) {
    slots[key] = slot.options.find(o => o.id === loadout.slots[key])?.id ?? slot.default;
  }
  const car = getCar(loadout.carId);
  const basePaint = PAINTS.find(p => p.id === slots.paint) ?? PAINTS[0];
  const paintFinish = PAINT_FINISHES.find(f => f.id === slots.finish) ?? PAINT_FINISHES[0];
  const paint: PaintSpec = { ...basePaint.spec };
  if (paintFinish.finish) {
    paint.finish = paintFinish.finish;
    if (paintFinish.finish === 'chameleon' && paint.flop === undefined) {
      paint.flop = complementaryFlop(paint.base);
    }
  }
  const wheels = WHEELS.find(w => w.id === slots.wheels) ?? WHEELS[0];
  const rimFinish = RIM_FINISHES.find(f => f.id === slots.rimFinish) ?? RIM_FINISHES[0];
  const tyreWall = TYRE_WALLS.find(t => t.id === slots.tyreWall) ?? TYRE_WALLS[0];
  const caliper = CALIPERS.find(c => c.id === slots.caliper) ?? CALIPERS[0];
  const stance = STANCES.find(st => st.id === slots.stance) ?? STANCES[0];
  const livery = LIVERIES.find(l => l.id === slots.livery) ?? LIVERIES[0];
  const liveryAccent = LIVERY_ACCENTS.find(a => a.id === slots.liveryAccent) ?? LIVERY_ACCENTS[0];
  const bodyKit = BODY_KITS.find(k => k.id === slots.bodyKit) ?? BODY_KITS[0];
  const wing = WINGS.find(w => w.id === slots.wing) ?? WINGS[0];
  const headlights = HEADLIGHTS.find(h => h.id === slots.headlights) ?? HEADLIGHTS[0];
  const underglow = UNDERGLOWS.find(u => u.id === slots.underglow) ?? UNDERGLOWS[0];
  const mods: CarMods = {
    ...(wheels.rim ? { rim: wheels.rim } : {}),
    ...(rimFinish.color !== undefined ? { rimColor: rimFinish.color } : {}),
    ...(rimFinish.roughness !== undefined ? { rimRoughness: rimFinish.roughness } : {}),
    ...(rimFinish.lipColor !== undefined ? { rimLipColor: rimFinish.lipColor } : {}),
    ...(rimFinish.lipRoughness !== undefined ? { rimLipRoughness: rimFinish.lipRoughness } : {}),
    ...(tyreWall.style !== 'stock' ? { tyreWall: tyreWall.style } : {}),
    ...(caliper.color !== undefined ? { caliperColor: caliper.color } : {}),
    stanceDrop: stance.drop,
    camberAdd: stance.camberAdd,
    livery: livery.pattern,
    ...(liveryAccent.color !== undefined ? { liveryAccent: liveryAccent.color } : {}),
    ...(bodyKit.style !== 'stock' ? { bodyKit: bodyKit.style } : {}),
    wing: wing.style,
    headlightColor: headlights.color,
    underglowColor: underglow.color,
    underglowBoost: underglow.boost,
  };
  return { car, slots, paint, mods, stats: resolveCarStats(car, slots) };
}
