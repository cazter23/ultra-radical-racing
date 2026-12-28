// Pure, Node-safe spatial landmark audio planner and indoor/outdoor enclosure model for all 8
// circuits (Phase 4 follow-up in docs/CIRCUIT_ART_DIRECTION.md). No Web Audio or DOM imports so
// unit tests can pin spatial attenuation, stereo panning, enclosure crossfades, and per-circuit
// landmark coverage directly.
import type { DrivingRoute } from '../track/DrivingRoute';
import type { CityDecorator } from '../track/route';

export type BedKind = 'rain' | 'crowd' | 'wind' | 'water' | 'machinery' | 'railBed' | 'aircraft';

export type AccentKind =
  | 'railHorn'
  | 'shipHorn'
  | 'loaderClang'
  | 'stationChime'
  | 'tramBell'
  | 'steamHiss';

export type AudioSpace = 'outdoor' | 'indoor' | 'both';

export type MovingLandmarkTrack =
  | 'kuroganeExpress'
  | 'minatoTug'
  | 'minatoDepartShip'
  | 'yotsubaTrenchTrain'
  | 'tatsumiAirliner'
  | 'sakuragiTram';

export interface LandmarkAudioSource {
  readonly id: string;
  readonly bed?: BedKind;
  readonly accent?: AccentKind;
  readonly space: AudioSpace;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Audible radius in metres for the continuous bed. */
  readonly radius: number;
  /** Quiet base mix level (0..0.25) before ambience slider & engine ducking. */
  readonly gain: number;
  /** Optional moving-landmark path identifier synced to the shared presentation timeline. */
  readonly moving?: MovingLandmarkTrack;
  /** Proximity radius (m) to trigger localized accent one-shots. */
  readonly accentRadius?: number;
  /** Minimum world-time cooldown (s) between accent one-shots for this source. */
  readonly accentCooldown?: number;
  /** Quiet peak gain (0..0.2) for localized accent one-shots. */
  readonly accentGain?: number;
  /** If true, scales with night/wet intensity (e.g. Shinkai midnight rain). */
  readonly scaleWithNight?: boolean;
  /** If true, scales up gently on later laps (e.g. Arashi spillway discharge surge). */
  readonly scaleWithLaterLap?: boolean;
}

export interface ListenerPose {
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
}

export interface BedMixSlot {
  gain: number;
  pan: number;
  /** 0..1 proximity cue used to open/close per-bed filter brilliance. */
  closeness: number;
  /** Weighted indoor vs outdoor routing hint (0 = outdoor, 1 = indoor). */
  indoorWeight: number;
}

export interface AccentCandidate {
  id: string;
  kind: AccentKind;
  space: AudioSpace;
  gain: number;
  pan: number;
  cooldown: number;
}

export const ALL_BED_KINDS: readonly BedKind[] = [
  'rain',
  'crowd',
  'wind',
  'water',
  'machinery',
  'railBed',
  'aircraft',
];

export interface LandmarkMixState {
  beds: Record<BedKind, BedMixSlot>;
  outdoorGain: number;
  outdoorCutoffHz: number;
  indoorGain: number;
  tunnelAirGain: number;
  accent: AccentCandidate | null;
}

export function createLandmarkMixState(): LandmarkMixState {
  const mk = (): BedMixSlot => ({ gain: 0, pan: 0, closeness: 0, indoorWeight: 0 });
  return {
    beds: {
      rain: mk(),
      crowd: mk(),
      wind: mk(),
      water: mk(),
      machinery: mk(),
      railBed: mk(),
      aircraft: mk(),
    },
    outdoorGain: 1,
    outdoorCutoffHz: 8000,
    indoorGain: 0,
    tunnelAirGain: 0,
    accent: null,
  };
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v: number) => clamp(v, 0, 1);

