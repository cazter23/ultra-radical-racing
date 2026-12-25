// Node-safe driving personality presets for AI rivals.
// Every field only shapes planning/decisions inside AIDriver — never physics or car stats.

export type DrivingStyleId = 'charger' | 'surgeon' | 'late-braker' | 'metronome' | 'showboat';

export interface DriverPersonality {
  readonly id: DrivingStyleId;
  readonly label: string;
  readonly summary: string;
  /** Straight-line (+1) vs cornering (-1) character centre. */
  readonly archetype: number;
  /** Early/conservative (+1) vs late/deep (-1) braking horizon centre. */
  readonly brakeBias: number;
  /** Patient (0) vs eager (1) nitro firing centre. */
  readonly nitroEagerness: number;
  /** Multiplier on nitro burst duration (clamped by safe braking runway). */
  readonly nitroBurstScale: number;
  /** Multiplier on mistake frequency (0 still disables mistakes on Hard). */
  readonly mistakeScale: number;
  /** Eagerness for competitive hairpin handbrake drifts (>1 drifts earlier/more often, <1 stays planted). */
  readonly driftEagerness: number;
  /** Legal-split preference: + favours branch splits, - favours main line. */
  readonly splitBias: number;
}

export const DRIVING_STYLES: Record<DrivingStyleId, DriverPersonality> = {
  charger: {
    id: 'charger',
    label: 'Wangan Charger',
    summary: 'Hunts top-end speed and fires long nitro pulls on open straights.',
    archetype: 0.72,
    brakeBias: 0.25,
    nitroEagerness: 0.78,
    nitroBurstScale: 1.12,
    mistakeScale: 0.9,
    driftEagerness: 0.55,
    splitBias: -0.22,
  },
  surgeon: {
    id: 'surgeon',
    label: 'Touge Surgeon',
    summary: 'Carves tight apexes, rotates hairpins on the handbrake, and takes technical splits.',
    archetype: -0.75,
    brakeBias: -0.55,
    nitroEagerness: 0.38,
    nitroBurstScale: 0.9,
    mistakeScale: 0.75,
    driftEagerness: 1.35,
    splitBias: 0.24,
  },
  'late-braker': {
    id: 'late-braker',
    label: 'Late Braker',
    summary: 'Dives deep into braking zones and pressures hard, even if it risks a wide line.',
    archetype: -0.2,
    brakeBias: -0.85,
    nitroEagerness: 0.62,
    nitroBurstScale: 1.04,
    mistakeScale: 1.22,
    driftEagerness: 1.1,
    splitBias: 0.08,
  },
  metronome: {
    id: 'metronome',
    label: 'Metronome',
    summary: 'Ice-cold consistency with disciplined lines and minimal mistakes.',
    archetype: -0.1,
    brakeBias: 0.15,
    nitroEagerness: 0.28,
    nitroBurstScale: 0.95,
    mistakeScale: 0.4,
    driftEagerness: 0.65,
    splitBias: -0.08,
  },
  showboat: {
    id: 'showboat',
    label: 'Showboat',
    summary: 'Throws big hairpin slides and burns nitro early for maximum drama.',
    archetype: 0.25,
    brakeBias: -0.35,
    nitroEagerness: 0.88,
    nitroBurstScale: 1.1,
    mistakeScale: 1.18,
    driftEagerness: 1.45,
    splitBias: 0.18,
  },
};

export function getDrivingStyle(id: DrivingStyleId | undefined): DriverPersonality | undefined {
  return id ? DRIVING_STYLES[id] : undefined;
}
