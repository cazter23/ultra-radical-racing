// Shared circuit test helpers: road-clearance audits, standard route invariants,
// and pack-race telemetry setup. No test thresholds are weakened here.
import { expect } from 'vitest';
import * as THREE from 'three';
import type { CompiledEdge, NetworkRoute } from '../src/track/NetworkRoute';
import { CARS } from '../src/car/cars';
import { EventBus } from '../src/game/events';
import { RACE } from '../src/game/raceConfig';
import { buildRaceWorld, defaultRaceSetup } from '../src/game/raceSetup';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { emptyInput } from '../src/input/Keyboard';
import { getTrackDef } from '../src/tracks/registry';

export interface RoadClearanceEdgeBounds {
  e: CompiledEdge;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function buildTestEdgeBounds(route: NetworkRoute): RoadClearanceEdgeBounds[] {
  return route.compiledEdges.map(e => {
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
}

export interface GeometryRoadClearanceOptions {
  /** Minimum allowed headroom above roadY for an edge sample. Default `roadY + 6`. */
  minHeadroom?: (edge: CompiledEdge, i: number, roadY: number) => number;
  /** Max failures reported. Default 8. */
  maxReported?: number;
  /** Sample indexed triangle edges every ~2 m instead of vertices (Shinkai F6/F8). */
  indexedEdgeSamples?: boolean;
  /** Sample terrain triangle interiors (Arashi terrain). */
  sampleTriangleInteriors?: boolean;
  /** For InstancedMesh targets, sample vertices every floor(pos.count / divisor). */
  instancedVertexDivisor?: number;
  /** Also reject kerb-mounted lights near road surfaces (Shinkai F6/F8). */
  checkKerbLight?: boolean;
  allowGroundEdgeLight?: boolean;
}

/** Full-vertex road/headroom clearance audit against every compiled edge of a NetworkRoute. */
export function checkGeometryRoadClearance(
  route: NetworkRoute,
  target: THREE.BufferGeometry | THREE.Mesh,
  label: string,
  opts: GeometryRoadClearanceOptions = {},
): void {
  const mesh = target instanceof THREE.Mesh ? target : null;
  const geo = mesh ? mesh.geometry : target as THREE.BufferGeometry;
  const pos = geo.attributes.position;
  if (!pos || pos.count === 0) return;
  const bad = new Set<string>();
  const p = new THREE.Vector3();
  const minHeadroomFor = opts.minHeadroom ?? ((_e, _i, roadY) => roadY + 6.0);
  const edgeBounds = buildTestEdgeBounds(route);

  const checkPt = (x: number, y: number, z: number) => {
    for (let bi = 0; bi < edgeBounds.length; bi++) {
      const eb = edgeBounds[bi];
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
        const minHeadroom = minHeadroomFor(e, i, roadY);
        if (lat > -lo + 0.05 && lat < ro - 0.05 && y >= roadY - 0.25 && y < minHeadroom) {
          bad.add(`${label}@${e.id}(${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)})`);
        }
        if (
          opts.checkKerbLight && !opts.allowGroundEdgeLight &&
          lat > -lo - 0.15 && lat < ro + 0.15 && y >= roadY && y < roadY + 0.5
        ) {
          bad.add(`${label}-kerb@${e.id}(${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)})`);
        }
      }
    }
  };

  if (opts.indexedEdgeSamples) {
    const index = geo.index;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    if (index) {
      for (let i = 0; i < index.count; i++) {
        a.fromBufferAttribute(pos, index.getX(i));
        b.fromBufferAttribute(pos, index.getX(i % 3 === 2 ? i - 2 : i + 1));
        const steps = Math.max(1, Math.ceil(Math.hypot(a.x - b.x, a.z - b.z) / 2));
        for (let j = 0; j < steps; j++) {
          p.lerpVectors(a, b, j / steps);
          checkPt(p.x, p.y, p.z);
        }
      }
    } else {
      for (let i = 0; i < pos.count; i++) checkPt(pos.getX(i), pos.getY(i), pos.getZ(i));
    }
  } else if (mesh instanceof THREE.InstancedMesh) {
    const step = opts.instancedVertexDivisor
      ? Math.max(1, Math.floor(pos.count / opts.instancedVertexDivisor))
      : 1;
    const mat = new THREE.Matrix4();
    for (let inst = 0; inst < mesh.count; inst++) {
      mesh.getMatrixAt(inst, mat);
      for (let i = 0; i < pos.count; i += step) {
        p.fromBufferAttribute(pos, i).applyMatrix4(mat);
        checkPt(p.x, p.y, p.z);
      }
    }
  } else {
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      checkPt(p.x, p.y, p.z);
    }
  }

  if (opts.sampleTriangleInteriors) {
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let vi = 0; vi + 2 < pos.count; vi += 3) {
      a.fromBufferAttribute(pos, vi);
      b.fromBufferAttribute(pos, vi + 1);
      c.fromBufferAttribute(pos, vi + 2);
      const minX = Math.min(a.x, b.x, c.x);
      const maxX = Math.max(a.x, b.x, c.x);
      const minZ = Math.min(a.z, b.z, c.z);
      const maxZ = Math.max(a.z, b.z, c.z);
      let nearEdge = false;
      for (const eb of edgeBounds) {
        if (maxX >= eb.minX && minX <= eb.maxX && maxZ >= eb.minZ && minZ <= eb.maxZ) {
          nearEdge = true;
          break;
        }
      }
      if (!nearEdge) continue;
      const maxSpan = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
      const steps = Math.max(2, Math.min(12, Math.ceil(maxSpan / 4.0)));
      for (let i = 0; i <= steps; i++) {
        for (let j = 0; j <= steps - i; j++) {
          const u = i / steps;
          const v = j / steps;
          const w = 1 - u - v;
          checkPt(
            a.x * w + b.x * u + c.x * v,
            a.y * w + b.y * u + c.y * v,
            a.z * w + b.z * u + c.z * v,
          );
        }
      }
    }
  }
  expect([...bad].slice(0, opts.maxReported ?? 8)).toEqual([]);
}

