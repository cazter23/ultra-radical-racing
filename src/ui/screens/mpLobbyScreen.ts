import { carRatings, getCar, ROSTER } from '../../car/cars';
import { PAINTS, resolveLoadout, TUNE_SLOTS, type CarLoadout } from '../../car/customization';
import { PLAYER_ACCENTS } from '../../input/splitBindings';
import { loadoutFor } from '../../meta/garage';
import { difficulties, type DifficultySetting } from '../../meta/settings';
import type { LobbyConfig, RoomState } from '../../net/protocol';
import type { RelayClient } from '../../net/RelayClient';
import { LOOK_PRESET_IDS, type LookPresetId } from '../../render/lookPresets';
import { getTrackDef, TRACKS } from '../../tracks/registry';
import { battleCar } from '../battlePrint';
import { layout } from '../circuit';
import { getCircuitUiMeta } from '../circuitMeta';
import { panorama } from '../courseArt';
import { garageTelemetry } from '../garageWorkshop';
import type { Screen } from '../stack';
import { button, el, list, option, screen } from '../widgets';
import { buildRoomInviteUrl, closeActiveRelay, launchOnlineRace } from './mpSession';
import { applyFairPlayLoadout, attachPaintSwatch, carSpecSummary, LOOK_LABELS, paintHex } from './mpWidgets';

const LOBBY_HELP = {
  track: 'Circuit layout. Route map, length & elevation sync live for everyone.',
  laps: 'Race distance in laps.',
  difficulty: 'Skill level of AI rivals.',
  look: 'Time of day updates lighting for the whole room.',
  ai: 'Add AI rivals up to an 8-car total grid.',
  rules: 'Stock Equal keeps cosmetics & equalizes tunes; Garage Builds uses owned upgrades.',
  catchup: 'Keeps trailing AI rivals within striking distance without unfair rubber-banding.',
  start: 'Launch the online race once all connected guests mark Ready.',
} as const;

const MAX_SLOTS = 4;

interface RouteStageHandle {
  root: HTMLDivElement;
  update: (trackId: string, look: LookPresetId) => void;
}

function createRouteStage(): RouteStageHandle {
  const root = el('div', 'mp-route-stage');
  const panoEl = el('div', 'mp-route-pano');
  const head = el('div', 'mp-route-head');
  const nameEl = el('strong', '', '');
  const codeEl = el('span', '', '');
  head.append(nameEl, codeEl);
  const svgWrap = el('div', 'mp-route-svg');
  const sub = el('div', 'mp-route-sub');
  const elevEl = el('span', '', '');
  const lookEl = el('b', '', '');
  sub.append(elevEl, lookEl);
  root.append(panoEl, head, svgWrap, sub);

  let lastKey = '';
  const update = (trackId: string, look: LookPresetId) => {
    const key = `${trackId}:${look}`;
    if (key === lastKey) return;
    lastKey = key;
    const def = getTrackDef(trackId);
    const data = layout(def);
    const code = getCircuitUiMeta(def.id)?.wordmark.code ?? def.id.slice(0, 2).toUpperCase();
    const elev = Math.round(Math.max(...data.heights) - Math.min(...data.heights));
    panoEl.innerHTML = panorama(def, look);
    nameEl.textContent = def.name;
    codeEl.textContent = `${code} · ${data.km} KM`;
    elevEl.textContent = elev > 1 ? `ELEV ${elev} M` : 'FLAT CIRCUIT';
    lookEl.textContent = (LOOK_LABELS[look] ?? look).toUpperCase();

    const branches = data.branches
      .map((d) => `<path d="${d}" stroke="#ffae51" stroke-width="7" fill="none" stroke-linejoin="round"/>`)
      .join('');
    const [sx, sy] = data.start;
    svgWrap.innerHTML = `<svg viewBox="0 0 300 300" aria-hidden="true">
      <path d="${data.path}" stroke="#12233b" stroke-width="18" fill="none" stroke-linejoin="round"/>
      ${branches}
      <path d="${data.path}" stroke="#2ce6ff" stroke-width="8" fill="none" stroke-linejoin="round"/>
      <circle cx="${sx}" cy="${sy}" r="11" fill="#ffe334" stroke="#060c17" stroke-width="4"/>
    </svg>`;
  };

  return { root, update };
}

