import { formatTime } from '../game/systems/raceHud';
import type { TrackDef } from '../tracks/registry';
import type { LookPresetId } from '../render/lookPresets';
import type { Context } from './stack';
import { artwork, cachedLayout, layout } from './circuit';
import { edition, panorama, tint, titleArt } from './courseArt';
import { button, content, el } from './widgets';

const inks = ['var(--ink)', '#fff4dc', 'var(--spot)'] as const;

interface AtlasConfig {
  readonly code: string;
  readonly aria: string;
  readonly ratings?: { readonly speed: number; readonly technicality: number; readonly elevation: number; readonly tightness: number };
  readonly stops: readonly (readonly [file: string, label: string, iconPath: string])[];
  readonly arrows: readonly number[];
  readonly cuts: (data: ReturnType<typeof layout>) => number[];
  readonly pins: (data: ReturnType<typeof layout>, cuts: number[]) => number[];
  readonly dashed: (data: ReturnType<typeof layout>) => number[][];
}

const ATLAS_CONFIG: Record<'c1-shinkai-bay' | 'c2-kurogane-ridge' | 'c3-minato-interchange' | 'c4-arashi-dam' | 'c5-yotsuba-metro' | 'c6-tatsumi-wangan' | 'c7-sakuragi-canal' | 'c8-kazan-steelworks', AtlasConfig> = {
  'c1-shinkai-bay': {
    code: 'C1',
    aria: 'Shinkai Bay driving direction and districts',
    stops: [
      ['downtown', 'Downtown', 'M-5 4V-3H-1V4M1 4V-6H5V4'],
      ['skyway', 'Shuto Skyway', 'M-6 1H6M-4 5V-5Q0 2 4-5V5'],
      ['docks', 'Kuroshio Docks', 'M-5 5L-2-5L1 5M-6-1H6L-2-5M5-1V3'],
    ],
    arrows: [36, 107, 173, 235, 306, 378, 451],
    cuts: data => [0, data.edges.get('shutoRamp')!, data.edges.get('harbourJump')!, data.points.length],
    pins: (data, cuts) => [18, data.edges.get('skywaySweeper')!, cuts[2] + 22],
    dashed: data => data.tunnels,
  },
  'c2-kurogane-ridge': {
    code: 'C2',
    aria: 'Kurogane Ridge driving direction and sectors',
    stops: [
      ['kurogane-gallery', 'Cliff Gallery & PA', 'M-5 3H5M-4 3V-3Q0-6 4-3V3M-1 3V-1H1V3'],
      ['kurogane-ridge-split', 'Ridge Split & Stn', 'M0 5V0M0 0L-4-5M0 0L4-5'],
      ['kurogane-span', 'Kurogane Span', 'M-5 4H5M-3 4L-1-5L1 4M3 4L1-5'],
    ],
    arrows: [30, 95, 165, 235, 305, 375, 440],
    cuts: data => [0, data.edges.get('s3aRidgeClimb')!, data.edges.get('s5BridgeJump')!, data.points.length],
    pins: data => [
      Math.min(data.points.length - 1, (data.edges.get('s2CliffGallery') ?? 96) + 8),
      Math.min(data.points.length - 1, (data.edges.get('s3aRidgeClimb') ?? 160) + 28),
      Math.min(data.points.length - 1, (data.edges.get('s5BridgeJump') ?? 320) + 18),
    ],
    dashed: data => {
      const s2 = data.edges.get('s2CliffGallery') ?? 96;
      return [[s2, Math.min(data.points.length - 1, s2 + 19)]];
    },
  },
  'c3-minato-interchange': {
    code: 'C3',
    aria: 'Minato Freight & Interchange driving direction and sectors',
    ratings: { speed: 5, technicality: 4, elevation: 5, tightness: 3 },
    stops: [
      ['minato-freight', '3-Tier Interchange', 'M-6 4H6M-6 0H6M-6-4H6M-3 5V-5M3 5V-5'],
      ['minato-split', 'Flyover / Rail Split', 'M0 5V0M0 0L-4-5M0 0L4-5'],
      ['minato-quay-jump', 'Quay Jump & Tower', 'M-6 4L0-1L6 4M3 4V-5H5V4'],
    ],
    arrows: [24, 96, 168, 232, 304, 376, 438],
    cuts: data => [0, data.edges.get('jSplitFlyover')!, data.edges.get('s5QuayJump')!, data.points.length],
    pins: data => [
      Math.min(data.points.length - 1, data.edges.get('s2bHelicalClimb') ?? 98),
      Math.min(data.points.length - 1, (data.edges.get('jSplitFlyover') ?? 182) + 8),
      Math.min(data.points.length - 1, (data.edges.get('s5QuayJump') ?? 308) + 34),
    ],
    dashed: () => [],
  },
  'c4-arashi-dam': {
    code: 'C4',
    aria: 'Arashi Dam & Canyon driving direction and sectors',
    ratings: { speed: 4, technicality: 5, elevation: 5, tightness: 5 },
    stops: [
      ['arashi-dam-crest', 'Arashi Dam Crest', 'M-6 4H6M-5-2H5M-4 4V-2M0 4V-2M4 4V-2'],
      ['arashi-split-tunnels', 'Twin Split Tunnels', 'M0 5V0M0 0L-4-5M0 0L4-5'],
      ['arashi-spillway-jump', 'Spillway Plunge', 'M-6 4L0-1L6 4M3 4V-5H5V4'],
    ],
    arrows: [24, 96, 162, 224, 290, 356, 430],
    cuts: data => [0, data.edges.get('s3DamCrest')!, data.edges.get('s5SpillwayJump')!, data.points.length],
    pins: data => [
      Math.min(data.points.length - 1, (data.edges.get('s3DamCrest') ?? 175) + 24),
      Math.min(data.points.length - 1, (data.edges.get('jSplitMain') ?? 244) + 18),
      Math.min(data.points.length - 1, (data.edges.get('s5SpillwayJump') ?? 332) + 28),
    ],
    dashed: data => data.tunnels,
  },
  'c5-yotsuba-metro': {
    code: 'C5',
    aria: 'Yotsuba Metro Circuit driving direction and sectors',
    ratings: { speed: 3, technicality: 5, elevation: 4, tightness: 5 },
    stops: [
      ['yotsuba-concourse', 'Glass Concourse', 'M-6 4V-1Q0-6 6-1V4M-3 4V0M3 4V0'],
      ['yotsuba-trench-split', '3D Stacked Split', 'M0 5V0M0 0L-4-5M0 0L4-5'],
      ['yotsuba-plaza', 'Overpass & Clock Plaza', 'M-6 4L0-1L6 4M-2 4V-6H2V4'],
    ],
    arrows: [24, 92, 165, 224, 290, 355, 428],
    cuts: data => [0, data.edges.get('jSplitMain')!, data.edges.get('s4OverpassJump')!, data.points.length],
    pins: data => [
      6,
      Math.min(data.points.length - 1, (data.edges.get('trenchLower') ?? 140) + 22),
      Math.min(data.points.length - 1, (data.edges.get('s4OverpassJump') ?? 228) + 64),
    ],
    dashed: data => {
      const tr = data.edges.get('trenchLower') ?? 140;
      const jr = data.edges.get('jRejoinMain') ?? 190;
      return [[tr, Math.min(data.points.length - 1, jr)]];
    },
  },
  'c6-tatsumi-wangan': {
    code: 'C6',
    aria: 'Tatsumi Wangan Loop driving direction and sectors',
    ratings: { speed: 5, technicality: 3, elevation: 4, tightness: 3 },
    stops: [
      ['tatsumi-viaduct', 'Rainbow Viaduct & Hop', 'M-6 4H6M-4 4L-2-5L0 4M4 4L2-5'],
      ['tatsumi-tube', 'Immersed Bay Tube', 'M-6 4V0Q0-5 6 0V4M-3 4V1H3V4'],
      ['tatsumi-pa-split', 'Toll / Tatsumi PA Split', 'M0 5V0M0 0L-4-5M0 0L4-5'],
    ],
    arrows: [24, 96, 166, 232, 300, 368, 436],
    cuts: data => [0, data.edges.get('s3ImmersedTube')!, data.edges.get('jSplitMain')!, data.points.length],
    pins: data => [
      Math.min(data.points.length - 1, (data.edges.get('s2BayHop') ?? 140) + 12),
      Math.min(data.points.length - 1, (data.edges.get('s3ImmersedTube') ?? 210) + 40),
      Math.min(data.points.length - 1, (data.edges.get('jSplitMain') ?? 360) + 18),
    ],
    dashed: data => data.tunnels,
  },
  'c7-sakuragi-canal': {
    code: 'C7',
    aria: 'Sakuragi Old Town & Canal driving direction and sectors',
    ratings: { speed: 3, technicality: 5, elevation: 3, tightness: 4 },
    stops: [
      ['sakuragi-market', 'Market & Canal Split', 'M0 5V0M0 0L-4-5M0 0L4-5'],
      ['sakuragi-canal-split', '3D Canal Lock Split', 'M-6 3H6M-4 3L0-4L4 3M-5-4H5'],
      ['sakuragi-drawbridge', 'Drawbridge & Tram Depot', 'M-6 4L0-1L6 4M-3 4V-5H3V4'],
    ],
    arrows: [24, 96, 168, 240, 312, 384, 444],
    cuts: data => [0, data.edges.get('j6SplitMain')!, data.edges.get('s5DrawbridgeJump')!, data.points.length],
    pins: data => [
      Math.min(data.points.length - 1, (data.edges.get('marketArcade') ?? 80) + 16),
      Math.min(data.points.length - 1, (data.edges.get('canalUnderpass') ?? 240) + 24),
      Math.min(data.points.length - 1, (data.edges.get('s5DrawbridgeJump') ?? 320) + 38),
    ],
    dashed: data => data.tunnels,
  },
  'c8-kazan-steelworks': {
    code: 'C8',
    aria: 'Kazan Steelworks & Quarry driving direction and sectors',
    ratings: { speed: 4, technicality: 5, elevation: 5, tightness: 4 },
    stops: [
      ['kazan-foundry', 'Foundry & Furnaces', 'M-5 5V-2L-2-5H2L5-2V5M-2 5V1H2V5'],
      ['kazan-furnace-split', 'Jump / Slag Split', 'M0 5V0M0 0L-4-5M0 0L4-5'],
      ['kazan-quarry', 'Open-Pit Quarry', 'M-6 4H6M-5 1H5M-4-2H4M-3-5H3'],
    ],
    arrows: [24, 92, 162, 228, 294, 362, 430],
    cuts: data => [0, data.edges.get('jSplitMain')!, data.edges.get('s4QuarryPlunge')!, data.points.length],
    pins: data => [
      8,
      Math.min(data.points.length - 1, (data.edges.get('conveyorJump') ?? 205) + 28),
      Math.min(data.points.length - 1, (data.edges.get('s5PitHairpin') ?? 348) + 8),
    ],
    dashed: () => [],
  },
};

