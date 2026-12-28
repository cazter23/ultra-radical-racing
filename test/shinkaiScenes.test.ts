import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createCityBatches } from '../src/render/cityKit';
import { planNetworkCity } from '../src/render/cityPlan';
import { pointInPolygon2D } from '../src/render/groundContinuityPlan';
import {
  buildShinkaiDynamicGroup,
  emitShinkaiGroundsAndScenes,
  isClearOfShinkaiRoads,
} from '../src/render/districtPasses/shinkaiScenes';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { SHINKAI_BAY_TRACK } from '../src/track/shinkaiBayDef';

function checkMeshRoadClearance(route: NetworkRoute, mesh: THREE.Mesh, label: string) {
  const geo = mesh.geometry;
  const pos = geo.attributes.position;
  if (!pos || pos.count === 0) return;
  const bad = new Set<string>();
  const p = new THREE.Vector3();
  const mat = new THREE.Matrix4();

  const checkPt = (x: number, y: number, z: number) => {
    for (const e of route.compiledEdges) {
      for (let i = 0; i < e.sampleCount - 1; i++) {
        const ax = e.px[i], az = e.pz[i], bx = e.px[i + 1], bz = e.pz[i + 1];
        const dx = bx - ax, dz = bz - az;
        const len = Math.hypot(dx, dz) || 1;
        const tx = dx / len, tz = dz / len;
        const px = x - ax, pz = z - az;
        const along = px * tx + pz * tz;
        if (along < -0.5 || along > len + 0.5) continue;
        const lat = -px * tz + pz * tx;
        const lo = Math.abs(e.leftRibbonOffsets[i]);
        const ro = Math.abs(e.rightRibbonOffsets[i]);
        const roadY = Math.max(e.py[i], e.py[i + 1]);
        const minHeadroom = e.id === 'harbourJump' ? Math.max(18.52, roadY + 6.0) : roadY + 6.0;
        if (lat > -lo + 0.05 && lat < ro - 0.05 && y >= roadY - 0.25 && y < minHeadroom) {
          bad.add(`${label}@${e.id}(${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)})`);
        }
      }
    }
  };

  if (mesh instanceof THREE.InstancedMesh) {
    const stride = Math.max(1, Math.floor(pos.count / 24));
    for (let ii = 0; ii < mesh.count; ii++) {
      mesh.getMatrixAt(ii, mat);
      for (let vi = 0; vi < pos.count; vi += stride) {
        p.fromBufferAttribute(pos, vi).applyMatrix4(mat);
        checkPt(p.x, p.y, p.z);
      }
    }
  } else {
    for (let vi = 0; vi < pos.count; vi++) {
      p.fromBufferAttribute(pos, vi);
      checkPt(p.x, p.y, p.z);
    }
  }
  expect([...bad].slice(0, 8)).toEqual([]);
}

describe('C1 Phase 3: Shinkai Bay hero scenes, ground continuity, Akiba display & midnight rain FX', () => {
  const disposables: { dispose(): void }[] = [];

  afterEach(() => {
    while (disposables.length) disposables.pop()!.dispose();
  });

  it('emits disposable Shinkai grounds, structures & urban trees with full road clearance and zero bay-water overlap', () => {
    const route = new NetworkRoute(SHINKAI_BAY_TRACK);
    const plan = planNetworkCity(route, { seed: 1234 });
    const waterPoly = SHINKAI_BAY_TRACK.waterfront!.water;

    const snaps: number[][] = [];
    for (const low of [false, true]) {
      const batches = createCityBatches();
      emitShinkaiGroundsAndScenes(batches, route, plan, low);

      expect(batches.customMeshes.length).toBeGreaterThanOrEqual(3);
      expect(batches.glow.length).toBeGreaterThan(15);

      const counts: number[] = [];
      for (const m of batches.customMeshes) {
        expect(m.userData.disposeMaterial).toBe(true);
        counts.push(m.geometry.attributes.position.count);
        checkMeshRoadClearance(route, m, `${m.name}-${low}`);

        if (m.name === 'shinkai-grounds') {
          const pos = m.geometry.attributes.position;
          for (let i = 0; i < pos.count; i += 3) {
            const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
            const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
            expect(pointInPolygon2D(waterPoly, cx, cz)).toBe(false);
          }
        }
        disposables.push(m.geometry);
        if (m.material instanceof THREE.Material) disposables.push(m.material);
      }
      snaps.push(counts);
    }

    // Determinism check
    const repeat = createCityBatches();
    emitShinkaiGroundsAndScenes(repeat, route, plan, false);
    expect(repeat.customMeshes.map(m => m.geometry.attributes.position.count)).toEqual(snaps[0]);
    for (const m of repeat.customMeshes) {
      disposables.push(m.geometry);
      if (m.material instanceof THREE.Material) disposables.push(m.material);
    }
  });

  it('builds Akiba Corner Display & midnight rain/steam FX clear of roads and strictly out of bayTunnel', () => {
    const route = new NetworkRoute(SHINKAI_BAY_TRACK);
    const clock = { value: 0 };

    for (const low of [false, true]) {
      const group = buildShinkaiDynamicGroup(clock, low);
      const screen = group.children.find(c => c.name === 'Shinkai Akiba Corner Display') as THREE.Mesh;
      expect(screen).toBeDefined();
      expect(screen.userData.disposeMaterial).toBe(true);
      checkMeshRoadClearance(route, screen, `akiba-screen-${low}`);

      // Verify both faces read strictly left-to-right from outside (no horizontally mirrored text):
      // West face (-X normal): +U runs toward +Z (South); North face (-Z normal): +U runs toward -X (West).
      const sPos = screen.geometry.attributes.position;
      expect(sPos.getZ(1) - sPos.getZ(0)).toBeGreaterThan(10); // West face u=0 -> u=1 goes +Z
      expect(sPos.getX(7) - sPos.getX(6)).toBeLessThan(-10);   // North face u=0 -> u=1 goes -X

      const rain = group.children.find(c => c.name === 'Shinkai Midnight Rain') as THREE.Mesh | undefined;
      if (!low) {
        expect(rain).toBeDefined();
        const pos = rain!.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), z = pos.getZ(i);
          expect(x >= 38 && x <= 178 && z >= -48 && z <= -32).toBe(false);
        }
      } else {
        expect(rain).toBeUndefined();
      }

      // Road clearance helper sanity check
      expect(isClearOfShinkaiRoads(route, 0, 1.0, 80)).toBe(false);
      expect(isClearOfShinkaiRoads(route, -78, 1.0, -190)).toBe(true);

      group.traverse(obj => {
        if (obj instanceof THREE.Mesh) {
          disposables.push(obj.geometry);
          if (obj.userData.disposeMaterial && obj.material instanceof THREE.Material) {
            disposables.push(obj.material);
          }
        }
      });
    }
  });
});