interface TowerSlotHandle {
  row: HTMLDivElement;
  posEl: HTMLDivElement;
  bodySlot: HTMLDivElement;
  mode: 'empty' | 'peer';
  carKey: string;
  nameEl?: HTMLDivElement;
  subEl?: HTMLDivElement;
  carEl?: HTMLDivElement;
  pingWrap?: HTMLDivElement;
  sigBars?: HTMLSpanElement;
  pingText?: HTMLSpanElement;
  ledEl?: HTMLDivElement;
  emptyCodeEl?: HTMLElement;
}

function createTowerSlot(index: number): TowerSlotHandle {
  const row = el('div', 'mp-t-row empty');
  const posEl = el('div', 'mp-t-pos', String(index + 1).padStart(2, '0'));
  const bodySlot = el('div', 'mp-t-empty-label');
  const emptyCodeEl = el('b', '', '----');
  const emptySub = el('span');
  emptySub.append('Share invite link or dial code ', emptyCodeEl);
  bodySlot.append(el('strong', '', 'OPEN CHANNEL SLOT'), emptySub);
  row.append(posEl, bodySlot);
  return { row, posEl, bodySlot, mode: 'empty', carKey: '', emptyCodeEl };
}

function setSlotToEmpty(slot: TowerSlotHandle, code: string) {
  if (slot.mode !== 'empty') {
    slot.row.className = 'mp-t-row empty';
    slot.row.style.removeProperty('--p-accent');
    slot.bodySlot.className = 'mp-t-empty-label';
    const emptyCodeEl = el('b', '', code);
    const emptySub = el('span');
    emptySub.append('Share invite link or dial code ', emptyCodeEl);
    slot.bodySlot.replaceChildren(el('strong', '', 'OPEN CHANNEL SLOT'), emptySub);
    slot.row.replaceChildren(slot.posEl, slot.bodySlot);
    slot.mode = 'empty';
    slot.carKey = '';
    slot.emptyCodeEl = emptyCodeEl;
    slot.nameEl = undefined;
    slot.subEl = undefined;
    slot.carEl = undefined;
    slot.pingWrap = undefined;
    slot.sigBars = undefined;
    slot.pingText = undefined;
    slot.ledEl = undefined;
  } else if (slot.emptyCodeEl) {
    slot.emptyCodeEl.textContent = code;
  }
}

function ensureSlotPeerDom(slot: TowerSlotHandle) {
  if (slot.mode === 'peer') return;
  slot.row.className = 'mp-t-row';
  slot.bodySlot.className = 'mp-t-id';
  const nameEl = el('div', 'mp-t-name');
  const subEl = el('div', 'mp-t-sub');
  slot.bodySlot.replaceChildren(nameEl, subEl);
  const carEl = el('div', 'mp-t-car');
  const pingWrap = el('div', 'mp-t-ping');
  const sigBars = el('span', 'mp-sig-bars');
  sigBars.innerHTML = '<i></i><i></i><i></i><i></i>';
  const pingText = el('span', '', '');
  pingWrap.append(sigBars, pingText);
  pingWrap.hidden = true;
  const ledEl = el('div', 'mp-t-led waiting', 'WAITING');
  slot.row.replaceChildren(slot.posEl, slot.bodySlot, carEl, pingWrap, ledEl);
  slot.mode = 'peer';
  slot.carKey = '';
  slot.nameEl = nameEl;
  slot.subEl = subEl;
  slot.carEl = carEl;
  slot.pingWrap = pingWrap;
  slot.sigBars = sigBars;
  slot.pingText = pingText;
  slot.ledEl = ledEl;
}

