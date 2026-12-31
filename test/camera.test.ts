import { DEFAULT_CAR } from '../src/car/cars';
// Camera speed-feel effects: shake, acceleration lag and kicks must vanish completely when FX is
// off, and the pure helpers must behave.
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAMERA } from '../src/camera/cameraConfig';
import { ChaseCamera } from '../src/camera/ChaseCamera';
import { lagOffset, shakeAmplitude, smoothNoise } from '../src/camera/cameraFx';
import { Car, supportPitchRoll } from '../src/car/Car';
import { LandingSpring } from '../src/car/landingSpring';
import { CAR } from '../src/car/carConfig';
import { EventBus, type GameEvents } from '../src/game/events';
import { FX } from '../src/game/fx';
import { cameraSystem } from '../src/game/systems/camera';
import { visualsSystem } from '../src/game/systems/visuals';
import { speedLinesSystem } from '../src/game/systems/speedLines';
import type { CarEntity, World } from '../src/game/world';
import { PhysicsWorld, type GroundHit } from '../src/physics/PhysicsWorld';
import { SPEED_LINES } from '../src/render/renderConfig';
import { ELEVATION_TRACK } from '../src/track/elevationTrackDef';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { createSection } from '../src/track/route';
import { Track } from '../src/track/Track';

const NEW_GAINS = [
  'shakeAmount',
  'shakeBoost',
  'lagDistance',
  'gearKickFov',
  'gearKickShake',
  'gearKickBack',
  'nitroKickFov',
  'nitroKickShake',
  'nitroKickBack',
] as const;

/** A stand-in for the player car with just what the camera reads. */
function fakeCar() {
  const phys = { stats: { ...DEFAULT_CAR.stats }, speed: 80, fwdSpeed: 80, vx: 0, vz: 80, longAccel: 30 };
  const car = {
    role: 'player',
    driver: null,
    phys,
    boostVis: 1,
    vis: { root: { position: new THREE.Vector3(0, 0, 0), rotation: { y: 0 } } },
  };
  return car as unknown as Car & { phys: typeof phys };
}

/** Run the camera system for 3 s of frames at 250+ km/h with hard acceleration and event kicks. */
function run() {
  const car = fakeCar();
  const world = { player: car, resetHooks: [] as (() => void)[] } as unknown as World<Car>;
  const bus = new EventBus<GameEvents>();
  const cam = new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 7000);
  const { system, chase } = cameraSystem(world, bus, cam);
  chase.snap(car);
  const out: number[] = [];
  for (let i = 0; i < 180; i++) {
    car.vis.root.position.z += 1.3;
    if (i === 20 || i === 90) bus.emit('gearShift', { car: car as unknown as CarEntity, gear: 3, up: true });
    if (i === 40) bus.emit('nitroStart', { car: car as unknown as CarEntity });
    system.frame!(1 / 60, 0, i / 60);
    out.push(...cam.position.toArray(), ...cam.quaternion.toArray(), cam.fov);
  }
  return out;
}

