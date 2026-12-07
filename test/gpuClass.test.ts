import { describe, expect, it } from 'vitest';
import { classifyGpu, gfxPixelRatio, presetForGpu, resolveGfxPreset } from '../src/render/gpuClass';

// Real UNMASKED_RENDERER_WEBGL strings (Chrome/ANGLE on Windows unless noted).
const GPUS = {
  uhd770: 'ANGLE (Intel, Intel(R) UHD Graphics 770 (0x00004680) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  irisXe: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  irisXeMesa: 'Mesa Intel(R) Xe Graphics (TGL GT2)',
  arcA770: 'ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics (0x000056A0) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  rtx3060: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  radeon680m: 'ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001681) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  radeon680mNamed: 'ANGLE (AMD, AMD Radeon 680M (0x00001681) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  vega8: 'ANGLE (AMD, AMD Radeon(TM) Vega 8 Graphics (0x000015D8) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  rx6700xt: 'ANGLE (AMD, AMD Radeon RX 6700 XT (0x000073DF) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  swiftshader: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
  llvmpipe: 'llvmpipe (LLVM 15.0.7, 256 bits)',
  basicRender: 'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  appleM2: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)',
  appleM2Safari: 'Apple GPU',
  unknown: 'Totally New GPU 9000',
};

describe('classifyGpu', () => {
  const cases: [keyof typeof GPUS, string, 'high' | 'low'][] = [
    ['uhd770', 'integrated', 'low'],
    ['irisXe', 'integrated', 'low'],
    ['irisXeMesa', 'integrated', 'low'],
    ['arcA770', 'discrete', 'high'],
    ['rtx3060', 'discrete', 'high'],
    ['radeon680m', 'integrated', 'low'],
    ['radeon680mNamed', 'integrated', 'low'],
    ['vega8', 'integrated', 'low'],
    ['rx6700xt', 'discrete', 'high'],
    ['swiftshader', 'software', 'low'],
    ['llvmpipe', 'software', 'low'],
    ['basicRender', 'software', 'low'],
    ['appleM2', 'discrete', 'high'],
    ['appleM2Safari', 'discrete', 'high'],
    ['unknown', 'discrete', 'high'],
  ];
  for (const [key, cls, preset] of cases) {
    it(`${key} -> ${cls} / ${preset}`, () => {
      expect(classifyGpu(GPUS[key])).toBe(cls);
      expect(presetForGpu(classifyGpu(GPUS[key]))).toBe(preset);
    });
  }
});

describe('resolveGfxPreset', () => {
  it('URL flag beats auto-detect, both ways', () => {
    expect(resolveGfxPreset('?gfx=high', GPUS.uhd770)).toMatchObject({ preset: 'high', source: 'url', gpuClass: 'integrated' });
    expect(resolveGfxPreset('?track=junction&gfx=LOW&mute', GPUS.rtx3060)).toMatchObject({ preset: 'low', source: 'url' });
  });
  it('auto-detects when there is no valid flag', () => {
    expect(resolveGfxPreset('?mute', GPUS.uhd770)).toEqual({ preset: 'low', source: 'auto', gpuClass: 'integrated' });
    expect(resolveGfxPreset('?gfx=ultra', GPUS.rtx3060)).toEqual({ preset: 'high', source: 'auto', gpuClass: 'discrete' });
    expect(resolveGfxPreset('', GPUS.swiftshader)).toMatchObject({ preset: 'low', source: 'auto' });
  });
  it('defaults to High without a flag or a renderer string', () => {
    expect(resolveGfxPreset('', null)).toEqual({ preset: 'high', source: 'default', gpuClass: null });
    expect(resolveGfxPreset('?gfx=low', null)).toMatchObject({ preset: 'low', source: 'url' });
  });
});

describe('gfxPixelRatio', () => {
  it('High keeps min(dpr, 2) and no pixel cap', () => {
    expect(gfxPixelRatio('high', 1, 1920, 1080)).toBe(1);
    expect(gfxPixelRatio('high', 3, 1280, 800)).toBe(2);
  });
  it('Low renders at 0.75 of a drawing buffer capped at 1920x1080', () => {
    expect(gfxPixelRatio('low', 1, 1920, 1080)).toBeCloseTo(0.75);
    expect(gfxPixelRatio('low', 1, 1280, 720)).toBeCloseTo(0.75); // under the cap
    // 1440p laptop panel at DPR 1.5 -> capped to 1080p worth of pixels, then x0.75
    const pr = gfxPixelRatio('low', 1.5, 1707, 960);
    const px = 1707 * 960 * (pr / 0.75) ** 2;
    expect(px).toBeCloseTo(1920 * 1080, -2);
  });
});
