import { getCar, ROSTER } from '../../car/cars';
import { PAINTS } from '../../car/customization';
import { buildMultiplayerSetup } from '../../game/raceSetup';
import { PLAYER_ACCENTS } from '../../input/splitBindings';
import { ClientSession } from '../../net/ClientSession';
import { HostSession } from '../../net/HostSession';
import { NET, resolveRelayUrl } from '../../net/netConfig';
import type { CarAssignment, LobbyConfig, RoomState } from '../../net/protocol';
import { probeRelay, RelayClient } from '../../net/RelayClient';
import { LOOK_PRESET_IDS, type LookPresetId } from '../../render/lookPresets';
import { difficulties, type DifficultySetting } from '../../meta/settings';
import { getTrackDef, TRACKS } from '../../tracks/registry';
import type { Context, Screen } from '../stack';
import { button, el, option, screen } from '../widgets';

const LOOK_LABELS: Record<LookPresetId, string> = {
  daylight: 'Daylight',
  goldenHour: 'Golden Hour',
  dusk: 'Dusk',
  night: 'Night',
};

let activeRelay: RelayClient | null = null;

export function getActiveRelay(): RelayClient | null {
  return activeRelay;
}

export function closeActiveRelay(): void {
  activeRelay?.close();
  activeRelay = null;
}

function attachGlobalRaceHandlers(relay: RelayClient, ctx: Context) {
  const offJson = relay.onJson((msg) => {
    if (msg.type === 'race:load') {
      if (relay.isHost) return;
      const clientSession = new ClientSession(relay, msg.carMap);
      ctx.start({ ...msg.setup, localPlayerIndex: clientSession.localPlayerIndex }, clientSession);
    } else if (msg.type === 'race:rematch' && msg.action === 'lobby') {
      if (!relay.isHost && relay.roomState) {
        ctx.nav.replace(mpLobbyScreen(relay));
      }
    } else if (msg.type === 'peer:left' && msg.isHost) {
      closeActiveRelay();
      ctx.home();
      ctx.nav.push(onlineRoomScreen('Host closed the room.'));
    }
  });
  const offClose = relay.onClose(() => {
    if (activeRelay === relay) {
      activeRelay = null;
      ctx.home();
      ctx.nav.push(onlineRoomScreen('Connection to room relay lost.'));
    }
  });
  return () => {
    offJson();
    offClose();
  };
}

let detachGlobalHandlers: (() => void) | null = null;

function setRelay(relay: RelayClient, ctx: Context) {
  detachGlobalHandlers?.();
  activeRelay?.close();
  activeRelay = relay;
  detachGlobalHandlers = attachGlobalRaceHandlers(relay, ctx);
}

