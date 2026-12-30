import { checkSceneryCoverage } from './sceneryCoverage';
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createCityBatches } from '../src/render/cityKit';
import { planNetworkCity } from '../src/render/cityPlan';
import {
  KAZAN_FURNACE_HALL_Z,
  KAZAN_HARBOUR_WATER_POLY,
  KAZAN_SLAG_CANAL_POLY,
  kazanSlagTunnelFrames,
} from '../src/render/districtPasses/kazanCommon';
import { emitKazanKit, reserveKazan } from '../src/render/kazanKit';
import { kazanSpectators, kazanYardCars } from '../src/render/districtPasses/kazanDistrict';
import { createKazanMotionRig } from '../src/render/kazanMotion';
import { LOOK_PRESET_IDS } from '../src/render/lookPresets';
import { createNetworkDecor } from '../src/render/networkDecor';
import { sampleTunnelLight } from '../src/render/tunnelLighting';
import { KAZAN_STEELWORKS_TRACK } from '../src/track/kazanSteelworksDef';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { getTrackDef } from '../src/tracks/registry';
import { circuitPrintSvg } from '../src/ui/circuit';
import { edition, panorama } from '../src/ui/courseArt';

function pointInPolygon(poly: readonly (readonly [number, number])[], x: number, z: number) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Full-vertex road, tunnel & jump headroom clearance check across every compiled edge of Kazan Steelworks.
 * Enforces >= 6.0 m clearance on normal roads, >= 6.5 m inside slagTunnel, and >= 10.0 m over conveyorJump.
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
          e.id === 'conveyorJump'
            ? roadY + 10.0
            : e.id === 'slagTunnel'
              ? roadY + 6.5
              : roadY + 6.0;
        if (lat > -lo + 0.05 && lat < ro - 0.05 && y >= roadY - 0.25 && y < minHeadroom) {
          bad.add(`${label}@${e.id}(${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)})`);
        }
      }
    }
  }
  expect([...bad].slice(0, 8)).toEqual([]);
}