function trackCode(def: TrackDef, index: number): string {
  const cfg = ATLAS_CONFIG[def.id as keyof typeof ATLAS_CONFIG];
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

  // Filters become useful once the tickets fill the rail.
  const allTags = Array.from(new Set(
    tracks.flatMap(t => t.tags).filter(tag => tag !== 'test-fixture' && tag !== 'fixture'),
  ));
  let activeTag = 'all';

  const filterBar = el('div', 'atlas-filters');
  const rail = el('nav', 'atlas-rail');
  const confirmBtn = button('', () => {
    if (!current || rowById.get(current.id)?.disabled) return;
    ctx.trackId = current.id;
    next();
  }, 'primary atlas-confirm');

  let current: TrackDef | undefined;
  let visibleTracks: TrackDef[] = tracks;
  const rowById = new Map<string, HTMLButtonElement>();

  const updateSelectionChrome = (t: TrackDef) => {
    const pos = Math.max(0, visibleTracks.indexOf(t));
    counterEl.textContent = `${String(pos + 1).padStart(2, '0')} / ${String(visibleTracks.length).padStart(2, '0')}`;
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
    const cfg = ATLAS_CONFIG[t.id as keyof typeof ATLAS_CONFIG];
    tint(body,t);
    local?.preview(t.id);
    body.prepend(feature(t, code, ctx, cfg, local?.look));
    updateSelectionChrome(t);
  };

  let hydrateRaf = 0;
  const renderList = () => {
    if (hydrateRaf) { cancelAnimationFrame(hydrateRaf); hydrateRaf = 0; }
    visibleTracks = activeTag === 'all' ? tracks : tracks.filter(t => t.tags.includes(activeTag));
    if (!visibleTracks.length) visibleTracks = tracks;
    rail.replaceChildren();
    rowById.clear();

    const target = visibleTracks.find(t => t.id === (current?.id ?? local?.trackId ?? ctx.trackId)) ?? visibleTracks[0];
    const pendingHydrate: { def: TrackDef; map: HTMLElement; sub: HTMLElement; best: number | undefined }[] = [];
    const fillTicket = (def: TrackDef, map: HTMLElement, sub: HTMLElement, best: number | undefined, data: ReturnType<typeof layout>) => {
      map.innerHTML = `<svg viewBox="-4 -4 308 308" fill="none" stroke="currentColor" stroke-width="17" stroke-linejoin="round" aria-hidden="true"><path d="${data.path}${data.branches.join('')}"/></svg>`;
      sub.textContent = data.km + ' km  /  ' + (best === undefined ? edition(def).type : formatTime(best));
    };

    visibleTracks.forEach((t) => {
      const fullIdx = Math.max(0, tracks.indexOf(t));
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
      hydrateRaf = 0;
      if (!rail.isConnected || !pendingHydrate.length) return;
      const item = pendingHydrate.shift()!;
      fillTicket(item.def, item.map, item.sub, item.best, layout(item.def));
      if (pendingHydrate.length) hydrateRaf = requestAnimationFrame(hydrateNext);
    };
    if (pendingHydrate.length) hydrateRaf = requestAnimationFrame(hydrateNext);
  };

  rail.addEventListener('pointermove', (e) => {
    if (!e.movementX && !e.movementY) return;
    const target = e.target instanceof Element ? e.target.closest<HTMLButtonElement>('button.track:enabled') : null;
    if (target && document.activeElement !== target) target.focus({ preventScroll: true });
  });

  rail.addEventListener('wheel', e => {
    if (rail.scrollWidth <= rail.clientWidth || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    e.preventDefault();
    rail.scrollLeft += e.deltaY;
  }, { passive: false });
  if (tracks.length > 5 && allTags.length > 1) {
    const mkFilter = (tag: string, label: string) => {
      const fb = button(label, () => {
        activeTag = tag;
        filterBar.querySelectorAll('button').forEach(x => x.classList.toggle('active', x.dataset.tag === activeTag));
        renderList();
      }, 'atlas-filter');
      fb.dataset.tag = tag;
      fb.classList.toggle('active', tag === activeTag);
      return fb;
    };
    filterBar.append(mkFilter('all', `All (${tracks.length})`));
    for (const tag of allTags) filterBar.append(mkFilter(tag, tag));
    heading.before(filterBar);
  }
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
