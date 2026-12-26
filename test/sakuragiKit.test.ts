import { Harbour } from '../src/render/harbourArt';
import { emitSakuragiStreets } from '../src/render/districtPasses/sakuragiStreets';
import { checkSceneryCoverage } from './sceneryCoverage';
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createCityBatches } from '../src/render/cityKit';
import { planNetworkCity } from '../src/render/cityPlan';
import { LOOK_PRESET_IDS } from '../src/render/lookPresets';
import { createNetworkDecor } from '../src/render/networkDecor';
import { emitSakuragiKit, reserveSakuragi } from '../src/render/sakuragiKit';
import { SAKURAGI_DEPOT_POS, SAKURAGI_FOOTBRIDGE_Z, SAKURAGI_MAIN_CANAL_X, SAKURAGI_PAGODA_POS } from '../src/render/districtPasses/sakuragiCommon';
import { sakuragiGroundExclusions } from '../src/render/districtPasses/sakuragiTerrain';
import { triangleIntersectsPolygon2D } from '../src/render/groundContinuityPlan';
import { sakuragiSpectators, sakuragiStreetCars } from '../src/render/districtPasses/sakuragiStreets';
import { createSakuragiMotionRig } from '../src/render/sakuragiMotion';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { SAKURAGI_CANAL_TRACK } from '../src/track/sakuragiCanalDef';
import { getTrackDef } from '../src/tracks/registry';
import { circuitPrintSvg } from '../src/ui/circuit';

/**
 * Full-vertex road & 3D-crossing headroom clearance check across every compiled edge
 * of Sakuragi Old Town & Canal. Enforces >= 6.0 m over all ground/elevated roads,
 * >= 7.0 m over S4 sunken `canalUnderpass`, and >= 9.0 m over S5 jump crest (`u = 185..235`).
 */
function checkGeometryRoadClearance(
  route: NetworkRoute,
  geo: THREE.BufferGeometry,
  label: string,
) {
  const pos = geo.attributes.position;
  if (!pos || pos.count === 0) return;
  const bad = new Set<string>();
  const p = new THREE.Vector3();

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

  for (let vi = 0; vi < pos.count; vi++) {
    p.fromBufferAttribute(pos, vi);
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
        const minHeadroom =
          e.id === 's5DrawbridgeJump' && e.sampleU[i] >= 185 && e.sampleU[i] <= 235
            ? roadY + 9.0
            : e.id === 'canalUnderpass'
              ? roadY + 7.0
              : roadY + 6.0;
        if (lat > -lo + 0.05 && lat < ro - 0.05 && y >= roadY - 0.25 && y < minHeadroom) {
          bad.add(`${label}@${e.id}(${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)})`);
        }
      }
    }
  }
  expect([...bad].slice(0, 8)).toEqual([]);
}

/**
 * Checks 3D road/underpass/overpass/jump clearance across every instance of a `THREE.InstancedMesh`.
 * Overhanging `sakuragi-inst-sakura-arch` checks actual transformed prototype vertices (since its crown
 * arches >= 6.9 m over Blossom Ave while its trunk stands clear); upright layers check all 9 AABB points.
 */
function checkInstancedRoadClearance(route: NetworkRoute, mesh: THREE.InstancedMesh) {
  const geo = mesh.geometry;
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const bad: string[] = [];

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

  const testPt = (x: number, y: number, z: number, instIdx: number) => {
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
          e.id === 's5DrawbridgeJump' && e.sampleU[i] >= 185 && e.sampleU[i] <= 235
            ? roadY + 9.0
            : e.id === 'canalUnderpass'
              ? roadY + 7.0
              : roadY + 6.0;
        if (lat > -lo + 0.05 && lat < ro - 0.05 && y >= roadY - 0.25 && y < minHeadroom) {
          bad.push(`${mesh.name}#${instIdx}@${e.id}(${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)})`);
          return;
        }
      }
    }
  };

  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const isArch = mesh.name === 'sakuragi-inst-sakura-arch';
  const posAttr = geo.attributes.position;
  const aabbPts: THREE.Vector3[] = [];
  if (!isArch) {
    const cx = (bb.min.x + bb.max.x) * 0.5;
    const cy = (bb.min.y + bb.max.y) * 0.5;
    const cz = (bb.min.z + bb.max.z) * 0.5;
    aabbPts.push(new THREE.Vector3(cx, cy, cz));
    for (const sx of [bb.min.x, bb.max.x]) {
      for (const sy of [bb.min.y, bb.max.y]) {
        for (const sz of [bb.min.z, bb.max.z]) aabbPts.push(new THREE.Vector3(sx, sy, sz));
      }
    }
  }

  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    for (let k = 0; k < 16; k++) expect(Number.isFinite(m.elements[k])).toBe(true);
    if (isArch) {
      for (let vi = 0; vi < posAttr.count; vi++) {
        v.fromBufferAttribute(posAttr, vi).applyMatrix4(m);
        testPt(v.x, v.y, v.z, i);
        if (bad.length >= 8) break;
      }
    } else {
      for (const pt of aabbPts) {
        v.copy(pt).applyMatrix4(m);
        testPt(v.x, v.y, v.z, i);
        if (bad.length >= 8) break;
      }
    }
    if (bad.length >= 8) break;
  }
  expect(bad).toEqual([]);
}

