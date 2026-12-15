import { getCar, ROSTER } from '../../car/cars';
import { PAINTS, type CarLoadout } from '../../car/customization';
import { buildMultiplayerSetup } from '../../game/raceSetup';
import { PLAYER_ACCENTS, SPLIT_PLAYER_PRESETS } from '../../input/splitBindings';
import { loadoutFor } from '../../meta/garage';
import { difficulties, type DifficultySetting } from '../../meta/settings';
import { LOOK_PRESET_IDS, type LookPresetId } from '../../render/lookPresets';
import type { SplitLayout } from '../../render/viewports';
import { getTrackDef, TRACKS } from '../../tracks/registry';
import type { Screen } from '../stack';
import { button, el, list, option, screen } from '../widgets';
import {
  applyFairPlayLoadout,
  attachPaintSwatch,
  connectedGamepadIndices,
  createCarMiniStats,
  createTrackPreview,
  LOOK_LABELS,
} from './mpWidgets';

export interface SplitSetupDraft {
  trackId?: string;
  playerCount: number;
  aiCount: number;
  laps?: number;
  difficulty?: DifficultySetting;
  look: LookPresetId;
  splitLayout: SplitLayout;
  mpCatchup: boolean;
  stockFairPlay: boolean;
  playerChoices: { carId: string; paintId: string }[];
}

function defaultDraft(): SplitSetupDraft {
  const roster = ROSTER.map((id) => getCar(id));
  return {
    playerCount: 2,
    aiCount: 4,
    look: 'night',
    splitLayout: 'horizontal',
    mpCatchup: false,
    stockFairPlay: true,
    playerChoices: [0, 1, 2, 3].map((idx) => ({
      carId: roster[idx % roster.length].id,
      paintId: PAINTS[(idx * 2) % PAINTS.length].id,
    })),
  };
}

let savedDraft: SplitSetupDraft = defaultDraft();

export function getSplitSetupDraft(): SplitSetupDraft {
  return savedDraft;
}

export function resetSplitSetupDraft(): void {
  savedDraft = defaultDraft();
}

const SPLIT_HELP = {
  players: 'Number of local human racers (2–4). 3–4 players work best with gamepads.',
  ai: 'Add AI rivals up to an 8-car grid alongside local players.',
  track: 'Circuit layout. Right panel previews route map and elevation.',
  laps: 'Race distance in laps.',
  difficulty: 'Skill level of AI rivals.',
  look: 'Time of day updates live showroom lighting.',
  layout: '2-player screen split: Top / Bottom or Left / Right.',
  rules: 'Stock Equal keeps cosmetics & balances tunes; Garage Builds uses owned upgrades.',
  catchup: 'Bounded catch-up keeps AI rivals competitive without unfair rubber-banding.',
  start: 'Launch local splitscreen with the selected cars and rules.',
} as const;

