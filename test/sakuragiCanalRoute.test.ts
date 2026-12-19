import { afterEach, describe, expect, it } from 'vitest';
import { CarPhysics } from '../src/car/CarPhysics';
import { CARS, DEFAULT_CAR } from '../src/car/cars';
import { resetLateral } from '../src/game/resetSpot';
import { createWorld, type CarEntity } from '../src/game/world';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { createSection } from '../src/track/route';
import { SAKURAGI_CANAL_TRACK } from '../src/track/sakuragiCanalDef';
import { getTrackDef } from '../src/tracks/registry';

const DT = 1 / 120;
const route = new NetworkRoute(SAKURAGI_CANAL_TRACK);
const worlds: PhysicsWorld[] = [];
afterEach(() => {
  while (worlds.length) worlds.pop()!.free();
});

function measureCrossingHeadroom(lowerId: string, upperId: string) {
  const lower = route.edgeById(lowerId)!;
  const upper = route.edgeById(upperId)!;
  let overlapPairs = 0;
  let minHeadroom = Infinity;
  let bestD = Infinity, bestI = 0, bestJ = 0;
  for (let i = 0; i < lower.sampleCount; i++) {
    if (lower.sampleU[i] < 12 || lower.sampleU[i] > lower.length - 12) continue;
    for (let j = 0; j < upper.sampleCount; j++) {
      if (upper.sampleU[j] < 12 || upper.sampleU[j] > upper.length - 12) continue;
      const d = Math.hypot(lower.px[i] - upper.px[j], lower.pz[i] - upper.pz[j]);
      if (d < bestD) { bestD = d; bestI = i; bestJ = j; }
      if (d <= 12.6) {
        overlapPairs++;
        minHeadroom = Math.min(minHeadroom, upper.py[j] - lower.py[i] - upper.slabThickness);
      }
    }
  }
  return { lower, upper, overlapPairs, minHeadroom, bestD, bestI, bestJ };
}

