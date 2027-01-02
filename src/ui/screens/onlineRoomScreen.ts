import { NET, resolveRelayUrl } from '../../net/netConfig';
import { probeRelay, RelayClient } from '../../net/RelayClient';
import { getTrackDef, TRACKS } from '../../tracks/registry';
import type { Screen } from '../stack';
import { button, el, screen } from '../widgets';
import { mpLobbyScreen } from './mpLobbyScreen';
import { closeActiveRelay, normalizeRoomCode, setRelay } from './mpSession';
import { nightPoster } from './onlinePoster';

export function onlineRoomScreen(initialNotice = '', initialCode = ''): Screen {
  let cleanup = () => {};
  let back = () => {};
  const scr = screen('mp-online', '', (body, ctx) => {
    closeActiveRelay();
    let attempt: RelayClient | undefined;
    let probe: AbortController | undefined;
    const poster = el('div', 'night-poster');
    poster.innerHTML = nightPoster(ctx.players[0].loadout);
    const header = el('header', 'online-head');
    const name = el('input');
    name.value = ctx.settings.playerName || 'Driver';
    name.maxLength = 16;
    name.spellcheck = false;
    name.autocomplete = 'off';
    const driver = el('label', '', 'Driver');
    driver.append(name);
    const saveName = () => {
      name.value = name.value.trim() || 'Driver';
      if (name.value !== ctx.settings.playerName) {
        ctx.settings.playerName = name.value;
        ctx.applySettings();
      }
      return name.value;
    };
    name.onblur = () => { saveName(); };
    const connection = el('span', 'online-status');
    header.append(el('b', '', 'Shinkai Bay   /   Private rooms   /   2–4 players'), driver, connection);

    const notice = el('p', 'online-notice', initialNotice);
    notice.setAttribute('role', 'status');
    const panel = el('div', 'online-actions');
    const code = el('input', 'online-code');
    code.id = 'online-room-code';
    code.value = normalizeRoomCode(initialCode);
    code.setAttribute('aria-label', 'Four-character room code');
    code.autocomplete = 'off';
    code.placeholder = '––––';
    code.spellcheck = false;
    code.oninput = () => {
      const clean = normalizeRoomCode(code.value);
      if (code.value !== clean) code.value = clean;
    };
    code.onpaste = e => {
      const pasted = e.clipboardData?.getData('text').trim();
      if (!pasted) return;
      e.preventDefault();
      code.value = normalizeRoomCode(pasted);
    };
    const create = button('Create Room', () => void connect(false), 'online-create');
    const join = button('Join Room', () => void connect(true), 'online-join');
    const primary = code.value.length === 4 ? join : create;
    primary.autofocus = true;
    const joinRow = el('div', 'online-join-row');
    joinRow.append(code, join);
    const codeLabel = el('label', '', 'Have a room code?');
    codeLabel.htmlFor = code.id;
    panel.append(el('h1', '', 'Online Battle'), create, codeLabel, joinRow, notice);
    name.onkeydown = e => { if (e.key === 'Enter') primary.focus(); };
    code.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); join.click(); } };

    const advanced = button('Connection Settings', () => toggle(!!drawer.hidden), 'online-settings');
    const drawer = el('div', 'online-drawer');
    drawer.hidden = true;
    const url = el('input');
    url.setAttribute('aria-label', 'Custom relay URL');
    url.placeholder = 'Default server';
    url.value = ctx.settings.relayUrl;
    const server = () => resolveRelayUrl(location.search, ctx.settings.relayUrl, location.hostname, location.origin);
    const save = button('Save', () => {
      const value = url.value.trim();
      if (value) {
        try {
          if (!['ws:', 'wss:'].includes(new URL(value).protocol)) throw new Error();
        } catch {
          notice.textContent = 'Enter a ws:// or wss:// address, or leave blank for the default.';
          url.focus();
          return;
        }
      }
      ctx.settings.relayUrl = value;
      ctx.applySettings();
      notice.textContent = '';
      toggle(false);
      void check();
    });
    url.onkeydown = e => { if (e.key === 'Enter') save.click(); };
    const retry = button('Retry', () => void check(), 'online-retry');
    retry.hidden = true;
    drawer.append(el('span', '', 'Custom server'), url, save, button('Cancel', () => toggle(false)));
    function toggle(open: boolean) {
      drawer.hidden = !open;
      advanced.setAttribute('aria-expanded', String(open));
      url.value = ctx.settings.relayUrl;
      if (open) url.focus();
      else advanced.focus();
    }
    async function check() {
      probe?.abort();
      probe = new AbortController();
      const { signal } = probe;
      connection.textContent = 'Checking…';
      retry.hidden = true;
      NET.relayUrl = server();
      const result = await probeRelay(NET.relayUrl, 5000, signal);
      if (signal.aborted) return;
      connection.textContent = result.ok ? '● Connected' : '● Offline';
      connection.classList.toggle('offline', !result.ok);
      retry.hidden = result.ok;
    }
    async function connect(joining: boolean) {
      if (attempt) return;
      if (joining && code.value.length !== 4) {
        notice.textContent = 'Enter the four-character code from your host.';
        code.focus();
        return;
      }
      const relay = new RelayClient();
      attempt = relay;
      notice.textContent = joining ? 'Joining room…' : 'Creating room…';
      try {
        const loadout = ctx.players[0].loadout;
        if (joining) await relay.joinRoom(server(), code.value, saveName(), loadout);
        else await relay.createRoom(server(), saveName(), loadout, {
          trackId: TRACKS.find(t => t.selectable)?.id ?? ctx.trackId,
          laps: typeof ctx.options.laps === 'number' ? ctx.options.laps : getTrackDef(ctx.trackId).defaultLaps,
          difficulty: ctx.settings.defaultDifficulty,
          look: 'night', aiCount: 0, mpCatchup: false, stockFairPlay: true,
        });
        if (attempt !== relay) { relay.close(); return; }
        attempt = undefined;
        setRelay(relay, ctx, { openLobby: mpLobbyScreen, openRoom: onlineRoomScreen });
        ctx.nav.push(mpLobbyScreen(relay));
      } catch (err) {
        relay.close();
        if (attempt === relay) {
          attempt = undefined;
          notice.textContent = err instanceof Error ? err.message : 'Connection failed. Try again.';
        }
      }
    }
    const tools = el('div', 'online-tools');
    tools.append(advanced, retry);
    body.append(poster, header, panel, tools, drawer);
    void check();
    back = () => { if (!drawer.hidden) toggle(false); else ctx.nav.pop(); };
    cleanup = () => { probe?.abort(); attempt?.close(); attempt = undefined; };
  }, () => back(), { opaque: true });
  return { ...scr, unmount() { cleanup(); scr.unmount(); } };
}