export interface InstancedRoadClearanceOptions {
  minHeadroom?: (edge: CompiledEdge, i: number, roadY: number) => number;
  maxReported?: number;
  /** `groundedAabb` = clamped minY corners + local top-center; `aabb` = actual bbox center + corners. */
  sampleStyle?: 'groundedAabb' | 'aabb';
  /** Mesh names whose full prototype vertices are sampled (arched tree canopy). */
  prototypeVertexNames?: readonly string[];
  /** Assert every instance matrix element is finite. */
  assertFiniteMatrices?: boolean;
}

/** 3D road clearance audit across every instance of a `THREE.InstancedMesh`. */
export function checkInstancedRoadClearance(
  route: NetworkRoute,
  mesh: THREE.InstancedMesh,
  label: string = mesh.name,
  opts: InstancedRoadClearanceOptions = {},
): void {
  const geo = mesh.geometry;
  if (!geo.boundingBox) geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const bad: string[] = [];
  const edgeBounds = buildTestEdgeBounds(route);
  const minHeadroomFor = opts.minHeadroom ?? ((_e, _i, roadY) => roadY + 6.0);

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
        const minHeadroom = minHeadroomFor(e, i, roadY);
        if (lat > -lo + 0.05 && lat < ro - 0.05 && y >= roadY - 0.25 && y < minHeadroom) {
          bad.push(`${label}#${instIdx}@${e.id}(${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)})`);
          return;
        }
      }
    }
  };

  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const posAttr = geo.attributes.position;
  const usePrototype = Boolean(opts.prototypeVertexNames?.includes(mesh.name));
  const sampleStyle = opts.sampleStyle ?? 'aabb';
  const samplePts: THREE.Vector3[] = [];
  if (!usePrototype) {
    if (sampleStyle === 'groundedAabb') {
      const minY = Math.max(0, bb.min.y);
      samplePts.push(
        new THREE.Vector3(bb.min.x, minY, bb.min.z),
        new THREE.Vector3(bb.max.x, minY, bb.min.z),
        new THREE.Vector3(bb.min.x, minY, bb.max.z),
        new THREE.Vector3(bb.max.x, minY, bb.max.z),
        new THREE.Vector3(bb.min.x, bb.max.y, bb.min.z),
        new THREE.Vector3(bb.max.x, bb.max.y, bb.min.z),
        new THREE.Vector3(bb.min.x, bb.max.y, bb.max.z),
        new THREE.Vector3(bb.max.x, bb.max.y, bb.max.z),
        new THREE.Vector3(0, (minY + bb.max.y) * 0.5, 0),
      );
    } else {
      const cx = (bb.min.x + bb.max.x) * 0.5;
      const cy = (bb.min.y + bb.max.y) * 0.5;
      const cz = (bb.min.z + bb.max.z) * 0.5;
      samplePts.push(new THREE.Vector3(cx, cy, cz));
      for (const sx of [bb.min.x, bb.max.x]) {
        for (const sy of [bb.min.y, bb.max.y]) {
          for (const sz of [bb.min.z, bb.max.z]) samplePts.push(new THREE.Vector3(sx, sy, sz));
        }
      }
    }
  }
  const maxReported = opts.maxReported ?? 8;
  for (let idx = 0; idx < mesh.count; idx++) {
    mesh.getMatrixAt(idx, m);
    if (opts.assertFiniteMatrices) {
      for (let k = 0; k < 16; k++) expect(Number.isFinite(m.elements[k])).toBe(true);
    }
    if (usePrototype) {
      for (let vi = 0; vi < posAttr.count; vi++) {
        v.fromBufferAttribute(posAttr, vi).applyMatrix4(m);
        testPt(v.x, v.y, v.z, idx);
        if (bad.length >= maxReported) break;
      }
    } else {
      for (const pt of samplePts) {
        v.copy(pt).applyMatrix4(m);
        testPt(v.x, v.y, v.z, idx);
        if (bad.length >= maxReported) break;
      }
    }
    if (bad.length >= maxReported) break;
  }
  expect(bad).toEqual([]);
}

