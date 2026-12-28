import { terminalUse } from '../src/render/districtPasses/minatoTerminals';
import { checkSceneryCoverage } from './sceneryCoverage';
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Harbour } from '../src/render/harbourArt';
import { emitMinatoLogistics } from '../src/render/districtPasses/minatoLogistics';
import { createCityBatches } from '../src/render/cityKit';
import { planNetworkCity, polygonSignedDistance } from '../src/render/cityPlan';
import { emitMinatoKit, reserveMinato } from '../src/render/minatoKit';
import { minatoCustomsCars, minatoSpectators } from '../src/render/districtPasses/minatoInterchange';
import { createMinatoMotionRig } from '../src/render/minatoMotion';
import { createNetworkDecor } from '../src/render/networkDecor';
import { MINATO_RADAR_Y, MINATO_TOWER_X, MINATO_TOWER_Z } from '../src/render/districtPasses/minatoCommon';
import { triangleIntersectsPolygon2D } from '../src/render/groundContinuityPlan';
import { MINATO_INTERCHANGE_TRACK } from '../src/track/minatoInterchangeDef';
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

/**
 * Full-vertex clearance audit against every compiled road ribbon, enforcing >= 7.8 m headroom
 * over S0 (3-tier hub) & S2a mid-deck and >= 6.0 m headroom on every other road edge.
 */
function checkGeometryRoadClearance(
  route: NetworkRoute,
  mesh: THREE.Mesh,
  label: string,
) {
  const geo = mesh.geometry;
  const pos = geo.attributes.position;
  if (!pos || pos.count === 0) return;
  const bad = new Set<string>();
  const p = new THREE.Vector3();
  const instMat = new THREE.Matrix4();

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
        const headroom = e.id === 's0CustomsStraight' || e.id === 's2aInterchangeMid' ? 7.8 : 6.0;
        if (lat > -lo + 0.05 && lat < ro - 0.05 && y >= roadY - 0.25 && y < roadY + headroom) {
          bad.add(`${label}@${e.id}(${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)})`);
        }
      }
    }
  };

  if (mesh instanceof THREE.InstancedMesh) {
    // Check bounding anchor & sampled vertices of every world-space instance against all roads
    const step = Math.max(1, Math.floor(pos.count / 12));
    for (let inst = 0; inst < mesh.count; inst++) {
      mesh.getMatrixAt(inst, instMat);
      for (let i = 0; i < pos.count; i += step) {
        p.fromBufferAttribute(pos, i).applyMatrix4(instMat);
        checkPt(p.x, p.y, p.z);
      }
    }
  } else {
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      checkPt(p.x, p.y, p.z);
    }
  }
  expect([...bad].slice(0, 8)).toEqual([]);
}

