// Barrier visual theme data and specs shared across circuits (P0.3B).
// Pure plain data: NO Three.js, DOM, or WebGL imports.
import type { BarrierTheme } from './route';

export interface BarrierTrimMaterialSpec {
  readonly color: number;
  readonly metalness: number;
  readonly roughness: number;
}

export interface SoundwallThemeSpec {
  readonly glassHex: number;
  readonly glassOpacity: number;
  readonly postHex: number;
}

export interface DelineatorThemeSpec {
  readonly hSize: readonly [number, number, number];
  readonly rSize: readonly [number, number, number];
  readonly leftHex: number;
  readonly rightHex: number;
  readonly spacing: number;
}

export interface GuardrailGeometrySpec {
  readonly curbH: number;
  readonly beamBot: number;
  readonly beamTop: number;
  readonly beamThick: number;
  readonly uBot: number;
  readonly uTop: number;
  readonly postHex: number;
  readonly topFlangeHex: number | null;
}

export interface SolidBarrierGeometrySpec {
  /** Null falls back to BARRIER_TOP_W / BARRIER_BASE_W in networkBarrierMesh.ts. */
  readonly topW: number | null;
  readonly baseW: number | null;
  readonly trimStyle: 'cyber' | 'shuto' | 'harbour' | 'metro' | 'dam' | 'heritage';
}

export interface BarrierAccentSpec {
  readonly leftHex: number;
  readonly rightHex: number;
  readonly stripOffset: number;
  readonly stripH: number;
}

export interface BarrierVisualTheme {
  readonly id: BarrierTheme;
  /** Null uses the caller-provided TRACK.wallHeight. */
  readonly wallHeight: number | null;
  readonly wallRoughness: number;
  readonly wallMetalness: number;
  readonly profileKind: 'guardrail' | 'solid';
  readonly guardrail: GuardrailGeometrySpec | null;
  readonly solid: SolidBarrierGeometrySpec | null;
  readonly trimMaterial: BarrierTrimMaterialSpec;
  readonly soundwall: SoundwallThemeSpec;
  readonly delineator: DelineatorThemeSpec;
  /** Null omits the glowing barrier-top accent strip (heritage Old Town). */
  readonly accent: BarrierAccentSpec | null;
}

const REFLECTOR_AMBER = 0xffbe38;
const REFLECTOR_WHITE = 0xf2f7ff;

