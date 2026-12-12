import { getCar } from '../car/cars';
import type { RaceSetup } from '../game/raceSetup';
import type { TrackDef } from '../tracks/registry';
import { el } from './widgets';
import type { Screen } from './stack';

const outlines = new WeakMap<TrackDef, ReturnType<typeof outline>>();

/** Sample in race order, starting exactly at the timing line. Keep the aspect ratio intact. */
export function outline(def: TrackDef) {
  const track = def.build();
  const points = Array.from({ length: 480 }, (_, i) => {
    const { x, z } = track.sampleAt(track.wrapS(track.startS + track.length * i / 480), { x: 0, z: 0, tx: 0, tz: 0 });
    return { x, z };
  });
  const xs = points.map(p => p.x), zs = points.map(p => p.z);
  const left = Math.min(...xs), top = Math.min(...zs);
  const w = Math.max(...xs) - left, h = Math.max(...zs) - top;
  const scale = 280 / Math.max(w, h);
  const path = points.map(p => [
    (150 + (p.x - left - w / 2) * scale).toFixed(1),
    (150 + (p.z - top - h / 2) * scale).toFixed(1),
  ]);
  return { path: 'M' + path.join(' ') + 'Z', points: path, start: path[0], km: (track.length / 1000).toFixed(2) };
}

export function circuit(def: TrackDef, animate = false) {
  const data = outlines.get(def) ?? outline(def);
  outlines.set(def, data);
  const box = el('div', 'circuit');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 300 300');
  svg.setAttribute('aria-hidden', 'true');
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

export function loading(def: TrackDef, setup: RaceSetup): Screen {
  const player = setup.entrants.find(e => e.driver === 'player');
  const car = getCar(player?.loadout?.carId ?? player?.carId);
  return {
    mount(root) {
      root.className = 'poster';
      const body = el('article');
      artwork(body, def);
      const title = el('h1');
      for (const word of def.name.split(' ')) title.append(el('span', '', word));
      const info = el('section');
      const count = (n: number, unit: string) => String(n).padStart(2, '0') + ' ' + unit + (n === 1 ? '' : 's');
      info.append(el('span', '', count(setup.laps, 'lap')), el('span', '', count(setup.entrants.length, 'driver')),
        el('span', '', car.class), el('span', '', car.name), el('strong', '', 'Loading'));
      info.setAttribute('role', 'status');
      body.append(el('span', 'emblem', 'URR'), title, el('p', '', def.poster?.subtitle ?? def.description),
        circuit(def, true), info);
      root.append(body, el('div', 'wipe'));
    },
    unmount() {},
    onInput() {},
  };
}
