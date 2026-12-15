import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createCityBatches } from '../src/render/cityKit';
import { planNetworkCity, polygonSignedDistance } from '../src/render/cityPlan';
import { kuroganePaddockCars, kuroganeSpectators } from '../src/render/districtPasses/kuroganePaddock';
import { kuroganeGalleryFrames, kuroganeOverlookCars } from '../src/render/districtPasses/kuroganeRidge';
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

  it('emits K1-K6 static Kurogane kit with <= 4 disposable custom meshes and clean road clearance', () => {
    const route = new NetworkRoute(KUROGANE_RIDGE_TRACK);
    const decor = createNetworkDecor(route, 1234);
    const plan = planNetworkCity(route, {
      seed: 1234,
      reserve: (grid, roads) => {
        decor.reserve(grid, roads);
        reserveKurogane(route, grid, roads);
      },
    });

    for (const low of [false, true]) {
      const batches = createCityBatches();
      emitKuroganeKit(batches, route, low, plan);
      expect(batches.glow.length).toBeGreaterThan(40);
      expect(batches.gantrySigns.length).toBe(2);
      expect(batches.signs.length).toBeGreaterThan(12);
      expect(batches.customMeshes.length).toBeLessThanOrEqual(4);
      expect(batches.customMeshes.length).toBeGreaterThanOrEqual(3);
      for (const m of batches.customMeshes) {
        expect(m.userData.disposeMaterial).toBe(true);
        if (m.name === 'kurogane-structures') {
          const uv = m.geometry.attributes.uv;
          for (let i = 0; i < uv.count; i++) if (uv.getY(i) < 0 || uv.getY(i) > 1) throw new Error('atlas V out of range');
        }
        if (m.name === 'kurogane-structures' || m.name === 'kurogane-spire' || m.name === 'kurogane-terrain') {
          checkGeometryRoadClearance(route, m.geometry, m.name);
        }
        disposables.push(m.geometry);
        if (m.material instanceof THREE.Material) disposables.push(m.material);
      }
    }

    const paddockCars = kuroganePaddockCars();
    const overlookCars = kuroganeOverlookCars(route);
    expect(paddockCars).toHaveLength(6);
    expect(overlookCars).toHaveLength(4);
    expect(overlookCars.every(c => c.y > 13.5 && c.y < 15.0)).toBe(true);
    expect(kuroganeSpectators(false).length).toBeGreaterThan(30);
    expect(kuroganeSpectators(true)).toHaveLength(0);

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
      group.traverse(o => {
        if (o instanceof THREE.Mesh) {
          disposables.push(o.geometry);
          if (o.userData.disposeMaterial && o.material instanceof THREE.Material) disposables.push(o.material);
        }
      });
    }
  });
});
