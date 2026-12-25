import type { RaceDifficulty } from '../ai/aiConfig';
import { getCar, ROSTER } from '../car/cars';
import type { GameBus } from '../game/events';
import type { RaceSetup } from '../game/raceSetup';
import type { RaceResult } from '../game/systems/race';
import type { CarEntity, World } from '../game/world';
import type { LookPresetId } from '../render/lookPresets';

export const STARTING_CASH = 500;
export const STARTER_CARS = ['shinkai-rs'] as const;
export const STARTER_PARTS = [
  'paint:sunset-orange',
  'paint:bay-blue',
  'paint:pearl-white',
  'finish:stock',
  'wheel:stock',
  'rim:stock',
  'tyre:stock',
  'caliper:stock',
  'stance:stock',
  'livery:clean', 'livery:skyline-twin',
  'accent:stock',
  'kit:stock',
  'wing:stock',
  'head:xenon',
  'glow:stock',
  'glow:off',
] as const;

/**
 * Ace spoils that used to be free starter parts. They are `aceOnly` now (earned by beating their Ace), but every
 * pre-v3 save already owned them, so loading a v1/v2 save grandfathers them back in.
 */
export const LEGACY_STARTER_ACE_PARTS = [
  'livery:apex', 'livery:redshift', 'livery:pixel', 'livery:kurogane', 'livery:wangan', 'livery:voltage',
  'glow:blue',
] as const;

export const STARTER_TUNES = ['engine:stock', 'turbo:stock', 'tyres:stock', 'drift:stock'] as const;

export const TUNE_SLOTS = new Set(['engine', 'turbo', 'tyres', 'drift']);
export function isTuneSlot(slotKey: string): boolean {
  return TUNE_SLOTS.has(slotKey);
}

export const CAR_PRICES: Record<string, number> = Object.fromEntries(
  ROSTER.map(id => [id, getCar(id).price]),
);

export const PART_PRICES: Record<string, number> = {
  // Paints
  'paint:sunset-orange': 0,
  'paint:bay-blue': 0,
  'paint:pearl-white': 0,
  'paint:graphite': 900,
  'paint:mint': 900,
  'paint:lemon': 900,
  'paint:sand': 900,
  'paint:rose': 900,
  'paint:cherry': 1400,
  'paint:midnight': 1400,
  'paint:violet': 1400,
  'paint:ice': 0,
  'paint:skyline-silver': 1200,
  'paint:candy-red': 1600,
  'paint:gold-rush': 1600,
  'paint:midnight-teal': 1600,
  'paint:obsidian': 1400,
  'paint:midnight-purple': 2600,
  'paint:bayside-blue': 1800,
  'paint:signal-lime': 1200,
  'paint:deep-emerald': 1800,
  'paint:copper-bronze': 1600,
  'paint:hyper-magenta': 2200,
  'paint:liquid-titanium': 3200,
  // Paint Finishes
  'finish:stock': 0,
  'finish:gloss': 600,
  'finish:metallic': 900,
  'finish:satin': 1100,
  'finish:matte': 1100,
  'finish:pearl': 1500,
  'finish:chameleon': 2800,
  'finish:chrome': 3400,
  // Wheels
  'wheel:stock': 0,
  'wheel:te37': 1800,
  'wheel:dish': 2400,
  'wheel:turbine': 3200,
  'wheel:mesh': 2800,
  'wheel:cyber': 3600,
  // Rim finishes
  'rim:stock': 0,
  'rim:gunmetal': 700,
  'rim:white': 700,
  'rim:matte-black': 700,
  'rim:bronze': 1100,
  'rim:gold': 1100,
  'rim:chrome': 1100,
  'rim:bronze-lip': 1500,
  'rim:black-lip': 1500,
  'rim:gunmetal-lip': 1500,
  'rim:gold-lip': 1700,
  'rim:anodized-cyan': 1900,
  // Tyre Wall
  'tyre:stock': 0,
  'tyre:tread7': 800,
  'tyre:whitewall': 900,
  'tyre:neon-cyan': 1600,
  'tyre:neon-magenta': 1600,
  // Calipers
  'caliper:stock': 0,
  'caliper:red': 500,
  'caliper:gold': 500,
  'caliper:cyan': 500,
  'caliper:magenta': 500,
  'caliper:yellow': 500,
  'caliper:lime': 650,
  // Stance
  'stance:stock': 0,
  'stance:lowered': 1200,
  'stance:track': 1800,
  'stance:slammed': 2400,
  // Liveries
  'livery:clean': 0,
  'livery:apex': 0, 'livery:redshift': 0, 'livery:pixel': 0,
  'livery:kurogane': 0, 'livery:wangan': 0, 'livery:voltage': 0,
  'livery:skyline-twin': 0,
  'livery:stripes': 1600,
  'livery:carbon-hood': 2200,
  'livery:midnight-sweep': 2400,
  'livery:heat-split': 2600,
  'livery:cyber-circuit': 3000,
  'livery:kanjo': 3500,
  'livery:akiba-drift': 3200,
  'livery:two-tone': 2400,
  'livery:full-carbon': 3800,
  // Livery Accent
  'accent:stock': 0,
  'accent:cyan': 600,
  'accent:magenta': 600,
  'accent:cobalt': 600,
  'accent:white': 500,
  'accent:gold': 700,
  'accent:lime': 700,
  'accent:crimson': 600,
  'accent:carbon': 500,
  'accent:chrome': 900,
  // Body Kits
  'kit:stock': 0,
  'kit:street': 2200,
  'kit:widebody': 3600,
  'kit:cyber': 4200,
  // Wings
  'wing:stock': 0,
  'wing:none': 750,
  'wing:ducktail': 2000,
  'wing:gt': 3800,
  // Headlights
  'head:xenon': 0,
  'head:yellow': 750,
  'head:ice': 750,
  'head:cyan': 950,
  'head:violet': 950,
  // Underglow
  'glow:stock': 0,
  'glow:blue': 0,
  'glow:off': 0,
  'glow:white': 2200,
  'glow:yellow': 2200,
  'glow:lime': 2800,
  'glow:amber': 2800,
  'glow:cyan': 3000,
  'glow:magenta': 3000,
  'glow:purple': 3000,
};

