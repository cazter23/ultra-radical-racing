import { afterEach, describe, expect, it } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { EventBus, type GameEvents } from '../src/game/events';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { emptyInput } from '../src/input/Keyboard';
import { CarPhysics } from '../src/car/CarPhysics';
import { CAR_CCD_PREDICTION } from '../src/car/carBody';
import { createWorld, type CarEntity } from '../src/game/world';
import { restartRace } from '../src/game/restart';
import { RACE } from '../src/game/raceConfig';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { FlatRoute } from '../src/track/FlatRoute';
import { TWO_WAY_TRACK } from '../src/track/twoWayTrackDef';
import { createSection } from '../src/track/route';
import { findPersistentLanes } from '../src/traffic/laneFollow';
import { createLeaderLookup } from '../src/traffic/pool';
import { attachTraffic } from '../src/traffic/TrafficRuntime';
import { TRAFFIC } from '../src/traffic/trafficConfig';
import { DT, measureRace, t4Rig } from './t4Harness';

const defaults = { ...TRAFFIC }, raceDefaults = { ...RACE };
afterEach(() => { Object.assign(TRAFFIC, defaults); Object.assign(RACE, raceDefaults); });
function isolated(skill?: number, baseLane = 3.5) {
  const track = new FlatRoute(TWO_WAY_TRACK);
  const physics = new PhysicsWorld(track, { walls: false });
  const phys = new CarPhysics(track, physics);
  const driver = skill === undefined ? null : new AIDriver(track, baseLane, skill, 0, 1234);
  const world = createWorld<CarEntity>(track, [{ phys, role: 'player' as const, driver }]);
  TRAFFIC.laneMetresPerCar = 1e9;
  TRAFFIC.windowAhead = TRAFFIC.windowBehind = 1000;
  attachTraffic(world, { capacity: 4, seedInitial: false });
  return { track, physics, world, phys, traffic: world.traffic! };
}

describe('T4 reverse lanes', () => {
  it('authors four lanes on the straight, two in the narrow, and discovers both persistent directions', () => {
    const track = new FlatRoute(TWO_WAY_TRACK), sec = createSection();
    track.sampleAt(400, sec);
    expect(sec.lanes.filter(l => l.direction === -1)).toHaveLength(2);
    expect(sec.lanes.filter(l => l.direction === 1)).toHaveLength(2);
    track.sampleAt(1200, sec);
    expect(sec.lanes).toHaveLength(2);
    expect(findPersistentLanes(track)).toEqual(['reverse', 'forward']);
  });
  it('drives decreasing u, wraps the seam, preserves lane identity, and follows reverse IDM leaders', () => {
    const r = isolated();
    try {
      r.phys.activateAt(10, 0, 500, 0, 0);
      const s = r.traffic.activateAtLane('reverse', 2, 16);
      const slot = r.traffic.pool.slots[s];
      expect(slot.direction).toBe(-1);
      expect(Math.cos(slot.heading)).toBeLessThan(-0.99);
      const originalLane = slot.laneId;
      let wrapped = false;
      for (let i = 0; i < 120 * 20; i++) {
        const before = slot.u;
        r.traffic.stepTraffic(r.world); r.traffic.driveCivilians(DT); r.traffic.stepPhysics(r.world, DT);
        if (slot.u - before > r.track.length / 2) wrapped = true;
        expect(slot.laneId).toBe(originalLane);
        expect(r.traffic.vehicles[s].proj.lateral).toBeLessThan(-1.5);
        expect(slot.wrecked).toBe(false);
      }
      expect(wrapped).toBe(true);
      const lead = r.traffic.activateAtLane('reverse', r.track.wrapS(slot.u - 20), 0);
      r.traffic.stepTraffic(r.world);
      const out = createLeaderLookup();
      r.traffic.pool.findNearestLeader(slot.laneIndex, slot.u, -1, r.track.length, s, out);
      expect(out.slotId).toBe(lead); expect(out.centreGap).toBeCloseTo(20, 2); expect(out.speed).toBeCloseTo(0);
      for (let i = 0; i < 180; i++) {
        r.traffic.stepTraffic(r.world); r.traffic.driveCivilians(DT); r.traffic.stepPhysics(r.world, DT);
      }
      expect(slot.speed).toBeLessThan(16);
      expect(slot.wrecked).toBe(false);
    } finally { r.physics.free(); }
  });
  it('applies 2 m CCD to all opposing participants, restores it on restart, leaves one-way at 1 m', () => {
    for (const track of ['two-way', 'legacy']) {
      const r = t4Rig(1234, track);
      try {
        const expected = track === 'two-way' ? 2 : CAR_CCD_PREDICTION;
        for (const c of r.world.cars) expect(c.phys.body.softCcdPrediction()).toBe(expected);
        restartRace(r.world);
        for (const c of r.world.cars) expect(c.phys.body.softCcdPrediction()).toBe(expected);
        for (const c of r.world.traffic!.vehicles) expect(c.body.softCcdPrediction()).toBe(expected);
        if (track === 'two-way') {
          r.world.player.phys.stats.maxSpeed = 80;
          restartRace(r.world);
          for (const c of r.world.cars) expect(c.phys.body.softCcdPrediction()).toBeCloseTo(2.2);
        }
      } finally { r.free(); }
    }
    const off = t4Rig(1, 'two-way', false);
    try { expect(off.world.player.phys.body.softCcdPrediction()).toBe(1); } finally { off.free(); }
  });
});

