import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { defaultBarrierThemeFor, type TunnelTheme } from '../src/track/route';
import { createCityBatches } from '../src/render/cityKit';
import { emitNeonTunnel, type RouteFrame } from '../src/render/infrastructure';
import { TATSUMI_WANGAN_TRACK } from '../src/track/tatsumiWanganDef';
import { SAKURAGI_CANAL_TRACK } from '../src/track/sakuragiCanalDef';

function sampleStraightFrames(count = 12): RouteFrame[] {
  return Array.from({ length: count }, (_, i) => ({
    x: 0,
    y: 0,
    z: i * 8,
    tx: 0,
    tz: 1,
    rx: -1,
    rz: 0,
    leftOuter: 8.5,
    rightOuter: 8.5,
  }));
}

describe('Visual Polish V2 Phase B — Unique Road Borders & Bespoke Tunnel Themes', () => {
  it('assigns distinct road border themes across circuits', () => {
    expect(defaultBarrierThemeFor('shinkai-bay')).toBe('cyber');
    expect(defaultBarrierThemeFor('kurogane-ridge')).toBe('touge');
    expect(defaultBarrierThemeFor('minato-interchange')).toBe('harbour');
    expect(defaultBarrierThemeFor('yotsuba-metro')).toBe('metro');
    expect(defaultBarrierThemeFor('tatsumi-wangan')).toBe('shuto');
    expect(defaultBarrierThemeFor('arashi-dam')).toBe('dam');
    expect(defaultBarrierThemeFor('sakuragi-canal')).toBe('heritage');
    expect(defaultBarrierThemeFor('kazan-steelworks')).toBe('industrial');
  });

  it('builds distinct tunnel vault geometry & shaders for cyber, immersed, and masonry themes', () => {
    const frames = sampleStraightFrames(12);
    const themes: TunnelTheme[] = ['cyber', 'immersed', 'masonry'];
    const keys = new Set<string>();
    const glowCounts: Record<TunnelTheme, number> = { cyber: 0, immersed: 0, masonry: 0 };

    for (const theme of themes) {
      const batches = createCityBatches();
      emitNeonTunnel(batches, frames, 0x00e8ff, 0xff36c6, {
        portalStyle: 'architectural',
        laneCount: 3,
        archHeadroom: 8.2,
        tunnelTheme: theme,
      });
      const vault = batches.customMeshes.find(m => m.name === `tunnel-vault-${theme}`);
      expect(vault, `expected tunnel-vault-${theme}`).toBeDefined();
      const mat = vault!.material as THREE.MeshStandardMaterial;
      const key = mat.customProgramCacheKey();
      expect(key).toContain(`urr-tunnel-vault-v2-${theme}-`);
      keys.add(key);
      glowCounts[theme] = batches.glow.length;
      vault!.geometry.dispose();
      mat.dispose();
    }

    expect(keys.size).toBe(3);
    // Masonry canal underpass uses warm wall sconces & stone headwalls, far fewer glow cubes than cyber arches
    expect(glowCounts.masonry).toBeLessThan(glowCounts.cyber);
  });

  it('assigns immersed theme to Tatsumi s3ImmersedTube and masonry theme to Sakuragi canalUnderpass', () => {
    const tatsumiEdge = TATSUMI_WANGAN_TRACK.edges.find(e => e.tunnels?.length);
    expect(tatsumiEdge?.tunnels?.[0].tunnelTheme).toBe('immersed');
    const sakuragiEdge = SAKURAGI_CANAL_TRACK.edges.find(e => e.tunnels?.length);
    expect(sakuragiEdge?.tunnels?.[0].tunnelTheme).toBe('masonry');
  });
});