export interface StandardRouteInvariantSpec {
  trackId: string;
  lengthRange: readonly [number, number];
  minSurfaceClearance: number;
  minHeadroom: number;
  maxSeamGap?: number;
  maxSeamVerticalStep?: number;
  selectable?: boolean;
  biome?: string;
  defaultLook?: string;
  defaultLaps?: number;
  rivalPace?: 'competitive';
  crewLiveries?: boolean;
  guessedGantries?: false;
  assertProfilesOneWayLevel?: boolean;
  legalSplitCount?: number;
  expectedJumpEdges?: readonly string[];
  minCrestLaunchFloor?: number;
  minCrestRadius?: number;
  junctionViaEdgeCount?: number | 'skip';
}

/** Shared route metadata, seam, clearance, profile, junction, split, and crest invariants. */
export function assertStandardRouteInvariants(route: NetworkRoute, spec: StandardRouteInvariantSpec): void {
  const def = getTrackDef(spec.trackId);
  expect(def.id).toBe(spec.trackId);
  if (spec.selectable !== undefined) expect(def.selectable).toBe(spec.selectable);
  if (spec.biome !== undefined) expect(def.biome).toBe(spec.biome);
  if (spec.defaultLook !== undefined) expect(def.defaultLook).toBe(spec.defaultLook);
  if (spec.defaultLaps !== undefined) expect(def.defaultLaps).toBe(spec.defaultLaps);
  if (spec.rivalPace !== undefined) expect(def.rivalPace).toBe(spec.rivalPace);
  if (spec.crewLiveries !== undefined) expect(def.crewLiveries).toBe(spec.crewLiveries);
  if (spec.guessedGantries === false) expect(route.definition.guessedGantries).toBe(false);

  if (spec.assertProfilesOneWayLevel) {
    for (const p of Object.values(route.definition.profiles)) {
      expect(p.bank).toBe(0);
      expect(p.lanes.every(l => l.direction === 1)).toBe(true);
    }
  }

  expect(route.length).toBeGreaterThanOrEqual(spec.lengthRange[0]);
  expect(route.length).toBeLessThanOrEqual(spec.lengthRange[1]);
  expect(route.validation.maxSeamGap).toBeLessThanOrEqual(spec.maxSeamGap ?? 0.001);
  expect(route.validation.maxSeamVerticalStep).toBeLessThanOrEqual(spec.maxSeamVerticalStep ?? 0.001);
  expect(route.validation.minSurfaceClearance).toBeGreaterThanOrEqual(spec.minSurfaceClearance);
  expect(route.validation.minHeadroom).toBeGreaterThanOrEqual(spec.minHeadroom);
  expect(route.validation.warnings).toHaveLength(0);

  if (spec.junctionViaEdgeCount !== 'skip') {
    const viaCount = spec.junctionViaEdgeCount ?? 2;
    for (const j of route.junctions) {
      expect(j.internalViaEdgeIds).toHaveLength(viaCount);
    }
  }
  if (spec.legalSplitCount !== undefined) {
    expect(route.legalSplits).toHaveLength(spec.legalSplitCount);
  }

  const maxNitro = Math.max(...Object.values(CARS).map(c => c.stats.maxSpeed * c.stats.speedMult));
  for (const crest of route.validation.crests) {
    if (crest.flaggedJump) {
      if (spec.expectedJumpEdges) {
        expect(spec.expectedJumpEdges).toContain(crest.edgeId);
      }
    } else {
      if (spec.minCrestRadius !== undefined) {
        expect(crest.radius).toBeGreaterThanOrEqual(spec.minCrestRadius);
      }
      expect(crest.launchSpeed).toBeGreaterThan(Math.max(spec.minCrestLaunchFloor ?? 0, maxNitro));
    }
  }
}