describe('T4 CCD sweeps at 189 m/s relative speed', () => {
  for (const offset of [0, 0.5, 1.1, 1.8, 2.15]) {
    it(`never tunnels with lateral offset ${offset} m across 33 sub-tick phases`, () => {
      for (let phase = 0; phase <= 32; phase++) {
        const r = isolated();
        try {
          const id = r.traffic.activateAtLane('reverse', 304, 94.5);
          const civ = r.traffic.vehicles[id];
          const gap = 3 + 1.575 * phase / 32;
          r.phys.activateAt(0, 0, 300, 0, 94.5);
          civ.activateAt(offset, 0, 300 + gap, Math.PI, 94.5);
          let hit = false;
          for (let tick = 0; tick < 12; tick++) {
            // Isolate the solver at exact maximum supported velocities; no driver drag or steering.
            r.traffic.stepPhysics(r.world, DT);
            if (r.world.contacts.length) hit = true;
            if (offset === 0 && !hit) expect(r.phys.z).toBeLessThan(civ.z);
            const dz = Math.max(0, Math.abs(civ.z - r.phys.z) - 0.8);
            const centrelineDistance = Math.hypot(civ.x - r.phys.x, dz);
            expect(centrelineDistance).toBeGreaterThanOrEqual(2.2 - 0.03);
            expect(Math.abs(r.phys.y)).toBeLessThan(1e-8);
            expect(Math.abs(civ.y)).toBeLessThan(1e-8);
          }
          expect(hit).toBe(true);
        } finally { r.physics.free(); }
      }
    });
  }
  it('centred 70 vs 20 head-on leaves ~11.5 m/s and a wreck, with no vertical launch', () => {
    const r = isolated();
    try {
      const id = r.traffic.activateAtLane('reverse', 303.5, 20);
      r.phys.activateAt(0, 0, 300, 0, 70);
      r.traffic.vehicles[id].activateAt(0, 0, 303.5, Math.PI, 20);
      r.traffic.stepPhysics(r.world, DT);
      expect(r.world.contacts.length).toBeGreaterThan(0);
      expect(r.phys.vz).toBeCloseTo(11.5, 1);
      expect(r.traffic.pool.slots[id].wrecked).toBe(true);
      expect(r.phys.y).toBe(0); expect(r.traffic.vehicles[id].y).toBe(0);
      expect(Math.abs(r.phys.yawRate)).toBeLessThan(0.001);
    } finally { r.physics.free(); }
  });
});

for (const seed of [1234, 42, 991122]) {
  it(`T4 two laps seed ${seed}: all five rivals finish without stuck resets`, () => {
    const result = measureRace(seed);
    console.log('T4 race', JSON.stringify(result));
    expect(result.finishTimes).toHaveLength(6);
    expect(result.finishTimes.every(t => t !== null)).toBe(true);
    expect(result.resets).toBe(0);
    expect(result.seconds).toBeLessThan(240);
  }, 60000);
}

