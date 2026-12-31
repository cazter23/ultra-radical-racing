// Single Node-safe source of truth for per-theme visual palettes, dimensions, geometry variants,
// and material specs across all 8 road/circuit visual themes and 8 barrier visual themes (P0.3B).
// Pure plain data: NO Three.js, DOM, or WebGL imports.
import { CITY_DECORATORS, type CityDecorator, type RoadSurfaceTheme } from './route';

export interface WetSurfaceSpec {
  readonly colA: readonly [number, number, number];
  readonly colB: readonly [number, number, number];
  readonly colC: readonly [number, number, number];
  readonly neonScale: number;
  readonly puddleRough: number;
  readonly dampDarken: number;
}

export interface HazardHatchSpec {
  readonly bandW: number;
  readonly pitch: number;
  readonly inset: number;
}

export interface MarkingThemeSpec {
  readonly leftEdgeHex: number;
  readonly rightEdgeHex: number;
  readonly dashPeriod: number;
  readonly dashFill: number;
  readonly brightnessScale: number;
  readonly centerDoubleAmber: boolean;
  readonly jumpAccentHex: number;
  /** Pair of [primaryHex, secondaryHex] for recessed cat's-eye road studs, or null when omitted. */
  readonly catEyeColors: readonly [number, number] | null;
  readonly catEyeSpacing: number;
  readonly crosswalkBorderHex: number | null;
  readonly hazardHatch: HazardHatchSpec;
}

export interface StartSignPaletteSpec {
  readonly bg: readonly [string, string, string, string];
  readonly border: string;
  readonly text: string;
  readonly label: string;
  readonly accentBar: string;
  readonly lampFill: string;
  readonly checkerStyle: 'standard' | 'hazard' | 'heritage';
  readonly wanganEtcPanels: boolean;
  readonly showFlankChevrons: boolean;
  readonly bezelBg: string;
}

export type StartPortalVariant = 'truss' | 'torii' | 'wanganEtc' | 'heritageArch' | 'metroCanopy';

export interface StartPortalSpec {
  readonly variant: StartPortalVariant;
  readonly height: number;
  readonly colMain: number;
  readonly colTrim: number;
  readonly colW: number;
  readonly steelMetalness: number;
  readonly steelRoughness: number;
  readonly podHex: number;
  readonly railLeftHex: number;
  readonly railRightHex: number;
  readonly doubleLegStabilizers: boolean;
  readonly buttressShoulders: boolean;
  readonly trussChordThick: readonly [number, number];
  readonly craneBeaconHex: number | null;
}

export interface ViaductPaletteSpec {
  readonly hex: number;
  readonly roughness: number;
  readonly metalness: number;
  readonly heroAccent: number;
}

export interface GantryPaletteSpec {
  readonly bg: number;
  readonly ink: number;
}

export interface ChevronThemeSpec {
  readonly useHolo: boolean;
  /** Overrides caller-supplied hex when non-null (used by holo themes such as metro). */
  readonly holoHexOverride: number | null;
  readonly bgHex: number;
  readonly arrowHex: number;
  readonly beaconHex: number | null;
}

export interface BrakingBoardThemeSpec {
  readonly beaconHex: number;
  readonly boardHex: number;
  readonly barHex: number;
  readonly compactBeacon: boolean;
}

export interface KioskThemeSpec {
  readonly variant: 'vending' | 'lanternNotice' | 'industrialCabinet' | 'tougeSandBox';
  readonly accentHexOverride: number | null;
  readonly cabinetHex: number;
}

export interface UtilityThemeSpec {
  readonly cabinetHex: number;
  readonly useGlowRing: boolean;
  readonly ringHex: number;
  readonly capHex: number;
}

export interface CanopyThemeSpec {
  readonly roofHex: number;
  readonly roofAltHex: number | null;
  readonly useGlowStrip: boolean;
  readonly stripHexOverride: number | null;
}

export interface SplitGoreThemeSpec {
  readonly variant: 'heritage' | 'cushion' | 'barrels';
  readonly baseHex: number;
  readonly primaryHex: number;
  readonly altHex: number;
  readonly barrelAHex: number;
  readonly barrelBHex: number;
}

export interface JumpDressingThemeSpec {
  readonly variant: 'cyberHolo' | 'heritage' | 'industrialTruss' | 'damPier' | 'pylon';
  /** Overrides caller-supplied accentHex / altHex when non-null. */
  readonly accentHex: number | null;
  readonly altHex: number | null;
  readonly panelAHex: number;
  readonly panelBHex: number;
  readonly landingPostHex: number;
  readonly pylonBodyHex: number;
  readonly compactApproachBeacon: boolean;
  readonly singleLandingColor: boolean;
}

