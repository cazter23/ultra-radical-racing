import { arashiPrint, minatoPrint, yotsubaPrint } from './coursePrints';
import { kuroganePrint } from './kuroganePrint';
import { kazanPrint } from './kazanPrint';
import { racePrint } from './racePrint';
import { tatsumiPrint } from './tatsumiPrint';
import { sakuragiPrint } from './sakuragiPrint';
import { getCar } from '../car/cars';
import { resolveLoadout } from '../car/customization';
import { entrantPaint, type RaceSetup } from '../game/raceSetup';
import { NetworkRoute } from '../track/NetworkRoute';
import type { TrackDef } from '../tracks/registry';
import { gridGraphics } from '../car/crews';
import { racerIdentity } from '../game/racerIdentity';
import type { LookPresetId } from '../render/lookPresets';
import { el } from './widgets';
import type { Screen } from './stack';

/** Fictional marque SVG crests shared by Garage and Multiplayer bays. */
export const MARQUES: Record<string, readonly [name: string, path: string]> = {
  'shinkai-rs': ['Aomi', 'M0 30 28 2H46L18 30ZM25 30 48 7 65 30H49L46 24H34Z'],
  'kanjo-r': ['Kuroi', 'M0 2H16V14L36 2H56L30 17L58 32H38L16 19V32H0Z'],
  'kitsune': ['Kuroi', 'M0 2H16V14L36 2H56L30 17L58 32H38L16 19V32H0Z'],
  'sora-spyder': ['Aomi', 'M0 30 28 2H46L18 30ZM25 30 48 7 65 30H49L46 24H34Z'],
  'bayside-280': ['Shuto Motors', 'M0 10H28L23 16H4ZM38 10H66L62 16H43ZM33 3L43 17L33 31L23 17Z'],
  'breaker-gt': ['Redline Works', 'M0 4H63L55 12H36L32 17H51L36 32H22L28 24H13L21 14H9Z'],
  'strada-evo': ['Kazan', 'M4 32L24 2H40L60 32H44L32 13L20 32ZM24 22H40L32 32Z'],
  'ronin-rx': ['Koru', 'M4 2H18L13 32H0ZM24 2H42L27 16L40 32H22L14 17ZM48 2H64L50 17L62 32H46L34 17Z'],
  'kurogane-tourer': ['Kazan', 'M4 32L24 2H40L60 32H44L32 13L20 32ZM24 22H40L32 32Z'],
  'koru-spec-v': ['Koru', 'M4 2H18L13 32H0ZM24 2H42L27 16L40 32H22L14 17ZM48 2H64L50 17L62 32H46L34 17Z'],
  'vector-s': ['Velora', 'M0 1H19L30 20 45 1H64L36 31H25ZM24 1H40L31 13Z'],
  'solstice-lm': ['Velora', 'M0 1H19L30 20 45 1H64L36 31H25ZM24 1H40L31 13Z'],
  'sirocco': ['Scuderia Veloce', 'M0 6L24 6L30 16L18 16ZM42 6L66 6L48 16L36 16ZM16 20H50L33 33Z'],
  'velune-45': ['Velune', 'M2 30L20 2H34L16 30ZM26 30L42 12L32 12L46 2H64L42 20L52 20L38 32Z'],
  'helios-9': ['Velora', 'M0 1H19L30 20 45 1H64L36 31H25ZM24 1H40L31 13Z'],
};

/** Screen-printed SVG illustration for a circuit + time-of-day look, when available. */
export function circuitPrintSvg(trackId: string, look: LookPresetId): string | null {
  if (trackId === 'c1-shinkai-bay') return racePrint(look);
  if (trackId === 'c2-kurogane-ridge') return kuroganePrint(look);
  if (trackId === 'c3-minato-interchange') return minatoPrint(look);
  if (trackId === 'c4-arashi-dam') return arashiPrint(look);
  if (trackId === 'c5-yotsuba-metro') return yotsubaPrint(look);
  if (trackId === 'c6-tatsumi-wangan') return tatsumiPrint(look);
  if (trackId === 'c7-sakuragi-canal') return sakuragiPrint(look);
  if (trackId === 'c8-kazan-steelworks') return kazanPrint(look);
  return null;
}

