import { CIRCUIT_UI_META, getCircuitUiMeta } from './circuitMeta';
import { getCar, ROSTER, type RosterCarId } from '../car/cars';
import { resolveLoadout } from '../car/customization';
import { entrantPaint, type RaceSetup } from '../game/raceSetup';
import { NetworkRoute } from '../track/NetworkRoute';
import type { TrackDef } from '../tracks/registry';
import { CREWS, gridGraphics } from '../car/crews';
import { DRIVING_STYLES } from '../ai/personality';
import { resolveModeRaceOptions } from '../game/modeRuntime';
import { racerIdentity } from '../game/racerIdentity';
import { getRival } from '../game/rivals';
import type { LookPresetId } from '../render/lookPresets';
import { resolveModeLoadingMeta } from './modeUiHooks';
import { el } from './widgets';
import type { Screen } from './stack';

/** Fictional marque SVG crests shared by Garage and Multiplayer bays (sourced from CarDef.marque). */
export const MARQUES: Readonly<Record<string, readonly [name: string, path: string]>> = Object.fromEntries(
  ROSTER.map(id => {
    const { name, crestPath } = getCar(id).marque;
    return [id, [name, crestPath] as const];
  }),
);

/** Screen-printed SVG illustration for a circuit + time-of-day look, when available. */
export function circuitPrintSvg(trackId: string, look: LookPresetId): string | null {
  return getCircuitUiMeta(trackId)?.printSvg(look) ?? null;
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
  const wm = getCircuitUiMeta(def.id)?.wordmark;
  if (wm) {
    const tag = el('div','c1-tag');
    tag.innerHTML = `<svg viewBox="0 0 96 36" aria-hidden="true"><path fill="currentColor" d="M0 36L8 0H96L88 36Z"/>
    <path stroke="#061826" stroke-width="2" fill="none" d="${wm.iconPath}"/>
    <text x="51" y="29" font-family="Barlow Condensed" font-size="31" font-style="italic" font-weight="800" fill="#061826">${wm.code}</text></svg>`;
    tag.append(el('span','',wm.kana));
    word.append(tag,el('strong','',wm.lines[0]),el('strong','',wm.lines[1]));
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
    if (!player) {
      const profile = getRival(e.rivalId);
      if (profile || e.label) {
        rival++;
        const crew = CREWS.find(c => c.id === (profile?.crewId ?? resolved?.mods.livery));
        const styleId = profile?.style ?? (e.driver !== 'player' ? e.driver.ai.style : undefined);
        return {
          name: e.label ?? profile?.name ?? `RIVAL ${rival}`,
          crew,
          number: e.crewNumber ?? profile?.number ?? (crew ? crew.numbers[0] : ''),
          styleLabel: styleId ? DRIVING_STYLES[styleId].label : '',
          player,
          car: resolved?.car ?? getCar(e.carId),
          paint: resolved?.paint.base ?? entrantPaint(e, i).base,
        };
      }
    }
    const graphics = !player && def.crewLiveries && !e.loadout?.slots.livery ? gridGraphics(rival) : resolved?.mods;
    const identity = racerIdentity(player ? -1 : rival++, graphics);
    return { ...identity, player, car:resolved?.car ?? getCar(e.carId), paint:resolved?.paint.base ?? entrantPaint(e,i).base };
  });
}

export const CAR_ROOF_PATHS: Readonly<Record<string, string>> = {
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
} satisfies Record<RosterCarId, string>;
const hex = (n:number) => '#' + n.toString(16).padStart(6,'0');

/** Paint-tinted side-profile SVG for any roster car (reused by loading grid and splitscreen bays). */
export function carProfileSvg(carId: string, paintHexColor: string): string {
  return `<svg viewBox="0 0 100 32" aria-hidden="true">
    <path fill="${paintHexColor}" stroke="#ffffff94" d="M3 25L5 18L23 15${CAR_ROOF_PATHS[carId] ?? CAR_ROOF_PATHS['shinkai-rs']}L96 16V26H3Z"/>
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
  startingGrid(def,setup).forEach(({car,player,crew,number,name,paint,styleLabel},i)=>{
    const cell = el('div',player?'entry local':'entry');
    const badge = el('span','rh-badge',number);
    badge.dataset.crew = crew?.id ?? '';
    badge.style.setProperty('--badge',hex(crew?.primary ?? paint));
    badge.title = crew ? `${crew.name}${styleLabel ? ' · ' + styleLabel : ''}` : (styleLabel || car.name);
    const driver = el('div');
    driver.append(el('small','',String(i+1).padStart(2,'0')),el('b','',name),badge);
    const machine = el('div');
    machine.innerHTML = carProfileSvg(car.id, hex(paint));
    machine.append(el('span','',styleLabel ? `${car.name} · ${styleLabel}` : car.name));
    cell.append(driver,machine);
    grid.append(cell);
  });
  return grid;
}

export const TIPS_BY_TRACK: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  Object.entries(CIRCUIT_UI_META).map(([id, meta]) => [id, meta.tips]),
);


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
    opaque: true,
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
      const infiniteLaps = resolveModeRaceOptions({
        mode: setup.mode,
        modeConfig: setup.modeConfig,
        laps: setup.laps,
      })?.infiniteLaps ?? false;
      const lapLabel = !infiniteLaps && setup.laps >= 1
        ? setup.laps + (setup.laps === 1 ? ' lap' : ' laps')
        : 'Open session';
      header.append(el('span','emblem','URR'),el('span','',def.poster?.subtitle ?? 'Street circuit'),
        el('b','',LOOK_NAMES[look]+'   /   '+lapLabel+'   /   '+layout(def).km+' km per lap'));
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
      const loadingMeta = resolveModeLoadingMeta(setup);
      if (loadingMeta.summary) stats.append(el('span','',loadingMeta.summary));
      stats.append(status);
      const rail=el('div','rev-rail');
      rail.append(el('div'));
      if (loadingMeta.hideLineup) foot.append(stats,rail);
      else foot.append(stats,lineup(def,setup),rail);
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
