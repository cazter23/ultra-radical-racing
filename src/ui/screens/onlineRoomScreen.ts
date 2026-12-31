import { resolveLoadout } from '../../car/customization';
import { classesFor } from '../../meta/catalog';
import { NET, resolveRelayUrl } from '../../net/netConfig';
import { probeRelay, RelayClient } from '../../net/RelayClient';
import { getTrackDef, TRACKS } from '../../tracks/registry';
import { battleCar } from '../battlePrint';
import { garageTelemetry } from '../garageWorkshop';
import type { Screen } from '../stack';
import { button, el, screen } from '../widgets';
import { mpLobbyScreen } from './mpLobbyScreen';
import { closeActiveRelay, normalizeRoomCode, setRelay } from './mpSession';
import { paintHex } from './mpWidgets';

const SCOPE_WAVE_SVG = `<svg viewBox="0 0 420 36" fill="none" aria-hidden="true">
  <path d="M0 18 H46 L56 18 L64 8 L72 28 L80 4 L88 32 L96 14 L104 22 L112 18 H186 L196 18 L204 10 L212 26 L220 2 L228 34 L236 12 L244 24 L252 18 H332 L342 18 L350 9 L358 27 L366 13 L374 22 L382 18 H420"
    stroke="currentColor" stroke-width="2" opacity="0.86"/>
  <line x1="0" y1="18" x2="420" y2="18" stroke="rgba(255,241,213,0.14)" stroke-dasharray="4 4"/>
</svg>`;

const RADAR_SVG = `<svg class="mp-radar-svg" viewBox="0 0 120 120" fill="none" aria-hidden="true">
  <circle cx="60" cy="60" r="52" stroke="rgba(44,230,255,0.24)" stroke-width="1.5"/>
  <circle cx="60" cy="60" r="34" stroke="rgba(44,230,255,0.44)" stroke-width="1.5" stroke-dasharray="4 4"/>
  <circle cx="60" cy="60" r="16" stroke="#2ce6ff" stroke-width="2"/>
  <line x1="60" y1="60" x2="98" y2="26" stroke="#2ce6ff" stroke-width="2"/>
  <circle cx="60" cy="60" r="5" fill="#ff396b"/>
  <circle cx="88" cy="36" r="4" fill="#ffe334"/>
</svg>`;

