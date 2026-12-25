import { afterEach, describe, expect, it } from 'vitest';
import { AI, acePace, COMPETITIVE_PACES, type RaceDifficulty } from '../src/ai/aiConfig';
import { AIDriver } from '../src/ai/AIDriver';
import { fillCarNearMiss, fillNitro, type NitroFillState } from '../src/car/nitro';
import { resolveLoadout } from '../src/car/customization';
import { ACE_DUEL } from '../src/game/raceConfig';
import {
  aceClassOf, aceTuneSlots, buildAceDuelSetup, buildRaceWorld, raceSetupFromSearch, type RaceSetup,
} from '../src/game/raceSetup';
import { EventBus, type GameEvents } from '../src/game/events';
import { restartRace } from '../src/game/restart';
import { getRival } from '../src/game/rivals';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { TURFS } from '../src/game/turf';
import type { World } from '../src/game/world';
import { emptyInput, type DriveInput } from '../src/input/Keyboard';
import { CARS } from '../src/car/cars';

const DT = 1 / 120;
const live: World[] = [];
afterEach(() => { for (const w of live.splice(0)) w.physics.free(); });

const trackOf = (circuit: number) => TURFS[circuit - 1].trackId;

interface Rig {
  setup: RaceSetup;
  world: World;
  bus: EventBus<GameEvents>;
  systems: ReturnType<typeof createStepSystems>;
  input: DriveInput;
  log: string[];
  step(n?: number): void;
}

/** A duel world with the real fixed-step systems. The player is idle unless `autopilot` is set. */
function rig(trackId: string, tweak: (setup: RaceSetup) => void = () => {}, opts: { autopilot?: boolean; difficulty?: RaceDifficulty; car?: string } = {}): Rig {
  const setup = buildAceDuelSetup({
    trackId, difficulty: opts.difficulty ?? 'normal', seed: 4242, autopilot: opts.autopilot,
    player: { carId: opts.car ?? 'shinkai-rs' },
  });
  tweak(setup);
  const world = buildRaceWorld(setup);
  live.push(world);
  const bus = new EventBus<GameEvents>();
  const input = emptyInput();
  const log: string[] = [];
  bus.on('duelFinish', e => log.push(`duel:${e.winner}:${e.reason}`));
  bus.on('raceFinish', () => log.push('raceFinish'));
  bus.on('cleanPenalty', e => log.push(`penalty:${e.car === world.player ? 'player' : 'ace'}:${e.drained.toFixed(3)}`));
  const systems = createStepSystems(world, bus, () => input, { laps: setup.laps, aceDuel: setup.aceDuel });
  return { setup, world, bus, systems, input, log, step(n = 1) { for (let i = 0; i < n; i++) stepWorld(world, systems, DT); } };
}

const racing = (r: Rig) => { while (r.world.race!.phase === 'countdown') r.step(); };
const aceCar = (r: Rig) => r.world.cars.find(c => c.role === 'rival')!;
const wrappedDelta = (from: number, to: number, length: number) => {
  let d = to - from;
  if (d < -length / 2) d += length;
  if (d > length / 2) d -= length;
  return d;
};