/** Per-circuit localized landmark audio sources matching docs/CIRCUIT_ART_DIRECTION.md. */
const CIRCUIT_LANDMARKS: Readonly<Record<CityDecorator, readonly LandmarkAudioSource[]>> = {
  // C1 Shinkai Bay: rain + crowds
  'shinkai-bay': [
    { id: 'c1-rain-blvd', bed: 'rain', space: 'outdoor', x: 0, y: 8, z: 60, radius: 420, gain: 0.11, scaleWithNight: true },
    { id: 'c1-rain-akiba', bed: 'rain', space: 'outdoor', x: 165, y: 8, z: -180, radius: 360, gain: 0.11, scaleWithNight: true },
    { id: 'c1-rain-bay', bed: 'rain', space: 'outdoor', x: -120, y: 8, z: 330, radius: 380, gain: 0.10, scaleWithNight: true },
    { id: 'c1-crowd-start', bed: 'crowd', space: 'both', x: 0, y: 1, z: 95, radius: 130, gain: 0.095 },
    { id: 'c1-crowd-akiba', bed: 'crowd', space: 'both', x: 211, y: 2, z: -124, radius: 145, gain: 0.105 },
    { id: 'c1-crowd-wheel', bed: 'crowd', space: 'outdoor', x: -90, y: 2, z: 295, radius: 135, gain: 0.08 },
  ],

  // C2 Kurogane Ridge: wind + rail horns
  'kurogane-ridge': [
    { id: 'c2-wind-causeway', bed: 'wind', space: 'outdoor', x: 0, y: 6, z: -110, radius: 220, gain: 0.095 },
    { id: 'c2-wind-ridge', bed: 'wind', space: 'outdoor', x: -580, y: 26, z: -195, radius: 240, gain: 0.115 },
    { id: 'c2-wind-bridge', bed: 'wind', space: 'outdoor', x: -275, y: 20, z: 115, radius: 260, gain: 0.125 },
    {
      id: 'c2-rail-express',
      bed: 'railBed',
      accent: 'railHorn',
      space: 'outdoor',
      x: -605,
      y: 23,
      z: -300,
      radius: 170,
      gain: 0.09,
      moving: 'kuroganeExpress',
      accentRadius: 155,
      accentCooldown: 14,
      accentGain: 0.11,
    },
    {
      id: 'c2-station-horn',
      accent: 'railHorn',
      space: 'outdoor',
      x: -601,
      y: 23,
      z: -300,
      radius: 120,
      gain: 0.0,
      accentRadius: 120,
      accentCooldown: 18,
      accentGain: 0.09,
    },
  ],

  // C3 Minato Freight & Interchange: ship horns + loaders
  'minato-interchange': [
    {
      id: 'c3-loaders-s0',
      bed: 'machinery',
      accent: 'loaderClang',
      space: 'both',
      x: 0,
      y: 6,
      z: -102,
      radius: 150,
      gain: 0.085,
      accentRadius: 110,
      accentCooldown: 9.5,
      accentGain: 0.10,
    },
    {
      id: 'c3-loaders-berth',
      bed: 'machinery',
      accent: 'loaderClang',
      space: 'outdoor',
      x: 145,
      y: 12,
      z: -28,
      radius: 180,
      gain: 0.09,
      accentRadius: 135,
      accentCooldown: 11,
      accentGain: 0.095,
    },
    {
      id: 'c3-loaders-quay',
      bed: 'machinery',
      accent: 'loaderClang',
      space: 'outdoor',
      x: 65,
      y: 12,
      z: 375,
      radius: 170,
      gain: 0.09,
      accentRadius: 125,
      accentCooldown: 10,
      accentGain: 0.105,
    },
    {
      id: 'c3-ship-kuroshio',
      accent: 'shipHorn',
      space: 'outdoor',
      x: -148,
      y: 8,
      z: 452,
      radius: 260,
      gain: 0.0,
      accentRadius: 230,
      accentCooldown: 16,
      accentGain: 0.12,
    },
    {
      id: 'c3-tug-slip',
      bed: 'water',
      accent: 'shipHorn',
      space: 'outdoor',
      x: 51.5,
      y: 0,
      z: 375,
      radius: 140,
      gain: 0.065,
      moving: 'minatoTug',
      accentRadius: 145,
      accentCooldown: 15,
      accentGain: 0.10,
    },
    {
      id: 'c3-depart-ship',
      accent: 'shipHorn',
      space: 'outdoor',
      x: 220,
      y: 4,
      z: 510,
      radius: 280,
      gain: 0.0,
      moving: 'minatoDepartShip',
      accentRadius: 250,
      accentCooldown: 18,
      accentGain: 0.115,
    },
  ],

  // C4 Arashi Dam & Canyon: rushing water
  'arashi-dam': [
    { id: 'c4-waterfall-s1', bed: 'water', space: 'both', x: 108, y: 12, z: -265, radius: 190, gain: 0.135, scaleWithLaterLap: true },
    { id: 'c4-dam-spillway', bed: 'water', space: 'outdoor', x: 0, y: 12, z: -435, radius: 260, gain: 0.145, scaleWithLaterLap: true },
    { id: 'c4-plunge-s5', bed: 'water', space: 'outdoor', x: -72, y: 2, z: -95, radius: 210, gain: 0.135, scaleWithLaterLap: true },
    { id: 'c4-crest-wind', bed: 'wind', space: 'outdoor', x: 0, y: 24, z: -440, radius: 220, gain: 0.08 },
  ],

  // C5 Yotsuba Metro: station chimes + train wheels
  'yotsuba-metro': [
    {
      id: 'c5-chime-concourse',
      bed: 'crowd',
      accent: 'stationChime',
      space: 'indoor',
      x: 0,
      y: 6,
      z: -118,
      radius: 140,
      gain: 0.08,
      accentRadius: 115,
      accentCooldown: 11,
      accentGain: 0.115,
    },
    {
      id: 'c5-chime-central',
      bed: 'crowd',
      accent: 'stationChime',
      space: 'both',
      x: 252,
      y: 6,
      z: -86,
      radius: 145,
      gain: 0.08,
      accentRadius: 120,
      accentCooldown: 13,
      accentGain: 0.11,
    },
    {
      id: 'c5-train-trench',
      bed: 'railBed',
      space: 'both',
      x: 162,
      y: -3,
      z: -182,
      radius: 185,
      gain: 0.115,
      moving: 'yotsubaTrenchTrain',
    },
    {
      id: 'c5-train-cathedral',
      bed: 'railBed',
      space: 'outdoor',
      x: 248,
      y: 12,
      z: -78,
      radius: 155,
      gain: 0.095,
    },
  ],

  // C6 Tatsumi Wangan Loop: bridge wind + aircraft
  'tatsumi-wangan': [
    { id: 'c6-wind-viaduct', bed: 'wind', space: 'outdoor', x: 12, y: 18, z: -260, radius: 320, gain: 0.12 },
    { id: 'c6-wind-bayhop', bed: 'wind', space: 'outdoor', x: -165, y: 16, z: -245, radius: 270, gain: 0.11 },
    { id: 'c6-wind-return', bed: 'wind', space: 'outdoor', x: -95, y: 10, z: 255, radius: 320, gain: 0.115 },
    {
      id: 'c6-approach-airliner',
      bed: 'aircraft',
      space: 'outdoor',
      x: 65,
      y: 26,
      z: 403,
      radius: 420,
      gain: 0.135,
      moving: 'tatsumiAirliner',
    },
  ],

  // C7 Sakuragi Old Town & Canal: tram bells + festival crowds
  'sakuragi-canal': [
    {
      id: 'c7-tram-s0',
      bed: 'railBed',
      accent: 'tramBell',
      space: 'outdoor',
      x: -13.6,
      y: 1.5,
      z: -104,
      radius: 120,
      gain: 0.065,
      moving: 'sakuragiTram',
      accentRadius: 95,
      accentCooldown: 9,
      accentGain: 0.115,
    },
    {
      id: 'c7-depot-bell',
      accent: 'tramBell',
      space: 'outdoor',
      x: -175,
      y: 2,
      z: 245,
      radius: 110,
      gain: 0.0,
      accentRadius: 110,
      accentCooldown: 14,
      accentGain: 0.095,
    },
    { id: 'c7-crowd-blossom', bed: 'crowd', space: 'outdoor', x: 0, y: 1, z: -120, radius: 135, gain: 0.085 },
    { id: 'c7-crowd-market', bed: 'crowd', space: 'both', x: 148, y: 1, z: -110, radius: 175, gain: 0.115 },
    { id: 'c7-canal-water', bed: 'water', space: 'outdoor', x: 38, y: 0, z: 68, radius: 120, gain: 0.055 },
  ],

  // C8 Kazan Steelworks & Quarry: steam + rolling machinery
  'kazan-steelworks': [
    {
      id: 'c8-hall-machinery',
      bed: 'machinery',
      accent: 'steamHiss',
      space: 'indoor',
      x: 0,
      y: 4,
      z: -162,
      radius: 165,
      gain: 0.125,
      accentRadius: 115,
      accentCooldown: 7.5,
      accentGain: 0.115,
      scaleWithLaterLap: true,
    },
    {
      id: 'c8-slag-steam',
      bed: 'machinery',
      accent: 'steamHiss',
      space: 'outdoor',
      x: -176,
      y: 2,
      z: -52,
      radius: 160,
      gain: 0.095,
      accentRadius: 125,
      accentCooldown: 10,
      accentGain: 0.105,
    },
    {
      id: 'c8-crusher-mill',
      bed: 'machinery',
      space: 'outdoor',
      x: 368,
      y: 12,
      z: -530,
      radius: 210,
      gain: 0.105,
    },
    {
      id: 'c8-pit-sump',
      bed: 'machinery',
      space: 'outdoor',
      x: -284,
      y: -8,
      z: 412,
      radius: 185,
      gain: 0.085,
    },
  ],
};