describe('camera effects', () => {
  const saved = { ...CAMERA };
  afterEach(() => {
    Object.assign(CAMERA, saved);
    FX.enabled = true;
  });

  it('with FX off, shake, lag and kicks add exactly nothing', () => {
    FX.enabled = false;
    const off = run();

    // Reference: effects "on" but every new gain at zero.
    FX.enabled = true;
    for (const k of NEW_GAINS) CAMERA[k] = 0;
    const zero = run();

    expect(off).toHaveLength(zero.length);
    off.forEach((v, i) => expect(v).toBeCloseTo(zero[i], 9));
  });

  it('with FX on, the same drive does move the camera', () => {
    FX.enabled = false;
    const off = run();
    FX.enabled = true;
    const on = run();
    const diff = off.reduce((m, v, i) => Math.max(m, Math.abs(v - on[i])), 0);
    expect(diff).toBeGreaterThan(0.1);
  });

  it('kicks are ignored while off, even if the event fires', () => {
    FX.enabled = false;
    const car = fakeCar();
    const world = { player: car, resetHooks: [] as (() => void)[] } as unknown as World<Car>;
    const bus = new EventBus<GameEvents>();
    const { chase } = cameraSystem(world, bus, new THREE.PerspectiveCamera());
    bus.emit('nitroStart', { car: car as unknown as CarEntity });
    expect((chase as unknown as { kickFov: number }).kickFov).toBe(0);
    FX.enabled = true;
    bus.emit('nitroStart', { car: car as unknown as CarEntity });
    expect((chase as unknown as { kickFov: number }).kickFov).toBe(CAMERA.nitroKickFov);
  });

  it('smooths event kicks across frames instead of snapping in a single frame, and keeps upshifts steady by default', () => {
    const makeRig = () => {
      const car = fakeCar();
      car.phys.speed = car.phys.fwdSpeed = car.phys.vz = 30;
      car.phys.longAccel = 0;
      car.boostVis = 0;
      const world = { player: car, resetHooks: [] as (() => void)[] } as unknown as World<Car>;
      const bus = new EventBus<GameEvents>();
      const cam = new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 7000);
      const { system, chase } = cameraSystem(world, bus, cam);
      chase.snap(car);
      return { car, bus, cam, system };
    };

    // Upshift defaults produce zero camera jerk compared to an identical unshifted run.
    const plain = makeRig();
    const shifted = makeRig();
    shifted.bus.emit('gearShift', { car: shifted.car as unknown as CarEntity, gear: 2, up: true });
    plain.system.frame!(1 / 60, 0, 1 / 60);
    shifted.system.frame!(1 / 60, 0, 1 / 60);
    expect(shifted.cam.position.distanceTo(plain.cam.position)).toBeCloseTo(0, 9);
    expect(shifted.cam.fov).toBeCloseTo(plain.cam.fov, 9);

    // Nitro kick eases in over multiple frames instead of teleporting on frame 1.
    const fovBeforeNitro = shifted.cam.fov;
    shifted.bus.emit('nitroStart', { car: shifted.car as unknown as CarEntity });
    shifted.system.frame!(1 / 60, 0, 2 / 60);
    const firstFrameDelta = shifted.cam.fov - fovBeforeNitro;
    expect(firstFrameDelta).toBeGreaterThan(0.5);
    expect(firstFrameDelta).toBeLessThan(CAMERA.nitroKickFov * 0.45);
    shifted.system.frame!(1 / 60, 0, 3 / 60);
    expect(shifted.cam.fov - fovBeforeNitro).toBeGreaterThan(firstFrameDelta);
  });

  it('a hard landing shakes the camera even with FX off; a soft one does not', () => {
    FX.enabled = false;
    const car = fakeCar();
    const world = { player: car, resetHooks: [] as (() => void)[] } as unknown as World<Car>;
    const bus = new EventBus<GameEvents>();
    const { chase } = cameraSystem(world, bus, new THREE.PerspectiveCamera());
    const shake = () => (chase as unknown as { shake: number }).shake;
    bus.emit('landing', { car: car as unknown as CarEntity, impact: 2, airTime: 0.3 });
    expect(shake()).toBe(0);
    bus.emit('landing', { car: car as unknown as CarEntity, impact: 10, airTime: 0.9 });
    expect(shake()).toBeCloseTo(10 / 25, 9);
  });

  it('registers on world.resetHooks to reset shake/kick/FOV and cleans up hook + bus listeners on dispose', () => {
    FX.enabled = true;
    const car = fakeCar();
    const world = { player: car, resetHooks: [] as (() => void)[] } as unknown as World<Car>;
    const bus = new EventBus<GameEvents>();
    const cam = new THREE.PerspectiveCamera(CAMERA.baseFov, 16 / 9, 0.1, 7000);
    const { system, chase } = cameraSystem(world, bus, cam);
    expect(world.resetHooks).toHaveLength(1);

    chase.snap(car);
    bus.emit('wallHit', { car: car as unknown as CarEntity, impact: 20 });
    bus.emit('nitroStart', { car: car as unknown as CarEntity });
    system.frame!(1 / 60, 1, 1 / 60);
    const internal = chase as unknown as { shake: number; kickFov: number; kickBack: number; lagAccel: number };
    expect(internal.shake).toBeGreaterThan(0);
    expect(internal.kickFov).toBeGreaterThan(0);

    // Firing resetHooks (as restartRace does) snaps the camera and clears transient shake/kick/lag/FOV state.
    car.phys.speed = car.phys.fwdSpeed = car.phys.vz = 0;
    car.phys.longAccel = 0;
    car.boostVis = 0;
    for (const hook of world.resetHooks) hook();
    expect(internal.shake).toBe(0);
    expect(internal.kickFov).toBe(0);
    expect(internal.kickBack).toBe(0);
    expect(internal.lagAccel).toBe(0);
    expect(cam.fov).toBeCloseTo(CAMERA.baseFov, 5);

    // dispose() removes the reset hook and unsubscribes bus listeners.
    system.dispose!();
    expect(world.resetHooks).toHaveLength(0);
    bus.emit('wallHit', { car: car as unknown as CarEntity, impact: 20 });
    bus.emit('nitroStart', { car: car as unknown as CarEntity });
    expect(internal.shake).toBe(0);
    expect(internal.kickFov).toBe(0);
  });
});