const outlines = new WeakMap<TrackDef, ReturnType<typeof outline>>();
const LOOK_NAMES: Record<string, string> = {
  night: 'Night',
  daylight: 'Daylight',
  goldenHour: 'Golden Hour',
  dusk: 'Dusk',
};

export interface LoadingScreen extends Screen {
  setStage(label: string, progress: number): void;
}

/** Sample in race order, starting exactly at the timing line. Keep the aspect ratio intact. */
export function outline(def: TrackDef) {
  const track = def.build();
  const points = Array.from({ length: 480 }, (_, i) => {
    const s = track.wrapS(track.startS + track.length * i / 480);
    const out = { x: 0, z: 0, tx: 0, tz: 0 };
    if ('compiledEdges' in track) {
      const { x, z, position } = track.sampleAt(s, out);
      return { x, z, y: position.y };
    }
    const { x, z } = track.sampleAt(s, out);
    return { x, z, y: 0 };
  });
  const branchSamples: { x: number; z: number }[][] = [];
  if (track instanceof NetworkRoute && track.legalSplits.length > 0) {
    const sec = { x: 0, z: 0, tx: 0, tz: 0 };
    for (const split of track.legalSplits) {
      const pts: { x: number; z: number }[] = [];
      for (let k = 0; k < 48; k++) {
        track.sampleBranchAt(split.id, (split.branchLength * k) / 47, sec);
        pts.push({ x: sec.x, z: sec.z });
      }
      branchSamples.push(pts);
    }
  }
  const allPts = branchSamples.length ? [...points, ...branchSamples.flat()] : points;
  const xs = allPts.map(p => p.x), zs = allPts.map(p => p.z);
  const left = Math.min(...xs), top = Math.min(...zs);
  const w = Math.max(...xs) - left, h = Math.max(...zs) - top;
  const scale = 280 / Math.max(w, h);
  const project = (x: number, z: number) => [
    (150 + (x - left - w / 2) * scale).toFixed(1),
    (150 + (z - top - h / 2) * scale).toFixed(1),
  ];
  const path = points.map(p => project(p.x, p.z));
  const branches = branchSamples.map(pts => 'M' + pts.map(p => project(p.x, p.z)).join(' '));
  const streets: string[] = [];
  const tunnels: number[][] = [];
  const edges = new Map<string, number>();
  let coast = '';
  if ('compiledEdges' in track) {
    const def = track.definition;
    const index = (s: number) => Math.round(track.wrapS(s - track.startS) * path.length / track.length);
    for (const o of track.occurrences) edges.set(o.edgeId, index(o.startS));
    coast = def.waterfront?.water.map(([x,z]) => project(x,z)).join(' ') ?? '';
    for (const edge of track.compiledEdges) {
      streets.push('M' + Array.from(edge.px, (x,i) => project(x,edge.pz[i])).join(' '));
      for (const t of edge.definition.tunnels ?? []) {
        for (const o of track.occurrences.filter(o => o.edgeId === edge.id)) {
          const at = (u: number) => index(o.startS + (o.direction === 1 ? u : o.length - u));
          tunnels.push([at(t.startU), at(t.endU)].sort((a,b) => a-b));
        }
      }
    }
    for (const j of def.junctions ?? []) for (const arm of j.blockedArms ?? []) {
      const [x,,z] = arm.origin, [dx,dz] = arm.dirXZ;
      streets.push('M' + project(x,z) + ' ' + project(x + dx * arm.visualLength, z + dz * arm.visualLength));
    }
  }
  return { edges, streets, tunnels, coast, heights: points.map(p => p.y), path: 'M' + path.join(' ') + 'Z', points: path, branches, start: path[0], length: track.length, km: (track.length / 1000).toFixed(2) };
}

export function cachedLayout(def: TrackDef) {
  return outlines.get(def);
}

export function layout(def: TrackDef) {
  const data = outlines.get(def) ?? outline(def);
  outlines.set(def, data);
  return data;
}