export function landmarksForCircuit(decorator: CityDecorator | undefined): readonly LandmarkAudioSource[] {
  return decorator && Object.hasOwn(CIRCUIT_LANDMARKS, decorator) ? CIRCUIT_LANDMARKS[decorator] : [];
}

/** Collects the unique continuous bed kinds needed for a circuit so unused audio nodes are never created. */
export function requiredBedKinds(sources: readonly LandmarkAudioSource[]): BedKind[] {
  const seen = new Set<BedKind>();
  for (const s of sources) {
    if (s.bed && s.gain > 0) seen.add(s.bed);
  }
  return [...seen];
}

/** Evaluates a static or moving landmark's world position in sync with the shared presentation timeline. */
export function sampleLandmarkPosition(
  source: LandmarkAudioSource,
  time: number,
  lap: number,
  out: [number, number, number],
): void {
  const laterLap = Math.max(0, Math.floor(lap) - 1);
  const lapVar = laterLap === 0 ? 0 : laterLap === 1 ? 0.72 : 1;

  switch (source.moving) {
    case 'kuroganeExpress': {
      // Mirrors kuroganeMotion.ts Ridge Coastal Express north-south hillside viaduct sweep
      const cyc = (((time - 1.2) % 48) + 48) % 48;
      const frac = clamp01(cyc / 26);
      out[0] = -605;
      out[1] = 23;
      out[2] = -460 + frac * 340;
      return;
    }
    case 'minatoTug': {
      const cyc = ((((time - 20.6 + laterLap * 6.5) / 48) % 1) + 1) % 1;
      out[0] = 51.5;
      out[1] = 0;
      out[2] = 326 + cyc * 142;
      return;
    }
    case 'minatoDepartShip': {
      const frac = lapVar <= 0
        ? 0.07
        : Math.min(1, 0.14 + lapVar * 0.42 + (((time * 0.008) % 0.18 + 0.18) % 0.18));
      out[0] = 145 + frac * 315;
      out[1] = 4;
      out[2] = 495 + frac * 73;
      return;
    }
    case 'yotsubaTrenchTrain': {
      const period = 28.0 - lapVar * 4.5;
      const cyc = ((((time - 10.0) % period) + period) % period) / period;
      out[0] = 158 + (cyc - 0.5) * 42;
      out[1] = -3;
      out[2] = -182 + (cyc - 0.5) * 160;
      return;
    }
    case 'tatsumiAirliner': {
      // Mirrors tatsumiMotion.ts glideslope along Runway 05/23 axis (fx = 0.86014, fz = 0.51006)
      const period = 22.0 - lapVar * 2.5;
      const phase = 0.06 + laterLap * 0.27;
      const cycle = (((time / period + phase) % 1) + 1) % 1;
      const d = -640 + cycle * 960;
      out[0] = 212 + 0.86014 * d;
      out[1] = d < 0 ? 5.4 + (-d) * (0.112 + lapVar * 0.012) : 5.4;
      out[2] = 490 + 0.51006 * d;
      return;
    }
    case 'sakuragiTram': {
      const phase = ((time / 36.0) % 1 + 1) % 1;
      const ping = phase < 0.5 ? phase * 2 : 2 - phase * 2;
      const ease = 0.5 - 0.5 * Math.cos(ping * Math.PI);
      out[0] = -13.6;
      out[1] = 1.5;
      out[2] = -26 - ease * 156;
      return;
    }
    default: {
      out[0] = source.x;
      out[1] = source.y;
      out[2] = source.z;
    }
  }
}

