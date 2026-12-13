import { afterEach, expect, it } from 'vitest';
import { CATCHUP, DDA } from '../src/ai/aiConfig';
import reference from '../src/ai/ddaReference.json';
import type { DdaDiagnostics } from '../src/ai/dda';
import { buildRaceWorld, defaultRaceSetup } from '../src/game/raceSetup';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { EventBus } from '../src/game/events';
import { emptyInput } from '../src/input/Keyboard';
const savedCatchup = { ...CATCHUP }, savedDda = { ...DDA };
afterEach(() => { Object.assign(CATCHUP, savedCatchup); Object.assign(DDA, savedDda); });

it.each([42, 1234, 991122])('seed %i: solo pace ceiling and synthetic 40.8s pace pressure remain safe', seed => {
  for (const mode of ['baseline', 'maximum', 'synthetic'] as const) {
    CATCHUP.enabled = mode !== 'baseline'; DDA.enabled = mode !== 'baseline';
    const setup = defaultRaceSetup({ trackId: 'c1-shinkai-bay', seed, laps: 3 });
    setup.entrants = [{ driver: { ai: { skill: 0.94 } } }, { driver: 'player' }];
    const w = buildRaceWorld(setup);
    try {
      const rival = w.cars[0], state = () => w.race!.cars.get(rival)!;
      const systems = createStepSystems(w, new EventBus(), emptyInput, { countdown: false, laps: 3 });
      // Ghost pace fixture: never claim these progress updates are a human-input replay.
      // Keep sector proportions, scale to 40.8s and allow 3s for the standing start.
      const ghostProgress = (time: number) => {
        let t = Math.max(0, time - 3), lap = Math.floor(t / 40.8); t %= 40.8;
        const sum = reference.seconds.reduce((a, b) => a + b, 0);
        let sector = 0;
        while (sector < 7 && t >= reference.seconds[sector] * 40.8 / sum) t -= reference.seconds[sector++] * 40.8 / sum;
        return (lap + (sector + t / (reference.seconds[sector] * 40.8 / sum)) / 8) * w.track.length;
      };
      systems.splice(systems.length - 1, 0, { step() {
        const player = w.race!.cars.get(w.player)!;
        player.progress = mode === 'synthetic' ? ghostProgress(w.race!.elapsed) : state().progress + 240;
        player.finishTime = null;
      } });
      let walls = 0, resets = 0, badLaunches = 0, wasAir = false;
      const place = rival.phys.placeAt.bind(rival.phys);
      rival.phys.placeAt = (s, lat) => { resets++; place(s, lat); };
      for (let n = 0; n < 120 * 170 && state().finishTime === null; n++) {
        if (mode === 'maximum') { const d = w.dda as DdaDiagnostics; d.requested = 1; d.eligible = true; }
        const s = rival.phys.s;
        stepWorld(w, systems, 1 / 120);
        if (rival.phys.touchingWall) walls++;
        if (rival.phys.airborne && !wasAir && !w.track.isJumpAt?.(s + 2)) badLaunches++;
        wasAir = rival.phys.airborne;
      }
      const laps = state().lapTimes;
      console.log('Competitive pace', { seed, mode, laps, finish: state().finishTime, walls, resets, badLaunches });
      expect(laps).toHaveLength(3); expect(walls).toBe(0); expect(resets).toBe(0); expect(badLaunches).toBe(0);
      // Normal now earns its pace without assistance. Full assistance must remain a small,
      // safe improvement; the previous 40.5–41.5 s assisted target described the old 82 baseline.
      const cleanMean = laps.slice(1).reduce((a, b) => a + b, 0) / 2;
      if (mode === 'baseline') { expect(cleanMean).toBeGreaterThan(41); expect(cleanMean).toBeLessThan(43); }
      if (mode === 'maximum') { expect(cleanMean).toBeGreaterThan(40); expect(cleanMean).toBeLessThan(42); }
      // Continuous 40.8s pace is tougher than the reported race average. Require a rival
      // to remain within five seconds over three laps, rather than guaranteeing a win.
      if (mode === 'synthetic') expect(state().finishTime!).toBeLessThan(3 + 3 * 40.8 + 5);
    } finally { w.physics.free(); }
  }
}, 120_000);