export function circuit(def: TrackDef, animate = false) {
  const data = layout(def);
  const box = el('div', 'circuit');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 300 300');
  svg.setAttribute('aria-hidden', 'true');
  for (const branchPath of data.branches) {
    const branch = document.createElementNS(svg.namespaceURI, 'path');
    branch.setAttribute('d', branchPath);
    branch.classList.add('branch');
    svg.append(branch);
  }
  const route = document.createElementNS(svg.namespaceURI, 'path');
  route.setAttribute('d', data.path);
  route.setAttribute('pathLength', '1');
  svg.append(route);
  if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const trace = route.cloneNode() as SVGPathElement;
    trace.classList.add('trace');
    svg.append(trace);
    // A compositor transform keeps the runner moving during synchronous city and GPU work.
    // Its square has the same extent as the SVG, so percentages survive a viewport resize.
    const marker = el('div', 'marker');
    box.append(marker);
    const keys = [...data.points, data.start].map(([x, y]) => ({
      transform: 'translate3d(' + Number(x) / 3 + '%, ' + Number(y) / 3 + '%, 0)',
    }));
    marker.animate(keys, { duration: 2000, iterations: Infinity });
  }
  const start = document.createElementNS(svg.namespaceURI, 'circle');
  start.setAttribute('cx', data.start[0]);
  start.setAttribute('cy', data.start[1]);
  start.setAttribute('r', '8');
  svg.append(start);
  box.append(svg, el('span', '', data.km + ' km'));
  return box;
}

export function artwork(node: HTMLElement, def: TrackDef) {
  if (def.poster) node.style.backgroundImage = 'url("' + def.poster.image + '")';
}

export function wordmark(def: TrackDef) {
  const word = el('div','event-type');
  word.dataset.course = def.id;
  if (def.id === 'c1-shinkai-bay') {
    const tag = el('div','c1-tag');
    tag.innerHTML = `<svg viewBox="0 0 96 36" aria-hidden="true"><path fill="currentColor" d="M0 36L8 0H96L88 36Z"/>
    <path stroke="#061826" stroke-width="2" fill="none" d="M8 23H49M17 31V5Q29 31 41 5V31M12 16L17 6M46 15L41 6"/>
    <text x="51" y="29" font-family="Barlow Condensed" font-size="31" font-style="italic" font-weight="800" fill="#061826">C1</text></svg>`;
    tag.append(el('span','','新海湾　高速環状線'));
    word.append(tag,el('strong','','Shinkai'),el('strong','','Bay'));
    return word;
  }
  if (def.id === 'c2-kurogane-ridge') {
    const tag = el('div','c1-tag');
    tag.innerHTML = `<svg viewBox="0 0 96 36" aria-hidden="true"><path fill="currentColor" d="M0 36L8 0H96L88 36Z"/>
    <path stroke="#061826" stroke-width="2" fill="none" d="M8 25H48M15 25L24 7L33 25M24 7V25M17 17L24 7L31 17M34 25L41 11L47 25"/>
    <text x="51" y="29" font-family="Barlow Condensed" font-size="31" font-style="italic" font-weight="800" fill="#061826">C2</text></svg>`;
    tag.append(el('span','','黒鉄峠　湾岸高架線'));
    word.append(tag,el('strong','','Kurogane'),el('strong','','Ridge'));
    return word;
  }
  if (def.id === 'c3-minato-interchange') {
    const tag = el('div','c1-tag');
    tag.innerHTML = `<svg viewBox="0 0 96 36" aria-hidden="true"><path fill="currentColor" d="M0 36L8 0H96L88 36Z"/>
    <path stroke="#061826" stroke-width="2" fill="none" d="M8 26H48M8 18H48M8 10H48M17 28V8M39 28V8"/>
    <text x="51" y="29" font-family="Barlow Condensed" font-size="31" font-style="italic" font-weight="800" fill="#061826">C3</text></svg>`;
    tag.append(el('span','','港貨物　立体交差'));
    word.append(tag,el('strong','','Minato'),el('strong','','Freight & Interchange'));
    return word;
  }
  if (def.id === 'c4-arashi-dam') {
    const tag = el('div','c1-tag');
    tag.innerHTML = `<svg viewBox="0 0 96 36" aria-hidden="true"><path fill="currentColor" d="M0 36L8 0H96L88 36Z"/>
    <path stroke="#061826" stroke-width="2" fill="none" d="M8 10H48M10 26H46M14 10V26M24 10V26M34 10V26M44 10V26"/>
    <text x="51" y="29" font-family="Barlow Condensed" font-size="31" font-style="italic" font-weight="800" fill="#061826">C4</text></svg>`;
    tag.append(el('span','','嵐ダム　渓谷道路'));
    word.append(tag,el('strong','','Arashi'),el('strong','','Dam & Canyon'));
    return word;
  }
  if (def.id === 'c5-yotsuba-metro') {
    const tag = el('div','c1-tag');
    tag.innerHTML = `<svg viewBox="0 0 96 36" aria-hidden="true"><path fill="currentColor" d="M0 36L8 0H96L88 36Z"/>
    <path stroke="#061826" stroke-width="2" fill="none" d="M8 26Q22 7 36 26M14 13H44M14 23H44M39 7V28"/>
    <text x="51" y="29" font-family="Barlow Condensed" font-size="31" font-style="italic" font-weight="800" fill="#061826">C5</text></svg>`;
    tag.append(el('span','','四葉メトロ　立体環状'));
    word.append(tag,el('strong','','Yotsuba'),el('strong','','Metro Circuit'));
    return word;
  }
  if (def.id === 'c7-sakuragi-canal') {
    const tag = el('div','c1-tag');
    tag.innerHTML = `<svg viewBox="0 0 96 36" aria-hidden="true"><path fill="currentColor" d="M0 36L8 0H96L88 36Z"/>
    <path stroke="#061826" stroke-width="2" fill="none" d="M8 25H48M14 25V12A10 10 0 0 1 34 12V25M12 10H36M38 25L43 9L48 25"/>
    <text x="51" y="29" font-family="Barlow Condensed" font-size="31" font-style="italic" font-weight="800" fill="#061826">C7</text></svg>`;
    tag.append(el('span','','桜木旧市街　運河通り'));
    word.append(tag,el('strong','','Sakuragi'),el('strong','','Old Town & Canal'));
    return word;
  }
  if (def.id === 'c8-kazan-steelworks') {
    const tag = el('div','c1-tag');
    tag.innerHTML = `<svg viewBox="0 0 96 36" aria-hidden="true"><path fill="currentColor" d="M0 36L8 0H96L88 36Z"/>
    <path stroke="#061826" stroke-width="2" fill="none" d="M10 27V12L15 7H22L27 12V27M31 27V14L35 9H41L45 14V27M8 18H47"/>
    <text x="51" y="29" font-family="Barlow Condensed" font-size="31" font-style="italic" font-weight="800" fill="#061826">C8</text></svg>`;
    tag.append(el('span','','火山製鉄所　採石場環状'));
    word.append(tag,el('strong','','Kazan'),el('strong','','Steelworks & Quarry'));
    return word;
  }
  word.append(el('strong','',def.name));
  return word;
}