it('T4 exact no-reroll restart matches a fresh two-way run every tick for 30 seconds', () => {
  const a = t4Rig(42), b = t4Rig(42);
  const events = (r: ReturnType<typeof t4Rig>) => {
    const list: unknown[] = [];
    r.bus.on('carHit', e => list.push(['hit', e.impulse]));
    r.bus.on('nearMiss', e => list.push(['near', e.kind]));
    r.bus.on('lapComplete', e => list.push(['lap', e.lapTime]));
    return list;
  };
  const ea = events(a), eb = events(b);
  const state = (r: ReturnType<typeof t4Rig>) => JSON.stringify({
    time: r.world.time, slots: r.world.traffic!.pool.slots,
    rng: [r.world.traffic!.spawner.currentTick,...r.world.traffic!.vehicles.map((_,i)=>r.world.traffic!.spawner.getSlotRng(i)?.state)],
    contacts: r.world.contacts.map(c=>[c.impulse,r.world.traffic!.lookup.records.findIndex(v=>v.phys===c.a),r.world.traffic!.lookup.records.findIndex(v=>v.phys===c.b)]),
    cars: r.world.traffic!.lookup.records.map(v => { const c = v.phys; return [v.generation, c.x, c.y, c.z,
      c.vx, c.vz, c.heading, c.yawRate, c.nitro, c.body.softCcdPrediction()]; }),
    standings: r.world.race!.standings.map(c => [c.progress, c.lap, c.finishTime]),
  });
  try {
    for (let i = 0; i < 1200; i++) a.step();
    restartRace(a.world);
    expect(state(a)).toBe(state(b)); ea.length = 0;
    for (let i = 0; i < 3600; i++) {
      a.step(); b.step();
      if (state(a) !== state(b)) expect(state(a), `tick ${i}`).toBe(state(b));
    }
    expect(ea).toEqual(eb);
  } finally { a.free(); b.free(); }
}, 60000);

for (const skill of [0.94, 1]) {
  it(`T4 closing-speed avoidance skill ${skill}: waits for an opposing car, then passes`, () => {
    const r = isolated(skill);
    try {
      const driver = r.world.player.driver!;
      r.phys.placeAt(1180, 3.5);
      r.phys.activateAt(r.phys.x, 0, r.phys.z, r.phys.heading, 25);
      driver.snapLane(3.5, r.phys.s);
      const slow = r.traffic.activateAtLane('forward', 1205, 10, 10);
      const opposing = r.traffic.activateAtLane('reverse', 1310, 20, 20);
      const systems = createStepSystems(r.world, new EventBus<GameEvents>(), emptyInput, { countdown: false });
      let waited = false, passed = false, hits = 0;
      for (let i=0;i<120*12;i++) {
        const before = r.track.wrapS(r.traffic.pool.slots[opposing].u - r.phys.s);
        stepWorld(r.world, systems, DT);
        hits += r.world.contacts.filter(c => c.a === r.phys || c.b === r.phys).length;
        if (i < 100 && driver.currentPassSide === 0 && r.phys.proj.lateral > 1) waited = true;
        if (before > r.track.length/2 && r.phys.s > r.traffic.pool.slots[slow].u + 4) passed = true;
      }
      expect(waited).toBe(true); expect(passed).toBe(true); expect(hits).toBe(0);
    } finally { r.physics.free(); }
  });
  it(`T4 closing-speed avoidance skill ${skill}: returns from the opposing lane before the meeting`, () => {
    const r = isolated(skill, -3.5);
    try {
      const driver = r.world.player.driver!;
      r.phys.placeAt(300, -3.5);
      r.phys.activateAt(r.phys.x, 0, r.phys.z, r.phys.heading, 60);
      driver.snapLane(-3.5, r.phys.s);
      const id = r.traffic.activateAtLane('reverse', 430, 22, 22);
      const systems = createStepSystems(r.world, new EventBus<GameEvents>(), emptyInput, { countdown: false });
      let met = false, minimumGap = Infinity;
      for (let i=0;i<360;i++) {
        stepWorld(r.world, systems, DT);
        const civ = r.traffic.vehicles[id];
        minimumGap = Math.min(minimumGap, Math.hypot(civ.x-r.phys.x,civ.z-r.phys.z));
        expect(r.world.contacts.filter(c=>c.a===r.phys || c.b===r.phys)).toHaveLength(0);
        if (r.phys.s >= civ.s && !met) { met=true; expect(r.phys.proj.lateral).toBeGreaterThan(0); }
      }
      expect(met).toBe(true); expect(minimumGap).toBeGreaterThan(2.2);
    } finally { r.physics.free(); }
  });
}