describe('buildAceDuelSetup: class matching and tune parity', () => {
  it('builds a 1v1 for every circuit with the rule, look and laps of its turf', () => {
    for (const t of TURFS) {
      const setup = buildAceDuelSetup({ trackId: t.trackId });
      expect(setup.entrants).toHaveLength(2);
      expect(setup.entrants[0]).toMatchObject({ rivalId: t.aceId });
      expect(setup.entrants[1].driver).toBe('player');
      expect(setup).toMatchObject({ trackId: t.trackId, look: t.look, laps: t.rule.laps, difficulty: 'normal' });
      expect(setup.aceDuel).toMatchObject({ aceId: t.aceId, rule: t.rule.id });
      if (t.rule.id === 'gap') expect(setup.aceDuel!.gapTargetM).toBe(t.rule.gapTargetM);
      const ai = setup.entrants[0].driver;
      expect(ai !== 'player' && ai.ai.skill < 1 && ai.ai.skill > 0.98).toBe(true);
    }
    expect(buildAceDuelSetup({ trackId: trackOf(2) }).aceDuel).toEqual({ aceId: 'takumi', rule: 'gap', gapTargetM: 75 });
    expect(buildAceDuelSetup({ trackId: trackOf(8) }).aceDuel).toEqual({ aceId: 'kuro', rule: 'gap', gapTargetM: 100, disableCatchup: true });
    expect(buildAceDuelSetup({ trackId: trackOf(5) }).aceDuel).toEqual({ aceId: 'yuzu', rule: 'clean-line', wallNitroPenalty: 0.35 });
    expect(buildAceDuelSetup({ trackId: trackOf(6) }).aceDuel).toEqual({ aceId: 'akira', rule: 'express', nitroGainScale: 1.35 });
    expect(buildAceDuelSetup({ trackId: trackOf(2) }).laps).toBe(4);
    expect(buildAceDuelSetup({ trackId: trackOf(2), laps: 2 }).laps).toBe(2);
    expect(() => buildAceDuelSetup({ trackId: 'test' })).toThrow(/No Track Ace/);
  });

  it('gives the Ace the car authored for the class of the player\'s car', () => {
    const ace = getRival('takumi')!;
    for (const carId of ['shinkai-rs', 'strada-evo', 'vector-s', 'kanjo-r', 'helios-9']) {
      const cls = CARS[carId].class;
      expect(aceClassOf(carId)).toBe(cls);
      const setup = buildAceDuelSetup({ trackId: trackOf(2), player: { carId } });
      expect(setup.entrants[0].carId).toBe(ace.cars[cls as 'street' | 'tuner' | 'super']);
      expect(setup.entrants[0].loadout!.carId).toBe(ace.cars[cls as 'street' | 'tuner' | 'super']);
      expect(setup.entrants[1].carId).toBe(carId);
    }
    // Their own look comes along.
    expect(buildAceDuelSetup({ trackId: trackOf(2) }).entrants[0].loadout!.slots).toMatchObject(ace.visualSlots);
  });

  it('matches or exceeds the player tune per slot, with stage 1 / 2 / 3 minimums for Crew Aces / VEX / KURO', () => {
    const slots = (e: string, t: string, y: string, d: string) =>
      ({ engine: `engine:${e}`, turbo: `turbo:${t}`, tyres: `tyres:${y}`, drift: `drift:${d}` });
    const stock = slots('stock', 'stock', 'stock', 'stock');
    expect(aceTuneSlots(stock, 1)).toEqual(slots('street', 'street', 'street', 'street'));
    expect(aceTuneSlots(stock, 2)).toEqual(slots('pro', 'pro', 'pro', 'pro'));
    expect(aceTuneSlots(stock, 3)).toEqual(slots('radical', 'radical', 'radical', 'radical'));
    expect(aceTuneSlots({}, 1)).toEqual(slots('street', 'street', 'street', 'street'));
    // Parity is per slot and never drops below the minimum.
    expect(aceTuneSlots(slots('radical', 'stock', 'pro', 'street'), 1)).toEqual(slots('radical', 'street', 'pro', 'street'));
    expect(aceTuneSlots(slots('radical', 'radical', 'radical', 'radical'), 3)).toEqual(slots('radical', 'radical', 'radical', 'radical'));
    expect(aceTuneSlots(slots('pro', 'pro', 'pro', 'pro'), 1)).toEqual(slots('pro', 'pro', 'pro', 'pro'));

    const tuneOf = (circuit: number, playerSlots: Record<string, string>) =>
      buildAceDuelSetup({ trackId: trackOf(circuit), player: { slots: playerSlots } }).entrants[0].loadout!.slots;
    expect(tuneOf(1, stock)).toMatchObject(slots('street', 'street', 'street', 'street'));
    expect(tuneOf(7, stock)).toMatchObject(slots('pro', 'pro', 'pro', 'pro'));
    expect(tuneOf(8, stock)).toMatchObject(slots('radical', 'radical', 'radical', 'radical'));
    expect(tuneOf(3, slots('radical', 'radical', 'radical', 'radical'))).toMatchObject(slots('radical', 'radical', 'radical', 'radical'));
    expect(TURFS.map(t => t.minTuneStage)).toEqual([1, 1, 1, 1, 1, 1, 2, 3]);
  });

  it('puts the tuned stats on the Ace\'s car in the built world', () => {
    for (const circuit of [1, 7, 8]) {
      const r = rig(trackOf(circuit));
      const ace = r.setup.entrants[0];
      const expected = resolveLoadout(ace.loadout!).stats;
      expect(aceCar(r).phys.stats).toMatchObject(expected);
      const stockStats = resolveLoadout({ carId: ace.carId!, slots: {} }).stats;
      expect(aceCar(r).phys.stats.maxSpeed * aceCar(r).phys.stats.speedMult)
        .toBeGreaterThanOrEqual(stockStats.maxSpeed * stockStats.speedMult);
      expect(aceCar(r).phys.stats).not.toEqual(stockStats);
    }
  });
});

