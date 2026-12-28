import { checkSceneryCoverage } from './sceneryCoverage';
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createCityBatches } from '../src/render/cityKit';
import { planNetworkCity } from '../src/render/cityPlan';
import { LOOK_PRESET_IDS } from '../src/render/lookPresets';
import { createNetworkDecor } from '../src/render/networkDecor';
import { emitTatsumiKit, reserveTatsumi } from '../src/render/tatsumiKit';
import { tatsumiPaCars, tatsumiSpectators } from '../src/render/districtPasses/tatsumiDistrict';
import { createTatsumiMotionRig } from '../src/render/tatsumiMotion';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { TATSUMI_WANGAN_TRACK } from '../src/track/tatsumiWanganDef';
import { getTrackDef } from '../src/tracks/registry';
import { circuitPrintSvg } from '../src/ui/circuit';
import { edition, panorama } from '../src/ui/courseArt';

/**
 * Full-vertex road & headroom clearance check across every compiled edge of Tatsumi Wangan Loop
 * (supports both standard `Mesh` and `InstancedMesh` by transforming vertices through `instanceMatrix`).
 * Enforces >= 10.0 m over the S2 jump crest, >= 7.0 m on S3 immersed tube & ETC canopy, and >= 6.0 m everywhere else.
 */
function checkMeshRoadClearance(
  route: NetworkRoute,
  mesh: THREE.Mesh,
  label: string,
) {
  const geo = mesh.geometry;
  const pos = geo.attributes.position;
  if (!pos || pos.count === 0) return;
  const bad = new Set<string>();
  const p = new THREE.Vector3();
  const mat = new THREE.Matrix4();

  const edgeBounds = route.compiledEdges.map(e => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxOff = 0;
    for (let i = 0; i < e.sampleCount; i++) {
      const x = e.px[i], z = e.pz[i];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
      const off = Math.max(Math.abs(e.leftRibbonOffsets[i]), Math.abs(e.rightRibbonOffsets[i]));
      if (off > maxOff) maxOff = off;
    }
    const pad = maxOff + 2.0;
    return { e, minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad };
  });

  const checkPt = (x: number, y: number, z: number) => {
    for (const eb of edgeBounds) {
      if (x < eb.minX || x > eb.maxX || z < eb.minZ || z > eb.maxZ) continue;
      const e = eb.e;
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
        const minHeadroom =
          e.id === 's2BayHop'
            ? e.sampleU[i] >= 25 && e.sampleU[i] <= 120
              ? roadY + 10.0
              : roadY + 8.0
            : e.id === 's3ImmersedTube' || e.id === 'tollExpress'
              ? roadY + 7.0
              : roadY + 6.0;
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

describe('C6 Milestone 2: Tatsumi Wangan golden-hour art kit, clearances, motion rig & UI prints', () => {
  const disposables: { dispose(): void }[] = [];

  afterEach(() => {
    while (disposables.length) disposables.pop()!.dispose();
  });

  it('registers tatsumi-wangan decorator, tatsumiArea, guessedGantries=false, selectable track & 4-look UI prints', () => {
    expect(TATSUMI_WANGAN_TRACK.cityDecorator).toBe('tatsumi-wangan');
    expect(TATSUMI_WANGAN_TRACK.tatsumiArea).toBeDefined();
    expect(TATSUMI_WANGAN_TRACK.guessedGantries).toBe(false);
    expect(TATSUMI_WANGAN_TRACK.groundCutouts?.length).toBeGreaterThanOrEqual(1);
    const def = getTrackDef('c6-tatsumi-wangan');
    expect(def.selectable).toBe(true);
    expect(def.poster?.image).toBe('circuits/tatsumi-wangan.webp');
    expect(edition(def).kana).toBe('辰巳湾岸　高速環状線');
    for (const look of LOOK_PRESET_IDS) {
      expect(circuitPrintSvg(def.id, look)).toContain('class="race-print"');
      expect(panorama(def, look)).toContain('class="landscape"');
    }
  });

  it('applies Tatsumi zoning with zero warnings, open East bay water, 1 authored tunnel & capped skyline', () => {
    const route = new NetworkRoute(TATSUMI_WANGAN_TRACK);
    const decor = createNetworkDecor(route, 1234);
    const plan = planNetworkCity(route, {
      seed: 1234,
      reserve: (grid, roads) => {
        decor.reserve(grid, roads);
        reserveTatsumi(route, grid, roads);
      },
    });

    expect(plan.warnings).toHaveLength(0);
    expect(plan.gantries).toHaveLength(0);
    expect(plan.overheads).toHaveLength(0);
    expect(plan.tunnels).toHaveLength(1);
    expect(plan.tunnels[0].edgeId).toBe('s3ImmersedTube');
    expect(plan.tunnels[0].authored).toBe(true);

    const area = TATSUMI_WANGAN_TRACK.tatsumiArea!;
    let row2Count = 0;
    for (const b of plan.buildings) {
      if (b.row >= 2) row2Count++;
      expect(b.cx).toBeLessThan(20);
      const f = b.footprint;
      const rx = -f.az, rz = f.ax;
      const pts: [number, number][] = [[f.cx, f.cz]];
      for (const su of [-1, 1]) {
        for (const sv of [-1, 1]) {
          pts.push([f.cx + f.ax * su * f.hu + rx * sv * f.hv, f.cz + f.az * su * f.hu + rz * sv * f.hv]);
        }
      }
      for (const r of area.suppressRects) {
        for (const [px, pz] of pts) {
          expect(px >= r.minX && px <= r.maxX && pz >= r.minZ && pz <= r.maxZ).toBe(false);
        }
      }
    }
    expect(row2Count).toBeLessThanOrEqual(20);
  });

  it('emits static Tatsumi kit with <= 4 disposable custom meshes, full-vertex road clearance & deterministic builds', () => {
    const route = new NetworkRoute(TATSUMI_WANGAN_TRACK);
    const decor = createNetworkDecor(route, 1234);
    const plan = planNetworkCity(route, {
      seed: 1234,
      reserve: (grid, roads) => {
        decor.reserve(grid, roads);
        reserveTatsumi(route, grid, roads);
      },
    });

    const snapshots: { low: boolean; verts: number[]; glow: number; signs: number }[] = [];

    for (const low of [false, true]) {
      const batches = createCityBatches();
      emitTatsumiKit(batches, route, low, plan);
      checkSceneryCoverage(route, plan, batches, {
        checkFlanks: true,
        minAtlasTiles: 24,
        maxAtlasHeightPx: 4096,
        forbidShinkaiSigns: true,
        decorPlan: decor.plan,
        minParkedCars: 14,
        parkedCarsCount: tatsumiPaCars(route).length,
        minSpectators: low ? 0 : 40,
        spectatorsCount: tatsumiSpectators(route, low).length,
      });
      // Deliberately expanded in Phase 3 from 4 -> 9 custom meshes:
      // tatsumi-windscreens, tatsumi-structures, tatsumi-districts, tatsumi-bay-water,
      // tatsumi-drift-rubber, tatsumi-grounds, tatsumi-tetrapods, tatsumi-coastal-pines, tatsumi-coastal-scrub.
      expect(batches.customMeshes.length).toBeLessThanOrEqual(9);
      expect(batches.customMeshes.length).toBe(9);
      expect(batches.glow.length).toBeGreaterThan(20);
      expect(batches.signs.length).toBeGreaterThan(10);

      // Verify zero spectators clip through parked cars
      if (!low) {
        const cars = tatsumiPaCars(route);
        const figs = tatsumiSpectators(route, false);
        for (const f of figs) {
          for (const c of cars) {
            const dx = f.x - c.x;
            const dz = f.z - c.z;
            const fy = Math.sin(c.yaw);
            const fz = Math.cos(c.yaw);
            const along = Math.abs(dx * fy + dz * fz);
            const across = Math.abs(-dx * fz + dz * fy);
            expect(along < 2.6 && across < 1.35).toBe(false);
          }
        }
      }

      const verts: number[] = [];
      for (const m of batches.customMeshes) {
        expect(m.userData.disposeMaterial).toBe(true);
        verts.push(m.geometry.attributes.position.count);
        if (m.name === 'tatsumi-structures') {
          // A distant skyline or channel markers alone cannot cover this foreground.
          const p=m.geometry.attributes.position;
          const berths=new Set<number>();
          for (let i=0;i<p.count;i++) {
            const x=p.getX(i), z=p.getZ(i);
            if (x>=25 && x<=55 && z>=-180 && z<210 && p.getY(i)>2.5) berths.add(Math.floor((z+180)/45));
          }
          expect(berths.size).toBeGreaterThanOrEqual(7);
          const uv = m.geometry.attributes.uv;
          for (let i = 0; i < uv.count; i++) {
            if (uv.getY(i) < 0 || uv.getY(i) > 1) throw new Error('atlas V out of range');
          }
          checkMeshRoadClearance(route, m, m.name);
        } else if (m.name === 'tatsumi-districts') {
          const uv = m.geometry.attributes.uv;
          for (let i = 0; i < uv.count; i++) {
            if (uv.getY(i) < 0 || uv.getY(i) > 1) throw new Error('atlas V out of range');
          }
          checkMeshRoadClearance(route, m, m.name);
        } else if (m.name !== 'tatsumi-bay-water' && m.name !== 'tatsumi-drift-rubber') {
          checkMeshRoadClearance(route, m, m.name);
        }
        disposables.push(m.geometry);
        if (m.material instanceof THREE.Material) disposables.push(m.material);
      }
      snapshots.push({ low, verts, glow: batches.glow.length, signs: batches.signs.length });
    }

    const repeat = createCityBatches();
    emitTatsumiKit(repeat, route, false, plan);
    expect(repeat.glow.length).toBe(snapshots[0].glow);
    expect(repeat.signs.length).toBe(snapshots[0].signs);
    expect(repeat.customMeshes.map(m => m.geometry.attributes.position.count)).toEqual(snapshots[0].verts);
    for (const m of repeat.customMeshes) {
      disposables.push(m.geometry);
      if (m.material instanceof THREE.Material) disposables.push(m.material);
    }
  });

  it('updates Tatsumi motion rig: bay hydrofoil & barge clear of roads, scrolling ETC chevrons & rotating PA beacon', () => {
    const route = new NetworkRoute(TATSUMI_WANGAN_TRACK);
    for (const low of [false, true]) {
      const group = new THREE.Group();
      const rig = createTatsumiMotionRig(group, route, low);

      const hydrofoil = group.children.find(c => c.name === 'Tatsumi Bay Hydrofoil') as THREE.Mesh;
      const barge = group.children.find(c => c.name === 'Tatsumi Bay Barge') as THREE.Mesh;
      const airliner = group.children.find(c => c.name === 'Tatsumi Approach Airliner') as THREE.Group;
      const etcChevrons = group.children.find(c => c.name === 'Tatsumi ETC Lane Chevrons') as THREE.Mesh;
      const paBeacon = group.children.find(c => c.name === 'Tatsumi PA Rooftop Beacon') as THREE.Group;

      expect(hydrofoil).toBeDefined();
      expect(barge).toBeDefined();
      expect(airliner).toBeDefined();
      expect(etcChevrons).toBeDefined();
      expect(paBeacon).toBeDefined();
      expect(hydrofoil.userData.disposeMaterial).toBe(true);
      expect(etcChevrons.userData.disposeMaterial).toBe(true);

      const z0 = hydrofoil.position.z;
      const b0 = barge.position.z;
      const a0 = airliner.position.x;
      const r0 = paBeacon.rotation.y;
      const tex = (etcChevrons.material as THREE.MeshBasicMaterial).map!;
      const off0 = tex.offset.x;

      rig.update(10.0);
      expect(hydrofoil.position.z).not.toBeCloseTo(z0);
      expect(hydrofoil.position.x).toBeGreaterThan(80);
      expect(hydrofoil.position.z).toBeGreaterThanOrEqual(-160);
      expect(barge.position.z).not.toBeCloseTo(b0);
      expect(barge.position.x).toBeGreaterThan(300);
      expect(airliner.position.x).not.toBeCloseTo(a0);
      expect(airliner.position.y).toBeGreaterThan(4.0);
      expect(paBeacon.rotation.y).not.toBeCloseTo(r0);
      expect(tex.offset.x).not.toBeCloseTo(off0);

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
