// Graphics preset policy: GPU classification from the WebGL renderer string, preset resolution
// (URL flag > auto-detect > default) and the drawing-buffer pixel ratio per preset.
// Pure and Node-safe (no DOM / WebGL): main.ts reads the renderer string and passes it in.

export type GfxPreset = 'high' | 'low';
export const GFX_PRESETS: readonly GfxPreset[] = ['high', 'low'];

/** integrated: shared-memory iGPU/APU; software: CPU rasteriser; discrete: everything else we recognise or not. */
export type GpuClass = 'integrated' | 'software' | 'discrete';

/** Ordered rules: the first match wins. Everything unmatched (NVIDIA, Radeon RX, Arc, Apple, unknown) is 'discrete'. */
const GPU_RULES: readonly { test: RegExp; cls: GpuClass }[] = [
  // CPU rasterisers: Chrome's SwiftShader fallback, Mesa llvmpipe/softpipe, Windows' Basic Render Driver.
  { test: /swiftshader|llvmpipe|softpipe|software|basic render/i, cls: 'software' },
  // Intel Arc (discrete A-series) must not fall into the Intel iGPU rule below.
  { test: /\barc\b/i, cls: 'discrete' },
  // Intel iGPUs: UHD, Iris Xe, HD Graphics ("ANGLE (Intel, Intel(R) UHD Graphics 770 ...)", "Mesa Intel(R) ...").
  { test: /intel/i, cls: 'integrated' },
  // AMD APUs: Windows reports "AMD Radeon(TM) Graphics"; older APUs "Radeon Vega 8"; some drivers "Radeon 680M".
  { test: /radeon\s*(\(tm\)\s*)?graphics|radeon\s*(\(tm\)\s*)?vega|radeon\s*(\(tm\)\s*)?\d{3}m\b/i, cls: 'integrated' },
];

export function classifyGpu(renderer: string): GpuClass {
  for (const rule of GPU_RULES) if (rule.test.test(renderer)) return rule.cls;
  return 'discrete';
}

/** Low for integrated and software renderers, High for everything else. */
export function presetForGpu(cls: GpuClass): GfxPreset {
  return cls === 'discrete' ? 'high' : 'low';
}

export function parseGfxPreset(value: string | null | undefined): GfxPreset | null {
  const v = value?.trim().toLowerCase();
  return v === 'high' || v === 'low' ? v : null;
}

export interface GfxChoice {
  preset: GfxPreset;
  /** url: ?gfx= flag; auto: from the renderer string; default: no flag and no renderer string. */
  source: 'url' | 'auto' | 'default';
  gpuClass: GpuClass | null;
}

/**
 * Picks the startup preset: a valid `?gfx=low|high` flag wins, else the GPU class of the renderer
 * string, else High. (The tuning-panel dropdown switches live after this.)
 */
export function resolveGfxPreset(search: string, renderer: string | null): GfxChoice {
  const gpuClass = renderer ? classifyGpu(renderer) : null;
  const fromUrl = parseGfxPreset(new URLSearchParams(search).get('gfx'));
  if (fromUrl) return { preset: fromUrl, source: 'url', gpuClass };
  if (gpuClass) return { preset: presetForGpu(gpuClass), source: 'auto', gpuClass };
  return { preset: 'high', source: 'default', gpuClass };
}

/** Per-preset render settings. Low trades MSAA for FXAA, renders at 0.75 scale and halves the bloom. */
export const GFX_SETTINGS: Record<GfxPreset, { samples: number; fxaa: boolean; renderScale: number; halfBloom: boolean; maxPixels: number }> = {
  high: { samples: 4, fxaa: false, renderScale: 1, halfBloom: false, maxPixels: Infinity },
  // maxPixels caps the drawing buffer (1920×1080) before renderScale, so high-DPI panels cannot multiply the cost.
  low: { samples: 0, fxaa: true, renderScale: 0.75, halfBloom: true, maxPixels: 1920 * 1080 },
};

/** Device pixel ratio cap that applies to every preset (matches the old main.ts `min(dpr, 2)`). */
export const MAX_DPR = 2;

/** Drawing-buffer pixel ratio for a CSS-sized canvas. The DOM HUD is unaffected (it is CSS-sized). */
export function gfxPixelRatio(preset: GfxPreset, dpr: number, cssW: number, cssH: number): number {
  const s = GFX_SETTINGS[preset];
  let pr = Math.min(dpr, MAX_DPR);
  const px = cssW * cssH * pr * pr;
  if (px > s.maxPixels && cssW > 0 && cssH > 0) pr = Math.sqrt(s.maxPixels / (cssW * cssH));
  return pr * s.renderScale;
}