export function splitSetup(): Screen {
  const roster = ROSTER.map((id) => getCar(id));
  let cleanupPads: (() => void) | null = null;

  const scr = screen('board split-setup pre-race', 'Local Splitscreen', (body, ctx) => {
    const selectableTracks = TRACKS.filter((t) => t.selectable || ctx.dev);
    let trackId = selectableTracks.find((t) => t.id === (savedDraft.trackId ?? ctx.trackId))?.id ?? selectableTracks[0].id;
    let playerCount = savedDraft.playerCount;
    let aiCount = savedDraft.aiCount;
    let laps = savedDraft.laps ?? ctx.options.laps ?? getTrackDef(trackId).defaultLaps;
    let difficulty: DifficultySetting = savedDraft.difficulty ?? ctx.settings.defaultDifficulty;
    let look: LookPresetId = savedDraft.look;
    let splitLayout: SplitLayout = savedDraft.splitLayout;
    let mpCatchup = savedDraft.mpCatchup;
    let stockFairPlay = savedDraft.stockFairPlay;
    let previewedPlayer = 0;
    const playerChoices = savedDraft.playerChoices;
    const helpBar = el('p', 'option-help', SPLIT_HELP.start);

    const syncDraft = () => {
      savedDraft.trackId = trackId;
      savedDraft.playerCount = playerCount;
      savedDraft.aiCount = aiCount;
      savedDraft.laps = laps;
      savedDraft.difficulty = difficulty;
      savedDraft.look = look;
      savedDraft.splitLayout = splitLayout;
      savedDraft.mpCatchup = mpCatchup;
      savedDraft.stockFairPlay = stockFairPlay;
    };

    const buildPlayerLoadout = (playerIdx: number): CarLoadout => {
      const ch = playerChoices[playerIdx];
      const baseSlots = playerIdx === 0
        ? { ...loadoutFor(ctx.garage, ch.carId).slots, paint: ch.paintId }
        : { paint: ch.paintId };
      return applyFairPlayLoadout({ carId: ch.carId, slots: baseSlots }, stockFairPlay);
    };

    const trackPreview = createTrackPreview();
    const sideCard = el('aside', 'mp-card');
    const rosterHead = el('div', 'mp-roster-head');
    const colHint = el('span', 'mp-col-hint');
    colHint.append(el('kbd', 'key', 'Q / E'), el('kbd', 'pad', 'LB / RB'), 'Switch panel');
    rosterHead.append(el('h2', '', 'Players & Controls'), colHint);
    const rosterBox = el('div', 'mp-roster');
    const noteEl = el('p', 'mp-note');
    sideCard.append(trackPreview.root, rosterHead, rosterBox, noteEl);

    interface RowWidgets {
      card: HTMLDivElement;
      previewTag: HTMLSpanElement;
      padMeta: HTMLElement;
      miniStats: ReturnType<typeof createCarMiniStats>;
    }
    let rowWidgets: RowWidgets[] = [];

    const setPreviewPlayer = (idx: number) => {
      previewedPlayer = Math.max(0, Math.min(playerCount - 1, idx));
      ctx.preview(buildPlayerLoadout(previewedPlayer), 'home');
      rowWidgets.forEach((w, i) => {
        const active = i === previewedPlayer;
        w.card.classList.toggle('previewing', active);
        w.previewTag.hidden = !active;
      });
    };

    const syncPadStatus = () => {
      const pads = connectedGamepadIndices();
      rowWidgets.forEach((w, i) => {
        const kb = SPLIT_PLAYER_PRESETS[i]?.summary ?? '';
        const padIdx = pads[i];
        w.padMeta.replaceChildren();
        if (padIdx !== undefined) {
          w.padMeta.append(el('span', 'mp-pad-badge', `Pad ${padIdx + 1}`), el('span', '', kb));
        } else {
          w.padMeta.textContent = kb;
        }
      });
    };

    const syncAllStats = () => {
      rowWidgets.forEach((w, i) => w.miniStats.update(buildPlayerLoadout(i), stockFairPlay));
      setPreviewPlayer(previewedPlayer);
    };

    const refreshRoster = () => {
      rosterBox.replaceChildren();
      rosterBox.classList.toggle('compact-grid', playerCount >= 3);
      rowWidgets = [];
      for (let i = 0; i < playerCount; i++) {
        const ch = playerChoices[i];
        const card = el('div', 'mp-player-row');
        card.style.setProperty('--p-accent', PLAYER_ACCENTS[i]);

        const head = el('div', 'mp-player-head');
        const badgeWrap = el('div', 'mp-badge-group');
        const badge = el('span', 'mp-pbadge', `P${i + 1}`);
        const previewTag = el('span', 'mp-preview-tag', 'Preview');
        previewTag.hidden = i !== previewedPlayer;
        badgeWrap.append(badge, previewTag);
        const padMeta = el('small', 'mp-pad-meta', '');
        head.append(badgeWrap, padMeta);

        const miniStats = createCarMiniStats();
        miniStats.update(buildPlayerLoadout(i), stockFairPlay);

        const controls = el('div', 'mp-player-opts');
        const carOpt = option('Car', roster.map((c) => c.id), ch.carId, (val) => {
          ch.carId = val;
          miniStats.update(buildPlayerLoadout(i), stockFairPlay);
          setPreviewPlayer(i);
        }, (id) => getCar(id).name);
        carOpt.addEventListener('focus', () => setPreviewPlayer(i));

        let syncSwatch: ((id: string) => void) | undefined;
        const paintOpt = option('Paint', PAINTS.map((p) => p.id), ch.paintId, (val) => {
          ch.paintId = val;
          syncSwatch?.(val);
          setPreviewPlayer(i);
        }, (id) => PAINTS.find((p) => p.id === id)?.name ?? id);
        syncSwatch = attachPaintSwatch(paintOpt, ch.paintId);
        paintOpt.addEventListener('focus', () => setPreviewPlayer(i));

        controls.append(carOpt, paintOpt);
        card.append(head, controls, miniStats.root);
        rosterBox.append(card);
        rowWidgets.push({ card, previewTag, padMeta, miniStats });
      }
      syncPadStatus();
      setPreviewPlayer(Math.min(previewedPlayer, playerCount - 1));
      noteEl.textContent = playerCount >= 3
        ? 'Note: 3–4 players on one keyboard may drop keys due to hardware rollover; use gamepads or Online Rooms for 3–4 KB/M players.'
        : 'Tip: Focus any player’s Car or Paint to preview it in the 3D showroom. Gamepads auto-assign to P1–P4.';
    };

    const maxAi = () => Math.max(0, Math.min(6, 8 - playerCount));
    const clampAi = () => { if (aiCount > maxAi()) aiCount = maxAi(); };

    let aiRow: ReturnType<typeof option<number>>;
    let layoutRow: ReturnType<typeof option<SplitLayout>>;

    const trackRow = option('Track', selectableTracks.map((t) => t.id), trackId, (id) => {
      trackId = id;
      trackPreview.update(trackId, look);
      syncDraft();
    }, (id) => getTrackDef(id).name);
    trackRow.onfocus = () => { helpBar.textContent = SPLIT_HELP.track; };

    const playersRow = option('Players', [2, 3, 4] as const, playerCount, (n) => {
      playerCount = n;
      clampAi();
      aiRow.set(aiCount);
      layoutRow.disabled = playerCount !== 2;
      layoutRow.hidden = playerCount !== 2;
      syncDraft();
      refreshRoster();
    }, (n) => `${n} Players`);
    playersRow.onfocus = () => { helpBar.textContent = SPLIT_HELP.players; };

    aiRow = option('AI Rivals', [0, 1, 2, 3, 4, 5, 6] as const, aiCount, (n) => {
      aiCount = Math.min(n, maxAi());
      syncDraft();
    }, (n) => (n === 0 ? 'None (PvP)' : `${Math.min(n, maxAi())} AI`));
    aiRow.onfocus = () => { helpBar.textContent = SPLIT_HELP.ai; };

    const lapsRow = option('Laps', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const, laps, (n) => {
      laps = n;
      syncDraft();
    });
    lapsRow.onfocus = () => { helpBar.textContent = SPLIT_HELP.laps; };

    const diffRow = option('Difficulty', difficulties, difficulty, (d) => {
      difficulty = d;
      syncDraft();
    });
    diffRow.onfocus = () => { helpBar.textContent = SPLIT_HELP.difficulty; };

    const lookRow = option('Time of Day', LOOK_PRESET_IDS, look, (l) => {
      look = l;
      ctx.setLook?.(l);
      trackPreview.update(trackId, look);
      syncDraft();
    }, (l) => LOOK_LABELS[l]);
    lookRow.onfocus = () => { helpBar.textContent = SPLIT_HELP.look; };

    layoutRow = option('2P Split', ['horizontal', 'vertical'] as const, splitLayout, (l) => {
      splitLayout = l;
      syncDraft();
    }, (l) => (l === 'horizontal' ? 'Top / Bottom' : 'Left / Right'));
    layoutRow.disabled = playerCount !== 2;
    layoutRow.hidden = playerCount !== 2;
    layoutRow.onfocus = () => { helpBar.textContent = SPLIT_HELP.layout; };

    const rulesRow = option('Car Rules', [true, false] as const, stockFairPlay, (fair) => {
      stockFairPlay = fair;
      syncDraft();
      syncAllStats();
    }, (fair) => (fair ? 'Stock Equal' : 'Garage Builds'));
    rulesRow.onfocus = () => { helpBar.textContent = SPLIT_HELP.rules; };

    const catchupRow = option('AI Catch-Up', [false, true] as const, mpCatchup, (v) => {
      mpCatchup = v;
      syncDraft();
    });
    catchupRow.onfocus = () => { helpBar.textContent = SPLIT_HELP.catchup; };

    const startBtn = button('Start Race', () => {
      clampAi();
      syncDraft();
      ctx.start(buildMultiplayerSetup({
        trackId,
        players: playerChoices.slice(0, playerCount).map((ch, idx) => ({
          label: `P${idx + 1}`,
          carId: ch.carId,
          loadout: buildPlayerLoadout(idx),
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
    startBtn.onfocus = () => { helpBar.textContent = SPLIT_HELP.start; };

    const onPadChange = () => syncPadStatus();
    window.addEventListener('gamepadconnected', onPadChange);
    window.addEventListener('gamepaddisconnected', onPadChange);
    cleanupPads = () => {
      window.removeEventListener('gamepadconnected', onPadChange);
      window.removeEventListener('gamepaddisconnected', onPadChange);
    };

    trackPreview.update(trackId, look);
    ctx.setLook?.(look);
    refreshRoster();

    const controlsCol = el('section', 'pre-race-controls');
    const scrollBox = el('div', 'pre-race-scroll');
    scrollBox.append(list(playersRow, aiRow, trackRow, lapsRow, diffRow, lookRow, layoutRow, rulesRow, catchupRow));
    const ctaBox = el('div', 'pre-race-cta');
    ctaBox.append(startBtn);
    controlsCol.append(scrollBox, helpBar, ctaBox);

    const gridWrap = el('div', 'pre-race-grid');
    gridWrap.append(controlsCol, sideCard);
    body.append(gridWrap);
  }, undefined, {
    hints: [
      { key: '←/→', pad: 'D-Pad', text: 'Adjust' },
      { key: 'Q/E', pad: 'LB/RB', text: 'Switch panel' },
    ],
  });

  return {
    mount: scr.mount,
    onInput: scr.onInput,
    unmount() {
      cleanupPads?.();
      cleanupPads = null;
      scr.unmount();
    },
  };
}