describe('C7 Milestone 2: Sakuragi Old Town & Canal daylight art kit, motion rig & 4-look UI print', () => {
  const disposables: { dispose(): void }[] = [];

  afterEach(() => {
    while (disposables.length) disposables.pop()!.dispose();
  });

  it('keeps multiple merchant signs and lattice patterns in the old town', () => {
    const route=new NetworkRoute(SAKURAGI_CANAL_TRACK);
    for (const low of [true,false]) {
      const h=new Harbour();
      emitSakuragiStreets(h,createCityBatches(),route,low);
      const {tiles,geometry}=h.finish();
      geometry.dispose();
      expect(tiles.filter(t=>t.startsWith('BOARD_')).length).toBeGreaterThanOrEqual(8);
      expect(tiles.filter(t=>t.startsWith('UPPER_'))).toHaveLength(4);
    }
  });

  it('registers sakuragi-canal decorator, sakuragiArea, selectable=true, 4-look print, and zero broadcastSpire landmarks', () => {
    expect(SAKURAGI_CANAL_TRACK.cityDecorator).toBe('sakuragi-canal');
    expect(SAKURAGI_CANAL_TRACK.sakuragiArea).toBeDefined();
    expect(SAKURAGI_CANAL_TRACK.guessedGantries).toBe(false);
    expect(SAKURAGI_CANAL_TRACK.groundCutouts?.length).toBeGreaterThanOrEqual(2);
    expect(SAKURAGI_CANAL_TRACK.landmarks?.some(l => l.kind === 'broadcastSpire') ?? false).toBe(false);

    const def = getTrackDef('c7-sakuragi-canal');
    expect(def.selectable).toBe(true);
    expect(def.defaultLook).toBe('daylight');
    expect(def.biome).toBe('neoTokyo');
    expect(def.poster?.image).toBe('circuits/sakuragi-canal.webp');

    for (const look of LOOK_PRESET_IDS) {
      const svg = circuitPrintSvg('c7-sakuragi-canal', look);
      expect(svg).toContain('class="race-print"');
      expect(svg).toContain('</svg>');
    }
  });

  it('applies Sakuragi zoning with zero warnings, zero guessed gantries/overheads, and capped outer skyline', () => {
    const route = new NetworkRoute(SAKURAGI_CANAL_TRACK);
    const decor = createNetworkDecor(route, 1234);
    const plan = planNetworkCity(route, {
      seed: 1234,
      reserve: (grid, roads) => {
        decor.reserve(grid, roads);
        reserveSakuragi(route, grid, roads);
      },
    });

    expect(plan.warnings).toHaveLength(0);
    expect(plan.gantries).toHaveLength(0);
    expect(plan.overheads).toHaveLength(0);
    expect(plan.tunnels.map(t => [t.edgeId, t.authored])).toEqual([['canalUnderpass', true]]);

    const area = SAKURAGI_CANAL_TRACK.sakuragiArea!;
    let row2Count = 0;
    for (const b of plan.buildings) {
      if (b.row >= 2) row2Count++;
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

  it('emits static Sakuragi kit + GPU-instanced foliage with <= 12 disposable custom meshes, full-vertex & 3D instanced road clearance, and deterministic Low/High output', () => {
    const route = new NetworkRoute(SAKURAGI_CANAL_TRACK);
    const decor = createNetworkDecor(route, 1234);
    const plan = planNetworkCity(route, {
      seed: 1234,
      reserve: (grid, roads) => {
        decor.reserve(grid, roads);
        reserveSakuragi(route, grid, roads);
      },
    });

    const snapshots: { low: boolean; verts: number[]; instCounts: number[]; glow: number; signs: number }[] = [];

    for (const low of [false, true]) {
      const batches = createCityBatches();
      emitSakuragiKit(batches, route, low, plan);
      checkSceneryCoverage(route, plan, batches, {
        checkFlanks: true,
        minAtlasTiles: 32,
        maxAtlasHeightPx: 4096,
        forbidShinkaiSigns: true,
        decorPlan: decor.plan,
        minParkedCars: 12,
        parkedCarsCount: sakuragiStreetCars(route).length,
        minSpectators: low ? 0 : 60,
        spectatorsCount: sakuragiSpectators(route, low).length,
      });
      // 5 static custom meshes + up to 7 GPU-instanced Japanese foliage layers (<= 12 total)
      expect(batches.customMeshes.length).toBeLessThanOrEqual(12);
      expect(batches.customMeshes.length).toBeGreaterThanOrEqual(11);
      expect(batches.glow.length).toBeGreaterThan(20);
      expect(batches.signs.length).toBeGreaterThan(20);

      const verts: number[] = [];
      const instCounts: number[] = [];
      let totalTrees = 0;
      let totalUnderstory = 0;
      for (const m of batches.customMeshes) {
        expect(m.userData.disposeMaterial).toBe(true);
        verts.push(m.geometry.attributes.position.count);
        if (m instanceof THREE.InstancedMesh) {
          instCounts.push(m.count);
          checkInstancedRoadClearance(route, m);
          if (m.name === 'sakuragi-inst-shrubs' || m.name === 'sakuragi-inst-bamboo') {
            totalUnderstory += m.count;
          } else {
            totalTrees += m.count;
          }
        } else {
          instCounts.push(0);
          if (m.name === 'sakuragi-structures' || m.name === 'sakuragi-town') {
            const uv = m.geometry.attributes.uv;
            for (let i = 0; i < uv.count; i++) {
              if (uv.getY(i) < 0 || uv.getY(i) > 1) throw new Error('atlas V out of range');
            }
            checkGeometryRoadClearance(route, m.geometry, m.name);
          } else if (m.name === 'sakuragi-terrain') {
            checkGeometryRoadClearance(route, m.geometry, m.name);
          }
        }
        disposables.push(m.geometry);
        if (m.material instanceof THREE.Material) disposables.push(m.material);
      }
      if (!low) {
        expect(totalTrees).toBeGreaterThan(600);
        expect(totalUnderstory).toBeGreaterThan(200);
      } else {
        expect(totalTrees).toBeGreaterThan(200);
      }
      snapshots.push({ low, verts, instCounts, glow: batches.glow.length, signs: batches.signs.length });
    }

    // Determinism check: second High build matches vertex counts, instance counts & batch sizes identically.
    const repeat = createCityBatches();
    emitSakuragiKit(repeat, route, false, plan);
    expect(repeat.glow.length).toBe(snapshots[0].glow);
    expect(repeat.signs.length).toBe(snapshots[0].signs);
    expect(repeat.customMeshes.map(m => m.geometry.attributes.position.count)).toEqual(snapshots[0].verts);
    expect(repeat.customMeshes.map(m => (m instanceof THREE.InstancedMesh ? m.count : 0))).toEqual(snapshots[0].instCounts);
    for (const m of repeat.customMeshes) {
      disposables.push(m.geometry);
      if (m.material instanceof THREE.Material) disposables.push(m.material);
    }
  });

  it('updates Sakuragi motion rig cleanly: streetcar on S0 tramway, canal waterbus under S5, swaying banners & crossing lamps', () => {
    const route = new NetworkRoute(SAKURAGI_CANAL_TRACK);
    const s0 = route.edgeById('s0TramAve')!;
    const s5 = route.edgeById('s5DrawbridgeJump')!;

    for (const low of [false, true]) {
      const group = new THREE.Group();
      const rig = createSakuragiMotionRig(group, route, low);

      const tram = group.children.find(c => c.name === 'Sakuragi Vintage Streetcar') as THREE.Mesh;
      const boat = group.children.find(c => c.name === 'Sakuragi Canal Waterbus') as THREE.Mesh;
      const banners = group.children.find(c => c.name === 'Sakuragi Market Banners') as THREE.InstancedMesh;
      const lamps = group.children.find(c => c.name === 'Sakuragi Tram Crossing Lamps') as THREE.InstancedMesh;
      expect(tram).toBeDefined();
      expect(boat).toBeDefined();
      expect(banners).toBeDefined();
      expect(lamps).toBeDefined();
      expect(tram.userData.disposeMaterial).toBe(true);
      expect(banners.userData.disposeMaterial).toBe(true);
      expect(lamps.userData.disposeMaterial).toBe(true);

      rig.update(10.0);
      // Streetcar stays clear of s0TramAve road ribbon
      for (let i = 0; i < s0.sampleCount; i++) {
        expect(Math.hypot(s0.px[i] - tram.position.x, s0.pz[i] - tram.position.z)).toBeGreaterThanOrEqual(11.0);
      }
      // Waterbus clears S5 Drawbridge underside (`y = +3.55 m` vs boat top `+2.0 m`)
      for (let i = 0; i < s5.sampleCount; i++) {
        if (Math.hypot(s5.px[i] - boat.position.x, s5.pz[i] - boat.position.z) < 8.0) {
          expect(boat.position.y + 2.0).toBeLessThan(s5.py[i] - 1.0);
        }
      }

      const tramZ10 = tram.position.z;
      const boatZ10 = boat.position.z;
      const m10 = new THREE.Matrix4();
      banners.getMatrixAt(0, m10);

      rig.update(12.0);
      expect(tram.position.z).not.toBeCloseTo(tramZ10, 1);
      expect(boat.position.z).not.toBeCloseTo(boatZ10, 1);
      const m12 = new THREE.Matrix4();
      banners.getMatrixAt(0, m12);
      expect(m12.elements).not.toEqual(m10.elements);

      // Verify drifting sakura petals animate and reset cleanly to t = 0
      const petals = group.children.find(c => c.name === 'Sakuragi Drifting Petals') as THREE.InstancedMesh;
      expect(petals).toBeDefined();
      expect(petals.userData.disposeMaterial).toBe(true);
      rig.update(0);
      const p0 = new THREE.Matrix4();
      petals.getMatrixAt(0, p0);
      rig.update(4.5);
      const p4 = new THREE.Matrix4();
      petals.getMatrixAt(0, p4);
      expect(p4.elements).not.toEqual(p0.elements);
      rig.update(0);
      const pReset = new THREE.Matrix4();
      petals.getMatrixAt(0, pReset);
      expect(pReset.elements).toEqual(p0.elements);

      group.traverse(o => {
        if (o instanceof THREE.Mesh || o instanceof THREE.InstancedMesh) {
          o.geometry.dispose();
          if (o.userData.disposeMaterial && o.material instanceof THREE.Material) o.material.dispose();
        }
      });
    }
  });

  it('retains Sakuragi Phase 1 landmarks (Pagoda, Festival stalls, curved canal footbridge) with finite geometry on Low & High', () => {
    const route = new NetworkRoute(SAKURAGI_CANAL_TRACK);
    const plan = planNetworkCity(route, { seed: 1234, reserve: (g, r) => reserveSakuragi(route, g, r) });
    for (const low of [false, true]) {
      const batches = createCityBatches();
      emitSakuragiKit(batches, route, low, plan);
      const structs = batches.customMeshes.find(m => m.name === 'sakuragi-structures')!;
      const pos = structs.geometry.attributes.position;
      let pagodaMaxY = -Infinity;
      let footbridgeCrownY = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)).toBe(true);
        if (Math.hypot(x - SAKURAGI_PAGODA_POS[0], z - SAKURAGI_PAGODA_POS[2]) < 16) {
          if (y > pagodaMaxY) pagodaMaxY = y;
        }
        if (Math.abs(x - SAKURAGI_MAIN_CANAL_X) < 3 && Math.abs(z - SAKURAGI_FOOTBRIDGE_Z) < 2.5) {
          if (y > footbridgeCrownY) footbridgeCrownY = y;
        }
      }
      // 5-tier Pagoda rises tall above wooded hill on both High and Low
      expect(pagodaMaxY).toBeGreaterThan(48);
      // Curved pedestrian footbridge clears the moving waterbus (height ~2.0 m)
      expect(footbridgeCrownY).toBeGreaterThan(3.8);
      const tiles = structs.geometry.userData.tiles as string[];
      expect(tiles.some(t => t.startsWith('STALL_'))).toBe(true);

      // Phase 1.5 terrain continuity: sculpted wooded hill, park slopes & strict canal/cutout exclusion
      const terrain = batches.customMeshes.find(m => m.name === 'sakuragi-terrain')!;
      expect(terrain).toBeDefined();
      const tPos = terrain.geometry.attributes.position;
      expect(tPos.count).toBeGreaterThan(1200);
      const exclusions = sakuragiGroundExclusions(route);
      let hillMaxY = -Infinity;
      let cutoutHits = 0;
      for (let i = 0; i < tPos.count; i += 3) {
        const ax = tPos.getX(i), ay = tPos.getY(i), az = tPos.getZ(i);
        const bx = tPos.getX(i + 1), by = tPos.getY(i + 1), bz = tPos.getZ(i + 1);
        const cx = tPos.getX(i + 2), cy = tPos.getY(i + 2), cz = tPos.getZ(i + 2);
        expect(Number.isFinite(ax) && Number.isFinite(ay) && Number.isFinite(az)).toBe(true);
        if (Math.hypot(ax - SAKURAGI_PAGODA_POS[0], az - SAKURAGI_PAGODA_POS[2]) < 24) {
          hillMaxY = Math.max(hillMaxY, ay, by, cy);
        }
        if (exclusions.some(poly => triangleIntersectsPolygon2D(ax, az, bx, bz, cx, cz, poly))) {
          cutoutHits++;
        }
      }
      expect(hillMaxY).toBeGreaterThan(12.5);
      expect(cutoutHits).toBe(0);

      // C2 Lesson #1: 9-point full-footprint building-vs-terrain clearance check (no mounds poking into buildings!)
      const terrainYAt = (x: number, z: number): number => {
        let best = -Infinity;
        for (let i = 0; i < tPos.count; i += 3) {
          const ax = tPos.getX(i), ay = tPos.getY(i), az = tPos.getZ(i);
          const bx = tPos.getX(i + 1), by = tPos.getY(i + 1), bz = tPos.getZ(i + 1);
          const cx = tPos.getX(i + 2), cy = tPos.getY(i + 2), cz = tPos.getZ(i + 2);
          const v0x = cx - ax, v0z = cz - az;
          const v1x = bx - ax, v1z = bz - az;
          const v2x = x - ax, v2z = z - az;
          const det = v0x * v1z - v0z * v1x;
          if (Math.abs(det) < 1e-6) continue;
          const inv = 1 / det;
          const u = (v2x * v1z - v2z * v1x) * inv;
          const v = (v0x * v2z - v0z * v2x) * inv;
          if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) {
            const y = ay + u * (cy - ay) + v * (by - ay);
            if (y > best) best = y;
          }
        }
        return best;
      };
      const buildingHits: string[] = [];
      for (const b of plan.buildings) {
        if (b.y0 > 1.0) continue;
        const f = b.footprint;
        const rx = -f.az, rz = f.ax;
        const pts: [number, number][] = [[f.cx, f.cz]];
        for (const su of [-1, 0, 1]) {
          for (const sv of [-1, 0, 1]) {
            if (su === 0 && sv === 0) continue;
            pts.push([f.cx + f.ax * su * f.hu + rx * sv * f.hv, f.cz + f.az * su * f.hu + rz * sv * f.hv]);
          }
        }
        for (const [px, pz] of pts) {
          const ty = terrainYAt(px, pz);
          if (ty > 0.15) {
            buildingHits.push(`bldg(${px.toFixed(1)},${pz.toFixed(1)}):y=${ty.toFixed(2)}`);
            break;
          }
        }
      }
      // Red-Brick Tram Depot hero footprint stays clear of raised terrain
      for (const ox of [-14, 0, 14]) {
        for (const oz of [-7, 0, 7]) {
          const ty = terrainYAt(SAKURAGI_DEPOT_POS[0] + ox, SAKURAGI_DEPOT_POS[2] + oz);
          if (ty > 0.15) buildingHits.push(`depot(${ox},${oz}):y=${ty.toFixed(2)}`);
        }
      }
      expect(buildingHits.slice(0, 6)).toEqual([]);

      for (const m of batches.customMeshes) {
        disposables.push(m.geometry);
        if (m.material instanceof THREE.Material) disposables.push(m.material);
      }
    }
  });
});
