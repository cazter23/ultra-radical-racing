import { afterEach, describe, expect, it } from 'vitest';
import { CarPhysics } from '../src/car/CarPhysics';
import { CARS, DEFAULT_CAR } from '../src/car/cars';
import { resetLateral } from '../src/game/resetSpot';
import { createWorld, type CarEntity } from '../src/game/world';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { MINATO_INTERCHANGE_TRACK } from '../src/track/minatoInterchangeDef';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { createSection } from '../src/track/route';
import { getTrackDef } from '../src/tracks/registry';

const DT = 1 / 120;
const route = new NetworkRoute(MINATO_INTERCHANGE_TRACK);
const worlds: PhysicsWorld[] = [];
afterEach(() => {
  while (worlds.length) worlds.pop()!.free();
});

describe('C3 Milestone 1: Minato Freight & Interchange route, geometry, split and physics gate', () => {
  it('validates route metrics, seams, 3-tier clearances, crests, profiles and junctions', () => {
    const def = getTrackDef('c3-minato-interchange');
    expect(def.selectable).toBe(true);
    expect(def.biome).toBe('harbour');
    expect(def.defaultLook).toBe('daylight');
    expect(def.defaultLaps).toBe(3);
    expect(def.rivalPace).toBe('competitive');
    expect(def.crewLiveries).toBe(true);

    expect(route.length).toBeGreaterThanOrEqual(2860);
    expect(route.length).toBeLessThanOrEqual(2940);
    expect(route.validation.maxSeamGap).toBeLessThanOrEqual(0.001);
    expect(route.validation.maxSeamVerticalStep).toBeLessThanOrEqual(0.001);
    expect(route.validation.minSurfaceClearance).toBeGreaterThanOrEqual(8.8);
    expect(route.validation.minHeadroom).toBeGreaterThanOrEqual(7.8);
    expect(route.validation.warnings).toHaveLength(0);
    expect(MINATO_INTERCHANGE_TRACK.guessedGantries).toBe(false);

    // Every profile has bank = 0 and one-way lanes (direction = 1) with persistent fwd1 / fwd2.
    for (const p of Object.values(MINATO_INTERCHANGE_TRACK.profiles)) {
      expect(p.bank).toBe(0);
      expect(p.lanes.every(l => l.direction === 1)).toBe(true);
      expect(p.lanes.some(l => l.id === 'fwd1')).toBe(true);
      expect(p.lanes.some(l => l.id === 'fwd2')).toBe(true);
    }

    // 3-tier vertical stack (0 / +9 / +18 m) at the Central Interchange Hub.
    const s2a = route.edgeById('s2aInterchangeMid')!;
    const s2b = route.edgeById('s2bHelicalClimb')!;
    const hubX = s2a.px[s2a.sampleCount - 1];
    const hubZ = s2a.pz[s2a.sampleCount - 1];
    expect(Math.abs(hubX)).toBeLessThan(0.001);
    expect(Math.hypot(s2b.px[s2b.sampleCount - 1] - hubX, s2b.pz[s2b.sampleCount - 1] - hubZ)).toBeLessThan(0.001);
    expect(s2a.py[s2a.sampleCount - 1]).toBeCloseTo(9.0, 3);
    expect(s2b.py[s2b.sampleCount - 1]).toBeCloseTo(18.0, 3);

    // Both split/rejoin junctions enclose both fork via edges.
    for (const j of route.junctions) {
      expect(j.internalViaEdgeIds).toHaveLength(2);
    }
    expect(route.legalSplits).toHaveLength(1);
    expect(route.legalSplits[0].id).toBe('portSplit');

    // Only s5QuayJump launches; all other crests clear fastest nitro speed (> 103 m/s).
    const maxNitro = Math.max(...Object.values(CARS).map(c => c.stats.maxSpeed * c.stats.speedMult), 103);
    for (const crest of route.validation.crests) {
      if (crest.flaggedJump) expect(crest.edgeId).toBe('s5QuayJump');
      else expect(crest.launchSpeed).toBeGreaterThan(maxNitro);
    }
  });

  it('rewards handbrake drift over full grip through the S6 Terminal Hairpin', () => {
    const s6aOcc = route.occurrences.find(o => o.edgeId === 's6aTerminalHairpin')!;
    const startS = s6aOcc.startS - 95;
    const endS = s6aOcc.endS + 75;

    const runHairpin = (useDrift: boolean) => {
      const physics = new PhysicsWorld(route);
      worlds.push(physics);
      const phys = new CarPhysics(route, physics, DEFAULT_CAR.stats);
      phys.placeAt(startS, 3.0);
      for (let i = 0; i < 65; i++) {
        phys.drive({ steer: 0, throttle: 1, brake: 0, handbrake: false, nitro: true }, DT);
        physics.step(DT);
        phys.afterStep(0, 0, 0, DT);
      }
      const sec = createSection();
      let t = 0;
      let driftSteps = 0;
      let wallSteps = 0;
      while (phys.s < endS && t < 20) {
        const s = phys.s;
        const speed = phys.fwdSpeed;
        route.sampleAt(s + Math.min(26, 9 + speed * 0.35), sec);
        const cNear = route.curvatureAt(s + 14);
        const cAhead = route.curvatureAt(s + 40);
        const insideLat = cNear < -0.02 ? -6.2 : cNear > 0.02 ? 6.2 : 0;
        const tx = sec.x - sec.tz * insideLat;
        const tz = sec.z + sec.tx * insideLat;
        const dx = tx - phys.x, dz = tz - phys.z;
        const fx = Math.sin(phys.heading), fz = Math.cos(phys.heading);
        const ang = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
        const cornerTarget = Math.sqrt((useDrift ? 41 : 38) / Math.max(Math.abs(cNear), Math.abs(cAhead), 1e-4));
        const wantHandbrake = useDrift && Math.abs(cNear) > 0.022 && speed > 27 && !phys.drifting && Math.abs(ang) > 0.10;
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

    const grip = runHairpin(false);
    const drift = runHairpin(true);
    expect(grip.wallSteps).toBe(0);
    expect(drift.wallSteps).toBe(0);
    expect(drift.driftSteps).toBeGreaterThan(45);
    expect(drift.time).toBeLessThan(grip.time);
  });

  it('launches cleanly off boosted s5QuayJump and sustains S6a hairpin braking pressure without wall hits', () => {
    const jumpOcc = route.occurrences.find(o => o.edgeId === 's5QuayJump')!;
    const s6aOcc = route.occurrences.find(o => o.edgeId === 's6aTerminalHairpin')!;
    const physics = new PhysicsWorld(route);
    worlds.push(physics);
    const phys = new CarPhysics(route, physics, CARS['solstice-lm'].stats);
    phys.placeAt(jumpOcc.startS - 25, 0);
    const sec = createSection();
    let maxAir = 0;
    let brakeSteps = 0;
    let wallSteps = 0;
    let passedS6a = false;
    for (let i = 0; i < 20 / DT; i++) {
      const s = phys.s;
      if (s > s6aOcc.endS + 20) { passedS6a = true; break; }
      route.sampleAt(s + 14 + phys.fwdSpeed * 0.35, sec);
      const insideLat = s > jumpOcc.endS - 30 ? -5.0 : 0;
      const tx = sec.x - sec.tz * insideLat;
      const tz = sec.z + sec.tx * insideLat;
      const dx = tx - phys.x, dz = tz - phys.z;
      const fx = Math.sin(phys.heading), fz = Math.cos(phys.heading);
      const ang = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
      const onRamp = s >= jumpOcc.startS + 100 && s < jumpOcc.startS + 225;
      const inBrakingZone = phys.grounded && s >= jumpOcc.startS + 320 && s < s6aOcc.endS;
      const needSlow = inBrakingZone && phys.fwdSpeed > 32;
      if (needSlow) brakeSteps++;
      phys.drive({
        steer: phys.airborne ? 0 : Math.max(-1, Math.min(1, ang * 2.4)),
        throttle: needSlow ? 0 : 1,
        brake: needSlow ? 1 : 0,
        handbrake: false,
        nitro: onRamp,
      }, DT);
      physics.step(DT);
      phys.afterStep(0, 0, 0, DT);
      if (phys.airborne) maxAir = Math.max(maxAir, phys.airTime);
      if (s > jumpOcc.startS + 260 && physics.wallContact(phys.collider)) wallSteps++;
    }
    expect(maxAir).toBeGreaterThan(1.1);
    expect(brakeSteps).toBeGreaterThan(30);
    expect(passedS6a).toBe(true);
    expect(wallSteps).toBe(0);
  });

  it('keeps portFlyover and portRailYard split pace within 0.5 s and resets cleanly mid-branch', () => {
    const split = route.legalSplits[0];
    const startS = split.mainStartS - 55;
    const endS = split.mainEndS + 15;
    const midBranchS = (split.mainStartS + split.mainEndS) * 0.5;

    const runSplit = (useBranch: boolean) => {
      const physics = new PhysicsWorld(route);
      worlds.push(physics);
      const phys = new CarPhysics(route, physics, DEFAULT_CAR.stats);
      phys.placeAt(startS, 0);
      const sec = createSection();
      // Accelerate cleanly along s2cUpperCollector up to the split approach
      let t = 0;
      let hitBranch = false;
      let wallSteps = 0;
      while (phys.s < endS && t < 20) {
        const ws = route.wrapS(phys.s + 16 + phys.fwdSpeed * 0.35);
        if (useBranch && ws >= split.mainStartS && ws <= split.mainEndS) {
          route.sampleBranchAtCanonicalS(split.id, ws, sec);
        } else {
          route.sampleAt(ws, sec);
        }
        const dx = sec.x - phys.x, dz = sec.z - phys.z;
        const fx = Math.sin(phys.heading), fz = Math.cos(phys.heading);
        const ang = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
        phys.drive({
          steer: Math.max(-1, Math.min(1, ang * 2.2)),
          throttle: 1,
          brake: 0,
          handbrake: false,
          nitro: false,
        }, DT);
        physics.step(DT);
        phys.afterStep(0, 0, 0, DT);
        if (route.legalSplitIdForHint(phys.routeProjection.hint) === split.id) hitBranch = true;
        if (physics.wallContact(phys.collider)) wallSteps++;
        t += DT;
      }
      if (useBranch) {
        const car: CarEntity = { role: 'player', phys, driver: null };
        const world = createWorld(route, [car]);
        phys.placeAt(midBranchS, 1.5, split.id);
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