/** Smooth trapezoid 0..1 inside [a, b] with `ramp` metre fade edges outside. */
function band(value: number, a: number, b: number, ramp: number): number {
  if (value <= a - ramp || value >= b + ramp) return 0;
  if (value >= a && value <= b) return 1;
  if (value < a) return (value - (a - ramp)) / ramp;
  return (b + ramp - value) / ramp;
}

/**
 * Computes a smooth `0..1` indoor/outdoor enclosure factor for the listener's current position:
 * - `0` = open sky / waterfront / ridge
 * - `0.45..0.78` = roofed halls, glass concourses, rock galleries, market awnings, stacked decks
 * - `1.0` = sealed tunnels & immersed tubes
 */
export function computeEnclosure(
  track: DrivingRoute,
  decorator: CityDecorator | undefined,
  x: number,
  y: number,
  z: number,
  edgeId?: string,
  u?: number,
): number {
  let enclosure = 0;

  if ('compiledEdges' in track && edgeId !== undefined && u !== undefined) {
    const edge = track.compiledEdges.find(e => e.id === edgeId)?.definition;
    if (edge?.tunnels) {
      for (const tun of edge.tunnels) {
        enclosure = Math.max(enclosure, band(u, tun.startU, tun.endU, 18));
      }
    }
    for (const item of track.definition.overheads ?? []) {
      const d = Math.hypot(x - item.x, z - item.z);
      if (d < 16) enclosure = Math.max(enclosure, 0.35 * (1 - d / 16));
    }
  }

  // Circuit-specific architectural enclosures beyond authored tunnel spans
  if (decorator === 'kazan-steelworks' && edgeId === 's0FoundryStraight') {
    enclosure = Math.max(enclosure, 0.76 * band(z, -204, -126, 16));
  } else if (decorator === 'yotsuba-metro') {
    if (edgeId === 's0Concourse') enclosure = Math.max(enclosure, 0.72 * band(z, -166, -26, 16));
    else if (edgeId === 'arcadeUpper') enclosure = Math.max(enclosure, 0.64);
  } else if (decorator === 'sakuragi-canal') {
    if (edgeId === 'marketArcade') enclosure = Math.max(enclosure, 0.44);
    else if (edgeId === 'canalUnderpass' && y < -1.2) enclosure = Math.max(enclosure, 0.92);
  } else if (decorator === 'kurogane-ridge' && edgeId === 's2CliffGallery') {
    enclosure = Math.max(enclosure, 0.74);
  } else if (decorator === 'arashi-dam' && edgeId === 's1EastClimb' && u !== undefined) {
    enclosure = Math.max(enclosure, 0.48 * band(u, 195, 275, 14));
  } else if (decorator === 'minato-interchange' && (edgeId === 's2aInterchangeMid' || edgeId === 's2bHelicalClimb')) {
    enclosure = Math.max(enclosure, 0.38);
  }

  return clamp01(enclosure);
}