describe('?ace dev flag', () => {
  it('launches the circuit\'s Ace from the URL', () => {
    const setup = raceSetupFromSearch('?track=c2-kurogane-ridge&ace&mute&seed=9&difficulty=hard');
    expect(setup).toMatchObject({ trackId: trackOf(2), difficulty: 'hard', seed: 9, laps: 4 });
    expect(setup.aceDuel).toMatchObject({ aceId: 'takumi', rule: 'gap', gapTargetM: 75 });
    expect(setup.entrants.map(e => e.rivalId)).toEqual(['takumi', undefined]);

    const tuned = raceSetupFromSearch('?track=c8-kazan-steelworks&ace&car=helios-9&tune=3&laps=2');
    expect(tuned.laps).toBe(2);
    expect(tuned.entrants[0].carId).toBe(getRival('kuro')!.cars.super);
    expect(tuned.entrants[1].loadout!.slots).toMatchObject({ engine: 'engine:radical', drift: 'drift:radical' });
    expect(tuned.aceDuel!.disableCatchup).toBe(true);
  });

  it('is ignored on circuits without an Ace and leaves ordinary launches unchanged', () => {
    expect(raceSetupFromSearch('?track=test&ace').aceDuel).toBeUndefined();
    const plain = raceSetupFromSearch('?track=c2-kurogane-ridge&seed=9');
    expect(plain.aceDuel).toBeUndefined();
    expect(plain.entrants.length).toBeGreaterThan(2);
  });
});