export function startingGrid(def:TrackDef, setup: RaceSetup) {
  let rival = 0;
  return setup.entrants.map((e,i) => {
    const player = e.driver === 'player';
    const resolved = e.loadout && resolveLoadout(e.loadout);
    const graphics = !player && def.crewLiveries && !e.loadout?.slots.livery ? gridGraphics(rival) : resolved?.mods;
    const identity = racerIdentity(player ? -1 : rival++, graphics);
    return { ...identity, player, car:resolved?.car ?? getCar(e.carId), paint:resolved?.paint.base ?? entrantPaint(e,i).base };
  });
}

const roofs: Record<string,string> = {
  'shinkai-rs':'L35 6H57L76 15', 'breaker-gt':'L32 5H63L76 13H88V9H92',
  'kanjo-r':'L31 4H71L80 8L84 15', 'strada-evo':'L33 5H63L74 13H87V8H93',
  'vector-s':'L44 7H62L87 15', 'solstice-lm':'L43 8H55L77 13H89V5H93',
  'kitsune':'L34 8H53L79 14H86V11L91 12',
  'sora-spyder':'L35 7H46L50 13H62L69 8L83 14',
  'bayside-280':'L44 6H61L82 14H90V12L94 13',
  'ronin-rx':'L37 7H55L76 13H85V7H92V10L90 15',
  'kurogane-tourer':'L34 5H79L87 11L91 7H95',
  'koru-spec-v':'L33 5H62L75 13H85V5H93V8L91 14',
  'sirocco':'L48 8H63L85 15H92L95 13',
  'velune-45':'L38 7Q58 4 82 14H90V11L95 12',
  'helios-9':'L41 8H54L69 10L86 6L95 5V9L94 15',
};
const hex = (n:number) => '#' + n.toString(16).padStart(6,'0');

