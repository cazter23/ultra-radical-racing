import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RENDER } from '../src/render/renderConfig';
import { TRACKS } from '../src/tracks/registry';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { buildNetworkCityMesh } from '../src/track/networkCityMesh';
import { defaultRoadThemeFor, type RoadSurfaceTheme } from '../src/track/route';
import { WET_SURFACE_SPECS } from '../src/track/roadSurfaceThemes';
import { createKerbTexture, createRoadTexture, createStreetMaterials, refreshTrackMaterials } from '../src/track/streetStyle';

function stubCanvas() {
  const fills: string[] = [];
  const context = {
    set fillStyle(v: string) { fills.push(v); },
    get fillStyle() { return fills[fills.length - 1] ?? '#000'; },
    strokeStyle: '#000',
    lineWidth: 1,
    fillRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
  };
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
  return fills;
}

describe('Track Identity Phase 1: per-circuit road surfaces, wet palettes, kerbs & edge overlays', () => {
  const savedRender = { ...RENDER };
  let fills: string[] = [];

  beforeEach(() => {
    fills = stubCanvas();
  });

  afterEach(() => {
    Object.assign(RENDER, savedRender);
    vi.unstubAllGlobals();
  });

  it('maps all 8 playable circuits to 8 unique RoadSurfaceTheme values', () => {
    const playable = TRACKS.filter(t => t.selectable);
    expect(playable.length).toBe(8);
    const themes = playable.map(t => defaultRoadThemeFor(t.cityDecorator));
    expect(new Set(themes).size).toBe(8);
    for (const th of themes) {
      expect(WET_SURFACE_SPECS[th]).toBeDefined();
    }
  });

  it('generates distinct stub-safe road & kerb textures and unique shader cache keys for all 8 themes', () => {
    const themes: RoadSurfaceTheme[] = ['cyber', 'touge', 'harbour', 'dam', 'metro', 'wangan', 'heritage', 'industrial'];
    const cacheKeys = new Set<string>();
    const roadBaseFills = new Set<string>();
    const kerbBaseFills = new Set<string>();

    for (const th of themes) {
      const i0 = fills.length;
      const roadTex = createRoadTexture(th);
      roadBaseFills.add(fills[i0]);
      roadTex.dispose();

      const k0 = fills.length;
      const kerbTex = createKerbTexture(th);
      kerbBaseFills.add(fills[k0]);
      kerbTex.dispose();

      const mats = createStreetMaterials(false, th === 'touge' ? 'coastal' : 'standard', 'cyber', th);
      cacheKeys.add(mats.roadMat.customProgramCacheKey());
      for (const m of Object.values(mats)) {
        if (m instanceof THREE.Material) m.dispose();
      }
    }

    expect(cacheKeys.size).toBe(8);
    expect(roadBaseFills.size).toBe(8);
    expect(kerbBaseFills.size).toBeGreaterThanOrEqual(7);
  });

  it('emits expected per-edge surface inlays and bridge expansion joints across the 8 circuits cleanly', () => {
    const expectedOverlays: Record<string, string[]> = {
      'c1-shinkai-bay': [],
      'c2-kurogane-ridge': ['network-surface-overlay-expansionJoints'],
      'c3-minato-interchange': ['network-surface-overlay-freightRails', 'network-surface-overlay-expansionJoints'],
      'c4-arashi-dam': ['network-surface-overlay-concreteDeck', 'network-surface-overlay-expansionJoints'],
      'c5-yotsuba-metro': ['network-surface-overlay-steelGrate'],
      'c6-tatsumi-wangan': ['network-surface-overlay-expansionJoints'],
      'c7-sakuragi-canal': ['network-surface-overlay-tramRails', 'network-surface-overlay-cobble'],
      'c8-kazan-steelworks': ['network-surface-overlay-freightRails', 'network-surface-overlay-steelGrate', 'network-surface-overlay-expansionJoints'],
    };

    for (const trackDef of TRACKS.filter(t => t.selectable)) {
      const route = trackDef.build() as NetworkRoute;
      const group = buildNetworkCityMesh(route, { placeholderBarricades: false, placeholderViaducts: false });

      for (const meshName of expectedOverlays[trackDef.id]) {
        const mesh = group.getObjectByName(meshName) as THREE.Mesh | undefined;
        expect(mesh, `${trackDef.id} should contain ${meshName}`).toBeDefined();
        expect(mesh!.geometry.getAttribute('position').count).toBeGreaterThan(0);
        expect(mesh!.userData.noShadowCast).toBe(true);
      }

      // Live RENDER sync updates overlay materials without throwing
      RENDER.roadBrightness = 0.85;
      refreshTrackMaterials();
      const road = group.getObjectByName('network-road') as THREE.Mesh;
      expect((road.material as THREE.MeshStandardMaterial).color.r).toBeCloseTo(0.85, 2);
    }
  });
});
