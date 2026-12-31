import { gridIdentities } from '../racerIdentity';
import { paintBadge } from '../../ui/racerBadge';
import { NetworkRoute } from '../../track/NetworkRoute';
import type { Car } from '../../car/Car';
import type { World } from '../world';
import type { CarRaceState } from './race';
import {
  formatTime,
  MAP_SIZE,
  minimapHeadingDeg,
  minimapOutline,
  minimapX,
  minimapY,
  selectRacerLapDisplay,
} from './raceHudFormat';

const SVG_NS = 'http://www.w3.org/2000/svg';

const CALLOUT_LIFE = 1.6;
const CALLOUT_SLOTS = 3;
const DRIFT_POINTS_PER_M = 10;
/** Throttle Lap-1 metre-gap text updates in the timing tower so numbers stay calm. */
const GAP_REFRESH_INTERVAL = 0.25;
const LAP_ROW_FLASH_SEC = 1.6;

export function hexColor(hex: number): string {
  return '#' + (hex & 0xffffff).toString(16).padStart(6, '0');
}

export function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, cls: string, attrs: Record<string, string>) {
  const node = document.createElementNS(SVG_NS, tag);
  if (cls) node.setAttribute('class', cls);
  for (const k in attrs) node.setAttribute(k, attrs[k]);
  return node;
}

export function setHidden(el: HTMLElement, hidden: boolean) {
  if (el.hidden !== hidden) el.hidden = hidden;
}

export function toggleClass(el: Element, cls: string, on: boolean) {
  if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
}