describe('C8 Milestone 2: Kazan Steelworks & Quarry dusk art kit, clearances, motion & UI prints', () => {
  const disposables: { dispose(): void }[] = [];

  afterEach(() => {
    while (disposables.length) disposables.pop()!.dispose();
  });

  it('registers selectable kazan-steelworks decorator, kazanArea, poster, edition, panorama & 4-look kazanPrint', () => {
    const def = getTrackDef('c8-kazan-steelworks');
    expect(def.selectable).toBe(true);
    expect(def.poster?.image).toBe('circuits/kazan-steelworks.webp');
    expect(KAZAN_STEELWORKS_TRACK.cityDecorator).toBe('kazan-steelworks');
    expect(KAZAN_STEELWORKS_TRACK.kazanArea).toBeDefined();
    expect(KAZAN_STEELWORKS_TRACK.guessedGantries).toBe(false);
    expect((KAZAN_STEELWORKS_TRACK.landmarks ?? []).some(lm => lm.kind === 'broadcastSpire')).toBe(false);

    const ed = edition(def);
    expect(ed.kana).toBe('火山製鉄所　採石場環状');
    expect(ed.ink).toBe('#ff8a3d');
    for (const look of LOOK_PRESET_IDS) {
      const print = circuitPrintSvg(def.id, look);
      expect(print, `kazanPrint(${look})`).toContain('class="race-print"');
      expect(print).toContain('</svg>');
      expect(panorama(def, look)).toContain('class="landscape"');
    }
  });

  it('keeps Slag Canal strictly beneath elevated conveyorJump and Harbour Water strictly clear of roads', () => {
    const route = new NetworkRoute(KAZAN_STEELWORKS_TRACK);
    let jumpOverSlag = 0;
    let jumpMinYOverSlag = Infinity;
    for (const edge of route.compiledEdges) {
      for (let i = 0; i < edge.sampleCount; i++) {
        const x = edge.px[i];
        const y = edge.py[i];
        const z = edge.pz[i];
        expect(pointInPolygon(KAZAN_HARBOUR_WATER_POLY, x, z), `${edge.id} in harbour water`).toBe(false);
        if (pointInPolygon(KAZAN_SLAG_CANAL_POLY, x, z)) {
          expect(edge.id).toBe('conveyorJump');
          if (i > 0) jumpOverSlag += edge.sampleU[i] - edge.sampleU[i - 1];
          jumpMinYOverSlag = Math.min(jumpMinYOverSlag, y);
        }
      }
    }
    expect(jumpOverSlag).toBeGreaterThanOrEqual(40);
    expect(jumpMinYOverSlag).toBeGreaterThanOrEqual(8.0);
  });

  it('applies K0 zoning, zero Shinkai gantries, zero guessed overheads, zero buildings in quarry cutout, and zero warnings', () => {
    const route = new NetworkRoute(KAZAN_STEELWORKS_TRACK);
    const decor = createNetworkDecor(route, 1234);
    const plan = planNetworkCity(route, {
      seed: 1234,
      reserve: (grid, roads) => {
        decor.reserve(grid, roads);
        reserveKazan(route, grid, roads);
      },
    });

    expect(plan.warnings).toHaveLength(0);
    expect(plan.gantries).toHaveLength(0);
    expect(plan.overheads).toHaveLength(0);
    expect(plan.tunnels).toHaveLength(1);
    expect(plan.tunnels[0].edgeId).toBe('slagTunnel');

    const area = KAZAN_STEELWORKS_TRACK.kazanArea!;
    const cutout = KAZAN_STEELWORKS_TRACK.groundCutouts![0];
    for (const b of plan.buildings) {
      expect(b.row).toBeLessThan(2);
      expect(b.h).toBeLessThanOrEqual(14.0);
      expect(pointInPolygon(cutout, b.cx, b.cz)).toBe(false);
      expect(pointInPolygon(KAZAN_HARBOUR_WATER_POLY, b.cx, b.cz)).toBe(false);
      for (const r of area.suppressRects) {
        expect(b.cx >= r.minX && b.cx <= r.maxX && b.cz >= r.minZ && b.cz <= r.maxZ).toBe(false);
      }
    }
  });

  it('emits static Kazan kit with <= 4 disposable custom meshes, full-vertex road/tunnel/jump clearance, and deterministic output', () => {
    const route = new NetworkRoute(KAZAN_STEELWORKS_TRACK);
    const decor = createNetworkDecor(route, 1234);
    const plan = planNetworkCity(route, {
      seed: 1234,
      reserve: (grid, roads) => {
        decor.reserve(grid, roads);
        reserveKazan(route, grid, roads);
      },
    });

    const snapshots: { low: boolean; verts: number[]; glow: number; signs: number }[] = [];
    for (const low of [false, true]) {
      const batches = createCityBatches();
      emitKazanKit(batches, route, low, plan);
      checkSceneryCoverage(route, plan, batches, {
        checkFlanks: true,
        minAtlasTiles: 18,
        maxAtlasHeightPx: 4096,
        forbidShinkaiSigns: true,
        decorPlan: decor.plan,
        minParkedCars: 12,
        parkedCarsCount: kazanYardCars(route).length,
        minSpectators: low ? 0 : 32,
        spectatorsCount: kazanSpectators(route, low).length,
      });
      expect(batches.customMeshes.length).toBeLessThanOrEqual(4);
      expect(batches.customMeshes.length).toBeGreaterThanOrEqual(3);
      expect(batches.gantrySigns.length).toBe(2); // J1_FURNACE_SPLIT fork gantry
      expect(batches.glow.length).toBeGreaterThan(70);
      expect(batches.signs.length).toBeGreaterThan(12); // braking boards + backed corner chevrons

      const verts: number[] = [];
      for (const m of batches.customMeshes) {
        expect(m.userData.disposeMaterial).toBe(true);
        verts.push(m.geometry.attributes.position.count);
        if (m.name === 'kazan-structures') {
          // Look down into the yard between S1 and S2b, excluding the ridge and distant mills.
          const p=m.geometry.attributes.position;
          const bays=new Set<number>();
          for (let i=0;i<p.count;i++) {
            const x=p.getX(i), z=p.getZ(i);
            if (x>85 && x<276 && Math.abs(z+0.86*x+248)<9 && p.getY(i)>12) bays.add(Math.floor(x/24));
          }
          expect(bays.size).toBeGreaterThanOrEqual(7);
          const uv = m.geometry.attributes.uv;
          for (let i = 0; i < uv.count; i++) {
            if (uv.getY(i) < 0 || uv.getY(i) > 1) throw new Error('atlas V out of range');
          }
        }
        if (m.name === 'kazan-structures' || m.name === 'kazan-terrain') {
          checkGeometryRoadClearance(route, m.geometry, m.name);
        }
        disposables.push(m.geometry);
        if (m.material instanceof THREE.Material) disposables.push(m.material);
      }
      snapshots.push({ low, verts, glow: batches.glow.length, signs: batches.signs.length });
    }

    // Deterministic output check: second High build matches vertex counts and batch sizes identically.
    const repeat = createCityBatches();
    emitKazanKit(repeat, route, false, plan);
    expect(repeat.glow.length).toBe(snapshots[0].glow);
    expect(repeat.signs.length).toBe(snapshots[0].signs);
    expect(repeat.customMeshes.map(m => m.geometry.attributes.position.count)).toEqual(snapshots[0].verts);
    for (const m of repeat.customMeshes) {
      disposables.push(m.geometry);
      if (m.material instanceof THREE.Material) disposables.push(m.material);
    }
  });

  it('samples warm tunnelLighting inside slagTunnel and runs kazanMotion cleanly on High and Low', () => {
    const route = new NetworkRoute(KAZAN_STEELWORKS_TRACK);
    const frames = kazanSlagTunnelFrames(route);
    expect(frames.length).toBeGreaterThanOrEqual(40);
    const seg = [frames[0], frames[12]];
    const mid = frames[6];
    expect(sampleTunnelLight(mid.x, mid.y, mid.z, 12.0, seg).level).toBeGreaterThan(0.8);
    expect(sampleTunnelLight(0, 0, -105, 12.0, seg).level).toBe(0);

    for (const low of [false, true]) {
      const group = new THREE.Group();
      const rig = createKazanMotionRig(group, route, low);
      expect(group.children.length).toBeGreaterThanOrEqual(low ? 6 : 7);
      const expectedRigNames = [
        'Kazan Ore Conveyor Buckets',
        'Kazan Slag Tunnel Exhaust Fans',
        'Kazan Blast Furnace Flare Beacons',
        'Kazan Furnace Ladle Sparks',
        'Kazan Furnace Hearth Door',
        'Kazan Furnace Opening Glow',
        // Steam vents are the High-only child (thinning on Low).
        ...(!low ? ['Kazan Furnace Steam Vents'] : []),
      ];
      for (const name of expectedRigNames) {
        expect(group.getObjectByName(name), `${name} (${low ? 'low' : 'high'})`).toBeDefined();
      }
      if (low) expect(group.getObjectByName('Kazan Furnace Steam Vents')).toBeUndefined();
      const sparks = group.children.find(c => c.name === 'Kazan Furnace Ladle Sparks') as THREE.InstancedMesh;
      expect(sparks).toBeDefined();
      expect(sparks.userData.disposeMaterial).toBe(true);
      rig.update(0);
      const m0 = new THREE.Matrix4();
      sparks.getMatrixAt(0, m0);
      rig.update(14.5);
      const m14 = new THREE.Matrix4();
      sparks.getMatrixAt(0, m14);
      expect(m14.elements).not.toEqual(m0.elements);
      rig.update(0); // clean reset to t = 0
      const mReset = new THREE.Matrix4();
      sparks.getMatrixAt(0, mReset);
      expect(mReset.elements).toEqual(m0.elements);
      group.traverse(obj => {
        if (obj instanceof THREE.Mesh) {
          disposables.push(obj.geometry);
          if (obj.material instanceof THREE.Material && obj.userData.disposeMaterial) {
            disposables.push(obj.material);
          }
        }
      });
    }
  });

  it('retains Furnace Hall roof trusses (clear of start portal) and pit hydraulic excavator on both High and Low', () => {
    const route = new NetworkRoute(KAZAN_STEELWORKS_TRACK);
    const plan = planNetworkCity(route, { seed: 1234, reserve: (g, r) => reserveKazan(route, g, r) });
    for (const low of [false, true]) {
      const batches = createCityBatches();
      emitKazanKit(batches, route, low, plan);
      const structs = batches.customMeshes.find(m => m.name === 'kazan-structures')!;
      const pos = structs.geometry.attributes.position;
      let hallRoofVerts = 0;
      let startPortalOverhead = 0;
      let pitExcavatorVerts = 0;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)).toBe(true);
        if (Math.abs(x) < 10 && y > 13.5 && z >= KAZAN_FURNACE_HALL_Z[0] && z <= KAZAN_FURNACE_HALL_Z[1]) {
          hallRoofVerts++;
        }
        if (Math.abs(x) < 9 && y > 6 && z >= -110 && z <= -98) {
          startPortalOverhead++;
        }
        if (Math.hypot(x - -264, z - 342) < 22 && y > -8 && y < 12) {
          pitExcavatorVerts++;
        }
      }
      expect(hallRoofVerts).toBeGreaterThan(40);
      expect(startPortalOverhead).toBe(0);
      expect(pitExcavatorVerts).toBeGreaterThan(40);

      // Phase 1.5 terrain continuity: 3D ore stockpiles, pit spoil heaps & exposed Slag Canal (zero triangles over hot slag)
      const terrain = batches.customMeshes.find(m => m.name === 'kazan-terrain')!;
      expect(terrain).toBeDefined();
      const tPos = terrain.geometry.attributes.position;
      let stockpileMaxY = -Infinity;
      let pitSpoilMaxY = -Infinity;
      let slagInteriorHits = 0;
      for (let i = 0; i < tPos.count; i++) {
        const x = tPos.getX(i), y = tPos.getY(i), z = tPos.getZ(i);
        expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)).toBe(true);
        if (Math.hypot(x - 244, z - -504) < 18) stockpileMaxY = Math.max(stockpileMaxY, y);
        if (Math.hypot(x - -245, z - 380) < 16) pitSpoilMaxY = Math.max(pitSpoilMaxY, y);
        if (y > -1.0 && y < 3.0 && pointInPolygon(KAZAN_SLAG_CANAL_POLY, x, z)) slagInteriorHits++;
      }
      expect(stockpileMaxY).toBeGreaterThan(5.0);
      expect(pitSpoilMaxY).toBeGreaterThan(-6.0);
      expect(slagInteriorHits).toBe(0);

      for (const m of batches.customMeshes) {
        disposables.push(m.geometry);
        if (m.material instanceof THREE.Material) disposables.push(m.material);
      }
    }
  });
});