export type BarricadeThemeVariant = 'default' | 'heritage' | 'industrial' | 'noHoloBollards';

export interface CircuitVisualTheme {
  readonly id: RoadSurfaceTheme;
  readonly roadTexSeed: number;
  readonly roadDetail?: { tileMetres: number; brush: number; relief: number; roughness: number; nightFill?: number; wheelPolish?: number };
  readonly roadBaseHex: string;
  readonly kerbRoughness: number;
  readonly kerbMetalness: number;
  readonly skyReflectionMode: 'standard' | 'coastal';
  readonly hasExpansionJoints: boolean;
  readonly junctionSignSet: 'shinkai' | 'generic';
  readonly wet: WetSurfaceSpec;
  readonly marking: MarkingThemeSpec;
  readonly startSign: StartSignPaletteSpec;
  readonly startPortal: StartPortalSpec;
  readonly viaduct: ViaductPaletteSpec;
  readonly gantry: GantryPaletteSpec;
  readonly chevron: ChevronThemeSpec;
  readonly brakingBoard: BrakingBoardThemeSpec;
  readonly kiosk: KioskThemeSpec;
  readonly utility: UtilityThemeSpec;
  readonly canopy: CanopyThemeSpec;
  readonly splitGore: SplitGoreThemeSpec;
  readonly jumpDressing: JumpDressingThemeSpec;
  readonly barricadeVariant: BarricadeThemeVariant;
}

export {
  BARRIER_VISUAL_THEMES,
  getBarrierVisualTheme,
} from './circuitBarrierThemes';
export type {
  BarrierTrimMaterialSpec,
  SoundwallThemeSpec,
  DelineatorThemeSpec,
  GuardrailGeometrySpec,
  SolidBarrierGeometrySpec,
  BarrierAccentSpec,
  BarrierVisualTheme,
} from './circuitBarrierThemes';