describe('Ace AI profile', () => {
  it('runs one notch above grid rivals with almost no unforced mistakes and a fixed assist', () => {
    const grid = (d: RaceDifficulty) => COMPETITIVE_PACES[d];
    const scratch = { ...COMPETITIVE_PACES.normal };
    expect(acePace('easy', scratch)).toMatchObject({ lateralGrip: grid('normal').lateralGrip, topSpeedBase: grid('normal').topSpeedBase });
    expect(acePace('normal', scratch)).toMatchObject({ lateralGrip: grid('hard').lateralGrip, topSpeedBase: grid('hard').topSpeedBase });
    expect(acePace('hard', scratch)).toMatchObject({ lateralGrip: grid('hard').lateralGrip });
    expect(acePace('easy', scratch).mistakeRate).toBeLessThanOrEqual(grid('easy').mistakeRate * 0.4);
    expect(acePace('normal', scratch).mistakeRate).toBeLessThanOrEqual(0.05);
    expect(acePace('hard', scratch).mistakeRate).toBe(0);
    expect(AI.ace.assist.easy).toBeLessThan(AI.ace.assist.normal);
    expect(AI.ace.assist.normal).toBeLessThan(AI.ace.assist.hard);
    expect(AI.ace.skill).toBeLessThan(1);
  });

  it('marks only the Ace as an Ace, and KURO ignores catch-up while other Aces keep it', () => {
    const r = rig(trackOf(2));
    const ace = aceCar(r);
    expect(ace.driver).toBeInstanceOf(AIDriver);
    expect(ace.driver!.isAce).toBe(true);
    expect(r.world.player.driver).toBeNull();
    const kuro = rig(trackOf(8));
    for (const [rg, expectCatchup] of [[r, true], [kuro, false]] as const) {
      const car = aceCar(rg);
      for (let i = 0; i < 600; i++) car.driver!.updateCatchup(car.phys, 240, DT);
      expect(car.driver!.catchupPressure > 0, rg.setup.aceDuel!.aceId).toBe(expectCatchup);
    }
    const grid = MODES_GRID();
    expect(grid.driver!.isAce).toBe(false);
  });

  it('laps measurably faster than a standard grid rival in the same car, without more wall hits', () => {
    const lap = (trackId: string, difficulty: RaceDifficulty, ace: boolean) => {
      const setup = buildAceDuelSetup({ trackId, difficulty, seed: 4242, autopilot: true });
      if (!ace) {
        delete setup.aceDuel;
        const d = setup.entrants[0].driver;
        if (d !== 'player') d.ai.skill = 0.92; // a mid-grid rival
      }
      const world = buildRaceWorld(setup);
      live.push(world);
      const bus = new EventBus<GameEvents>();
      const systems = createStepSystems(world, bus, () => emptyInput(), { laps: 2 });
      const car = world.cars[0];
      const laps: number[] = [];
      let walls = 0;
      bus.on('lapComplete', e => { if (e.car === car) laps.push(e.lapTime); });
      bus.on('wallHit', e => { if (e.car === car) walls++; });
      for (let i = 0; i < 120 * 200 && laps.length < 2; i++) stepWorld(world, systems, DT);
      expect(laps).toHaveLength(2);
      return { best: Math.min(...laps), walls };
    };
    for (const [circuit, difficulty] of [[1, 'hard'], [2, 'normal'], [5, 'hard']] as const) {
      const ace = lap(trackOf(circuit), difficulty, true);
      const grid = lap(trackOf(circuit), difficulty, false);
      expect(grid.best - ace.best, `${trackOf(circuit)} ${difficulty}`).toBeGreaterThan(0.25);
      expect(ace.walls).toBeLessThanOrEqual(grid.walls);
    }
  });
});

/** A grid-style rival driver, for the negative check above. */
function MODES_GRID() {
  const setup = buildAceDuelSetup({ trackId: trackOf(1), seed: 1 });
  delete setup.aceDuel;
  const world = buildRaceWorld(setup);
  live.push(world);
  return world.cars[0];
}