/** Shared Multi-PC Suzuka Electronic Timing Tower Lobby for Host & Guests. */
export function mpLobbyScreen(relay: RelayClient): Screen {
  let offState: (() => void) | null = null;
  let offErr: (() => void) | null = null;
  let copyTimer: number | null = null;
  let linkTimer: number | null = null;

  const scr = screen('mp-tower mp-lobby', 'Room Lobby', (body, ctx) => {
    const selectableTracks = TRACKS.filter((t) => t.selectable || ctx.dev);
    const roster = ROSTER.map((id) => getCar(id));
    const paintIds = PAINTS.map((p) => p.id);

    const statusLine = el('p', 'mp-tower-status', '');

    // Left Column: Circuit Route Telemetry + Match Rules
    const circuitCol = el('aside', 'mp-circuit-col');
    const routeStage = createRouteStage();
    const rulesHeader = el('div', 'mp-col-bar');
    const rulesTitle = el('span', '', 'MATCH TELEMETRY');
    const rulesRoleTag = el('span', '', '');
    rulesHeader.append(rulesTitle, rulesRoleTag);
    const rulesBody = el('div', 'mp-rules-scroll');
    const helpBar = el('p', 'mp-rule-help', LOBBY_HELP.start);
    circuitCol.append(routeStage.root, rulesHeader, rulesBody, helpBar);

    // Right Column: Channel Bar + 4-Row Suzuka Timing Tower
    const towerCol = el('section', 'mp-tower-col');
    const channelBar = el('header', 'mp-channel-bar');
    const freqReadout = el('div', 'mp-freq-readout');
    const codeValue = el('strong', '', `CH. ${relay.roomState?.code ?? '----'}`);
    const gridCount = el('span', 'mp-grid-count', '1 / 4 DRIVERS');
    freqReadout.append(el('small', '', 'FREQUENCY'), codeValue, gridCount);

    const linkBtn = button('COPY INVITE LINK', () => {
      const c = relay.roomState?.code ?? '';
      if (c && navigator.clipboard?.writeText) {
        const invite = buildRoomInviteUrl(location.href, c, ctx.settings.relayUrl);
        void navigator.clipboard.writeText(invite).then(() => {
          linkBtn.textContent = 'LINK COPIED!';
          if (linkTimer !== null) window.clearTimeout(linkTimer);
          linkTimer = window.setTimeout(() => {
            linkBtn.textContent = 'COPY INVITE LINK';
            linkTimer = null;
          }, 1600);
        });
      }
    }, 'mp-ch-btn primary-link');

    const copyBtn = button('COPY CODE', () => {
      const c = relay.roomState?.code ?? '';
      if (c && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(c).then(() => {
          copyBtn.textContent = 'COPIED!';
          if (copyTimer !== null) window.clearTimeout(copyTimer);
          copyTimer = window.setTimeout(() => {
            copyBtn.textContent = 'COPY CODE';
            copyTimer = null;
          }, 1600);
        });
      }
    }, 'mp-ch-btn');

    const leaveBtn = button('LEAVE ROOM', () => {
      closeActiveRelay();
      ctx.nav.pop();
    }, 'mp-ch-btn leave');

    const channelActions = el('div', 'mp-channel-actions');
    channelActions.append(linkBtn, copyBtn, leaveBtn);
    channelBar.append(freqReadout, channelActions);

    const timingRowsEl = el('div', 'mp-timing-rows');
    const slots = Array.from({ length: MAX_SLOTS }, (_, i) => createTowerSlot(i));
    timingRowsEl.append(...slots.map((s) => s.row));
    towerCol.append(channelBar, timingRowsEl);

    const mainLayout = el('div', 'mp-tower-layout');
    mainLayout.append(circuitCol, towerCol);

    // Unified Bottom Dock: Your Ride (Host & Guest!) + Live Stats + Launch Slab
    let latestState: RoomState | null = null;
    let lastLook: LookPresetId | null = null;
    let controlsRole: 'host' | 'guest' | null = null;
    let selfLoadout: CarLoadout = {
      carId: ctx.players[0].loadout.carId,
      slots: { ...ctx.players[0].loadout.slots },
    };

    const maxAiFor = (peerCount: number) => Math.max(0, Math.min(6, 8 - peerCount));
    const isFairPlay = (state: RoomState | null) => state?.config.stockFairPlay !== false;
    const updateConfig = (patch: Partial<LobbyConfig>) => {
      relay.sendJson({ type: 'lobby:config', config: patch });
    };

    const dock = el('section', 'mp-tower-dock');
    const rideWrap = el('div', 'mp-dock-ride');
    const rideKicker = el('div', 'mp-dock-kicker');
    const rideRoleLabel = el('b', '', 'YOUR RIDE');
    const rideRuleBadge = el('span', '', 'STOCK EQUAL');
    rideKicker.append(rideRoleLabel, rideRuleBadge);

    const statsWrap = el('div', 'mp-dock-stats');
    const statVals = {
      speed: el('b', '', '0'),
      accel: el('b', '', '0'),
      hand: el('b', '', '0'),
      drift: el('b', '', '0'),
      top: el('b', '', '0'),
    };
    const speedUnitLabel = ctx.settings.speedUnit === 'mph' ? 'MPH' : 'KM/H';
    for (const [label, node, extra] of [
      ['SPD', statVals.speed, ''],
      ['ACC', statVals.accel, ''],
      ['HND', statVals.hand, ''],
      ['DRF', statVals.drift, ''],
      [speedUnitLabel, statVals.top, ' speed'],
    ] as const) {
      const box = el('div', 'mp-dock-stat' + extra);
      box.append(el('small', '', label), node);
      statsWrap.append(box);
    }

    let lastStatsKey = '';
    const syncSelfStats = (loadout: CarLoadout, fair: boolean) => {
      const eff = applyFairPlayLoadout(loadout, fair);
      const resolved = resolveLoadout(eff);
      const key = `${eff.carId}:${fair}:${TUNE_SLOTS.map((k) => resolved.slots[k]).join(':')}`;
      if (key === lastStatsKey) return;
      lastStatsKey = key;
      const ratings = carRatings({ ...resolved.car, stats: resolved.stats });
      statVals.speed.textContent = String(ratings.speed);
      statVals.accel.textContent = String(ratings.acceleration);
      statVals.hand.textContent = String(ratings.handling);
      statVals.drift.textContent = String(ratings.drift);
      statVals.top.textContent = garageTelemetry(resolved.stats, ctx.settings.speedUnit).topSpeed.split(' ')[0];
      rideRuleBadge.textContent = fair ? 'STOCK EQUAL' : 'GARAGE BUILDS';
    };

    let syncPaintSwatch: ((id: string) => void) | undefined;
    const carOpt = option('Car', roster.map((c) => c.id), selfLoadout.carId, (carId) => {
      const garageBuild = loadoutFor(ctx.garage, carId);
      selfLoadout = { carId, slots: { ...garageBuild.slots, paint: selfLoadout.slots.paint ?? garageBuild.slots.paint } };
      relay.sendJson({ type: 'lobby:car', loadout: selfLoadout });
      syncSelfStats(selfLoadout, isFairPlay(latestState));
    }, (id) => getCar(id).name);

    const initPaint = selfLoadout.slots.paint ?? paintIds[0];
    const paintOpt = option('Paint', paintIds, initPaint, (paint) => {
      selfLoadout = { carId: selfLoadout.carId, slots: { ...selfLoadout.slots, paint } };
      relay.sendJson({ type: 'lobby:car', loadout: selfLoadout });
      syncPaintSwatch?.(paint);
    }, (id) => PAINTS.find((pt) => pt.id === id)?.name ?? id);
    syncPaintSwatch = attachPaintSwatch(paintOpt, initPaint);

    const pickers = el('div', 'mp-dock-pickers');
    pickers.append(carOpt, paintOpt);
    rideWrap.append(rideKicker, pickers);

    const launchSub = el('small', '', 'WAITING FOR PLAYERS');
    const launchMain = el('strong', '', 'START RACE ↗');
    const launchBtn = button('', () => {
      const state = latestState;
      if (!state) return;
      if (relay.peerId === state.hostId) {
        launchOnlineRace(relay, ctx, state);
      } else {
        const cur = state.peers.find((p) => p.peerId === relay.peerId);
        relay.sendJson({ type: 'lobby:ready', ready: !cur?.ready });
      }
    }, 'mp-launch-btn primary');
    launchBtn.append(launchSub, launchMain);
    launchBtn.onfocus = () => { helpBar.textContent = LOBBY_HELP.start; };

    dock.append(rideWrap, statsWrap, launchBtn);

    // Role-specific left-column controls (Host edits rules; Guest views clean telemetry brief)
    let hostControls: {
      trackRow: ReturnType<typeof option<string>>;
      lapsRow: ReturnType<typeof option<number>>;
      lookRow: ReturnType<typeof option<LookPresetId>>;
      aiRow: ReturnType<typeof option<number>>;
      diffRow: ReturnType<typeof option<DifficultySetting>>;
      rulesRow: ReturnType<typeof option<boolean>>;
      catchupRow: ReturnType<typeof option<boolean>>;
    } | null = null;
    let guestBrief: {
      lapsEl: HTMLElement;
      lookEl: HTMLElement;
      aiEl: HTMLElement;
      diffEl: HTMLElement;
      rulesEl: HTMLElement;
      catchupEl: HTMLElement;
    } | null = null;

    const ensureRoleControls = (state: RoomState, isHost: boolean) => {
      const nextRole = isHost ? 'host' : 'guest';
      if (controlsRole === nextRole) return;
      controlsRole = nextRole;
      hostControls = null;
      guestBrief = null;
      rulesBody.replaceChildren();
      rulesRoleTag.textContent = isHost ? 'HOST EDITS' : 'SET BY HOST';
      leaveBtn.textContent = isHost ? 'CLOSE ROOM' : 'LEAVE ROOM';
      rideRoleLabel.textContent = isHost ? 'YOUR RIDE · HOST' : 'YOUR RIDE · GUEST';

      if (isHost) {
        const trackRow = option('Circuit', selectableTracks.map((t) => t.id), state.config.trackId, (trackId) => updateConfig({ trackId }), (id) => getTrackDef(id).name);
        trackRow.onfocus = () => { helpBar.textContent = LOBBY_HELP.track; };
        const lapsRow = option('Laps', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const, state.config.laps, (laps) => updateConfig({ laps }));
        lapsRow.onfocus = () => { helpBar.textContent = LOBBY_HELP.laps; };
        const lookRow = option('Lighting', LOOK_PRESET_IDS, state.config.look, (look) => {
          updateConfig({ look });
          ctx.setLook?.(look);
        }, (l) => LOOK_LABELS[l]);
        lookRow.onfocus = () => { helpBar.textContent = LOBBY_HELP.look; };
        const aiRow = option(
          'AI Rivals',
          [0, 1, 2, 3, 4, 5, 6] as const,
          Math.min(state.config.aiCount, maxAiFor(state.peers.length)),
          (aiCount) => updateConfig({ aiCount: Math.min(aiCount, maxAiFor(latestState?.peers.length ?? 1)) }),
          (n) => {
            const clamped = Math.min(n, maxAiFor(latestState?.peers.length ?? 1));
            return clamped === 0 ? 'None (PvP)' : `${clamped} AI`;
          },
        );
        aiRow.onfocus = () => { helpBar.textContent = LOBBY_HELP.ai; };
        const diffRow = option('AI Pace', difficulties, state.config.difficulty as DifficultySetting, (difficulty) => updateConfig({ difficulty }));
        diffRow.onfocus = () => { helpBar.textContent = LOBBY_HELP.difficulty; };
        const rulesRow = option('Car Rules', [true, false] as const, isFairPlay(state), (stockFairPlay) => updateConfig({ stockFairPlay }), (fair) => (fair ? 'Stock Equal' : 'Garage Builds'));
        rulesRow.onfocus = () => { helpBar.textContent = LOBBY_HELP.rules; };
        const catchupRow = option('Catch-Up', [false, true] as const, Boolean(state.config.mpCatchup), (mpCatchup) => updateConfig({ mpCatchup }));
        catchupRow.onfocus = () => { helpBar.textContent = LOBBY_HELP.catchup; };
        hostControls = { trackRow, lapsRow, lookRow, aiRow, diffRow, rulesRow, catchupRow };
        rulesBody.append(list(trackRow, lapsRow, lookRow, aiRow, diffRow, rulesRow, catchupRow));
        helpBar.hidden = false;
      } else {
        const grid = el('div', 'mp-guest-rules');
        const cell = (k: string, accent = false) => {
          const c = el('div', 'mp-brief-cell' + (accent ? ' accent' : ''));
          const v = el('strong', '', '');
          c.append(el('small', '', k), v);
          grid.append(c);
          return v;
        };
        guestBrief = {
          lapsEl: cell('DISTANCE', true),
          lookEl: cell('LIGHTING', true),
          aiEl: cell('AI RIVALS'),
          diffEl: cell('AI PACE'),
          rulesEl: cell('CAR RULES'),
          catchupEl: cell('CATCH-UP'),
        };
        const tip = el('p', 'mp-guest-tip', 'Pick your car & paint in the dock below, then hit READY UP. The race launches once the host starts.');
        rulesBody.append(grid, tip);
        helpBar.hidden = true;
        launchBtn.autofocus = true;
      }
    };

    const renderLobby = (state: RoomState | null) => {
      if (!state) return;
      latestState = state;
      const isHost = relay.peerId === state.hostId;
      const maxAi = maxAiFor(state.peers.length);
      const fair = isFairPlay(state);

      codeValue.textContent = `CH. ${state.code}`;
      gridCount.textContent = `${state.peers.length} / ${MAX_SLOTS} DRIVERS`;
      routeStage.update(state.config.trackId, state.config.look);
      if (lastLook !== state.config.look) {
        lastLook = state.config.look;
        ctx.setLook?.(state.config.look);
      }

      ensureRoleControls(state, isHost);

      if (isHost && hostControls) {
        hostControls.trackRow.set(state.config.trackId);
        hostControls.lapsRow.set(state.config.laps);
        hostControls.lookRow.set(state.config.look);
        hostControls.aiRow.set(Math.min(state.config.aiCount, maxAi));
        hostControls.diffRow.set(state.config.difficulty as DifficultySetting);
        hostControls.rulesRow.set(fair);
        hostControls.catchupRow.set(Boolean(state.config.mpCatchup));
        const guests = state.peers.filter((p) => p.peerId !== state.hostId);
        const readyGuests = guests.filter((p) => p.ready).length;
        const guestsReady = guests.length > 0 && readyGuests === guests.length;
        launchBtn.disabled = !guestsReady;
        launchBtn.classList.remove('is-ready');
        launchBtn.autofocus = guestsReady;
        if (guests.length === 0) {
          launchSub.textContent = `SHARE CH. ${state.code} TO START`;
          launchMain.textContent = `WAITING (${state.peers.length}/4)`;
        } else if (guestsReady) {
          launchSub.textContent = 'ALL SIGNALS READY';
          launchMain.textContent = 'START RACE ↗';
        } else {
          launchSub.textContent = `GUESTS READY ${readyGuests} / ${guests.length}`;
          launchMain.textContent = 'HOLDING GRID';
        }
      } else if (guestBrief) {
        const me = state.peers.find((p) => p.peerId === relay.peerId);
        const ready = Boolean(me?.ready);
        guestBrief.lapsEl.textContent = `${state.config.laps} ${state.config.laps === 1 ? 'LAP' : 'LAPS'}`;
        guestBrief.lookEl.textContent = (LOOK_LABELS[state.config.look] ?? state.config.look).toUpperCase();
        guestBrief.aiEl.textContent = state.config.aiCount === 0 ? 'PVP ONLY' : `${state.config.aiCount} AI`;
        guestBrief.diffEl.textContent = state.config.difficulty.toUpperCase();
        guestBrief.rulesEl.textContent = fair ? 'STOCK EQUAL' : 'GARAGE BUILDS';
        guestBrief.catchupEl.textContent = state.config.mpCatchup ? 'ON' : 'OFF';
        launchBtn.disabled = false;
        launchBtn.classList.toggle('is-ready', ready);
        launchSub.textContent = ready ? 'WAITING FOR HOST LAUNCH' : 'CONFIRM YOUR SLOT';
        launchMain.textContent = ready ? 'READY ✓' : 'READY UP ↗';
      }

      // Patch all 4 Timing Tower rows in place without losing focus.
      for (let i = 0; i < MAX_SLOTS; i++) {
        const slot = slots[i];
        const p = state.peers[i];
        if (!p) {
          setSlotToEmpty(slot, state.code);
          continue;
        }
        ensureSlotPeerDom(slot);
        const accent = PLAYER_ACCENTS[i % PLAYER_ACCENTS.length];
        slot.row.style.setProperty('--p-accent', accent);
        const isSelf = p.peerId === relay.peerId;
        const isHostPeer = p.peerId === state.hostId;
        const peerLoadout: CarLoadout = {
          carId: p.loadout?.carId ?? roster[0].id,
          slots: { ...p.loadout?.slots, paint: p.loadout?.slots?.paint ?? paintIds[0] },
        };

        if (slot.nameEl) {
          slot.nameEl.replaceChildren(document.createTextNode(p.name));
          if (isHostPeer) slot.nameEl.append(el('span', 'mp-t-tag', 'HOST'));
          if (isSelf) slot.nameEl.append(el('span', 'mp-t-tag you', 'YOU'));
        }
        if (slot.subEl) {
          const carName = getCar(peerLoadout.carId).name;
          const spec = carSpecSummary(peerLoadout, fair);
          slot.subEl.textContent = `${carName} · ${spec.className} · ${spec.tuneLabel}`;
        }
        if (slot.carEl) {
          slot.carEl.style.setProperty('--paint', paintHex(peerLoadout.slots.paint));
          if (slot.carKey !== peerLoadout.carId) {
            slot.carKey = peerLoadout.carId;
            slot.carEl.innerHTML = battleCar(peerLoadout.carId);
          }
        }
        if (slot.pingWrap && slot.pingText && slot.sigBars) {
          slot.pingWrap.hidden = p.rttMs <= 0;
          if (p.rttMs > 0) {
            slot.pingText.textContent = `${p.rttMs} MS`;
            slot.sigBars.className = 'mp-sig-bars' + (p.rttMs > 120 ? ' high' : p.rttMs > 60 ? ' med' : '');
          }
        }
        if (slot.ledEl) {
          const ready = isHostPeer || p.ready;
          slot.ledEl.className = 'mp-t-led' + (ready ? '' : ' waiting');
          slot.ledEl.textContent = ready ? 'READY' : 'WAITING';
        }

        if (isSelf) {
          selfLoadout = peerLoadout;
          carOpt.set(peerLoadout.carId);
          paintOpt.set(peerLoadout.slots.paint);
          syncPaintSwatch?.(peerLoadout.slots.paint);
          syncSelfStats(peerLoadout, fair);
        }
      }
    };

    offState = relay.onJson((msg) => {
      if (msg.type === 'room:state') renderLobby(msg.state);
    });
    offErr = relay.onJson((msg) => {
      if (msg.type === 'room:error') statusLine.textContent = msg.message;
    });

    syncSelfStats(selfLoadout, isFairPlay(relay.roomState));
    renderLobby(relay.roomState);
    body.append(mainLayout, statusLine, dock);
  }, (backCtx) => {
    closeActiveRelay();
    backCtx.nav.pop();
  }, {
    opaque: true,
    hints: [
      { key: '←/→', pad: 'D-Pad', text: 'Adjust' },
      { key: 'Q/E', pad: 'LB/RB', text: 'Switch section' },
    ],
    onNavigate(action, { all, active }) {
      if (action !== 'tabPrev' && action !== 'tabNext') return false;
      const zones = ['.mp-circuit-col', '.mp-channel-bar', '.mp-tower-dock']
        .map((sel) => all.filter((b) => Boolean(b.closest(sel))))
        .filter((group) => group.length > 0);
      if (zones.length < 2) return false;
      const curIdx = zones.findIndex((group) => group.includes(active));
      const delta = action === 'tabNext' ? 1 : -1;
      const nextIdx = (curIdx + delta + zones.length) % zones.length;
      zones[nextIdx][0]?.focus();
      return true;
    },
  });

  return {
    opaque: scr.opaque,
    mount: scr.mount,
    onInput: scr.onInput,
    unmount() {
      if (copyTimer !== null) { window.clearTimeout(copyTimer); copyTimer = null; }
      if (linkTimer !== null) { window.clearTimeout(linkTimer); linkTimer = null; }
      offState?.();
      offErr?.();
      offState = null;
      offErr = null;
      scr.unmount();
    },
  };
}
