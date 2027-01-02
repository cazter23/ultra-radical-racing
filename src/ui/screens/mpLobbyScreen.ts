import { carRatings, getCar, ROSTER } from '../../car/cars';
import { PAINTS, resolveLoadout, TUNE_SLOTS, type CarLoadout } from '../../car/customization';
import { loadoutFor } from '../../meta/garage';
import { difficulties, type DifficultySetting } from '../../meta/settings';
import type { LobbyConfig, RoomState } from '../../net/protocol';
import type { RelayClient } from '../../net/RelayClient';
import { LOOK_PRESET_IDS, type LookPresetId } from '../../render/lookPresets';
import { getTrackDef, TRACKS } from '../../tracks/registry';
import { layout } from '../circuit';
import { getCircuitUiMeta } from '../circuitMeta';
import { panorama } from '../courseArt';
import { garageTelemetry } from '../garageWorkshop';
import type { Context, Screen } from '../stack';
import { button, el, option, screen } from '../widgets';
import { buildRoomInviteUrl, confirmRoomExit, launchOnlineRace } from './mpSession';
import { applyFairPlayLoadout, attachPaintSwatch, LOOK_LABELS } from './mpWidgets';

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

function rideDock(ctx: Context, relay: RelayClient, state: RoomState) {
  const roster = ROSTER.map(id => getCar(id));
  const paintIds = PAINTS.map(p => p.id);
  let selfLoadout = state.peers.find(p => p.peerId === relay.peerId)?.loadout ?? ctx.players[0].loadout;
  const dock = el('section', 'meet-dock');
  const rideWrap = el('div', 'mp-dock-ride');
  const rideKicker = el('div', 'mp-dock-kicker');
  const rideRoleLabel = el('b', '', 'YOUR RIDE');
  const rideRuleBadge = el('span', '', 'STOCK PERFORMANCE');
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
    rideRuleBadge.textContent = fair ? 'STOCK PERFORMANCE' : 'GARAGE BUILDS';
  };

  const paintByCar = new Map<string, string>();
  const carOpt = option('Car', roster.map((c) => c.id), selfLoadout.carId, (carId) => {
    const garageBuild = loadoutFor(ctx.garage, carId);
    const paint = paintByCar.get(carId) ?? garageBuild.slots.paint ?? paintIds[0];
    paintOpt.set(paint);
    syncPaintSwatch(paint);
    selfLoadout = { carId, slots: { ...garageBuild.slots, paint } };
    relay.sendJson({ type: 'lobby:car', loadout: selfLoadout });
    syncSelfStats(selfLoadout, relay.roomState?.config.stockFairPlay !== false);
  }, (id) => getCar(id).name);

  const initPaint = selfLoadout.slots.paint ?? paintIds[0];
  paintByCar.set(selfLoadout.carId, initPaint);
  const paintOpt = option('Paint', paintIds, initPaint, (paint) => {
    selfLoadout = { carId: selfLoadout.carId, slots: { ...selfLoadout.slots, paint } };
    relay.sendJson({ type: 'lobby:car', loadout: selfLoadout });
    paintByCar.set(selfLoadout.carId, paint);
    syncPaintSwatch(paint);
  }, (id) => PAINTS.find((pt) => pt.id === id)?.name ?? id);
  const syncPaintSwatch = attachPaintSwatch(paintOpt, initPaint);

  const pickers = el('div', 'mp-dock-pickers');
  pickers.append(carOpt, paintOpt);
  rideWrap.append(rideKicker, pickers);

  dock.append(rideWrap, statsWrap);
  return { dock, update(fair: boolean) { syncSelfStats(selfLoadout, fair); } };
}