function runSplitSolo(splitIndex: number, useBranch: boolean) {
  const split = route.legalSplits[splitIndex];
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
  while (phys.s < split.mainEndS + 25 && t < 18) {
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
}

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

describe('C7 Milestone 1: Sakuragi Old Town & Canal route, dual splits, blockedArms and physics gate', () => {
  it('validates registry metadata, -4.5..+9 m elevation, 8–9 balanced corners, widePct <= 28%, >= 6 blockedArms, seams, headroom and crests', () => {
    const def = getTrackDef('c7-sakuragi-canal');
    expect(def.biome).toBe('neoTokyo');
    expect(def.defaultLook).toBe('daylight');
    expect(def.defaultLaps).toBe(3);
    expect(def.rivalPace).toBe('competitive');
    expect(def.crewLiveries).toBe(true);
    expect(SAKURAGI_CANAL_TRACK.guessedGantries).toBe(false);

    for (const p of Object.values(SAKURAGI_CANAL_TRACK.profiles)) {
      expect(p.bank).toBe(0);
      expect(p.lanes.every(l => l.direction === 1)).toBe(true);
    }

    expect(route.length).toBeGreaterThanOrEqual(2510);
    expect(route.length).toBeLessThanOrEqual(2590);
    expect(route.validation.maxSeamGap).toBeLessThan(1e-6);
    expect(route.validation.maxSeamVerticalStep).toBeLessThan(1e-6);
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
    expect(minY).toBeCloseTo(-4.5, 1);
    expect(maxY).toBeCloseTo(9.0, 1);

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
    expect(sharpCount).toBeGreaterThanOrEqual(8);
    expect(sharpCount).toBeLessThanOrEqual(9);
    const pctL = (100 * sharpL) / (sharpL + sharpR);
    expect(pctL).toBeGreaterThanOrEqual(45);
    expect(pctL).toBeLessThanOrEqual(55);

    const sec = createSection();
    let wideLen = 0;
    for (let s = 0; s < route.length; s += 2) {
      route.sampleAt(s, sec);
      if (sec.leftWidth + sec.rightWidth >= 17.5 - 1e-6) wideLen += 2;
    }
    expect((100 * wideLen) / route.length).toBeLessThanOrEqual(28);

    const blockedArms = route.junctions.flatMap(j => j.blockedArms);
    expect(blockedArms.length).toBeGreaterThanOrEqual(6);
    for (const j of route.junctions) {
      const expectedVia = j.id.includes('SPLIT') || j.id.includes('REJOIN') ? 2 : 1;
      expect(j.internalViaEdgeIds).toHaveLength(expectedVia);
    }

    expect(route.legalSplits.map(s => s.id)).toEqual(['marketSplit', 'canalSplit']);

    const s4 = measureCrossingHeadroom('canalUnderpass', 'canalOverpass');
    expect(s4.overlapPairs).toBeGreaterThan(20);
    expect(s4.minHeadroom).toBeGreaterThanOrEqual(7.0);

    const s5s6 = measureCrossingHeadroom('s6CanalReturn', 's5DrawbridgeJump');
    expect(s5s6.overlapPairs).toBeGreaterThan(20);
    expect(s5s6.minHeadroom).toBeGreaterThanOrEqual(7.0);

    const maxNitro = Math.max(...Object.values(CARS).map(c => c.stats.maxSpeed * c.stats.speedMult));
    for (const crest of route.validation.crests) {
      if (crest.flaggedJump) {
        expect(crest.edgeId).toBe('s5DrawbridgeJump');
      } else {
        expect(crest.radius).toBeGreaterThanOrEqual(550);
        expect(crest.launchSpeed).toBeGreaterThan(Math.max(103, maxNitro));
      }
    }
  });

  it('disambiguates both marketSplit and 3D canalSplit projection and resets cleanly on all 4 legs', () => {
    const physics = new PhysicsWorld(route);
    worlds.push(physics);
    const phys = new CarPhysics(route, physics, DEFAULT_CAR.stats);
    const car: CarEntity = { role: 'player', phys, driver: null };
    const world = createWorld(route, [car]);
    const sec = createSection();

    for (const split of route.legalSplits) {
      // Sequential projection along main leg stays off branch.
      let prevMain = route.project(0, 0, -100)!;
      for (let s = split.mainStartS - 20; s <= split.mainEndS + 20; s += 5) {
        route.sampleAt(s, sec);
        const p = route.project(sec.x, sec.position.y, sec.z, prevMain.hint)!;
        expect(route.legalSplitIdForHint(p.hint)).toBeUndefined();
        expect(Math.abs(p.surfaceY - sec.position.y)).toBeLessThan(0.05);
        prevMain = p;
      }

      // Sequential projection along branch leg stays locked to split.id.
      let prevBranch = route.project(0, 0, -100)!;
      for (let u = 60; u <= split.branchLength - 60; u += 5) {
        route.sampleBranchAt(split.id, u, sec);
        const p = route.project(sec.x, sec.position.y, sec.z, prevBranch.hint)!;
        expect(route.legalSplitIdForHint(p.hint)).toBe(split.id);
        expect(Math.abs(p.surfaceY - sec.position.y)).toBeLessThan(0.05);
        prevBranch = p;
      }

      // Mid-split resets via placeAt + resetLateral stay on the active leg for both main and branch.
      const midS = 0.5 * (split.mainStartS + split.mainEndS);
      phys.placeAt(midS, 1.5, split.id);
      expect(route.legalSplitIdForHint(phys.routeProjection.hint)).toBe(split.id);
      const latBranch = resetLateral(world, phys, phys.s);
      phys.placeAt(phys.s, latBranch, route.legalSplitIdForHint(phys.routeProjection.hint));
      expect(route.legalSplitIdForHint(phys.routeProjection.hint)).toBe(split.id);

      phys.placeAt(midS, -1.5);
      expect(route.legalSplitIdForHint(phys.routeProjection.hint)).toBeUndefined();
      const latMain = resetLateral(world, phys, phys.s);
      phys.placeAt(phys.s, latMain, route.legalSplitIdForHint(phys.routeProjection.hint));
      expect(route.legalSplitIdForHint(phys.routeProjection.hint)).toBeUndefined();
    }

    // Cross-level stale hints on 3D canalSplit resolve back to the car's actual level.
    const s4 = measureCrossingHeadroom('canalUnderpass', 'canalOverpass');
    expect(s4.bestD).toBeLessThan(2.0);
    const ux = s4.lower.px[s4.bestI], uy = s4.lower.py[s4.bestI], uz = s4.lower.pz[s4.bestI];
    const ox = s4.upper.px[s4.bestJ], oy = s4.upper.py[s4.bestJ], oz = s4.upper.pz[s4.bestJ];
    expect(uy).toBeLessThan(-3.5);
    expect(oy).toBeGreaterThan(7.5);
    const projUnder = route.project(ux, uy, uz)!;
    const projOver = route.project(ox, oy, oz)!;
    expect(route.legalSplitIdForHint(projUnder.hint)).toBeUndefined();
    expect(projUnder.surfaceY).toBeCloseTo(uy, 1);
    expect(route.legalSplitIdForHint(projOver.hint)).toBe('canalSplit');
    expect(projOver.surfaceY).toBeCloseTo(oy, 1);
    expect(route.legalSplitIdForHint(route.project(ux, uy, uz, projOver.hint)!.hint)).toBeUndefined();
    expect(route.legalSplitIdForHint(route.project(ox, oy, oz, projUnder.hint)!.hint)).toBe('canalSplit');
  });

  it('keeps BOTH marketSplit and canalSplit solo pace within 0.45 s without wall hits or phantom cutout floor', () => {
    // Split #1: marketSplit (marketArcade vs canalEmbankment)
    const mMain = runSplitSolo(0, false);
    const mBranch = runSplitSolo(0, true);
    expect(mMain.hitBranch).toBe(false);
    expect(mBranch.hitBranch).toBe(true);
    expect(mMain.wallSteps).toBe(0);
    expect(mBranch.wallSteps).toBe(0);
    const mDelta = Math.abs(mBranch.time - mMain.time);
    expect(mDelta, `marketSplit main=${mMain.time.toFixed(3)}s branch=${mBranch.time.toFixed(3)}s delta=${mDelta.toFixed(3)}s`).toBeLessThan(0.45);

    // Split #2: canalSplit (canalUnderpass vs canalOverpass)
    const cMain = runSplitSolo(1, false);
    const cBranch = runSplitSolo(1, true);
    expect(cMain.hitBranch).toBe(false);
    expect(cBranch.hitBranch).toBe(true);
    expect(cMain.wallSteps).toBe(0);
    expect(cBranch.wallSteps).toBe(0);
    expect(cMain.minY).toBeLessThanOrEqual(-4.3);
    expect(cBranch.maxY).toBeGreaterThanOrEqual(8.8);
    expect(cMain.maxSurfaceErr).toBeLessThan(0.15);
    expect(cBranch.maxSurfaceErr).toBeLessThan(0.15);
    const cDelta = Math.abs(cBranch.time - cMain.time);
    expect(cDelta, `canalSplit main=${cMain.time.toFixed(3)}s branch=${cBranch.time.toFixed(3)}s delta=${cDelta.toFixed(3)}s`).toBeLessThan(0.45);

    // No phantom y=0 floor over sunken canalUnderpass or s6CanalReturn cutting.
    const physics = new PhysicsWorld(route);
    worlds.push(physics);
    const hit = { y: 99, nx: 0, ny: 1, nz: 0 };
    const underEdge = route.edgeById('canalUnderpass')!;
    const uMid = Math.floor(underEdge.sampleCount * 0.5);
    expect(physics.groundBelow(underEdge.px[uMid], 1.5, underEdge.pz[uMid], 2.5, hit)).toBe(false);

    const s6Edge = route.edgeById('s6CanalReturn')!;
    let lowestIdx = 0;
    for (let i = 1; i < s6Edge.sampleCount; i++) {
      if (s6Edge.py[i] < s6Edge.py[lowestIdx]) lowestIdx = i;
    }
    expect(s6Edge.py[lowestIdx]).toBeLessThan(-3.0);
    expect(physics.groundBelow(s6Edge.px[lowestIdx], 1.5, s6Edge.pz[lowestIdx], 2.5, hit)).toBe(false);
  });

  it('rewards handbrake drift over full grip on S6 Tram Depot Hairpin (R=30 m, 160° L)', () => {
    const s6Occ = route.occurrences.find(o => o.edgeId === 's6DepotHairpin')!;
    const grip = runHairpin(s6Occ.startS - 30, s6Occ.endS + 45, -3.5, false);
    const drift = runHairpin(s6Occ.startS - 30, s6Occ.endS + 45, -3.5, true);
    expect(grip.wallSteps).toBe(0);
    expect(drift.wallSteps).toBe(0);
    expect(drift.driftSteps).toBeGreaterThan(40);
    expect(drift.time).toBeLessThan(grip.time);
  });

  it('launches 1.00–1.15 s off s5DrawbridgeJump and brakes cleanly into S6 Tram Depot Hairpin without wall hits', () => {
    const s5Occ = route.occurrences.find(o => o.edgeId === 's5DrawbridgeJump')!;
    const s6Occ = route.occurrences.find(o => o.edgeId === 's6DepotHairpin')!;
    const physics = new PhysicsWorld(route);
    worlds.push(physics);
    const phys = new CarPhysics(route, physics, DEFAULT_CAR.stats);
    phys.placeAt(s5Occ.startS + 15, 0);
    const sec = createSection();
    let maxAir = 0;
    let brakeSteps = 0;
    let wallSteps = 0;
    let passedS6 = false;
    for (let i = 0; i < 20 / DT; i++) {
      const s = phys.s;
      if (s > s6Occ.startS + 85) { passedS6 = true; break; }
      route.sampleAt(s + 14 + phys.fwdSpeed * 0.35, sec);
      const insideLat = s > s5Occ.endS - 30 ? -5.0 : 0;
      const tx = sec.x - sec.tz * insideLat;
      const tz = sec.z + sec.tx * insideLat;
      const dx = tx - phys.x, dz = tz - phys.z;
      const fx = Math.sin(phys.heading), fz = Math.cos(phys.heading);
      const ang = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
      const onApproach = s >= s5Occ.startS + 20 && s < s5Occ.startS + 200;
      const inBrakingZone = phys.grounded && s >= s5Occ.startS + 300 && s < s6Occ.startS + 60;
      const needSlow = inBrakingZone && phys.fwdSpeed > 32;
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
    expect(maxAir, `S5 jump maxAir=${maxAir.toFixed(3)}s`).toBeGreaterThanOrEqual(1.0);
    expect(maxAir, `S5 jump maxAir=${maxAir.toFixed(3)}s`).toBeLessThanOrEqual(1.15);
    expect(brakeSteps).toBeGreaterThan(20);
    expect(passedS6).toBe(true);
    expect(wallSteps).toBe(0);
  });
});
