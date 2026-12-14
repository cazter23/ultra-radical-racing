import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { SHINKAI_BAY_TRACK } from '../src/track/shinkaiBayDef';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { planNetworkCity } from '../src/render/cityPlan';
import { createNetworkDecor } from '../src/render/networkDecor';
import { createCityBatches } from '../src/render/cityKit';
import { rectPoints } from '../src/render/cityGrid';
import { SHINKAI_TRANSIT, sampleTransit } from '../src/render/transit';
import { emitAkibaRailViaduct } from '../src/render/transitArt';
import { harbourGeometry, boatGeometries, wheelDynamicGeometries, craneTrolleyGeometry } from '../src/render/harbourArt';
import { sampleDronePose } from '../src/render/cityActivity';

describe('F5 elevated transit routes & schedules', () => {
  const routes = Object.values(SHINKAI_TRANSIT);

  it.each(routes)('$def.id: wraps strictly inside covered throats and repeats on restart', route => {
    const { period, def } = route;
    const tWrap = period - def.phaseOffset;
    const endSample = sampleTransit(route, tWrap - 1e-4);
    const startSample = sampleTransit(route, tWrap);

    expect(endSample.carriages.every(c => !c.visible && c.inCover)).toBe(true);
    expect(startSample.carriages.every(c => !c.visible && c.inCover)).toBe(true);

    // Exact phase periodicity and restart determinism
    for (const t of [0, 3.7, 11.4, 21.8, 34.2]) {
      const a = sampleTransit(route, t);
      const b = sampleTransit(route, t + period);
      expect(b.phase).toBe(a.phase);
      expect(b.signal).toBe(a.signal);
      expect(b.centerS).toBeCloseTo(a.centerS, 9);
      expect(b.speed).toBeCloseTo(a.speed, 9);
      expect(b.doorOpen).toBeCloseTo(a.doorOpen, 9);
      expect(b.carriages).toHaveLength(a.carriages.length);
      for (let i = 0; i < a.carriages.length; i++) {
        expect(b.carriages[i].x).toBeCloseTo(a.carriages[i].x, 9);
        expect(b.carriages[i].y).toBeCloseTo(a.carriages[i].y, 9);
        expect(b.carriages[i].z).toBeCloseTo(a.carriages[i].z, 9);
        expect(b.carriages[i].yaw).toBeCloseTo(a.carriages[i].yaw, 9);
        expect(b.carriages[i].visible).toBe(a.carriages[i].visible);
      }
      expect(sampleTransit(route, t)).toEqual(sampleTransit(route, t));
    }
  });

  it.each(routes)('$def.id: travels monotonically between wraps and keeps carriage spacing on bends', route => {
    const { period, def, carriagePitch } = route;
    const tWrap = period - def.phaseOffset;
    let prevS = -Infinity;
    const steps = 180;
    for (let i = 0; i < steps; i++) {
      const t = tWrap + (period * i) / steps;
      const sample = sampleTransit(route, t);
      expect(sample.centerS).toBeGreaterThanOrEqual(prevS - 1e-9);
      prevS = sample.centerS;

      for (let c = 0; c < sample.carriages.length - 1; c++) {
        const a = sample.carriages[c];
        const b = sample.carriages[c + 1];
        const dist = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
        expect(dist).toBeGreaterThan(def.carriageLength);
        expect(dist).toBeLessThanOrEqual(carriagePitch + 0.05);
      }
    }
  });

  it('Naru Central aligns at the platform, sequences signals, and keeps doors closed in motion', () => {
    const naru = SHINKAI_TRANSIT.naru;
    const tWrap = naru.period - naru.def.phaseOffset;
    const signalsSeen = new Set<string>();
    let maxDoorOpen = 0;

    for (let dt = 0; dt < naru.period; dt += 0.1) {
      const s = sampleTransit(naru, tWrap + dt);
      signalsSeen.add(s.signal);
      maxDoorOpen = Math.max(maxDoorOpen, s.doorOpen);
      if (s.speed > 1e-4 || s.phase !== 'dwell') {
        expect(s.doorOpen).toBe(0);
      }
      if (s.phase === 'dwell') {
        expect(s.centerS).toBe(naru.def.stopS);
        const midX = s.carriages.reduce((sum, c) => sum + c.x, 0) / s.carriages.length;
        const midZ = s.carriages.reduce((sum, c) => sum + c.z, 0) / s.carriages.length;
        expect(midX).toBeCloseTo(400, 4);
        expect(midZ).toBeCloseTo(-246, 4);
      }
    }
    expect(maxDoorOpen).toBeCloseTo(1, 3);
    expect(signalsSeen).toEqual(new Set(['incoming', 'boarding', 'closing', 'clear', 'idle']));
  });

  it('Shuto Airport Express articulates carriages independently around the Skyway curve', () => {
    const shuto = SHINKAI_TRANSIT.shuto;
    const tCurve = (279 - shuto.startS) / 42 + 1.0 - shuto.def.phaseOffset + shuto.period;
    const s = sampleTransit(shuto, tCurve);
    const yaws = s.carriages.map(c => c.yaw);
    expect(new Set(yaws.map(y => y.toFixed(3))).size).toBeGreaterThan(2);
    expect(Math.abs(yaws[0] - yaws[yaws.length - 1])).toBeGreaterThan(0.2);
  });

  it('keeps swept train volumes and Akiba viaduct piers clear of all Shinkai Bay roads and jump envelopes', () => {
    const route = new NetworkRoute(SHINKAI_BAY_TRACK);
    const decor = createNetworkDecor(route);
    const plan = planNetworkCity(route, { reserve: (g, r) => decor.reserve(g, r) });

    // Check Akiba extended viaduct piers & lower boxes against road clearance
    const batches = createCityBatches();
    const akibaOh = plan.overheads.find(o => o.span.akiba && o.kind === 'monorail')!;
    emitAkibaRailViaduct(batches, akibaOh);
    for (const b of batches.containers) {
      if (b.y - b.sy * 0.5 < 6) {
        expect(rectPoints(b.x, b.z, Math.sin(b.yaw), Math.cos(b.yaw), b.sz * 0.5, b.sx * 0.5,
          (x, z) => plan.roads.clearance(x, z) >= 0.5)).toBe(true);
      }
    }

    // Check swept carriage bounding volumes across the entire cycle for all 3 transit lines
    for (const line of routes) {
      const halfL = line.def.carriageLength * 0.5;
      const halfW = line.def.carriageWidth * 0.5;
      for (let t = 0; t < line.period; t += 0.2) {
        const sample = sampleTransit(line, t);
        for (const car of sample.carriages) {
          if (!car.visible) continue;
          const rx = -car.tz;
          const rz = car.tx;
          for (const u of [-halfL, 0, halfL]) {
            for (const v of [-halfW, halfW]) {
              const px = car.x + car.tx * u + rx * v;
              const pz = car.z + car.tz * u + rz * v;
              const near = plan.roads.nearest(px, pz, 20);
              if (!near) continue;
              const outer = Math.max(near.lo, near.ro) + 0.5;
              const dRoad = Math.hypot(px - near.x, pz - near.z);
              if (dRoad <= outer) {
                const edgeId = route.compiledEdges[near.edge].id;
                const minClearY = edgeId === 'harbourJump' ? 18.52 : near.y + 5.8;
                // Shuto overpass/sweeper runs beside the soundwall (y = 9.0, lateral > 7.27 m)
                const latDist = Math.abs(-(px - near.x) * near.tz + (pz - near.z) * near.tx);
                if (edgeId === 'shinkaiOverpass' || edgeId === 'skywaySweeper') {
                  expect(latDist).toBeGreaterThan(7.4);
                } else if (edgeId !== 'shinkaiBlvd') {
                  expect(car.y).toBeGreaterThanOrEqual(minClearY);
                } else {
                  expect(car.y).toBeGreaterThanOrEqual(near.y + 6.0);
                }
              }
            }
          }
        }
      }
    }
  });

  it('schedules first-lap encounters at Akiba, Naru and Shuto Skyway', () => {
    // At t = 11.4 s (Akiba crossing), Akiba train spans directly across akibaWest (z = -146)
    const akiba = sampleTransit(SHINKAI_TRANSIT.akiba, 11.4);
    expect(akiba.carriages.some(c => c.visible && Math.abs(c.z + 146) < 20)).toBe(true);

    // At t = 21.7..23.8 s (stationSouth), Naru train crosses north viaduct and brakes into station
    const naru = sampleTransit(SHINKAI_TRANSIT.naru, 22.0);
    expect(naru.carriages.some(c => c.visible && c.z > -336 && c.z < -240)).toBe(true);

    // Calibrated to competitive ~44 s Lap 1 runs (Skyway crossing t = 23..28 s)
    const shutoMid = sampleTransit(SHINKAI_TRANSIT.shuto, 25.0);
    expect(shutoMid.carriages.some(c => c.visible && c.x > -132 && c.x < 38)).toBe(true);
    const shutoWindow = [23.5, 25.0, 27.0].map(t => sampleTransit(SHINKAI_TRANSIT.shuto, t));
    expect(shutoWindow.every(s => s.carriages.some(c => c.visible))).toBe(true);
  });
});

