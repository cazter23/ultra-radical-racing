import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCityBatches } from '../src/render/cityKit';
import { edgeFrame } from '../src/render/cityPlanning';
import { emitShinkaiRoadside } from '../src/render/districtPasses/shinkaiRoadside';
import { registerTatsumiSurfaces } from '../src/render/districtPasses/tatsumiCommon';
import { emitTatsumiRoadside } from '../src/render/districtPasses/tatsumiRoadside';
import { disposeScene } from '../src/render/disposeScene';
import { Harbour } from '../src/render/harbourArt';
import { buildNetworkCityMesh } from '../src/track/networkCityMesh';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { SHINKAI_BAY_TRACK } from '../src/track/shinkaiBayDef';
import { TATSUMI_WANGAN_TRACK } from '../src/track/tatsumiWanganDef';
import { stubCanvas } from './canvasStub';
import { checkGeometryRoadClearance } from './circuitTestHelpers';

afterEach(() => vi.unstubAllGlobals());

describe('Shinkai and Tatsumi roadside identity', () => {
  it.each([true, false])('keeps the promenade, service strips and island panels clear on low=%s', low => {
    const cases = [
      [SHINKAI_BAY_TRACK, emitShinkaiRoadside, 'waterfrontS', 42, 71, 1, 3.0],
      [TATSUMI_WANGAN_TRACK, (h: Harbour, _batches: ReturnType<typeof createCityBatches>, route: NetworkRoute, low: boolean) => {
        registerTatsumiSurfaces(h);
        emitTatsumiRoadside(h, route, low);
      }, 's4IslandSBends', 14, 42, -1, 2.45],
    ] as const;
    for (const [definition, emit, edgeId, from, to, side, minHeight] of cases) {
      const route = new NetworkRoute(definition);
      const batches = createCityBatches();
      const build = new Harbour();
      emit(build, batches, route, low);
      const { geometry } = build.finish();
      try {
        checkGeometryRoadClearance(route, geometry, edgeId, { indexedEdgeSamples: true });
        const edge = route.edgeById(edgeId)!;
        const position = geometry.attributes.position;
        for (const u of [from, to]) {
          const f = edgeFrame(edge, u, 0, 0);
          const outer = side < 0 ? f.leftOuter : f.rightOuter;
          let seen = false;
          for (let i = 0; i < position.count && !seen; i++) {
            const x = position.getX(i) - f.x, z = position.getZ(i) - f.z;
            const along = f.tx * x + f.tz * z;
            const lateral = side * (f.rx * x + f.rz * z);
            seen = Math.abs(along) < 6 && lateral > outer
              && lateral < outer + 6 && position.getY(i) - f.y > minHeight;
          }
          expect(seen, `${edgeId} near ${u} m`).toBe(true);
        }
        if (definition === SHINKAI_BAY_TRACK) expect(batches.glow.length).toBeGreaterThan(3);
        else expect(Array.from(geometry.attributes.pbr.array).some(x => Math.abs(x - 0.12) < 1e-6)).toBe(true);
      } finally {
        geometry.dispose();
      }
    }
  });

  it('keeps the render-only rail profiles local to their circuits', () => {
    stubCanvas();
    for (const [definition, theme] of [[SHINKAI_BAY_TRACK, 'cyber'], [TATSUMI_WANGAN_TRACK, 'shuto']] as const) {
      const circuit = new NetworkRoute(definition);
      const reference = new NetworkRoute({ ...definition, cityDecorator: undefined, barrierTheme: theme });
      const current = buildNetworkCityMesh(circuit);
      const generic = buildNetworkCityMesh(reference);
      try {
        const positions = (group: THREE.Group, name: string) =>
          (group.getObjectByName(name) as THREE.Mesh).geometry.attributes.position.array;
        expect(circuit.barriers).toEqual(reference.barriers);
        expect(positions(current, 'network-kerbs')).toEqual(positions(generic, 'network-kerbs'));
        expect(positions(current, 'network-barriers')).not.toEqual(positions(generic, 'network-barriers'));
        expect(current.children.filter(o => o.name.startsWith('network-barrier')).map(o => o.name))
          .toEqual(generic.children.filter(o => o.name.startsWith('network-barrier')).map(o => o.name));
      } finally {
        disposeScene(current);
        disposeScene(generic);
      }
    }
  });
});
