import { afterEach, describe, expect, it } from 'vitest';
import { CarPhysics } from '../src/car/CarPhysics';
import { CARS, DEFAULT_CAR } from '../src/car/cars';
import { resetLateral } from '../src/game/resetSpot';
import { createWorld, type CarEntity } from '../src/game/world';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { createSection } from '../src/track/route';
import { YOTSUBA_METRO_TRACK } from '../src/track/yotsubaMetroDef';
import { getTrackDef } from '../src/tracks/registry';

const DT = 1 / 120;
const route = new NetworkRoute(YOTSUBA_METRO_TRACK);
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

describe('C5 Milestone 1: Yotsuba Metro Circuit route, stacked split and physics gate', () => {
  it('validates registry metadata, -6..+8 m elevation, 10 balanced corners, seams, clearances, stacked headroom and crests', () => {
    const def = getTrackDef('c5-yotsuba-metro');
    expect(def.selectable).toBe(true);
    expect(def.biome).toBe('neoTokyo');
    expect(def.defaultLook).toBe('goldenHour');
    expect(def.defaultLaps).toBe(4);
    expect(def.rivalPace).toBe('competitive');
    expect(def.crewLiveries).toBe(true);
    expect(YOTSUBA_METRO_TRACK.guessedGantries).toBe(false);

    for (const p of Object.values(YOTSUBA_METRO_TRACK.profiles)) {
      expect(p.bank).toBe(0);
      expect(p.lanes.every(l => l.direction === 1)).toBe(true);
    }

    expect(route.length).toBeGreaterThanOrEqual(2210);
    expect(route.length).toBeLessThanOrEqual(2290);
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
    expect(minY).toBeCloseTo(-6.0, 1);
    expect(maxY).toBeCloseTo(8.0, 1);

    // 10 sharp corners (R <= 85 m) balanced within 45–55% L/R.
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
    expect(sharpCount).toBe(10);
    const pctL = (100 * sharpL) / (sharpL + sharpR);
    expect(pctL).toBeGreaterThanOrEqual(45);
    expect(pctL).toBeLessThanOrEqual(55);

    for (const j of route.junctions) {
      expect(j.internalViaEdgeIds).toHaveLength(2);
    }
    expect(route.legalSplits).toHaveLength(1);

    // Verify >= 7.5 m headroom where trenchLower and arcadeUpper footprints overlap in XZ.
    const trenchEdge = route.edgeById('trenchLower')!;
    const arcadeEdge = route.edgeById('arcadeUpper')!;
    let overlapPairs = 0;
    let minStackedHeadroom = Infinity;
    for (let i = 0; i < trenchEdge.sampleCount; i++) {
      if (trenchEdge.sampleU[i] < 12 || trenchEdge.sampleU[i] > trenchEdge.length - 12) continue;
      for (let j = 0; j < arcadeEdge.sampleCount; j++) {
        if (arcadeEdge.sampleU[j] < 12 || arcadeEdge.sampleU[j] > arcadeEdge.length - 12) continue;
        if (Math.hypot(trenchEdge.px[i] - arcadeEdge.px[j], trenchEdge.pz[i] - arcadeEdge.pz[j]) <= 12.6) {
          overlapPairs++;
          minStackedHeadroom = Math.min(minStackedHeadroom, arcadeEdge.py[j] - trenchEdge.py[i] - arcadeEdge.slabThickness);
        }
      }
    }
    expect(overlapPairs).toBeGreaterThan(20);
    expect(minStackedHeadroom).toBeGreaterThanOrEqual(7.5);

    const maxNitro = Math.max(...Object.values(CARS).map(c => c.stats.maxSpeed * c.stats.speedMult));
    for (const crest of route.validation.crests) {
      if (crest.flaggedJump) {
        expect(crest.edgeId).toBe('s4OverpassJump');
      } else {
        expect(crest.radius).toBeGreaterThanOrEqual(550);
        expect(crest.launchSpeed).toBeGreaterThan(Math.max(103, maxNitro));
      }
    }
  });

  it('disambiguates stacked split projection without cross-level snapping and resets cleanly on both legs', () => {
    const split = route.legalSplits[0];
    const trenchOcc = route.occurrences.find(o => o.edgeId === 'trenchLower')!;
    const sec = createSection();

    // Sequential projection along trenchLower (-6.0 m) never snaps onto arcadeUpper.
    let prevMain = route.project(0, 0, -100)!;
    for (let s = trenchOcc.startS - 20; s <= trenchOcc.endS + 20; s += 5) {
      route.sampleAt(s, sec);
      const p = route.project(sec.x, sec.position.y, sec.z, prevMain.hint)!;
      expect(route.legalSplitIdForHint(p.hint)).toBeUndefined();
      expect(Math.abs(p.surfaceY - sec.position.y)).toBeLessThan(0.05);
      expect(p.s).toBeGreaterThanOrEqual(prevMain.s - 1e-6);
      prevMain = p;
    }

    // Sequential projection along arcadeUpper (+4.5 m) stays locked to yotsubaMetroSplit.
    let prevBranch = route.project(0, 0, -100)!;
    for (let u = 60; u <= split.branchLength - 60; u += 5) {
      route.sampleBranchAt(split.id, u, sec);
      const p = route.project(sec.x, sec.position.y, sec.z, prevBranch.hint)!;
      expect(route.legalSplitIdForHint(p.hint)).toBe(split.id);
      expect(Math.abs(p.surfaceY - sec.position.y)).toBeLessThan(0.05);
      expect(p.s).toBeGreaterThanOrEqual(prevBranch.s - 1e-6);
      prevBranch = p;
    }

    // Find closest XZ crossing between trenchLower and arcadeUpper and verify unhinted/cross-hinted resets.
    const trenchEdge = route.edgeById('trenchLower')!;
    const arcadeEdge = route.edgeById('arcadeUpper')!;
    let bestD = Infinity, bestI = 0, bestJ = 0;
    for (let i = 0; i < trenchEdge.sampleCount; i++) {
      for (let j = 0; j < arcadeEdge.sampleCount; j++) {
        const d = Math.hypot(trenchEdge.px[i] - arcadeEdge.px[j], trenchEdge.pz[i] - arcadeEdge.pz[j]);
        if (d < bestD) { bestD = d; bestI = i; bestJ = j; }
      }
    }
    expect(bestD).toBeLessThan(2.0);
    const tx = trenchEdge.px[bestI], ty = trenchEdge.py[bestI], tz = trenchEdge.pz[bestI];
    const ax = arcadeEdge.px[bestJ], ay = arcadeEdge.py[bestJ], az = arcadeEdge.pz[bestJ];
    expect(ty).toBeLessThan(-5.0);
    expect(ay).toBeGreaterThan(4.0);

    const projTrench = route.project(tx, ty, tz)!;
    const projArcade = route.project(ax, ay, az)!;
    expect(route.legalSplitIdForHint(projTrench.hint)).toBeUndefined();
    expect(projTrench.surfaceY).toBeCloseTo(ty, 1);
    expect(route.legalSplitIdForHint(projArcade.hint)).toBe(split.id);
    expect(projArcade.surfaceY).toBeCloseTo(ay, 1);

    // Cross-level stale hints resolve back to the car's actual level:
    expect(route.legalSplitIdForHint(route.project(tx, ty, tz, projArcade.hint)!.hint)).toBeUndefined();
    expect(route.legalSplitIdForHint(route.project(ax, ay, az, projTrench.hint)!.hint)).toBe(split.id);

    // Mid-split resets via placeAt + resetLateral stay on the active level:
    const physics = new PhysicsWorld(route);
    worlds.push(physics);
    const phys = new CarPhysics(route, physics, DEFAULT_CAR.stats);
    const car: CarEntity = { role: 'player', phys, driver: null };
    const world = createWorld(route, [car]);
    const midS = 0.5 * (split.mainStartS + split.mainEndS);

    phys.placeAt(midS, 1.5, split.id);
    expect(route.legalSplitIdForHint(phys.routeProjection.hint)).toBe(split.id);
    expect(phys.y).toBeGreaterThan(3.5);
    const latBranch = resetLateral(world, phys, phys.s);
    phys.placeAt(phys.s, latBranch, route.legalSplitIdForHint(phys.routeProjection.hint));
    expect(route.legalSplitIdForHint(phys.routeProjection.hint)).toBe(split.id);
    expect(phys.y).toBeGreaterThan(3.5);

    phys.placeAt(midS, -1.5);
    expect(route.legalSplitIdForHint(phys.routeProjection.hint)).toBeUndefined();
    expect(phys.y).toBeLessThan(-5.0);
    const latMain = resetLateral(world, phys, phys.s);
    phys.placeAt(phys.s, latMain, route.legalSplitIdForHint(phys.routeProjection.hint));
    expect(route.legalSplitIdForHint(phys.routeProjection.hint)).toBeUndefined();
    expect(phys.y).toBeLessThan(-5.0);
  });

  it('keeps trenchLower and arcadeUpper split pace within 0.5 s without wall hits', () => {
    const split = route.legalSplits[0];
    const runSplit = (useBranch: boolean) => {
      const physics = new PhysicsWorld(route);
      worlds.push(physics);
      const phys = new CarPhysics(route, physics, DEFAULT_CAR.stats);
      phys.placeAt(split.mainStartS - 45, 0);
      for (let i = 0; i < 80; i++) {
        phys.drive({ steer: 0, throttle: 1, brake: 0, handbrake: false, nitro: false }, DT);
        physics.step(DT);
        phys.afterStep(0, 0, 0, DT);
      }
      const sec = createSection();
      let t = 0;
      let hitBranch = false;
      let wallSteps = 0;
      let minY = Infinity;
      let maxY = -Infinity;
      let maxSurfaceErr = 0;
      while (phys.s < split.mainEndS + 25 && t < 16) {
        const ws = route.wrapS(phys.s + 16 + phys.fwdSpeed * 0.35);
        if (useBranch && ws >= split.mainStartS && ws <= split.mainEndS) {
          route.sampleBranchAtCanonicalS(split.id, ws, sec);
        } else {
          route.sampleAt(ws, sec);
        }
        const dx = sec.x - phys.x, dz = sec.z - phys.z;
        const fx = Math.sin(phys.heading), fz = Math.cos(phys.heading);
        const ang = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
        const needBrake = phys.fwdSpeed > 44 && Math.abs(ang) > 0.22;
        phys.drive({
          steer: Math.max(-1, Math.min(1, ang * 2.2)),
          throttle: needBrake ? 0 : 1,
          brake: needBrake ? 0.65 : 0,
          handbrake: false,
          nitro: false,
        }, DT);
        physics.step(DT);
        phys.afterStep(0, 0, 0, DT);
        minY = Math.min(minY, phys.y);
        maxY = Math.max(maxY, phys.y);
        if (phys.grounded) {
          maxSurfaceErr = Math.max(maxSurfaceErr, Math.abs(phys.y - phys.routeProjection.surfaceY));
        }
        if (route.legalSplitIdForHint(phys.routeProjection.hint) === split.id) hitBranch = true;
        if (physics.wallContact(phys.collider)) wallSteps++;
        t += DT;
      }
      return { time: t, hitBranch, wallSteps, minY, maxY, maxSurfaceErr };
    };

    const mainRes = runSplit(false);
    const branchRes = runSplit(true);
    expect(mainRes.hitBranch).toBe(false);
    expect(branchRes.hitBranch).toBe(true);
    expect(mainRes.wallSteps).toBe(0);
    expect(branchRes.wallSteps).toBe(0);
    expect(mainRes.minY).toBeLessThanOrEqual(-5.8);
    expect(branchRes.maxY).toBeGreaterThanOrEqual(4.3);
    expect(mainRes.maxSurfaceErr).toBeLessThan(0.15);
    expect(branchRes.maxSurfaceErr).toBeLessThan(0.15);
    expect(Math.abs(branchRes.time - mainRes.time)).toBeLessThan(0.5);

    // No phantom y=0 floor over trenchLower or the open cutting in groundCutouts.
    const trenchEdge = route.edgeById('trenchLower')!;
    const midIdx = Math.floor(trenchEdge.sampleCount * 0.5);
    const mx = trenchEdge.px[midIdx];
    const mz = trenchEdge.pz[midIdx];
    const rx = -trenchEdge.planTz[midIdx];
    const rz = trenchEdge.planTx[midIdx];
    const physics = new PhysicsWorld(route);
    worlds.push(physics);
    const hit = { y: 99, nx: 0, ny: 1, nz: 0 };
    expect(physics.groundBelow(mx, 1.5, mz, 2.5, hit)).toBe(false);
    expect(physics.groundBelow(mx + rx * 9, 1.5, mz + rz * 9, 2.5, hit)).toBe(false);

    // Smooth off-center ground slope along trenchLower (no curved-ramp quad sawtooth) & gapless seam transitions.
    const trenchOcc = route.occurrences.find(o => o.edgeId === 'trenchLower')!;
    const probeSec = createSection();
    let prevSlope: number | null = null;
    for (let u = 48; u <= 56; u += 0.4) {
      route.sampleAt(trenchOcc.startS + u, probeSec);
      const px = probeSec.x - probeSec.tz * -1.7;
      const pz = probeSec.z + probeSec.tx * -1.7;
      expect(physics.groundBelow(px, probeSec.position.y + 1.5, pz, 3, hit)).toBe(true);
      const slopeFwd = -(hit.nx * probeSec.tx + hit.nz * probeSec.tz) / hit.ny;
      if (prevSlope !== null) expect(Math.abs(slopeFwd - prevSlope)).toBeLessThan(0.005);
      prevSlope = slopeFwd;
    }
    for (const u of [...Array.from({ length: 17 }, (_, k) => k * 0.5), ...Array.from({ length: 17 }, (_, k) => trenchEdge.length - 8 + k * 0.5)]) {
      route.sampleAt(trenchOcc.startS + u, probeSec);
      for (const lat of [-4, 0, 4]) {
        const px = probeSec.x - probeSec.tz * lat;
        const pz = probeSec.z + probeSec.tx * lat;
        expect(physics.groundBelow(px, probeSec.position.y + 1.5, pz, 3, hit)).toBe(true);
      }
    }
  });

  it('rewards handbrake drift over full grip on S3 Central Station Hairpin (R=26 m, 170° L)', () => {
    const s3Occ = route.occurrences.find(o => o.edgeId === 's3StationHairpin')!;
    const grip = runHairpin(s3Occ.startS - 30, s3Occ.endS + 45, -3.5, false);
    const drift = runHairpin(s3Occ.startS - 30, s3Occ.endS + 45, -3.5, true);
    expect(grip.wallSteps).toBe(0);
    expect(drift.wallSteps).toBe(0);
    expect(drift.driftSteps).toBeGreaterThan(40);
    expect(drift.time).toBeLessThan(grip.time);
  });

  it('launches >= 1.0 s off s4OverpassJump and brakes cleanly into S5 Plaza Chicane without wall hits', () => {
    const s4Occ = route.occurrences.find(o => o.edgeId === 's4OverpassJump')!;
    const s5Occ = route.occurrences.find(o => o.edgeId === 's5PlazaChicane')!;
    const physics = new PhysicsWorld(route);
    worlds.push(physics);
    const phys = new CarPhysics(route, physics, CARS['solstice-lm'].stats);
    phys.placeAt(s4Occ.startS + 30, 0);
    const sec = createSection();
    let maxAir = 0;
    let brakeSteps = 0;
    let wallSteps = 0;
    let passedS5 = false;
    for (let i = 0; i < 20 / DT; i++) {
      const s = phys.s;
      if (s > s5Occ.startS + 80) { passedS5 = true; break; }
      route.sampleAt(s + 14 + phys.fwdSpeed * 0.35, sec);
      const insideLat = s > s4Occ.endS - 35 ? 4.5 : 0;
      const tx = sec.x - sec.tz * insideLat;
      const tz = sec.z + sec.tx * insideLat;
      const dx = tx - phys.x, dz = tz - phys.z;
      const fx = Math.sin(phys.heading), fz = Math.cos(phys.heading);
      const ang = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
      const onApproach = s >= s4Occ.startS + 80 && s < s4Occ.startS + 260;
      const inBrakingZone = phys.grounded && s >= s4Occ.startS + 420 && s < s5Occ.startS + 50;
      const needSlow = inBrakingZone && phys.fwdSpeed > 34;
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
      if (physics.wallContact(phys.collider)) wallSteps++;
    }
    expect(maxAir).toBeGreaterThanOrEqual(1.0);
    expect(brakeSteps).toBeGreaterThan(20);
    expect(passedS5).toBe(true);
    expect(wallSteps).toBe(0);
  });
});