export interface PackRaceTelemetryOptions {
  trackId: string;
  seed: number;
  laps: number;
  carOrder?: readonly string[];
  difficulty?: 'easy' | 'normal' | 'hard';
  maxSeconds?: number;
  finishGraceSeconds?: number;
  splitIndex?: number;
  splitMargin?: number;
  registerPhysics?: (physics: import('../src/physics/PhysicsWorld').PhysicsWorld) => void;
}

export interface PackRaceTelemetryResult {
  world: ReturnType<typeof buildRaceWorld>;
  route: NetworkRoute;
  resets: number;
  walls: number;
  contacts: number;
  legsSeen: Set<'main' | 'branch'>;
  lapTimes: number[][];
}

/** Shared autopilot pack-race harness for `test/<circuit>.test.ts` telemetry tests. */
export function runPackRaceTelemetry(opts: PackRaceTelemetryOptions): PackRaceTelemetryResult {
  const DT = 1 / 120;
  const setup = defaultRaceSetup({
    trackId: opts.trackId,
    laps: opts.laps,
    seed: opts.seed,
    autopilot: true,
    difficulty: opts.difficulty ?? 'normal',
  });
  if (opts.carOrder) {
    setup.entrants = setup.entrants.map((e, idx) => ({
      ...e,
      carId: opts.carOrder![idx % opts.carOrder!.length],
    }));
  }
  const world = buildRaceWorld(setup);
  opts.registerPhysics?.(world.physics);
  const prevFinishGrace = RACE.finishGraceSeconds;
  try {
    RACE.finishGraceSeconds = opts.finishGraceSeconds ?? 60;
    const systems = createStepSystems(world, new EventBus(), emptyInput, { laps: opts.laps });
    const route = world.track as NetworkRoute;
    const split = route.legalSplits[opts.splitIndex ?? 0];

    let resets = 0;
    let walls = 0;
    let contacts = 0;
    const legsSeen = new Set<'main' | 'branch'>();
    world.cars.forEach(c => {
      const place = c.phys.placeAt.bind(c.phys);
      c.phys.placeAt = (s, lat, splitId) => {
        resets++;
        place(s, lat, splitId);
      };
    });
    const splitSampleStart = split ? split.mainStartS + (opts.splitMargin ?? 80) : Infinity;
    const splitSampleEnd = split ? split.mainEndS - (opts.splitMargin ?? 80) : -Infinity;
    const maxSteps = ((opts.maxSeconds ?? 220) / DT);
    for (let step = 0; step < maxSteps && world.race!.phase !== 'finished'; step++) {
      stepWorld(world, systems, DT);
      for (const c of world.cars) {
        const st = world.race!.cars.get(c)!;
        if (st.finishTime !== null) continue;
        if (world.physics.wallContact(c.phys.collider) !== null) walls++;
        for (const o of world.cars) {
          if (o !== c && c.phys.touching.has(o.phys)) contacts++;
        }
        if (split) {
          const s = c.phys.s;
          if (s >= splitSampleStart && s <= splitSampleEnd) {
            legsSeen.add(route.legalSplitIdForHint(c.phys.routeProjection.hint) ? 'branch' : 'main');
          }
        }
      }
    }
    return {
      world,
      route,
      resets,
      walls,
      contacts,
      legsSeen,
      lapTimes: world.cars.map(c => world.race!.cars.get(c)!.lapTimes),
    };
  } finally {
    RACE.finishGraceSeconds = prevFinishGrace;
  }
}
