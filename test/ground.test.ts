import { describe, expect, it, vi } from 'vitest';
import { CarPhysics, stepCars } from '../src/car/CarPhysics';
import { CAR as HANDLING } from '../src/car/carConfig';
import { wallLimit, PROBE_LIFT, LAUNCH_LOOKAHEAD } from '../src/car/carBody';
import { restartRace } from '../src/game/restart';
import { createWorld } from '../src/game/world';
import { emptyInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { CAR, WALL } from '../src/physics/collisionGroups';
import { GroundIndex, type GroundHit } from '../src/physics/groundIndex';
import { groundMesh } from '../src/physics/trackGround';
import { FlatRoute } from '../src/track/FlatRoute';
import { Track } from '../src/track/Track';
import { createSection } from '../src/track/route';
import { TEST_TRACK } from '../src/track/testTrackDef';
import { DT, openTrack } from './harness';

const flat = { y: 0, nx: 0, ny: 1, nz: 0 };
function exact(hit: boolean, out: GroundHit, where: string) {
  if (!hit || out.y !== 0 || out.nx !== 0 || out.ny !== 1 || out.nz !== 0) {
    throw new Error(`${where}: hit=${hit}, ${JSON.stringify(out)}`);
  }
}

for (const [name, makeTrack] of [['legacy', () => new Track()], ['test', () => new FlatRoute(TEST_TRACK)]] as const) {
  describe(`${name} ground`, () => {
    it('covers the road at 0.5 m intervals, lateral lanes and both wall limits, without the floor', () => {
      const track = makeTrack();
      const mesh = groundMesh(track);
      const index = new GroundIndex(); index.addGround(mesh.vertices, mesh.indices);
      const section = createSection();
      const out = { ...flat };
      for (let s = 0; s < track.length; s += 0.5) {
        const p = track.sampleAt(s, section);
        for (const lateral of [0, -(p.leftWidth - 1.2), p.rightWidth - 1.2,
          -wallLimit(track, s, -1), wallLimit(track, s, 1)]) {
          const x = p.x - p.tz * lateral, z = p.z + p.tx * lateral;
          exact(index.groundBelow(x, 1.5, z, 1.75, out), out, `s=${s}, lateral=${lateral}`);
        }
      }
      // Actual f32 barrier-face vertices, longitudinal edges and shared diagonals, including the seam.
      for (let i = 0; i < track.n; i++) {
        const j = (i + 1) % track.n;
        for (const [a, b] of [[i * 6, j * 6], [i * 6 + 3, j * 6 + 3],
          [i * 6, i * 6 + 3], [i * 6 + 3, j * 6]]) {
          for (const f of [0, 0.5, 1]) {
            const x = mesh.vertices[a] + (mesh.vertices[b] - mesh.vertices[a]) * f;
            const z = mesh.vertices[a + 2] + (mesh.vertices[b + 2] - mesh.vertices[a + 2]) * f;
            exact(index.groundBelow(x, 1.5, z, 1.75, out), out, `edge ${a}/${b}, f=${f}`);
          }
        }
      }
    });

    it('probes through cars and beside walls; never adds ground to contacts or touching, before/after restart', () => {
      const track = makeTrack(); const physics = new PhysicsWorld(track);
      try {
        const car = new CarPhysics(track, physics), other = new CarPhysics(track, physics);
        const world = createWorld(track, [{ phys: car, role: 'player', driver: null },
          { phys: other, role: 'rival', driver: null }]);
        const out = { ...flat };
        for (let restart = 0; restart < 2; restart++) {
          if (restart) restartRace(world);
          other.placeAt(60, 0);
          exact(physics.groundBelow(other.x, 1.5, other.z, 1.75, out), out, 'through car');
          let wallTouches = 0;
          for (const side of [-1, 0, 1] as const) {
            const s = track.length - 3;
            car.placeAt(s, side === 0 ? 0 : side * (wallLimit(track, s, side) - 0.02));
            car.heading -= side * 0.04;
            car.vx = Math.sin(car.heading) * 20; car.vz = Math.cos(car.heading) * 20;
            for (let i = 0; i < 60; i++) {
              car.drive({ ...emptyInput(), throttle: 1, steer: side * 0.3 }, DT);
              const contacts = stepCars(physics, [car, other], DT);
              expect(contacts).toEqual([]);
              expect(car.touching.size).toBe(0);
              expect(other.touching.size).toBe(0);
              expect(car.supportMisses + car.lookAheadMisses + other.supportMisses + other.lookAheadMisses).toBe(0);
              exact(true, car.support, 'support while driving');
              physics.forEachPair(car.collider, collider => expect(collider.collisionGroups() >>> 16).toBe(WALL));
              if (physics.wallContact(car.collider)) wallTouches++;
            }
          }
          expect(wallTouches).toBeGreaterThan(0);
          const memberships: number[] = [];
          physics.world.forEachCollider(c => memberships.push(c.collisionGroups() >>> 16));
          expect(memberships).toEqual([WALL, WALL, CAR, CAR]);
          // Restart must restore the complete road and the floor immediately, before stepping.
          const section = createSection();
          for (let s = 0; s < track.length; s += 0.5) {
            const p = track.sampleAt(s, section);
            for (const lateral of [0, -wallLimit(track, s, -1), wallLimit(track, s, 1)]) {
              exact(physics.groundBelow(p.x - p.tz * lateral, 1.5, p.z + p.tx * lateral, 1.75, out), out, `restart s=${s}`);
            }
          }
          exact(physics.groundBelow(19000, 1.5, -19000, 1.75, out), out, 'floor after restart');
        }
      } finally { physics.free(); }
    });
  });
}

it('uses exact floor coverage and range, and immediately resolves newly added decks', () => {
  const physics = new PhysicsWorld(null);
  try {
    const hit = { ...flat, y: 99 };
    expect(physics.groundBelow(20001, 1, 0, 1, hit)).toBe(false);
    expect(physics.groundBelow(20000, 1, 0, 0.99, hit)).toBe(false);
    expect(physics.groundBelow(0, -0.01, 0, 1, hit)).toBe(false);
    expect(hit.y).toBe(99);
    expect(physics.groundBelow(20000, 1, 0, 1, hit)).toBe(true);
    expect(hit).toEqual(flat);
    physics.addGround(new Float32Array([-1,4,-1, 1,4,-1, 0,4,1]), new Uint32Array([0,1,2]));
    for (let i = 0; i < 2; i++) {
      expect(physics.groundBelow(0, 5, 0, 5, hit)).toBe(true);
      expect(hit.y).toBe(4);
      physics.reset();
    }
  } finally { physics.free(); }
});

it('meshes the widened harness track from the same barrier data and snapshots it for reset', () => {
  const track = openTrack(); const mesh = groundMesh(track);
  const right = track.barriers.find(run => run.side === 1)!;
  expect(mesh.vertices[3]).toBe(Math.fround(right.points[0].x));
  expect(mesh.vertices[5]).toBe(Math.fround(right.points[0].z));
  const index = new GroundIndex(); index.addGround(mesh.vertices, mesh.indices);
  const p = track.sampleAt(60, createSection()); const out = { ...flat };
  exact(index.groundBelow(p.x - p.tz * 100, 1.5, p.z + p.tx * 100, 1.75, out), out, 'widened road');
  const physics = new PhysicsWorld(track, { walls: false });
  try {
    (track as unknown as { halfWidth: number }).halfWidth = 1;
    physics.reset();
    exact(physics.groundBelow(p.x - p.tz * 100, 1.5, p.z + p.tx * 100, 1.75, out), out, 'snapshot');
    const vertices = new Float32Array([19000, 8, 19000, 19004, 8, 19000, 19000, 8, 19004]);
    const indices = new Uint32Array([0, 1, 2]);
    physics.addGround(vertices, indices);
    vertices.fill(0); indices.fill(0);
    physics.reset();
    expect(physics.groundBelow(19001, 10, 19001, 3, out)).toBe(true);
    expect(out).toEqual({ ...flat, y: 8 });
  } finally { physics.free(); }
});

it('runs two probes with persistent outputs, and releases support on a miss', () => {
  const track = new Track(); const physics = new PhysicsWorld(track);
  try {
    const car = new CarPhysics(track, physics); car.placeAt(60, 0);
    const support = car.support;
    const query = vi.spyOn(physics, 'groundBelow');
    car.drive({ ...emptyInput(), throttle: 1 }, DT);
    stepCars(physics, [car], DT);
    expect(query).toHaveBeenCalledTimes(2);
    const [supportCall, aheadCall] = query.mock.calls;
    expect(supportCall.slice(0, 4)).toEqual([car.x, PROBE_LIFT, car.z, PROBE_LIFT + 0.25]);
    const predictionDrop = 0.5 * (HANDLING.gravity + HANDLING.crestStick) * LAUNCH_LOOKAHEAD ** 2;
    expect(aheadCall.slice(0, 4)).toEqual([car.x + car.vx * LAUNCH_LOOKAHEAD, PROBE_LIFT - predictionDrop,
      car.z + car.vz * LAUNCH_LOOKAHEAD, PROBE_LIFT + 0.5]);
    expect(supportCall[4]).toBe(support);
    expect(aheadCall[4]).not.toBe(support);
    expect(aheadCall[4]).toEqual(flat);
    const ahead = aheadCall[4];
    car.placeAt(60, 0); expect(car.support).toBe(support);
    restartRace(createWorld(track, [{ phys: car, role: 'player', driver: null }]));
    expect(car.support).toBe(support);
    stepCars(physics, [car], DT);
    expect(query.mock.calls[3][4]).toBe(ahead);
    query.mockReturnValue(false);
    Object.assign(support, { y: 8, nx: 0.6, ny: 0.8, nz: 0 });
    car.afterStep(0, 0, 0, DT);
    expect(support).toEqual({ y: 8, nx: 0.6, ny: 0.8, nz: 0 });
    expect(car.supportMisses).toBe(1); expect(car.lookAheadMisses).toBe(1);
    expect([car.y, car.vy, car.grounded, car.airborne]).toEqual([0, 0, false, false]);
    car.placeAt(60, 0);
    expect([car.supportMisses, car.lookAheadMisses]).toEqual([0, 0]);
    query.mockRestore();
  } finally { physics.free(); }
});

it('suppresses the y=0 fallback floor over sunken ground and restores it outside, before and after reset', () => {
  const physics = new PhysicsWorld(null);
  try {
    // Descend triangle: z=0 at y=-0.1, z=4 at y=-0.1; plus sunken pit at x in [10,14], y=-6.
    physics.addGround(new Float32Array([0, -0.1, 0, 4, -0.1, 0, 0, -0.1, 4]), new Uint32Array([0, 1, 2]));
    physics.addGround(new Float32Array([10, -6, 0, 14, -6, 0, 10, -6, 4]), new Uint32Array([0, 1, 2]));
    const hit = { ...flat, y: 99 };
    for (let pass = 0; pass < 2; pass++) {
      if (pass > 0) physics.reset();
      expect(physics.groundBelow(1, 1.5, 1, 1.75, hit)).toBe(true);
      expect(hit.y).toBeCloseTo(-0.1, 6);
      expect(physics.groundBelow(11, 1.5, 1, 1.75, hit)).toBe(false);
      expect(physics.groundBelow(11, -4.5, 1, 1.75, hit)).toBe(true);
      expect(hit.y).toBeCloseTo(-6, 6);
      expect(physics.groundBelow(50, 1.5, 50, 1.75, hit)).toBe(true);
      expect(hit).toEqual(flat);
    }
  } finally { physics.free(); }
});