const TUNE_TIER_PRICES: Record<string, number> = {
  stock: 0,
  street: 2500,
  pro: 6500,
  radical: 14000,
};

export function carPrice(carId: string): number {
  return CAR_PRICES[carId] ?? 0;
}

export function itemPrice(slotKey: string, id: string): number {
  if (isTuneSlot(slotKey)) {
    const suffix = id.split(':')[1] ?? '';
    return TUNE_TIER_PRICES[suffix] ?? 0;
  }
  return PART_PRICES[id] ?? 0;
}

export function formatCash(amount: number): string {
  return '$' + Math.round(amount).toLocaleString('en-US');
}

export function formatSignedCash(amount: number): string {
  return '+$' + Math.round(amount).toLocaleString('en-US');
}

export interface RiskTag {
  label: string;
  detail: string;
  delta: number;
}

export interface RiskBreakdown {
  multiplier: number;
  tags: RiskTag[];
}

export function computeRisk(opts: {
  difficulty: RaceDifficulty;
  look?: LookPresetId;
  rivals: number;
}): RiskBreakdown {
  let mult = 1.0;
  const tags: RiskTag[] = [];

  if (opts.difficulty === 'easy') {
    mult -= 0.3;
    tags.push({ label: 'Difficulty', detail: 'Easy', delta: -0.3 });
  } else if (opts.difficulty === 'hard') {
    mult += 0.5;
    tags.push({ label: 'Difficulty', detail: 'Hard', delta: 0.5 });
  }

  if (opts.look === 'goldenHour') {
    mult += 0.05;
    tags.push({ label: 'Time', detail: 'Golden Hour', delta: 0.05 });
  } else if (opts.look === 'dusk') {
    mult += 0.1;
    tags.push({ label: 'Time', detail: 'Dusk', delta: 0.1 });
  } else if (opts.look === 'night') {
    mult += 0.15;
    tags.push({ label: 'Time', detail: 'Night', delta: 0.15 });
  }

  if (opts.rivals === 0) {
    mult -= 0.4;
    tags.push({ label: 'Grid', detail: 'Solo', delta: -0.4 });
  } else if (opts.rivals <= 2) {
    mult -= 0.15;
    tags.push({ label: 'Grid', detail: 'Small Grid', delta: -0.15 });
  } else if (opts.rivals >= 5) {
    mult += 0.1;
    tags.push({ label: 'Grid', detail: 'Full Grid', delta: 0.1 });
  }

  const multiplier = Math.round(Math.max(0.5, mult) * 100) / 100;
  return { multiplier, tags };
}