/** Bottom-left floating circuit minimap. Markers move through SVG DOM numbers: no per-frame strings. */
export function createMinimap(world: World<Car>) {
  const outline = minimapOutline(world.track);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${MAP_SIZE} ${MAP_SIZE}`);
  svg.setAttribute('aria-hidden', 'true');
  const defs = svgEl('defs', '', {});
  const grad = svgEl('linearGradient', '', { id: 'rh-cone-grad', x1: '0', y1: '1', x2: '0', y2: '0' });
  grad.append(
    svgEl('stop', '', { offset: '0%', 'stop-color': '#ffcf33', 'stop-opacity': '0.45' }),
    svgEl('stop', '', { offset: '100%', 'stop-color': '#ffcf33', 'stop-opacity': '0' }),
  );
  defs.append(grad);
  svg.append(defs);
  for (const branchD of outline.branches) {
    svg.append(svgEl('path', 'rh-map-under', { d: branchD }), svgEl('path', 'rh-map-road', { d: branchD }));
  }
  svg.append(
    svgEl('path', 'rh-map-under', { d: outline.d }),
    svgEl('path', 'rh-map-road', { d: outline.d }),
  );
  const track = world.track;
  const at = { x: 0, z: 0, tx: 0, tz: 0 };
  function mark(s: number, start: boolean) {
    track.sampleAt(s, at);
    const x = minimapX(outline.fit, at.x), y = minimapY(outline.fit, at.z);
    const rotation = minimapHeadingDeg(Math.atan2(at.tx, at.tz));
    const g = svgEl('g', '', { transform: `translate(${x} ${y}) rotate(${rotation})` });
    if (start) {
      g.append(svgEl('rect', '', { x:'-9', y:'-5', width:'18', height:'10', fill:'white', stroke:'#111318' }),
        svgEl('path', '', { d:'M-8 -4h4v4h-4zM0 -4h4v4H0zM-4 0h4v4h-4zM4 0h4v4H4z' }));
    } else {
      g.append(svgEl('path', '', { d:'M-6 0H6', stroke:'#111318', 'stroke-width':'2' }));
    }
    svg.append(g);
  }
  if (track instanceof NetworkRoute) {
    for (const o of track.occurrences) mark(o.startS, false);
  }
  mark(track.startS, true);
  const rivals: { car: Car; dot: SVGCircleElement }[] = [];
  for (const car of world.cars) {
    if (car === world.player) continue;
    const dot = svgEl('circle', 'rh-map-rival', {
      r: '5',
      cx: '-99',
      cy: '-99',
      fill: hexColor(car.hex),
    });
    svg.append(dot);
    rivals.push({ car, dot });
  }
  const chevron = svgEl('g', 'rh-map-player', {});
  chevron.append(
    svgEl('path', 'rh-map-cone', { d: 'M0 0 L-16 -30 A34 34 0 0 1 16 -30 Z' }),
    svgEl('polygon', '', { points: '0,-10 7.5,7.5 0,3.2 -7.5,7.5' }),
  );
  svg.append(chevron);
  const move = svg.createSVGTransform();
  const turn = svg.createSVGTransform();
  chevron.transform.baseVal.appendItem(move);
  chevron.transform.baseVal.appendItem(turn);

  const fit = outline.fit;
  return {
    svg,
    update() {
      for (const r of rivals) {
        const pos = r.car.vis.root.position;
        r.dot.cx.baseVal.value = minimapX(fit, pos.x);
        r.dot.cy.baseVal.value = minimapY(fit, pos.z);
      }
      const root = world.player.vis.root;
      move.setTranslate(minimapX(fit, root.position.x), minimapY(fit, root.position.z));
      turn.setRotate(minimapHeadingDeg(root.rotation.y), 0, 0);
    },
  };
}

type CalloutKind = 'best' | 'near' | 'drift' | 'clean';

/** Right-side kinetic callouts (NEAR MISS, DRIFT +n, CLEAN LAP) plus a live drift counter. */
export function createFeed(root: HTMLElement) {
  const feed = root.querySelector<HTMLElement>('#rh-feed')!;
  const driftLive = root.querySelector<HTMLElement>('#rh-drift')!;
  const driftNum = root.querySelector<HTMLElement>('#rh-drift-n')!;
  const slots: { el: HTMLElement; word: HTMLElement; tail: HTMLElement; age: number }[] = [];
  for (let i = 0; i < CALLOUT_SLOTS; i++) {
    const el = document.createElement('div');
    el.className = 'rh-call';
    const word = document.createElement('b');
    const tail = document.createElement('span');
    el.append(word, tail);
    feed.append(el);
    slots.push({ el, word, tail, age: Infinity });
  }
  let lastDrift = -1;

  return {
    show(kind: CalloutKind, word: string, tail: string) {
      let slot = slots[0];
      for (const s of slots) if (s.age > slot.age) slot = s;
      slot.age = 0;
      slot.word.textContent = word;
      slot.tail.textContent = tail;
      slot.el.className = `rh-call rh-k-${kind}`;
      void slot.el.offsetWidth;
      slot.el.classList.add('rh-on');
      feed.insertBefore(slot.el, driftLive.nextSibling);
    },
    frame(dt: number, drift: number) {
      for (const s of slots) {
        if (s.age === Infinity) continue;
        s.age += dt;
        if (s.age >= CALLOUT_LIFE) {
          s.age = Infinity;
          s.el.classList.remove('rh-on');
        }
      }
      setHidden(driftLive, drift < 0);
      if (drift >= 0 && drift !== lastDrift) {
        lastDrift = drift;
        driftNum.textContent = `${Math.round(drift / DRIFT_POINTS_PER_M)} M  /  ${drift} PT`;
      }
    },
    reset() {
      for (const s of slots) {
        s.age = Infinity;
        s.el.classList.remove('rh-on');
      }
      lastDrift = -1;
      setHidden(driftLive, true);
    },
  };
}

interface TowerRow {
  el: HTMLElement;
  pos: HTMLElement;
  swatch: HTMLElement;
  nameText: Text;
  fl: HTMLElement;
  time: HTMLElement;
  lastKey: number;
  gap: number;
}

/** Top-right live lap timing tower showing all racers' standings and lap times. */
export function createTimingTower(world: World<Car>, container: HTMLElement, labels: ReturnType<typeof gridIdentities>) {

  const rows: TowerRow[] = [];
  for (let i = 0; i < world.cars.length; i++) {
    const el = document.createElement('div');
    el.className = 'rh-trow';
    const pos = document.createElement('span');
    pos.className = 'rh-tpos';
    pos.textContent = String(i + 1);
    const swatch = document.createElement('span');
    swatch.className = 'rh-badge';
    const name = document.createElement('span');
    name.className = 'rh-tname';
    const nameText = document.createTextNode('');
    const fl = document.createElement('span');
    fl.className = 'rh-tfl';
    fl.textContent = 'FL';
    fl.hidden = true;
    name.append(nameText, fl);
    const time = document.createElement('span');
    time.className = 'rh-ttime rh-dim';
    time.textContent = '--:--.--';
    el.append(pos, swatch, name, time);
    container.append(el);
    rows.push({ el, pos, swatch, nameText, fl, time, lastKey: -1, gap: 0 });
  }

  const flashTimers = new Map<Car, number>();
  let gapTimer = GAP_REFRESH_INTERVAL;
  let lastPhase = '';

  return {
    flashCar(car: Car) {
      flashTimers.set(car, LAP_ROW_FLASH_SEC);
    },
    update(dt: number, standings: readonly CarRaceState[], phase: string) {
      gapTimer += dt;
      const allowGapRefresh = phase !== lastPhase || gapTimer >= GAP_REFRESH_INTERVAL;
      lastPhase = phase;
      if (allowGapRefresh) gapTimer = 0;

      for (const [car, rem] of flashTimers) {
        const next = rem - dt;
        if (next <= 0) flashTimers.delete(car);
        else flashTimers.set(car, next);
      }

      let overallFastest = Infinity;
      for (let i = 0; i < standings.length; i++) {
        const lts = standings[i].lapTimes;
        for (let j = 0; j < lts.length; j++) {
          if (lts[j] < overallFastest) overallFastest = lts[j];
        }
      }

      const leaderProgress = standings.length > 0 ? standings[0].progress : 0;
      const n = Math.min(rows.length, standings.length);
      for (let i = 0; i < n; i++) {
        const st = standings[i];
        const car = st.car as Car;
        const row = rows[i];
        const isYou = car === world.player;
        const flashing = flashTimers.has(car);
        const disp = selectRacerLapDisplay(st.lapTimes, overallFastest);

        const identity = labels.get(car)!;
        const changed = row.nameText.nodeValue !== identity.name;
        const dim = disp.lastLap === null;
        const waiting = phase === 'countdown';
        if (dim && !waiting && (allowGapRefresh || changed)) {
          row.gap = Math.max(1, Math.round(leaderProgress - st.progress));
        }
        // Reserve low bits for display state so steady rows allocate no formatted strings.
        const value = disp.lastLap === null ? row.gap : Math.round(disp.lastLap * 100);
        const key = value * 16 + Number(dim) + 2 * Number(waiting)
          + 4 * Number(flashing) + 8 * Number(disp.isFastest);
        if (!changed && key === row.lastKey) continue;
        row.lastKey = key;
        const timeText = disp.lastLap !== null ? formatTime(disp.lastLap)
          : waiting ? '--:--.--' : i === 0 ? 'LEAD' : `+${row.gap}m`;

        toggleClass(row.el, 'rh-you', isYou);
        toggleClass(row.el, 'rh-flash', flashing);
        if (changed) {
          paintBadge(row.swatch, car, identity);
          row.nameText.nodeValue = identity.name;
        }
        setHidden(row.fl, !disp.isFastest);
        row.time.textContent = timeText;
        toggleClass(row.time, 'rh-dim', dim);
        toggleClass(row.time, 'rh-fastest', disp.isFastest && !dim);
      }
    },
    reset() {
      flashTimers.clear();
      gapTimer = GAP_REFRESH_INTERVAL;
      lastPhase = '';
      for (const row of rows) {
        row.lastKey = -1;
        row.gap = 0;
        row.el.classList.remove('rh-you', 'rh-flash');
        setHidden(row.fl, true);
        row.time.textContent = '--:--.--';
        row.time.classList.add('rh-dim');
        row.time.classList.remove('rh-fastest');
      }
    },
  };
}