describe('camera fx helpers', () => {
  it('speed shake is zero below the start speed, grows with speed, and boost adds', () => {
    expect(shakeAmplitude(CAMERA.shakeStartKmh - 1, 0)).toBe(0);
    expect(shakeAmplitude(220, 0)).toBeGreaterThan(0);
    expect(shakeAmplitude(300, 0)).toBeGreaterThan(shakeAmplitude(220, 0));
    expect(shakeAmplitude(300, 1)).toBeGreaterThan(shakeAmplitude(300, 0));
  });

  it('noise is smooth and bounded (no per-frame jitter)', () => {
    let prev = smoothNoise(0, 1);
    for (let x = 0.01; x < 50; x += 0.01) {
      const n = smoothNoise(x, 1);
      expect(Math.abs(n)).toBeLessThanOrEqual(1);
      expect(Math.abs(n - prev)).toBeLessThan(0.1);
      prev = n;
    }
    expect(smoothNoise(3.3, 1)).not.toBe(smoothNoise(3.3, 2)); // independent streams
  });

  it('lag pulls back when accelerating, pushes in when braking, and is capped', () => {
    expect(lagOffset(30)).toBeGreaterThan(0);
    expect(lagOffset(-50)).toBeLessThan(0);
    expect(lagOffset(1000)).toBeCloseTo(CAMERA.lagDistance, 9);
    expect(lagOffset(0)).toBe(0);
  });
});

/** Lightweight fake Car with real THREE.Groups so Car.prototype.syncVisual runs in Node without DOM. */
function fakeVisualCar() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const phys = { stats: { ...DEFAULT_CAR.stats },
    x: 0, y: 0, z: 0,
    prevX: 0, prevY: 0, prevZ: 0,
    heading: 0, prevHeading: 0,
    vx: 0, vy: 0, vz: 50,
    speed: 50, fwdSpeed: 50,
    yawRate: 0, steer: 0, longAccel: 0,
    nitro: 0.5, boosting: false,
    grounded: true, airborne: false,
    placementRevision: 0,
    support: { y: 0, nx: 0, ny: 1, nz: 0 },
  };
  const fake = Object.create(Car.prototype) as Car & { phys: typeof phys };
  Object.assign(fake, {
    phys,
    hex: 0x00f0ff,
    boostVis: 0,
    roll: 0,
    pitch: 0,
    rootPitch: 0,
    rootRoll: 0,
    wasAirborne: false,
    landingSettle: 0,
    wheelSpin: 0,
    landingSpring: new LandingSpring(),
    visualRevision: 0,
    vis: {
      root,
      body,
      frontPivots: [],
      spinners: [],
      underglowMat: { color: new THREE.Color() },
      stripMat: { color: new THREE.Color() },
      color: new THREE.Color(0x00f0ff),
    },
  });
  return fake;
}

