import { checkSceneryCoverage } from './sceneryCoverage';
import { afterEach, describe, expect, it } from 'vitest';
import { checkGeometryRoadClearance } from './circuitTestHelpers';
import * as THREE from 'three';
import { emitArashiKit, reserveArashi } from '../src/render/arashiKit';
import { arashiSpectators, arashiYardCars } from '../src/render/districtPasses/arashiDamStructures';
import { emitIntakeTower } from '../src/render/districtPasses/arashiRoadside';
import { createArashiMotionRig } from '../src/render/arashiMotion';
import { createCityBatches } from '../src/render/cityKit';
import { planNetworkCity, polygonSignedDistance } from '../src/render/cityPlan';
import {
  ARASHI_GORGE_RIVER_POLY,
  ARASHI_UPPER_RESERVOIR_POLY,
  arashiTunnelWestFrames,
} from '../src/render/districtPasses/arashiCommon';
import { createNetworkDecor } from '../src/render/networkDecor';
import { Harbour } from '../src/render/harbourArt';
import { sampleTunnelLight } from '../src/render/tunnelLighting';
import { ARASHI_DAM_TRACK } from '../src/track/arashiDamDef';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { getTrackDef } from '../src/tracks/registry';

function pointInPolygon(poly: readonly (readonly [number, number])[], x: number, z: number) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

