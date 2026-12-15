import { gridIdentities, paintBadge } from '../racerIdentity';
import { instruments, RPM_STEPS } from './raceInstruments';
import { NetworkRoute } from '../../track/NetworkRoute';
import type { Car } from '../../car/Car';
import { presentationSpeed } from '../../car/drivetrain';
import { DRIVETRAIN } from '../../car/drivetrainConfig';
import type { DrivingRoute } from '../../track/DrivingRoute';
import type { GameBus } from '../events';
import { FX } from '../fx';
import { HUD, RACE, type SpeedUnit } from '../raceConfig';
import { trackDefForRoute } from '../../tracks/registry';
import type { System } from '../system';
import type { World } from '../world';
import type { CarRaceState } from './race';

const ROOT_ID = 'race-hud';
const SVG_NS = 'http://www.w3.org/2000/svg';

const GO_DURATION = 1.05;
const GO_FADE = 0.55;
const LAP_FLASH_DURATION = 2.0;
const LAP_FLASH_FADE = 0.55;

const MAP_SIZE = 200;
/** Wide enough that the circuit's square fit stays inside the round map. */
const MAP_PAD = 30;
const MAP_SAMPLES = 360;
const TACH_SEGMENTS = 24;

const CALLOUT_LIFE = 1.6;
const CALLOUT_SLOTS = 3;
const NEAR_MISS_COMBO_WINDOW = 2.5;
const DRIFT_POINTS_PER_M = 10;
const DRIFT_MIN_POINTS = 50;
const REVERSE_SPEED = -0.5;
const GEAR_LABELS = ['N', '1', '2', '3', '4', '5', '6', '7', '8'];
/** Throttle Lap-1 metre-gap text updates in the timing tower so numbers stay calm. */
const GAP_REFRESH_INTERVAL = 0.25;
const LAP_ROW_FLASH_SEC = 1.6;
const NITRO_GAIN_FLASH_SEC = 0.45;
const SHIFT_POP_SEC = 0.12;

export function convertSpeed(mps: number, unit: SpeedUnit = HUD.speedUnit): number {
  return unit === 'mph' ? mps * 2.23693629 : mps * 3.6;
}

