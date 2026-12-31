import { CREWS } from '../../car/crews';
import { MARQUES } from '../circuit';
import { carRatings, getCar, ROSTER } from '../../car/cars';
import { PAINTS, resolveLoadout, TUNE_SLOTS, type CarLoadout } from '../../car/customization';
import { PLAYER_ACCENTS } from '../../input/splitBindings';
import { loadoutFor } from '../../meta/garage';
import { difficulties, type DifficultySetting } from '../../meta/settings';
import type { LobbyConfig, RoomState } from '../../net/protocol';
import type { RelayClient } from '../../net/RelayClient';
import { LOOK_PRESET_IDS, type LookPresetId } from '../../render/lookPresets';
import { getTrackDef, TRACKS } from '../../tracks/registry';
import type { Screen } from '../stack';
import { bars, button, el, list, option, screen } from '../widgets';
import { applyFairPlayLoadout, attachPaintSwatch, createCarMiniStats, createTrackPreview, LOOK_LABELS } from './mpWidgets';
import { buildRoomInviteUrl, closeActiveRelay, launchOnlineRace } from './mpSession';

const LOBBY_HELP = {
  track: 'Circuit layout. Route preview and elevation update live for everyone.',
  laps: 'Race distance in laps.',
  difficulty: 'Skill level of AI rivals.',
  look: 'Time of day updates live lighting for everyone in the room.',
  ai: 'Add AI rivals up to an 8-car total grid.',
  rules: 'Stock Equal keeps cosmetics & equalizes tunes; Garage Builds uses owned upgrades.',
  catchup: 'Bounded catch-up keeps AI rivals competitive without unfair rubber-banding.',
  start: 'Launch the online race once all connected guests mark Ready.',
} as const;

