import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createCityBatches } from '../src/render/cityKit';
import { planNetworkCity, polygonSignedDistance } from '../src/render/cityPlan';
import { kuroganePaddockCars, kuroganeSpectators } from '../src/render/districtPasses/kuroganePaddock';
import { kuroganeGalleryFrames, kuroganeOverlookCars } from '../src/render/districtPasses/kuroganeRidge';
import { emitKuroganeTerrain } from '../src/render/districtPasses/kuroganeTerrain';
import { edgeFrame } from '../src/render/cityPlanning';
import { emitKuroganeKit, reserveKurogane } from '../src/render/kuroganeKit';
import { createKuroganeMotionRig } from '../src/render/kuroganeMotion';
import { createNetworkDecor } from '../src/render/networkDecor';
import { RENDER } from '../src/render/renderConfig';
import { sampleTunnelLight } from '../src/render/tunnelLighting';
import { KUROGANE_RIDGE_TRACK } from '../src/track/kuroganeRidgeDef';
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

function checkGeometryRoadClearance(
  route: NetworkRoute,
  geo: THREE.BufferGeometry,
  label: string,
) {
  const pos = geo.attributes.position;
  if (!pos || pos.count === 0) return;
  const bad = new Set<string>();
  const p = new THREE.Vector3();

  // Exact per-edge AABB broadphase so full-vertex clearance stays fast without skipping any hit.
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
        const minHeadroom = e.id === 's5BridgeJump' ? Math.max(18.5, roadY + 12.0) : roadY + 6.0;
        if (lat > -lo + 0.05 && lat < ro - 0.05 && y >= roadY - 0.25 && y < minHeadroom) {
          bad.add(`${label}@${e.id}(${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)})`);
        }
      }
    }
  };

  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    checkPt(p.x, p.y, p.z);
  }
  expect([...bad].slice(0, 8)).toEqual([]);
}

function checkInstancedRoadClearance(
  route: NetworkRoute,
  mesh: THREE.InstancedMesh,
  label: string,
) {
  const geo = mesh.geometry;
  if (!geo.boundingBox) geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const bad = new Set<string>();
  const mat = new THREE.Matrix4();
  const p = new THREE.Vector3();

  // Sample 9 points per instance (8 AABB corners + top-center) transformed to world space
  const corners: [number, number, number][] = [
    [bb.min.x, Math.max(0, bb.min.y), bb.min.z],
    [bb.max.x, Math.max(0, bb.min.y), bb.min.z],
    [bb.min.x, Math.max(0, bb.min.y), bb.max.z],
    [bb.max.x, Math.max(0, bb.min.y), bb.max.z],
    [bb.min.x, bb.max.y, bb.min.z],
    [bb.max.x, bb.max.y, bb.min.z],
    [bb.min.x, bb.max.y, bb.max.z],
    [bb.max.x, bb.max.y, bb.max.z],
    [0, (Math.max(0, bb.min.y) + bb.max.y) * 0.5, 0],
  ];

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

  for (let idx = 0; idx < mesh.count; idx++) {
    mesh.getMatrixAt(idx, mat);
    for (let c = 0; c < corners.length; c++) {
      p.set(corners[c][0], corners[c][1], corners[c][2]).applyMatrix4(mat);
      const x = p.x, y = p.y, z = p.z;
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
          const minHeadroom = e.id === 's5BridgeJump' ? Math.max(18.5, roadY + 12.0) : roadY + 6.0;
          if (lat > -lo + 0.05 && lat < ro - 0.05 && y >= roadY - 0.25 && y < minHeadroom) {
            bad.add(`${label}#${idx}@${e.id}(${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)})`);
          }
        }
      }
    }
  }
  expect([...bad].slice(0, 8)).toEqual([]);
}