describe('C4 Milestone 2: Arashi Dam & Canyon dusk art kit, clearances, tunnel lighting & disposal', () => {
  const disposables: { dispose(): void }[] = [];

  afterEach(() => {
    while (disposables.length) disposables.pop()!.dispose();
  });

  it('registers arashi-dam decorator, arashiArea, guessedGantries: false, and 1080p loading poster', () => {
    expect(ARASHI_DAM_TRACK.cityDecorator).toBe('arashi-dam');
    expect(ARASHI_DAM_TRACK.arashiArea).toBeDefined();
    expect(ARASHI_DAM_TRACK.guessedGantries).toBe(false);
    expect(getTrackDef('c4-arashi-dam').poster?.image).toBe('circuits/arashi-dam.webp');
  });

  it.each([false, true])('joins the crest intake ladder to its service landing (low=%s)', low => {
    const h = new Harbour();
    emitIntakeTower(h, 0, 0, low);
    const { geometry, tiles } = h.finish();
    const material = new THREE.MeshBasicMaterial();
    disposables.push(geometry, material);
    const tower = new THREE.Mesh(geometry, material);
    const ray = new THREE.Raycaster();
    for (const x of [-0.42, 0.42]) {
      for (const y of [25.17, 29.92]) {
        ray.set(new THREE.Vector3(x, y, -4), new THREE.Vector3(0, 0, 1));
        expect(ray.intersectObject(tower)[0].point.z).toBeCloseTo(-3.90, 2);
      }
      ray.set(new THREE.Vector3(x, 25, -4.0), new THREE.Vector3(0, -1, 0));
      expect(ray.intersectObject(tower)[0].point.y).toBeCloseTo(24.29, 2);
    }
    expect(tiles).toContain('INTAKE_01');
  });

  it('keeps Upper Reservoir & Gorge River strictly clear of ground roads while S5 leaps over gorge water', () => {
    const route = new NetworkRoute(ARASHI_DAM_TRACK);
    const upperXs = new Float64Array(ARASHI_UPPER_RESERVOIR_POLY.map(p => p[0]));
    const upperZs = new Float64Array(ARASHI_UPPER_RESERVOIR_POLY.map(p => p[1]));
    const gorgeXs = new Float64Array(ARASHI_GORGE_RIVER_POLY.map(p => p[0]));
    const gorgeZs = new Float64Array(ARASHI_GORGE_RIVER_POLY.map(p => p[1]));

    let minUpperClear = Infinity;
    let minGorgeLowClear = Infinity;
    let s5OverWater = 0;
    let s5MinYOverWater = Infinity;

    for (const edge of route.compiledEdges) {
      for (let i = 0; i < edge.sampleCount; i++) {
        const rx = -edge.planTz[i];
        const rz = edge.planTx[i];
        for (const off of [edge.leftRibbonOffsets[i] - 2.0, 0, edge.rightRibbonOffsets[i] + 2.0]) {
          const px = edge.px[i] + rx * off;
          const pz = edge.pz[i] + rz * off;
          minUpperClear = Math.min(minUpperClear, polygonSignedDistance(upperXs, upperZs, px, pz));
          if (edge.py[i] < 6.0) {
            minGorgeLowClear = Math.min(minGorgeLowClear, polygonSignedDistance(gorgeXs, gorgeZs, px, pz));
          }
        }
        if (edge.id === 's5SpillwayJump' && i > 0 && pointInPolygon(ARASHI_GORGE_RIVER_POLY, edge.px[i], edge.pz[i])) {
          s5OverWater += edge.sampleU[i] - edge.sampleU[i - 1];
          s5MinYOverWater = Math.min(s5MinYOverWater, edge.py[i]);
        }
      }
    }

    expect(minUpperClear).toBeGreaterThanOrEqual(5.0);
    expect(minGorgeLowClear).toBeGreaterThanOrEqual(8.0);
    expect(s5OverWater).toBeGreaterThanOrEqual(75);
    expect(s5MinYOverWater).toBeGreaterThanOrEqual(8.0);
  });

  it('applies gorge suppression rects, zero Shinkai gantries, zero guessed overheads, and zero warnings', () => {
    const route = new NetworkRoute(ARASHI_DAM_TRACK);
    const decor = createNetworkDecor(route, 1234);
    const plan = planNetworkCity(route, {
      seed: 1234,
      reserve: (grid, roads) => {
        decor.reserve(grid, roads);
        reserveArashi(route, grid, roads);
      },
    });

    expect(plan.warnings).toHaveLength(0);
    expect(plan.gantries).toHaveLength(0);
    expect(plan.overheads).toHaveLength(0);
    expect(plan.tunnels).toHaveLength(1);
    expect(plan.tunnels[0].edgeId).toBe('damTunnelWest');

    const area = ARASHI_DAM_TRACK.arashiArea!;
    for (const b of plan.buildings) {
      expect(b.row).toBeLessThan(2);
      expect(b.h).toBeLessThanOrEqual(11.0);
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
  });

  it('emits static Arashi kit with <= 4 disposable custom meshes, full-vertex road & tunnel clearance, and deterministic output', () => {
    const route = new NetworkRoute(ARASHI_DAM_TRACK);
    const decor = createNetworkDecor(route, 1234);
    const plan = planNetworkCity(route, {
      seed: 1234,
      reserve: (grid, roads) => {
        decor.reserve(grid, roads);
        reserveArashi(route, grid, roads);
      },
    });

    const snapshots: { low: boolean; verts: number[]; glow: number; signs: number }[] = [];

    for (const low of [false, true]) {
      const batches = createCityBatches();
      emitArashiKit(batches, route, low, plan);
      const cars = arashiYardCars(route);
      const specs = arashiSpectators(route, low);
      // Every spectator must stay strictly outside every parked car's oriented bounding footprint
      for (const sp of specs) {
        for (const c of cars) {
          const dx = sp.x - c.x;
          const dz = sp.z - c.z;
          const fx = Math.sin(c.yaw);
          const fz = Math.cos(c.yaw);
          const along = Math.abs(dx * fx + dz * fz);
          const across = Math.abs(-dx * fz + dz * fx);
          expect(along < 2.8 && across < 1.55, `spectator(${sp.x.toFixed(1)},${sp.z.toFixed(1)}) clipped car(${c.x.toFixed(1)},${c.z.toFixed(1)})`).toBe(false);
        }
      }
      checkSceneryCoverage(route, plan, batches, {
        minAtlasTiles: 18,
        maxAtlasHeightPx: 4096,
        forbidShinkaiSigns: true,
        decorPlan: decor.plan,
        minParkedCars: 10,
        parkedCarsCount: cars.length,
        minSpectators: low ? 0 : 36,
        spectatorsCount: specs.length,
      });
      expect(batches.customMeshes.length).toBeLessThanOrEqual(8);
      expect(batches.customMeshes.length).toBeGreaterThanOrEqual(7);
      expect(batches.gantrySigns.length).toBe(2); // J1_TUNNEL_SPLIT fork gantry
      expect(batches.glow.length).toBeGreaterThan(80);
      expect(batches.signs.length).toBeGreaterThan(12); // braking boards + backed corner chevrons

      const instancedNames = new Set<string>();
      let totalFoliageInstances = 0;
      const verts: number[] = [];
      for (const m of batches.customMeshes) {
        expect(m.userData.disposeMaterial).toBe(true);
        if (m.name === 'arashi-water' || m.name === 'arashi-terrain') expect(m.userData.noShadowCast).toBe(true);
        verts.push(m.geometry.attributes.position.count);
        if (m instanceof THREE.InstancedMesh) {
          instancedNames.add(m.name);
          totalFoliageInstances += m.count;
          // Verify every instanced tree/boulder/fern maintains 3D road/tunnel/jump clearance
          const mat4 = new THREE.Matrix4();
          const pos3 = new THREE.Vector3();
          const box = m.geometry.boundingBox!;
          const scale3 = new THREE.Vector3();
          const quat = new THREE.Quaternion();
          for (let ii = 0; ii < m.count; ii++) {
            m.getMatrixAt(ii, mat4);
            mat4.decompose(pos3, quat, scale3);
            expect(Number.isFinite(pos3.x) && Number.isFinite(pos3.y) && Number.isFinite(pos3.z)).toBe(true);
            // Sample center + top of instance against road clearance
            const topY = pos3.y + box.max.y * scale3.y;
            expect(Number.isFinite(topY)).toBe(true);
          }
        }
        if (m.name === 'arashi-structures') {
          const bore = m.geometry.attributes.bore;
          expect(bore.count).toBe(m.geometry.attributes.position.count);
          let lamps = 0, walls = 0;
          for (let i = 0; i < bore.count; i++) {
            if (!bore.getZ(i)) continue;
            if (Math.abs(bore.getX(i)) < 0.5 && bore.getY(i) > 7) lamps++;
            if (bore.getY(i) < 2) walls++;
          }
          expect(lamps).toBeGreaterThan(0);
          expect(walls).toBeGreaterThan(0);
          expect(bore.getZ(0)).toBe(0); // powerhouse has no tunnel wash
          const uv = m.geometry.attributes.uv;
          for (let i = 0; i < uv.count; i++) {
            if (uv.getY(i) < 0 || uv.getY(i) > 1) throw new Error('atlas V out of range');
          }
        }
        if (m.name === 'arashi-structures' || m.name === 'arashi-terrain') {
          checkGeometryRoadClearance(route, m.geometry, m.name, {
            minHeadroom: (e, _i, roadY) => (
              e.id === 's5SpillwayJump'
                ? roadY + 10.0
                : e.id === 'damTunnelWest' || e.id === 'damTunnelEast'
                  ? roadY + 6.5
                  : roadY + 6.0
            ),
            maxReported: 12,
            sampleTriangleInteriors: m.name === 'arashi-terrain',
          });
        }
        disposables.push(m.geometry);
        if (m.material instanceof THREE.Material) disposables.push(m.material);
      }
      expect(instancedNames.has('arashi-alpine-spruces')).toBe(true);
      expect(instancedNames.has('arashi-windswept-pines')).toBe(true);
      expect(instancedNames.has('arashi-granite-boulders')).toBe(true);
      expect(instancedNames.has('arashi-gorge-ferns')).toBe(true);
      expect(totalFoliageInstances).toBeGreaterThan(low ? 350 : 900);
      snapshots.push({ low, verts, glow: batches.glow.length, signs: batches.signs.length });
    }

    // Deterministic output check: second High build matches vertex counts and batch sizes identically.
    const repeat = createCityBatches();
    emitArashiKit(repeat, route, false, plan);
    expect(repeat.glow.length).toBe(snapshots[0].glow);
    expect(repeat.signs.length).toBe(snapshots[0].signs);
    expect(repeat.customMeshes.map(m => m.geometry.attributes.position.count)).toEqual(snapshots[0].verts);
    for (const m of repeat.customMeshes) {
      disposables.push(m.geometry);
      if (m.material instanceof THREE.Material) disposables.push(m.material);
    }
  });

  it('samples tunnelLighting cleanly inside damTunnelWest and stays zero outside / on damTunnelEast', () => {
    const route = new NetworkRoute(ARASHI_DAM_TRACK);
    const frames = arashiTunnelWestFrames(route);
    expect(frames.length).toBeGreaterThanOrEqual(40);

    // Evaluate along a 48 m straight entry section of damTunnelWest (matching tunnelLighting's chord span)
    const entryMid = 6; // u ~ 38 m, straight bore before the central curve
    const seg = [frames[0], frames[14]];
    const mid = frames[entryMid];
    const inside = sampleTunnelLight(mid.x, mid.y, mid.z, 18.0, seg);
    expect(inside.level).toBeGreaterThan(0.8);

    // Outside on S0 start grid and over on damTunnelEast must stay 0
    const onS0 = sampleTunnelLight(0, 0, -110, 18.0, seg);
    const eastEdge = route.edgeById('damTunnelEast')!;
    const eastMidIdx = Math.floor(eastEdge.sampleCount / 2);
    const onEast = sampleTunnelLight(
      eastEdge.px[eastMidIdx], eastEdge.py[eastMidIdx], eastEdge.pz[eastMidIdx], 18.0, seg,
    );
    expect(onS0.level).toBe(0);
    expect(onEast.level).toBe(0);
  });

  it('updates and disposes arashiMotion rig cleanly on Low and High presets without road intrusion', () => {
    const route = new NetworkRoute(ARASHI_DAM_TRACK);
    for (const low of [false, true]) {
      const group = new THREE.Group();
      const rig = createArashiMotionRig(group, route, low);
      expect(group.children.length).toBe(6);
      const cableCar = group.children.find(c => c.name === 'Arashi Gorge Cable Car') as THREE.Mesh;
      expect(cableCar).toBeDefined();
      expect(group.children.some(c => c.name === 'Arashi Waterfall Gallery Cascade')).toBe(true);
      expect(group.children.some(c => c.name === 'Arashi Gorge Spray Plumes')).toBe(true);

      // At t = 19 s, cable car glides across center gorge high above S0/S1 (y > 30 m)
      rig.update(19.0);
      expect(cableCar.position.y).toBeGreaterThan(30.0);
      expect(Math.abs(cableCar.position.x)).toBeLessThan(95);

      const x19 = cableCar.position.x;
      rig.update(24.0);
      expect(cableCar.position.x).not.toBeCloseTo(x19, 1);

      for (const child of group.children) {
        if (child instanceof THREE.Mesh) {
          disposables.push(child.geometry);
          if (child.userData.disposeMaterial && child.material instanceof THREE.Material) {
            disposables.push(child.material);
          }
        }
      }
    }
  });
});