/** Paint-tinted side-profile SVG for any roster car (reused by loading grid and splitscreen bays). */
export function carProfileSvg(carId: string, paintHexColor: string): string {
  return `<svg viewBox="0 0 100 32" aria-hidden="true">
    <path fill="${paintHexColor}" stroke="#ffffff94" d="M3 25L5 18L23 15${roofs[carId] ?? roofs['shinkai-rs']}L96 16V26H3Z"/>
    <path fill="#102334" d="M31 15L41 9H50V15ZM53 9H59L67 15H53Z"/>
    <path fill="#061527" opacity=".47" d="M3 24L37 21H72L96 18V26H3Z"/>
    <path fill="#fff7cc" d="M5 18L17 17L14 20H5ZM32 24H68V25H32Z"/>
    <path fill="#ff3559" d="M87 17H96V20H91Z"/>
    <path fill="#9fdbe8" d="M31 15L41 9H44L36 15ZM54 9H57L61 15H58Z"/>
    ${[21,78].map(x => `<g transform="translate(${x} 24)">
      <circle r="7.5" fill="#080e18"/><circle r="5.1" fill="#202b3a" stroke="#c4c7be"/>
      <path d="M-4 0H4M0 -4V4M-3 -3L3 3M-3 3L3 -3" stroke="#abbaca"/><circle r="1.7" fill="#061022"/></g>`).join('')}</svg>`;
}

function lineup(def:TrackDef,setup:RaceSetup) {
  const grid = el('div','start-strip');
  startingGrid(def,setup).forEach(({car,player,crew,number,name,paint},i)=>{
    const cell = el('div',player?'entry local':'entry');
    const badge = el('span','rh-badge',number);
    badge.dataset.crew = crew?.id ?? '';
    badge.style.setProperty('--badge',hex(crew?.primary ?? paint));
    badge.title = crew?.name ?? car.name;
    const driver = el('div');
    driver.append(el('small','',String(i+1).padStart(2,'0')),el('b','',name),badge);
    const machine = el('div');
    machine.innerHTML = carProfileSvg(car.id, hex(paint));
    machine.append(el('span','',car.name));
    cell.append(driver,machine);
    grid.append(cell);
  });
  return grid;
}

const advice = [
  'Straighten up before the harbour jump. Save the turn for the landing.',
  'Brake early for Pier 7. A clean exit sets up the run along the waterfront.',
  'Use the tunnel lights to judge your closing speed on the Skyway.',
];

const kuroganeAdvice = [
  'Take the upper left ridge split for the tight apex, or dive right for two-wide braking.',
  'Tap Shift into the S4 switchbacks — rotating the rear beats pure grip on exit.',
  'Boost the Kurogane Span crest carefully: the coastal turn arrives fast below the Spire.',
];

const minatoAdvice = [
  'Take the narrow right-hand Port Flyover for the shorter line, or plunge left into the wide Rail Yard.',
  'Line up straight down the S5 container canyon before the quay jump — the Control Tower marks the hairpin.',
  'Brake hard on touchdown after Quay 05 and tap Shift to rotate around the Terminal Hairpin.',
];

const arashiAdvice = [
  'Stay narrow across the 11.5 m dam crest, then choose the tight West Bore or wide East Cliff Gallery.',
  'Tap Shift to rotate through both opposing canyon hairpins — right at S2 Intake, left at S6 Gorge.',
  'Line up straight toward the 68 m Relay Mast over the Spillway Plunge and brake hard on touchdown.',
];

const yotsubaAdvice = [
  'Drop into the sunken rail trench for the shorter inside line, or hold the upper glass deck for clean carry speed.',
  'Tap Shift early into Central Station Hairpin — tight exit rotation beats late braking on the narrow streets.',
  'Line up straight for the Golden Overpass hop; the 62 m Clock Tower marks the braking zone beyond the crest.',
];