/** Subtle speed-dependent headroom multiplier keeping landmarks subordinate to engine & tyres at high speed. */
export function engineDuckingFactor(speedMps: number): number {
  return 1 / (1 + 0.0085 * Math.max(0, speedMps));
}

/** Indoor/outdoor crossfade weighting for a landmark tagged `'outdoor'`, `'indoor'`, or `'both'`. */
export function spaceCrossfadeGain(space: AudioSpace, enclosure: number): number {
  const e = clamp01(enclosure);
  if (space === 'outdoor') return 1 - e * 0.88;
  if (space === 'indoor') return 0.28 + e * 0.72;
  // 'both': stays clear under semi-open halls/awnings, fades down cleanly inside sealed tunnels
  return 1 - clamp01((e - 0.55) / 0.45) * 0.84;
}

/** Smooth distance rolloff for quiet localized landmark emitters (0 beyond `radius`). */
export function landmarkAttenuation(distance: number, radius: number): number {
  if (radius <= 0 || distance >= radius) return 0;
  const fade = 1 - distance / radius;
  return (fade * fade) / (1 + distance * 0.014);
}

/** Stereo pan (-0.85..+0.85) matching AGENTS.md heading convention: right = (-cos h, sin h). */
export function landmarkPan(
  listenerX: number,
  listenerZ: number,
  heading: number,
  srcX: number,
  srcZ: number,
): number {
  const dx = srcX - listenerX;
  const dz = srcZ - listenerZ;
  const d = Math.hypot(dx, dz);
  if (d < 0.5) return 0;
  const rightDot = (-Math.cos(heading) * dx + Math.sin(heading) * dz) / d;
  return clamp(rightDot * 0.85, -0.85, 0.85);
}

