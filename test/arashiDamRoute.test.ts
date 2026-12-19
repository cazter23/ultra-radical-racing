import { afterEach, describe, expect, it } from 'vitest';
import { CarPhysics } from '../src/car/CarPhysics';
import { CARS, DEFAULT_CAR } from '../src/car/cars';
import { resetLateral } from '../src/game/resetSpot';
import { createWorld, type CarEntity } from '../src/game/world';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { ARASHI_DAM_TRACK } from '../src/track/arashiDamDef';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { createSection } from '../src/track/route';
import { getTrackDef } from '../src/tracks/registry';

const DT = 1 / 120;
const route = new NetworkRoute(ARASHI_DAM_TRACK);
const worlds: PhysicsWorld[] = [];
afterEach(() => {
  while (worlds.length) worlds.pop()!.free();
});

function runHairpin(startS: number, endS: number, startLat: number, useDrift: boolean) {
  const physics = new PhysicsWorld(route);
  worlds.push(physics);
  const phys = new CarPhysics(route, physics, DEFAULT_CAR.stats);
  phys.placeAt(startS, startLat);
  for (let i = 0; i < 60; i++) {
    phys.drive({ steer: 0, throttle: 1, brake: 0, handbrake: false, nitro: true }, DT);
    physics.step(DT);
    phys.afterStep(0, 0, 0, DT);
  }
  const sec = createSection();
  let t = 0;
  let driftSteps = 0;
  let wallSteps = 0;
  while (phys.s < endS && t < 25) {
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
}

describe('C4 Milestone 1: Arashi Dam & Canyon route, geometry, twin tunnels and physics gate', () => {
  it('validates route metrics, 24 m elevation, 9 balanced corners, seams, clearances, crests and tunnels', () => {
    const def = getTrackDef('c4-arashi-dam');
    expect(def.selectable).toBe(true);
    expect(def.biome).toBe('coastal');
    expect(def.defaultLook).toBe('dusk');
    expect(def.defaultLaps).toBe(3);
    expect(def.rivalPace).toBe('competitive');
    expect(def.crewLiveries).toBe(true);
    expect(ARASHI_DAM_TRACK.guessedGantries).toBe(false);

    for (const p of Object.values(ARASHI_DAM_TRACK.profiles)) {
      expect(p.bank).toBe(0);
      expect(p.lanes.every(l => l.direction === 1)).toBe(true);
    }

    expect(route.length).toBeGreaterThanOrEqual(2660);
    expect(route.length).toBeLessThanOrEqual(2740);
    expect(route.validation.maxSeamGap).toBeLessThanOrEqual(0.001);
    expect(route.validation.maxSeamVerticalStep).toBeLessThanOrEqual(0.001);
    expect(route.validation.minSurfaceClearance).toBeGreaterThanOrEqual(5.0);
    expect(route.validation.minHeadroom).toBeGreaterThanOrEqual(3.0);
    expect(route.validation.warnings).toHaveLength(0);

    let minY = Infinity, maxY = -Infinity;
    for (const e of route.compiledEdges) {
      for (let i = 0; i < e.sampleCount; i++) {
        minY = Math.min(minY, e.py[i]);
        maxY = Math.max(maxY, e.py[i]);
      }
    }
    expect(minY).toBeCloseTo(0, 3);
    expect(maxY).toBeCloseTo(24.0, 2);

    // 9 sharp corners (R <= 85 m) balanced ~52% L / 48% R.
    let sharpCount = 0;
    let sharpL = 0, sharpR = 0;
    for (const occ of route.occurrences) {
      const e = route.edgeById(occ.edgeId)!;
      for (const seg of e.definition.plan) {
        if (seg.kind === 'arc' && seg.radius <= 85) {
          sharpCount++;
          const deg = (Math.abs(seg.sweep) * 180) / Math.PI;
          if (seg.sweep < 0) sharpL += deg; else sharpR += deg;
        }
      }
    }
    expect(sharpCount).toBe(9);
    const pctL = (100 * sharpL) / (sharpL + sharpR);
    expect(pctL).toBeGreaterThanOrEqual(45);
    expect(pctL).toBeLessThanOrEqual(55);

    for (const j of route.junctions) {
      expect(j.internalViaEdgeIds).toHaveLength(2);
    }
    expect(route.legalSplits).toHaveLength(1);
    expect(route.edgeById('damTunnelWest')!.definition.tunnels?.length).toBeGreaterThan(0);
    expect(route.edgeById('damTunnelEast')!.definition.tunnels?.length ?? 0).toBe(0);

    const maxNitro = Math.max(...Object.values(CARS).map(c => c.stats.maxSpeed * c.stats.speedMult));
    for (const crest of route.validation.crests) {
      if (crest.flaggedJump) {
        expect(crest.edgeId).toBe('s5SpillwayJump');
      } else {
        expect(crest.radius).toBeGreaterThanOrEqual(550);
        expect(crest.launchSpeed).toBeGreaterThan(Math.max(103, maxNitro));
      }
    }
  });

  it('rewards handbrake drift over full grip on both S2 (right, R=28 m) and S6 (left, R=26 m) hairpins', () => {
    const s2Occ = route.occurrences.find(o => o.edgeId === 's2aIntakeHairpin')!;
    const s2Grip = runHairpin(s2Occ.startS - 20, s2Occ.endS + 65, 3.5, false);
    const s2Drift = runHairpin(s2Occ.startS - 20, s2Occ.endS + 65, 3.5, true);
    expect(s2Grip.wallSteps).toBe(0);
    expect(s2Drift.wallSteps).toBe(0);
    expect(s2Drift.driftSteps).toBeGreaterThan(40);
    expect(s2Drift.time).toBeLessThan(s2Grip.time);

    const s6Occ = route.occurrences.find(o => o.edgeId === 's6aGorgeHairpin')!;
    const s6Grip = runHairpin(s6Occ.startS - 25, s6Occ.endS + 55, -3.5, false);
    const s6Drift = runHairpin(s6Occ.startS - 25, s6Occ.endS + 55, -3.5, true);
    expect(s6Grip.wallSteps).toBe(0);
    expect(s6Drift.wallSteps).toBe(0);
    expect(s6Drift.driftSteps).toBeGreaterThan(40);
    expect(s6Drift.time).toBeLessThan(s6Grip.time);
  });

  it('launches >= 1.1 s off s5SpillwayJump and sustains S6a braking pressure without wall hits', () => {
    const jumpOcc = route.occurrences.find(o => o.edgeId === 's5SpillwayJump')!;
    const s6Occ = route.occurrences.find(o => o.edgeId === 's6aGorgeHairpin')!;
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
      if (s > s6Occ.endS - 10) { passedS6a = true; break; }
      route.sampleAt(s + 14 + phys.fwdSpeed * 0.35, sec);
      const insideLat = s > jumpOcc.endS - 45 ? -4.8 : 0;
      const tx = sec.x - sec.tz * insideLat;
      const tz = sec.z + sec.tx * insideLat;
      const dx = tx - phys.x, dz = tz - phys.z;
      const fx = Math.sin(phys.heading), fz = Math.cos(phys.heading);
      const ang = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
      const onApproach = s >= jumpOcc.startS + 30 && s < jumpOcc.startS + 150;
      const inBrakingZone = phys.grounded && s >= jumpOcc.startS + 260 && s < s6Occ.startS + 55;
      const needSlow = inBrakingZone && phys.fwdSpeed > 28;
      if (needSlow) brakeSteps++;
      phys.drive({
        steer: phys.airborne ? 0 : Math.max(-1, Math.min(1, ang * 2.4)),
        throttle: needSlow ? 0 : 1,
        brake: needSlow ? 1 : 0,
        handbrake: false,
        nitro: onApproach,
      }, DT);
      physics.step(DT);
      phys.afterStep(0, 0, 0, DT);
      if (phys.airborne) maxAir = Math.max(maxAir, phys.airTime);
      if (s > jumpOcc.startS + 220 && physics.wallContact(phys.collider)) wallSteps++;
    }
    expect(maxAir).toBeGreaterThanOrEqual(1.1);
    expect(brakeSteps).toBeGreaterThan(30);
    expect(passedS6a).toBe(true);
    expect(wallSteps).toBe(0);
  });

  it('keeps damTunnelWest and damTunnelEast split pace within 0.4 s and resets cleanly mid-branch', () => {
    const split = route.legalSplits[0];
    const runSplit = (useBranch: boolean) => {
      const physics = new PhysicsWorld(route);
      worlds.push(physics);
      const phys = new CarPhysics(route, physics, DEFAULT_CAR.stats);
      phys.placeAt(split.mainStartS - 40, 0);
      for (let i = 0; i < 80; i++) {
        phys.drive({ steer: 0, throttle: 1, brake: 0, handbrake: false, nitro: false }, DT);
        physics.step(DT);
        phys.afterStep(0, 0, 0, DT);
      }
      const sec = createSection();
      let t = 0;
      let hitBranch = false;
      let wallSteps = 0;
      while (phys.s < split.mainEndS + 25 && t < 15) {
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
        const midS = 0.5 * (split.mainStartS + split.mainEndS);
        phys.placeAt(midS, 1.5, split.id);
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
    expect(Math.abs(branchRes.time - mainRes.time)).toBeLessThan(0.4);
  });
});