export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function formatTime(seconds: number): string {
  const totalCs = Math.max(0, Math.round(seconds * 100));
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const sec = totalSec % 60;
  const min = Math.floor(totalSec / 60);
  return `${min}:${String(sec).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function formatUnfinishedGap(progress: number, totalLaps: number, trackLength: number): string {
  const distShort = Math.max(0, totalLaps * trackLength - progress);
  if (distShort >= trackLength) {
    const lapsBehind = Math.floor(distShort / trackLength);
    return lapsBehind === 1 ? '+1 lap' : `+${lapsBehind} laps`;
  }
  return `+${Math.max(1, Math.round(distShort))} m`;
}

/** How world (x, z) maps into the square minimap: x → right, z → down (as the menu's circuit outline). */
export interface MinimapFit {
  size: number;
  scale: number;
  cx: number;
  cz: number;
}

/** Fit points into a `size` square with `pad` margin, keeping the aspect ratio and centring the shape. */
export function fitMinimap(xs: ArrayLike<number>, zs: ArrayLike<number>, size: number, pad: number): MinimapFit {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < xs.length; i++) {
    if (xs[i] < minX) minX = xs[i];
    if (xs[i] > maxX) maxX = xs[i];
    if (zs[i] < minZ) minZ = zs[i];
    if (zs[i] > maxZ) maxZ = zs[i];
  }
  if (!(maxX >= minX)) return { size, scale: 1, cx: 0, cz: 0 };
  const span = Math.max(maxX - minX, maxZ - minZ, 1e-6);
  return { size, scale: (size - 2 * pad) / span, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2 };
}

export const minimapX = (f: MinimapFit, x: number) => f.size / 2 + (x - f.cx) * f.scale;
export const minimapY = (f: MinimapFit, z: number) => f.size / 2 + (z - f.cz) * f.scale;

/**
 * SVG rotation (degrees, clockwise in y-down space) that turns a marker drawn pointing up (0, -1)
 * into the car's forward (sin h, cos h) on the map.
 */
export const minimapHeadingDeg = (heading: number) => 180 - (heading * 180) / Math.PI;

const BAR_STEPS = 100;
/** Quantise a 0..1 fill to one of `BAR_STEPS + 1` steps (so each step's transform string is precomputed). */
export function barStep(v: number): number {
  if (!(v > 0)) return 0;
  if (v >= 1) return BAR_STEPS;
  return Math.round(v * BAR_STEPS);
}

/** Map a normalised RPM [0..1] into discrete lit LED segments [0..totalSegments]. */
export function tachLitSegments(rpmNorm: number, totalSegments = TACH_SEGMENTS): number {
  if (!(rpmNorm > 0) || totalSegments <= 0) return 0;
  if (rpmNorm >= 1) return totalSegments;
  return Math.round(rpmNorm * totalSegments);
}

export interface RacerLapDisplay {
  /** Most recently completed lap time in seconds, or null if still on Lap 1. */
  lastLap: number | null;
  /** True when this racer holds (or ties) the overall fastest lap of the race. */
  isFastest: boolean;
}

/** Pick what lap time to show for a racer row in the live timing tower. */
export function selectRacerLapDisplay(
  lapTimes: readonly number[],
  overallFastest: number,
): RacerLapDisplay {
  if (lapTimes.length === 0) return { lastLap: null, isFastest: false };
  const lastLap = lapTimes[lapTimes.length - 1];
  let best = Infinity;
  for (let i = 0; i < lapTimes.length; i++) {
    if (lapTimes[i] < best) best = lapTimes[i];
  }
  const isFastest = Number.isFinite(overallFastest) && best <= overallFastest + 1e-6;
  return { lastLap, isFastest };
}

/** The track ribbon as an SVG path in minimap space, plus the fit and the start point. */
export function minimapOutline(track: DrivingRoute, samples = MAP_SAMPLES) {
  const xs = new Array<number>(samples);
  const zs = new Array<number>(samples);
  const out = { x: 0, z: 0, tx: 0, tz: 0 };
  for (let i = 0; i < samples; i++) {
    track.sampleAt(track.wrapS(track.startS + (track.length * i) / samples), out);
    xs[i] = out.x;
    zs[i] = out.z;
  }
  const branchPts: { x: number; z: number }[][] = [];
  const allX = [...xs];
  const allZ = [...zs];
  if (track instanceof NetworkRoute && track.legalSplits.length > 0) {
    for (const split of track.legalSplits) {
      const pts: { x: number; z: number }[] = [];
      for (let k = 0; k < 48; k++) {
        track.sampleBranchAt(split.id, (split.branchLength * k) / 47, out);
        pts.push({ x: out.x, z: out.z });
        allX.push(out.x);
        allZ.push(out.z);
      }
      branchPts.push(pts);
    }
  }
  const fit = fitMinimap(allX, allZ, MAP_SIZE, MAP_PAD);
  let d = '';
  for (let i = 0; i < samples; i++) {
    d += `${i ? 'L' : 'M'}${minimapX(fit, xs[i]).toFixed(1)} ${minimapY(fit, zs[i]).toFixed(1)}`;
  }
  const branches = branchPts.map((pts) =>
    pts.map((pt, k) => `${k ? 'L' : 'M'}${minimapX(fit, pt.x).toFixed(1)} ${minimapY(fit, pt.z).toFixed(1)}`).join(''),
  );
  return { d: d + 'Z', branches, fit, startX: minimapX(fit, xs[0]), startY: minimapY(fit, zs[0]) };
}

function hexColor(hex: number): string {
  return '#' + (hex & 0xffffff).toString(16).padStart(6, '0');
}

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, cls: string, attrs: Record<string, string>) {
  const node = document.createElementNS(SVG_NS, tag);
  if (cls) node.setAttribute('class', cls);
  for (const k in attrs) node.setAttribute(k, attrs[k]);
  return node;
}

function setHidden(el: HTMLElement, hidden: boolean) {
  if (el.hidden !== hidden) el.hidden = hidden;
}

function toggleClass(el: Element, cls: string, on: boolean) {
  if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
}

/** Bottom-left floating circuit minimap. Markers move through SVG DOM numbers: no per-frame strings. */
function createMinimap(world: World<Car>) {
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
function createFeed(root: HTMLElement) {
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
function createTimingTower(world: World<Car>, container: HTMLElement, labels: ReturnType<typeof gridIdentities>) {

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

export function rankGain(previous: number | null, current: number, live: boolean) {
  return live && previous !== null ? Math.max(0, previous - current) : 0;
}

export function improvedLap(times: readonly number[]) {
  const last = times[times.length - 1];
  if (!(last > 0)) return 0;
  let best = Infinity;
  for (let i = 0; i < times.length - 1; i++) if (times[i] > 0) best = Math.min(best, times[i]);
  return Number.isFinite(best) ? Math.max(0, Math.round(best * 100) - Math.round(last * 100)) : 0;
}

/** Frame system: race HUD overlay (rank, timing tower, cluster, minimap, callouts, banners). */
export function raceHudSystem(world: World<Car>, bus: GameBus): System {

  document.getElementById(ROOT_ID)?.remove();
  const root = document.createElement('div');
  root.id = ROOT_ID;
  if ('definition' in world.track && world.track.definition.startArea) root.classList.add('rh-festival');
  root.innerHTML = `
    <div class="rh-top-left">
      <div class="rh-pos" id="rh-pos">
        <span class="rh-pos-num" id="rh-pos-num">1</span>
        <span class="rh-pos-side"><span class="rh-pos-ord" id="rh-pos-ord">ST</span><span class="rh-pos-total" id="rh-pos-total">/${world.cars.length}</span></span>
      </div>
      <div class="rh-gaps">
        <div class="rh-gap" id="rh-gap-ahead" aria-label="Gap to car ahead" hidden><span id="rh-gap-ahead-t"></span></div>
        <div class="rh-gap rh-gap-behind" id="rh-gap-behind" aria-label="Gap to car behind" hidden><span id="rh-gap-behind-t"></span></div>
      </div>
      <div class="rh-tower-rows" id="rh-tower-rows" aria-label="Live lap times"></div>
    </div>

    <div class="rh-top-right">
      <span class="rh-micro">LAP</span>
      <span class="rh-lap-val" id="rh-lap">1 / ${Math.max(1, Math.round(RACE.laps))}</span>
      <span class="rh-lap-clock" id="rh-lap-time">0:00.00</span>
      <span class="rh-best-wrap rh-best-empty" id="rh-best-wrap" hidden><span class="rh-micro">BEST</span><span class="rh-best-val" id="rh-best-time">--:--.--</span></span>
    </div>

    <div class="rh-cluster" id="rh-cluster"></div>
    <div class="rh-map" id="rh-map"><span class="rh-map-name">${(trackDefForRoute(world.track)?.name ?? '').toUpperCase()}</span></div>
    <div class="rh-feed" id="rh-feed" role="status">
      <div class="rh-call rh-drift-live" id="rh-drift" hidden><b>DRIFT</b> <span id="rh-drift-n">0</span></div>
    </div>
    <div class="rh-wrong-way" id="rh-wrong-way" role="status" hidden>◄◄ WRONG WAY ►►</div>
    <div class="rh-center" id="rh-center">
      <div class="rh-center-main" id="rh-center-main"></div>
      <!-- スタート (start), drawn as lettering to avoid a CJK webfont dependency. -->
      <svg class="rh-start-label" viewBox="0 0 88 18" aria-hidden="true">
        <path fill="none" stroke="currentColor" stroke-width="2.8"
          d="M2 3H16Q13 12 1 16M11 11L18 17 M29 1L23 9M27 5H39Q37 14 25 17M28 8L35 12 M46 9H63 M73 1V18M73 7L86 12"/>
      </svg>
      <div class="rh-center-sub" id="rh-center-sub"></div>
    </div>
  `;
  document.body.appendChild(root);

  const q = (id: string) => root.querySelector<HTMLElement>(`#${id}`)!;
  const posEl = q('rh-pos');
  const posNumEl = q('rh-pos-num');
  const posOrdEl = q('rh-pos-ord');
  const posTotalEl = q('rh-pos-total');
  const lapEl = q('rh-lap');
  const gapAheadEl = q('rh-gap-ahead');
  const gapAheadTextEl = q('rh-gap-ahead-t');
  const gapBehindEl = q('rh-gap-behind');
  const gapBehindTextEl = q('rh-gap-behind-t');
  const wrongWayEl = q('rh-wrong-way');
  const lapTimeEl = q('rh-lap-time');
  const bestWrapEl = q('rh-best-wrap');
  const bestTimeEl = q('rh-best-time');
  const centerEl = q('rh-center');
  const centerMainEl = q('rh-center-main');
  const centerSubEl = q('rh-center-sub');
  const clusterEl = q('rh-cluster');
  const cluster = instruments(clusterEl, Math.ceil(DRIVETRAIN.redlineRpm / 1000),
    DRIVETRAIN.shiftUpRpm / (Math.ceil(DRIVETRAIN.redlineRpm / 1000) * 1000));
  const identities = gridIdentities(world);
  const crew = identities.get(world.player)?.crew;
  if (crew) clusterEl.style.setProperty('--trim', hexColor(crew.accent));
  const gearBadgeEl = root.querySelector<SVGGElement>('#rh-gear-badge')!;
  const gearEl = root.querySelector<SVGTextElement>('#rh-gear')!;
  const nitroEl = q('rh-nitro');
  const minimap = createMinimap(world);
  q('rh-map').append(minimap.svg);
  const feed = createFeed(root);
  const tower = createTimingTower(world, q('rh-tower-rows'), identities);

  type BannerMode = 'none' | 'countdown' | 'go' | 'lap' | 'final' | 'finish';
  let bannerMode: BannerMode = 'none';
  let bannerTime = 0;
  let bannerDuration = Infinity;
  let bannerFade = 0;

  function showBanner(mode: BannerMode, main: string, sub: string, duration: number, fade: number) {
    bannerMode = mode;
    bannerTime = 0;
    bannerDuration = duration;
    bannerFade = fade;
    centerMainEl.textContent = main;
    centerSubEl.textContent = sub;
    centerEl.className = `rh-center rh-mode-${mode}`;
    void centerEl.offsetWidth;
    centerEl.classList.add('rh-pop');
    centerEl.style.opacity = '1';
  }

  function hideBanner() {
    bannerMode = 'none';
    centerEl.style.opacity = '0';
  }

  const styleLive = () => !world.race || world.race.phase === 'racing';

  // Style & micro-feedback state, driven by bus events and cleared by resetHooks.
  let boosting = false;
  let drifting = false;
  let driftMetres = 0;
  let nearMissCombo = 0;
  let sinceNearMiss = Infinity;
  let lapClean = true;
  let shiftPopTimer = 0;
  let nitroGainTimer = 0;

  const unsubs: (() => void)[] = [];
  unsubs.push(
    bus.on('wrongWay', ({ car, on }) => {
      if (car === world.player) setHidden(wrongWayEl, !on);
    }),
    bus.on('countdown', ({ secondsLeft }) => {
      showBanner('countdown', String(secondsLeft), '', Infinity, 0);
    }),
    bus.on('raceStart', () => {
      lapClean = true;
      showBanner('go', 'GO', '', GO_DURATION, GO_FADE);
    }),
    bus.on('lapComplete', ({ car, lap, lapTime }) => {
      tower.flashCar(car as Car);
      if (car !== world.player) return;
      const delta = improvedLap(world.race?.cars.get(world.player)?.lapTimes ?? []);
      if (delta) feed.show('best', 'NEW BEST', `−${(delta / 100).toFixed(2)} S`);
      if (lapClean && !delta) feed.show('clean', 'CLEAN LAP', '');
      lapClean = true;
      const totalLaps = Math.max(1, Math.round(RACE.laps));
      if (lap >= totalLaps) return;
      const nextLap = lap + 1;
      const isFinal = nextLap === totalLaps;
      const label = isFinal ? 'FINAL LAP' : `LAP ${nextLap}`;
      const sub = `LAP ${lap} · ${formatTime(lapTime)}`;
      showBanner(isFinal ? 'final' : 'lap', label, sub, LAP_FLASH_DURATION, LAP_FLASH_FADE);
    }),
    bus.on('carFinished', ({ car, position, time }) => {
      if (car !== world.player) return;
      showBanner('finish', ordinal(position), `FINISH  /  ${formatTime(time)}`, Infinity, 0);
    }),
    bus.on('nearMiss', ({ car, kind }) => {
      if (car !== world.player || !styleLive()) return;
      nearMissCombo = sinceNearMiss < NEAR_MISS_COMBO_WINDOW ? nearMissCombo + 1 : 1;
      sinceNearMiss = 0;
      if (FX.enabled) nitroGainTimer = NITRO_GAIN_FLASH_SEC;
      feed.show('near', kind === 'car' ? 'NEAR MISS' : 'WALL SKIM', nearMissCombo > 1 ? ` ×${nearMissCombo}` : '');
    }),
    bus.on('wallHit', ({ car }) => {
      if (car === world.player) lapClean = false;
    }),
    bus.on('carHit', ({ a, b }) => {
      if (a === world.player || b === world.player) lapClean = false;
    }),
    bus.on('driftStart', ({ car }) => {
      if (car !== world.player) return;
      drifting = true;
      driftMetres = 0;
    }),
    bus.on('driftEnd', ({ car }) => {
      if (car !== world.player || !drifting) return;
      drifting = false;
      const points = Math.round(driftMetres * DRIFT_POINTS_PER_M);
      if (points >= DRIFT_MIN_POINTS && styleLive()) {
        if (FX.enabled) nitroGainTimer = NITRO_GAIN_FLASH_SEC;
        feed.show('drift', 'DRIFT', ` +${points}`);
      }
    }),
    bus.on('nitroStart', ({ car }) => {
      if (car === world.player) boosting = true;
    }),
    bus.on('nitroEnd', ({ car }) => {
      if (car === world.player) boosting = false;
    }),
    bus.on('gearShift', ({ car }) => {
      if (car === world.player && FX.enabled) shiftPopTimer = SHIFT_POP_SEC;
    }),
  );

  // Last values written to the DOM; NaN / '' / -1 force the next write.
  let previousRank: number | null = null;
  let lastPos = NaN;
  let lastTotal = NaN;
  let lastLap = NaN;
  let lastLapCs = NaN;
  let lastBestCs = NaN;
  let lastAheadCs = NaN;
  let lastBehindCs = NaN;
  let lastSpeed = NaN;
  let lastUnit: SpeedUnit | '' = '';
  let lastLayout = '';
  let lastGear = '';
  let lastNitroStep = -1;

  world.resetHooks.push(() => {
    hideBanner();
    setHidden(gapAheadEl, true);
    setHidden(gapBehindEl, true);
    setHidden(wrongWayEl, true);
    setHidden(bestWrapEl, true);
    boosting = drifting = false;
    driftMetres = 0;
    nearMissCombo = 0;
    sinceNearMiss = Infinity;
    lapClean = true;
    shiftPopTimer = 0;
    nitroGainTimer = 0;
    toggleClass(gearBadgeEl, 'rh-shift-pop', false);
    toggleClass(nitroEl, 'rh-nitro-gain', false);
    toggleClass(clusterEl, 'rh-redline', false);
    cluster.setRpm(0);
    nitroEl.classList.remove('rh-boost', 'rh-full');
    posEl.classList.remove('rh-pass', 'rh-wipe');
    previousRank = null;
    feed.reset();
    tower.reset();
    lastPos = lastTotal = lastLap = lastLapCs = lastBestCs = lastAheadCs = lastBehindCs = lastSpeed = NaN;
    lastGear = '';
    lastNitroStep = -1;
  });

  function updateRace(dt: number) {
    const race = world.race;
    const st = race?.cars.get(world.player);
    if (!race || !st) return;

    const aheadHidden = race.phase === 'countdown' || race.gapAhead === null;
    const behindHidden = race.phase !== 'racing' || st.finishTime !== null || race.gapBehind === null;
    setHidden(gapAheadEl, aheadHidden);
    setHidden(gapBehindEl, behindHidden);
    if (!aheadHidden) {
      const cs = Math.round(race.gapAhead! * 100);
      if (cs !== lastAheadCs) {
        lastAheadCs = cs;
        gapAheadTextEl.textContent = `▲ +${(cs / 100).toFixed(2)}s`;
      }
    }
    if (!behindHidden) {
      const cs = Math.round(race.gapBehind! * 100);
      if (cs !== lastBehindCs) {
        lastBehindCs = cs;
        gapBehindTextEl.textContent = `▼ −${(cs / 100).toFixed(2)}s`;
      }
    }
    setHidden(wrongWayEl, !race.wrongWay || race.phase !== 'racing' || st.finishTime !== null);

    const live = race.phase === 'racing' && st.finishTime === null && !race.wrongWay;
    const gain = rankGain(previousRank, st.position, live);
    if (live && previousRank !== null && previousRank !== st.position && FX.enabled) {
      posEl.classList.remove('rh-pass', 'rh-wipe');
      void posEl.offsetWidth;
      posEl.dataset.gain = '+' + gain;
      posEl.classList.add(gain ? 'rh-pass' : 'rh-wipe');
    }
    previousRank = live ? st.position : null;
    if (st.position !== lastPos) {
      lastPos = st.position;
      posNumEl.textContent = String(st.position);
      posOrdEl.textContent = ordinal(st.position).replace(/^\d+/, '').toUpperCase();
    }
    if (world.cars.length !== lastTotal) {
      lastTotal = world.cars.length;
      posTotalEl.textContent = `/${lastTotal}`;
    }
    const totalLaps = Math.max(1, Math.round(RACE.laps));
    const lapKey = st.lap * 1000 + totalLaps;
    if (lapKey !== lastLap) {
      lastLap = lapKey;
      lapEl.textContent = `${st.lap} / ${totalLaps}`;
    }

    let completedSum = 0;
    let best = Infinity;
    for (const lt of st.lapTimes) {
      completedSum += lt;
      if (lt < best) best = lt;
    }
    const curLapSeconds =
      st.finishTime !== null && st.lapTimes.length > 0
        ? st.lapTimes[st.lapTimes.length - 1]
        : Math.max(0, race.elapsed - completedSum);
    const lapCs = Math.round(curLapSeconds * 100);
    if (lapCs !== lastLapCs) {
      lastLapCs = lapCs;
      lapTimeEl.textContent = formatTime(curLapSeconds);
    }
    const bestCs = best === Infinity ? -1 : Math.round(best * 100);
    if (bestCs !== lastBestCs) {
      lastBestCs = bestCs;
      bestTimeEl.textContent = bestCs < 0 ? '--:--.--' : formatTime(best);
      setHidden(bestWrapEl, bestCs < 0);
      toggleClass(bestWrapEl, 'rh-best-empty', bestCs < 0);
    }

    tower.update(dt, race.standings, race.phase);
  }

  function updateCluster(dt: number) {
    if (HUD.layout !== lastLayout) {
      lastLayout = HUD.layout;
      root.dataset.layout = lastLayout;
    }
    if (HUD.speedUnit !== lastUnit) {
      lastUnit = HUD.speedUnit;
      cluster.setUnit(lastUnit === 'mph' ? 'MPH' : 'KM/H');
      lastSpeed = NaN;
    }
    const p = world.player.phys;
    const speed = Math.round(convertSpeed(presentationSpeed(p.speed, p.stats), HUD.speedUnit));
    if (speed !== lastSpeed) {
      lastSpeed = speed;
      cluster.updateSpeed(speed);
    }
    const train = world.drivetrains.get(world.player);
    const gear = p.fwdSpeed < REVERSE_SPEED ? 'R' : train ? (GEAR_LABELS[train.gear] ?? String(train.gear)) : '1';
    if (gear !== lastGear) {
      lastGear = gear;
      gearEl.textContent = gear;
    }
    const rpm = train ? train.rpm : DRIVETRAIN.idleRpm;
    cluster.setRpm(tachLitSegments(rpm / (Math.ceil(DRIVETRAIN.redlineRpm / 1000) * 1000), RPM_STEPS));
    toggleClass(clusterEl, 'rh-redline', rpm >= DRIVETRAIN.shiftUpRpm);

    if (shiftPopTimer > 0) shiftPopTimer = Math.max(0, shiftPopTimer - dt);
    toggleClass(gearBadgeEl, 'rh-shift-pop', FX.enabled && shiftPopTimer > 0);

    const nitroStep = barStep(p.nitro);
    if (nitroStep !== lastNitroStep) {
      lastNitroStep = nitroStep;
      cluster.updateNitro(nitroStep);
    }
    if (nitroGainTimer > 0) nitroGainTimer = Math.max(0, nitroGainTimer - dt);
    toggleClass(nitroEl, 'rh-nitro-gain', FX.enabled && !boosting && nitroGainTimer > 0);
    toggleClass(nitroEl, 'rh-boost', boosting);
    toggleClass(nitroEl, 'rh-full', FX.enabled && !boosting && nitroStep === BAR_STEPS);
  }

  return {
    frame(dt) {
      toggleClass(root, 'rh-still', !FX.enabled);
      updateRace(dt);
      updateCluster(dt);
      minimap.update();

      sinceNearMiss += dt;
      if (drifting) driftMetres += world.player.phys.speed * dt;
      feed.frame(dt, drifting ? Math.round(driftMetres * DRIFT_POINTS_PER_M) : -1);

      if (bannerMode !== 'none' && Number.isFinite(bannerDuration)) {
        bannerTime += dt;
        if (bannerTime >= bannerDuration) {
          hideBanner();
        } else if (bannerFade > 0 && bannerTime > bannerDuration - bannerFade) {
          const t = (bannerDuration - bannerTime) / bannerFade;
          centerEl.style.opacity = String(Math.max(0, Math.min(1, t)));
        }
      }
    },
    dispose() {
      for (const unsub of unsubs) unsub();
      root.remove();
    },
  };
}
