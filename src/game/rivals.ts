// Node-safe rival roster and deterministic field selection.
// Each rival has a callsign, crew (or independent), driving style, class cars, and custom visual loadout.
import type { DrivingStyleId } from '../ai/personality';
import type { CrewDefinition } from '../car/crews';
import { getTurf } from './turf';

export type CarClassId = 'street' | 'tuner' | 'super';

export interface RivalProfile {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly crewId?: CrewDefinition['id'];
  readonly number: string;
  readonly style: DrivingStyleId;
  readonly cars: Readonly<Record<CarClassId, string>>;
  readonly visualSlots: Readonly<Record<string, string>>;
}

export const RIVALS: readonly RivalProfile[] = [
  // --- APEX//01 (Shuto Velocity Division) ------------------------------------
  {
    id: 'ren',
    name: 'REN',
    title: 'Shuto Metronome',
    crewId: 'apex',
    number: '01',
    style: 'metronome',
    cars: { street: 'shinkai-rs', tuner: 'strada-evo', super: 'vector-s' },
    visualSlots: {
      paint: 'paint:pearl-white', finish: 'finish:pearl', livery: 'livery:apex',
      wheels: 'wheel:te37', rimFinish: 'rim:anodized-cyan', tyreWall: 'tyre:neon-cyan',
      caliper: 'caliper:cyan', stance: 'stance:track', bodyKit: 'kit:street',
      wing: 'wing:gt', headlights: 'head:ice', underglow: 'glow:cyan',
    },
  },
  {
    id: 'sora',
    name: 'SORA',
    title: 'Bay Apex Scalpel',
    crewId: 'apex',
    number: '07',
    style: 'surgeon',
    cars: { street: 'sora-spyder', tuner: 'ronin-rx', super: 'velune-45' },
    visualSlots: {
      paint: 'paint:ice', finish: 'finish:metallic', livery: 'livery:apex',
      wheels: 'wheel:turbine', rimFinish: 'rim:white', tyreWall: 'tyre:tread7',
      caliper: 'caliper:cyan', stance: 'stance:lowered', bodyKit: 'kit:cyber',
      wing: 'wing:ducktail', headlights: 'head:cyan', underglow: 'glow:cyan',
    },
  },
  {
    id: 'haru',
    name: 'HARU',
    title: 'Skyway Diver',
    crewId: 'apex',
    number: '01',
    style: 'late-braker',
    cars: { street: 'kanjo-r', tuner: 'koru-spec-v', super: 'solstice-lm' },
    visualSlots: {
      paint: 'paint:skyline-silver', finish: 'finish:metallic', livery: 'livery:apex',
      wheels: 'wheel:mesh', rimFinish: 'rim:gunmetal-lip', tyreWall: 'tyre:tread7',
      caliper: 'caliper:yellow', stance: 'stance:track', bodyKit: 'kit:street',
      wing: 'wing:gt', headlights: 'head:xenon', underglow: 'glow:white',
    },
  },

  // --- REDSHIFT (Kuroshio Motor Works) ---------------------------------------
  {
    id: 'mika',
    name: 'MIKA',
    title: 'Redline Breaker',
    crewId: 'redshift',
    number: '13',
    style: 'late-braker',
    cars: { street: 'kanjo-r', tuner: 'breaker-gt', super: 'solstice-lm' },
    visualSlots: {
      paint: 'paint:candy-red', finish: 'finish:pearl', livery: 'livery:redshift',
      wheels: 'wheel:te37', rimFinish: 'rim:bronze-lip', tyreWall: 'tyre:tread7',
      caliper: 'caliper:gold', stance: 'stance:track', bodyKit: 'kit:widebody',
      wing: 'wing:gt', headlights: 'head:yellow', underglow: 'glow:amber',
    },
  },
  {
    id: 'daichi',
    name: 'DAICHI',
    title: 'Sideways Freight',
    crewId: 'redshift',
    number: '86',
    style: 'showboat',
    cars: { street: 'kitsune', tuner: 'kurogane-tourer', super: 'sirocco' },
    visualSlots: {
      paint: 'paint:sunset-orange', finish: 'finish:gloss', livery: 'livery:redshift',
      wheels: 'wheel:dish', rimFinish: 'rim:black-lip', tyreWall: 'tyre:whitewall',
      caliper: 'caliper:red', stance: 'stance:slammed', bodyKit: 'kit:widebody',
      wing: 'wing:ducktail', headlights: 'head:yellow', underglow: 'glow:amber',
    },
  },
  {
    id: 'kenji',
    name: 'KENJI',
    title: 'Boost Hammer',
    crewId: 'redshift',
    number: '13',
    style: 'charger',
    cars: { street: 'bayside-280', tuner: 'koru-spec-v', super: 'helios-9' },
    visualSlots: {
      paint: 'paint:cherry', finish: 'finish:metallic', livery: 'livery:redshift',
      wheels: 'wheel:mesh', rimFinish: 'rim:gold-lip', tyreWall: 'tyre:tread7',
      caliper: 'caliper:red', stance: 'stance:lowered', bodyKit: 'kit:street',
      wing: 'wing:gt', headlights: 'head:xenon', underglow: 'glow:amber',
    },
  },

  // --- PIXEL RIOT (Akiba Digital Customs) ------------------------------------
  {
    id: 'yuzu',
    name: 'YUZU',
    title: 'Akiba Glitch',
    crewId: 'pixel',
    number: '404',
    style: 'showboat',
    cars: { street: 'kitsune', tuner: 'ronin-rx', super: 'sirocco' },
    visualSlots: {
      paint: 'paint:hyper-magenta', finish: 'finish:pearl', livery: 'livery:pixel',
      wheels: 'wheel:cyber', rimFinish: 'rim:anodized-cyan', tyreWall: 'tyre:neon-magenta',
      caliper: 'caliper:lime', stance: 'stance:slammed', bodyKit: 'kit:cyber',
      wing: 'wing:gt', headlights: 'head:violet', underglow: 'glow:magenta',
    },
  },
  {
    id: 'kai',
    name: 'KAI',
    title: 'Neon Switchback',
    crewId: 'pixel',
    number: '08',
    style: 'surgeon',
    cars: { street: 'sora-spyder', tuner: 'strada-evo', super: 'velune-45' },
    visualSlots: {
      paint: 'paint:violet', finish: 'finish:chameleon', livery: 'livery:pixel',
      wheels: 'wheel:turbine', rimFinish: 'rim:chrome', tyreWall: 'tyre:neon-cyan',
      caliper: 'caliper:magenta', stance: 'stance:track', bodyKit: 'kit:cyber',
      wing: 'wing:ducktail', headlights: 'head:cyan', underglow: 'glow:purple',
    },
  },
  {
    id: 'neo',
    name: 'NEO',
    title: 'Overclock 2045',
    crewId: 'pixel',
    number: '404',
    style: 'charger',
    cars: { street: 'shinkai-rs', tuner: 'breaker-gt', super: 'vector-s' },
    visualSlots: {
      paint: 'paint:midnight-teal', finish: 'finish:pearl', livery: 'livery:pixel',
      wheels: 'wheel:cyber', rimFinish: 'rim:matte-black', tyreWall: 'tyre:neon-magenta',
      caliper: 'caliper:cyan', stance: 'stance:lowered', bodyKit: 'kit:cyber',
      wing: 'wing:gt', headlights: 'head:violet', underglow: 'glow:magenta',
    },
  },

  // --- KUROGANE (Kurogane Touge Syndicate) -----------------------------------
  {
    id: 'takumi',
    name: 'TAKUMI',
    title: 'Ridge Ghost',
    crewId: 'kurogane',
    number: '24',
    style: 'surgeon',
    cars: { street: 'kitsune', tuner: 'ronin-rx', super: 'solstice-lm' },
    visualSlots: {
      paint: 'paint:graphite', finish: 'finish:satin', livery: 'livery:kurogane',
      wheels: 'wheel:te37', rimFinish: 'rim:bronze', tyreWall: 'tyre:tread7',
      caliper: 'caliper:gold', stance: 'stance:track', bodyKit: 'kit:street',
      wing: 'wing:ducktail', headlights: 'head:yellow', underglow: 'glow:yellow',
    },
  },
  {
    id: 'rei',
    name: 'REI',
    title: 'Canyon Clockwork',
    crewId: 'kurogane',
    number: '99',
    style: 'metronome',
    cars: { street: 'shinkai-rs', tuner: 'strada-evo', super: 'velune-45' },
    visualSlots: {
      paint: 'paint:obsidian', finish: 'finish:matte', livery: 'livery:kurogane',
      wheels: 'wheel:mesh', rimFinish: 'rim:gold', tyreWall: 'tyre:tread7',
      caliper: 'caliper:gold', stance: 'stance:track', bodyKit: 'kit:street',
      wing: 'wing:gt', headlights: 'head:yellow', underglow: 'glow:amber',
    },
  },
  {
    id: 'goro',
    name: 'GORO',
    title: 'Iron Hairpin',
    crewId: 'kurogane',
    number: '24',
    style: 'late-braker',
    cars: { street: 'bayside-280', tuner: 'kurogane-tourer', super: 'sirocco' },
    visualSlots: {
      paint: 'paint:copper-bronze', finish: 'finish:metallic', livery: 'livery:kurogane',
      wheels: 'wheel:dish', rimFinish: 'rim:gold-lip', tyreWall: 'tyre:whitewall',
      caliper: 'caliper:red', stance: 'stance:lowered', bodyKit: 'kit:widebody',
      wing: 'wing:ducktail', headlights: 'head:yellow', underglow: 'glow:amber',
    },
  },

  // --- WANGAN//X (Tatsumi Express Club) --------------------------------------
  {
    id: 'akira',
    name: 'AKIRA',
    title: 'Midnight Express',
    crewId: 'wangan',
    number: '300',
    style: 'charger',
    cars: { street: 'bayside-280', tuner: 'koru-spec-v', super: 'helios-9' },
    visualSlots: {
      paint: 'paint:bayside-blue', finish: 'finish:metallic', livery: 'livery:wangan',
      wheels: 'wheel:mesh', rimFinish: 'rim:chrome', tyreWall: 'tyre:tread7',
      caliper: 'caliper:cyan', stance: 'stance:lowered', bodyKit: 'kit:street',
      wing: 'wing:gt', headlights: 'head:ice', underglow: 'glow:blue',
    },
  },
  {
    id: 'nao',
    name: 'NAO',
    title: 'Tube Slipstream',
    crewId: 'wangan',
    number: '77',
    style: 'metronome',
    cars: { street: 'shinkai-rs', tuner: 'breaker-gt', super: 'vector-s' },
    visualSlots: {
      paint: 'paint:midnight', finish: 'finish:pearl', livery: 'livery:wangan',
      wheels: 'wheel:turbine', rimFinish: 'rim:gunmetal-lip', tyreWall: 'tyre:tread7',
      caliper: 'caliper:yellow', stance: 'stance:track', bodyKit: 'kit:street',
      wing: 'wing:none', headlights: 'head:xenon', underglow: 'glow:blue',
    },
  },
  {
    id: 'ryo',
    name: 'RYO',
    title: 'Tollgate Missile',
    crewId: 'wangan',
    number: '300',
    style: 'charger',
    cars: { street: 'sora-spyder', tuner: 'koru-spec-v', super: 'helios-9' },
    visualSlots: {
      paint: 'paint:bay-blue', finish: 'finish:gloss', livery: 'livery:wangan',
      wheels: 'wheel:te37', rimFinish: 'rim:white', tyreWall: 'tyre:neon-cyan',
      caliper: 'caliper:cyan', stance: 'stance:track', bodyKit: 'kit:widebody',
      wing: 'wing:gt', headlights: 'head:ice', underglow: 'glow:blue',
    },
  },

  // --- VOLT//09 (Minato Dock Works) ------------------------------------------
  {
    id: 'tora',
    name: 'TORA',
    title: 'Quay Brawler',
    crewId: 'voltage',
    number: '09',
    style: 'showboat',
    cars: { street: 'kanjo-r', tuner: 'kurogane-tourer', super: 'sirocco' },
    visualSlots: {
      paint: 'paint:signal-lime', finish: 'finish:gloss', livery: 'livery:voltage',
      wheels: 'wheel:dish', rimFinish: 'rim:black-lip', tyreWall: 'tyre:tread7',
      caliper: 'caliper:lime', stance: 'stance:slammed', bodyKit: 'kit:widebody',
      wing: 'wing:gt', headlights: 'head:xenon', underglow: 'glow:lime',
    },
  },
  {
    id: 'mei',
    name: 'MEI',
    title: 'Interchange Viper',
    crewId: 'voltage',
    number: '55',
    style: 'late-braker',
    cars: { street: 'sora-spyder', tuner: 'strada-evo', super: 'velune-45' },
    visualSlots: {
      paint: 'paint:deep-emerald', finish: 'finish:pearl', livery: 'livery:voltage',
      wheels: 'wheel:te37', rimFinish: 'rim:bronze-lip', tyreWall: 'tyre:neon-cyan',
      caliper: 'caliper:lime', stance: 'stance:track', bodyKit: 'kit:street',
      wing: 'wing:ducktail', headlights: 'head:cyan', underglow: 'glow:lime',
    },
  },
  {
    id: 'jin',
    name: 'JIN',
    title: 'Container Weaver',
    crewId: 'voltage',
    number: '09',
    style: 'surgeon',
    cars: { street: 'kanjo-r', tuner: 'ronin-rx', super: 'solstice-lm' },
    visualSlots: {
      paint: 'paint:mint', finish: 'finish:satin', livery: 'livery:voltage',
      wheels: 'wheel:turbine', rimFinish: 'rim:gunmetal', tyreWall: 'tyre:tread7',
      caliper: 'caliper:yellow', stance: 'stance:track', bodyKit: 'kit:cyber',
      wing: 'wing:gt', headlights: 'head:ice', underglow: 'glow:lime',
    },
  },

  // --- Independent / Lone Wolves ---------------------------------------------
  {
    id: 'kuro',
    name: 'KURO',
    title: 'Black Carbon Wolf',
    number: '00',
    style: 'metronome',
    cars: { street: 'bayside-280', tuner: 'breaker-gt', super: 'vector-s' },
    visualSlots: {
      paint: 'paint:obsidian', finish: 'finish:matte', livery: 'livery:full-carbon',
      liveryAccent: 'accent:chrome', wheels: 'wheel:te37', rimFinish: 'rim:matte-black',
      tyreWall: 'tyre:tread7', caliper: 'caliper:red', stance: 'stance:track',
      bodyKit: 'kit:widebody', wing: 'wing:none', headlights: 'head:xenon', underglow: 'glow:off',
    },
  },
  {
    id: 'vex',
    name: 'VEX',
    title: 'Chrome Mirage',
    number: '91',
    style: 'showboat',
    cars: { street: 'kitsune', tuner: 'kurogane-tourer', super: 'helios-9' },
    visualSlots: {
      paint: 'paint:liquid-titanium', finish: 'finish:chrome', livery: 'livery:cyber-circuit',
      liveryAccent: 'accent:magenta', wheels: 'wheel:cyber', rimFinish: 'rim:chrome',
      tyreWall: 'tyre:neon-magenta', caliper: 'caliper:magenta', stance: 'stance:slammed',
      bodyKit: 'kit:cyber', wing: 'wing:gt', headlights: 'head:violet', underglow: 'glow:purple',
    },
  },
];