export function lapPurseScale(laps: number): number {
  return 0.55 + 0.15 * Math.max(1, Math.min(laps, 10));
}

export function riskDeltaForOption(key: 'difficulty' | 'look' | 'rivals', value: string | number): number {
  if (key === 'difficulty') {
    return value === 'easy' ? -0.3 : value === 'hard' ? 0.5 : 0;
  }
  if (key === 'look') {
    return value === 'goldenHour' ? 0.05 : value === 'dusk' ? 0.1 : value === 'night' ? 0.15 : 0;
  }
  const n = Number(value);
  if (n === 0) return -0.4;
  if (n <= 2) return -0.15;
  if (n >= 5) return 0.1;
  return 0;
}

export function estimatePodiumPurses(opts: {
  laps: number;
  difficulty: RaceDifficulty;
  look?: LookPresetId;
  rivals: number;
}): { first: number; second: number; third: number; lapScale: number; multiplier: number } {
  const lapScale = lapPurseScale(opts.laps);
  const { multiplier } = computeRisk(opts);
  const scalePurse = (rawBase: number) => {
    const basePurse = Math.round((rawBase * lapScale) / 50) * 50;
    return Math.round((basePurse * multiplier) / 10) * 10;
  };
  if (opts.rivals === 0) {
    return { first: scalePurse(250), second: 0, third: 0, lapScale, multiplier };
  }
  return {
    first: scalePurse(POSITION_PURSES[0]),
    second: scalePurse(POSITION_PURSES[1]),
    third: scalePurse(POSITION_PURSES[2]),
    lapScale,
    multiplier,
  };
}

export function estimateRaceDurationSec(trackLengthMeters: number, laps: number, topSpeedMs: number): number {
  return Math.round((trackLengthMeters * Math.max(1, laps)) / Math.max(20, topSpeedMs * 0.68));
}

export function formatDurationApprox(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `~${mins}:${String(rem).padStart(2, '0')}`;
}

export function estimateFirstPlacePurse(opts: {
  laps: number;
  difficulty: RaceDifficulty;
  look?: LookPresetId;
  rivals: number;
}): number {
  return estimatePodiumPurses(opts).first;
}

export interface RaceTelemetrySnapshot {
  carNearMisses: number;
  wallNearMisses: number;
  driftSeconds: number;
  cleanLaps: number;
  totalHits: number;
}