describe('landing visual events and lifecycle', () => {
  it('compresses the chassis relative to fixed wheels without changing physics, even with FX off', () => {
    const car = fakeVisualCar();
    const wheel = new THREE.Group(); wheel.position.y = 0.38; car.vis.root.add(wheel);
    const before = JSON.stringify(car.phys);
    const world = { cars: [car], resetHooks: [] } as unknown as World<Car>;
    const bus = new EventBus<GameEvents>();
    const system = visualsSystem(world, bus);
    FX.enabled = false;
    try {
      bus.emit('landing', { car, impact: 10, airTime: 1 });
      system.frame!(0.05, 1, 0);
      expect(car.vis.body.position.y).toBeLessThan(-0.05);
      expect(car.vis.root.position.y).toBe(0);
      expect(wheel.position.y).toBe(0.38);
      expect(JSON.stringify(car.phys)).toBe(before);
      bus.emit('takeoff', { car });
      system.frame!(0, 1, 0);
      expect(Math.abs(car.vis.body.position.y)).toBeLessThanOrEqual(0.006);
    } finally { system.dispose!(); FX.enabled = true; }
  });

  it('clears landing state on placement and race reset, and unsubscribes on dispose', () => {
    const car = fakeVisualCar();
    const world = { cars: [car], resetHooks: [] } as unknown as World<Car>;
    const bus = new EventBus<GameEvents>();
    const system = visualsSystem(world, bus);
    const base = Math.sin(car.hex) * 0.006;
    bus.emit('landing', { car, impact: 10, airTime: 1 });
    system.frame!(0.05, 1, 0);
    car.phys.placementRevision++;
    system.frame!(0, 1, 0);
    expect(car.vis.body.position.y).toBe(base);
    bus.emit('landing', { car, impact: 10, airTime: 1 });
    system.frame!(0.05, 1, 0);
    world.resetHooks.forEach(hook => hook());
    system.frame!(0, 1, 0);
    expect(car.vis.body.position.y).toBe(base);
    system.dispose!();
    expect(world.resetHooks).toHaveLength(0);
    bus.emit('landing', { car, impact: 50, airTime: 1 });
    car.syncVisual(1, 0.05, 0);
    expect(car.vis.body.position.y).toBe(base);
  });
});

