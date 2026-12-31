import { formatTime } from '../game/systems/raceHudFormat';
import type { TrackDef } from '../tracks/registry';
import type { LookPresetId } from '../render/lookPresets';
import type { Context } from './stack';
import { artwork, cachedLayout, layout } from './circuit';
import { getCircuitUiMeta, type CircuitAtlasMeta as AtlasConfig } from './circuitMeta';
import { edition, panorama, tint, titleArt } from './courseArt';
import { button, content, el } from './widgets';

const inks = ['var(--ink)', '#fff4dc', 'var(--spot)'] as const;

export function hasAtlasConfig(trackId: string): boolean {
  return Boolean(getCircuitUiMeta(trackId)?.atlas);
}

function trackCode(def: TrackDef, index: number): string {
  const cfg = getCircuitUiMeta(def.id)?.atlas;
  if (cfg) return cfg.code;
  const match = def.id.match(/^([a-z]\d+)-/i);
  return match ? match[1].toUpperCase() : String(index + 1).padStart(2, '0');
}

function bestLapFor(ctx: Context, trackId: string): number | undefined {
  const laps = Object.values(ctx.garage.bestTimes[trackId] ?? {}).flatMap(b => (b.lap ? [b.lap] : []));
  return laps.length ? Math.min(...laps) : undefined;
}

