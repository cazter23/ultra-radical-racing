import { formatTime } from '../game/systems/raceHud';
import type { TrackDef } from '../tracks/registry';
import type { Context } from './stack';
import { artwork, circuit, layout, wordmark } from './circuit';
import { button, content, el } from './widgets';

const inks = ['#40f2dc', '#ffae51', '#ef7897'] as const;

interface AtlasConfig {
  readonly code: string;
  readonly aria: string;
  readonly blurb: string;
  readonly ratings: readonly (readonly [string, number])[];
  readonly stops: readonly (readonly [file: string, label: string, iconPath: string])[];
  readonly arrows: readonly number[];
  readonly cuts: (data: ReturnType<typeof layout>) => number[];
  readonly pins: (data: ReturnType<typeof layout>, cuts: number[]) => number[];
  readonly dashed: (data: ReturnType<typeof layout>) => number[][];
}

const ATLAS_CONFIG: Record<'c1-shinkai-bay' | 'c2-kurogane-ridge', AtlasConfig> = {
  'c1-shinkai-bay': {
    code: 'C1',
    aria: 'Shinkai Bay driving direction and districts',
    blurb: 'Launch downtown. Climb the Shuto Skyway, clear the harbour jump and brake for the Pier 7 hairpin.',
    ratings: [['Speed', 5], ['Technicality', 3], ['Elevation', 3], ['Tightness', 4]],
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
    blurb: 'Launch off the causeway. Thread the cliff gallery, split the elevated ridge, drift the switchbacks and fly the bay span.',
    ratings: [['Speed', 4], ['Technicality', 5], ['Elevation', 5], ['Tightness', 4]],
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
};

function diagram(def: TrackDef, cfg: AtlasConfig) {
  const data = layout(def);
  const box = el('section', 'atlas-map');
  const { points, heights } = data;
  const high = Math.max(...heights), low = Math.min(...heights);
  const section = (a: number, b: number) => 'M' + [...points, data.start].slice(a, b + 1).join(' ');
  const cuts = cfg.cuts(data);
  const sectors = inks.map((color, i) =>
    `<path stroke="${color}" d="${section(cuts[i], cuts[i + 1])}"/>`).join('');
  const branchCasings = data.branches.map(d => `<path stroke="#02101e" stroke-width="8" d="${d}"/>`).join('');
  const branchPaths = data.branches.map(d => `<path stroke="#ffae51" stroke-width="4" d="${d}"/>`).join('');
  const arrows = cfg.arrows.map(i => {
    const [x, y] = points[i].map(Number), [u, v] = points[(i + 1) % points.length].map(Number);
    return `<path transform="translate(${x} ${y}) rotate(${Math.atan2(v - y, u - x) * 180 / Math.PI})" d="M-3-3L2 0L-3 3"/>`;
  }).join('');
  const pins = cfg.pins(data, cuts).map((j, i) => {
    const [x, y] = points[j];
    return `<g transform="translate(${x} ${y})"><circle r="10" fill="#051828" stroke="${inks[i]}"/>
      <path stroke="${inks[i]}" stroke-width="1.4" d="${cfg.stops[i][2]}"/></g>`;
  }).join('');
  const grade = heights.map((h, i) => [i, 31 - 27 * (h - low) / Math.max(high - low, 1)]).join(' ');
  box.append(el('strong', '', `${cfg.code}   /   ${data.km} km`));
  const chart = el('div', 'chart');
  chart.innerHTML = `<svg viewBox="-12 -10 324 320" fill="none" aria-label="${cfg.aria}">
    <polygon points="${data.coast}" fill="#0c4355" stroke="#247289"/>
    <path d="${data.streets.join('')}" stroke="#416073" stroke-width="4"/>
    ${branchCasings}
    <path d="${data.path}" stroke="#02101e" stroke-width="10"/>
    ${branchPaths}
    <g stroke-width="5" stroke-linejoin="round">${sectors}</g>
    <g stroke="#071728" stroke-width="2">${arrows}</g>
    ${cfg.dashed(data).map(([a, b]) => `<path d="${section(a, b)}" stroke="#071728" stroke-width="6" stroke-dasharray="3 3"/>`).join('')}
    <g transform="translate(${data.start})"><path fill="white" d="M-10-4H10V4H-10Z"/>
    <path fill="#071723" d="M-10-4h4v4h4v4h-4V0h-4ZM-2-4h4v4h4v4H2V0h-4ZM6-4h4V0H6Z"/></g>
    ${pins}</svg>`;
  const profile = el('div', 'grade');
  profile.append(el('span', '', 'Elevation'), el('b', '', Math.round(high - low) + ' m range'));
  profile.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 480 34" preserveAspectRatio="none">
    <polygon fill="#40f2dc25" points="0,34 ${grade} 480,34"/>
    <polyline fill="none" points="${grade}" stroke="#40f2dc" stroke-width="2"/></svg>`);
  box.append(chart, profile);
  return box;
}

function feature(def: TrackDef, ctx: Context, cfg: AtlasConfig) {
  const panel = el('section', 'atlas-feature');
  artwork(panel, def);
  const info = el('div', 'atlas-info');
  info.append(wordmark(def), el('p', '', cfg.blurb));
  const meters = el('div', 'atlas-meters');
  // Art-directed course ratings, independent of race settings.
  for (const [label, level] of cfg.ratings) {
    const row = el('span', '', label);
    row.setAttribute('aria-label', label + ' ' + level + ' of 5');
    for (let i = 0; i < 5; i++) row.append(el('i', i < level ? 'lit' : ''));
    meters.append(row);
  }
  const laps = Object.values(ctx.garage.bestTimes[def.id] ?? {}).flatMap(b => b.lap ? [b.lap] : []);
  info.append(meters, el('strong', 'atlas-best', 'Personal best   /   ' + (laps.length ? formatTime(Math.min(...laps)) : 'No lap recorded')));
  const photos = el('div', 'atlas-photos');
  cfg.stops.forEach(([file, label], i) => {
    const frame = el('figure'), image = el('img');
    image.src = 'circuits/' + file + '.webp';
    image.alt = '';
    frame.style.setProperty('--ink', inks[i]);
    frame.append(image, el('figcaption', '', '0' + (i + 1) + '   /   ' + label));
    photos.append(frame);
  });
  panel.append(info, photos, diagram(def, cfg));
  return panel;
}

export function atlas(body: HTMLElement, tracks: TrackDef[], ctx: Context, next: () => void) {
  body.classList.add('atlas');
  const rail = el('nav', 'atlas-rail');
  let current: TrackDef | undefined;
  const display = (t: TrackDef) => {
    if (t === current) return;
    current = t;
    body.querySelector('.atlas-feature')?.remove();
    const cfg = ATLAS_CONFIG[t.id as keyof typeof ATLAS_CONFIG];
    if (cfg) body.prepend(feature(t, ctx, cfg));
    else {
      const panel = el('section', 'atlas-feature');
      artwork(panel, t);
      const info = el('div', 'atlas-info');
      info.append(wordmark(t), el('p', '', t.description + ' · ' + layout(t).km + ' km'));
      panel.append(info, circuit(t));
      body.prepend(panel);
    }
  };
  for (const t of tracks) {
    const b = content('track',t.id,button(tracks.length===1?'Select '+t.name+'   ›':t.name,()=>{
      ctx.trackId=t.id;
      next();
    },'track'),ctx);
    b.autofocus = ctx.trackId === t.id;
    b.onfocus = () => { display(t); b.scrollIntoView({block:'nearest',inline:'nearest'}); };
    rail.append(b);
  }
  body.append(rail);
  display(tracks.find(t=>t.id===ctx.trackId) ?? tracks[0]);
}