describe('E6 car attitude (pitch and roll)', () => {
  const savedCar = { ...CAR };
  afterEach(() => Object.assign(CAR, savedCar));

  it('gives exact 0 root pitch and roll on flat roads while preserving cosmetic body lean', () => {
    for (const h of [0, 0.7, Math.PI / 2, -2.1]) {
      expect(supportPitchRoll(0, 1, 0, h)).toEqual({ pitch: 0, roll: 0 });
    }
    const car = fakeVisualCar();
    car.phys.longAccel = 20;
    car.phys.yawRate = 0.5;
    for (let i = 0; i < 60; i++) car.syncVisual(1, 1 / 60, i / 60);

    expect(car.vis.root.rotation.order).toBe('YXZ');
    expect(car.vis.root.rotation.x).toBe(0);
    expect(car.vis.root.rotation.z).toBe(0);
    // Cosmetic body pitch & roll remain active on top.
    expect(car.vis.body.rotation.x).toBeLessThan(-0.02);
    expect(car.vis.body.rotation.z).toBeGreaterThan(0.02);
  });

  it('pins the pitch sign on a ramp: climbing at slope m gives rotation.x = -atan(m)', () => {
    const m = 0.07;
    const inv = 1 / Math.hypot(1, m);

    // Heading +Z (h = 0), ramp rising in +Z -> normal = (0, 1, -m) / sqrt(1 + m^2)
    const alongZ = supportPitchRoll(0, inv, -m * inv, 0);
    expect(alongZ.pitch).toBeCloseTo(-Math.atan(m), 12);
    expect(alongZ.pitch).toBeLessThan(0); // nose-up is negative rotation.x
    expect(alongZ.roll).toBeCloseTo(0, 12);

    // Heading +X (h = pi/2), ramp rising in +X (like ?track=elevation) -> normal = (-m, 1, 0) / sqrt(1 + m^2)
    const alongX = supportPitchRoll(-m * inv, inv, 0, Math.PI / 2);
    expect(alongX.pitch).toBeCloseTo(-Math.atan(m), 12);
    expect(alongX.roll).toBeCloseTo(0, 12);

    // Descending at slope -m gives positive rotation.x = +atan(m) (nose-down).
    const downZ = supportPitchRoll(0, inv, m * inv, 0);
    expect(downZ.pitch).toBeCloseTo(Math.atan(m), 12);
    expect(downZ.pitch).toBeGreaterThan(0);

    // YXZ root rotation aligns local up (0, 1, 0) with an arbitrary tilted support normal.
    const car = fakeVisualCar();
    const nx = -0.12, ny = 0.985, nz = -0.123;
    const len = Math.hypot(nx, ny, nz);
    car.phys.heading = car.phys.prevHeading = 0.8;
    car.phys.support = { y: 2, nx: nx / len, ny: ny / len, nz: nz / len };
    for (let i = 0; i < 120; i++) car.syncVisual(1, 1 / 60, i / 60);
    const up = new THREE.Vector3(0, 1, 0).applyEuler(car.vis.root.rotation);
    expect(up.x).toBeCloseTo(nx / len, 5);
    expect(up.y).toBeCloseTo(ny / len, 5);
    expect(up.z).toBeCloseTo(nz / len, 5);
  });

  it('eases airborne pitch toward -atan2(vy, speed) * airPitchFollow (clamped ±0.35), roll to 0, and snaps back at k = 20 on landing', () => {
    const car = fakeVisualCar();
    car.phys.airborne = true;
    car.phys.grounded = false;
    car.phys.speed = 40;
    car.phys.vy = 10; // rising
    for (let i = 0; i < 120; i++) car.syncVisual(1, 1 / 60, i / 60);
    const expectedRise = -Math.atan2(10, 40) * CAR.airPitchFollow;
    expect(car.vis.root.rotation.x).toBeCloseTo(expectedRise, 5);
    expect(car.vis.root.rotation.z).toBeCloseTo(0, 6);

    // Steep dive clamps to +0.35 rad.
    car.phys.vy = -80;
    for (let i = 0; i < 120; i++) car.syncVisual(1, 1 / 60, i / 60);
    expect(car.vis.root.rotation.x).toBeCloseTo(0.35, 5);

    // Landing snaps back at k = 20 (faster than grounded k = 14).
    const beforeLand = car.vis.root.rotation.x;
    car.phys.airborne = false;
    car.phys.grounded = true;
    car.phys.support = { y: 0, nx: 0, ny: 1, nz: 0 };
    const dt = 1 / 60;
    car.syncVisual(1, dt, 0);
    const afterOneFrame = car.vis.root.rotation.x;
    const expectedK20 = beforeLand * Math.exp(-20 * dt);
    const expectedK14 = beforeLand * Math.exp(-14 * dt);
    expect(afterOneFrame).toBeCloseTo(expectedK20, 9);
    expect(Math.abs(afterOneFrame)).toBeLessThan(Math.abs(expectedK14));
  });
});