/** Shared Multi-PC Room Lobby for Host & Guests. */
export function mpLobbyScreen(relay: RelayClient): Screen {
  let offState: (() => void) | null = null;
  let offErr: (() => void) | null = null;
  let copyTimer: number | null = null;
  let linkTimer: number | null = null;

  const scr = screen('board split-setup pre-race mp-lobby', 'Room Lobby', (body, ctx) => {
    const selectableTracks = TRACKS.filter((t) => t.selectable || ctx.dev);
    const roster = ROSTER.map((id) => getCar(id));
    const paintIds = PAINTS.map((p) => p.id);

    const controlsBox = el('section', 'pre-race-controls');
    const statusLine = el('p', 'mp-note');
    const sideCard = el('aside', 'mp-card');
    const codeHero = el('div', 'mp-code-hero');
    const codeValue = el('strong', '', relay.roomState?.code ?? '----');
    const copyBtn = button('Copy Code', () => {
      const c = relay.roomState?.code ?? '';
      if (c && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(c).then(() => {
          copyBtn.textContent = 'Copied!';
          if (copyTimer !== null) window.clearTimeout(copyTimer);
          copyTimer = window.setTimeout(() => {
            copyBtn.textContent = 'Copy Code';
            copyTimer = null;
          }, 1600);
        });
      }
    });
    const linkBtn = button('Copy Link', () => {
      const c = relay.roomState?.code ?? '';
      if (c && navigator.clipboard?.writeText) {
        const invite = buildRoomInviteUrl(location.href, c, ctx.settings.relayUrl);
        void navigator.clipboard.writeText(invite).then(() => {
          linkBtn.textContent = 'Link Copied!';
          if (linkTimer !== null) window.clearTimeout(linkTimer);
          linkTimer = window.setTimeout(() => {
            linkBtn.textContent = 'Copy Link';
            linkTimer = null;
          }, 1600);
        });
      }
    });
    const codeActions = el('div', 'mp-code-actions');
    codeActions.append(copyBtn, linkBtn);
    codeHero.append(codeValue, codeActions);

    const trackPreview = createTrackPreview();
    const rosterHead = el('div', 'mp-roster-head');
    const colHint = el('span', 'mp-col-hint');
    colHint.append(el('kbd', 'key', 'Q / E'), el('kbd', 'pad', 'LB / RB'), 'Switch panel');
    rosterHead.append(el('h2', '', 'Drivers'), colHint);
    const rosterBox = el('div', 'mp-roster');
    const tipEl = el('p', 'mp-note');
    sideCard.append(codeHero, trackPreview.root, rosterHead, rosterBox, tipEl);

    let latestState: RoomState | null = null;
    let lastLook: LookPresetId | null = null;
    let controlsRole: 'host' | 'guest' | null = null;
    let hostControls: {
      trackRow: ReturnType<typeof option<string>>;
      lapsRow: ReturnType<typeof option<number>>;
      diffRow: ReturnType<typeof option<DifficultySetting>>;
      lookRow: ReturnType<typeof option<LookPresetId>>;
      aiRow: ReturnType<typeof option<number>>;
      rulesRow: ReturnType<typeof option<boolean>>;
      catchupRow: ReturnType<typeof option<boolean>>;
      startBtn: HTMLButtonElement;
    } | null = null;
    let guestControls: {
      syncMatch: (state: RoomState, fair: boolean) => void;
      syncSelf: (loadout: CarLoadout, fair: boolean) => void;
      readyBtn: HTMLButtonElement;
    } | null = null;

    interface PeerRowHandle {
      row: HTMLDivElement;
      badge: HTMLSpanElement;
      readyPill: HTMLSpanElement;
      pingEl: HTMLElement;
      hasInlineControls: boolean;
      miniStats: ReturnType<typeof createCarMiniStats>;
      carText?: HTMLElement;
      carOpt?: ReturnType<typeof option<string>>;
      paintOpt?: ReturnType<typeof option<string>>;
      syncPaintSwatch?: (paintId: string) => void;
    }
    const peerRows = new Map<number, PeerRowHandle>();
    let selfLoadout: CarLoadout = {
      carId: ctx.players[0].loadout.carId,
      slots: { ...ctx.players[0].loadout.slots },
    };

    const maxAiFor = (peerCount: number) => Math.max(0, Math.min(6, 8 - peerCount));
    const isFairPlay = (state: RoomState | null) => state?.config.stockFairPlay !== false;

    const updateConfig = (patch: Partial<LobbyConfig>) => {
      relay.sendJson({ type: 'lobby:config', config: patch });
    };

    const pickCarAndSend = (carId: string) => {
      const garageBuild = loadoutFor(ctx.garage, carId);
      selfLoadout = { carId, slots: { ...garageBuild.slots, paint: selfLoadout.slots.paint ?? garageBuild.slots.paint } };
      relay.sendJson({ type: 'lobby:car', loadout: selfLoadout });
      const fair = isFairPlay(latestState);
      ctx.preview(applyFairPlayLoadout(selfLoadout, fair), 'home');
      return fair;
    };

    const pickPaintAndSend = (paint: string) => {
      selfLoadout = { carId: selfLoadout.carId, slots: { ...selfLoadout.slots, paint } };
      relay.sendJson({ type: 'lobby:car', loadout: selfLoadout });
      ctx.preview(applyFairPlayLoadout(selfLoadout, isFairPlay(latestState)), 'home');
    };

    const ensureControls = (state: RoomState, isHost: boolean) => {
      const nextRole = isHost ? 'host' : 'guest';
      if (controlsRole === nextRole) return;
      controlsRole = nextRole;
      hostControls = null;
      guestControls = null;
      controlsBox.replaceChildren();
      if (isHost) {
        const helpBar = el('p', 'option-help', LOBBY_HELP.start);
        const trackRow = option('Track', selectableTracks.map((t) => t.id), state.config.trackId, (trackId) => updateConfig({ trackId }), (id) => getTrackDef(id).name);
        trackRow.onfocus = () => { helpBar.textContent = LOBBY_HELP.track; };
        const lapsRow = option('Laps', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const, state.config.laps, (laps) => updateConfig({ laps }));
        lapsRow.onfocus = () => { helpBar.textContent = LOBBY_HELP.laps; };
        const diffRow = option('Difficulty', difficulties, state.config.difficulty as DifficultySetting, (difficulty) => updateConfig({ difficulty }));
        diffRow.onfocus = () => { helpBar.textContent = LOBBY_HELP.difficulty; };
        const lookRow = option('Time of Day', LOOK_PRESET_IDS, state.config.look, (look) => {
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
        const rulesRow = option('Car Rules', [true, false] as const, isFairPlay(state), (stockFairPlay) => updateConfig({ stockFairPlay }), (fair) => (fair ? 'Stock Equal' : 'Garage Builds'));
        rulesRow.onfocus = () => { helpBar.textContent = LOBBY_HELP.rules; };
        const catchupRow = option('AI Catch-Up', [false, true] as const, Boolean(state.config.mpCatchup), (mpCatchup) => updateConfig({ mpCatchup }));
        catchupRow.onfocus = () => { helpBar.textContent = LOBBY_HELP.catchup; };
        const startBtn = button('Start Race', () => {
          launchOnlineRace(relay, ctx, latestState);
        }, 'primary');
        startBtn.onfocus = () => { helpBar.textContent = LOBBY_HELP.start; };
        const leaveBtn = button('Close Room', () => {
          closeActiveRelay();
          ctx.nav.pop();
        });
        const scrollBox = el('div', 'pre-race-scroll');
        scrollBox.append(list(trackRow, lapsRow, diffRow, lookRow, aiRow, rulesRow, catchupRow));
        const ctaBox = el('div', 'pre-race-cta');
        ctaBox.append(startBtn, leaveBtn);
        hostControls = { trackRow, lapsRow, diffRow, lookRow, aiRow, rulesRow, catchupRow, startBtn };
        controlsBox.append(scrollBox, helpBar, statusLine, ctaBox);
      } else {
        const matchSummary = el('div', 'mp-match-summary');
        const guestTrackPreview = createTrackPreview();
        const rulePills = el('div', 'mp-rule-pills');
        matchSummary.append(guestTrackPreview.root, rulePills);

        const selfPicker = el('div', 'mp-self-picker');
        const me = state.peers.find((p) => p.peerId === relay.peerId);
        const initCar = me?.loadout?.carId ?? selfLoadout.carId ?? roster[0].id;
        const initPaint = me?.loadout?.slots?.paint ?? selfLoadout.slots.paint ?? paintIds[0];
        const barsBox = el('div', 'mp-self-bars');
        let lastStatsKey = '';

        const syncBars = (loadout: CarLoadout, fair: boolean) => {
          const eff = applyFairPlayLoadout(loadout, fair);
          const resolved = resolveLoadout(eff);
          const nextKey = `${eff.carId}:${fair}:${TUNE_SLOTS.map((k) => resolved.slots[k]).join(':')}`;
          if (nextKey === lastStatsKey) return;
          lastStatsKey = nextKey;
          const baseRatings = carRatings(resolved.car);
          const tunedRatings = carRatings({ ...resolved.car, stats: resolved.stats });
          barsBox.replaceChildren(bars(tunedRatings, baseRatings));
        };

        let syncSwatch: ((id: string) => void) | undefined;
        const carOpt = option('Car', roster.map((c) => c.id), initCar, (carId) => {
          const fair = pickCarAndSend(carId);
          syncBars(selfLoadout, fair);
        }, (id) => getCar(id).name);
        const paintOpt = option('Paint', paintIds, initPaint, (paint) => {
          pickPaintAndSend(paint);
          syncSwatch?.(paint);
        }, (id) => PAINTS.find((pt) => pt.id === id)?.name ?? id);
        syncSwatch = attachPaintSwatch(paintOpt, initPaint);
        selfPicker.append(el('h2', '', 'Your Ride'), carOpt, paintOpt, barsBox);
        syncBars(selfLoadout, isFairPlay(state));

        const readyBtn = button('Mark Ready', () => {
          const cur = latestState?.peers.find((p) => p.peerId === relay.peerId);
          relay.sendJson({ type: 'lobby:ready', ready: !cur?.ready });
        }, 'primary');
        readyBtn.autofocus = true;
        const leaveBtn = button('Leave Room', () => {
          closeActiveRelay();
          ctx.nav.pop();
        });
        const scrollBox = el('div', 'pre-race-scroll');
        scrollBox.append(matchSummary, selfPicker);
        const ctaBox = el('div', 'pre-race-cta');
        ctaBox.append(readyBtn, leaveBtn);

        guestControls = {
          syncMatch(s, fair) {
            guestTrackPreview.update(s.config.trackId, s.config.look);
            const rules = fair ? 'Stock Equal' : 'Garage Builds';
            const aiLabel = s.config.aiCount === 0 ? 'PvP Only' : `${s.config.aiCount} AI`;
            const tags = [
              `${s.config.laps} ${s.config.laps === 1 ? 'Lap' : 'Laps'}`,
              s.config.difficulty,
              aiLabel,
              rules,
              `Catch-Up ${s.config.mpCatchup ? 'On' : 'Off'}`,
            ];
            rulePills.replaceChildren(...tags.map((t) => el('span', 'mp-rule-pill', t)));
          },
          syncSelf(loadout, fair) {
            carOpt.set(loadout.carId);
            paintOpt.set(loadout.slots.paint);
            syncSwatch?.(loadout.slots.paint);
            syncBars(loadout, fair);
          },
          readyBtn,
        };
        controlsBox.append(scrollBox, statusLine, ctaBox);
      }
    };

    const createPeerRow = (p: RoomState['peers'][number], hasInlineControls: boolean): PeerRowHandle => {
      const row = el('div', 'mp-player-row');
      const head = el('div', 'mp-player-head');
      const badge = el('span', 'mp-pbadge', '');
      const peerMeta = el('div', 'mp-peer-meta');
      const readyPill = el('span', 'mp-ready-pill waiting', 'WAITING');
      const pingEl = el('small', 'mp-ping', '');
      pingEl.hidden = true;
      peerMeta.append(readyPill, pingEl);
      head.append(el('span', 'driver-pass'), badge, peerMeta);
      row.append(head);

      const miniStats = createCarMiniStats();

      if (hasInlineControls) {
        const curCar = p.loadout?.carId ?? roster[0].id;
        const curPaint = p.loadout?.slots?.paint ?? paintIds[0];
        selfLoadout = { carId: curCar, slots: { ...p.loadout?.slots, paint: curPaint } };
        const opts = el('div', 'mp-player-opts');
        const carOpt = option('Car', roster.map((c) => c.id), curCar, (carId) => {
          const fair = pickCarAndSend(carId);
          miniStats.update(selfLoadout, fair);
        }, (id) => getCar(id).name);
        let syncPaintSwatch: ((id: string) => void) | undefined;
        const paintOpt = option('Paint', paintIds, curPaint, (paint) => {
          pickPaintAndSend(paint);
          syncPaintSwatch?.(paint);
        }, (id) => PAINTS.find((pt) => pt.id === id)?.name ?? id);
        syncPaintSwatch = attachPaintSwatch(paintOpt, curPaint);
        opts.append(carOpt, paintOpt);
        row.append(opts, miniStats.root);
        return { row, badge, readyPill, pingEl, hasInlineControls, miniStats, carOpt, paintOpt, syncPaintSwatch };
      }

      const carText = el('small', 'mp-note', '');
      row.append(carText, miniStats.root);
      return { row, badge, readyPill, pingEl, hasInlineControls, miniStats, carText };
    };

    const renderLobby = (state: RoomState | null) => {
      if (!state) return;
      latestState = state;
      codeValue.textContent = state.code;
      const isHost = relay.peerId === state.hostId;
      const maxAi = maxAiFor(state.peers.length);
      const fair = isFairPlay(state);

      trackPreview.root.hidden = !isHost;
      if (isHost) trackPreview.update(state.config.trackId, state.config.look);
      if (lastLook !== state.config.look) {
        lastLook = state.config.look;
        ctx.setLook?.(state.config.look);
      }

      ensureControls(state, isHost);

      if (isHost && hostControls) {
        hostControls.trackRow.set(state.config.trackId);
        hostControls.lapsRow.set(state.config.laps);
        hostControls.diffRow.set(state.config.difficulty as DifficultySetting);
        hostControls.lookRow.set(state.config.look);
        hostControls.aiRow.set(Math.min(state.config.aiCount, maxAi));
        hostControls.rulesRow.set(fair);
        hostControls.catchupRow.set(Boolean(state.config.mpCatchup));
        const guests = state.peers.filter((p) => p.peerId !== state.hostId);
        const readyGuests = guests.filter((p) => p.ready).length;
        const guestsReady = guests.length > 0 && readyGuests === guests.length;
        hostControls.startBtn.textContent = guests.length === 0
          ? `Waiting for players (${state.peers.length}/4)`
          : guestsReady
            ? 'Start Race'
            : `Waiting for Ready (${readyGuests}/${guests.length})`;
        hostControls.startBtn.disabled = !guestsReady;
        hostControls.startBtn.autofocus = guestsReady;
      } else if (guestControls) {
        const me = state.peers.find((p) => p.peerId === relay.peerId);
        const ready = Boolean(me?.ready);
        guestControls.syncMatch(state, fair);
        guestControls.readyBtn.textContent = ready ? 'Ready! (Click to Unready)' : 'Mark Ready';
      }

      // Patch roster rows in place so ping ticks and ready toggles never wipe focus.
      const activeIds = new Set(state.peers.map((p) => p.peerId));
      for (const [peerId, handle] of peerRows) {
        if (!activeIds.has(peerId)) {
          handle.row.remove();
          peerRows.delete(peerId);
        }
      }
      state.peers.forEach((p, idx) => {
        const isSelf = p.peerId === relay.peerId;
        const isHostPeer = p.peerId === state.hostId;
        const wantInline = isSelf && isHost;
        let handle = peerRows.get(p.peerId);
        if (!handle || handle.hasInlineControls !== wantInline) {
          handle?.row.remove();
          handle = createPeerRow(p, wantInline);
          peerRows.set(p.peerId, handle);
        }
        if (rosterBox.children[idx] !== handle.row) {
          rosterBox.insertBefore(handle.row, rosterBox.children[idx] ?? null);
        }
        handle.row.style.setProperty('--p-accent', PLAYER_ACCENTS[idx % PLAYER_ACCENTS.length]);
        handle.badge.textContent = `${p.name}${isHostPeer ? ' · HOST' : ''}${isSelf ? ' (YOU)' : ''}`;
        const ready = isHostPeer || p.ready;
        handle.readyPill.className = 'mp-ready-pill ' + (ready ? 'ready' : 'waiting');
        handle.readyPill.textContent = ready ? 'READY' : 'WAITING';
        handle.pingEl.hidden = p.rttMs <= 0;
        if (p.rttMs > 0) handle.pingEl.textContent = `${p.rttMs} ms`;

        const peerLoadout: CarLoadout = {
          carId: p.loadout?.carId ?? roster[0].id,
          slots: { ...p.loadout?.slots, paint: p.loadout?.slots?.paint ?? paintIds[0] },
        };
        const pass = handle.row.querySelector<HTMLElement>('.driver-pass')!;
        const crew = CREWS.find(c => 'livery:' + c.id === peerLoadout.slots.livery);
        const key = idx + ':' + (crew?.id ?? peerLoadout.carId);
        if (pass.dataset.key !== key) {
          pass.dataset.key = key;
          const marks = {
            apex: 'M0 31L23 1H34L13 31ZM20 31L40 1H48L65 31H51L43 17L34 31Z',
            redshift: 'M0 31L16 1H29L13 31ZM18 31L34 1H47L31 31ZM36 31L52 1H65L49 31Z',
            pixel: 'M1 1H17V12H28V1H39V12H50V1H65V31H50V21H39V31H28V21H17V31H1Z',
            kurogane: 'M4 31L26 1H38L16 31ZM30 31L52 1H64L42 31Z',
            wangan: 'M2 5H64V11H2ZM8 14H58V20H8ZM14 23H52V29H14Z',
            voltage: 'M36 1L10 19H28L20 33L56 14H36Z',
          };
          const make = MARQUES[peerLoadout.carId];
          const path = crew ? marks[crew.id] : make?.[1];
          pass.title = crew?.name ?? make?.[0] ?? 'Independent';
          pass.textContent = String(idx + 1).padStart(2, '0');
          if (path) pass.insertAdjacentHTML('beforeend',
            `<svg viewBox="0 0 66 34" fill="currentColor" aria-hidden="true"><path d="${path}"/></svg>`);
        }
        handle.miniStats.update(peerLoadout, fair);

        if (isSelf) {
          selfLoadout = peerLoadout;
          if (wantInline && handle.carOpt && handle.paintOpt) {
            handle.carOpt.set(peerLoadout.carId);
            handle.paintOpt.set(peerLoadout.slots.paint);
            handle.syncPaintSwatch?.(peerLoadout.slots.paint);
          } else if (guestControls) {
            guestControls.syncSelf(peerLoadout, fair);
          }
        }
        if (!wantInline && handle.carText) {
          const carName = getCar(peerLoadout.carId).name;
          const paintName = PAINTS.find((pt) => pt.id === peerLoadout.slots.paint)?.name ?? 'Stock';
          handle.carText.textContent = `${carName} · ${paintName}`;
        }
      });

      tipEl.textContent = isHost
        ? `Share code ${state.code} with up to 3 friends. Keep this tab open while racing. Start when everyone is Ready.`
        : 'Pick your car & paint on the left, click Mark Ready, and wait for the Host to start.';
    };

    offState = relay.onJson((msg) => {
      if (msg.type === 'room:state') renderLobby(msg.state);
    });
    offErr = relay.onJson((msg) => {
      if (msg.type === 'room:error') statusLine.textContent = msg.message;
    });

    renderLobby(relay.roomState);
    const gridWrap = el('div', 'pre-race-grid');
    gridWrap.append(controlsBox, sideCard);
    body.append(gridWrap);
  }, (backCtx) => {
    closeActiveRelay();
    backCtx.nav.pop();
  }, {
    hints: [
      { key: '←/→', pad: 'D-Pad', text: 'Adjust' },
      { key: 'Q/E', pad: 'LB/RB', text: 'Switch panel' },
    ],
    onNavigate(action, { all, active }) {
      if (action !== 'tabPrev' && action !== 'tabNext') return false;
      const inCard = Boolean(active.closest('aside.mp-card'));
      const targetCol = all.filter(b => Boolean(b.closest('aside.mp-card')) !== inCard);
      targetCol[0]?.focus();
      return true;
    },
  });

  return {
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