describe('Gap Battle', () => {
  it('arms after the leader\'s first 150 m, then ends the duel the moment the gap hits the target', () => {
    const r = rig(trackOf(2)); // idle player: the Ace pulls away from the first metre
    racing(r);
    let sawBigGapUnarmed = false;
    let decidedAt = -1;
    for (let i = 0; i < 120 * 30 && r.world.aceDuel!.winner === null; i++) {
      r.step();
      const d = r.world.aceDuel!;
      if (!d.armed && Math.abs(d.gapM) >= 75) sawBigGapUnarmed = true;
      if (d.winner) decidedAt = i;
    }
    const d = r.world.aceDuel!;
    expect(decidedAt).toBeGreaterThan(0);
    expect(sawBigGapUnarmed).toBe(true); // a 75 m gap before 150 m is launch jitter, not a result
    expect(d).toMatchObject({ winner: 'ace', reason: 'gap', armed: true });
    expect(d.gapM).toBeLessThanOrEqual(-75);
    const progress = r.world.race!.cars.get(aceCar(r))!.progress;
    expect(progress).toBeGreaterThanOrEqual(ACE_DUEL.armDistanceM);
    expect(progress).toBeLessThan(ACE_DUEL.armDistanceM + 30);
    expect(r.log).toEqual(['duel:ace:gap']);
    // The breakout ends the race on the next step.
    r.step(2);
    expect(r.world.race!.phase).toBe('finished');
    expect(r.log).toEqual(['duel:ace:gap', 'raceFinish']);
    expect(r.world.race!.results![0].car).toBe(aceCar(r));
    expect(r.world.race!.results![0].finishTime).toBeNull();
  });

  it('is a player win when the player breaks away by the target, and KURO needs 100 m', () => {
    const r = rig(trackOf(4), undefined, { autopilot: true, difficulty: 'easy' });
    racing(r);
    aceCar(r).phys.maxSpeedMul = 0.2; // the Ace limps off the line
    for (let i = 0; i < 120 * 60 && r.world.aceDuel!.winner === null; i++) r.step();
    expect(r.world.aceDuel).toMatchObject({ winner: 'player', reason: 'gap' });
    expect(r.world.aceDuel!.gapM).toBeGreaterThanOrEqual(75);
    expect(r.log[0]).toBe('duel:player:gap');

    const kuro = rig(trackOf(8));
    expect(kuro.world.aceDuel!.gapTargetM).toBe(100);
    racing(kuro);
    for (let i = 0; i < 120 * 30 && kuro.world.aceDuel!.winner === null; i++) kuro.step();
    expect(kuro.world.aceDuel!.gapM).toBeLessThanOrEqual(-100);
  });

  it('tracks a signed gap that stays continuous across the start line (lap wrap)', () => {
    const r = rig(trackOf(2), s => { s.aceDuel!.gapTargetM = 1e6; }, { autopilot: true });
    racing(r);
    const L = r.world.track.length;
    let prev = r.world.aceDuel!.gapM;
    let crossedLine = false;
    let maxStepJump = 0;
    let maxError = 0;
    const lapOf = () => r.world.race!.cars.get(aceCar(r))!.lap;
    for (let i = 0; i < 120 * 60 && !crossedLine; i++) {
      r.step();
      const d = r.world.aceDuel!;
      maxStepJump = Math.max(maxStepJump, Math.abs(d.gapM - prev));
      prev = d.gapM;
      const wrapped = wrappedDelta(aceCar(r).phys.s, r.world.player.phys.s, L);
      const settled = [r.world.player, aceCar(r)].every(c => c.phys.grounded && c.phys.landedAirTime === 0);
      if (i > 120 && settled) maxError = Math.max(maxError, Math.abs(d.gapM - wrapped));
      crossedLine = lapOf() >= 2 && r.world.race!.cars.get(r.world.player)!.lap >= 2;
    }
    expect(crossedLine).toBe(true);
    expect(maxStepJump).toBeLessThan(5); // never a whole-lap (or whole-jump) discontinuity
    expect(maxError).toBeLessThan(8); // race progress agrees with the wrapped along-route delta
    expect(r.world.aceDuel!.winner).toBeNull();
  });

  it('falls back to first across the line when no breakout happens in 4 laps', () => {
    const r = rig(trackOf(5), s => { s.aceDuel = { aceId: 'yuzu', rule: 'gap', gapTargetM: 1e6 }; s.laps = 4; }, { autopilot: true });
    const finished: string[] = [];
    r.bus.on('carFinished', e => finished.push(e.car === r.world.player ? 'player' : 'ace'));
    racing(r);
    for (let i = 0; i < 120 * 400 && r.world.aceDuel!.winner === null; i++) r.step();
    const d = r.world.aceDuel!;
    expect(r.world.race!.cars.get(aceCar(r))!.lapTimes.length + r.world.race!.cars.get(r.world.player)!.lapTimes.length).toBeGreaterThanOrEqual(4);
    expect(d.reason).toBe('finish');
    expect(d.winner).toBe(finished[0]);
    expect(Math.abs(d.gapM)).toBeLessThan(1e6);
    expect(r.log.filter(e => e.startsWith('duel'))).toEqual([`duel:${d.winner}:finish`]);
    // A line finish lets the normal finish flow run: the race is not cut short.
    expect(r.world.race!.forceFinish).toBeUndefined();
  }, 60000);
});