describe('E6 chase camera elevation and clearance', () => {
  const saved = { ...CAMERA };
  afterEach(() => {
    Object.assign(CAMERA, saved);
    FX.enabled = true;
  });

  it('matches flat-route camera y and look point exactly, and ground-clearance never fires on flat routes', () => {
    FX.enabled = false;
    const track = new Track();
    const physics = new PhysicsWorld(track);
    const probeSpy = vi.spyOn(physics, 'groundBelow');
    try {
      const car = fakeCar();
      Object.assign(car.phys, {
        y: 0,
        vy: 0,
        airborne: false,
        grounded: true,
        support: { y: 0, nx: 0, ny: 1, nz: 0 },
        physics,
      });
      const cam = new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 7000);
      const chase = new ChaseCamera(cam);
      chase.effectsOn = false;
      chase.snap(car);

      const expectedSpeedRatio = Math.min(1.4, Math.abs(car.phys.fwdSpeed) / DEFAULT_CAR.stats.maxSpeed);
      const expectedY = CAMERA.height - expectedSpeedRatio * 0.3;

      for (let i = 0; i < 60; i++) {
        car.vis.root.position.z += 1.0;
        const callsBefore = probeSpy.mock.calls.length;
        chase.update(car, 1 / 60);
        // Exactly one groundBelow probe per frame.
        expect(probeSpy.mock.calls.length - callsBefore).toBe(1);
        expect(cam.position.y).toBe(expectedY);

        // Look point Y is exactly 1.1 (zero slope term, zero carYs).
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
        const target = new THREE.Vector3(
          car.vis.root.position.x,
          1.1,
          car.vis.root.position.z + CAMERA.lookAhead,
        )
          .sub(cam.position)
          .normalize();
        expect(forward.distanceTo(target)).toBeLessThan(1e-6);
      }
      // On flat roads (y = 0) cam.y (~2.56 m) is well above groundClearance (1.2 m), so clamp never fires.
      expect(expectedY).toBeGreaterThan(CAMERA.groundClearance + 1.0);
    } finally {
      physics.free();
    }
  });

  it('smooths height, adds lookAhead * grade * slopeLook, keeps horizon level, and ignores car pitch/roll', () => {
    FX.enabled = false;
    const car = fakeCar();
    const m = 0.1;
    const inv = 1 / Math.hypot(1, m);
    Object.assign(car.phys, {
      y: 0,
      vy: 0,
      airborne: false,
      grounded: true,
      support: { y: 0, nx: 0, ny: inv, nz: -m * inv }, // +10% climb along +Z
    });
    const cam = new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 7000);
    const chase = new ChaseCamera(cam);
    chase.effectsOn = false;
    chase.snap(car);

    // Step car up 4 m instantly: smoothed carYs should lag behind pos.y (gentle rise, no jolt).
    car.vis.root.position.y = 4;
    const dt = 1 / 60;
    chase.update(car, dt);
    const expectedCarYs = 4 * (1 - Math.exp(-CAMERA.heightSharpness * dt));
    const speedRatio = Math.min(1.4, Math.abs(car.phys.fwdSpeed) / DEFAULT_CAR.stats.maxSpeed);
    expect(cam.position.y).toBeCloseTo(expectedCarYs + CAMERA.height - speedRatio * 0.3, 9);
    expect(cam.position.y).toBeLessThan(4 + CAMERA.height - speedRatio * 0.3);

    // Look point includes lookAhead * grade * slopeLook.
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const expectedLookY = expectedCarYs + 1.1 + CAMERA.lookAhead * m * CAMERA.slopeLook;
    const expectedDir = new THREE.Vector3(
      car.vis.root.position.x,
      expectedLookY,
      car.vis.root.position.z + CAMERA.lookAhead,
    )
      .sub(cam.position)
      .normalize();
    expect(forward.distanceTo(expectedDir)).toBeLessThan(1e-6);

    // Horizon never rolls (camera right vector has y === 0).
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    expect(Math.abs(right.y)).toBeLessThan(1e-9);

    // Camera never copies the car's root pitch or roll.
    const camPosBefore = cam.position.clone();
    const camQuatBefore = cam.quaternion.clone();
    const car2 = fakeCar();
    Object.assign(car2.phys, {
      y: 0,
      vy: 0,
      airborne: false,
      grounded: true,
      support: { y: 0, nx: 0, ny: inv, nz: -m * inv },
    });
    const rootEuler = new THREE.Euler(-0.3, 0, 0.25, 'YXZ');
    (car2.vis.root as unknown as { rotation: THREE.Euler }).rotation = rootEuler;
    const cam2 = new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 7000);
    const chase2 = new ChaseCamera(cam2);
    chase2.effectsOn = false;
    chase2.snap(car2);
    car2.vis.root.position.y = 4;
    chase2.update(car2, dt);
    expect(cam2.position.distanceTo(camPosBefore)).toBeLessThan(1e-9);
    expect(cam2.quaternion.angleTo(camQuatBefore)).toBeLessThan(1e-9);
  });

  it('clamps cam.y to ground + groundClearance when road rises under camera, without seeing an overpass above', () => {
    FX.enabled = false;
    const car = fakeCar();
    let reportedGroundY = 2.4;
    let lastYTop = 0;
    const mockPhysics = {
      groundBelow(_x: number, yTop: number, _z: number, maxDrop: number, out: GroundHit) {
        lastYTop = yTop;
        if (reportedGroundY <= yTop && reportedGroundY >= yTop - maxDrop) {
          out.y = reportedGroundY;
          out.nx = 0; out.ny = 1; out.nz = 0;
          return true;
        }
        return false;
      },
    } as unknown as PhysicsWorld;
    Object.assign(car.phys, {
      y: 0,
      vy: 0,
      airborne: false,
      grounded: true,
      support: { y: 0, nx: 0, ny: 1, nz: 0 },
      physics: mockPhysics,
    });
    const cam = new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 7000);
    const chase = new ChaseCamera(cam);
    chase.effectsOn = false;
    chase.snap(car);

    // Road at y = 2.4 under camera forces cam.y >= 2.4 + 1.2 = 3.6.
    chase.update(car, 1 / 60);
    expect(cam.position.y).toBeCloseTo(2.4 + CAMERA.groundClearance, 9);

    // Under an 8 m overpass (street at y = 0, deck at y = 8): probe starts below y = 8, so bridge is ignored.
    reportedGroundY = 8.0;
    chase.update(car, 1 / 60);
    expect(lastYTop).toBeLessThan(5.0);
    const speedRatio = Math.min(1.4, Math.abs(car.phys.fwdSpeed) / DEFAULT_CAR.stats.maxSpeed);
    expect(cam.position.y).toBeCloseTo(CAMERA.height - speedRatio * 0.3, 9);
  });
});