describe('C3 Milestone 2: Minato Freight & Interchange daylight harbour art kit & motion rig', () => {
  const disposables: { dispose(): void }[] = [];

  afterEach(() => {
    while (disposables.length) disposables.pop()!.dispose();
  });

  it('keeps the quay canyon and mixes distinct port uses outside it', () => {
    const uses = (x:number,z:number) => Array.from({length:1000},(_,seed)=>terminalUse(x,z,seed));
    expect(new Set(uses(0,380))).toEqual(new Set(['cargo']));
    expect(uses(240,270).filter(use=>use==='fuel').length).toBeGreaterThan(500);
    expect(uses(40,-240)).toContain('cold');
    expect(uses(-200,290)).toContain('workshop');
    expect(uses(25,-70)).toContain('office');
    const cargo = uses(45,90).filter(use=>use==='cargo').length;
    expect(cargo).toBeGreaterThanOrEqual(350);
    expect(cargo).toBeLessThanOrEqual(500);
  });

  it('keeps loading bays and parked freight clear of the live siding and harbour on both presets', () => {
    const route = new NetworkRoute(MINATO_INTERCHANGE_TRACK);
    const water = route.definition.waterfront!.water;
    for (const low of [false, true]) {
      const h = new Harbour();
      emitMinatoLogistics(h, route, low);
      const { geometry, tiles } = h.finish();
      const p = geometry.attributes.position;
      let conflicts = 0;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i);
        if (pointInPolygon(water, x, z) || (z >= -152 && z <= 175 && Math.abs(x - 104) < 3)) conflicts++;
      }
      geometry.dispose();
      expect(tiles).toEqual(expect.arrayContaining(['SHUTTER_PORT', 'CARGO_RUST', 'CARGO_TEAL']));
      expect(conflicts).toBe(0);
    }
  });

  it('registers minato-interchange decorator, minatoArea, waterfront, guessedGantries=false, and 1080p poster', () => {
    expect(MINATO_INTERCHANGE_TRACK.cityDecorator).toBe('minato-interchange');
    expect(MINATO_INTERCHANGE_TRACK.minatoArea).toBeDefined();
    expect(MINATO_INTERCHANGE_TRACK.waterfront).toBeDefined();
    expect(MINATO_INTERCHANGE_TRACK.guessedGantries).toBe(false);
    expect(getTrackDef('c3-minato-interchange').poster?.image).toBe('circuits/minato-interchange.webp');
  });

  it('keeps every ground-level road >= 5 m outside harbour water while s5QuayJump spans the recessed barge slip', () => {
    const route = new NetworkRoute(MINATO_INTERCHANGE_TRACK);
    const poly = MINATO_INTERCHANGE_TRACK.waterfront!.water;
    const xs = new Float64Array(poly.map(p => p[0]));
    const zs = new Float64Array(poly.map(p => p[1]));

    let minLowClearance = Infinity;
    let s5OverWater = 0;
    let s5MinYOverWater = Infinity;

    for (const edge of route.compiledEdges) {
      for (let i = 0; i < edge.sampleCount; i++) {
        const rx = -edge.planTz[i];
        const rz = edge.planTx[i];
        for (const off of [edge.leftRibbonOffsets[i] - 2.0, 0, edge.rightRibbonOffsets[i] + 2.0]) {
          const px = edge.px[i] + rx * off;
          const pz = edge.pz[i] + rz * off;
          if (edge.py[i] < 2.8) {
            minLowClearance = Math.min(minLowClearance, polygonSignedDistance(xs, zs, px, pz));
          }
        }
        if (edge.id === 's5QuayJump' && i > 0 && pointInPolygon(poly, edge.px[i], edge.pz[i])) {
          s5OverWater += edge.sampleU[i] - edge.sampleU[i - 1];
          s5MinYOverWater = Math.min(s5MinYOverWater, edge.py[i]);
        }
      }
    }

    expect(minLowClearance).toBeGreaterThanOrEqual(5);
    expect(s5OverWater).toBeGreaterThanOrEqual(40);
    expect(s5MinYOverWater).toBeGreaterThanOrEqual(3.0);
  });

  it('applies Minato zoning with zero warnings, zero guessed gantries/tunnels, and zero buildings in water', () => {
    const route = new NetworkRoute(MINATO_INTERCHANGE_TRACK);
    const decor = createNetworkDecor(route, 1234);
    const plan = planNetworkCity(route, {
      seed: 1234,
      reserve: (grid, roads) => {
        decor.reserve(grid, roads);
        reserveMinato(route, grid, roads);
      },
    });

    expect(plan.warnings).toHaveLength(0);
    expect(plan.tunnels).toHaveLength(0);
    expect(plan.gantries).toHaveLength(0);
    expect(decor.plan?.waterfront).not.toBeNull();

    const area = MINATO_INTERCHANGE_TRACK.minatoArea!;
    const water = MINATO_INTERCHANGE_TRACK.waterfront!.water;
    let westSkylineCount = 0;
    for (const b of plan.buildings) {
      expect(pointInPolygon(water, b.cx, b.cz)).toBe(false);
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
      const cl = area.portSkyline;
      if (b.cx >= cl.minX && b.cx <= cl.maxX && b.cz >= cl.minZ && b.cz <= cl.maxZ) westSkylineCount++;
    }
    expect(westSkylineCount).toBeGreaterThanOrEqual(6);
  });

  it('emits deterministic Low/High Minato kit with <= 4 disposable custom meshes and clean road & 3-tier clearance', () => {
    const route = new NetworkRoute(MINATO_INTERCHANGE_TRACK);
    const decor = createNetworkDecor(route, 1234);
    const plan = planNetworkCity(route, {
      seed: 1234,
      reserve: (grid, roads) => {
        decor.reserve(grid, roads);
        reserveMinato(route, grid, roads);
      },
    });

    const snapshots: number[][] = [];
    for (const low of [false, true]) {
      const batches = createCityBatches();
      emitMinatoKit(batches, route, low, plan);
      const cars = minatoCustomsCars(route);
      const specs = minatoSpectators(route, low);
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
        minAtlasTiles: 22,
        maxAtlasHeightPx: 4096,
        forbidShinkaiSigns: true,
        decorPlan: decor.plan,
        minParkedCars: 14,
        parkedCarsCount: cars.length,
        minSpectators: low ? 0 : 48,
        spectatorsCount: specs.length,
      });
      expect(batches.customMeshes.length).toBeLessThanOrEqual(4);
      expect(batches.customMeshes.length).toBe(4);
      expect(batches.signs.length).toBeGreaterThan(20); // backed corner chevrons across R <= 45 m corners

      const water = MINATO_INTERCHANGE_TRACK.waterfront!.water;
      for (const m of batches.customMeshes) {
        expect(m.userData.disposeMaterial).toBe(true);
        if (m.name === 'minato-structures') {
          const uv = m.geometry.attributes.uv;
          // The inspection portal starts with untextured steel. All its faces
          // sample a single white texel without changing the adjacent signs.
          expect(uv.getX(0)).toBe(0.125);
          expect(uv.getY(0)).toBe(0.9375);
          for (let i = 0; i < uv.count; i++) {
            if (uv.getY(i) < 0 || uv.getY(i) > 1) throw new Error('atlas V out of range');
          }
        }
        if (m.name === 'minato-grounds') {
          const pos = m.geometry.attributes.position;
          expect(pos.count).toBeGreaterThan(300);
          for (let i = 0; i < pos.count; i += 3) {
            expect(
              triangleIntersectsPolygon2D(
                pos.getX(i), pos.getZ(i),
                pos.getX(i + 1), pos.getZ(i + 1),
                pos.getX(i + 2), pos.getZ(i + 2),
                water,
              ),
            ).toBe(false);
          }
        }
        checkGeometryRoadClearance(route, m, m.name);
        disposables.push(m.geometry);
        if (m.material instanceof THREE.Material) disposables.push(m.material);
      }
      if (!low) {
        const structMesh = batches.customMeshes.find(m => m.name === 'minato-structures')!;
        const structPos = structMesh.geometry.attributes.position.array as Float32Array;
        snapshots.push([structPos.length, structPos[0], structPos[1], structPos[structPos.length - 1]]);
      }
    }

    // Determinism check: second High build must emit byte-identical vertex arrays
    const repeat = createCityBatches();
    emitMinatoKit(repeat, route, false, plan);
    const repeatStruct = repeat.customMeshes.find(m => m.name === 'minato-structures')!;
    const repeatPos = repeatStruct.geometry.attributes.position.array as Float32Array;
    expect([repeatPos.length, repeatPos[0], repeatPos[1], repeatPos[repeatPos.length - 1]]).toEqual(snapshots[0]);
    for (const m of repeat.customMeshes) {
      disposables.push(m.geometry);
      if (m.material instanceof THREE.Material) disposables.push(m.material);
    }
  });

  it('updates Minato motion rig: crane trolleys, S3 freight loco (t ~ 20-24 s), S5 tugboat (t ~ 34-39 s), and radar dish', () => {
    const route = new NetworkRoute(MINATO_INTERCHANGE_TRACK);
    const water = MINATO_INTERCHANGE_TRACK.waterfront!.water;

    for (const low of [false, true]) {
      const group = new THREE.Group();
      const rig = createMinatoMotionRig(group, route, low);

      const trolleys = group.children.filter(c => c.name.startsWith('Minato Crane Trolley'));
      expect(trolleys).toHaveLength(low ? 3 : 5);
      const jumpTrolley = group.children.find(c => c.name === 'Minato Jump Crane Trolley')!;
      expect(jumpTrolley).toBeDefined();
      const jt0z = jumpTrolley.position.z;
      const t0x = trolleys[0].position.x;

      // Freight loco passing parallel S3 rail siding at t = 22 s
      rig.update(22.0);
      const loco = group.children.find(c => c.name === 'Minato Freight Loco')!;
      expect(loco.visible).toBe(true);
      expect(loco.position.x).toBeCloseTo(104, 0);
      expect(loco.position.z).toBeGreaterThan(-40);
      expect(loco.position.z).toBeLessThan(150);
      expect(trolleys[0].position.x).not.toBeCloseTo(t0x, 2);
      expect(jumpTrolley.position.z).not.toBeCloseTo(jt0z, 2);
      // Safely offset suspended load stays South of S5 road envelope (z > 395)
      expect(jumpTrolley.position.z).toBeGreaterThan(395);

      // Rotating port radar dish atop the 75 m Control Tower
      const radar = group.children.find(c => c.name === 'Minato Port Radar Dish')!;
      expect(radar.position.x).toBeCloseTo(MINATO_TOWER_X, 1);
      expect(radar.position.y).toBeCloseTo(MINATO_RADAR_Y, 1);
      expect(radar.position.z).toBeCloseTo(MINATO_TOWER_Z, 1);
      const r22 = radar.rotation.y;

      // Tugboat crossing the recessed barge slip right below S5 jump at t = 36.5 s
      rig.update(36.5);
      const tug = group.children.find(c => c.name === 'Minato Harbour Tugboat')!;
      expect(pointInPolygon(water, tug.position.x, tug.position.z)).toBe(true);
      expect(tug.position.x).toBeCloseTo(51.5, 0);
      expect(tug.position.z).toBeGreaterThan(360);
      expect(tug.position.z).toBeLessThan(386);
      expect(radar.rotation.y).not.toBeCloseTo(r22, 1);

      group.traverse(o => {
        if (o instanceof THREE.Mesh) {
          disposables.push(o.geometry);
          if (o.userData.disposeMaterial && o.material instanceof THREE.Material) disposables.push(o.material);
        }
      });
    }
  });
});
