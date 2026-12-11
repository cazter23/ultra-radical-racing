import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Car } from '../src/car/Car';
import { CarPhysics } from '../src/car/CarPhysics';
import { LandingSpring } from '../src/car/landingSpring';
import { ChaseCamera } from '../src/camera/ChaseCamera';
import { restartRace } from '../src/game/restart';
import { createWorld } from '../src/game/world';
import { emptyInput } from '../src/input/Keyboard';
import { CAR, CAR_GROUPS, WALL, WALL_GROUPS, GROUND, PROBE } from '../src/physics/collisionGroups';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { DT, getTrack } from './harness';

function elevation(car: CarPhysics) {
  return { y: car.y, vy: car.vy, prevY: car.prevY, grounded: car.grounded, airborne: car.airborne,
    airTime: car.airTime, landImpact: car.landImpact, support: { ...car.support } };
}
const FLAT = { y: 0, vy: 0, prevY: 0, grounded: true, airborne: false, airTime: 0, landImpact: 0,
  support: { y: 0, nx: 0, ny: 1, nz: 0 } };
function dirty(car: CarPhysics) {
  car.y = 9; car.vy = -4; car.prevY = 8; car.grounded = false; car.airborne = true;
  car.airTime = 2; car.landImpact = 7; Object.assign(car.support, { y: 8, nx: 0.6, ny: 0.8, nz: 0 });
}

describe('E1 elevation plumbing', () => {
  it('initializes and clears all elevation fields on placement and full restart', () => {
    const track = getTrack();
    const physics = new PhysicsWorld(track);
    try {
      const phys = new CarPhysics(track, physics);
      expect(elevation(phys)).toEqual(FLAT);
      dirty(phys);
      phys.placeAt(60, 0);
      expect(elevation(phys)).toEqual(FLAT);
      dirty(phys);
      restartRace(createWorld(track, [{ phys, role: 'player', driver: null }]));
      expect(elevation(phys)).toEqual(FLAT);
      expect(phys.body.translation().y).toBe(0);
      expect(phys.body.linvel().y).toBe(0);
      expect(phys.body.effectiveInvMass().y).toBe(0); // Y remains locked.
    } finally { physics.free(); }
  });

  it('copies prevY and writes the grounded ride-height correction to the free Y axis', () => {
    const physics = new PhysicsWorld(null);
    try {
      const phys = new CarPhysics(getTrack(), physics);
      phys.placeAt(60, 0);
      phys.y = 7; phys.vy = 3;
      phys.drive(emptyInput(), DT);
      expect(phys.prevY).toBe(7);
      expect(phys.y).toBe(7);
      expect(phys.vy).toBe(-7 / DT);
      expect(phys.body.linvel().y).toBeCloseTo(phys.vy, 2);
      expect(phys.isYLocked).toBe(false);
    } finally { physics.free(); }
  });

  it('keeps the same car/wall masks and insertion order after restart', () => {
    expect([CAR, WALL, GROUND, PROBE]).toEqual([1, 2, 4, 8]);
    const track = getTrack();
    const physics = new PhysicsWorld(track);
    try {
      const phys = new CarPhysics(track, physics);
      phys.placeAt(60, 0);
      const world = createWorld(track, [{ phys, role: 'player', driver: null }]);
      function groups() {
        const result: number[] = [];
        physics.world.forEachCollider((collider) => result.push(collider.collisionGroups()));
        return result;
      }
      const expected = [(WALL << 16) | CAR, (WALL << 16) | CAR, (CAR << 16) | CAR | WALL];
      expect(groups()).toEqual(expected);
      expect(phys.collider.collisionGroups()).toBe(CAR_GROUPS);
      expect(WALL_GROUPS).toBe(expected[0]);
      restartRace(world);
      expect(groups()).toEqual(expected);
      expect(phys.collider.collisionGroups()).toBe(CAR_GROUPS);
    } finally { physics.free(); }
  });

  it('interpolates root Y, and translates both camera and look point by that height', () => {
    const physics = new PhysicsWorld(null);
    try {
      const phys = new CarPhysics(getTrack(), physics);
      // Reuse the actual visual method with lightweight Three objects; no DOM/texture creation.
      const car = Object.assign(Object.create(Car.prototype), {
        phys, hex: 0, boostVis: 0, roll: 0, pitch: 0, wheelSpin: 0,
        landingSpring: new LandingSpring(), visualRevision: phys.placementRevision,
        vis: { root: new THREE.Group(), body: new THREE.Group(), spinners: [], frontPivots: [], flames: [],
          shellMat: new THREE.MeshBasicMaterial(), underglowMat: new THREE.MeshBasicMaterial(),
          stripMat: new THREE.MeshBasicMaterial() },
      }) as Car;
      const flat = new THREE.PerspectiveCamera();
      const flatChase = new ChaseCamera(flat); flatChase.effectsOn = false;
      car.syncVisual(0.25, DT, 0);
      flatChase.update(car, DT);
      phys.prevY = 2; phys.y = 6;
      car.syncVisual(0.25, DT, 0);
      expect(car.vis.root.position.y).toBe(3);
      const lifted = new THREE.PerspectiveCamera();
      const liftedChase = new ChaseCamera(lifted); liftedChase.effectsOn = false;
      liftedChase.update(car, DT);
      expect(lifted.position.y).toBe(flat.position.y + 3);
      expect(lifted.position.x).toBe(flat.position.x);
      expect(lifted.position.z).toBe(flat.position.z);
      // Equal orientation proves the look height followed along with the camera height.
      lifted.quaternion.toArray().forEach((value, i) => expect(value).toBeCloseTo(flat.quaternion.toArray()[i], 14));
    } finally { physics.free(); }
  });
});