/** Online Multi-PC Dispatch Hub: check relay connectivity, host a frequency, or dial a 4-letter code. */
export function onlineRoomScreen(initialNotice = '', initialCode = ''): Screen {
  let busy = false;
  let mounted = false;
  let attempt: RelayClient | null = null;
  let probeRevision = 0;
  let probeAbort: AbortController | null = null;
  const prefillCode = normalizeRoomCode(initialCode);

  const scr = screen('mp-dispatch mp-online', 'Online Battle', (body, ctx) => {
    closeActiveRelay();
    mounted = true;
    busy = false;

    const hasInvite = prefillCode.length === 4;
    const noticeText = initialNotice || (hasInvite ? `Invite code ${prefillCode} dialed — check your callsign and press Enter to join.` : '');
    const statusEl = el('p', 'mp-dispatch-status' + (initialNotice ? ' err' : ''), noticeText);

    const setStatus = (msg: string, isErr = false) => {
      statusEl.textContent = msg;
      statusEl.classList.toggle('err', isErr);
    };

    // Header: Title + Live Oscilloscope Wave + Callsign Chip + Server Status Pill
    const header = el('header', 'mp-scope-head');
    const brand = el('div', 'mp-scope-brand');
    brand.append(
      el('span', 'mp-scope-kicker', 'SHINKAI NIGHT DISPATCH // 2–4P RELAY'),
      el('h2', 'mp-scope-title', 'ONLINE BATTLE'),
    );
    const wave = el('span', 'mp-scope-wave');
    wave.innerHTML = SCOPE_WAVE_SVG;

    const callChip = el('div', 'mp-callsign-chip');
    const nameId = 'mp-callsign-field';
    const nameLabel = el('label', '', 'CALLSIGN');
    nameLabel.setAttribute('for', nameId);
    const nameInput = document.createElement('input');
    nameInput.id = nameId;
    nameInput.className = 'mp-callsign-input';
    nameInput.maxLength = 16;
    nameInput.placeholder = 'DRIVER';
    nameInput.value = ctx.settings.playerName || 'DRIVER';
    nameInput.autocomplete = 'off';
    nameInput.spellcheck = false;
    callChip.append(nameLabel, nameInput);

    const srvDot = el('span', 'mp-srv-dot');
    const srvLabel = el('span', '', 'CHECKING...');
    const srvGear = el('span', 'mp-srv-gear', '⚙ SERVER');
    const srvBtn = button('', () => toggleDrawer(), 'mp-srv-btn');
    srvBtn.append(srvDot, srvLabel, srvGear);
    srvBtn.setAttribute('aria-expanded', 'false');

    const headTools = el('div', 'mp-scope-tools');
    headTools.append(callChip, srvBtn);
    header.append(brand, wave, headTools);

    // Collapsible Server Config Drawer
    const drawer = el('div', 'mp-srv-drawer');
    drawer.hidden = true;
    const relayId = 'mp-relay-url-field';
    const relayLabel = el('label', '', 'SERVER URL');
    relayLabel.setAttribute('for', relayId);
    const relayInput = document.createElement('input');
    relayInput.id = relayId;
    relayInput.className = 'mp-relay-input';
    relayInput.placeholder = 'wss://... (leave blank for default server)';
    relayInput.value = NET.relayUrl || resolveRelayUrl(location.search, ctx.settings.relayUrl, location.hostname, location.origin);
    relayInput.disabled = true;

    const saveRelayBtn = button('SAVE & RECONNECT', () => {
      const next = relayInput.value.trim();
      if (next !== '' && !/^wss?:\/\//i.test(next)) {
        setStatus('Server URL must start with ws:// or wss://', true);
        return;
      }
      ctx.settings.relayUrl = next;
      ctx.applySettings();
      if (!next) {
        relayInput.value = resolveRelayUrl(location.search, '', location.hostname, location.origin);
      }
      setStatus('');
      void checkRelay();
    }, 'mp-btn-save');
    saveRelayBtn.disabled = true;

    const retryDrawerBtn = button('RETRY', () => { void checkRelay(); });
    retryDrawerBtn.disabled = true;
    const closeDrawerBtn = button('CLOSE', () => {
      toggleDrawer(false);
      srvBtn.focus();
    });
    closeDrawerBtn.disabled = true;
    drawer.append(relayLabel, relayInput, saveRelayBtn, retryDrawerBtn, closeDrawerBtn);

    function toggleDrawer(force?: boolean) {
      const open = force !== undefined ? force : drawer.hidden;
      drawer.hidden = !open;
      relayInput.disabled = !open;
      saveRelayBtn.disabled = !open;
      retryDrawerBtn.disabled = !open;
      closeDrawerBtn.disabled = !open;
      srvBtn.setAttribute('aria-expanded', String(open));
      if (open) relayInput.focus();
    }

    // Offline Ribbon (only shown when relay probe fails)
    const offlineRibbon = el('div', 'mp-offline-ribbon');
    offlineRibbon.hidden = true;
    const offlineMsg = el('span');
    offlineMsg.innerHTML = '<strong>Server offline.</strong> Check your connection and retry, or open <strong>⚙ SERVER</strong> to enter a custom server address.';
    const offlineRetry = button('RETRY', () => { void checkRelay(); });
    offlineRibbon.append(offlineMsg, offlineRetry);

    const checkRelay = async () => {
      probeAbort?.abort();
      probeAbort = new AbortController();
      const revision = ++probeRevision;
      const targetUrl = relayInput.value.trim();
      NET.relayUrl = targetUrl;
      srvBtn.classList.remove('offline');
      wave.classList.remove('offline');
      srvLabel.textContent = targetUrl ? 'PROBING...' : 'NO SERVER';
      if (!targetUrl) {
        srvBtn.classList.add('offline');
        wave.classList.add('offline');
        offlineRibbon.hidden = false;
        return;
      }
      const res = await probeRelay(targetUrl, 5000, probeAbort.signal);
      if (!mounted || revision !== probeRevision) return;
      if (res.ok) {
        srvBtn.classList.remove('offline');
        wave.classList.remove('offline');
        srvLabel.textContent = `LIVE · ${res.rttMs} MS`;
        srvBtn.title = targetUrl;
        offlineRibbon.hidden = true;
      } else {
        srvBtn.classList.add('offline');
        wave.classList.add('offline');
        srvLabel.textContent = 'SERVER OFFLINE';
        srvBtn.title = res.error ?? 'Unreachable';
        offlineRibbon.hidden = false;
      }
    };

    const getName = () => {
      const n = nameInput.value.trim().slice(0, 16) || 'DRIVER';
      nameInput.value = n;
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

    // Left Deck: TX // Broadcast Channel (Host)
    const txDeck = el('section', 'mp-deck-unit tx');
    const txTop = el('div');
    const txDesc = el('p', 'mp-deck-desc', 'Open a private 4-letter frequency. Set circuit, lighting, AI pack & fair-play rules, then share your invite link.');
    txTop.append(
      el('div', 'mp-deck-kicker', '● TX // BROADCAST CHANNEL'),
      el('h2', '', 'HOST FREQUENCY'),
      txDesc,
    );

    const resolved = resolveLoadout(ctx.players[0].loadout);
    const className = classesFor().find((c) => c.id === resolved.car.class)?.name ?? resolved.car.class;
    const telemetry = garageTelemetry(resolved.stats, ctx.settings.speedUnit);

    const radarBox = el('div', 'mp-radar-box');
    const radarWrap = el('div');
    radarWrap.innerHTML = RADAR_SVG;
    const radarMeta = el('div', 'mp-radar-meta');
    radarMeta.append(
      el('small', '', 'ACTIVE CHASSIS'),
      el('strong', '', resolved.car.name),
      el('span', '', `${telemetry.topSpeed.toUpperCase()} · ${className.toUpperCase()} CLASS`),
    );
    const radarCar = el('div', 'mp-radar-car');
    radarCar.style.setProperty('--paint', paintHex(resolved.slots.paint));
    radarCar.innerHTML = battleCar(resolved.car.id);
    radarBox.append(radarWrap, radarMeta, radarCar);

    const hostBtn = button('', async () => {
      if (busy) return;
      const url = getUrl();
      if (!url) {
        setStatus('No server configured. Open ⚙ SERVER to set a URL.', true);
        toggleDrawer(true);
        return;
      }
      busy = true;
      setStatus('Opening frequency...');
      const relay = new RelayClient();
      attempt = relay;
      try {
        await relay.createRoom(url, getName(), ctx.players[0].loadout, {
          trackId: TRACKS.find((t) => t.selectable)?.id ?? ctx.trackId,
          laps: typeof ctx.options.laps === 'number' ? ctx.options.laps : getTrackDef(ctx.trackId).defaultLaps,
          difficulty: ctx.settings.defaultDifficulty,
          look: 'night',
          aiCount: 0,
          mpCatchup: false,
          stockFairPlay: true,
        });
        if (!mounted || attempt !== relay) { relay.close(); return; }
        attempt = null;
        setRelay(relay, ctx, { openLobby: mpLobbyScreen, openRoom: (notice) => onlineRoomScreen(notice) });
        ctx.nav.push(mpLobbyScreen(relay));
      } catch (err) {
        relay.close();
        setStatus(err instanceof Error ? err.message : 'Unable to open frequency', true);
      } finally {
        if (attempt === relay) { attempt = null; busy = false; }
      }
    }, 'mp-dispatch-cta tx' + (hasInvite ? '' : ' primary'));
    hostBtn.append(el('span', '', 'OPEN FREQUENCY'), el('span', '', '↗'));
    hostBtn.autofocus = !hasInvite;
    txDeck.append(txTop, radarBox, hostBtn);

    // Right Deck: RX // Tune In By Code (Join)
    const rxDeck = el('section', 'mp-deck-unit rx');
    const rxTop = el('div');
    const rxDesc = el('p', 'mp-deck-desc', 'Dial in your host’s 4-character channel code — or open their shared invite link.');
    rxTop.append(
      el('div', 'mp-deck-kicker', '◆ RX // TUNE IN BY CODE'),
      el('h2', '', 'JOIN FREQUENCY'),
      rxDesc,
    );

    const dialWell = el('div', 'mp-dial-well');
    const codeId = 'mp-code-dial-input';
    const dialHead = el('div', 'mp-dial-head');
    const dialLabel = el('label', '', 'CHANNEL FREQUENCY DIAL');
    dialLabel.setAttribute('for', codeId);
    dialHead.append(dialLabel, el('span', '', '4 CHARACTERS · TYPE OR PASTE'));

    const flapStage = el('div', 'mp-flap-stage');
    const codeInput = document.createElement('input');
    codeInput.id = codeId;
    codeInput.className = 'mp-flap-input';
    codeInput.maxLength = 4;
    codeInput.value = prefillCode;
    codeInput.autocomplete = 'off';
    codeInput.spellcheck = false;
    codeInput.setAttribute('aria-label', 'Four-character room code');

    const flapRow = el('div', 'mp-flap-row');
    flapRow.setAttribute('aria-hidden', 'true');
    const flaps = Array.from({ length: 4 }, () => el('div', 'mp-flap', '–'));
    flapRow.append(...flaps);
    flapStage.append(codeInput, flapRow);
    dialWell.append(dialHead, flapStage);

    const syncFlaps = () => {
      const normalized = normalizeRoomCode(codeInput.value);
      if (codeInput.value !== normalized) codeInput.value = normalized;
      const cursorIdx = Math.min(normalized.length, 3);
      flaps.forEach((flap, i) => {
        const ch = normalized[i];
        flap.textContent = ch ?? '–';
        flap.classList.toggle('filled', Boolean(ch));
        flap.classList.toggle('cursor', i === cursorIdx);
      });
    };
    codeInput.addEventListener('input', syncFlaps);
    codeInput.addEventListener('focus', syncFlaps);
    syncFlaps();

    const joinBtn = button('', async () => {
      if (busy) return;
      const url = getUrl();
      const code = normalizeRoomCode(codeInput.value);
      codeInput.value = code;
      syncFlaps();
      if (!url) {
        setStatus('No server configured. Open ⚙ SERVER to set a URL.', true);
        toggleDrawer(true);
        return;
      }
      if (!/^[A-Z0-9]{4}$/.test(code)) {
        setStatus('Enter the four-character channel code from your host.', true);
        codeInput.focus();
        return;
      }
      busy = true;
      setStatus(`Tuning to CH. ${code}...`);
      const relay = new RelayClient();
      attempt = relay;
      try {
        await relay.joinRoom(url, code, getName(), ctx.players[0].loadout);
        if (!mounted || attempt !== relay) { relay.close(); return; }
        attempt = null;
        setRelay(relay, ctx, { openLobby: mpLobbyScreen, openRoom: (notice) => onlineRoomScreen(notice) });
        ctx.nav.push(mpLobbyScreen(relay));
      } catch (err) {
        relay.close();
        setStatus(err instanceof Error ? err.message : 'Unable to join channel', true);
      } finally {
        if (attempt === relay) { attempt = null; busy = false; }
      }
    }, 'mp-dispatch-cta rx' + (hasInvite ? ' primary' : ''));
    joinBtn.append(el('span', '', hasInvite ? `LOCK CH. ${prefillCode} & JOIN` : 'LOCK FREQUENCY & JOIN'), el('span', '', '↗'));
    joinBtn.autofocus = hasInvite;
    rxDeck.append(rxTop, dialWell, joinBtn);

    nameInput.addEventListener('blur', () => { getName(); });
    nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        getName();
        (hasInvite ? joinBtn : hostBtn).focus();
      }
    });
    codeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        joinBtn.click();
      }
    });
    relayInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveRelayBtn.click();
      }
    });

    const deck = el('div', 'mp-radio-deck');
    deck.append(txDeck, rxDeck);

    body.append(header, drawer, offlineRibbon, deck, statusEl);
    void checkRelay();
  }, (backCtx) => {
    closeActiveRelay();
    backCtx.nav.pop();
  }, {
    opaque: true,
    hints: [
      { key: '←/→', pad: 'D-Pad', text: 'Switch deck' },
      { key: 'Q/E', pad: 'LB/RB', text: 'Switch deck' },
    ],
    onNavigate(action, { active }) {
      if (active instanceof HTMLInputElement) return false;
      if (action === 'left' || action === 'right' || action === 'tabPrev' || action === 'tabNext') {
        const inTx = Boolean(active.closest('.mp-deck-unit.tx'));
        const inRx = Boolean(active.closest('.mp-deck-unit.rx'));
        if (inTx && (action === 'right' || action === 'tabNext')) {
          const rxTarget = active.closest('article')?.querySelector<HTMLElement>('.mp-deck-unit.rx .mp-flap-input');
          rxTarget?.focus();
          return true;
        }
        if (inRx && (action === 'left' || action === 'tabPrev')) {
          const txTarget = active.closest('article')?.querySelector<HTMLElement>('.mp-deck-unit.tx .mp-dispatch-cta');
          txTarget?.focus();
          return true;
        }
      }
      return false;
    },
  });

  return {
    opaque: scr.opaque,
    mount: scr.mount,
    onInput: scr.onInput,
    unmount() {
      mounted = false;
      probeRevision++;
      probeAbort?.abort();
      probeAbort = null;
      attempt?.close();
      attempt = null;
      scr.unmount();
    },
  };
}