describe('Clean Line', () => {
  it('drains the offending car\'s nitro on a hard wall hit, symmetrically, and says so once', () => {
    const r = rig(trackOf(5));
    racing(r);
    const { player } = r.world;
    const ace = aceCar(r);
    for (const car of [player, ace]) {
      car.phys.nitro = 1;
      r.bus.emit('wallHit', { car, impact: 6 });
    }
    expect(player.phys.nitro).toBeCloseTo(0.65, 10);
    expect(ace.phys.nitro).toBeCloseTo(0.65, 10);
    expect(r.log).toEqual(['penalty:player:0.350', 'penalty:ace:0.350']);
    expect(r.world.aceDuel!.wallPenalties).toEqual({ player: 1, ace: 1 });
    // Below the impact threshold nothing happens; an empty tank floors at zero and reports what was drained.
    r.bus.emit('wallHit', { car: player, impact: ACE_DUEL.wallImpactMin - 0.1 });
    expect(player.phys.nitro).toBeCloseTo(0.65, 10);
    player.phys.nitro = 0.2;
    r.bus.emit('wallHit', { car: player, impact: 9 });
    expect(player.phys.nitro).toBe(0);
    expect(r.log.at(-1)).toBe('penalty:player:0.200');
  });

  it('fires from a real wall hit during the race', () => {
    const r = rig(trackOf(5));
    racing(r);
    Object.assign(r.input, { throttle: 1, steer: 1 });
    r.world.player.phys.nitro = 1;
    for (let i = 0; i < 120 * 20 && r.world.aceDuel!.wallPenalties.player === 0; i++) r.step();
    expect(r.world.aceDuel!.wallPenalties.player).toBeGreaterThan(0);
    expect(r.log.some(e => e.startsWith('penalty:player'))).toBe(true);
    expect(r.world.player.phys.nitro).toBeLessThan(0.7);
  });

  it('only applies in Clean Line duels and only during the race', () => {
    const sprint = rig(trackOf(1));
    racing(sprint);
    sprint.world.player.phys.nitro = 1;
    sprint.bus.emit('wallHit', { car: sprint.world.player, impact: 9 });
    expect(sprint.world.player.phys.nitro).toBe(1);
    const countdown = rig(trackOf(5));
    countdown.world.player.phys.nitro = 1;
    countdown.bus.emit('wallHit', { car: countdown.world.player, impact: 9 });
    expect(countdown.world.player.phys.nitro).toBe(1);
  });
});

describe('Express Duel', () => {
  const fillState = (over: Partial<NitroFillState> = {}): NitroFillState => ({
    stats: { maxSpeed: 70 } as NitroFillState['stats'], nitro: 0, boosting: false, fwdSpeed: 60, vx: 0, vz: 60,
    drifting: true, slip: 0.5, nearMissWall: false, ...over,
  });

  it('scales every nitro refill by the car\'s gain and leaves a gain of 1 bit-identical', () => {
    for (const gap of [0.3, 5]) {
      const base = fillState(); fillNitro(base, gap, 1, DT);
      const one = fillState({ nitroGain: 1 }); fillNitro(one, gap, 1, DT);
      const boosted = fillState({ nitroGain: 1.35 }); fillNitro(boosted, gap, 1, DT);
      expect(Object.is(one.nitro, base.nitro)).toBe(true);
      expect(boosted.nitro).toBeCloseTo(base.nitro * 1.35, 12);
      expect(base.nitro).toBeGreaterThan(0);
    }
    const near = (gain?: number) => {
      const c = { nitro: 0, boosting: false, fwdSpeed: 60, nearMissCar: false, ...(gain !== undefined ? { nitroGain: gain } : {}) };
      fillCarNearMiss(c, 10, DT);
      return c.nitro;
    };
    expect(Object.is(near(1), near())).toBe(true);
    expect(near(1.35)).toBeCloseTo(near() * 1.35, 12);
  });

  it('applies the gain to both cars, keeps it through a restart and clears it on dispose', () => {
    const r = rig(trackOf(6));
    const ace = aceCar(r);
    expect([r.world.player.phys.nitroGain, ace.phys.nitroGain]).toEqual([1.35, 1.35]);
    racing(r);
    r.step(240);
    restartRace(r.world);
    expect([r.world.player.phys.nitroGain, ace.phys.nitroGain]).toEqual([1.35, 1.35]);
    for (const s of r.systems) s.dispose?.();
    expect([r.world.player.phys.nitroGain, ace.phys.nitroGain]).toEqual([1, 1]);
    // Other rules never touch the gain.
    const other = rig(trackOf(2));
    expect(other.world.player.phys.nitroGain).toBe(1);
  });

  it('refills faster for a drifting car in a real race than the same drive without the gain', () => {
    const drive = (gain: number | undefined) => {
      const r = rig(trackOf(6), s => { if (gain === undefined) delete s.aceDuel!.nitroGainScale; else s.aceDuel!.nitroGainScale = gain; }, { autopilot: true });
      racing(r);
      let filled = 0;
      let prev = r.world.player.phys.nitro;
      for (let i = 0; i < 120 * 40; i++) {
        r.step();
        const n = r.world.player.phys.nitro;
        if (!r.world.player.phys.boosting && n > prev) filled += n - prev;
        prev = n;
      }
      return filled;
    };
    expect(drive(1.35)).toBeGreaterThan(drive(undefined));
  }, 60000);
});

