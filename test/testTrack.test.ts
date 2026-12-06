import { describe, expect, it, vi } from 'vitest';
import { AI } from '../src/ai/aiConfig';
import { AIDriver } from '../src/ai/AIDriver';
import { CarPhysics, senseCars, stepCars } from '../src/car/CarPhysics';
import { CAR_HALF_WIDTH } from '../src/car/carBody';
import { wallGap } from '../src/car/proximity';
import { gridSlot } from '../src/game/grid';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { RAPIER } from '../src/physics/rapier';
import { wallMesh } from '../src/physics/trackWalls';
import { FlatRoute } from '../src/track/FlatRoute';
import { Track } from '../src/track/Track';
import { createSection } from '../src/track/route';
import { TEST_TRACK } from '../src/track/testTrackDef';
import { buildTrackMesh } from '../src/track/trackMesh';
import type { BufferGeometry, Mesh, MeshStandardMaterial } from 'three';
import { DT, seededRandom } from './harness';

const track = new FlatRoute(TEST_TRACK);
const section = createSection();

describe('authored flat test route', () => {
  it('is a flat 1.5-2.5 km closed route with the requested features', () => {
    expect(track.length).toBeGreaterThanOrEqual(1500);
    expect(track.length).toBeLessThanOrEqual(2500);
    expect(Object.keys(track.landmarks)).toEqual(expect.arrayContaining([
      'start / narrow straight', 'hairpin entry', 'chicane west', 'chicane east', 'wide sweeper entry',
    ]));
    expect(track.definition.edge.spans.every(s => s.controlsXYZ.every(p => p[1] === 0))).toBe(true);
    // The compact hairpin is deliberately tighter than the legacy fixture's 80 m floor.
    const radius = 1 / Math.max(...Array.from(track.curvature, Math.abs));
    expect(radius).toBeGreaterThan(25);
    expect(radius).toBeLessThan(50);
  });

  it('matches authored profiles and places every boundary in the shared sampler', () => {
    for (const key of TEST_TRACK.edge.profileKeys) expect(Array.from(track.sampleS)).toContain(key.u);
    for (const [s, left, right, lanes] of [
      [130, 13, 13, 3], [300, 7, 7, 2], [500, 10, 10, 3],
      [1005, 10, 13.5, 3], [1040, 10, 17, 4], [1060, 10, 17, 4], [1250, 16, 16, 3],
    ]) {
      const p = track.sampleAt(s, section);
      expect(p.leftWidth).toBeCloseTo(left, 9);
      expect(p.rightWidth).toBeCloseTo(right, 9);
      expect(p.lanes.length).toBe(lanes);
      expect(p.position.y).toBe(0);
      expect(p.bank).toBe(0);
      expect(p.lanes.every(l => l.centre > -left && l.centre < right)).toBe(true);
    }
    for (const key of TEST_TRACK.edge.profileKeys.slice(1)) {
      const before = track.sampleAt(key.u - 1e-5, createSection());
      const after = track.sampleAt(key.u + 1e-5, section);
      expect(Math.abs(before.leftWidth - after.leftWidth)).toBeLessThan(1e-4);
      expect(Math.abs(before.rightWidth - after.rightWidth)).toBeLessThan(1e-4);
    }
  });

  it.each([new Track(), track])('fits every starting grid capsule behind the route start ($startS m)', (route) => {
    for (let k = 0; k < 6; k++) {
      const slot = gridSlot(k, 6, route.startS);
      const p = route.sampleAt(slot.s, section);
      expect(slot.s).toBeLessThan(route.startS);
      expect(slot.lane - CAR_HALF_WIDTH).toBeGreaterThan(-p.leftWidth);
      expect(slot.lane + CAR_HALF_WIDTH).toBeLessThan(p.rightWidth);
    }
  });

  it.each([new Track(), track])('keeps the grid and 50 m after the line below the AI nitro curvature limit ($startS m)', (route) => {
    const from = gridSlot(5, 6, route.startS).s;
    const to = route.startS + 50;
    // curvatureAt is piecewise constant: include every sample interval, plus both endpoints.
    const distances = [from, to, ...Array.from({ length: route.n }, (_, i) => ('sampleS' in route ? route.sampleS[i] : i * route.ds))
      .filter(s => s >= from && s <= to)];
    const maximum = Math.max(...distances.map(s => Math.abs(route.curvatureAt(s))));
    expect(maximum).toBeLessThan(AI.nitroMaxCurvature);
  });

  it.each([NaN, Infinity, -Infinity, -1, track.length, track.length + 1])('rejects invalid start distance %s', (startS) => {
    expect(() => new FlatRoute({ ...TEST_TRACK, startS })).toThrow('startS');
  });

  it('accepts the seam and keeps the test start well before the hairpin', () => {
    expect(new FlatRoute({ ...TEST_TRACK, startS: 0 }).startS).toBe(0);
    expect(track.startS).toBe(TEST_TRACK.startS);
    expect(track.landmarks['hairpin entry'] - track.startS).toBeGreaterThanOrEqual(300);
  });

  it('has continuous side bands with identical collider and visible inner faces', () => {
    for (const side of [1, -1] as const) {
      const run = track.barriers.find(r => r.side === side)!;
      const mesh = wallMesh(track, side);
      expect(run.closed).toBe(true);
      expect(run.points.length).toBe(track.n);
      const edges = new Map<string, number>();
      for (let k = 0; k < mesh.indices.length; k += 3) {
        for (let e = 0; e < 3; e++) {
          const a = mesh.indices[k + e], b = mesh.indices[k + (e + 1) % 3];
          const id = a < b ? `${a}/${b}` : `${b}/${a}`;
          edges.set(id, (edges.get(id) ?? 0) + 1);
        }
      }
      expect([...edges.values()].every(count => count === 2)).toBe(true);
      for (let i = 0; i < track.n; i++) {
        const p = track.sectionAt(i, section);
        const b = run.points[i], next = run.points[(i + 1) % track.n];
        const offset = side === 1 ? p.rightBarrier!.offset : p.leftBarrier!.offset;
        // These are the exact expressions used by visible wall ribbons.
        expect(mesh.vertices[i * 12]).toBe(Math.fround(p.x - p.tz * offset));
        expect(mesh.vertices[i * 12 + 2]).toBe(Math.fround(p.z + p.tx * offset));
        expect(Math.hypot(next.x - b.x, next.z - b.z)).toBeLessThan(1.5);
        expect(Math.abs(next.offset - b.offset)).toBeLessThan(0.15);
        // Inside edges must advance along the centreline, never fold over on a tight bend.
        expect((next.x - b.x) * p.tx + (next.z - b.z) * p.tz).toBeGreaterThan(0);
      }
    }
  });

  it('builds visible road and wall vertices at the collider inner faces', () => {
    // Textures need a canvas; geometry itself is headless and does not need a renderer.
    const context = { fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} };
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
    try {
      const group = buildTrackMesh(track);
      const walls = group.children.filter(o => (o as Mesh<BufferGeometry, MeshStandardMaterial>).material?.emissive?.getHex() === 0x0a0418) as Mesh[];
      expect(walls.length).toBe(2);
      const road = (group.children[0] as Mesh).geometry.getAttribute('position');
      for (const [k, side] of ([-1, 1] as const).entries()) {
        const visible = walls[k].geometry.getAttribute('position');
        const collider = wallMesh(track, side).vertices;
        for (let i = 0; i < track.n; i++) {
          expect(visible.getX(i * 4)).toBe(collider[i * 12]);
          expect(visible.getZ(i * 4)).toBe(collider[i * 12 + 2]);
          const roadVertex = i * 4 + (side === 1 ? 1 : 0);
          expect(road.getX(roadVertex)).toBe(collider[i * 12]);
          expect(road.getZ(roadVertex)).toBe(collider[i * 12 + 2]);
        }
      }
    } finally { vi.unstubAllGlobals(); }
  });

  it('installs real colliders on both local wall faces through width changes', () => {
    const physics = new PhysicsWorld(track);
    try {
      stepCars(physics, [], DT);
      for (const s of [230, 300, 397, 480, 1005, 1040, 1120, 1250]) {
        const p = track.sampleAt(s, section);
        for (const side of [-1, 1] as const) {
          const barrier = side === 1 ? p.rightBarrier! : p.leftBarrier!;
          const ray = new RAPIER.Ray({ x: p.x, y: 0, z: p.z }, { x: -p.tz * side, y: 0, z: p.tx * side });
          const hit = physics.world.castRay(ray, Math.abs(barrier.offset) + 1, true);
          expect(hit).not.toBeNull();
          expect(Math.abs(hit!.timeOfImpact - Math.abs(barrier.offset))).toBeLessThan(0.01);
        }
      }
    } finally { physics.world.free(); }
  });

  it('round-trips signed projections and senses both sides of the asymmetric taper', () => {
    for (const s of [0, 300, 450, 490, 700, 1005, 1040, 1250, track.length - 0.1]) {
      const p = track.sampleAt(s, section);
      for (const lateral of [-p.leftWidth + 2, 0, p.rightWidth - 2]) {
        const x = p.x - p.tz * lateral, z = p.z + p.tx * lateral;
        const q = track.project(x, z, -1, { index: -1, s: 0, lateral: 0, tx: 0, tz: 1 });
        let ds = q.s - s;
        if (ds > track.length / 2) ds -= track.length;
        if (ds < -track.length / 2) ds += track.length;
        expect(Math.abs(ds)).toBeLessThan(0.1);
        expect(q.lateral).toBeCloseTo(lateral, 2);
        const route = track.project(x, 0, z);
        expect(route.s).toBe(q.s);
      }
    }
    expect(wallGap(track, -9, 1005)).toBeCloseTo(0.3, 8);
    expect(wallGap(track, 12.5, 1005)).toBeCloseTo(0.3, 8);
    expect(wallGap(track, 0, 300)).toBeCloseTo(6.3, 8);
  });
});