describe('F9 living city harbour split & drone routes', () => {
  it('splits dynamic harbour parts cleanly without duplicate shells and respects jump clearance', () => {
    const route = new NetworkRoute(SHINKAI_BAY_TRACK);
    const plan = planNetworkCity(route);
    const staticFull = harbourGeometry(createCityBatches(), plan.docks, plan.promenade, -1.8, false);
    const staticSplit = harbourGeometry(createCityBatches(), plan.docks, plan.promenade, -1.8, true);

    const fullVerts = staticFull.geometry.attributes.position.count;
    const splitVerts = staticSplit.geometry.attributes.position.count;
    expect(splitVerts).toBeLessThan(fullVerts);

    staticFull.geometry.dispose();
    staticSplit.geometry.dispose();

    const { motor, sail } = boatGeometries();
    const trolley = craneTrolleyGeometry();
    const { rotor, gondolaFrame, gondolaShell } = wheelDynamicGeometries(plan.promenade!.wheel[3]);
    expect(motor.attributes.position.count).toBeGreaterThan(0);
    expect(sail.attributes.position.count).toBeGreaterThan(motor.attributes.position.count);
    expect(trolley.attributes.position.count).toBeGreaterThan(0);
    expect(rotor.attributes.position.count).toBeGreaterThan(0);
    expect(gondolaFrame.attributes.position.count).toBeGreaterThan(0);
    expect(gondolaShell.attributes.position.count).toBeGreaterThan(0);
    motor.dispose();
    sail.dispose();
    trolley.dispose();
    rotor.dispose();
    gondolaFrame.dispose();
    gondolaShell.dispose();
  });

  it('keeps all 4 drones clear of road and jump envelopes and preserves Drone 3 grid sweep', () => {
    const route = new NetworkRoute(SHINKAI_BAY_TRACK);
    const plan = planNetworkCity(route);
    for (let i = 0; i < 4; i++) {
      for (let t = 0; t < 24; t += 0.5) {
        const p = sampleDronePose(i, t, { phase: 'racing', countdownLeft: 0, elapsed: t });
        const near = plan.roads.nearest(p.x, p.z, 18);
        if (near && Math.hypot(p.x - near.x, p.z - near.z) <= Math.max(near.lo, near.ro) + 2) {
          const edge = route.compiledEdges[near.edge].id;
          const minY = edge === 'harbourJump' ? 19.5 : near.y + 6.5;
          expect(p.y).toBeGreaterThanOrEqual(minY);
        }
      }
    }
    const cdStart = sampleDronePose(3, 0, { phase: 'countdown', countdownLeft: 3, elapsed: 0 });
    const cdEnd = sampleDronePose(3, 3, { phase: 'countdown', countdownLeft: 0, elapsed: 0 });
    expect(cdStart.x).toBeCloseTo(-6, 4);
    expect(cdEnd.x).toBeCloseTo(6, 4);
    expect(cdStart.y).toBeCloseTo(7.4, 4);
    const launched = sampleDronePose(3, 7, { phase: 'racing', countdownLeft: 0, elapsed: 4 });
    expect(launched.y).toBeCloseTo(16.4, 4);
    expect(launched.z).toBeCloseTo(65, 4);
    // Keep unused Vector3 import cleanly avoided if not needed
    expect(new Vector3(0, 1, 0).y).toBe(1);
  });
});
