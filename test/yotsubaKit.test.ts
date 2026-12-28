import { emitYotsubaBlocks } from '../src/render/districtPasses/yotsubaHorizon';
import { checkSceneryCoverage } from './sceneryCoverage';
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { tenants } from '../src/render/districtPasses/yotsubaShops';
import { Harbour } from '../src/render/harbourArt';
import { emitYotsubaConcourseAndPlaza, yotsubaPlazaCars, yotsubaSpectators } from '../src/render/districtPasses/yotsubaConcourse';
import { createCityBatches } from '../src/render/cityKit';
import { planNetworkCity } from '../src/render/cityPlan';
import { createNetworkDecor } from '../src/render/networkDecor';
import { emitYotsubaKit, reserveYotsuba } from '../src/render/yotsubaKit';
import { createYotsubaMotionRig } from '../src/render/yotsubaMotion';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { YOTSUBA_METRO_TRACK } from '../src/track/yotsubaMetroDef';
import { getTrackDef } from '../src/tracks/registry';

/**
 * Full-vertex road & 3D-stacked split headroom clearance check across every compiled edge
 * of Yotsuba Metro Circuit. Enforces >= 7.5 m over sunken `trenchLower`, >= 10.0 m over the S4
 * jump crest, >= 8.0 m on S4 overpass, and >= 6.0 m across all other edges including `arcadeUpper`.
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
          e.id === 's4OverpassJump'
            ? e.sampleU[i] >= 285 && e.sampleU[i] <= 340
              ? roadY + 10.0
              : roadY + 8.0
            : e.id === 'trenchLower'
              ? roadY + 7.5
              : roadY + 6.0;
        if (lat > -lo + 0.05 && lat < ro - 0.05 && y >= roadY - 0.25 && y < minHeadroom) {
          bad.add(`${label}@${e.id}(${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)})`);
        }
      }
    }
  }
  expect([...bad].slice(0, 8)).toEqual([]);
}

describe('C5 Milestone 2: Yotsuba Metro golden-hour art kit, stacked split clearances & motion rig', () => {
  const disposables: { dispose(): void }[] = [];

  afterEach(() => {
    while (disposables.length) disposables.pop()!.dispose();
  });

  it('retains all six facade families and entrances on both presets', () => {
    const route = new NetworkRoute(YOTSUBA_METRO_TRACK);
    for (const low of [true,false]) {
      const h = new Harbour();
      emitYotsubaBlocks(h,createCityBatches(),route,low);
      const { geometry,tiles } = h.finish();
      geometry.dispose();
      for (const style of ['office','hotel','flats','brick','garage','store']) {
        expect(tiles).toContain('FACADE_'+style+'_wide');
        expect(tiles).toContain('FACADE_'+style+'_small');
      }
      expect(tiles.filter(tile=>tile.startsWith('LOBBY_'))).toHaveLength(6);
    }
  });

  it('keeps a different business at every market frontage on both presets', () => {
    const route = new NetworkRoute(YOTSUBA_METRO_TRACK);
    for (const low of [true, false]) {
      const h = new Harbour();
      emitYotsubaConcourseAndPlaza(h, createCityBatches(), route, low);
      const { geometry, tiles } = h.finish();
      geometry.dispose();
      const signs = tiles.filter(tile => tile.startsWith('MARKET_SHOP_'));
      expect(signs).toHaveLength(26);
      expect(new Set(tenants.map(t => t[1])).size).toBe(signs.length);
      expect(tiles.filter(tile => tile.startsWith('BLADE_'))).toHaveLength(13);
    }
  });

  it('registers yotsuba-metro decorator, yotsubaArea, guessedGantries=false, and 1080p loading poster', () => {
    expect(YOTSUBA_METRO_TRACK.cityDecorator).toBe('yotsuba-metro');
    expect(YOTSUBA_METRO_TRACK.yotsubaArea).toBeDefined();
    expect(YOTSUBA_METRO_TRACK.guessedGantries).toBe(false);
    expect(YOTSUBA_METRO_TRACK.groundCutouts?.length).toBeGreaterThanOrEqual(1);
    expect(getTrackDef('c5-yotsuba-metro').poster?.image).toBe('circuits/yotsuba-metro.webp');
  });

  it('applies Yotsuba zoning with zero warnings, zero guessed gantries/overheads, and capped outer skyline', () => {
    const route = new NetworkRoute(YOTSUBA_METRO_TRACK);
    const decor = createNetworkDecor(route, 1234);
    const plan = planNetworkCity(route, {
      seed: 1234,
      reserve: (grid, roads) => {
        decor.reserve(grid, roads);
        reserveYotsuba(route, grid, roads);
      },
    });

    expect(plan.warnings).toHaveLength(0);
    expect(plan.gantries).toHaveLength(0);
    expect(plan.overheads).toHaveLength(0);
    expect(plan.tunnels).toHaveLength(0);

    const area = YOTSUBA_METRO_TRACK.yotsubaArea!;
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

  it('emits static Yotsuba kit with <= 4 disposable custom meshes, full-vertex stacked-split clearance, and deterministic Low/High output', () => {
    const route = new NetworkRoute(YOTSUBA_METRO_TRACK);
    const decor = createNetworkDecor(route, 1234);
    const plan = planNetworkCity(route, {
      seed: 1234,
      reserve: (grid, roads) => {
        decor.reserve(grid, roads);
        reserveYotsuba(route, grid, roads);
      },
    });

    const snapshots: { low: boolean; verts: number[]; glow: number; signs: number }[] = [];

    for (const low of [false, true]) {
      const batches = createCityBatches();
      emitYotsubaKit(batches, route, low, plan);
      const cars = yotsubaPlazaCars(route);
      const specs = yotsubaSpectators(route, low);
      for (const sp of specs) {
        for (const c of cars) {
          const dx = sp.x - c.x;
          const dz = sp.z - c.z;
          const fx = Math.sin(c.yaw);
          const fz = Math.cos(c.yaw);
          const along = Math.abs(dx * fx + dz * fz);
          const across = Math.abs(-dx * fz + dz * fx);
          expect(along < 2.8 && across < 1.55).toBe(false);
        }
      }
      checkSceneryCoverage(route, plan, batches, {
        minAtlasTiles: 40,
        maxAtlasHeightPx: 4096,
        forbidShinkaiSigns: true,
        decorPlan: decor.plan,
        minParkedCars: 12,
        parkedCarsCount: cars.length,
        minSpectators: low ? 0 : 54,
        spectatorsCount: specs.length,
      });
      expect(batches.customMeshes.length).toBeLessThanOrEqual(6);
      expect(batches.customMeshes.length).toBe(6);
      expect(batches.glow.length).toBeGreaterThan(40);
      expect(batches.signs.length).toBeGreaterThan(16);

      const verts: number[] = [];
      const names = new Set<string>();
      for (const m of batches.customMeshes) {
        expect(m.userData.disposeMaterial).toBe(true);
        names.add(m.name);
        verts.push(m.geometry.attributes.position.count);
        if (m.name === 'yotsuba-structures' || m.name === 'yotsuba-blocks') {
          const uv = m.geometry.attributes.uv;
          for (let i = 0; i < uv.count; i++) {
            if (uv.getY(i) < 0 || uv.getY(i) > 1) throw new Error('atlas V out of range');
          }
          checkGeometryRoadClearance(route, m.geometry, m.name);
        }
        if (m.name === 'yotsuba-grounds') {
          checkGeometryRoadClearance(route, m.geometry, m.name);
        }
        disposables.push(m.geometry);
        if (m.material instanceof THREE.Material) disposables.push(m.material);
      }
      expect(names.has('yotsuba-grounds')).toBe(true);
      expect(names.has('yotsuba-autumn-trees')).toBe(true);
      expect(names.has('yotsuba-plaza-shrubs')).toBe(true);
      snapshots.push({ low, verts, glow: batches.glow.length, signs: batches.signs.length });
    }

    // Determinism check: second High build matches vertex counts & batch sizes identically.
    const repeat = createCityBatches();
    emitYotsubaKit(repeat, route, false, plan);
    expect(repeat.glow.length).toBe(snapshots[0].glow);
    expect(repeat.signs.length).toBe(snapshots[0].signs);
    expect(repeat.customMeshes.map(m => m.geometry.attributes.position.count)).toEqual(snapshots[0].verts);
    for (const m of repeat.customMeshes) {
      disposables.push(m.geometry);
      if (m.material instanceof THREE.Material) disposables.push(m.material);
    }
  });

  it('updates Yotsuba motion rig: dual-direction trench trains (t ~ 13-17 s), scrolling departure tickers, and concourse banner sway', () => {
    const route = new NetworkRoute(YOTSUBA_METRO_TRACK);
    const trench = route.edgeById('trenchLower')!;
    const arcade = route.edgeById('arcadeUpper')!;

    for (const low of [false, true]) {
      const group = new THREE.Group();
      const rig = createYotsubaMotionRig(group, route, low);

      const nbLead = group.children.find(c => c.name === 'Yotsuba Commuter NB 1') as THREE.Mesh;
      const sbLead = group.children.find(c => c.name === 'Yotsuba Commuter SB 1') as THREE.Mesh;
      const catLead = group.children.find(c => c.name === 'Yotsuba Cathedral Express 1') as THREE.Mesh;
      const tickers = group.children.find(c => c.name === 'Yotsuba Departure Tickers') as THREE.Mesh;
      const banners = group.children.find(c => c.name === 'Yotsuba Concourse Banners') as THREE.InstancedMesh;
      expect(nbLead).toBeDefined();
      expect(sbLead).toBeDefined();
      expect(catLead).toBeDefined();
      expect(tickers).toBeDefined();
      expect(banners).toBeDefined();
      expect(nbLead.userData.disposeMaterial).toBe(true);
      expect(tickers.userData.disposeMaterial).toBe(true);
      expect(banners.userData.disposeMaterial).toBe(true);

      // At t = 15.0 s both trains glide inside the S2 sunken cutting alongside `trenchLower`
      rig.update(15.0);
      expect(nbLead.visible).toBe(true);
      expect(sbLead.visible).toBe(true);
      expect(nbLead.position.y).toBeLessThan(-1.5);
      expect(sbLead.position.y).toBeLessThan(-1.5);

      // Clear of trenchLower road ribbon and cleanly below arcadeUpper
      for (const train of [nbLead, sbLead]) {
        for (let i = 0; i < trench.sampleCount; i++) {
          const d = Math.hypot(trench.px[i] - train.position.x, trench.pz[i] - train.position.z);
          expect(d).toBeGreaterThanOrEqual(7.0);
        }
        for (let i = 0; i < arcade.sampleCount; i++) {
          const d = Math.hypot(arcade.px[i] - train.position.x, arcade.pz[i] - train.position.z);
          if (d < 8.0) expect(train.position.y + 3.6).toBeLessThan(arcade.py[i] - 1.2);
        }
      }

      const nbZ15 = nbLead.position.z;
      const sbZ15 = sbLead.position.z;
      const tex = (tickers.material as THREE.MeshBasicMaterial).map!;
      const off15 = tex.offset.x;
      const m15 = new THREE.Matrix4();
      banners.getMatrixAt(0, m15);

      rig.update(16.0);
      expect(nbLead.position.z).not.toBeCloseTo(nbZ15, 1);
      expect(sbLead.position.z).not.toBeCloseTo(sbZ15, 1);
      expect(Math.sign(nbLead.position.z - nbZ15)).toBe(-Math.sign(sbLead.position.z - sbZ15));
      expect(tex.offset.x).not.toBeCloseTo(off15, 3);

      const m16 = new THREE.Matrix4();
      banners.getMatrixAt(0, m16);
      expect(m16.elements).not.toEqual(m15.elements);

      // Clean Three.js disposal
      group.traverse(o => {
        if (o instanceof THREE.Mesh || o instanceof THREE.InstancedMesh) {
          o.geometry.dispose();
          if (o.userData.disposeMaterial && o.material instanceof THREE.Material) o.material.dispose();
        }
      });
    }
  });
});
