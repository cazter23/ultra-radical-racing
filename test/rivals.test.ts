import { describe, expect, it } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { DRIVING_STYLES, type DrivingStyleId } from '../src/ai/personality';
import { CARS } from '../src/car/cars';
import { CREWS } from '../src/car/crews';
import { CUSTOM_SLOTS, resolveLoadout } from '../src/car/customization';
import { EventBus, type GameEvents } from '../src/game/events';
import { gridSlot } from '../src/game/grid';
import { buildRaceWorld } from '../src/game/raceSetup';
import { getRival, RIVALS, selectRivals } from '../src/game/rivals';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { emptyInput } from '../src/input/Keyboard';
import { MODES } from '../src/meta/catalog';

describe('rival roster & crews', () => {
  it('defines 20 distinct rivals with valid crews, class cars, styles and customization slots', () => {
    expect(RIVALS.length).toBeGreaterThanOrEqual(20);
    const ids = new Set(RIVALS.map(r => r.id));
    const names = new Set(RIVALS.map(r => r.name));
    expect(ids.size).toBe(RIVALS.length);
    expect(names.size).toBe(RIVALS.length);

    const crewIds = new Set<string>(CREWS.map(c => c.id));
    for (const r of RIVALS) {
      expect(getRival(r.id)).toBe(r);
      expect(DRIVING_STYLES[r.style]).toBeDefined();
      if (r.crewId) expect(crewIds.has(r.crewId)).toBe(true);
      expect(r.number.length).toBeGreaterThan(0);

      for (const cls of ['street', 'tuner', 'super'] as const) {
        const carId = r.cars[cls];
        expect(CARS[carId], `${r.id} ${cls} car ${carId}`).toBeDefined();
        expect(CARS[carId].class).toBe(cls);
      }

      for (const [slotKey, optionId] of Object.entries(r.visualSlots)) {
        const slot = CUSTOM_SLOTS[slotKey];
        expect(slot, `${r.id} unknown slot ${slotKey}`).toBeDefined();
        expect(
          slot.options.some(o => o.id === optionId),
          `${r.id} invalid option ${slotKey}=${optionId}`,
        ).toBe(true);
      }

      const resolved = resolveLoadout({ carId: r.cars.street, slots: { ...r.visualSlots } });
      expect(resolved.car.id).toBe(r.cars.street);
    }
  });

  it('selectRivals is deterministic per seed, varies across seeds, and maximizes class car variety', () => {
    const a = selectRivals({ count: 5, carClass: 'street', seed: 101 });
    const b = selectRivals({ count: 5, carClass: 'street', seed: 101 });
    const c = selectRivals({ count: 5, carClass: 'street', seed: 202 });

    expect(a.map(r => r.id)).toEqual(b.map(r => r.id));
    expect(a.map(r => r.id)).not.toEqual(c.map(r => r.id));
    expect(new Set(a.map(r => r.cars.street)).size).toBe(5);

    const seven = selectRivals({ count: 7, carClass: 'tuner', seed: 777 });
    expect(seven).toHaveLength(7);
    expect(new Set(seven.map(r => r.id)).size).toBe(7);
    expect(new Set(seven.map(r => r.cars.tuner)).size).toBe(5);
  });

  it('supports up to 7 rivals in Race mode without giving any rival autopilot skill (>= 1)', () => {
    const setup = MODES[0].toRaceSetup({
      trackId: 'c1-shinkai-bay',
      players: [{ index: 0, loadout: { carId: 'shinkai-rs', slots: {} } }],
      options: { rivals: 7, difficulty: 'normal', laps: 3 },
    });
    expect(setup.entrants).toHaveLength(8);
    const rivals = setup.entrants.filter(e => e.driver !== 'player');
    expect(rivals).toHaveLength(7);
    for (const r of rivals) {
      if (r.driver !== 'player') {
        expect(r.driver.ai.skill).toBeLessThan(1);
        expect(r.driver.ai.style).toBeDefined();
      }
      expect(r.rivalId).toBeDefined();
      expect(r.label).toBeDefined();
    }
    for (let k = 0; k < 7; k++) {
      expect(gridSlot(k, 8, 0, 1).skill).toBeLessThan(1);
    }
  });
});

describe('AI driving personalities', () => {
  it('differentiates rival driving styles deterministically on a circuit', () => {
    const runStyle = (style: DrivingStyleId) => {
      const setup = {
        trackId: 'c1-shinkai-bay',
        mode: 'race' as const,
        difficulty: 'normal' as const,
        laps: 1,
        seed: 1337,
        entrants: [
          { driver: { ai: { skill: 0.94, style } }, rivalId: 'test-rival', label: 'TEST', carId: 'shinkai-rs' },
          { driver: 'player' as const, playerIndex: 0, carId: 'shinkai-rs' },
        ],
      };
      const world = buildRaceWorld(setup);
      try {
        const rivalCar = world.cars[0];
        expect(rivalCar.driver).toBeInstanceOf(AIDriver);
        expect(rivalCar.driver?.personality?.id).toBe(style);
        const bus = new EventBus<GameEvents>();
        const systems = createStepSystems(world, bus, () => emptyInput());
        const dt = 1 / 120;
        let nitroTicks = 0;
        for (let step = 0; step < 120 * 25; step++) {
          stepWorld(world, systems, dt);
          if (rivalCar.phys.boosting) nitroTicks++;
        }
        return {
          s: rivalCar.phys.proj.s,
          nitroTicks,
          x: rivalCar.phys.x,
          z: rivalCar.phys.z,
        };
      } finally {
        world.physics.free();
      }
    };

    const charger1 = runStyle('charger');
    const charger2 = runStyle('charger');
    const surgeon = runStyle('surgeon');

    // Bit-identical determinism for the same style + seed.
    expect(charger1).toEqual(charger2);
    // Distinct styles produce meaningfully different trajectories/runs.
    expect(charger1.s).not.toBe(surgeon.s);
  });

  it('resets catchupRevision to -1 in clearCatchup() and across driver.reset()', () => {
    const world = buildRaceWorld({
      trackId: 'c1-shinkai-bay',
      mode: 'race',
      difficulty: 'normal',
      laps: 1,
      seed: 42,
      entrants: [
        { driver: { ai: { skill: 0.94, style: 'charger' } }, rivalId: 'test-rival', label: 'TEST', carId: 'shinkai-rs' },
        { driver: 'player', playerIndex: 0, carId: 'shinkai-rs' },
      ],
    });
    try {
      const rival = world.cars[0];
      const driver = rival.driver!;
      const revOf = () => (driver as unknown as { catchupRevision: number }).catchupRevision;
      expect(revOf()).toBe(-1);

      // Update catchup on the current placement revision so catchup pressure and revision are active.
      driver.updateCatchup(rival.phys, 250, 1);
      expect(driver.catchupPressure).toBeGreaterThan(0);
      expect(revOf()).toBe(rival.phys.placementRevision);

      // clearCatchup() must reset both pressure and catchupRevision back to -1 (matching clearDifficulty()).
      driver.clearCatchup();
      expect(driver.catchupPressure).toBe(0);
      expect(revOf()).toBe(-1);

      // Re-arm and verify reset() also clears catchupRevision cleanly across restarts.
      driver.updateCatchup(rival.phys, 250, 1);
      expect(revOf()).toBe(rival.phys.placementRevision);
      driver.reset();
      expect(driver.catchupPressure).toBe(0);
      expect(revOf()).toBe(-1);
    } finally {
      world.physics.free();
    }
  });
});
