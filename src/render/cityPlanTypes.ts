import type { Business, ShopType, Furniture } from './districts';
import type { BlockedSideStreet, TunnelTheme } from '../track/route';
import type { BuildingArchetype, DistrictKind } from './buildingPrefabs';
import type { BuildingStyle } from './buildingMaterials';
import type { LandmarkKind } from './landmarks';

// ---- tunables --------------------------------------------------------------------------------------

/** Road samples at or below this height count as ground level (pavement, lamps, trees). */
export const GROUND_MAX_Y = 0.3;
/** A slab deck whose underside is at least this high has open space under it (DECK, not ROAD). */
export const OPEN_DECK_MIN_UNDERSIDE = 2.5;
/**
 * Building clearance beyond a road's outer collider face: ground street, ramp retaining wall, deck drip-line.
 * Ground uses 0.5 m (not the flat placer's 1.2 m): with 1.5 m cells, a 1.2 m margin and the 2 m street-front
 * setback share a cell on axis-aligned streets, so street fronts would fail on cell-alignment luck alone.
 */
export const CLEAR_GROUND = 0.5;
export const CLEAR_RAMP = 3.0;
export const CLEAR_DECK = 3.5;
/** Placement along an open barrier run stops this far before either open end (>= 2 m, C1A-DESIGN §2.2). */
export const OPEN_END_MARGIN = 2.5;
/** Extra headroom a prop needs under an overhead deck. */
export const PROP_HEADROOM = 1.0;
/** Blocked side streets: kerb strip beside the stub asphalt, and the clear corridor kept past its far end. */
export const STUB_KERB = 0.5;
export const STUB_CORRIDOR = 20;

export const LAMP_HEIGHT = 8.5;
export const GANTRY_HEIGHT = 9.45;
export const SIGNAL_HEIGHT = 6.2;
export const SHELTER_HEIGHT = 2.85;
export const GUARDRAIL_HEIGHT = 0.96;
export const CHEVRON_HEIGHT = 3.33;
export const TUNNEL_APEX = 9.4;

export const LAMP_COOL = 0x8ceeff;
export const LAMP_WARM = 0xffb454;

// ---- deterministic helpers (copies of buildingMaterials.seeded / buildingPrefabs.hash01, kept Node-safe) --

/** mulberry32, identical to `seeded()` in buildingMaterials.ts. */
export function seededRandom(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Identical to `hash01()` in buildingPrefabs.ts. */
export function hashUnit(x: number, z: number, salt: number) {
  const s = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

// ---- plan types ----------------------------------------------------------------------------------------

export interface Footprint {
  /** Centre and rectangle axes as used by `rectPoints`: u along (ax, az), v along (-az, ax). */
  cx: number;
  cz: number;
  ax: number;
  az: number;
  hu: number;
  hv: number;
}

export interface PlannedPole {
  x: number;
  z: number;
  yaw: number;
  from?: { x: number; z: number; yaw: number };
}

export interface PlannedBuilding {
  archetype?: BuildingArchetype;
  style?: BuildingStyle;
  tower?: 'office' | 'hotel';
  plainRoof?: boolean;
  shop?: ShopType;
  business?: Business;
  corner?: 'billboard' | 'plaza';
  midrise?: 'flats' | 'office';
  furniture?: Furniture;
  kind: 'building' | 'yard';
  cx: number;
  cz: number;
  y0: number;
  yaw: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  w: number;
  d: number;
  h: number;
  row: 0 | 1 | 2;
  district?: DistrictKind;
  /** Spatial-hash seed for yard plots. */
  seed: number;
  footprint: Footprint;
}

export interface PlannedLandmark {
  kind: LandmarkKind;
  x: number;
  y0: number;
  z: number;
  yaw: number;
  scale: number;
  radius: number;
  authored: boolean;
  footprint: Footprint;
}

export interface PlannedLamp {
  banner?: number;
  x: number;
  y0: number;
  z: number;
  /** Outward unit normal (away from the road); the arm reaches back along -n. */
  nx: number;
  nz: number;
  yaw: number;
  reach: number;
  hex: number;
}

export type PlannedProp =
  | { kind: 'palm' | 'tree'; x: number; y0: number; z: number; yaw: number; scale: number }
  | { kind: 'signal'; x: number; y0: number; z: number; yaw: number; inX: number; inZ: number; arm: number }
  | { kind: 'shelter'; x: number; y0: number; z: number; yaw: number; tx: number; tz: number }
  | { kind: 'guardrail'; x: number; y0: number; z: number; yaw: number; tx: number; tz: number; len: number }
  | { kind: 'chevron'; x: number; y0: number; z: number; yaw: number; turnSign: 1 | -1; hex: number };

export interface PlannedGantry {
  x: number;
  z: number;
  yaw: number;
  rx: number;
  rz: number;
  L: number;
  R: number;
  height: number;
  pillars: readonly (readonly [number, number])[];
  index: number;
}

export interface OverheadSpan {
  akiba?: boolean;
  x: number;
  y0: number;
  z: number;
  yaw: number;
  rx: number;
  rz: number;
  leftPier: number;
  rightPier: number;
  clearanceY: number;
  accentHex: number;
}

export interface PlannedOverhead {
  kind: 'monorail' | 'skybridge' | 'skytube';
  span: OverheadSpan;
  authored: boolean;
}

/** Structurally identical to `RouteFrame` in infrastructure.ts (kept here so the plan stays Node-safe). */
export interface PlanFrame {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
  leftOuter: number;
  rightOuter: number;
}

export interface PlannedTunnel {
  edgeId: string | null;
  frames: PlanFrame[];
  authored: boolean;
  customShell?: boolean;
  customLights?: boolean;
  archHeadroom?: number;
  tunnelTheme?: TunnelTheme;
  accentA?: number;
  accentB?: number;
}

/** One pavement ribbon beside ground-level barrier faces: inner (barrier face) and outer edges, v in 4 m units. */
export interface PavementStrip {
  inner: number[]; // x, z pairs
  outer: number[];
  v: number[];
  w: number[]; // strip width per point (for UVs)
}

/** One blocked side street's visual corridor (C1a-5 hook: barricade props, faded dashes, signage). */
export interface PlannedStub {
  junctionId: string;
  armId: string;
  ox: number;
  oz: number;
  y: number;
  dirX: number;
  dirZ: number;
  halfWidth: number;
  visualLength: number;
  blockerStyle: BlockedSideStreet['blockerStyle'];
}

export interface RoofKit {
  x: number; z: number; y: number; yaw: number; w: number; d: number;
  wing?: boolean;
  brand?: string;
}

export interface PlannedPortal {
  frame: PlanFrame;
  end: -1 | 1;
  lanes: number[];
  name: string;
}

/** Height of a planned prop above its base, for overhead-deck checks. */
export function propHeight(p: PlannedProp | PlannedLamp): number {
  if (!('kind' in p)) return LAMP_HEIGHT;
  switch (p.kind) {
    case 'palm':
      return 0.4 + 7.4 * p.scale + 2.6 * 0.9 * p.scale;
    case 'tree':
      return 0.35 + 2.4 * p.scale + 0.74 * 2.55 * 1.05 * p.scale;
    case 'signal':
      return SIGNAL_HEIGHT;
    case 'shelter':
      return SHELTER_HEIGHT;
    case 'guardrail':
      return GUARDRAIL_HEIGHT;
    case 'chevron':
      return CHEVRON_HEIGHT;
  }
}