/** Online Multi-PC Hub: check relay connectivity, host a room, or join via 4-letter code. */
export function onlineRoomScreen(initialNotice = ''): Screen {
  let busy = false;
  return screen('board mp-online', 'Online / Lab Room', (body, ctx) => {
    closeActiveRelay();

    const pill = el('div', 'mp-status-pill', 'Checking relay...');
    const errorEl = el('p', 'mp-note', initialNotice);
    if (initialNotice) errorEl.style.color = 'var(--magenta)';

    const nameLabel = el('label', '', 'Driver Name');
    const nameInput = document.createElement('input');
    nameInput.className = 'mp-input';
    nameInput.maxLength = 16;
    nameInput.placeholder = 'DRIVER';
    nameInput.value = ctx.settings.playerName || 'DRIVER';
    const nameWrap = el('div', 'mp-field-row');
    nameWrap.append(nameLabel, nameInput);

    const codeLabel = el('label', '', 'Room Code (4 Letters)');
    const codeInput = document.createElement('input');
    codeInput.className = 'mp-input';
    codeInput.maxLength = 4;
    codeInput.placeholder = 'K9TX';
    const codeWrap = el('div', 'mp-field-row');
    codeWrap.append(codeLabel, codeInput);

    const relayLabel = el('label', '', 'Relay URL (ws:// or wss://)');
    const relayInput = document.createElement('input');
    relayInput.className = 'mp-input lower';
    relayInput.placeholder = 'ws://localhost:8787';
    relayInput.value = NET.relayUrl || resolveRelayUrl(location.search, ctx.settings.relayUrl, location.hostname);
    const relayWrap = el('div', 'mp-field-row');
    relayWrap.append(relayLabel, relayInput);

    const checkRelay = async () => {
      const targetUrl = relayInput.value.trim();
      NET.relayUrl = targetUrl;
      pill.className = 'mp-status-pill';
      pill.textContent = targetUrl ? 'Probing relay...' : 'No relay URL configured';
      if (!targetUrl) {
        pill.className = 'mp-status-pill err';
        return;
      }
      const res = await probeRelay(targetUrl, 1800);
      if (!pill.isConnected) return;
      if (res.ok) {
        pill.className = 'mp-status-pill ok';
        pill.textContent = `Relay Ready · ${res.rttMs} ms`;
      } else {
        pill.className = 'mp-status-pill err';
        pill.textContent = `Relay Offline (${res.error ?? 'Blocked'})`;
      }
    };

    const getName = () => {
      const n = nameInput.value.trim().slice(0, 16) || 'DRIVER';
      if (ctx.settings.playerName !== n) {
        ctx.settings.playerName = n;
        ctx.applySettings();
      }
      return n;
    };

    const getUrl = () => {
      const u = relayInput.value.trim();
      NET.relayUrl = u;
      return u;
    };

    const hostBtn = button('Host Room · Create 4-Letter Code', async () => {
      if (busy) return;
      const url = getUrl();
      if (!url) {
        errorEl.style.color = 'var(--magenta)';
        errorEl.textContent = 'Enter a relay URL (or pass ?relay=ws://localhost:8787).';
        return;
      }
      busy = true;
      errorEl.style.color = 'var(--cyan)';
      errorEl.textContent = 'Creating room...';
      const relay = new RelayClient();
      try {
        await relay.createRoom(url, getName(), ctx.players[0].loadout, {
          trackId: TRACKS.find((t) => t.selectable)?.id ?? ctx.trackId,
          laps: ctx.options.laps ?? getTrackDef(ctx.trackId).defaultLaps,
          difficulty: ctx.settings.defaultDifficulty,
          look: 'night',
          aiCount: 2,
          mpCatchup: false,
        });
        setRelay(relay, ctx);
        ctx.nav.push(mpLobbyScreen(relay));
      } catch (err) {
        relay.close();
        errorEl.style.color = 'var(--magenta)';
        errorEl.textContent = err instanceof Error ? err.message : 'Unable to create room';
      } finally {
        busy = false;
      }
    }, 'primary');
    hostBtn.autofocus = true;

    const joinBtn = button('Join Room by Code', async () => {
      if (busy) return;
      const url = getUrl();
      const code = codeInput.value.trim().toUpperCase();
      if (!url) {
        errorEl.style.color = 'var(--magenta)';
        errorEl.textContent = 'Enter a relay URL first.';
        return;
      }
      if (code.length !== 4) {
        errorEl.style.color = 'var(--magenta)';
        errorEl.textContent = 'Enter the 4-letter room code from your friend.';
        codeInput.focus();
        return;
      }
      busy = true;
      errorEl.style.color = 'var(--cyan)';
      errorEl.textContent = `Joining ${code}...`;
      const relay = new RelayClient();
      try {
        await relay.joinRoom(url, code, getName(), ctx.players[0].loadout);
        setRelay(relay, ctx);
        ctx.nav.push(mpLobbyScreen(relay));
      } catch (err) {
        relay.close();
        errorEl.style.color = 'var(--magenta)';
        errorEl.textContent = err instanceof Error ? err.message : 'Unable to join room';
      } finally {
        busy = false;
      }
    });

    const saveRelayBtn = button('Save & Re-check Relay', () => {
      const next = relayInput.value.trim();
      if (next !== '' && !/^wss?:\/\//i.test(next)) {
        errorEl.style.color = 'var(--magenta)';
        errorEl.textContent = 'Relay URL must start with ws:// or wss://';
        return;
      }
      ctx.settings.relayUrl = next;
      ctx.applySettings();
      errorEl.textContent = '';
      void checkRelay();
    });

    const leftBox = el('section', 'list');
    leftBox.style.width = 'min(40vw, 56vh)';
    leftBox.append(pill, nameWrap, hostBtn, codeWrap, joinBtn, errorEl);

    const card = el('aside', 'mp-card');
    card.append(
      el('h2', '', 'Multi-PC Room Code'),
      el('p', 'mp-note', 'Up to 4 lab PCs share one room over port 443 WebSockets, with 0–6 AI rivals. Only the Host runs the full 120 Hz world while friends stream inputs and interpolate smoothly.'),
      relayWrap,
      saveRelayBtn,
      el('p', 'mp-note', 'School tip: If a firewall blocks a default relay host, deploy relay/ on Cloudflare or run node scripts/mp-relay.mjs and paste the ws:// / wss:// URL above (or use ?relay=).'),
    );

    body.append(leftBox, card);
    void checkRelay();
  }, (backCtx) => {
    closeActiveRelay();
    backCtx.nav.pop();
  });
}