/** Subscribes to fixed-step bus events for the player and resets cleanly on race restart. */
export function createRaceTelemetry(
  bus: GameBus,
  world: Pick<World, 'player' | 'time' | 'race' | 'resetHooks'>,
): { snapshot(): RaceTelemetrySnapshot; reset(): void } {
  let carNearMisses = 0;
  let wallNearMisses = 0;
  let driftSeconds = 0;
  let driftStartedAt: number | null = null;
  let lapDirty = false;
  let cleanLaps = 0;
  let totalHits = 0;
  let finished = false;

  const isActive = () => !finished && (!world.race || world.race.phase === 'racing');

  const closeDrift = (at: number) => {
    if (driftStartedAt !== null) {
      driftSeconds += Math.max(0, at - driftStartedAt);
      driftStartedAt = null;
    }
  };

  bus.on('nearMiss', ({ car, kind }) => {
    if (!isActive() || car !== world.player) return;
    if (kind === 'car') carNearMisses++;
    else wallNearMisses++;
  });

  bus.on('driftStart', ({ car }) => {
    if (!isActive() || car !== world.player || driftStartedAt !== null) return;
    driftStartedAt = world.time;
  });

  bus.on('driftEnd', ({ car }) => {
    if (car !== world.player) return;
    closeDrift(world.time);
  });

  bus.on('wallHit', ({ car, impact }) => {
    if (!isActive() || car !== world.player || impact < 2.5) return;
    lapDirty = true;
    totalHits++;
  });

  bus.on('carHit', ({ a, b, impulse }) => {
    if (!isActive() || (a !== world.player && b !== world.player) || impulse < 2.0) return;
    lapDirty = true;
    totalHits++;
  });

  bus.on('lapComplete', ({ car }) => {
    if (!isActive() || car !== world.player) return;
    if (!lapDirty) cleanLaps++;
    lapDirty = false;
  });

  bus.on('carFinished', ({ car }) => {
    if (car !== world.player) return;
    closeDrift(world.time);
    finished = true;
  });

  const reset = () => {
    carNearMisses = 0;
    wallNearMisses = 0;
    driftSeconds = 0;
    driftStartedAt = null;
    lapDirty = false;
    cleanLaps = 0;
    totalHits = 0;
    finished = false;
  };

  world.resetHooks.push(reset);

  const snapshot = (): RaceTelemetrySnapshot => {
    const open = driftStartedAt !== null ? Math.max(0, world.time - driftStartedAt) : 0;
    return {
      carNearMisses,
      wallNearMisses,
      driftSeconds: driftSeconds + open,
      cleanLaps,
      totalHits,
    };
  };

  return { snapshot, reset };
}

export interface PayoutLine {
  label: string;
  amount: number;
}

export interface RacePayout {
  position: number;
  basePurse: number;
  styleLines: PayoutLine[];
  subtotal: number;
  risk: RiskBreakdown;
  total: number;
  autopilot: boolean;
}

const POSITION_PURSES = [1100, 750, 500, 350, 250, 150] as const;

export function calculateRacePayout(
  setup: RaceSetup,
  order: readonly RaceResult[],
  player: CarEntity,
  telemetry: RaceTelemetrySnapshot,
): RacePayout {
  const rivals = setup.entrants.filter(e => e.driver !== 'player').length;
  const playerResult = order.find(r => r.car === player);
  const position = playerResult?.position ?? order.length;

  const rawBase = rivals > 0
    ? POSITION_PURSES[Math.min(Math.max(position, 1) - 1, POSITION_PURSES.length - 1)]
    : 250;
  const basePurse = Math.round((rawBase * lapPurseScale(setup.laps)) / 50) * 50;

  const styleLines: PayoutLine[] = [];
  if (rivals > 0) {
    const fastest = Math.min(...order.flatMap(r => r.lapTimes));
    const playerBest = Math.min(...(playerResult?.lapTimes ?? []));
    if (isFinite(fastest) && playerBest === fastest) {
      styleLines.push({ label: 'Fastest lap', amount: 150 });
    }
  }

  const nearMissCount = telemetry.carNearMisses + telemetry.wallNearMisses;
  const nearMissBonus = Math.min(500, telemetry.carNearMisses * 60 + telemetry.wallNearMisses * 25);
  if (nearMissBonus > 0) {
    styleLines.push({ label: `Near misses (×${nearMissCount})`, amount: nearMissBonus });
  }

  if (telemetry.driftSeconds >= 2) {
    const secs = Math.floor(telemetry.driftSeconds);
    const driftBonus = Math.min(350, secs * 15);
    if (driftBonus > 0) {
      styleLines.push({ label: `Drift bonus (${secs}s)`, amount: driftBonus });
    }
  }

  if (telemetry.cleanLaps > 0) {
    styleLines.push({ label: `Clean laps (×${telemetry.cleanLaps})`, amount: telemetry.cleanLaps * 120 });
  }

  const subtotal = basePurse + styleLines.reduce((sum, line) => sum + line.amount, 0);
  const risk = computeRisk({
    difficulty: setup.difficulty ?? 'normal',
    look: setup.look,
    rivals,
  });

  if (setup.autopilot) {
    return { position, basePurse, styleLines, subtotal, risk, total: 0, autopilot: true };
  }

  const total = Math.round((subtotal * risk.multiplier) / 10) * 10;
  return { position, basePurse, styleLines, subtotal, risk, total, autopilot: false };
}