describe('restart, determinism and dispose', () => {
  const trace = (r: Rig, steps: number) => {
    const rows: unknown[] = [];
    for (let i = 0; i < steps; i++) {
      r.step();
      const d = r.world.aceDuel!;
      rows.push([d.gapM, d.armed, d.winner, d.reason, d.wallPenalties.player, d.wallPenalties.ace,
        r.world.player.phys.nitro, aceCar(r).phys.nitro, aceCar(r).phys.s]);
    }
    return { rows, log: [...r.log] };
  };

  it('a restarted duel is bit-identical to a fresh one, including how it was decided', () => {
    const run = (trackId: string, autopilot: boolean, steps: number) => {
      const a = rig(trackId, s => { s.aceDuel!.gapTargetM = s.aceDuel!.rule === 'gap' ? 60 : undefined; }, { autopilot });
      a.step(120 * 12);
      restartRace(a.world);
      a.log.length = 0;
      const d = a.world.aceDuel!;
      expect([d.armed, d.gapM, d.winner, d.reason, d.wallPenalties.player, d.wallPenalties.ace]).toEqual([false, 0, null, null, 0, 0]);
      const restarted = trace(a, steps);
      const b = rig(trackId, s => { s.aceDuel!.gapTargetM = s.aceDuel!.rule === 'gap' ? 60 : undefined; }, { autopilot });
      return { restarted, fresh: trace(b, steps) };
    };
    const gap = run(trackOf(2), false, 120 * 12);
    expect(gap.fresh.log).toContain('duel:ace:gap');
    expect(gap.restarted).toEqual(gap.fresh);

    const clean = run(trackOf(5), true, 120 * 20);
    expect(clean.restarted).toEqual(clean.fresh);
  }, 60000);

  it('a decided duel stays decided until restart, and restart clears it', () => {
    const r = rig(trackOf(2));
    racing(r);
    for (let i = 0; i < 120 * 30 && !r.world.aceDuel!.winner; i++) r.step();
    expect(r.world.aceDuel!.winner).toBe('ace');
    r.step(600);
    expect(r.log.filter(e => e.startsWith('duel'))).toHaveLength(1);
    restartRace(r.world);
    expect(r.world.aceDuel).toMatchObject({ winner: null, armed: false, gapM: 0 });
    expect(r.world.race!.phase).toBe('countdown');
    expect(r.world.race!.forceFinish).toBeUndefined();
  });

  it('dispose detaches: no more penalties, gain restored and no stale state on the world', () => {
    const r = rig(trackOf(5));
    racing(r);
    for (const s of r.systems) s.dispose?.();
    expect(r.world.aceDuel).toBeUndefined();
    r.world.player.phys.nitro = 1;
    r.bus.emit('wallHit', { car: r.world.player, impact: 9 });
    expect(r.world.player.phys.nitro).toBe(1);
  });

  it('adds nothing to ordinary races', () => {
    const setup = raceSetupFromSearch('?track=c2-kurogane-ridge&seed=3');
    const world = buildRaceWorld(setup);
    live.push(world);
    const bus = new EventBus<GameEvents>();
    const plain = createStepSystems(world, bus, () => emptyInput(), { laps: setup.laps });
    expect(plain).toHaveLength(8);
    expect(world.aceDuel).toBeUndefined();
    expect(world.cars.every(c => c.phys.nitroGain === 1)).toBe(true);
    expect(world.cars.every(c => !c.driver?.isAce)).toBe(true);
  });
});