function race(seed: number) {
  const random = vi.spyOn(Math, 'random').mockImplementation(seededRandom(seed));
  const physics = new PhysicsWorld(track);
  try {
    const resets = new Array<number>(6).fill(0);
    const cars = Array.from({ length: 6 }, (_, k) => {
      const slot = gridSlot(k, 6, track.startS), car = new CarPhysics(track, physics);
      car.placeAt(track.wrapS(slot.s), slot.lane);
      const place = car.placeAt.bind(car);
      car.placeAt = (s, lat) => { resets[k]++; place(s, lat); };
      return car;
    });
    const drivers = cars.map((_, k) => { const slot = gridSlot(k, 6, track.startS); return new AIDriver(track, slot.aiLane, slot.skill); });
    const previous = cars.map(c => c.s), distance = cars.map(() => 0);
    const touchSteps = cars.map(() => 0), touchEpisodes = cars.map(() => 0), impactSteps = cars.map(() => 0);
    const touching = cars.map(() => false);
    const touchLocations: { car: number; time: number; s: number; lateral: number }[] = [];
    for (let i = 0; i < 90 / DT; i++) {
      cars.forEach((c, k) => c.drive(drivers[k].drive(c, cars, i * DT, DT), DT));
      stepCars(physics, cars, DT);
      senseCars(cars, DT);
      cars.forEach((c, k) => {
        let d = c.s - previous[k];
        if (d < -track.length / 2) d += track.length;
        if (d > track.length / 2) d -= track.length;
        distance[k] += d; previous[k] = c.s;
        const touch = physics.wallContact(c.collider) !== null;
        if (touch) { touchSteps[k]++; if (!touching[k]) { touchEpisodes[k]++; touchLocations.push({ car: k, time: i * DT, s: c.s, lateral: c.proj.lateral }); } }
        touching[k] = touch;
        if (c.wallImpact > 0) impactSteps[k]++;
      });
    }
    return { seed, length: track.length, laps: distance.map(d => d / track.length), resets, touchSteps, touchEpisodes, impactSteps, touchLocations };
  } finally { random.mockRestore(); physics.world.free(); }
}

describe('90 s six-car AI race on the flat test route', () => {
  it.each([1234, 42, 991122])('seed %i: every car laps, with no stuck resets and at most five wall-touch steps total', (seed) => {
    const result = race(seed);
    console.log('B3 AI race', JSON.stringify(result));
    expect(result.laps.every(laps => laps >= 1)).toBe(true);
    expect(result.resets).toEqual([0, 0, 0, 0, 0, 0]);
    expect(result.touchSteps.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(5);
  });
});