function racePanel(ctx: Context, relay: RelayClient, initial: RoomState) {
  const root = el('section', 'meet-race');
  const route = createRouteStage();
  const summary = el('div', 'meet-summary');
  const editor = el('div', 'meet-editor');
  const edit = button('Edit Race Setup', () => toggle(!editing));
  let editing = false;
  const toggle = (open: boolean) => {
    editing = open;
    summary.hidden = open;
    editor.hidden = !open;
    edit.textContent = open ? 'Done' : 'Edit Race Setup';
    edit.setAttribute('aria-expanded', String(open));
    if (open) editor.querySelector('button')?.focus();
    else edit.focus();
  };
  editor.hidden = true;
  root.append(route.root, summary);
  const update = (config: Partial<LobbyConfig>) => relay.sendJson({ type: 'lobby:config', config });
  const c = initial.config;
  const tracks = TRACKS.filter(t => t.selectable || ctx.dev);
  const track = option('Circuit', tracks.map(t => t.id), c.trackId, trackId => update({ trackId }), id => getTrackDef(id).name);
  const laps = option('Laps', [1,2,3,4,5,6,7,8,9,10], c.laps, laps => update({ laps }));
  const look = option('Lighting', LOOK_PRESET_IDS, c.look, look => update({ look }), l => LOOK_LABELS[l]);
  const counts = [0,1,2,3,4,5,6];
  const ai = option('AI Rivals', counts, c.aiCount, aiCount => update({ aiCount }));
  const pace = option('AI Pace', difficulties, c.difficulty as DifficultySetting, difficulty => update({ difficulty }));
  const rules = option('Car Rules', [true,false], c.stockFairPlay !== false,
    stockFairPlay => update({ stockFairPlay }), fair => fair ? 'Stock' : 'Garage Builds');
  const catchup = option('Catch-Up', [false,true], !!c.mpCatchup, mpCatchup => update({ mpCatchup }));
  if (relay.isHost) {
    editor.append(track, laps, look, ai, pace, rules, catchup);
    root.append(editor, edit);
  } else root.append(el('small', '', 'Race setup by host'));
  function sync(state: RoomState) {
    const config = state.config;
    const limit = Math.min(6, 8 - state.peers.length);
    counts.splice(0, counts.length, ...Array.from({ length: limit + 1 }, (_, i) => i));
    const rivals = Math.min(limit, config.aiCount);
    const fair = config.stockFairPlay !== false;
    route.update(config.trackId, config.look);
    track.set(config.trackId);
    laps.set(config.laps);
    look.set(config.look);
    ai.set(rivals);
    pace.set(config.difficulty as DifficultySetting);
    rules.set(fair);
    catchup.set(!!config.mpCatchup);
    summary.replaceChildren();
    for (const [name, value] of [
      ['Laps', String(config.laps)], ['Lighting', LOOK_LABELS[config.look]],
      ['AI Rivals', rivals ? rivals + ' · ' + config.difficulty : 'None'],
      ['Car rules', fair ? 'Stock' : 'Garage builds'], ['Catch-up', config.mpCatchup ? 'On' : 'Off'],
    ]) summary.append(el('span', '', name), el('b', '', value));
  }
  return { root, sync, closeEditor() { if (!editing) return false; toggle(false); return true; } };
}

function driverLabels(ctx: Context, relay: RelayClient) {
  const root = el('div', 'meet-labels');
  const labels = new Map<number, HTMLElement>();
  const project = (id: number, x: number, y: number) => {
    const label = labels.get(id);
    if (!label) return;
    const left = (x * 100).toFixed(3) + '%';
    const top = (y * 100).toFixed(3) + '%';
    if (label.style.left !== left) label.style.left = left;
    if (label.style.top !== top) label.style.top = top;
  };
  function sync(state: RoomState) {
    for (const [id, label] of labels) {
      if (state.peers.some(p => p.peerId === id)) continue;
      label.remove();
      labels.delete(id);
    }
    const players = state.peers.map(p => {
      const isHost = state.hostId === p.peerId;
      const isLocal = relay.peerId === p.peerId;
      const ready = isHost || p.ready;
      let tag = labels.get(p.peerId);
      if (!tag) {
        tag = el('div', 'meet-tag');
        labels.set(p.peerId, tag);
        root.append(tag);
      }
      tag.classList.toggle('local', isLocal);
      tag.classList.toggle('ready', ready);
      const info = [isHost ? '♛ Host' : ready ? 'Ready' : 'Waiting'];
      if (isLocal) info.push('You');
      if (p.rttMs > 0) info.push(p.rttMs + ' ms');
      tag.replaceChildren(el('b', '', p.name), el('small', '', info.join(' · ')));
      return { ...p, isHost, isLocal, ready, loadout: applyFairPlayLoadout(p.loadout, state.config.stockFairPlay !== false) };
    });
    ctx.showMeet?.(players, project);
  }
  return { root, sync };
}

