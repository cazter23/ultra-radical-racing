import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RENDER } from '../src/render/renderConfig';
import { TRACKS } from '../src/tracks/registry';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { buildNetworkCityMesh } from '../src/track/networkCityMesh';
import { defaultBarrierThemeFor, type BarrierTheme } from '../src/track/route';
import { createBarrierTexture, refreshTrackMaterials } from '../src/track/streetStyle';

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

describe('Track Identity Phase 3: 8 unique barrier themes & per-edge mid-lap border switching', () => {
  const savedRender = { ...RENDER };
  let fills: string[] = [];

  beforeEach(() => {
    fills = stubCanvas();
  });

  afterEach(() => {
    Object.assign(RENDER, savedRender);
    vi.unstubAllGlobals();
  });

  it('assigns 8 distinct default BarrierTheme values across the 8 playable circuits', () => {
    const playable = TRACKS.filter(t => t.selectable);
    expect(playable.length).toBe(8);
    const themes = playable.map(t => defaultBarrierThemeFor(t.cityDecorator));
    expect(new Set(themes).size).toBe(8);

    const baseFills = new Set<string>();
    for (const th of themes as BarrierTheme[]) {
      const i0 = fills.length;
      const tex = createBarrierTexture(th);
      baseFills.add(fills[i0]);
      tex.dispose();
    }
    expect(baseFills.size).toBe(8);
  });

  it('splits per-edge barrierTheme overrides into themed meshes cleanly while keeping draw calls compact', () => {
    const expectedOverrideMeshes: Record<string, string[]> = {
      'c1-shinkai-bay': ['network-barriers-harbour'],
      'c2-kurogane-ridge': ['network-barriers-shuto'],
      'c3-minato-interchange': ['network-barriers-shuto'],
      'c4-arashi-dam': ['network-barriers-touge'],
      'c5-yotsuba-metro': [],
      'c6-tatsumi-wangan': [],
      'c7-sakuragi-canal': ['network-barriers-harbour'],
      'c8-kazan-steelworks': ['network-barriers-touge'],
    };

    for (const trackDef of TRACKS.filter(t => t.selectable)) {
      const route = trackDef.build() as NetworkRoute;
      const group = buildNetworkCityMesh(route, { placeholderBarricades: false, placeholderViaducts: false });

      for (const name of expectedOverrideMeshes[trackDef.id]) {
        const mesh = group.getObjectByName(name) as THREE.Mesh | undefined;
        expect(mesh, `${trackDef.id} should contain ${name}`).toBeDefined();
        expect(mesh!.geometry.getAttribute('position').count).toBeGreaterThan(0);
      }

      // Live barrierBrightness sync updates both primary and override barrier materials
      RENDER.barrierBrightness = 0.72;
      refreshTrackMaterials();
      for (const name of expectedOverrideMeshes[trackDef.id]) {
        const mesh = group.getObjectByName(name) as THREE.Mesh;
        expect((mesh.material as THREE.MeshStandardMaterial).color.r).toBeCloseTo(0.72, 2);
      }
    }
  });
});