const posScratch: [number, number, number] = [0, 0, 0];

/**
 * Pure, zero-allocation frame evaluator populating per-bed gains/pans, indoor/outdoor bus crossfade
 * gains, outdoor lowpass cutoff, and the strongest proximity accent trigger candidate.
 */
export function evaluateLandmarkMix(
  listener: ListenerPose,
  sources: readonly LandmarkAudioSource[],
  enclosure: number,
  time: number,
  lap: number,
  nightGlow: number,
  out: LandmarkMixState,
): LandmarkMixState {
  const enc = clamp01(enclosure);
  const duck = engineDuckingFactor(listener.speed);
  const laterBoost = lap >= 2 ? 1.24 : 1.0;
  const rainLookScale = clamp01((nightGlow - 0.12) / 0.58);

  // Reset bed slots in-place
  for (const kind of ALL_BED_KINDS) {
    const slot = out.beds[kind];
    slot.gain = 0;
    slot.pan = 0;
    slot.closeness = 0;
    slot.indoorWeight = 0;
  }
  out.accent = null;

  // Bus crossfade & outdoor lowpass muffle when entering tunnels/halls
  out.outdoorGain = 1 - enc * 0.72;
  out.outdoorCutoffHz = 520 + (1 - enc) * (1 - enc) * 7480;
  out.indoorGain = 0.24 + enc * 0.76;
  out.tunnelAirGain = enc > 0.35 ? clamp01((enc - 0.35) / 0.65) * 0.055 * duck : 0;

  let bestAccentScore = 0;

  for (let i = 0; i < sources.length; i++) {
    const s = sources[i];
    sampleLandmarkPosition(s, time, lap, posScratch);
    const dx = posScratch[0] - listener.x;
    const dy = posScratch[1] - listener.y;
    const dz = posScratch[2] - listener.z;
    const dist = Math.hypot(dx, dy, dz);
    const spaceWeight = spaceCrossfadeGain(s.space, enc);
    const lookWeight = s.scaleWithNight ? 0.16 + 0.84 * rainLookScale : 1;
    const lapWeight = s.scaleWithLaterLap ? laterBoost : 1;

    if (s.bed && s.gain > 0 && dist < s.radius) {
      const atten = landmarkAttenuation(dist, s.radius);
      const level = s.gain * atten * spaceWeight * lookWeight * lapWeight * duck;
      const slot = out.beds[s.bed];
      if (level > slot.gain) {
        slot.gain = level;
        slot.pan = landmarkPan(listener.x, listener.z, listener.heading, posScratch[0], posScratch[2]);
        slot.closeness = clamp01(1 - dist / s.radius);
        slot.indoorWeight = s.space === 'indoor' ? 1 : s.space === 'both' ? 0.45 : 0;
      }
    }

    if (s.accent && s.accentRadius && s.accentGain && dist < s.accentRadius) {
      const atten = landmarkAttenuation(dist, s.accentRadius);
      const level = s.accentGain * atten * spaceWeight * lookWeight * lapWeight * duck;
      if (level > 0.008 && level > bestAccentScore) {
        bestAccentScore = level;
        out.accent = {
          id: s.id,
          kind: s.accent,
          space: s.space,
          gain: level,
          pan: landmarkPan(listener.x, listener.z, listener.heading, posScratch[0], posScratch[2]),
          cooldown: s.accentCooldown ?? 12,
        };
      }
    }
  }

  return out;
}