describe('E6 speed lines on elevated routes', () => {
  afterEach(() => {
    FX.enabled = true;
  });

  it('places streaks at road surface height on the bridge and stays at road level while airborne', () => {
    const route = new NetworkRoute(ELEVATION_TRACK);
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 7000);

    // Place player on the y = 8 bridge (x = -40, z = 0, heading +X).
    const bridgeProj = route.project(-40, 8, 0)!;
    const bridgeSec = route.sampleAt(bridgeProj.s, createSection());
    const car = {
      role: 'player',
      driver: null,
      boostVis: 0,
      phys: {
        stats: { ...DEFAULT_CAR.stats },
        x: bridgeSec.x,
        y: 8,
        z: bridgeSec.z,
        vx: 70,
        vy: 0,
        vz: 0,
        speed: 70,
        airborne: false,
        proj: { index: 0, s: bridgeProj.s, lateral: 0, tx: bridgeSec.tx, tz: bridgeSec.tz },
        routeProjection: bridgeProj,
      },
      vis: { root: { position: new THREE.Vector3(bridgeSec.x, 8, bridgeSec.z) } },
    } as unknown as Car;
    const world = { track: route, player: car, resetHooks: [] as (() => void)[] } as unknown as World<Car>;
    const sys = speedLinesSystem(world, scene, cam);
    const mesh = scene.children[0] as THREE.Mesh;

    // F (FX off) still hides mesh and does nothing.
    FX.enabled = false;
    sys.frame!(1 / 60, 1, 0);
    expect(mesh.visible).toBe(false);

    // FX on: streaks spawn on the y = 8 bridge deck.
    FX.enabled = true;
    cam.position.set(bridgeSec.x - 8, 11, bridgeSec.z);
    for (let i = 0; i < 30; i++) sys.frame!(1 / 60, 1, i / 60);
    expect(mesh.visible).toBe(true);
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    let maxY = -Infinity;
    let minY = Infinity;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (pos.getX(i) === 0 && y === 0 && pos.getZ(i) === 0) continue;
      if (y > maxY) maxY = y;
      if (y < minY) minY = y;
    }
    expect(minY).toBeGreaterThanOrEqual(8 + SPEED_LINES.heightMin - 0.5);
    expect(maxY).toBeLessThanOrEqual(10.5 + SPEED_LINES.heightMax + 0.5);

    // While airborne high above the deck (y = 18), newly spawned streaks stay at road level, not y = 18.
    world.resetHooks.forEach((h) => h());
    car.phys.y = 18;
    car.phys.airborne = true;
    car.vis.root.position.y = 18;
    cam.position.set(bridgeSec.x - 8, 21, bridgeSec.z);
    for (let i = 0; i < 30; i++) sys.frame!(1 / 60, 1, i / 60);
    let maxAirY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (pos.getX(i) === 0 && y === 0 && pos.getZ(i) === 0) continue;
      if (y > maxAirY) maxAirY = y;
    }
    expect(maxAirY).toBeLessThan(15);
  });
});