const tatsumiAdvice = [
  'Carry full speed across the Rainbow Viaduct and pitch straight into the fast right-hander beneath the Refinery Gate.',
  'Use the pulsing blue-gold light rings inside the 300 m Immersed Bay Tube to hold your arc at 270+ km/h.',
  'At the late-lap fork, thread the narrow ETC Toll Express for solo speed or sweep wide past Tatsumi PA to slipstream.',
];

const sakuragiAdvice = [
  'Two splits in one lap: thread the narrow Market Arcade or sweep the wide Canal Bank, then pick Underpass or Truss Overpass.',
  'Watch the barricaded old-town crossroads at J1 and J2 — brake early by the 75 m boards to keep exit speed clean.',
  'Aim straight at the Red-Brick Tram Depot Clock Archway over Sakuragi Drawbridge, then tap Shift to rotate the Depot Hairpin.',
];

const kazanAdvice = [
  'Choose left at the Furnace Split to launch across the molten Slag Canal, or dive right into the wide Slag Tunnel.',
  'Tap Shift through both opposing R=28 m hairpins — right at the Ore Crusher (+12 m), left on the -8 m quarry floor.',
  'Carry clean exit drive out of the open-pit floor up the 28 m climb into the Twin Blast-Furnace finish straight.',
];

const TIPS_BY_TRACK: Record<string, readonly string[]> = {
  'c1-shinkai-bay': advice,
  'c2-kurogane-ridge': kuroganeAdvice,
  'c3-minato-interchange': minatoAdvice,
  'c4-arashi-dam': arashiAdvice,
  'c5-yotsuba-metro': yotsubaAdvice,
  'c6-tatsumi-wangan': tatsumiAdvice,
  'c7-sakuragi-canal': sakuragiAdvice,
  'c8-kazan-steelworks': kazanAdvice,
};


export function loading(def: TrackDef, setup: RaceSetup): LoadingScreen {
  const look = setup.look ?? def.defaultLook ?? 'daylight';
  let host: HTMLElement | null = null;
  let status: HTMLElement | null = null;
  let label = 'Receiving event data', fraction = .14;
  const update = () => {
    if (!host || !status) return;
    status.textContent = label;
    host.style.setProperty('--progress', String(fraction));
    host.classList.toggle('ready',fraction===1);
  };
  return {
    setStage(text, progress) {
      label = text;
      fraction = Math.max(0,Math.min(1,progress));
      update();
    },
    mount(root) {
      host=root;
      root.className='poster';
      root.dataset.look=look;
      const body=el('article','poster-stage');
      body.dataset.course=def.id;
      const printSvg = circuitPrintSvg(def.id, look);
      if (printSvg) body.insertAdjacentHTML('afterbegin', printSvg);
      else artwork(body,def);
      const header=el('header','poster-top');
      header.append(el('span','emblem','URR'),el('span','',def.poster?.subtitle ?? 'Street circuit'),
        el('b','',LOOK_NAMES[look]+'   /   '+setup.laps+(setup.laps===1?' lap':' laps')+'   /   '+layout(def).km+' km per lap'));
      const note=el('section','local-note');
      const tips = TIPS_BY_TRACK[def.id] ?? null;
      if (tips) {
        const i = Math.floor(performance.now() / 1000) % tips.length;
        note.append(el('b','','Local knowledge   /   0'+(i+1)),el('p','',tips[i]));
      } else note.append(el('p','',def.description));
      const foot=el('section','poster-bar');
      const stats=el('div','grid-meta');
      status=el('strong');
      status.setAttribute('role','status');
      const field = setup.entrants.length === 1 ? 'Solo' : setup.entrants.length + ' cars';
      stats.append(el('span','','Starting grid   /   '+(setup.difficulty ?? 'normal')+'   /   '+field),status);
      const rail=el('div','rev-rail');
      rail.append(el('div'));
      foot.append(stats,lineup(def,setup),rail);
      body.append(header,wordmark(def),circuit(def,true),note,foot,el('div','grid-stamp','Grid ready'));
      root.append(body);
      update();
    },
    unmount() {
      if(host) {
        delete host.dataset.look;
        host.style.removeProperty('--progress');
        host.classList.remove('ready','reveal');
      }
      host=status=null;
    },
    onInput() {},
  };
}