/** Shared Multi-PC Room Lobby for Host & Guests. */
export function mpLobbyScreen(relay: RelayClient): Screen {
  let offState: (() => void) | null = null;
  let offErr: (() => void) | null = null;

  const scr = screen('board split-setup', 'Room Lobby', (body, ctx) => {
    const selectableTracks = TRACKS.filter((t) => t.selectable || ctx.dev);
    const roster = ROSTER.map((id) => getCar(id));
    const paintIds = PAINTS.map((p) => p.id);

    const controlsBox = el('section', 'list');
    controlsBox.style.width = 'min(38vw, 54vh)';
    const statusLine = el('p', 'mp-note');
    const sideCard = el('aside', 'mp-card');
    const codeHero = el('div', 'mp-code-hero');
    const codeValue = el('strong', '', relay.roomState?.code ?? '----');
    const copyBtn = button('Copy Code', () => {
      const c = relay.roomState?.code ?? '';
      if (c && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(c).then(() => { copyBtn.textContent = 'Copied!'; });
      }
    });
    codeHero.append(codeValue, copyBtn);

    const rosterBox = el('div', 'mp-roster');
    const tipEl = el('p', 'mp-note');
    sideCard.append(codeHero, rosterBox, tipEl);

    let lastRenderedKey = '';

    const updateConfig = (patch: Partial<LobbyConfig>) => {
      relay.sendJson({ type: 'lobby:config', config: patch });
    };

    const renderLobby = (state: RoomState | null) => {
      if (!state) return;
      codeValue.textContent = state.code;
      const isHost = relay.peerId === state.hostId;
      const maxAi = Math.max(0, Math.min(6, 8 - state.peers.length));
      const key = JSON.stringify({ isHost, peerId: relay.peerId, config: state.config, peers: state.peers.map((p) => [p.peerId, p.name, p.ready, p.loadout, p.rttMs]) });
      if (key === lastRenderedKey) return;
      lastRenderedKey = key;

      // Left column: Host controls vs Guest Ready panel
      controlsBox.replaceChildren();
      if (isHost) {
        const trackRow = option('Track', selectableTracks.map((t) => t.id), state.config.trackId, (trackId) => updateConfig({ trackId }), (id) => getTrackDef(id).name);
        const lapsRow = option('Laps', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const, state.config.laps, (laps) => updateConfig({ laps }));
        const diffRow = option('Difficulty', difficulties, state.config.difficulty as DifficultySetting, (difficulty) => updateConfig({ difficulty }));
        const lookRow = option('Time of Day', LOOK_PRESET_IDS, state.config.look, (look) => {
          updateConfig({ look });
          ctx.setLook?.(look);
        }, (l) => LOOK_LABELS[l]);
        const aiRow = option('AI Rivals', [0, 1, 2, 3, 4, 5, 6] as const, Math.min(state.config.aiCount, maxAi), (aiCount) => updateConfig({ aiCount: Math.min(aiCount, maxAi) }), (n) => (n === 0 ? 'None (PvP)' : `${Math.min(n, maxAi)} AI`));
        const catchupRow = option('AI Catch-Up', [false, true] as const, Boolean(state.config.mpCatchup), (mpCatchup) => updateConfig({ mpCatchup }));

        const guestsReady = state.peers.every((p) => p.peerId === state.hostId || p.ready);
        const startBtn = button(guestsReady ? 'Start Race' : 'Start Race (Wait Ready)', () => {
          const orderedPeers = [...state.peers].sort((a, b) => a.peerId - b.peerId);
          const aiCount = Math.max(0, Math.min(maxAi, state.config.aiCount));
          const seed = (Date.now() >>> 0) || 1;
          const setup = buildMultiplayerSetup({
            trackId: state.config.trackId,
            players: orderedPeers.map((p) => ({
              label: p.name,
              carId: p.loadout.carId,
              loadout: p.loadout,
            })),
            aiCount,
            laps: state.config.laps,
            difficulty: state.config.difficulty,
            look: state.config.look,
            seed,
            mpCatchup: state.config.mpCatchup,
          });
          const carMap: CarAssignment[] = setup.entrants.map((e, entrantIndex) => ({
            entrantIndex,
            ...(e.driver === 'player'
              ? {
                  playerIndex: e.playerIndex,
                  peerId: orderedPeers[e.playerIndex ?? 0]?.peerId ?? 0,
                }
              : { peerId: 'ai' as const }),
          }));
          relay.sendJson({ type: 'race:load', setup, seed, carMap });
          const hostSession = new HostSession(relay, carMap);
          ctx.start({ ...setup, localPlayerIndex: hostSession.localPlayerIndex }, hostSession);
        }, 'primary');
        startBtn.disabled = !guestsReady;
        startBtn.autofocus = guestsReady;

        const leaveBtn = button('Close Room', () => {
          closeActiveRelay();
          ctx.nav.pop();
        });
        controlsBox.append(trackRow, lapsRow, diffRow, lookRow, aiRow, catchupRow, startBtn, leaveBtn, statusLine);
      } else {
        const me = state.peers.find((p) => p.peerId === relay.peerId);
        const ready = Boolean(me?.ready);
        const trackName = getTrackDef(state.config.trackId).name;
        const summary = el('p', 'mp-note', `${trackName} · ${state.config.laps} Laps · ${state.config.difficulty} · ${state.config.aiCount} AI · ${LOOK_LABELS[state.config.look]}`);
        const readyBtn = button(ready ? 'Ready! (Click to Unready)' : 'Mark Ready', () => {
          relay.sendJson({ type: 'lobby:ready', ready: !ready });
        }, 'primary');
        readyBtn.autofocus = true;
        const leaveBtn = button('Leave Room', () => {
          closeActiveRelay();
          ctx.nav.pop();
        });
        controlsBox.append(summary, readyBtn, leaveBtn, statusLine);
      }

      // Right card: Roster + local player Car/Paint pickers
      rosterBox.replaceChildren();
      state.peers.forEach((p, idx) => {
        const isSelf = p.peerId === relay.peerId;
        const isHostPeer = p.peerId === state.hostId;
        const row = el('div', 'mp-player-row');
        row.style.setProperty('--p-accent', PLAYER_ACCENTS[idx % PLAYER_ACCENTS.length]);

        const head = el('div', 'mp-player-head');
        const badgeText = `${p.name}${isHostPeer ? ' · HOST' : ''}${isSelf ? ' (YOU)' : ''}`;
        const badge = el('span', 'mp-pbadge', badgeText);
        const rightMeta = el('small', '', `${isHostPeer || p.ready ? 'READY' : 'WAITING'}${p.rttMs > 0 ? ` · ${p.rttMs} ms` : ''}`);
        head.append(badge, rightMeta);
        row.append(head);

        if (isSelf) {
          const curCar = p.loadout?.carId ?? roster[0].id;
          const curPaint = p.loadout?.slots?.paint ?? paintIds[0];
          const opts = el('div', 'mp-player-opts');
          const carOpt = option('Car', roster.map((c) => c.id), curCar, (carId) => {
            const nextLoadout = { carId, slots: { ...p.loadout?.slots, paint: curPaint } };
            relay.sendJson({ type: 'lobby:car', loadout: nextLoadout });
            ctx.preview(nextLoadout, 'home');
          }, (id) => getCar(id).name);
          const paintOpt = option('Paint', paintIds, curPaint, (paint) => {
            const nextLoadout = { carId: curCar, slots: { ...p.loadout?.slots, paint } };
            relay.sendJson({ type: 'lobby:car', loadout: nextLoadout });
            ctx.preview(nextLoadout, 'home');
          }, (id) => PAINTS.find((pt) => pt.id === id)?.name ?? id);
          opts.append(carOpt, paintOpt);
          row.append(opts);
        } else {
          const carName = getCar(p.loadout?.carId ?? 'default').name;
          const paintName = PAINTS.find((pt) => pt.id === p.loadout?.slots?.paint)?.name ?? 'Stock';
          row.append(el('small', 'mp-note', `${carName} · ${paintName}`));
        }
        rosterBox.append(row);
      });

      tipEl.textContent = isHost
        ? `Share code ${state.code} with up to 3 friends. Start when all joined guests are Ready.`
        : 'Pick your car & paint, click Mark Ready, and wait for the Host to start.';
    };

    offState = relay.onJson((msg) => {
      if (msg.type === 'room:state') renderLobby(msg.state);
    });
    offErr = relay.onJson((msg) => {
      if (msg.type === 'room:error') statusLine.textContent = msg.message;
    });

    renderLobby(relay.roomState);
    body.append(controlsBox, sideCard);
  }, (backCtx) => {
    closeActiveRelay();
    backCtx.nav.pop();
  });

  return {
    mount: scr.mount,
    onInput: scr.onInput,
    unmount() {
      offState?.();
      offErr?.();
      offState = null;
      offErr = null;
      scr.unmount();
    },
  };
}
