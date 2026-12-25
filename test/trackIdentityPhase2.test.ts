import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RENDER } from '../src/render/renderConfig';
import { TRACKS } from '../src/tracks/registry';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { buildNetworkCityMesh } from '../src/track/networkCityMesh';
import { defaultRoadThemeFor } from '../src/track/route';
import { MARKING_THEME_SPECS } from '../src/track/roadSurfaceThemes';
import { refreshTrackMaterials } from '../src/track/streetStyle';
import { planNetworkCity } from '../src/render/cityPlan';
import { createNetworkDecor, DrivableLookup } from '../src/render/networkDecor';

function stubCanvas() {
  const context = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    fillRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
  };
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
}

describe('Track Identity Phase 2: road paint dialects, cat-eyes, jump chevrons & split-gore attenuators', () => {
  const savedRender = { ...RENDER };

  beforeEach(() => {
    stubCanvas();
  });

  afterEach(() => {
    Object.assign(RENDER, savedRender);
    vi.unstubAllGlobals();
  });

  it('emits circuit-specific accent markings (ETC/optical/hazard/jump chevrons) and cat-eyes where configured', () => {
    for (const trackDef of TRACKS.filter(t => t.selectable)) {
      const route = trackDef.build() as NetworkRoute;
      const theme = defaultRoadThemeFor(trackDef.cityDecorator);
      const spec = MARKING_THEME_SPECS[theme];
      const group = buildNetworkCityMesh(route, { placeholderBarricades: false, placeholderViaducts: false });

      // All 8 circuits have either jumps or themed accent stripes -> network-accent-markings present
      const accentMark = group.getObjectByName('network-accent-markings') as THREE.Mesh | undefined;
      expect(accentMark, `${trackDef.id} should emit network-accent-markings`).toBeDefined();
      expect(accentMark!.geometry.getAttribute('position').count).toBeGreaterThan(0);

      const catEyes = group.getObjectByName('network-catseyes') as THREE.InstancedMesh | undefined;
      if (spec.catEyeColors) {
        expect(catEyes, `${trackDef.id} should emit network-catseyes`).toBeDefined();
        expect(catEyes!.count).toBeGreaterThan(20);
      } else {
        expect(catEyes, `${trackDef.id} should omit network-catseyes`).toBeUndefined();
      }

      // Live reflectorBrightness sync toggles cat-eyes visibility cleanly
      RENDER.reflectorBrightness = 0;
      refreshTrackMaterials();
      if (catEyes) expect((catEyes.material as THREE.MeshBasicMaterial).visible).toBe(false);
      RENDER.reflectorBrightness = 1.0;
      refreshTrackMaterials();
      if (catEyes) expect((catEyes.material as THREE.MeshBasicMaterial).visible).toBe(true);
    }
  });

  it('places split-gore crash attenuators strictly clear of drivable lanes at legal split forks', () => {
    const splitCircuits = TRACKS.filter(t => t.selectable && t.id !== 'c1-shinkai-bay');
    for (const trackDef of splitCircuits) {
      const route = trackDef.build() as NetworkRoute;
      const decor = createNetworkDecor(route, RENDER.citySeed);
      planNetworkCity(route, { seed: RENDER.citySeed, reserve: (g, r) => decor.reserve(g, r) });
      const plan = decor.plan!;
      const splitCount = route.definition.legalSplits?.length ?? 0;
      expect(splitCount).toBeGreaterThan(0);
      expect(plan.splitGores.length, `${trackDef.id} should place at least one split gore`).toBeGreaterThan(0);

      const drivable = new DrivableLookup(route);
      for (const gore of plan.splitGores) {
        expect(drivable.clearance(gore.x, gore.z)).toBeGreaterThanOrEqual(0.85);
      }
    }
  });
});
