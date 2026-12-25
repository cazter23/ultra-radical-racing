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

  it('emits static Sakuragi kit with <= 4 disposable custom meshes, full-vertex 3D road clearance, and deterministic Low/High output', () => {
    const route = new NetworkRoute(SAKURAGI_CANAL_TRACK);
    const decor = createNetworkDecor(route, 1234);
    const plan = planNetworkCity(route, {
      seed: 1234,
      reserve: (grid, roads) => {
        decor.reserve(grid, roads);
        reserveSakuragi(route, grid, roads);
      },
    });

    const snapshots: { low: boolean; verts: number[]; glow: number; signs: number }[] = [];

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
      expect(batches.customMeshes.length).toBeLessThanOrEqual(4);
      expect(batches.customMeshes.length).toBe(4);
      expect(batches.glow.length).toBeGreaterThan(20);
      expect(batches.signs.length).toBeGreaterThan(20);

      const verts: number[] = [];
      for (const m of batches.customMeshes) {
        expect(m.userData.disposeMaterial).toBe(true);
        verts.push(m.geometry.attributes.position.count);
        if (m.name === 'sakuragi-structures' || m.name === 'sakuragi-town') {
          const uv = m.geometry.attributes.uv;
          for (let i = 0; i < uv.count; i++) {
            if (uv.getY(i) < 0 || uv.getY(i) > 1) throw new Error('atlas V out of range');
          }
          checkGeometryRoadClearance(route, m.geometry, m.name);
        }
        disposables.push(m.geometry);
        if (m.material instanceof THREE.Material) disposables.push(m.material);
      }
      snapshots.push({ low, verts, glow: batches.glow.length, signs: batches.signs.length });
    }

    // Determinism check: second High build matches vertex counts & batch sizes identically.
    const repeat = createCityBatches();
    emitSakuragiKit(repeat, route, false, plan);
    expect(repeat.glow.length).toBe(snapshots[0].glow);
    expect(repeat.signs.length).toBe(snapshots[0].signs);
    expect(repeat.customMeshes.map(m => m.geometry.attributes.position.count)).toEqual(snapshots[0].verts);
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

      group.traverse(o => {
        if (o instanceof THREE.Mesh || o instanceof THREE.InstancedMesh) {
          o.geometry.dispose();
          if (o.userData.disposeMaterial && o.material instanceof THREE.Material) o.material.dispose();
        }
      });
    }
  });
});
