// Node-safe fixed-step Ace duel rules (docs/TRACK_ACES_SPEC.md §4.2). One system serves all four rules:
//   sprint      first across the line wins (this is also every rule's finish-line tiebreaker)
//   gap         armed after the leader's first `ACE_DUEL.armDistanceM`; +/- `gapTargetM` ends the duel at once
//   clean-line  a wall hit above `ACE_DUEL.wallImpactMin` drains `wallNitroPenalty` of that car's tank
//   express     both cars refill nitro `nitroGainScale` times faster (`CarPhysics.nitroGain`)
// Gaps use the race system's confirmed, unwrapped progress, so lap wraps and unconfirmed shortcuts behave as
// they do for standings. Everything resets on restart (`world.resetHooks`) and in `dispose()`.
import type { GameBus } from '../events';
import { NetworkRoute } from '../../track/NetworkRoute';
import { ACE_DUEL } from '../raceConfig';
import type { AceDuelConfig } from '../raceSetup';
import type { AceDuelRuleId } from '../turf';
import type { System } from '../system';
import type { CarEntity, World } from '../world';

export interface AceDuelState {
  readonly rule: AceDuelRuleId;
  readonly player: CarEntity;
  readonly ace: CarEntity;
  /** Gap Battle only: set once the leading car is `ACE_DUEL.armDistanceM` past the line. */
  armed: boolean;
  /** Signed confirmed progress, player minus Ace (m). Positive means the player leads. */
  gapM: number;
  /** Gap Battle breakout distance, else null. */
  gapTargetM: number | null;
  winner: 'player' | 'ace' | null;
  reason: 'gap' | 'finish' | null;
  /** Clean Line wall penalties applied to each car this race. */
  wallPenalties: { player: number; ace: number };
}

export function aceDuelSystem(world: World, bus: GameBus, config: AceDuelConfig): System {
  const player = world.player;
  const ace = world.cars.find(c => c.role === 'rival' && c.rivalId === config.aceId)
    ?? world.cars.find(c => c.role === 'rival');
  if (!ace) throw new Error('An Ace duel needs the Ace on the grid');

  const state: AceDuelState = {
    rule: config.rule,
    player,
    ace,
    armed: false,
    gapM: 0,
    gapTargetM: config.rule === 'gap' ? config.gapTargetM ?? ACE_DUEL.defaultGapTargetM : null,
    winner: null,
    reason: null,
    wallPenalties: { player: 0, ace: 0 },
  };
  world.aceDuel = state;

  function applyNitroGain() {
    const gain = config.nitroGainScale ?? 1;
    player.phys.nitroGain = gain;
    ace!.phys.nitroGain = gain;
  }

  function reset() {
    state.armed = false;
    state.gapM = 0;
    state.winner = null;
    state.reason = null;
    state.wallPenalties.player = 0;
    state.wallPenalties.ace = 0;
    applyNitroGain();
  }
  reset();
  world.resetHooks.push(reset);

  function decide(winner: 'player' | 'ace', reason: 'gap' | 'finish') {
    state.winner = winner;
    state.reason = reason;
    // A Gap Battle breakout ends the race on the spot; a line finish lets the normal finish flow run.
    if (reason === 'gap' && world.race) world.race.forceFinish = true;
    bus.emit('duelFinish', { winner, reason, gapM: state.gapM, player, ace: ace! });
  }

  const offWall = bus.on('wallHit', ({ car, impact }) => {
    if (config.rule !== 'clean-line' || (car !== player && car !== ace)) return;
    if (world.race?.phase !== 'racing' || state.winner || impact < ACE_DUEL.wallImpactMin) return;
    const penalty = config.wallNitroPenalty ?? ACE_DUEL.defaultWallNitroPenalty;
    const before = car.phys.nitro;
    car.phys.nitro = Math.max(0, before - penalty);
    state.wallPenalties[car === player ? 'player' : 'ace']++;
    bus.emit('cleanPenalty', { car, drained: before - car.phys.nitro });
  });

  /**
   * Confirmed race progress. On 3D routes a car's route position (and so its progress) freezes in flight and
   * catches up at touchdown, which would swing a 75 m gap by a whole jump; carrying the flown distance keeps it
   * continuous.
   */
  function progressOf(car: CarEntity, progress: number): number {
    const p = car.phys;
    return world.track instanceof NetworkRoute && p.airborne ? progress + p.airTime * p.speed : progress;
  }

  return {
    step() {
      const race = world.race;
      if (!race || race.phase !== 'racing') return;
      const p = race.cars.get(player);
      const a = race.cars.get(ace);
      if (!p || !a) return;
      const pp = progressOf(player, p.progress);
      const ap = progressOf(ace, a.progress);
      state.gapM = pp - ap;
      if (state.winner) return;

      if (p.finishTime !== null || a.finishTime !== null) {
        const pf = p.finishTime ?? Infinity;
        const af = a.finishTime ?? Infinity;
        decide(pf < af || (pf === af && p.position < a.position) ? 'player' : 'ace', 'finish');
        return;
      }
      if (state.gapTargetM === null) return;
      if (!state.armed && Math.max(pp, ap) >= ACE_DUEL.armDistanceM) state.armed = true;
      if (!state.armed) return;
      if (state.gapM >= state.gapTargetM) decide('player', 'gap');
      else if (state.gapM <= -state.gapTargetM) decide('ace', 'gap');
    },
    dispose() {
      offWall();
      player.phys.nitroGain = 1;
      ace.phys.nitroGain = 1;
      if (world.aceDuel === state) delete world.aceDuel;
    },
  };
}