const BY_ID = new Map<string, RivalProfile>(RIVALS.map(r => [r.id, r]));

export function getRival(id: string | undefined): RivalProfile | undefined {
  return id ? BY_ID.get(id) : undefined;
}

/** Deterministic Mulberry32 step (same mixer as AIDriver). */
function nextU32(state: { s: number }): number {
  state.s = (state.s + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state.s ^ (state.s >>> 15), state.s | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

function shuffled<T>(items: readonly T[], rng: { s: number }): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = nextU32(rng) % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export interface SelectRivalsOptions {
  count: number;
  carClass: CarClassId;
  /** Optional u32 seed for deterministic selection; when omitted, mixes fresh entropy. */
  seed?: number;
  excludeIds?: readonly string[];
  /**
   * Circuit being raced. On C1-C6 up to 2 non-Ace members of that circuit's Home Crew take the first
   * grid slots (docs/TRACK_ACES_SPEC.md §3.1) and the circuit's Ace stays off the regular grid.
   * Omitted or on any other circuit, selection is unchanged.
   */
  trackId?: string;
  /** The circuit's Ace is already claimed: they may join the regular grid like any other rival. */
  aceClaimed?: boolean;
}

export const HOME_CREW_SLOTS = 2;

/**
 * Picks `count` distinct rivals from the roster.
 * Prefers distinct cars within `carClass` so a 5-rival field showcases all 5 cars in that class,
 * and avoids repeating crew numbers/names on the same grid.
 */
export function selectRivals(opts: SelectRivalsOptions): RivalProfile[] {
  const count = Math.max(0, Math.min(RIVALS.length, Math.round(opts.count)));
  if (count === 0) return [];
  const excluded = new Set(opts.excludeIds ?? []);
  const turf = getTurf(opts.trackId);
  const homeCrewId = turf?.crewId;
  if (turf && homeCrewId && !opts.aceClaimed) excluded.add(turf.aceId);
  const seed = opts.seed !== undefined
    ? (opts.seed >>> 0)
    : ((Math.floor(Math.random() * 0xffffffff) ^ (Date.now() >>> 0)) >>> 0);
  const rng = { s: seed || 1 };
  const pool = shuffled(RIVALS.filter(r => !excluded.has(r.id)), rng);

  const picked: RivalProfile[] = [];
  const usedCars = new Set<string>();
  const usedIds = new Set<string>();

  // Pass 0: Home Crew bias. `pool` is already shuffled, so this consumes no extra RNG.
  if (homeCrewId && turf) {
    for (const rival of pool) {
      if (picked.length >= Math.min(count, HOME_CREW_SLOTS)) break;
      if (rival.crewId !== homeCrewId || rival.id === turf.aceId) continue;
      const carId = rival.cars[opts.carClass];
      if (usedCars.has(carId)) continue;
      usedCars.add(carId);
      usedIds.add(rival.id);
      picked.push(rival);
    }
  }

  // Pass 1: maximize car variety in the chosen class.
  for (const rival of pool) {
    if (picked.length >= count) break;
    const carId = rival.cars[opts.carClass];
    if (!usedCars.has(carId)) {
      usedCars.add(carId);
      usedIds.add(rival.id);
      picked.push(rival);
    }
  }
  // Pass 2: fill remaining slots (e.g. 6- or 7-rival grids) with other distinct rivals.
  for (const rival of pool) {
    if (picked.length >= count) break;
    if (!usedIds.has(rival.id)) {
      usedIds.add(rival.id);
      picked.push(rival);
    }
  }
  return picked;
}
