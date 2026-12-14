import { afterEach, describe, expect, it } from 'vitest';
import { CarPhysics } from '../src/car/CarPhysics';
import { CARS, DEFAULT_CAR } from '../src/car/cars';
import { resetLateral } from '../src/game/resetSpot';
import { createWorld, type CarEntity } from '../src/game/world';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { KUROGANE_RIDGE_TRACK } from '../src/track/kuroganeRidgeDef';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { createSection } from '../src/track/route';
import { getTrackDef } from '../src/tracks/registry';
import { NetworkLaneMap } from '../src/traffic/networkLanes';

const DT = 1 / 120;
const route = new NetworkRoute(KUROGANE_RIDGE_TRACK);
const worlds: PhysicsWorld[] = [];
afterEach(() => {
  while (worlds.length) worlds.pop()!.free();
});

describe('C2 Milestone 1: Kurogane Ridge route, geometry, split and physics gate', () => {
  it('validates route metrics, seams, clearances, crests, junctions and forward traffic chains', () => {
    const def = getTrackDef('c2-kurogane-ridge');
    expect(def.selectable).toBe(true);
    expect(def.biome).toBe('coastal');
    expect(def.defaultLook).toBe('night');
    expect(route.length).toBeGreaterThanOrEqual(2780);
    expect(route.length).toBeLessThanOrEqual(2860);
    expect(route.validation.maxSeamGap).toBeLessThanOrEqual(0.001);
    expect(route.validation.maxSeamVerticalStep).toBeLessThanOrEqual(0.001);
    expect(route.validation.warnings).toHaveLength(0);

    for (const j of route.junctions) {
      expect(j.internalViaEdgeIds).toHaveLength(2);
    }
    const maxNitro = Math.max(...Object.values(CARS).map(c => c.stats.maxSpeed * c.stats.speedMult));
    for (const crest of route.validation.crests) {
      if (crest.flaggedJump) expect(crest.edgeId).toBe('s5BridgeJump');
      else expect(crest.launchSpeed).toBeGreaterThan(maxNitro);
    }

    const lanes = new NetworkLaneMap(route);
    expect(lanes.chainIds).toEqual(expect.arrayContaining(['fwd1', 'fwd2']));
  });

  it('rewards handbrake drift over full grip through the S4 terraced switchbacks', () => {
    const runSwitchback = (useDrift: boolean) => {
      const physics = new PhysicsWorld(route);
      worlds.push(physics);
      const phys = new CarPhysics(route, physics, DEFAULT_CAR.stats);
      phys.placeAt(1465, -3.5);
      for (let i = 0; i < 60; i++) {
        phys.drive({ steer: 0, throttle: 1, brake: 0, handbrake: false, nitro: true }, DT);
        physics.step(DT);
        phys.afterStep(0, 0, 0, DT);
      }
      const sec = createSection();
      let t = 0;
      let driftSteps = 0;
      let wallSteps = 0;
      while (phys.s < 1905 && t < 30) {
        const s = phys.s;
        const speed = phys.fwdSpeed;
        route.sampleAt(s + Math.min(26, 9 + speed * 0.35), sec);
        const cNear = route.curvatureAt(s + 14);
        const cAhead = route.curvatureAt(s + 38);
        const insideLat = cNear < -0.02 ? -6.2 : cNear > 0.02 ? 6.2 : 0;
        const tx = sec.x - sec.tz * insideLat;
        const tz = sec.z + sec.tx * insideLat;
        const dx = tx - phys.x, dz = tz - phys.z;
        const fx = Math.sin(phys.heading), fz = Math.cos(phys.heading);
        const ang = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
        const cornerTarget = Math.sqrt((useDrift ? 41 : 38.5) / Math.max(Math.abs(cNear), Math.abs(cAhead), 1e-4));
        const wantHandbrake = useDrift && Math.abs(cNear) > 0.025 && speed > 27 && !phys.drifting && Math.abs(ang) > 0.10;
        const brake = speed > cornerTarget + 1.5 ? Math.min(1, (speed - cornerTarget) / 7) : 0;
        phys.drive({
          steer: Math.max(-1, Math.min(1, ang * (useDrift ? 2.4 : 2.2))),
          throttle: speed < cornerTarget + (phys.drifting ? 4 : 0) ? 1 : 0,
          brake,
          handbrake: wantHandbrake,
          nitro: false,
        }, DT);
        physics.step(DT);
        phys.afterStep(0, 0, 0, DT);
        if (phys.drifting) driftSteps++;
        if (physics.wallContact(phys.collider)) wallSteps++;
        t += DT;
      }
      return { time: t, exitSpeed: phys.fwdSpeed, driftSteps, wallSteps };
    };

    const grip = runSwitchback(false);
    const drift = runSwitchback(true);
    expect(grip.wallSteps).toBe(0);
    expect(drift.wallSteps).toBe(0);
    expect(drift.driftSteps).toBeGreaterThan(60);
    expect(drift.time).toBeLessThan(grip.time);
  });

  it('launches cleanly off boosted s5BridgeJump and sustains S5b braking pressure without wall hits', () => {
    const jumpOcc = route.occurrences.find(o => o.edgeId === 's5BridgeJump')!;
    const physics = new PhysicsWorld(route);
    worlds.push(physics);
    const phys = new CarPhysics(route, physics, CARS['solstice-lm'].stats);
    phys.placeAt(jumpOcc.startS - 20, 0);
    const sec = createSection();
    let maxAir = 0;
    let brakeSteps = 0;
    let wallSteps = 0;
    let passedS5b = false;
    for (let i = 0; i < 20 / DT; i++) {
      const s = phys.s;
      if (s > 2475) { passedS5b = true; break; }
      route.sampleAt(s + 14 + phys.fwdSpeed * 0.35, sec);
      const insideLat = s > jumpOcc.startS + 340 ? -4.5 : 0;
      const tx = sec.x - sec.tz * insideLat;
      const tz = sec.z + sec.tx * insideLat;
      const dx = tx - phys.x, dz = tz - phys.z;
      const fx = Math.sin(phys.heading), fz = Math.cos(phys.heading);
      const ang = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
      const onBridge = s >= jumpOcc.startS + 100 && s < jumpOcc.startS + 190;
      const inBrakingZone = phys.grounded && s >= jumpOcc.startS + 300 && s < jumpOcc.startS + 475;
      const needSlow = inBrakingZone && phys.fwdSpeed > 31;
      if (needSlow) brakeSteps++;
      phys.drive({
        steer: phys.airborne ? 0 : Math.max(-1, Math.min(1, ang * 2.4)),
        throttle: needSlow ? 0 : 1,
        brake: needSlow ? 1 : 0,
        handbrake: false,
        nitro: onBridge,
      }, DT);
      physics.step(DT);
      phys.afterStep(0, 0, 0, DT);
      if (phys.airborne) maxAir = Math.max(maxAir, phys.airTime);
      if (s > jumpOcc.startS + 280 && physics.wallContact(phys.collider)) wallSteps++;
    }
    expect(maxAir).toBeGreaterThan(0.8);
    expect(brakeSteps).toBeGreaterThan(30);
    expect(passedS5b).toBe(true);
    expect(wallSteps).toBe(0);
  });

  it('keeps ridgeUpper and ridgeLower split pace within 0.5 s and resets cleanly mid-branch', () => {
    const split = route.legalSplits[0];
    const runSplit = (useBranch: boolean) => {
      const physics = new PhysicsWorld(route);
      worlds.push(physics);
      const phys = new CarPhysics(route, physics, DEFAULT_CAR.stats);
      phys.placeAt(1030, 0);
      for (let i = 0; i < 90; i++) {
        phys.drive({ steer: 0, throttle: 1, brake: 0, handbrake: false, nitro: false }, DT);
        physics.step(DT);
        phys.afterStep(0, 0, 0, DT);
      }
      const sec = createSection();
      let t = 0;
      let hitBranch = false;
      let wallSteps = 0;
      while (phys.s < 1465 && t < 15) {
        const ws = route.wrapS(phys.s + 16 + phys.fwdSpeed * 0.35);
        if (useBranch && ws >= split.mainStartS && ws <= split.mainEndS) route.sampleBranchAtCanonicalS(split.id, ws, sec);
        else route.sampleAt(ws, sec);
        const dx = sec.x - phys.x, dz = sec.z - phys.z;
        const fx = Math.sin(phys.heading), fz = Math.cos(phys.heading);
        const ang = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
        phys.drive({ steer: Math.max(-1, Math.min(1, ang * 2.2)), throttle: 1, brake: 0, handbrake: false, nitro: false }, DT);
        physics.step(DT);
        phys.afterStep(0, 0, 0, DT);
        if (route.legalSplitIdForHint(phys.routeProjection.hint) === split.id) hitBranch = true;
        if (physics.wallContact(phys.collider)) wallSteps++;
        t += DT;
      }
      if (useBranch) {
        const car: CarEntity = { role: 'player', phys, driver: null };
        const world = createWorld(route, [car]);
        phys.placeAt(1280, 1.5, split.id);
        const lat = resetLateral(world, phys, phys.s);
        phys.placeAt(phys.s, lat, route.legalSplitIdForHint(phys.routeProjection.hint));
        expect(route.legalSplitIdForHint(phys.routeProjection.hint)).toBe(split.id);
        expect(Math.abs(phys.proj.lateral)).toBeLessThan(0.2);
      }
      return { time: t, hitBranch, wallSteps };
    };

    const mainRes = runSplit(false);
    const branchRes = runSplit(true);
    expect(mainRes.hitBranch).toBe(false);
    expect(branchRes.hitBranch).toBe(true);
    expect(mainRes.wallSteps).toBe(0);
    expect(branchRes.wallSteps).toBe(0);
    expect(Math.abs(branchRes.time - mainRes.time)).toBeLessThan(0.5);
  });
});