function roomHeader(ctx: Context, relay: RelayClient, code: string, leave: () => void) {
  const root = el('header', 'meet-header');
  const count = el('span');
  const status = el('div', 'meet-toast');
  status.setAttribute('role', 'status');
  let timer = 0;
  const notice = (message: string) => {
    clearTimeout(timer);
    status.textContent = message;
    timer = window.setTimeout(() => status.replaceChildren(), 2300);
  };
  const copy = async (link: boolean) => {
    const custom = new URLSearchParams(location.search).get('relay') || ctx.settings.relayUrl;
    const text = link ? buildRoomInviteUrl(location.href, code, custom) : code;
    try {
      await navigator.clipboard.writeText(text);
      if (root.isConnected) notice(link ? 'Invite link copied' : 'Room code copied');
    } catch {
      if (!root.isConnected) return;
      clearTimeout(timer);
      const field = el('input');
      field.readOnly = true;
      field.value = text;
      field.setAttribute('aria-label', 'Copy manually');
      field.onblur = () => status.replaceChildren();
      status.replaceChildren(field);
      field.select();
    }
  };
  const codeBtn = button(code, () => void copy(false), 'meet-code');
  codeBtn.title = 'Copy room code';
  const invite = () => void copy(true);
  root.append(el('strong', '', 'Online Battle'), el('small', '', 'Room'), codeBtn, count,
    button('Copy Invite Link', invite), button(relay.isHost ? 'Close Room' : 'Leave Room', leave));
  return { root, status, notice, count, invite, dispose() { clearTimeout(timer); } };
}

export function mpLobbyScreen(relay: RelayClient): Screen {
  let back = () => {};
  let cleanup = () => {};
  const scr = screen('mp-lobby', '', (body, ctx) => {
    const initial = relay.roomState;
    if (!initial) return ctx.home();
    const race = racePanel(ctx, relay, initial);
    const labels = driverLabels(ctx, relay);
    const ride = rideDock(ctx, relay, initial);
    const leave = () => {
      if (!confirmRoomExit(relay)) return;
      ctx.home('online');
    };
    back = () => { if (!body.inert && !race.closeEditor()) leave(); };
    const header = roomHeader(ctx, relay, initial.code, leave);
    const launch = button('', () => {
      const state = relay.roomState;
      if (!state) return;
      if (!relay.isHost) {
        const me = state.peers.find(p => p.peerId === relay.peerId);
        relay.sendJson({ type: 'lobby:ready', ready: !me?.ready });
      } else if (state.peers.length === 1) header.invite();
      else if (state.peers.every(p => p.peerId === state.hostId || p.ready)) {
        launchOnlineRace(relay, ctx, state);
      }
    }, 'meet-launch');
    launch.autofocus = true;
    ride.dock.append(launch);
    body.append(header.root, labels.root, race.root, ride.dock, header.status);
    function render(state: RoomState) {
      const guests = state.peers.filter(p => p.peerId !== state.hostId);
      const waiting = guests.filter(p => !p.ready).length;
      const ready = state.peers.find(p => p.peerId === relay.peerId)?.ready;
      header.count.textContent = state.peers.length + ' / 4 Drivers';
      launch.disabled = relay.isHost && waiting > 0;
      launch.classList.toggle('armed', relay.isHost ? !!guests.length && !waiting : !!ready);
      launch.textContent = relay.isHost
        ? !guests.length ? 'Invite Friends' : waiting ? 'Waiting for Players' : 'Start Race'
        : ready ? 'Unready' : 'Ready Up';
      if (launch.disabled && document.activeElement === launch) ride.dock.querySelector('button')?.focus();
      race.sync(state);
      ride.update(state.config.stockFairPlay !== false);
      labels.sync(state);
    }
    render(initial);
    const off = relay.onJson(msg => {
      if (msg.type === 'room:state') render(msg.state);
      if (msg.type === 'room:error') header.notice(msg.message);
    });
    cleanup = () => { off(); header.dispose(); ctx.hideMeet?.(); };
  }, () => back(), {
    opaque: false,
    hints: [{ key: '←/→', pad: 'D-Pad', text: 'Adjust' }, { key: 'Q/E', pad: 'LB/RB', text: 'Section' }],
    onNavigate(action, { all, active }) {
      if (action !== 'tabPrev' && action !== 'tabNext') return false;
      const zones = ['.meet-header', '.meet-race', '.meet-dock']
        .map(sel => all.filter(b => b.closest(sel))).filter(group => group.length);
      const index = zones.findIndex(group => group.includes(active));
      zones[(index + (action === 'tabNext' ? 1 : -1) + zones.length) % zones.length]?.[0]?.focus();
      return true;
    },
  });
  return { ...scr, unmount() { cleanup(); scr.unmount(); } };
}