it('T4 near-miss keeps the existing relative-speed eligibility and per-tick fill for oncoming passes', () => {
  const fills: number[] = [];
  for (const direction of [1, -1]) {
    const r = isolated();
    try {
      const id = r.traffic.activateAtLane(direction === 1 ? 'forward' : 'reverse', 320, 20);
      const c = r.traffic.vehicles[id];
      r.phys.nitro = 0;
      let eligibleTicks = 0;
      for (let i=0;i<150;i++) {
        // Analytic non-touching straight pass, same start gap and lateral clearance in both cases.
        r.phys.x=0; r.phys.z=300+70*DT*i; r.phys.vx=0; r.phys.vz=70; r.phys.fwdSpeed=70;
        c.x=2.5; c.z=320+direction*20*DT*i; c.vx=0; c.vz=direction*20;
        const before=r.phys.nitro;
        r.traffic.senseNearMiss(r.world,DT);
        if (r.phys.nitro>before) eligibleTicks++;
      }
      expect(eligibleTicks).toBeGreaterThan(0);
      fills.push(r.phys.nitro);
    } finally { r.physics.free(); }
  }
  console.log('T4 isolated near-miss fill', {oneWay:fills[0],oncoming:fills[1]});
  // Constant fill per eligible tick: faster closing passes spend less time inside the radius.
  expect(fills[1]).toBeLessThan(fills[0]); expect(fills[1]).toBeGreaterThan(0);
});

for (const skill of [0.94, 1]) {
  it(`T4 maximum closing speed skill ${skill}: clears an oncoming capsule from 330 m`, () => {
    const r=isolated(skill,-3.5);
    try {
      const d=r.world.player.driver!;
      r.phys.placeAt(300,-3.5);r.phys.activateAt(r.phys.x,0,r.phys.z,r.phys.heading,94.5);d.snapLane(-3.5,300);
      const id=r.traffic.activateAtLane('reverse',630,94.5,94.5);
      const systems=createStepSystems(r.world,new EventBus<GameEvents>(),emptyInput,{countdown:false});
      let met=false;
      for(let i=0;i<600;i++) {
        stepWorld(r.world,systems,DT);
        expect(r.world.contacts.filter(c=>c.a===r.phys||c.b===r.phys)).toHaveLength(0);
        if(r.phys.s>=r.traffic.vehicles[id].s) {met=true;expect(r.phys.proj.lateral).toBeGreaterThan(0);break;}
      }
      expect(met).toBe(true);
    } finally {r.physics.free();}
  });
}

it('T4 profile sampling reuses the same lane array and records across wide/narrow boundaries', () => {
  const track=new FlatRoute(TWO_WAY_TRACK),section=createSection();
  track.sampleAt(400,section);
  const array=section.lanes,records=Array.from(section.lanes);
  for(let i=0;i<2000;i++) {
    track.sampleAt(i%2===0?1200:400,section);
    expect(section.lanes).toBe(array);
    for(const lane of section.lanes) expect(records).toContain(lane);
  }
});

it('T4 spawns reverse followers with braking clearance in their own travel direction', () => {
  const r=isolated();
  try {
    r.phys.placeAt(500,10);
    const t=r.traffic;
    const ref={x:r.phys.x,y:0,z:r.phys.z,heading:r.phys.heading,u:500,speed:70};
    const lane=t.laneIds.indexOf('reverse');
    // Empty reverse lane allows a hidden, in-window placement.
    expect(t.spawner.canSpawnAt(ref,[],lane,800,20,true)).toBe(true);
    const id=t.activateAtLane('reverse',780,0);
    expect(t.spawner.canSpawnAt(ref,[],lane,800,20,true)).toBe(false);
    // For reverse travel, the stopped car at 780 is ahead of the candidate at 800.
    expect(t.pool.slots[id].direction).toBe(-1);
    t.pool.retire(id);t.stepTraffic(r.world);
    const racer={x:3.5,y:0,z:740,heading:0,u:740,lateral:-3.5,speed:70};
    expect(t.spawner.canSpawnAt(ref,[racer],lane,800,20,true)).toBe(false);
    // Reverse heading never makes a geometrically visible spawn legal.
    expect(t.spawner.canSpawnAt(ref,[],lane,520,20,true)).toBe(false);
  } finally {r.physics.free();}
});

it('T4 two-way hot path keeps retained heap bounded after warm-up', () => {
  const r=t4Rig(99);
  try {
    for(let i=0;i<1800;i++)r.step();
    type Proc={memoryUsage():{heapUsed:number};getBuiltinModule(id:string):unknown};
    const proc=(globalThis as {process?:Proc}).process!;
    (proc.getBuiltinModule('node:v8') as {setFlagsFromString(f:string):void}).setFlagsFromString('--expose-gc');
    const gc=(proc.getBuiltinModule('node:vm') as {runInNewContext(c:string):unknown}).runInNewContext('gc') as ()=>void;
    gc();const before=proc.memoryUsage().heapUsed;
    for(let i=0;i<4000;i++)r.step();
    gc();expect(proc.memoryUsage().heapUsed-before).toBeLessThan(256*1024);
  } finally {r.free();}
},30000);