describe('C2 Milestone 2 & District Passes K0-K7: Kurogane Ridge art kit & city zoning', () => {
  const disposables: { dispose(): void }[] = [];

  afterEach(() => {
    while (disposables.length) disposables.pop()!.dispose();
  });

  it('registers kurogane-ridge decorator, kuroganeArea, waterfront, and 1080p loading poster', () => {
    expect(KUROGANE_RIDGE_TRACK.cityDecorator).toBe('kurogane-ridge');
    expect(KUROGANE_RIDGE_TRACK.kuroganeArea).toBeDefined();
    expect(KUROGANE_RIDGE_TRACK.waterfront).toBeDefined();
    expect(getTrackDef('c2-kurogane-ridge').poster?.image).toBe('circuits/kurogane-ridge.webp');
  });

  it('keeps every ground-level road outside the bay polygon by >= 5 m while s5BridgeJump spans water high', () => {
    const route = new NetworkRoute(KUROGANE_RIDGE_TRACK);
    const poly = KUROGANE_RIDGE_TRACK.waterfront!.water;
    const xs = new Float64Array(poly.map(p => p[0]));
    const zs = new Float64Array(poly.map(p => p[1]));

    let minLowClearance = Infinity;
    let s5OverWater = 0;
    let s5MinYOverWater = Infinity;

    for (const edge of route.compiledEdges) {
      for (let i = 0; i < edge.sampleCount; i++) {
        const rx = -edge.planTz[i];
        const rz = edge.planTx[i];
        for (const off of [edge.leftRibbonOffsets[i] - 3.0, 0, edge.rightRibbonOffsets[i] + 3.0]) {
          const px = edge.px[i] + rx * off;
          const pz = edge.pz[i] + rz * off;
          if (edge.py[i] < 4.5) {
            minLowClearance = Math.min(minLowClearance, polygonSignedDistance(xs, zs, px, pz));
          }
        }
        if (edge.id === 's5BridgeJump' && i > 0 && pointInPolygon(poly, edge.px[i], edge.pz[i])) {
          s5OverWater += edge.sampleU[i] - edge.sampleU[i - 1];
          s5MinYOverWater = Math.min(s5MinYOverWater, edge.py[i]);
        }
      }
    }

    expect(minLowClearance).toBeGreaterThanOrEqual(5);
    expect(s5OverWater).toBeGreaterThanOrEqual(140);
    expect(s5MinYOverWater).toBeGreaterThanOrEqual(5.5);
  });

  it('applies K0 zoning, height caps, downtown cluster boost, zero warnings, and zero buildings in water', () => {
    const route = new NetworkRoute(KUROGANE_RIDGE_TRACK);
    const decor = createNetworkDecor(route, 1234);
    const plan = planNetworkCity(route, {
      seed: 1234,
      reserve: (grid, roads) => {
        decor.reserve(grid, roads);
        reserveKurogane(route, grid, roads);
      },
    });

    expect(plan.warnings).toHaveLength(0);
    expect(plan.tunnels).toHaveLength(0);
    expect(plan.gantries).toHaveLength(0); // guessedGantries: false keeps Shinkai sign copy off this course
    expect(decor.plan?.waterfront).not.toBeNull();

    const area = KUROGANE_RIDGE_TRACK.kuroganeArea!;
    const water = KUROGANE_RIDGE_TRACK.waterfront!.water;
    let downtownTall = 0;
    for (const b of plan.buildings) {
      expect(pointInPolygon(water, b.cx, b.cz)).toBe(false);
      // Whole-footprint checks against suppression rects & height caps (not just lot centers)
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
      // Height caps honored across full footprint & mountain/sea rim kept free of tall towers
      if (b.cx >= -440 && b.cx <= -250 && b.cz >= -425 && b.cz <= -350) expect(b.h).toBeLessThanOrEqual(11.5);
      if (b.cx >= -615 && b.cx <= -468 && b.cz >= -425 && b.cz <= 95) expect(b.h).toBeLessThanOrEqual(12.5);
      if (b.cx >= -375 && b.cx <= -285 && b.cz >= -55 && b.cz <= 35) expect(b.h).toBeLessThanOrEqual(6.5);
      if (b.cz < -305 || b.cx < -635 || b.cx > 8) {
        throw new Error(`Unexpected mountain/sea rim tower at (${b.cx.toFixed(1)}, ${b.cz.toFixed(1)}) h=${b.h.toFixed(1)}`);
      }
      const cl = area.downtownCluster;
      if (b.cx >= cl.minX && b.cx <= cl.maxX && b.cz >= cl.minZ && b.cz <= cl.maxZ && b.h >= 50) {
        downtownTall++;
      }
    }
    expect(downtownTall).toBeGreaterThanOrEqual(4);
  });

  it('emits K1-K6 static & instanced Kurogane kit with <= 12 disposable custom meshes and clean road clearance', () => {
    const route = new NetworkRoute(KUROGANE_RIDGE_TRACK);
    const decor = createNetworkDecor(route, 1234);
    const plan = planNetworkCity(route, {
      seed: 1234,
      reserve: (grid, roads) => {
        decor.reserve(grid, roads);
        reserveKurogane(route, grid, roads);
      },
    });

    const treeCounts: Record<string, number> = {};
    for (const low of [false, true]) {
      const batches = createCityBatches();
      emitKuroganeKit(batches, route, low, plan);
      expect(batches.glow.length).toBeGreaterThan(40);
      expect(batches.gantrySigns.length).toBe(2);
      expect(batches.signs.length).toBeGreaterThan(12);
      // 4 static meshes (structures, terrain, spire, drift-rubber) + 7 GPU-instanced forest/craft meshes
      expect(batches.customMeshes.length).toBeLessThanOrEqual(12);
      expect(batches.customMeshes.length).toBeGreaterThanOrEqual(9);
      let trees = 0;
      let understory = 0;
      let tetrapods = 0;
      for (const m of batches.customMeshes) {
        expect(m.userData.disposeMaterial).toBe(true);
        if (m.name === 'kurogane-structures') {
          const uv = m.geometry.attributes.uv;
          for (let i = 0; i < uv.count; i++) if (uv.getY(i) < 0 || uv.getY(i) > 1) throw new Error('atlas V out of range');
        }
        if (m instanceof THREE.InstancedMesh) {
          checkInstancedRoadClearance(route, m, m.name);
          if (m.name === 'kurogane-inst-cedars' || m.name === 'kurogane-inst-pines') trees += m.count;
          if (m.name === 'kurogane-inst-hydrangeas' || m.name === 'kurogane-inst-bamboo' || m.name === 'kurogane-inst-pampas') understory += m.count;
          if (m.name === 'kurogane-inst-tetrapods') tetrapods += m.count;
        } else if (m.name === 'kurogane-structures' || m.name === 'kurogane-spire' || m.name === 'kurogane-terrain') {
          checkGeometryRoadClearance(route, m.geometry, m.name);
        }
        if (m.name === 'kurogane-terrain') {
          const p = m.geometry.attributes.position;
          let splitRidgeMaxY = -Infinity;
          let s4aInteriorMaxY = -Infinity;
          let s6HillMaxY = -Infinity;
          for (let i = 0; i < p.count; i++) {
            const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
            expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)).toBe(true);
            if (Math.abs(x - -527.5) < 18 && z >= -180 && z <= -45) splitRidgeMaxY = Math.max(splitRidgeMaxY, y);
            if (Math.hypot(x - -502, z - 114) < 22) s4aInteriorMaxY = Math.max(s4aInteriorMaxY, y);
            if (x >= -96 && x <= -40 && z >= 40 && z <= 300) s6HillMaxY = Math.max(s6HillMaxY, y);
          }
          expect(splitRidgeMaxY).toBeGreaterThan(10.0);
          expect(s4aInteriorMaxY).toBeGreaterThan(6.0);
          expect(s6HillMaxY).toBeGreaterThan(3.0);
        }
        disposables.push(m.geometry);
        if (m.material instanceof THREE.Material) disposables.push(m.material);
        if (m instanceof THREE.InstancedMesh) disposables.push(m);
      }
      treeCounts[low ? 'low' : 'high'] = trees;
      if (!low) {
        expect(trees).toBeGreaterThanOrEqual(1200);
        expect(understory).toBeGreaterThanOrEqual(500);
        expect(tetrapods).toBeGreaterThanOrEqual(150);
      } else {
        expect(trees).toBeGreaterThanOrEqual(450);
        expect(trees).toBeLessThan(treeCounts.high);
      }
    }

    // Regression guard: terrain mounds must NEVER poke into ground-level buildings (Sunset Lounge, S6 hotels, or plan.buildings)
    const terrBatches = createCityBatches();
    const surface = emitKuroganeTerrain(terrBatches, route, false, plan);
    for (const m of terrBatches.customMeshes) {
      disposables.push(m.geometry);
      if (m.material instanceof THREE.Material) disposables.push(m.material);
    }
    const s5 = route.edgeById('s5BridgeJump')!;
    for (const u of [348, 386]) {
      const f = edgeFrame(s5, u, 0.5, 0.5);
      const cx = f.x - f.rx * 28.0;
      const cz = f.z - f.rz * 28.0;
      for (const du of [-10, 0, 10]) {
        for (const dr of [-5.5, 0, 5.5]) {
          expect(surface.sample(cx + f.tx * du + f.rx * dr, cz + f.tz * du + f.rz * dr).y).toBeLessThanOrEqual(0.15);
        }
      }
    }
    for (const b of plan.buildings) {
      if (b.y0 > 1.5) continue;
      const f = b.footprint;
      const rx = -f.az, rz = f.ax;
      for (const su of [-1, 0, 1]) {
        for (const sv of [-1, 0, 1]) {
          const x = f.cx + f.ax * su * f.hu + rx * sv * f.hv;
          const z = f.cz + f.az * su * f.hu + rz * sv * f.hv;
          expect(surface.sample(x, z).y).toBeLessThanOrEqual(0.25);
        }
      }
    }

    const paddockCars = kuroganePaddockCars();
    const overlookCars = kuroganeOverlookCars(route);
    expect(paddockCars).toHaveLength(6);
    expect(overlookCars).toHaveLength(4);
    expect(overlookCars.every(c => c.y > 13.5 && c.y < 15.0)).toBe(true);
    // Overlook meet cars are parked at varied conversational angles rather than one uniform heading
    expect(new Set(overlookCars.map(c => c.yaw.toFixed(2))).size).toBeGreaterThanOrEqual(3);
    expect(kuroganeSpectators(false).length).toBeGreaterThan(30);
    // With route provided, overlook meet photographers & guests appear at terrace elevation (y > 13.5 m)
    const allSpectators = kuroganeSpectators(false, route);
    expect(allSpectators.filter(s => s.y > 13.5).length).toBeGreaterThanOrEqual(6);
    expect(kuroganeSpectators(true, route)).toHaveLength(0);

    const galleryFrames = kuroganeGalleryFrames(route);
    expect(galleryFrames.length).toBeGreaterThanOrEqual(20);
    const mid = galleryFrames[Math.floor(galleryFrames.length / 2)];
    const inside = sampleTunnelLight(mid.x, mid.y, mid.z, 12.0, galleryFrames);
    const outside = sampleTunnelLight(0, 0, -110, 12.0, galleryFrames);
    expect(inside.level).toBeGreaterThan(0.5);
    expect(outside.level).toBe(0);
  });

  it('fades the lighthouse sweep to black at its open end and hides it in daylight', () => {
    const group = new THREE.Group();
    const rig = createKuroganeMotionRig(group, new NetworkRoute(KUROGANE_RIDGE_TRACK), false);
    const beam = group.children.find(c => c.name === 'Kurogane Observatory Sweep Beam') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    const { position, color } = beam.geometry.attributes;
    let farRings = 0;
    for (let i = 0; i < position.count; i++) {
      if (Math.hypot(position.getX(i), position.getY(i), position.getZ(i)) < 139) continue;
      farRings++;
      expect(color.getX(i) + color.getY(i) + color.getZ(i)).toBe(0);
    }
    expect(farRings).toBeGreaterThan(20);
    expect(beam.material.fog).toBe(false);

    const saved = RENDER.nightGlow;
    try {
      const opacityAt = (glow: number) => { RENDER.nightGlow = glow; rig.update(1); return beam.visible ? beam.material.opacity : 0; };
      expect(opacityAt(0)).toBe(0);
      expect(opacityAt(0.32)).toBeGreaterThan(0);
      expect(opacityAt(0.32)).toBeLessThan(opacityAt(1));
    } finally {
      RENDER.nightGlow = saved;
    }
    group.traverse(o => { if (o instanceof THREE.Mesh) { disposables.push(o.geometry); if (o.userData.disposeMaterial) disposables.push(o.material as THREE.Material); } });
  });

  it('updates Kurogane coastal motion rig for Express, Ferries, Fans, Station Bar, Yachts, and Lighthouse Sweep', () => {
    const route = new NetworkRoute(KUROGANE_RIDGE_TRACK);
    for (const low of [false, true]) {
      const group = new THREE.Group();
      const rig = createKuroganeMotionRig(group, route, low);
      rig.update(20.5);
      const train = group.children.filter(c => c.name.startsWith('Ridge Coastal Express'));
      expect(train).toHaveLength(3);
      expect(train[0].visible).toBe(true);
      expect(group.children.filter(c => c.name.startsWith('Kurogane Gallery Fan'))).toHaveLength(4);
      expect(group.children.find(c => c.name === 'Kurogane Station Departure Bar')).toBeDefined();
      expect(group.children.filter(c => c.name.startsWith('Kurogane Marina Yacht')).length).toBeGreaterThanOrEqual(2);
      const beam = group.children.find(c => c.name === 'Kurogane Observatory Sweep Beam');
      expect(Boolean(beam)).toBe(!low);

      rig.update(36.0);
      const ferry0 = group.children.find(c => c.name === 'Kurogane Bay Ferry 0')!;
      expect(pointInPolygon(KUROGANE_RIDGE_TRACK.waterfront!.water, ferry0.position.x, ferry0.position.z)).toBe(true);
      const mist = group.children.find(c => c.name === 'Kurogane Silver Sea Mist') as THREE.InstancedMesh | undefined;
      expect(Boolean(mist)).toBe(!low);
      if (mist) {
        rig.update(0);
        const m0 = new THREE.Matrix4();
        mist.getMatrixAt(0, m0);
        rig.update(12.0);
        const m12 = new THREE.Matrix4();
        mist.getMatrixAt(0, m12);
        expect(m12.elements).not.toEqual(m0.elements);
        rig.update(0);
        const mReset = new THREE.Matrix4();
        mist.getMatrixAt(0, mReset);
        expect(mReset.elements).toEqual(m0.elements);
      }
      group.traverse(o => {
        if (o instanceof THREE.Mesh) {
          disposables.push(o.geometry);
          if (o.userData.disposeMaterial && o.material instanceof THREE.Material) disposables.push(o.material);
        }
      });
    }
  });
});
