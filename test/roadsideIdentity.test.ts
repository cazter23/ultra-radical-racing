import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCityBatches } from '../src/render/cityKit';
import { edgeFrame } from '../src/render/cityPlanning';
import { emitGalleryRoadside, ridgeCutProfiles } from '../src/render/districtPasses/kuroganeRoadside';
import { emitFestivalLights, paveSakuragiFrontage } from '../src/render/districtPasses/sakuragiRoadside';
import { disposeScene } from '../src/render/disposeScene';
import { Harbour } from '../src/render/harbourArt';
import { KUROGANE_RIDGE_TRACK } from '../src/track/kuroganeRidgeDef';
import { buildNetworkCityMesh } from '../src/track/networkCityMesh';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { SAKURAGI_CANAL_TRACK } from '../src/track/sakuragiCanalDef';
import { stubCanvas } from './canvasStub';
import { checkGeometryRoadClearance } from './circuitTestHelpers';

afterEach(() => vi.unstubAllGlobals());

describe('Roadside pilot placement', () => {
  it('keeps the gallery drainage and masonry uphill and all three rock cuts on low', () => {
    const route = new NetworkRoute(KUROGANE_RIDGE_TRACK);
    const edge = route.edgeById('s2CliffGallery')!;
    const h = new Harbour();
    emitGalleryRoadside(h, edge, true);
    const { geometry } = h.finish();
    try {
      checkGeometryRoadClearance(route, geometry, 'gallery drain and masonry', { indexedEdgeSamples: true });
      const f = edgeFrame(edge, 15, 0, 0);
      const p = geometry.attributes.position;
      const near = Array.from({ length: p.count }, (_, i) => i).filter(i =>
        Math.abs((p.getX(i) - f.x) * f.tx + (p.getZ(i) - f.z) * f.tz) < 3 &&
        Math.hypot(p.getX(i) - f.x, p.getZ(i) - f.z) < 12);
      expect(near.length).toBeGreaterThan(12);
      expect(near.every(i => (p.getX(i) - f.x) * f.rx + (p.getZ(i) - f.z) * f.rz > f.rightOuter)).toBe(true);
    } finally {
      geometry.dispose();
    }
    const cuts = ridgeCutProfiles(route, true);
    expect(cuts).toHaveLength(3);
    for (const cut of cuts) expect(cut.filter(row => row.length > 0).length).toBeGreaterThan(5);
    expect(ridgeCutProfiles(route, true)).toEqual(cuts);
  });

  it('joins the old-town flags to the shop side of the kerb without covering the driving surface', () => {
    const route = new NetworkRoute(SAKURAGI_CANAL_TRACK);
    const edge = route.edgeById('s1OldTownEast')!;
    const h = new Harbour();
    for (const side of [-1, 1] as const) paveSakuragiFrontage(h, edge, side, 10, 75, 2.55);
    const { geometry } = h.finish();
    try {
      checkGeometryRoadClearance(route, geometry, 'old town flags', { indexedEdgeSamples: true });
      const normals = geometry.attributes.normal;
      for (let i = 0; i < normals.count; i++) expect(normals.getY(i)).toBeGreaterThan(0.99);
    } finally {
      geometry.dispose();
    }
  });

  it.each([false, true])('keeps the festival lights above the old town driving line (low=%s)', low => {
    const route = new NetworkRoute(SAKURAGI_CANAL_TRACK);
    const h = new Harbour();
    const batches = createCityBatches();
    emitFestivalLights(h, batches, route, low);
    const { geometry } = h.finish();
    try {
      checkGeometryRoadClearance(route, geometry, 'festival spans', { indexedEdgeSamples: true });
      expect(batches.glow.length).toBeGreaterThan(0);
      for (const light of batches.glow) expect(light.y - light.sy / 2).toBeGreaterThan(6.5);
    } finally {
      geometry.dispose();
    }
  });

  it('selects the open fence by circuit and keeps the same barrier runs and mesh batches', () => {
    stubCanvas();
    const pilot = new NetworkRoute(SAKURAGI_CANAL_TRACK);
    const sameTheme = new NetworkRoute({ ...SAKURAGI_CANAL_TRACK, cityDecorator: 'shinkai-bay', barrierTheme: 'heritage' });
    const pilotMesh = buildNetworkCityMesh(pilot);
    const referenceMesh = buildNetworkCityMesh(sameTheme);
    try {
      expect(pilot.barriers).toEqual(sameTheme.barriers);
      const barrierMeshes = (group: THREE.Group) => group.children.filter(o => /^network-barrier/.test(o.name)).map(o => o.name);
      expect(barrierMeshes(pilotMesh)).toEqual(barrierMeshes(referenceMesh));
      const positions = (group: THREE.Group, name: string) =>
        (group.getObjectByName(name) as THREE.Mesh).geometry.attributes.position.array;
      expect(positions(pilotMesh, 'network-barriers')).not.toEqual(positions(referenceMesh, 'network-barriers'));
      expect(positions(pilotMesh, 'network-barriers-harbour')).toEqual(positions(referenceMesh, 'network-barriers-harbour'));
      expect(positions(pilotMesh, 'network-kerbs')).toEqual(positions(referenceMesh, 'network-kerbs'));
    } finally {
      disposeScene(pilotMesh);
      disposeScene(referenceMesh);
    }
  });
});