export const CIRCUIT_VISUAL_THEMES: Readonly<Record<RoadSurfaceTheme, CircuitVisualTheme>> = {
  cyber: {
    id: 'cyber',
    roadTexSeed: 20261206,
    roadDetail: { tileMetres: 3.4, brush: 0, relief: 0.34, roughness: 0.26, nightFill: 1.15 },
    roadBaseHex: '#4e5057',
    kerbRoughness: 0.86,
    kerbMetalness: 0.04,
    skyReflectionMode: 'standard',
    hasExpansionJoints: false,
    junctionSignSet: 'shinkai',
    wet: {
      colA: [0.02, 0.72, 0.95],
      colB: [0.95, 0.14, 0.48],
      colC: [0.98, 0.56, 0.16],
      neonScale: 1.0,
      puddleRough: 0.06,
      dampDarken: 0.54,
    },
    marking: {
      leftEdgeHex: 0xf5c038,
      rightEdgeHex: 0xf2f6fb,
      dashPeriod: 9.0,
      dashFill: 0.5,
      brightnessScale: 1.0,
      centerDoubleAmber: false,
      jumpAccentHex: 0x00e8ff,
      catEyeColors: [0x00e8ff, 0xf2f7ff],
      catEyeSpacing: 14,
      crosswalkBorderHex: null,
      hazardHatch: { bandW: 1.1, pitch: 5.0, inset: 6 },
    },
    startSign: {
      bg: ['#19795e', '#166f56', '#14664f', '#125e49'],
      border: '#f2f7fb',
      text: '#f6faff',
      label: 'START  /  FINISH',
      accentBar: '#f2f7fb',
      lampFill: '#b42038',
      checkerStyle: 'standard',
      wanganEtcPanels: false,
      showFlankChevrons: true,
      bezelBg: '#18202c',
    },
    startPortal: {
      variant: 'truss',
      height: 9.8,
      colMain: 0x9aa8bc,
      colTrim: 0x627082,
      colW: 0.82,
      steelMetalness: 0.52,
      steelRoughness: 0.36,
      podHex: 0xff2846,
      railLeftHex: 0x00e8ff,
      railRightHex: 0xff36c6,
      doubleLegStabilizers: false,
      buttressShoulders: false,
      trussChordThick: [0.36, 0.32],
      craneBeaconHex: null,
    },
    viaduct: { hex: 0xc8ced8, roughness: 0.84, metalness: 0.06, heroAccent: 0x00e8ff },
    gantry: { bg: 0x166d54, ink: 0xf6faff },
    chevron: { useHolo: true, holoHexOverride: null, bgHex: 0xf0b220, arrowHex: 0x1b1e24, beaconHex: null },
    brakingBoard: { beaconHex: 0xff9a28, boardHex: 0x202630, barHex: 0xf4f8fc, compactBeacon: false },
    kiosk: { variant: 'vending', accentHexOverride: null, cabinetHex: 0x7a8490 },
    utility: { cabinetHex: 0xbcc4d0, useGlowRing: true, ringHex: 0x00e8ff, capHex: 0xe6a822 },
    canopy: { roofHex: 0x286898, roofAltHex: null, useGlowStrip: true, stripHexOverride: null },
    splitGore: { variant: 'cushion', baseHex: 0x8892a0, primaryHex: 0x00e8ff, altHex: 0xff36c6, barrelAHex: 0xe8a820, barrelBHex: 0x22262e },
    jumpDressing: {
      variant: 'cyberHolo',
      accentHex: null,
      altHex: null,
      panelAHex: 0xc8ced8,
      panelBHex: 0x384250,
      landingPostHex: 0xc8ced8,
      pylonBodyHex: 0xc8d2de,
      compactApproachBeacon: false,
      singleLandingColor: false,
    },
    barricadeVariant: 'default',
  },

  touge: {
    id: 'touge',
    roadTexSeed: 20261212,
    roadDetail: { tileMetres: 4.1, brush: 0, relief: 0.44, roughness: 0.30, nightFill: 1.05 },
    roadBaseHex: '#41454b',
    kerbRoughness: 0.86,
    kerbMetalness: 0.04,
    skyReflectionMode: 'coastal',
    hasExpansionJoints: true,
    junctionSignSet: 'generic',
    wet: {
      colA: [0.95, 0.58, 0.22],
      colB: [0.36, 0.58, 0.85],
      colC: [0.85, 0.34, 0.24],
      neonScale: 0.48,
      puddleRough: 0.18,
      dampDarken: 0.62,
    },
    marking: {
      leftEdgeHex: 0xffae22,
      rightEdgeHex: 0xf2f6fb,
      dashPeriod: 8.0,
      dashFill: 0.46,
      brightnessScale: 0.96,
      centerDoubleAmber: true,
      jumpAccentHex: 0xff4c3b,
      catEyeColors: [0xffb430, 0xff4238],
      catEyeSpacing: 14,
      crosswalkBorderHex: null,
      hazardHatch: { bandW: 1.1, pitch: 5.0, inset: 6 },
    },
    startSign: {
      bg: ['#184a86', '#154279', '#123a6c', '#10325e'],
      border: '#f4f7fb',
      text: '#f8fbff',
      label: 'KUROGANE RIDGE',
      accentBar: '#d9382e',
      lampFill: '#d8362a',
      checkerStyle: 'standard',
      wanganEtcPanels: false,
      showFlankChevrons: true,
      bezelBg: '#18202c',
    },
    startPortal: {
      variant: 'torii',
      height: 9.8,
      colMain: 0x3b4450,
      colTrim: 0xc83228,
      colW: 0.82,
      steelMetalness: 0.52,
      steelRoughness: 0.36,
      podHex: 0xff2846,
      railLeftHex: 0xff4c3b,
      railRightHex: 0xf4f7fb,
      doubleLegStabilizers: false,
      buttressShoulders: false,
      trussChordThick: [0.36, 0.32],
      craneBeaconHex: null,
    },
    viaduct: { hex: 0x9fa8b4, roughness: 0.86, metalness: 0.08, heroAccent: 0xffaa40 },
    gantry: { bg: 0x164886, ink: 0xf6faff },
    chevron: { useHolo: false, holoHexOverride: null, bgHex: 0xf0b220, arrowHex: 0x1b1e24, beaconHex: null },
    brakingBoard: { beaconHex: 0xff4238, boardHex: 0xf4f7fb, barHex: 0xd83232, compactBeacon: false },
    kiosk: { variant: 'tougeSandBox', accentHexOverride: null, cabinetHex: 0xd83832 },
    utility: { cabinetHex: 0xbcc4d0, useGlowRing: false, ringHex: 0x00e8ff, capHex: 0xd83832 },
    canopy: { roofHex: 0x524034, roofAltHex: null, useGlowStrip: false, stripHexOverride: null },
    splitGore: { variant: 'barrels', baseHex: 0x8892a0, primaryHex: 0xff4c3b, altHex: 0xf2f6fa, barrelAHex: 0xd83636, barrelBHex: 0xf2f6fa },
    jumpDressing: {
      variant: 'pylon',
      accentHex: 0xff4c3b,
      altHex: 0xf4f7fb,
      panelAHex: 0xd83636,
      panelBHex: 0xf2f6fa,
      landingPostHex: 0xc8ced8,
      pylonBodyHex: 0xc83228,
      compactApproachBeacon: false,
      singleLandingColor: false,
    },
    barricadeVariant: 'noHoloBollards',
  },

  harbour: {
    id: 'harbour',
    roadTexSeed: 20261218,
    roadDetail: { tileMetres: 4.2, brush: 0.72, relief: 0.29, roughness: 0.19 },
    roadBaseHex: '#6c7178',
    kerbRoughness: 0.86,
    kerbMetalness: 0.04,
    skyReflectionMode: 'standard',
    hasExpansionJoints: true,
    junctionSignSet: 'generic',
    wet: {
      colA: [0.84, 0.88, 0.94],
      colB: [0.92, 0.74, 0.44],
      colC: [0.48, 0.66, 0.82],
      neonScale: 0.14,
      puddleRough: 0.24,
      dampDarken: 0.72,
    },
    marking: {
      leftEdgeHex: 0xf5a623,
      rightEdgeHex: 0xf2f6fb,
      dashPeriod: 9.0,
      dashFill: 0.5,
      brightnessScale: 0.96,
      centerDoubleAmber: false,
      jumpAccentHex: 0xf5a623,
      catEyeColors: null,
      catEyeSpacing: 14,
      crosswalkBorderHex: null,
      hazardHatch: { bandW: 1.15, pitch: 5.5, inset: 8 },
    },
    startSign: {
      bg: ['#1c3450', '#182e48', '#15283f', '#122236'],
      border: '#f5a623',
      text: '#fff4da',
      label: 'MINATO FREIGHT',
      accentBar: '#f5a623',
      lampFill: '#e87820',
      checkerStyle: 'hazard',
      wanganEtcPanels: false,
      showFlankChevrons: true,
      bezelBg: '#18202c',
    },
    startPortal: {
      variant: 'truss',
      height: 10.6,
      colMain: 0xdca024,
      colTrim: 0x263242,
      colW: 1.1,
      steelMetalness: 0.52,
      steelRoughness: 0.36,
      podHex: 0xff2846,
      railLeftHex: 0xf5a623,
      railRightHex: 0x46b8d4,
      doubleLegStabilizers: true,
      buttressShoulders: false,
      trussChordThick: [0.36, 0.32],
      craneBeaconHex: 0xffaa28,
    },
    viaduct: { hex: 0x788492, roughness: 0.74, metalness: 0.24, heroAccent: 0xf5a623 },
    gantry: { bg: 0x1b3452, ink: 0xffe2a8 },
    chevron: { useHolo: false, holoHexOverride: null, bgHex: 0x1b3452, arrowHex: 0xf5b828, beaconHex: 0xffaa28 },
    brakingBoard: { beaconHex: 0xff9a28, boardHex: 0x16447c, barHex: 0xf4f8fc, compactBeacon: false },
    kiosk: { variant: 'industrialCabinet', accentHexOverride: null, cabinetHex: 0xdca424 },
    utility: { cabinetHex: 0xbcc4d0, useGlowRing: false, ringHex: 0x00e8ff, capHex: 0xe6a822 },
    canopy: { roofHex: 0x284a68, roofAltHex: null, useGlowStrip: false, stripHexOverride: null },
    splitGore: { variant: 'barrels', baseHex: 0x8892a0, primaryHex: 0xff9a28, altHex: 0x22262e, barrelAHex: 0xe8a820, barrelBHex: 0x22262e },
    jumpDressing: {
      variant: 'industrialTruss',
      accentHex: 0xf5a623,
      altHex: 0x1b3452,
      panelAHex: 0xe8a820,
      panelBHex: 0x1e3854,
      landingPostHex: 0xc8ced8,
      pylonBodyHex: 0xc8d2de,
      compactApproachBeacon: false,
      singleLandingColor: false,
    },
    barricadeVariant: 'default',
  },

  dam: {
    id: 'dam',
    roadTexSeed: 20261224,
    roadDetail: { tileMetres: 3.1, brush: 0.46, relief: 0.22, roughness: 0.16, nightFill: 0.58 },
    roadBaseHex: '#737d80',
    kerbRoughness: 0.86,
    kerbMetalness: 0.04,
    skyReflectionMode: 'standard',
    hasExpansionJoints: true,
    junctionSignSet: 'generic',
    wet: {
      colA: [0.96, 0.60, 0.22],
      colB: [0.42, 0.62, 0.84],
      colC: [0.72, 0.56, 0.36],
      neonScale: 0.42,
      puddleRough: 0.14,
      dampDarken: 0.60,
    },
    marking: {
      leftEdgeHex: 0xe8b434,
      rightEdgeHex: 0xe4e8ee,
      dashPeriod: 9.0,
      dashFill: 0.48,
      brightnessScale: 0.92,
      centerDoubleAmber: false,
      jumpAccentHex: 0xffaa30,
      catEyeColors: [0xffb038, 0xeef4ff],
      catEyeSpacing: 14,
      crosswalkBorderHex: null,
      hazardHatch: { bandW: 0.95, pitch: 4.8, inset: 6 },
    },
    startSign: {
      bg: ['#2d3844', '#28323d', '#232c36', '#1f2730'],
      border: '#eab434',
      text: '#f5f2e6',
      label: 'ARASHI HYDRO DAM',
      accentBar: '#eab434',
      lampFill: '#e89024',
      checkerStyle: 'standard',
      wanganEtcPanels: false,
      showFlankChevrons: true,
      bezelBg: '#18202c',
    },
    startPortal: {
      variant: 'truss',
      height: 9.8,
      colMain: 0x9aa2ac,
      colTrim: 0x424a54,
      colW: 1.45,
      steelMetalness: 0.18,
      steelRoughness: 0.78,
      podHex: 0xff2846,
      railLeftHex: 0xffa638,
      railRightHex: 0x70d8ec,
      doubleLegStabilizers: false,
      buttressShoulders: true,
      trussChordThick: [0.36, 0.32],
      craneBeaconHex: null,
    },
    viaduct: { hex: 0x8a929c, roughness: 0.90, metalness: 0.04, heroAccent: 0xffa638 },
    gantry: { bg: 0x2b3844, ink: 0xf5d47a },
    chevron: { useHolo: false, holoHexOverride: null, bgHex: 0xf0b220, arrowHex: 0x1b1e24, beaconHex: 0xffaa28 },
    brakingBoard: { beaconHex: 0xff9a28, boardHex: 0x202630, barHex: 0xf2a822, compactBeacon: false },
    kiosk: { variant: 'industrialCabinet', accentHexOverride: null, cabinetHex: 0x7a8490 },
    utility: { cabinetHex: 0x8a929c, useGlowRing: false, ringHex: 0x00e8ff, capHex: 0xe6a822 },
    canopy: { roofHex: 0x7c8490, roofAltHex: null, useGlowStrip: false, stripHexOverride: null },
    splitGore: { variant: 'barrels', baseHex: 0x8892a0, primaryHex: 0xff9a28, altHex: 0x22262e, barrelAHex: 0xe8a820, barrelBHex: 0x22262e },
    jumpDressing: {
      variant: 'damPier',
      accentHex: 0xffa638,
      altHex: 0xffe090,
      panelAHex: 0xe8a820,
      panelBHex: 0x626b76,
      landingPostHex: 0x8e96a0,
      pylonBodyHex: 0xc8d2de,
      compactApproachBeacon: false,
      singleLandingColor: false,
    },
    barricadeVariant: 'noHoloBollards',
  },

  metro: {
    id: 'metro',
    roadTexSeed: 20261230,
    roadDetail: { tileMetres: 3.6, brush: 0, relief: 0.30, roughness: 0.24, nightFill: 0.95 },
    roadBaseHex: '#595653',
    kerbRoughness: 0.86,
    kerbMetalness: 0.04,
    skyReflectionMode: 'standard',
    hasExpansionJoints: false,
    junctionSignSet: 'generic',
    wet: {
      colA: [0.98, 0.74, 0.26],
      colB: [0.76, 0.86, 0.98],
      colC: [0.95, 0.48, 0.20],
      neonScale: 0.58,
      puddleRough: 0.10,
      dampDarken: 0.58,
    },
    marking: {
      leftEdgeHex: 0xf2b824,
      rightEdgeHex: 0xf4f8fc,
      dashPeriod: 8.0,
      dashFill: 0.5,
      brightnessScale: 1.0,
      centerDoubleAmber: false,
      jumpAccentHex: 0xf2b824,
      catEyeColors: null,
      catEyeSpacing: 14,
      crosswalkBorderHex: null,
      hazardHatch: { bandW: 1.1, pitch: 5.0, inset: 6 },
    },
    startSign: {
      bg: ['#242b36', '#202630', '#1c212a', '#181d25'],
      border: '#eab308',
      text: '#fff8e2',
      label: 'YOTSUBA METRO',
      accentBar: '#eab308',
      lampFill: '#d83838',
      checkerStyle: 'standard',
      wanganEtcPanels: false,
      showFlankChevrons: true,
      bezelBg: '#18202c',
    },
    startPortal: {
      variant: 'metroCanopy',
      height: 9.8,
      colMain: 0x38404c,
      colTrim: 0xeab308,
      colW: 0.82,
      steelMetalness: 0.52,
      steelRoughness: 0.36,
      podHex: 0xff2846,
      railLeftHex: 0xeab308,
      railRightHex: 0xfff0c2,
      doubleLegStabilizers: false,
      buttressShoulders: false,
      trussChordThick: [0.36, 0.32],
      craneBeaconHex: null,
    },
    viaduct: { hex: 0x6a727e, roughness: 0.76, metalness: 0.18, heroAccent: 0xeab308 },
    gantry: { bg: 0x242c38, ink: 0xffe894 },
    chevron: { useHolo: true, holoHexOverride: 0xf2b824, bgHex: 0xf0b220, arrowHex: 0x1b1e24, beaconHex: null },
    brakingBoard: { beaconHex: 0xeab308, boardHex: 0x202630, barHex: 0xf4f8fc, compactBeacon: false },
    kiosk: { variant: 'vending', accentHexOverride: 0xeab308, cabinetHex: 0x7a8490 },
    utility: { cabinetHex: 0xbcc4d0, useGlowRing: true, ringHex: 0xeab308, capHex: 0xe6a822 },
    canopy: { roofHex: 0x3a4250, roofAltHex: null, useGlowStrip: true, stripHexOverride: 0xeab308 },
    splitGore: { variant: 'cushion', baseHex: 0x8892a0, primaryHex: 0xf2b824, altHex: 0xfff0c0, barrelAHex: 0xe8a820, barrelBHex: 0x22262e },
    jumpDressing: {
      variant: 'cyberHolo',
      accentHex: 0xeab308,
      altHex: 0xf4f8fc,
      panelAHex: 0xc8ced8,
      panelBHex: 0x384250,
      landingPostHex: 0xc8ced8,
      pylonBodyHex: 0xc8d2de,
      compactApproachBeacon: false,
      singleLandingColor: false,
    },
    barricadeVariant: 'default',
  },

  wangan: {
    id: 'wangan',
    roadTexSeed: 20261236,
    roadDetail: { tileMetres: 2.5, brush: 0, relief: 0.15, roughness: 0.10, nightFill: 1.12, wheelPolish: 0.18 },
    roadBaseHex: '#3f434a',
    kerbRoughness: 0.86,
    kerbMetalness: 0.04,
    skyReflectionMode: 'standard',
    hasExpansionJoints: true,
    junctionSignSet: 'generic',
    wet: {
      colA: [0.98, 0.68, 0.24],
      colB: [0.82, 0.90, 1.0],
      colC: [0.46, 0.36, 0.92],
      neonScale: 0.62,
      puddleRough: 0.09,
      dampDarken: 0.56,
    },
    marking: {
      leftEdgeHex: 0xf5c038,
      rightEdgeHex: 0xf4f8fc,
      dashPeriod: 12.0,
      dashFill: 0.45,
      brightnessScale: 1.0,
      centerDoubleAmber: false,
      jumpAccentHex: 0xffbe46,
      catEyeColors: [0xf4f8ff, 0xffc048],
      catEyeSpacing: 12,
      crosswalkBorderHex: null,
      hazardHatch: { bandW: 1.1, pitch: 5.0, inset: 6 },
    },
    startSign: {
      bg: ['#156850', '#135f49', '#115642', '#0f4d3b'],
      border: '#f4f8fc',
      text: '#f6faff',
      label: 'TATSUMI WANGAN',
      accentBar: '#7042d8',
      lampFill: '#c82438',
      checkerStyle: 'standard',
      wanganEtcPanels: true,
      showFlankChevrons: false,
      bezelBg: '#18202c',
    },
    startPortal: {
      variant: 'wanganEtc',
      height: 9.8,
      colMain: 0xd4dce6,
      colTrim: 0x3c4858,
      colW: 0.82,
      steelMetalness: 0.52,
      steelRoughness: 0.36,
      podHex: 0xff2846,
      railLeftHex: 0x7c4dff,
      railRightHex: 0x22e088,
      doubleLegStabilizers: false,
      buttressShoulders: false,
      trussChordThick: [0.36, 0.32],
      craneBeaconHex: null,
    },
    viaduct: { hex: 0x8fa2b8, roughness: 0.72, metalness: 0.22, heroAccent: 0xffbe46 },
    gantry: { bg: 0x14664e, ink: 0xf6faff },
    chevron: { useHolo: false, holoHexOverride: null, bgHex: 0x1c2b3c, arrowHex: 0xf5b828, beaconHex: null },
    brakingBoard: { beaconHex: 0xff9a28, boardHex: 0x16447c, barHex: 0xf4f8fc, compactBeacon: false },
    kiosk: { variant: 'vending', accentHexOverride: 0xffbe46, cabinetHex: 0x7a8490 },
    utility: { cabinetHex: 0xbcc4d0, useGlowRing: true, ringHex: 0xffbe46, capHex: 0xe6a822 },
    canopy: { roofHex: 0x286898, roofAltHex: null, useGlowStrip: true, stripHexOverride: 0xffbe46 },
    splitGore: { variant: 'cushion', baseHex: 0x8892a0, primaryHex: 0xffbe46, altHex: 0x6e42d8, barrelAHex: 0xe8a820, barrelBHex: 0x22262e },
    jumpDressing: {
      variant: 'pylon',
      accentHex: 0xffbe46,
      altHex: 0xe2f2ff,
      panelAHex: 0xd8e2ec,
      panelBHex: 0x384250,
      landingPostHex: 0xc8ced8,
      pylonBodyHex: 0xc8d2de,
      compactApproachBeacon: false,
      singleLandingColor: false,
    },
    barricadeVariant: 'default',
  },

  heritage: {
    id: 'heritage',
    roadTexSeed: 20261242,
    roadDetail: { tileMetres: 3.2, brush: 0, relief: 0.26, roughness: 0.21, nightFill: 0.86 },
    roadBaseHex: '#71675a',
    kerbRoughness: 0.86,
    kerbMetalness: 0.04,
    skyReflectionMode: 'standard',
    hasExpansionJoints: false,
    junctionSignSet: 'generic',
    wet: {
      colA: [0.92, 0.84, 0.70],
      colB: [0.68, 0.78, 0.88],
      colC: [0.86, 0.58, 0.36],
      neonScale: 0.08,
      puddleRough: 0.26,
      dampDarken: 0.76,
    },
    marking: {
      leftEdgeHex: 0xe4dfd2,
      rightEdgeHex: 0xe4dfd2,
      dashPeriod: 7.5,
      dashFill: 0.42,
      brightnessScale: 0.88,
      centerDoubleAmber: false,
      jumpAccentHex: 0xd86048,
      catEyeColors: null,
      catEyeSpacing: 14,
      crosswalkBorderHex: 0xb5503c,
      hazardHatch: { bandW: 1.1, pitch: 5.0, inset: 6 },
    },
    startSign: {
      bg: ['#eee5d3', '#e7decb', '#e0d6c2', '#d8ceb9'],
      border: '#3a2b22',
      text: '#2c2019',
      label: 'SAKURAGI CANAL',
      accentBar: '#b84232',
      lampFill: '#a82e24',
      checkerStyle: 'heritage',
      wanganEtcPanels: false,
      showFlankChevrons: true,
      bezelBg: '#3a2b22',
    },
    startPortal: {
      variant: 'heritageArch',
      height: 9.4,
      colMain: 0x4a3428,
      colTrim: 0xcfa14e,
      colW: 0.72,
      steelMetalness: 0.18,
      steelRoughness: 0.72,
      podHex: 0xff9436,
      railLeftHex: 0xffc66e,
      railRightHex: 0xffc66e,
      doubleLegStabilizers: false,
      buttressShoulders: false,
      trussChordThick: [0.36, 0.32],
      craneBeaconHex: null,
    },
    viaduct: { hex: 0xb8b0a0, roughness: 0.92, metalness: 0.03, heroAccent: 0xcfa14e },
    gantry: { bg: 0x3f2e24, ink: 0xf5ecd8 },
    chevron: { useHolo: false, holoHexOverride: null, bgHex: 0xf2ead8, arrowHex: 0xb84232, beaconHex: null },
    brakingBoard: { beaconHex: 0xffcf78, boardHex: 0xeee5d3, barHex: 0xb84232, compactBeacon: true },
    kiosk: { variant: 'lanternNotice', accentHexOverride: null, cabinetHex: 0xbcb5a6 },
    utility: { cabinetHex: 0xb8b0a0, useGlowRing: false, ringHex: 0x00e8ff, capHex: 0xcfa14e },
    canopy: { roofHex: 0xb54836, roofAltHex: 0x2c425c, useGlowStrip: false, stripHexOverride: null },
    splitGore: { variant: 'heritage', baseHex: 0xbcb5a6, primaryHex: 0xb84232, altHex: 0xcfa14e, barrelAHex: 0xe8a820, barrelBHex: 0x22262e },
    jumpDressing: {
      variant: 'heritage',
      accentHex: 0xffcf78,
      altHex: 0xb84232,
      panelAHex: 0xeee5d3,
      panelBHex: 0xb84232,
      landingPostHex: 0xbcb5a6,
      pylonBodyHex: 0xc8d2de,
      compactApproachBeacon: true,
      singleLandingColor: true,
    },
    barricadeVariant: 'heritage',
  },

  industrial: {
    id: 'industrial',
    roadTexSeed: 20261248,
    roadDetail: { tileMetres: 4.0, brush: 0, relief: 0.39, roughness: 0.29, nightFill: 1.2 },
    roadBaseHex: '#494545',
    kerbRoughness: 0.56,
    kerbMetalness: 0.36,
    skyReflectionMode: 'standard',
    hasExpansionJoints: true,
    junctionSignSet: 'generic',
    wet: {
      colA: [1.0, 0.42, 0.10],
      colB: [0.96, 0.64, 0.20],
      colC: [0.36, 0.44, 0.54],
      neonScale: 0.68,
      puddleRough: 0.11,
      dampDarken: 0.56,
    },
    marking: {
      leftEdgeHex: 0xe87828,
      rightEdgeHex: 0xe8a034,
      dashPeriod: 9.0,
      dashFill: 0.46,
      brightnessScale: 0.94,
      centerDoubleAmber: false,
      jumpAccentHex: 0xff7e24,
      catEyeColors: [0xff7e24, 0xffbe32],
      catEyeSpacing: 14,
      crosswalkBorderHex: null,
      hazardHatch: { bandW: 1.1, pitch: 4.5, inset: 6 },
    },
    startSign: {
      bg: ['#25282e', '#21242a', '#1d2026', '#191c21'],
      border: '#f09424',
      text: '#ffebd0',
      label: 'KAZAN STEELWORKS',
      accentBar: '#e85e1e',
      lampFill: '#ff5218',
      checkerStyle: 'hazard',
      wanganEtcPanels: false,
      showFlankChevrons: true,
      bezelBg: '#18202c',
    },
    startPortal: {
      variant: 'truss',
      height: 10.6,
      colMain: 0x3e393a,
      colTrim: 0x8f462c,
      colW: 1.1,
      steelMetalness: 0.52,
      steelRoughness: 0.36,
      podHex: 0xff4c18,
      railLeftHex: 0xff6a1c,
      railRightHex: 0xffbe2e,
      doubleLegStabilizers: true,
      buttressShoulders: false,
      trussChordThick: [0.52, 0.44],
      craneBeaconHex: 0xff5a18,
    },
    viaduct: { hex: 0x504c4e, roughness: 0.66, metalness: 0.34, heroAccent: 0xff6e1f },
    gantry: { bg: 0x23262c, ink: 0xffc660 },
    chevron: { useHolo: false, holoHexOverride: null, bgHex: 0xf0b220, arrowHex: 0x1b1e24, beaconHex: 0xff6e1f },
    brakingBoard: { beaconHex: 0xff9a28, boardHex: 0x202630, barHex: 0xf2a822, compactBeacon: false },
    kiosk: { variant: 'industrialCabinet', accentHexOverride: null, cabinetHex: 0x8f3a26 },
    utility: { cabinetHex: 0x52565e, useGlowRing: false, ringHex: 0x00e8ff, capHex: 0xe6a822 },
    canopy: { roofHex: 0x4a4e56, roofAltHex: null, useGlowStrip: false, stripHexOverride: null },
    splitGore: { variant: 'barrels', baseHex: 0x4a5058, primaryHex: 0xff9a28, altHex: 0x22262e, barrelAHex: 0xe8a820, barrelBHex: 0x22262e },
    jumpDressing: {
      variant: 'industrialTruss',
      accentHex: 0xff6e1f,
      altHex: 0xffbe2e,
      panelAHex: 0xe8a820,
      panelBHex: 0x5c3a2c,
      landingPostHex: 0x52565e,
      pylonBodyHex: 0xc8d2de,
      compactApproachBeacon: false,
      singleLandingColor: false,
    },
    barricadeVariant: 'industrial',
  },
};

export function getCircuitVisualTheme(theme: RoadSurfaceTheme = 'cyber'): CircuitVisualTheme {
  return CIRCUIT_VISUAL_THEMES[theme] ?? CIRCUIT_VISUAL_THEMES.cyber;
}

/** Builds a `Record<CityDecorator | 'default', T>` map from `CIRCUIT_VISUAL_THEMES` via a theme lookup. */
export function buildDecoratorThemeMap<T>(
  themeForDecorator: (decorator: CityDecorator) => RoadSurfaceTheme,
  pick: (theme: CircuitVisualTheme) => T,
): Readonly<Record<CityDecorator | 'default', T>> {
  const map = { default: pick(CIRCUIT_VISUAL_THEMES.cyber) } as Record<CityDecorator | 'default', T>;
  for (const dec of CITY_DECORATORS) {
    map[dec] = pick(CIRCUIT_VISUAL_THEMES[themeForDecorator(dec)]);
  }
  return map;
}
