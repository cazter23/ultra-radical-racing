import { describe, expect, it } from 'vitest';
import {
  BIOME_PALETTES,
  BIOME_THEME_IDS,
  LOOK_PRESET_IDS,
  LOOK_PRESETS,
  resolveTrackLookPreset,
  resolveTrackSkyAccent,
} from '../src/render/lookPresets';
import { RENDER } from '../src/render/renderConfig';

const HEX_RE = /^#[0-9a-f]{6}$/i;

describe('city look presets & biome themes (Node-safe)', () => {
  it('matches default RENDER values for the night preset', () => {
    const night = LOOK_PRESETS.night;
    expect(RENDER.lookPreset).toBe('night');
    expect(RENDER.cityBiome).toBe('neoTokyo');
    for (const [k, v] of Object.entries(night)) {
      expect((RENDER as Record<string, unknown>)[k]).toEqual(v);
    }
  });

  it('defines valid finite parameters, hex colours and sub-bloom road markings across all presets', () => {
    for (const id of LOOK_PRESET_IDS) {
      const p = LOOK_PRESETS[id];
      for (const [k, v] of Object.entries(p)) {
        if (typeof v === 'number') {
          expect(Number.isFinite(v), `${id}.${k} must be finite`).toBe(true);
        } else {
          expect(v, `${id}.${k} must be #rrggbb`).toMatch(HEX_RE);
        }
      }
      expect(p.roadWetness).toBeGreaterThanOrEqual(0);
      expect(p.roadWetness).toBeLessThanOrEqual(1);
      expect(p.vignetteStrength).toBeGreaterThanOrEqual(0);
      expect(p.vignetteStrength).toBeLessThanOrEqual(1);
      expect(p.markingBrightness, `${id} markings must stay under bloom threshold`).toBeLessThan(p.bloomThreshold);
      expect(p.gantrySignBrightness, `${id} gantry signs must stay under bloom threshold`).toBeLessThan(p.bloomThreshold);
    }
    expect(LOOK_PRESETS.night.nightGlow).toBeGreaterThan(LOOK_PRESETS.daylight.nightGlow);
    expect(LOOK_PRESETS.night.roadWetness).toBeGreaterThan(LOOK_PRESETS.daylight.roadWetness);
    expect(LOOK_PRESETS.dusk.lampPoolStrength).toBeGreaterThan(LOOK_PRESETS.daylight.lampPoolStrength);
  });

  it('defines valid swappable biome palettes', () => {
    for (const id of BIOME_THEME_IDS) {
      const b = BIOME_PALETTES[id];
      expect(b.claddingShift).toMatch(HEX_RE);
      expect(b.glassShift).toMatch(HEX_RE);
      expect(b.pavementBase).toMatch(HEX_RE);
      expect(b.palmShare).toBeGreaterThanOrEqual(0);
      expect(b.palmShare).toBeLessThanOrEqual(1);
    }
  });

  it('resolves track-local atmosphere without mutating shared presets and preserves time-of-day legibility', () => {
    const baseNightSnap = { ...LOOK_PRESETS.night };
    const baseDuskSnap = { ...LOOK_PRESETS.dusk };
    const baseDaySnap = { ...LOOK_PRESETS.daylight };

    const decorators = [
      undefined,
      'sakuragi-canal',
      'kazan-steelworks',
      'kurogane-ridge',
      'arashi-dam',
      'yotsuba-metro',
      'minato-interchange',
      'shinkai-bay',
    ] as const;
    for (const dec of decorators) {
      for (const id of LOOK_PRESET_IDS) {
        const resolved = resolveTrackLookPreset(id, dec);
        expect(resolved).not.toBe(LOOK_PRESETS[id]);
        for (const [k, v] of Object.entries(resolved)) {
          if (typeof v === 'number') expect(Number.isFinite(v), `${dec}/${id}.${k}`).toBe(true);
          else expect(v, `${dec}/${id}.${k}`).toMatch(HEX_RE);
        }
        expect(resolved.markingBrightness).toBeLessThan(resolved.bloomThreshold);
        expect(resolved.gantrySignBrightness).toBeLessThan(resolved.bloomThreshold);
      }
      const accent = resolveTrackSkyAccent(dec);
      expect(accent.nightHorizonA.every(Number.isFinite)).toBe(true);
      expect(accent.nightHorizonB.every(Number.isFinite)).toBe(true);
    }

    // Showroom / default (undefined decorator) matches base presets exactly
    expect(resolveTrackLookPreset('night', undefined)).toEqual(LOOK_PRESETS.night);
    // Shared presets remain completely unmutated
    expect(LOOK_PRESETS.night).toEqual(baseNightSnap);
    expect(LOOK_PRESETS.dusk).toEqual(baseDuskSnap);
    expect(LOOK_PRESETS.daylight).toEqual(baseDaySnap);

    // Manual daylight on C8 still reads as bright daylight; manual night on C7 still reads as night
    const kazanDay = resolveTrackLookPreset('daylight', 'kazan-steelworks');
    expect(kazanDay.nightGlow).toBe(0);
    expect(kazanDay.sunIntensity).toBeGreaterThan(2.5);

    const sakuragiNight = resolveTrackLookPreset('night', 'sakuragi-canal');
    expect(sakuragiNight.nightGlow).toBeGreaterThanOrEqual(0.9);

    // C8 dusk shifts from pink/magenta toward smoke-darkened ember red (R > B on horizon)
    const kazanDusk = resolveTrackLookPreset('dusk', 'kazan-steelworks');
    const kdR = parseInt(kazanDusk.skyHorizon.slice(1, 3), 16);
    const kdB = parseInt(kazanDusk.skyHorizon.slice(5, 7), 16);
    expect(kdR).toBeGreaterThan(kdB * 2);

    // C2 night has pale blue pre-dawn horizon (B > R) brighter than dark upper sky
    const kuroNight = resolveTrackLookPreset('night', 'kurogane-ridge');
    const knHorizB = parseInt(kuroNight.skyHorizon.slice(5, 7), 16);
    const knHorizR = parseInt(kuroNight.skyHorizon.slice(1, 3), 16);
    const knTopB = parseInt(kuroNight.skyTop.slice(5, 7), 16);
    expect(knHorizB).toBeGreaterThan(knHorizR);
    expect(knHorizB).toBeGreaterThan(knTopB * 2);
  });
});
