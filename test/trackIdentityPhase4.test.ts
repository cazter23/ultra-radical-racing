import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RENDER } from '../src/render/renderConfig';
import { TRACKS } from '../src/tracks/registry';
import { createSection, defaultRoadThemeFor, type CityDecorator } from '../src/track/route';
import { buildStartGantry } from '../src/track/streetStyle';
import { createCityBatches } from '../src/render/cityKit';
import { emitThemedStreetLamp } from '../src/render/networkCity';
import { createCityPropMaterials, GANTRY_THEME_PALETTES } from '../src/render/cityProps';

function stubCanvas() {
  const grad = { addColorStop() {} };
  const context = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineCap: 'butt',
    lineJoin: 'miter',
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    closePath() {},
    fill() {},
    stroke() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    fillText() {},
    createLinearGradient: () => grad,
  };
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
}

describe('Track Identity Phase 4: bespoke start portals, themed lamps & gantry signboard palettes', () => {
  const savedRender = { ...RENDER };

  beforeEach(() => {
    stubCanvas();
  });

  afterEach(() => {
    Object.assign(RENDER, savedRender);
    vi.unstubAllGlobals();
  });

  it('builds 8 distinct Start/Finish portals with >= 6.0 m road clearance above the driving lanes', () => {
    const sp = createSection();
    sp.leftWidth = 8;
    sp.rightWidth = 8;
    sp.leftBarrier = { offset: -8.4, height: 4, thickness: 3 };
    sp.rightBarrier = { offset: 8.4, height: 4, thickness: 3 };
    sp.tx = 0;
    sp.tz = 1;

    const vertCounts = new Set<number>();
    for (const trackDef of TRACKS.filter(t => t.selectable)) {
      const theme = defaultRoadThemeFor(trackDef.cityDecorator);
      const portal = buildStartGantry(sp, theme);
      expect(portal.group.children.length).toBe(4);

      // Verify overhead signboard bottom clears >= 6.0 m above road surface (y = 0)
      const signMesh = portal.group.children[1] as THREE.Mesh;
      const box = new THREE.Box3().setFromObject(signMesh);
      expect(box.min.y, `${trackDef.id} signboard bottom clearance`).toBeGreaterThanOrEqual(6.0);

      const structMesh = portal.group.children[0] as THREE.Mesh;
      vertCounts.add(structMesh.geometry.getAttribute('position').count);

      portal.group.traverse(o => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          if (o.material instanceof THREE.Material) o.material.dispose();
        }
      });
    }
    expect(vertCounts.size).toBeGreaterThanOrEqual(5);
  });

  it('emits circuit-specific street lamp silhouettes & colour temperatures with +0 draw calls', () => {
    const sampleLamp = { x: 10, y0: 0, z: 20, yaw: 0, nx: 1, nz: 0, reach: 1.5, hex: 0xd8f4ff };
    const signatures = new Set<string>();
    for (const trackDef of TRACKS.filter(t => t.selectable)) {
      const batches = createCityBatches();
      emitThemedStreetLamp(batches, sampleLamp, trackDef.cityDecorator, 0);
      expect(batches.glow.length).toBeGreaterThan(0);
      expect(batches.pools.length).toBe(1);
      expect(batches.customMeshes.length).toBe(0);
      const glowH = batches.glow[0].y.toFixed(2);
      const glowHex = batches.glow[0].color?.getHexString() ?? '';
      signatures.add(`${glowH}|${glowHex}|${batches.containers.length}|${batches.dark.length}`);
    }
    expect(signatures.size).toBe(8);
  });

  it('switches overhead gantry signboard palette cleanly across all 8 circuits without growing atlas', () => {
    const props = createCityPropMaterials();
    const bgs = new Set<string>();
    for (const trackDef of TRACKS.filter(t => t.selectable)) {
      const dec = trackDef.cityDecorator as CityDecorator;
      expect(GANTRY_THEME_PALETTES[dec]).toBeDefined();
      props.setGantryTheme(dec);
      bgs.add(props.gantryUniforms.uGantryBg.value.getHexString());
    }
    expect(bgs.size).toBe(8);
    props.dispose();
  });
});
