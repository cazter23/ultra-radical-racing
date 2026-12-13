import { describe, expect, it } from 'vitest';
import { BIOME_PALETTES, BIOME_THEME_IDS, LOOK_PRESET_IDS, LOOK_PRESETS } from '../src/render/lookPresets';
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
});
