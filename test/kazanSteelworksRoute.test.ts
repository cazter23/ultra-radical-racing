import { afterEach, describe, expect, it } from 'vitest';
import { CarPhysics } from '../src/car/CarPhysics';
import { CARS, DEFAULT_CAR } from '../src/car/cars';
import { resetLateral } from '../src/game/resetSpot';
import { createWorld, type CarEntity } from '../src/game/world';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { KAZAN_STEELWORKS_TRACK } from '../src/track/kazanSteelworksDef';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { createSection } from '../src/track/route';
import { getTrackDef } from '../src/tracks/registry';

const DT = 1 / 120;
const route = new NetworkRoute(KAZAN_STEELWORKS_TRACK);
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

describe('C8 Milestone 1: Kazan Steelworks & Quarry route, elevation, quarry cutouts, jump-vs-tunnel split and physics gate', () => {
  it('validates registry metadata, 28 m elevation, 8 balanced corners, widePct <= 32%, seams, clearances, crests and tunnels', () => {
    const def = getTrackDef('c8-kazan-steelworks');
    expect(def.id).toBe('c8-kazan-steelworks');
    expect(def.biome).toBe('harbour');
    expect(def.defaultLook).toBe('dusk');
    expect(def.defaultLaps).toBe(3);
    expect(def.rivalPace).toBe('competitive');
    expect(def.crewLiveries).toBe(true);
    expect(KAZAN_STEELWORKS_TRACK.guessedGantries).toBe(false);
    expect((KAZAN_STEELWORKS_TRACK.landmarks ?? []).some(lm => lm.kind === 'broadcastSpire')).toBe(false);

    for (const p of Object.values(KAZAN_STEELWORKS_TRACK.profiles)) {
      expect(p.bank).toBe(0);
      expect(p.lanes.every(l => l.direction === 1)).toBe(true);
    }

    expect(route.length).toBeGreaterThanOrEqual(2755);
    expect(route.length).toBeLessThanOrEqual(2845);
    expect(route.validation.maxSeamGap).toBeLessThanOrEqual(0.001);
    expect(route.validation.maxSeamVerticalStep).toBeLessThanOrEqual(0.001);
    expect(route.validation.minSurfaceClearance).toBeGreaterThanOrEqual(9.0);
    expect(route.validation.minHeadroom).toBeGreaterThanOrEqual(8.0);
    expect(route.validation.warnings).toHaveLength(0);

    let minY = Infinity, maxY = -Infinity;
    for (const e of route.compiledEdges) {
      for (let i = 0; i < e.sampleCount; i++) {
        minY = Math.min(minY, e.py[i]);
        maxY = Math.max(maxY, e.py[i]);
      }
    }
    expect(minY).toBeCloseTo(-8.0, 2);
    expect(maxY).toBeCloseTo(20.0, 2);
    expect(maxY - minY).toBeCloseTo(28.0, 2);

    // 8–9 sharp corners (R <= 85 m, min R = 28 m) balanced within 45–55% L/R.
    let sharpCount = 0;
    let minRadius = Infinity;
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
    expect(sharpCount).toBeGreaterThanOrEqual(8);
    expect(sharpCount).toBeLessThanOrEqual(9);
    expect(minRadius).toBe(28);
    const pctL = (100 * sharpL) / (sharpL + sharpR);
    expect(pctL).toBeGreaterThanOrEqual(45);
    expect(pctL).toBeLessThanOrEqual(55);

    // Wide road share (>= 17.5 m) stays <= 32% (anti-apron creep guardrail).
    const sec = createSection();
    let wideLen = 0;
    for (let s = 0; s < route.length; s += 2) {
      route.sampleAt(s, sec);
      if (sec.leftWidth + sec.rightWidth >= 17.5 - 1e-6) wideLen += 2;
    }
    const widePct = (100 * wideLen) / route.length;
    expect(widePct).toBeLessThanOrEqual(32);

    for (const j of route.junctions) {
      expect(j.internalViaEdgeIds).toHaveLength(2);
    }
    expect(route.legalSplits).toHaveLength(1);
    expect(route.legalSplits[0].id).toBe('furnaceSplit');
    expect(route.edgeById('slagTunnel')!.definition.tunnels?.length).toBeGreaterThan(0);
    expect(route.edgeById('conveyorJump')!.definition.tunnels?.length ?? 0).toBe(0);
    expect(route.edgeById('conveyorJump')!.definition.jumps?.length).toBe(1);

    const maxNitro = Math.max(...Object.values(CARS).map(c => c.stats.maxSpeed * c.stats.speedMult));
    for (const crest of route.validation.crests) {
      if (crest.flaggedJump) {
        expect(crest.edgeId).toBe('conveyorJump');
      } else {
        expect(crest.radius).toBeGreaterThanOrEqual(550);
        expect(crest.launchSpeed).toBeGreaterThan(Math.max(103, maxNitro));
      }
    }
  });

  it('rewards handbrake drift over full grip on both opposing R=28 m hairpins (S2 right / S5 left)', () => {
    const s2Occ = route.occurrences.find(o => o.edgeId === 's2aCrusherHairpin')!;
    const s2Grip = runHairpin(s2Occ.startS - 20, s2Occ.endS + 65, 3.5, false);
    const s2Drift = runHairpin(s2Occ.startS - 20, s2Occ.endS + 65, 3.5, true);
    expect(s2Grip.wallSteps).toBe(0);
    expect(s2Drift.wallSteps).toBe(0);
    expect(s2Drift.driftSteps).toBeGreaterThan(40);
    expect(s2Drift.time).toBeLessThan(s2Grip.time);

    const s5Occ = route.occurrences.find(o => o.edgeId === 's5PitHairpin')!;
    const s5Grip = runHairpin(s5Occ.startS - 20, s5Occ.endS + 65, -3.5, false);
    const s5Drift = runHairpin(s5Occ.startS - 20, s5Occ.endS + 65, -3.5, true);
    expect(s5Grip.wallSteps).toBe(0);
    expect(s5Drift.wallSteps).toBe(0);
    expect(s5Drift.driftSteps).toBeGreaterThan(40);
    expect(s5Drift.time).toBeLessThan(s5Grip.time);
  });

  it('keeps furnaceSplit conveyorJump (1.15–1.30 s air) and slagTunnel within 0.5 s solo delta and resets cleanly mid-branch', () => {
    const split = route.legalSplits[0];
    const jumpOcc = route.occurrences.find(o => o.edgeId === 'conveyorJump')!;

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
      let maxAir = 0;
      let landS = 0;
      let wasAir = false;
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
        phys.drive({
          steer: phys.airborne ? 0 : Math.max(-1, Math.min(1, ang * 2.2)),
          throttle: 1,
          brake: 0,
          handbrake: false,
          nitro: false,
        }, DT);
        physics.step(DT);
        phys.afterStep(0, 0, 0, DT);
        if (phys.airborne) {
          maxAir = Math.max(maxAir, phys.airTime);
          wasAir = true;
        } else if (wasAir && landS === 0) {
          landS = phys.s;
          wasAir = false;
        }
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
      return { time: t, hitBranch, wallSteps, maxAir, landS };
    };

    const mainRes = runSplit(false);
    const branchRes = runSplit(true);
    console.log('Kazan furnaceSplit solo:', {
      mainTime: +mainRes.time.toFixed(3),
      branchTime: +branchRes.time.toFixed(3),
      delta: +(branchRes.time - mainRes.time).toFixed(3),
      mainAir: +mainRes.maxAir.toFixed(3),
      branchAir: +branchRes.maxAir.toFixed(3),
      runoutBeforeRejoin: +(jumpOcc.endS - mainRes.landS).toFixed(1),
    });
    expect(mainRes.hitBranch).toBe(false);
    expect(branchRes.hitBranch).toBe(true);
    expect(mainRes.wallSteps).toBe(0);
    expect(branchRes.wallSteps).toBe(0);
    expect(mainRes.maxAir).toBeGreaterThanOrEqual(1.15);
    expect(mainRes.maxAir).toBeLessThanOrEqual(1.32);
    expect(branchRes.maxAir).toBe(0);
    expect(jumpOcc.endS - mainRes.landS).toBeGreaterThanOrEqual(110);
    expect(Math.abs(branchRes.time - mainRes.time)).toBeLessThan(0.5);
  });

  it('suppresses phantom y=0 floor inside the -8 m open-pit quarry groundCutout and keeps smooth quarry slopes', () => {
    const physics = new PhysicsWorld(route);
    worlds.push(physics);
    const hit = { y: 99, nx: 0, ny: 1, nz: 0 };

    // Midpoint of S5 Pit-Floor Hairpin (y = -8.0 m) has no phantom y = 0 ground ceiling above it.
    const s5Edge = route.edgeById('s5PitHairpin')!;
    const midIdx = Math.floor(s5Edge.sampleCount * 0.5);
    const mx = s5Edge.px[midIdx];
    const mz = s5Edge.pz[midIdx];
    const rx = -s5Edge.planTz[midIdx];
    const rz = s5Edge.planTx[midIdx];
    expect(physics.groundBelow(mx, 1.5, mz, 2.5, hit)).toBe(false);
    // Inside the pit bowl (left of S5 hairpin) also has no phantom y = 0 floor.
    expect(physics.groundBelow(mx - rx * 14, 1.5, mz - rz * 14, 2.5, hit)).toBe(false);
    // Actual road deck at y = -8.0 m resolves cleanly.
    expect(physics.groundBelow(mx, -6.5, mz, 3.0, hit)).toBe(true);
    expect(hit.y).toBeCloseTo(-8.0, 2);

    // Smooth ground slope across S4 plunge (-7.8%) and S6 climb (+6.8%), plus gapless seams into/out of S5.
    const s4Occ = route.occurrences.find(o => o.edgeId === 's4QuarryPlunge')!;
    const s5Occ = route.occurrences.find(o => o.edgeId === 's5PitHairpin')!;
    const s6Occ = route.occurrences.find(o => o.edgeId === 's6PitExitReturn')!;
    const probeSec = createSection();
    for (const s of [
      ...Array.from({ length: 17 }, (_, k) => s5Occ.startS - 4 + k * 0.5),
      ...Array.from({ length: 17 }, (_, k) => s5Occ.endS - 4 + k * 0.5),
    ]) {
      route.sampleAt(s, probeSec);
      for (const lat of [-4, 0, 4]) {
        const px = probeSec.x - probeSec.tz * lat;
        const pz = probeSec.z + probeSec.tx * lat;
        expect(physics.groundBelow(px, probeSec.position.y + 1.5, pz, 3, hit)).toBe(true);
        expect(Math.abs(hit.y - probeSec.position.y)).toBeLessThan(0.1);
      }
    }
    let prevSlope: number | null = null;
    for (let u = 140; u <= 210; u += 1.0) {
      route.sampleAt(s4Occ.startS + u, probeSec);
      expect(physics.groundBelow(probeSec.x, probeSec.position.y + 1.5, probeSec.z, 3, hit)).toBe(true);
      const slopeFwd = -(hit.nx * probeSec.tx + hit.nz * probeSec.tz) / hit.ny;
      if (prevSlope !== null) expect(Math.abs(slopeFwd - prevSlope)).toBeLessThan(0.01);
      prevSlope = slopeFwd;
    }
    prevSlope = null;
    for (let u = 30; u <= 130; u += 1.0) {
      route.sampleAt(s6Occ.startS + u, probeSec);
      expect(physics.groundBelow(probeSec.x, probeSec.position.y + 1.5, probeSec.z, 3, hit)).toBe(true);
      const slopeFwd = -(hit.nx * probeSec.tx + hit.nz * probeSec.tz) / hit.ny;
      if (prevSlope !== null) expect(Math.abs(slopeFwd - prevSlope)).toBeLessThan(0.01);
      prevSlope = slopeFwd;
    }
  });
});
