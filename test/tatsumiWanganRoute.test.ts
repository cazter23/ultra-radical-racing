import { afterEach, describe, expect, it } from 'vitest';
import { CarPhysics } from '../src/car/CarPhysics';
import { CARS, DEFAULT_CAR } from '../src/car/cars';
import { resetLateral } from '../src/game/resetSpot';
import { createWorld, type CarEntity } from '../src/game/world';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { createSection } from '../src/track/route';
import { TATSUMI_WANGAN_TRACK } from '../src/track/tatsumiWanganDef';
import { getTrackDef } from '../src/tracks/registry';

const DT = 1 / 120;
const route = new NetworkRoute(TATSUMI_WANGAN_TRACK);
const worlds: PhysicsWorld[] = [];
afterEach(() => {
  while (worlds.length) worlds.pop()!.free();
});

describe('C6 Milestone 1: Tatsumi Wangan Loop route, immersed tube, hop and late-lap split gate', () => {
  it('validates registry metadata, -7..+14 m elevation, zero sub-50 m hairpins, balanced corners, widths, seams, clearances and crests', () => {
    const def = getTrackDef('c6-tatsumi-wangan');
    expect(def.biome).toBe('coastal');
    expect(def.defaultLook).toBe('goldenHour');
    expect(def.defaultLaps).toBe(3);
    expect(def.rivalPace).toBe('competitive');
    expect(def.crewLiveries).toBe(true);
    expect(TATSUMI_WANGAN_TRACK.guessedGantries).toBe(false);
    expect((TATSUMI_WANGAN_TRACK.landmarks ?? []).every(l => l.kind !== 'broadcastSpire')).toBe(true);

    for (const p of Object.values(TATSUMI_WANGAN_TRACK.profiles)) {
      expect(p.bank).toBe(0);
      expect(p.lanes.every(l => l.direction === 1)).toBe(true);
    }

    expect(route.length).toBeGreaterThanOrEqual(3100);
    expect(route.length).toBeLessThanOrEqual(3200);
    expect(route.validation.maxSeamGap).toBeLessThan(1e-6);
    expect(route.validation.maxSeamVerticalStep).toBeLessThan(1e-6);
    expect(route.validation.minSurfaceClearance).toBeGreaterThanOrEqual(5.0);
    expect(route.validation.minHeadroom).toBeGreaterThanOrEqual(7.0);
    expect(route.validation.warnings).toHaveLength(0);

    let minY = Infinity, maxY = -Infinity;
    for (const e of route.compiledEdges) {
      for (let i = 0; i < e.sampleCount; i++) {
        minY = Math.min(minY, e.py[i]);
        maxY = Math.max(maxY, e.py[i]);
      }
    }
    expect(minY).toBeCloseTo(-7.0, 1);
    expect(maxY).toBeCloseTo(14.0, 1);

    // 6–7 sharp corners (R <= 85 m), min R = 52 m (zero sub-50 m hairpins), balanced within 45–55% L/R.
    let minRadius = Infinity;
    let sharpCount = 0;
    let sharpL = 0, sharpR = 0;
    for (const occ of route.occurrences) {
      const e = route.edgeById(occ.edgeId)!;
      for (const seg of e.definition.plan) {
        if (seg.kind !== 'arc') continue;
        minRadius = Math.min(minRadius, seg.radius);
        if (seg.radius <= 85) {
          sharpCount++;
          const deg = (Math.abs(seg.sweep) * 180) / Math.PI;
          if (seg.sweep < 0) sharpL += deg; else sharpR += deg;
        }
      }
    }
    expect(minRadius).toBeGreaterThanOrEqual(50);
    expect(sharpCount).toBeGreaterThanOrEqual(6);
    expect(sharpCount).toBeLessThanOrEqual(7);
    const pctL = (100 * sharpL) / (sharpL + sharpR);
    expect(pctL).toBeGreaterThanOrEqual(45);
    expect(pctL).toBeLessThanOrEqual(55);

    // Wide-apron share (>= 17.5 m) must stay <= 18% of lap.
    const sec = createSection();
    let wideLen = 0;
    for (let s = 0; s < route.length; s += 2) {
      route.sampleAt(s, sec);
      if (sec.leftWidth + sec.rightWidth >= 17.5 - 1e-6) wideLen += 2;
    }
    expect((100 * wideLen) / route.length).toBeLessThanOrEqual(18);

    // S2-over-S0 crossing keeps >= 7.0 m headroom (actual 12.5 m).
    const s0Edge = route.edgeById('s0BayStraight')!;
    const s2Edge = route.edgeById('s2BayHop')!;
    let crossPairs = 0;
    let minCrossHeadroom = Infinity;
    for (let i = 0; i < s0Edge.sampleCount; i++) {
      for (let j = 0; j < s2Edge.sampleCount; j++) {
        if (Math.hypot(s0Edge.px[i] - s2Edge.px[j], s0Edge.pz[i] - s2Edge.pz[j]) <= 14.0) {
          crossPairs++;
          minCrossHeadroom = Math.min(minCrossHeadroom, s2Edge.py[j] - s0Edge.py[i] - s2Edge.slabThickness);
        }
      }
    }
    expect(crossPairs).toBeGreaterThan(20);
    expect(minCrossHeadroom).toBeGreaterThanOrEqual(7.0);

    for (const j of route.junctions) {
      expect(j.internalViaEdgeIds).toHaveLength(2);
    }
    expect(route.legalSplits).toHaveLength(1);
    const split = route.legalSplits[0];
    expect(split.id).toBe('wanganFinalSplit');
    expect(split.mainStartS / route.length).toBeGreaterThanOrEqual(0.68);
    expect(route.startS < split.mainStartS || route.startS > split.mainEndS).toBe(true);

    const maxNitro = Math.max(...Object.values(CARS).map(c => c.stats.maxSpeed * c.stats.speedMult));
    for (const crest of route.validation.crests) {
      if (crest.flaggedJump) {
        expect(crest.edgeId).toBe('s2BayHop');
      } else {
        expect(crest.radius).toBeGreaterThanOrEqual(550);
        expect(crest.launchSpeed).toBeGreaterThan(Math.max(103, maxNitro));
      }
    }
  });

  it('projects both late-lap split legs cleanly and keeps mid-split resets on the active leg', () => {
    const split = route.legalSplits[0];
    const tollOcc = route.occurrences.find(o => o.edgeId === 'tollExpress')!;
    const sec = createSection();

    // Sequential projection along tollExpress stays on main.
    let prevMain = route.project(0, 0, -105)!;
    route.sampleAt(tollOcc.startS - 20, sec);
    prevMain = route.project(sec.x, sec.position.y, sec.z)!;
    for (let s = tollOcc.startS - 15; s <= tollOcc.endS + 20; s += 5) {
      route.sampleAt(s, sec);
      const p = route.project(sec.x, sec.position.y, sec.z, prevMain.hint)!;
      expect(route.legalSplitIdForHint(p.hint)).toBeUndefined();
      expect(Math.abs(p.surfaceY - sec.position.y)).toBeLessThan(0.05);
      expect(p.s).toBeGreaterThanOrEqual(prevMain.s - 1e-6);
      prevMain = p;
    }

    // Sequential projection along paBypass stays locked to wanganFinalSplit.
    route.sampleBranchAt(split.id, 60, sec);
    let prevBranch = route.project(sec.x, sec.position.y, sec.z)!;
    for (let u = 65; u <= split.branchLength - 60; u += 5) {
      route.sampleBranchAt(split.id, u, sec);
      const p = route.project(sec.x, sec.position.y, sec.z, prevBranch.hint)!;
      expect(route.legalSplitIdForHint(p.hint)).toBe(split.id);
      expect(Math.abs(p.surfaceY - sec.position.y)).toBeLessThan(0.05);
      expect(p.s).toBeGreaterThanOrEqual(prevBranch.s - 1e-6);
      prevBranch = p;
    }

    // Mid-split resets via placeAt + resetLateral stay on the active leg.
    const physics = new PhysicsWorld(route);
    worlds.push(physics);
    const phys = new CarPhysics(route, physics, DEFAULT_CAR.stats);
    const car: CarEntity = { role: 'player', phys, driver: null };
    const world = createWorld(route, [car]);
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
  });

  it('keeps tollExpress and paBypass late-lap split solo pace within 0.5 s without wall hits', () => {
    const split = route.legalSplits[0];
    const runSplit = (useBranch: boolean) => {
      const physics = new PhysicsWorld(route);
      worlds.push(physics);
      const phys = new CarPhysics(route, physics, DEFAULT_CAR.stats);
      phys.placeAt(split.mainStartS - 55, 0);
      for (let i = 0; i < 80; i++) {
        phys.drive({ steer: 0, throttle: 1, brake: 0, handbrake: false, nitro: false }, DT);
        physics.step(DT);
        phys.afterStep(0, 0, 0, DT);
      }
      const sec = createSection();
      let t = 0;
      let hitBranch = false;
      let wallSteps = 0;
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
        const needBrake = phys.fwdSpeed > 52 && Math.abs(ang) > 0.22;
        phys.drive({
          steer: Math.max(-1, Math.min(1, ang * 2.2)),
          throttle: needBrake ? 0 : 1,
          brake: needBrake ? 0.5 : 0,
          handbrake: false,
          nitro: false,
        }, DT);
        physics.step(DT);
        phys.afterStep(0, 0, 0, DT);
        if (route.legalSplitIdForHint(phys.routeProjection.hint) === split.id) hitBranch = true;
        if (physics.wallContact(phys.collider)) wallSteps++;
        t += DT;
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

  it('keeps s3ImmersedTube groundCutouts free of phantom y=0 floor with smooth ramp slopes and gapless seams', () => {
    const tubeEdge = route.edgeById('s3ImmersedTube')!;
    const tubeOcc = route.occurrences.find(o => o.edgeId === 's3ImmersedTube')!;
    const tunnelLen = (tubeEdge.definition.tunnels ?? []).reduce((a, t) => a + (t.endU - t.startU), 0);
    expect(tunnelLen).toBeGreaterThanOrEqual(270);
    expect(tunnelLen).toBeLessThanOrEqual(330);

    const physics = new PhysicsWorld(route);
    worlds.push(physics);
    const hit = { y: 99, nx: 0, ny: 1, nz: 0 };

    // Midpoint of immersed tube is at y = -7.0 m; probing around y = +1.5 m downward 2.5 m must NOT hit a y=0 plane.
    const midIdx = Math.floor(tubeEdge.sampleCount * 0.5);
    expect(tubeEdge.py[midIdx]).toBeCloseTo(-7.0, 1);
    const mx = tubeEdge.px[midIdx];
    const mz = tubeEdge.pz[midIdx];
    const rx = -tubeEdge.planTz[midIdx];
    const rz = tubeEdge.planTx[midIdx];
    expect(physics.groundBelow(mx, 1.5, mz, 2.5, hit)).toBe(false);
    expect(physics.groundBelow(mx + rx * 6, 1.5, mz + rz * 6, 2.5, hit)).toBe(false);

    // Smooth off-center ground slope on the straight plunge ramp & gapless entry/exit seams.
    const probeSec = createSection();
    let prevSlope: number | null = null;
    for (let u = 45; u <= 65; u += 0.5) {
      route.sampleAt(tubeOcc.startS + u, probeSec);
      const px = probeSec.x - probeSec.tz * -2.2;
      const pz = probeSec.z + probeSec.tx * -2.2;
      expect(physics.groundBelow(px, probeSec.position.y + 1.5, pz, 3, hit)).toBe(true);
      const slopeFwd = -(hit.nx * probeSec.tx + hit.nz * probeSec.tz) / hit.ny;
      if (prevSlope !== null) expect(Math.abs(slopeFwd - prevSlope)).toBeLessThan(0.005);
      prevSlope = slopeFwd;
    }
    for (const u of [...Array.from({ length: 17 }, (_, k) => k * 0.5), ...Array.from({ length: 17 }, (_, k) => tubeEdge.length - 8 + k * 0.5)]) {
      route.sampleAt(tubeOcc.startS + u, probeSec);
      for (const lat of [-4, 0, 4]) {
        const px = probeSec.x - probeSec.tz * lat;
        const pz = probeSec.z + probeSec.tx * lat;
        expect(physics.groundBelow(px, probeSec.position.y + 1.5, pz, 3, hit)).toBe(true);
      }
    }
  });

  it('launches 0.85–1.05 s unboosted off s2BayHop and lands cleanly into the sweeping R=95 m exit without wall hits', () => {
    const s1Occ = route.occurrences.find(o => o.edgeId === 's1RainbowViaduct')!;
    const s2Occ = route.occurrences.find(o => o.edgeId === 's2BayHop')!;
    const s3Occ = route.occurrences.find(o => o.edgeId === 's3ImmersedTube')!;

    const runHop = (carId: keyof typeof CARS, useNitro: boolean) => {
      const physics = new PhysicsWorld(route);
      worlds.push(physics);
      const phys = new CarPhysics(route, physics, CARS[carId].stats);
      phys.placeAt(s1Occ.startS + 260, 0);
      const sec = createSection();
      let maxAir = 0;
      let launchSpeed = 0;
      let wallSteps = 0;
      let passedSweeper = false;
      for (let i = 0; i < 25 / DT; i++) {
        const s = phys.s;
        if (s > s3Occ.startS + 30) { passedSweeper = true; break; }
        route.sampleAt(s + 16 + phys.fwdSpeed * 0.35, sec);
        const cAhead = Math.max(Math.abs(route.curvatureAt(s + 20)), Math.abs(route.curvatureAt(s + 50)));
        const targetV = cAhead > 0.005 ? Math.sqrt(36 / cAhead) : 120;
        const dx = sec.x - phys.x, dz = sec.z - phys.z;
        const fx = Math.sin(phys.heading), fz = Math.cos(phys.heading);
        const ang = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
        const onApproach = s >= s1Occ.endS - 180 && s < s2Occ.startS + 55;
        const needBrake = phys.grounded && phys.fwdSpeed > targetV + 2.0;
        phys.drive({
          steer: phys.airborne ? 0 : Math.max(-1, Math.min(1, ang * 2.2)),
          throttle: needBrake ? 0 : 1,
          brake: needBrake ? Math.min(1, (phys.fwdSpeed - targetV) / 10) : 0,
          handbrake: false,
          nitro: useNitro && onApproach,
        }, DT);
        physics.step(DT);
        phys.afterStep(0, 0, 0, DT);
        if (phys.airborne && launchSpeed === 0) launchSpeed = phys.fwdSpeed;
        if (phys.airborne) maxAir = Math.max(maxAir, phys.airTime);
        if (physics.wallContact(phys.collider)) wallSteps++;
      }
      return { maxAir, launchSpeed, wallSteps, passedSweeper };
    };

    const unboosted = runHop('shinkai-rs', false);
    const superUnboosted = runHop('solstice-lm', false);
    const boosted = runHop('solstice-lm', true);
    expect(unboosted.maxAir).toBeGreaterThanOrEqual(0.85);
    expect(unboosted.maxAir).toBeLessThanOrEqual(1.05);
    expect(unboosted.passedSweeper).toBe(true);
    expect(unboosted.wallSteps).toBe(0);

    expect(superUnboosted.maxAir).toBeGreaterThanOrEqual(0.85);
    expect(superUnboosted.maxAir).toBeLessThanOrEqual(1.05);
    expect(superUnboosted.passedSweeper).toBe(true);
    expect(superUnboosted.wallSteps).toBe(0);

    expect(boosted.maxAir).toBeGreaterThanOrEqual(1.0);
    expect(boosted.maxAir).toBeLessThan(2.0);
    expect(boosted.passedSweeper).toBe(true);
    expect(boosted.wallSteps).toBe(0);
  });
});
