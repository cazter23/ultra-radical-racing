import { getCar, ROSTER } from '../../car/cars';
import { PAINTS } from '../../car/customization';
import { buildMultiplayerSetup } from '../../game/raceSetup';
import { PLAYER_ACCENTS, SPLIT_PLAYER_PRESETS } from '../../input/splitBindings';
import { LOOK_PRESET_IDS, type LookPresetId } from '../../render/lookPresets';
import type { SplitLayout } from '../../render/viewports';
import { getTrackDef, TRACKS } from '../../tracks/registry';
import { difficulties, type DifficultySetting } from '../../meta/settings';
import { button, el, list, option, screen } from '../widgets';

const LOOK_LABELS: Record<LookPresetId, string> = {
  daylight: 'Daylight',
  goldenHour: 'Golden Hour',
  dusk: 'Dusk',
  night: 'Night',
};

export function splitSetup() {
  let playerCount = 2;
  let aiCount = 4;
  let laps = 3;
  let difficulty: DifficultySetting = 'normal';
  let look: LookPresetId = 'night';
  let splitLayout: SplitLayout = 'horizontal';
  let mpCatchup = false;

  const roster = ROSTER.map((id) => getCar(id));
  const playerChoices = [0, 1, 2, 3].map((idx) => ({
    carId: roster[idx % roster.length].id,
    paintId: PAINTS[(idx * 2) % PAINTS.length].id,
  }));

  return screen('board split-setup', 'Local Splitscreen', (body, ctx) => {
    const selectableTracks = TRACKS.filter((t) => t.selectable || ctx.dev);
    let trackId = selectableTracks.find((t) => t.id === ctx.trackId)?.id ?? selectableTracks[0].id;
    laps = ctx.options.laps ?? getTrackDef(trackId).defaultLaps;
    difficulty = ctx.settings.defaultDifficulty;

    const sideCard = el('aside', 'mp-card');
    const rosterBox = el('div', 'mp-roster');
    const noteEl = el('p', 'mp-note');
    sideCard.append(el('h2', '', 'Players & Controls'), rosterBox, noteEl);

    const refreshRoster = () => {
      rosterBox.replaceChildren();
      for (let i = 0; i < playerCount; i++) {
        const ch = playerChoices[i];
        const card = el('div', 'mp-player-row');
        card.style.setProperty('--p-accent', PLAYER_ACCENTS[i]);

        const head = el('div', 'mp-player-head');
        const badge = el('span', 'mp-pbadge', `P${i + 1}`);
        const keys = el('small', '', SPLIT_PLAYER_PRESETS[i]?.summary ?? '');
        head.append(badge, keys);

        const controls = el('div', 'mp-player-opts');
        const carOpt = option('Car', roster.map((c) => c.id), ch.carId, (val) => {
          ch.carId = val;
          if (i === 0) ctx.preview({ carId: ch.carId, slots: { paint: ch.paintId } }, 'home');
        }, (id) => getCar(id).name);

        const paintOpt = option('Paint', PAINTS.map((p) => p.id), ch.paintId, (val) => {
          ch.paintId = val;
          if (i === 0) ctx.preview({ carId: ch.carId, slots: { paint: ch.paintId } }, 'home');
        }, (id) => PAINTS.find((p) => p.id === id)?.name ?? id);

        controls.append(carOpt, paintOpt);
        card.append(head, controls);
        rosterBox.append(card);
      }
      noteEl.textContent = playerCount >= 3
        ? 'Note: 3–4 players on one keyboard may drop keys due to hardware rollover; use gamepads or Multi-PC Rooms for 3–4 KB/M players.'
        : 'Tip: P1 uses WASD + L-Shift + Space (R reset). P2 uses Arrows + R-Shift + Enter (Bksp reset).';
    };

    const maxAi = () => Math.max(0, Math.min(6, 8 - playerCount));
    const clampAi = () => { if (aiCount > maxAi()) aiCount = maxAi(); };

    let aiRow: ReturnType<typeof option<number>>;
    let layoutRow: ReturnType<typeof option<SplitLayout>>;

    const trackRow = option('Track', selectableTracks.map((t) => t.id), trackId, (id) => {
      trackId = id;
    }, (id) => getTrackDef(id).name);

    const playersRow = option('Players', [2, 3, 4] as const, playerCount, (n) => {
      playerCount = n;
      clampAi();
      aiRow.select(aiCount);
      layoutRow.disabled = playerCount !== 2;
      refreshRoster();
    }, (n) => `${n} Players`);

    aiRow = option('AI Rivals', [0, 1, 2, 3, 4, 5, 6] as const, aiCount, (n) => {
      aiCount = Math.min(n, maxAi());
    }, (n) => (n === 0 ? 'None (PvP)' : `${Math.min(n, maxAi())} AI`));

    const lapsRow = option('Laps', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const, laps, (n) => {
      laps = n;
    });

    const diffRow = option('Difficulty', difficulties, difficulty, (d) => {
      difficulty = d;
    });

    const lookRow = option('Time of Day', LOOK_PRESET_IDS, look, (l) => {
      look = l;
      ctx.setLook?.(l);
    }, (l) => LOOK_LABELS[l]);

    layoutRow = option('2P Split', ['horizontal', 'vertical'] as const, splitLayout, (l) => {
      splitLayout = l;
    }, (l) => (l === 'horizontal' ? 'Top / Bottom' : 'Left / Right'));

    const catchupRow = option('AI Catch-Up', [false, true] as const, mpCatchup, (v) => {
      mpCatchup = v;
    });

    const startBtn = button('Start Race', () => {
      clampAi();
      ctx.start(buildMultiplayerSetup({
        trackId,
        players: playerChoices.slice(0, playerCount).map((ch, idx) => ({
          label: `P${idx + 1}`,
          carId: ch.carId,
          loadout: { carId: ch.carId, slots: { paint: ch.paintId } },
        })),
        aiCount,
        laps,
        difficulty,
        look,
        mpCatchup,
        splitLayout,
      }));
    }, 'primary');
    startBtn.autofocus = true;

    ctx.preview({ carId: playerChoices[0].carId, slots: { paint: playerChoices[0].paintId } }, 'home');
    ctx.setLook?.(look);
    refreshRoster();

    body.append(
      list(playersRow, aiRow, trackRow, lapsRow, diffRow, lookRow, layoutRow, catchupRow, startBtn),
      sideCard,
    );
  });
}
