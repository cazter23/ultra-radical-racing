import { getTrackDef, TRACKS } from '../../tracks/registry';
import { NET, resolveRelayUrl } from '../../net/netConfig';
import { probeRelay, RelayClient } from '../../net/RelayClient';
import type { Screen } from '../stack';
import { button, el, screen } from '../widgets';
import { mpLobbyScreen } from './mpLobbyScreen';
import { closeActiveRelay, normalizeRoomCode, setRelay } from './mpSession';

/** Online Multi-PC Hub: check relay connectivity, host a room, or join via 4-letter code. */
export function onlineRoomScreen(initialNotice = '', initialCode = ''): Screen {
  let busy = false;
  let mounted = false;
  let attempt: RelayClient | null = null;
  let probeRevision = 0;
  let probeAbort: AbortController | null = null;
  const prefillCode = normalizeRoomCode(initialCode);
  const scr = screen('board mp-online', 'Online Battle', (body, ctx) => {
    closeActiveRelay();
    mounted = true;
    busy = false;

    const pill = el('div', 'mp-status-pill', 'Checking relay...');
    const hasInvite = prefillCode.length === 4;
    const noticeText = initialNotice || (hasInvite ? `Invite code ${prefillCode} ready — check your Driver Name and press Enter to join.` : '');
    const errorEl = el('p', 'mp-note', noticeText);
    if (initialNotice) errorEl.style.color = 'var(--magenta)';
    else if (hasInvite) errorEl.style.color = 'var(--cyan)';

    const nameLabel = el('label', '', 'Driver Name');
    const nameInput = document.createElement('input');
    nameInput.className = 'mp-input';
    nameInput.maxLength = 16;
    nameInput.placeholder = 'DRIVER';
    nameInput.value = ctx.settings.playerName || 'DRIVER';
    const nameWrap = el('div', 'mp-field-row');
    nameWrap.append(nameLabel, nameInput);

    const codeLabel = el('label', '', 'Room Code (4 Characters)');
    const codeInput = document.createElement('input');
    codeInput.className = 'mp-input';
    codeInput.maxLength = 4;
    codeInput.placeholder = 'K9TX';
    codeInput.value = prefillCode;
    codeInput.autocomplete = 'off';
    codeInput.spellcheck = false;
    codeInput.addEventListener('input', () => {
      const normalized = normalizeRoomCode(codeInput.value);
      if (codeInput.value !== normalized) codeInput.value = normalized;
    });
    const codeWrap = el('div', 'mp-field-row');
    codeWrap.append(codeLabel, codeInput);

    const relayLabel = el('label', '', 'Relay URL (ws:// or wss://)');
    const relayInput = document.createElement('input');
    relayInput.className = 'mp-input lower';
    relayInput.placeholder = 'ws://localhost:8787';
    relayInput.value = NET.relayUrl || resolveRelayUrl(location.search, ctx.settings.relayUrl, location.hostname, location.origin);
    const relayWrap = el('div', 'mp-field-row');
    relayWrap.append(relayLabel, relayInput);

    const checkRelay = async () => {
      probeAbort?.abort();
      probeAbort = new AbortController();
      const revision = ++probeRevision;
      const targetUrl = relayInput.value.trim();
      NET.relayUrl = targetUrl;
      pill.className = 'mp-status-pill';
      pill.textContent = targetUrl ? 'Probing relay...' : 'No relay URL configured';
      if (!targetUrl) {
        pill.className = 'mp-status-pill err';
        return;
      }
      const res = await probeRelay(targetUrl, 5000, probeAbort.signal);
      if (!mounted || revision !== probeRevision) return;
      if (res.ok) {
        pill.className = 'mp-status-pill ok';
        pill.textContent = `Connected · ${res.rttMs} ms`;
      } else {
        pill.className = 'mp-status-pill err';
        pill.textContent = 'Unable to connect — retry or check with school IT.';
        pill.title = res.error ?? 'Unreachable';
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

    const hostBtn = button('Host Room · Create Code', async () => {
      if (busy) return;
      const url = getUrl();
      if (!url) {
        errorEl.style.color = 'var(--magenta)';
        errorEl.textContent = 'Server not configured. Open Advanced connection settings.';
        return;
      }
      busy = true;
      errorEl.style.color = 'var(--cyan)';
      errorEl.textContent = 'Creating room...';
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
        errorEl.style.color = 'var(--magenta)';
        errorEl.textContent = err instanceof Error ? err.message : 'Unable to create room';
      } finally {
        if (attempt === relay) { attempt = null; busy = false; }
      }
    }, hasInvite ? '' : 'primary');
    hostBtn.autofocus = !hasInvite;

    const joinBtn = button('Join Room by Code', async () => {
      if (busy) return;
      const url = getUrl();
      const code = normalizeRoomCode(codeInput.value);
      codeInput.value = code;
      if (!url) {
        errorEl.style.color = 'var(--magenta)';
        errorEl.textContent = 'Server not configured. Open Advanced connection settings.';
        return;
      }
      if (!/^[A-Z0-9]{4}$/.test(code)) {
        errorEl.style.color = 'var(--magenta)';
        errorEl.textContent = 'Enter the four-character room code from your friend.';
        codeInput.focus();
        return;
      }
      busy = true;
      errorEl.style.color = 'var(--cyan)';
      errorEl.textContent = `Joining ${code}...`;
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
        errorEl.style.color = 'var(--magenta)';
        errorEl.textContent = err instanceof Error ? err.message : 'Unable to join room';
      } finally {
        if (attempt === relay) { attempt = null; busy = false; }
      }
    }, hasInvite ? 'primary' : '');
    joinBtn.autofocus = hasInvite;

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

    nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        getName();
        hostBtn.focus();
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

    const leftBox = el('section', 'list');
    leftBox.style.width = 'min(40vw, 56vh)';
    leftBox.append(pill, nameWrap, hostBtn, codeWrap, joinBtn, errorEl);

    const retryBtn = button('Retry Connection', () => { void checkRelay(); });
    const advanced = el('div', 'mp-advanced');
    advanced.hidden = true;
    relayInput.disabled = true;
    saveRelayBtn.disabled = true;
    advanced.append(relayWrap, saveRelayBtn);
    const advancedBtn = button('Advanced connection settings', () => {
      advanced.hidden = !advanced.hidden;
      relayInput.disabled = advanced.hidden;
      saveRelayBtn.disabled = advanced.hidden;
      advancedBtn.setAttribute('aria-expanded', String(!advanced.hidden));
    });
    advancedBtn.setAttribute('aria-expanded', 'false');
    const card = el('aside', 'mp-card');
    const radio = el('span', 'relay-wave');
    radio.innerHTML = `<svg viewBox="0 0 300 78" aria-hidden="true">
      <g fill="none" stroke="currentColor" stroke-width="2">
      ${[12,23,34].map(r => `<path d="M${150-r*.7} ${36-r*.7}a${r} ${r} 0 0 0 0 ${r*1.4}M${150+r*.7} ${36-r*.7}a${r} ${r} 0 0 1 0 ${r*1.4}"/>`).join('')}
      <path d="M0 42H31L37 32L42 51L49 18L56 64L62 36L67 42H105M195 42H225L232 18L239 62L244 35L250 46L256 42H300M134 77L150 36L166 77M139 64H161"/>
      </g><circle cx="150" cy="36" r="5" fill="#ff6239"/></svg>`;
    card.append(radio,
      el('h2', '', 'Room channel'),
      el('p', 'mp-note', 'Everyone opens this website. Host a room, share the code, and have your friends join. Up to 4 players, each on their own computer.'),
      el('p', 'mp-note', 'Host: keep this game tab open during the race. If the school blocks the connection, ask school IT to allow the site.'),
      retryBtn, advancedBtn, advanced,
    );

    body.append(leftBox, card);
    void checkRelay();
  }, (backCtx) => {
    closeActiveRelay();
    backCtx.nav.pop();
  });
  return {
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