export const BARRIER_VISUAL_THEMES: Readonly<Record<BarrierTheme, BarrierVisualTheme>> = {
  cyber: {
    id: 'cyber',
    wallHeight: null,
    wallRoughness: 0.86,
    wallMetalness: 0.04,
    profileKind: 'solid',
    guardrail: null,
    solid: { topW: null, baseW: null, trimStyle: 'cyber' },
    trimMaterial: { color: 0x455060, metalness: 0.62, roughness: 0.34 },
    soundwall: { glassHex: 0x7ec4ea, glassOpacity: 0.34, postHex: 0x9aa8bc },
    delineator: { hSize: [0.055, 0.14, 0.42], rSize: [0.03, 0.075, 0.32], leftHex: REFLECTOR_AMBER, rightHex: REFLECTOR_WHITE, spacing: 10 },
    accent: { leftHex: 0x00e8ff, rightHex: 0xff36c6, stripOffset: 0.16, stripH: 0.05 },
  },
  touge: {
    id: 'touge',
    wallHeight: 0.90,
    wallRoughness: 0.36,
    wallMetalness: 0.56,
    profileKind: 'guardrail',
    guardrail: { curbH: 0.24, beamBot: 0.44, beamTop: 0.88, beamThick: 0.16, uBot: 0.32, uTop: 0.96, postHex: 0xc2ccd8, topFlangeHex: null },
    solid: null,
    trimMaterial: { color: 0x9aa4b2, metalness: 0.68, roughness: 0.32 },
    soundwall: { glassHex: 0x8aa8bc, glassOpacity: 0.30, postHex: 0x9ca6b4 },
    delineator: { hSize: [0.06, 0.24, 0.18], rSize: [0.034, 0.16, 0.12], leftHex: 0xff3e36, rightHex: REFLECTOR_WHITE, spacing: 8 },
    accent: { leftHex: 0xff4c3b, rightHex: 0xf4f7fb, stripOffset: 0.12, stripH: 0.05 },
  },
  harbour: {
    id: 'harbour',
    wallHeight: 1.02,
    wallRoughness: 0.86,
    wallMetalness: 0.14,
    profileKind: 'solid',
    guardrail: null,
    solid: { topW: null, baseW: null, trimStyle: 'harbour' },
    trimMaterial: { color: 0x8d9aa8, metalness: 0.60, roughness: 0.38 },
    soundwall: { glassHex: 0x627484, glassOpacity: 0.40, postHex: 0x7c8896 },
    delineator: { hSize: [0.08, 0.18, 0.26], rSize: [0.04, 0.11, 0.20], leftHex: 0xff8c1a, rightHex: 0xffc832, spacing: 10 },
    accent: { leftHex: 0xf5a623, rightHex: 0x46b8d4, stripOffset: 0.16, stripH: 0.05 },
  },
  shuto: {
    id: 'shuto',
    wallHeight: 0.94,
    wallRoughness: 0.86,
    wallMetalness: 0.04,
    profileKind: 'solid',
    guardrail: null,
    solid: { topW: null, baseW: null, trimStyle: 'shuto' },
    trimMaterial: { color: 0xb6c0cc, metalness: 0.66, roughness: 0.30 },
    soundwall: { glassHex: 0x6b92ad, glassOpacity: 0.34, postHex: 0xb4c0ce },
    delineator: { hSize: [0.055, 0.15, 0.46], rSize: [0.03, 0.085, 0.36], leftHex: REFLECTOR_AMBER, rightHex: REFLECTOR_WHITE, spacing: 10 },
    accent: { leftHex: 0xffb840, rightHex: 0xeaf4ff, stripOffset: 0.16, stripH: 0.05 },
  },
  metro: {
    id: 'metro',
    wallHeight: 0.98,
    wallRoughness: 0.62,
    wallMetalness: 0.32,
    profileKind: 'solid',
    guardrail: null,
    solid: { topW: null, baseW: null, trimStyle: 'metro' },
    trimMaterial: { color: 0x3b434f, metalness: 0.58, roughness: 0.36 },
    soundwall: { glassHex: 0xb89668, glassOpacity: 0.34, postHex: 0x3e4652 },
    delineator: { hSize: [0.05, 0.12, 0.48], rSize: [0.028, 0.07, 0.38], leftHex: 0xf2b824, rightHex: REFLECTOR_WHITE, spacing: 10 },
    accent: { leftHex: 0xf2b824, rightHex: 0xeaf4ff, stripOffset: 0.16, stripH: 0.05 },
  },
  dam: {
    id: 'dam',
    wallHeight: 1.04,
    wallRoughness: 0.86,
    wallMetalness: 0.04,
    profileKind: 'solid',
    guardrail: null,
    solid: { topW: null, baseW: null, trimStyle: 'dam' },
    trimMaterial: { color: 0x3b4450, metalness: 0.54, roughness: 0.44 },
    soundwall: { glassHex: 0x7c8e9e, glassOpacity: 0.34, postHex: 0x606b78 },
    delineator: { hSize: [0.06, 0.16, 0.40], rSize: [0.032, 0.09, 0.30], leftHex: 0xffaa30, rightHex: 0xcceeff, spacing: 10 },
    accent: { leftHex: 0xffa638, rightHex: 0x70d8ec, stripOffset: 0.16, stripH: 0.05 },
  },
  heritage: {
    id: 'heritage',
    wallHeight: 0.90,
    wallRoughness: 0.90,
    wallMetalness: 0.04,
    profileKind: 'solid',
    guardrail: null,
    solid: { topW: 0.44, baseW: 0.48, trimStyle: 'heritage' },
    trimMaterial: { color: 0xffffff, metalness: 0.25, roughness: 0.56 },
    soundwall: { glassHex: 0x94a8b0, glassOpacity: 0.28, postHex: 0x4e4842 },
    delineator: { hSize: [0.045, 0.10, 0.22], rSize: [0.024, 0.055, 0.16], leftHex: 0xe0a64c, rightHex: 0xf0e4cc, spacing: 14 },
    accent: null,
  },
  industrial: {
    id: 'industrial',
    wallHeight: 1.04,
    wallRoughness: 0.54,
    wallMetalness: 0.44,
    profileKind: 'guardrail',
    guardrail: { curbH: 0.34, beamBot: 0.52, beamTop: 1.02, beamThick: 0.24, uBot: 0.26, uTop: 0.98, postHex: 0x8c644e, topFlangeHex: 0x9a8c7e },
    solid: null,
    trimMaterial: { color: 0x5c3e32, metalness: 0.52, roughness: 0.50 },
    soundwall: { glassHex: 0x5c6874, glassOpacity: 0.42, postHex: 0x685046 },
    delineator: { hSize: [0.08, 0.18, 0.26], rSize: [0.04, 0.11, 0.20], leftHex: 0xff741c, rightHex: 0xffc230, spacing: 10 },
    accent: { leftHex: 0xff6e1f, rightHex: 0xffbe2e, stripOffset: 0.14, stripH: 0.065 },
  },
};

export function getBarrierVisualTheme(theme: BarrierTheme = 'cyber'): BarrierVisualTheme {
  return BARRIER_VISUAL_THEMES[theme] ?? BARRIER_VISUAL_THEMES.cyber;
}