function diagram(def: TrackDef, code: string, cfg?: AtlasConfig) {
  const data = layout(def);
  const box = el('section', 'atlas-map');
  const { points, heights } = data;
  const high = Math.max(...heights), low = Math.min(...heights);
  const section = (a: number, b: number) => 'M' + [...points, data.start].slice(a, b + 1).join(' ');
  const cuts = cfg ? cfg.cuts(data) : [0, Math.floor(points.length / 3), Math.floor((points.length * 2) / 3), points.length];
  const sectors = inks.map((color, i) =>
    `<path stroke="${color}" d="${section(cuts[i], cuts[i + 1])}"/>`).join('');
  const branchCasings = data.branches.map(d => `<path stroke="#02101e" stroke-width="8" d="${d}"/>`).join('');
  const branchPaths = data.branches.map(d => `<path stroke="#ffae51" stroke-width="4" d="${d}"/>`).join('');
  const arrowIndices = cfg
    ? cfg.arrows
    : Array.from({ length: 6 }, (_, i) => Math.floor(((i + 0.5) * points.length) / 6));
  const arrows = arrowIndices.map(i => {
    const [x, y] = points[i].map(Number), [u, v] = points[(i + 1) % points.length].map(Number);
    return `<path transform="translate(${x} ${y}) rotate(${Math.atan2(v - y, u - x) * 180 / Math.PI})" d="M-3-3L2 0L-3 3"/>`;
  }).join('');
  const pins = cfg
    ? cfg.pins(data, cuts).map((j, i) => {
      const [x, y] = points[j];
      return `<g transform="translate(${x} ${y})"><circle r="10" fill="#051828" stroke="${inks[i]}"/>
        <path stroke="${inks[i]}" stroke-width="1.4" d="${cfg.stops[i][2]}"/></g>`;
    }).join('')
    : '';
  const dashed = (cfg ? cfg.dashed(data) : data.tunnels)
    .map(([a, b]) => `<path d="${section(a, b)}" stroke="#071728" stroke-width="6" stroke-dasharray="3 3"/>`).join('');
  const grade = heights.map((h, i) => [i, 31 - 27 * (h - low) / Math.max(high - low, 1)]).join(' ');
  box.append(el('strong', '', `${code}   /   ${data.km} km`));
  const chart = el('div', 'chart');
  chart.innerHTML = `<svg viewBox="-12 -10 324 320" fill="none" aria-label="${cfg?.aria ?? def.name + ' circuit layout'}">

    <path d="${data.streets.join('')}" stroke="#344152" stroke-width="4"/>
    ${branchCasings}
    <path d="${data.path}" stroke="#020712" stroke-width="11"/>
    ${branchPaths}
    <path class="lap-trace" pathLength="1" d="${data.path}"/><g stroke-width="6" stroke-linejoin="round">${sectors}</g>
    <g stroke="#071728" stroke-width="2">${arrows}</g>
    ${dashed}
    <g transform="translate(${data.start})"><path fill="white" d="M-10-4H10V4H-10Z"/>
    <path fill="#071723" d="M-10-4h4v4h4v4h-4V0h-4ZM-2-4h4v4h4v4H2V0h-4ZM6-4h4V0H6Z"/></g>
    ${pins}</svg>`;
  const profile = el('div', 'grade');
  profile.append(el('span', '', 'Elevation'), el('b', '', Math.round(high - low) + ' m range'));
  profile.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 480 34" preserveAspectRatio="none">
    <polygon fill="var(--ink)" opacity=".18" points="0,34 ${grade} 480,34"/>
    <polyline fill="none" points="${grade}" stroke="var(--ink)" stroke-width="2"/></svg>`);
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('class', 'lap-dot');
    dot.setAttribute('r', '5');
    dot.style.offsetPath = 'path("' + data.path + '")';
    chart.querySelector('svg')!.append(dot);
  }
  box.append(chart, profile);
  return box;
}

function feature(def: TrackDef, code: string, ctx: Context, cfg?: AtlasConfig, look?: LookPresetId) {
  const panel = el('section', 'atlas-feature');
  const art = panorama(def,look);
  if (art) panel.innerHTML = art;
  else artwork(panel, def);
  const info = el('div', 'atlas-info');
  const print = edition(def);
  const tag = el('div', 'course-tag');
  tag.append(el('b', '', code), el('span', '', print.kana || print.type));
  const best = bestLapFor(ctx, def.id);
  const record = el('div', 'atlas-best');
  record.append(el('span', '', 'Best lap'), el('b', '', best === undefined ? '— : — . —' : formatTime(best)));
  info.append(tag, titleArt(def), el('p','',print.line), record);
  panel.append(info);
  if (cfg) {
    const strip = el('div', 'atlas-stops');
    cfg.stops.forEach(([, label], i) => {
      const stop = el('span','',label);
      stop.style.color = inks[i];
      strip.append(stop);
    });
    panel.append(strip);
  }
  panel.append(diagram(def, code, cfg));
  return panel;
}

export function atlas(body: HTMLElement, tracks: TrackDef[], ctx: Context, next: () => void,
  local?: { trackId?: string; look: LookPresetId; preview: (id: string) => void }) {
  body.classList.add('atlas');
  const heading = body.querySelector('h1')!;
  if (!local) heading.prepend(el('span','emblem','URR'));
  const indexCol = el('div', 'atlas-index');
  const counterEl = el('span', 'atlas-counter', '');
  heading.append(counterEl);

  const rail = el('nav', 'atlas-rail');
  const confirmBtn = button('', () => {
    if (!current || rowById.get(current.id)?.disabled) return;
    ctx.trackId = current.id;
    next();
  }, 'primary atlas-confirm');

  let current: TrackDef | undefined;
  const rowById = new Map<string, HTMLButtonElement>();

  const updateSelectionChrome = (t: TrackDef) => {
    const pos = Math.max(0, tracks.indexOf(t));
    counterEl.textContent = `${String(pos + 1).padStart(2, '0')} / ${String(tracks.length).padStart(2, '0')}`;
    confirmBtn.disabled = !!rowById.get(t.id)?.disabled;
    confirmBtn.textContent = local ? 'Start race ↗' : 'Select   ↗';
    for (const [id, btn] of rowById) {
      btn.classList.toggle('selected', id === t.id);
      btn.setAttribute('aria-pressed', String(id === t.id));
    }
  };

  const display = (t: TrackDef) => {
    if (t === current) {
      updateSelectionChrome(t);
      return;
    }
    if (current) ctx.playUiSfx?.('step', tracks.indexOf(t) / Math.max(1, tracks.length - 1));
    current = t;
    body.querySelector('.atlas-feature')?.remove();
    const fullIdx = Math.max(0, tracks.indexOf(t));
    const code = trackCode(t, fullIdx);
    const cfg = getCircuitUiMeta(t.id)?.atlas;
    tint(body,t);
    local?.preview(t.id);
    body.prepend(feature(t, code, ctx, cfg, local?.look));
    updateSelectionChrome(t);
  };

  const renderList = () => {
    const target = tracks.find(t => t.id === (local?.trackId ?? ctx.trackId)) ?? tracks[0];
    const pendingHydrate: { def: TrackDef; map: HTMLElement; sub: HTMLElement; best: number | undefined }[] = [];
    const fillTicket = (def: TrackDef, map: HTMLElement, sub: HTMLElement, best: number | undefined, data: ReturnType<typeof layout>) => {
      map.innerHTML = `<svg viewBox="-4 -4 308 308" fill="none" stroke="currentColor" stroke-width="17" stroke-linejoin="round" aria-hidden="true"><path d="${data.path}${data.branches.join('')}"/></svg>`;
      sub.textContent = data.km + ' km  /  ' + (best === undefined ? edition(def).type : formatTime(best));
    };

    tracks.forEach((t, fullIdx) => {
      const code = trackCode(t, fullIdx);
      const best = bestLapFor(ctx, t.id);
      const data = t === target ? layout(t) : cachedLayout(t);

      const b = content('track', t.id, button('', () => {}, 'track'), ctx);
      b.onclick = (event) => {
        if (local) {
          display(t);
          if (!event.detail) confirmBtn.focus();
          return;
        }
        // Mouse click on an unselected row previews first; keyboard Enter/Space or second click confirms.
        if (event.detail > 0 && current !== t) {
          display(t);
          return;
        }
        ctx.trackId = t.id;
        next();
      };
      tint(b,t);
      const stub = el('span','ticket-stub',code);
      const map = el('span','ticket-map');
      const label = el('span','ticket-text');
      const sub = el('span','', best === undefined ? edition(t).type : formatTime(best));
      label.append(el('b','',t.name), sub);
      if (data) fillTicket(t, map, sub, best, data);
      else pendingHydrate.push({ def: t, map, sub, best });
      b.append(stub,label,map);
      b.autofocus = target.id === t.id;
      b.onfocus = () => {
        display(t);
        b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      };
      rail.append(b);
      rowById.set(t.id, b);
    });

    display(target);

    // Hydrate non-selected ticket minimaps one per frame so opening Circuit Select never freezes for 150+ ms.
    const hydrateNext = () => {
      if (!rail.isConnected || !pendingHydrate.length) return;
      const item = pendingHydrate.shift()!;
      fillTicket(item.def, item.map, item.sub, item.best, layout(item.def));
      if (pendingHydrate.length) requestAnimationFrame(hydrateNext);
    };
    if (pendingHydrate.length) requestAnimationFrame(hydrateNext);
  };

  rail.addEventListener('pointermove', (e) => {
    if (document.body.classList.contains('kbd-nav') || (!e.movementX && !e.movementY)) return;
    const target = e.target instanceof Element ? e.target.closest<HTMLButtonElement>('button.track:enabled') : null;
    if (target && document.activeElement !== target) target.focus({ preventScroll: true });
  });

  rail.addEventListener('wheel', e => {
    if (rail.scrollWidth <= rail.clientWidth || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    e.preventDefault();
    rail.scrollLeft += e.deltaY;
  }, { passive: false });
  indexCol.append(rail, confirmBtn);
  body.append(indexCol);
  renderList();
  return (look: LookPresetId) => {
    if (!current || !local) return;
    local.look = look;
    const panel = body.querySelector('.atlas-feature');
    const svg = panorama(current, look);
    if (panel && svg) {
      panel.querySelector('.landscape')?.remove();
      panel.insertAdjacentHTML('afterbegin', svg);
    }
  };
}
