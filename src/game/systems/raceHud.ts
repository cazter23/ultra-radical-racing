// Per-frame, browser-only race HUD: countdown, live position/lap/timers, lap flashes, finish banner,
// a speed / gear / RPM / nitro cluster, a circuit minimap and a style callout feed. Read-only against
// `world` and bus events. Every DOM write is dirty-checked, and the per-frame path builds no strings
// unless a shown value changed (bars use precomputed transforms, minimap markers use SVG DOM numbers).
import type { Car } from '../../car/Car';
import { presentationSpeed } from '../../car/drivetrain';
import { DRIVETRAIN } from '../../car/drivetrainConfig';
import type { DrivingRoute } from '../../track/DrivingRoute';
import type { GameBus } from '../events';
import { FX } from '../fx';
import { RACE } from '../raceConfig';
import type { System } from '../system';
import type { World } from '../world';

const STYLE_ID = 'race-hud-style';
const ROOT_ID = 'race-hud';
const SVG_NS = 'http://www.w3.org/2000/svg';

const GO_DURATION = 1.05;
const GO_FADE = 0.55;
const LAP_FLASH_DURATION = 2.0;
const LAP_FLASH_FADE = 0.55;

const MAP_SIZE = 200;
const MAP_PAD = 14;
const MAP_SAMPLES = 360;
const CALLOUT_LIFE = 1.6;
const CALLOUT_SLOTS = 3;
const NEAR_MISS_COMBO_WINDOW = 2.5;
/** Drift points per metre travelled while drifting. */
const DRIFT_POINTS_PER_M = 10;
const DRIFT_MIN_POINTS = 50;
/** Forward speed (m/s) below which the gear readout shows R. */
const REVERSE_SPEED = -0.5;
const GEAR_LABELS = ['N', '1', '2', '3', '4', '5', '6', '7', '8'];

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
const SCALE_X = Array.from({ length: BAR_STEPS + 1 }, (_, i) => `scaleX(${i / BAR_STEPS})`);

/** The track ribbon as an SVG path in minimap space, plus the fit and the start point. */
export function minimapOutline(track: DrivingRoute, samples = MAP_SAMPLES) {
  const xs = new Float64Array(samples);
  const zs = new Float64Array(samples);
  const out = { x: 0, z: 0, tx: 0, tz: 0 };
  for (let i = 0; i < samples; i++) {
    track.sampleAt(track.wrapS(track.startS + (track.length * i) / samples), out);
    xs[i] = out.x;
    zs[i] = out.z;
  }
  const fit = fitMinimap(xs, zs, MAP_SIZE, MAP_PAD);
  let d = '';
  for (let i = 0; i < samples; i++) {
    d += `${i ? 'L' : 'M'}${minimapX(fit, xs[i]).toFixed(1)} ${minimapY(fit, zs[i]).toFixed(1)}`;
  }
  return { d: d + 'Z', fit, startX: minimapX(fit, xs[0]), startY: minimapY(fit, zs[0]) };
}

const CSS = `
#${ROOT_ID} {
  --rh-navy: rgba(16, 27, 56, 0.9);
  --rh-ink: #101B38;
  --rh-cyan: var(--cyan, #00E5FF);
  --rh-mag: var(--magenta, #FF246A);
  --rh-yel: var(--yellow, #FFDA28);
  --rh-white: var(--white, #FFF8E9);
  --rh-skew: var(--skew, -12deg);
  position: fixed;
  inset: 0;
  pointer-events: none;
  user-select: none;
  font: 600 2.4vh/1 Teko, "Barlow Condensed", sans-serif;
  color: var(--rh-white);
  text-transform: uppercase;
  font-variant-numeric: tabular-nums;
  z-index: 10;
}
#${ROOT_ID} [hidden] { display: none !important; }

#${ROOT_ID} .rh-panel {
  position: fixed;
  background: var(--rh-navy);
  border-left: 0.6vh solid var(--rh-cyan);
  padding: 1vh 1.8vh;
  transform: skewX(var(--rh-skew));
  box-shadow: 0 0.6vh 1.6vh rgba(5, 8, 20, 0.35);
}
#${ROOT_ID} .rh-panel > * { transform: skewX(calc(-1 * var(--rh-skew))); }

#${ROOT_ID} .rh-label {
  font: 600 1.8vh/1 "Barlow Condensed", sans-serif;
  letter-spacing: 0.1em;
  color: #9FB3D9;
}

/* --- Top: position / lap, timers --- */
#${ROOT_ID} .rh-left { top: 2.4vh; left: 3vh; display: flex; align-items: flex-start; gap: 2.4vh; }
#${ROOT_ID} .rh-right { top: 2.4vh; right: 3vh; min-width: 22vh; border-left-color: var(--rh-mag); }
#${ROOT_ID} .rh-pos { display: flex; align-items: baseline; gap: 0.6vh; line-height: 0.9; }
#${ROOT_ID} .rh-pos-num { font-size: 7.4vh; color: var(--rh-white); }
#${ROOT_ID} .rh-pos-total { font-size: 3vh; color: #9FB3D9; }
#${ROOT_ID} .rh-gap { margin-top: 0.6vh; font-size: 2.6vh; color: var(--rh-cyan); }
#${ROOT_ID} .rh-gap-behind { color: var(--rh-mag); }
#${ROOT_ID} .rh-lap-block { display: flex; flex-direction: column; gap: 0.6vh; padding-top: 0.2vh; }
#${ROOT_ID} .rh-lap-val { font-size: 4vh; color: var(--rh-white); }
#${ROOT_ID} .rh-time-row { display: flex; justify-content: space-between; align-items: baseline; gap: 2vh; line-height: 1.15; }
#${ROOT_ID} .rh-time-val { font-size: 3.4vh; color: var(--rh-white); }
#${ROOT_ID} .rh-time-best { color: var(--rh-yel); }

/* --- Bottom right: speed, gear, rpm, nitro --- */
#${ROOT_ID} .rh-cluster {
  position: fixed;
  right: 3vh;
  bottom: 3vh;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 1vh;
}
#${ROOT_ID} .rh-cluster .rh-panel { position: relative; width: 33vh; box-sizing: border-box; }
#${ROOT_ID} .rh-speed-row { display: flex; align-items: flex-end; justify-content: space-between; gap: 1.6vh; }
#${ROOT_ID} .rh-speed { display: flex; align-items: baseline; gap: 0.8vh; line-height: 0.8; }
#${ROOT_ID} .rh-speed-num { font-size: 10vh; min-width: 3ch; text-align: right; color: var(--rh-white); }
#${ROOT_ID} .rh-unit { font: italic 800 2.2vh/1 "Barlow Condensed", sans-serif; color: var(--rh-cyan); }
#${ROOT_ID} .rh-gear { display: flex; flex-direction: column; align-items: center; gap: 0.4vh; }
#${ROOT_ID} .rh-gear-num {
  font: italic 800 6.2vh/0.85 Teko, "Barlow Condensed", sans-serif;
  min-width: 5vh;
  text-align: center;
  padding: 0.5vh 0.6vh 0;
  color: var(--rh-ink);
  background: var(--rh-yel);
}
#${ROOT_ID} .rh-rpm { margin-top: 1vh; }
#${ROOT_ID} .rh-bar { height: 1.2vh; background: rgba(255, 248, 233, 0.16); overflow: hidden; }
#${ROOT_ID} .rh-bar > i {
  display: block;
  height: 100%;
  transform-origin: 0 50%;
  transform: scaleX(0);
  background: linear-gradient(90deg, var(--rh-cyan), var(--rh-yel));
}
#${ROOT_ID} .rh-redline .rh-bar > i { background: var(--rh-mag); }
#${ROOT_ID} .rh-nitro { display: flex; align-items: center; gap: 1.4vh; border-left-color: var(--rh-mag); }
#${ROOT_ID} .rh-nitro-label { font: italic 800 2.6vh/1 "Barlow Condensed", sans-serif; letter-spacing: 0.04em; color: var(--rh-white); }
#${ROOT_ID} .rh-nitro .rh-bar { flex: 1; height: 1.8vh; }
#${ROOT_ID} .rh-nitro .rh-bar > i { background: linear-gradient(90deg, var(--rh-cyan), var(--rh-mag)); }
#${ROOT_ID} .rh-nitro.rh-boost { background: var(--rh-mag); border-left-color: var(--rh-yel); }
#${ROOT_ID} .rh-nitro.rh-boost .rh-bar > i { background: var(--rh-yel); }
#${ROOT_ID} .rh-nitro.rh-full { animation: rh-full 0.9s ease-in-out infinite alternate; }
@keyframes rh-full {
  from { box-shadow: 0 0 0 0 rgba(0, 229, 255, 0); }
  to { box-shadow: 0 0 2vh 0.3vh rgba(0, 229, 255, 0.75); }
}

/* --- Bottom left: minimap --- */
#${ROOT_ID} .rh-map { left: 5vh; bottom: 3vh; padding: 0.8vh; border-left-color: var(--rh-yel); }
#${ROOT_ID} .rh-map svg { display: block; width: 24vh; height: 24vh; overflow: visible; }
#${ROOT_ID} .rh-map-under { fill: none; stroke: rgba(255, 248, 233, 0.2); stroke-width: 10; stroke-linejoin: round; }
#${ROOT_ID} .rh-map-road { fill: none; stroke: var(--rh-white); stroke-width: 3.2; stroke-linejoin: round; }
#${ROOT_ID} .rh-map-start { fill: var(--rh-yel); stroke: var(--rh-ink); stroke-width: 1.5; }
#${ROOT_ID} .rh-map-rival { fill: var(--rh-mag); stroke: var(--rh-ink); stroke-width: 1.6; }
#${ROOT_ID} .rh-map-player { fill: var(--rh-cyan); stroke: var(--rh-ink); stroke-width: 1.8; stroke-linejoin: round; }

/* --- Style feed --- */
#${ROOT_ID} .rh-feed {
  position: fixed;
  right: 3vh;
  top: 36vh;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.8vh;
}
#${ROOT_ID} .rh-call {
  display: none;
  font: italic 800 4.2vh/1 "Barlow Condensed", sans-serif;
  letter-spacing: -0.01em;
  padding: 0.6vh 1.8vh 0.4vh;
  background: var(--rh-navy);
  border-left: 0.6vh solid var(--rh-cyan);
  transform: skewX(var(--rh-skew));
  white-space: nowrap;
}
#${ROOT_ID} .rh-call.rh-on { display: block; animation: rh-call ${CALLOUT_LIFE}s ease-out forwards; }
#${ROOT_ID} .rh-k-near { border-left-color: var(--rh-cyan); }
#${ROOT_ID} .rh-k-near b { color: var(--rh-cyan); }
#${ROOT_ID} .rh-k-drift, #${ROOT_ID} .rh-drift-live { border-left-color: var(--rh-yel); }
#${ROOT_ID} .rh-k-drift b, #${ROOT_ID} .rh-drift-live b { color: var(--rh-yel); }
#${ROOT_ID} .rh-k-clean { border-left-color: var(--rh-mag); }
#${ROOT_ID} .rh-k-clean b { color: var(--rh-mag); }
#${ROOT_ID} .rh-drift-live { display: block; font-size: 3.2vh; }
#${ROOT_ID} b { font-weight: inherit; }
@keyframes rh-call {
  0% { opacity: 0; transform: skewX(var(--rh-skew)) translateX(4vh); }
  10% { opacity: 1; transform: skewX(var(--rh-skew)) translateX(0); }
  80% { opacity: 1; }
  100% { opacity: 0; transform: skewX(var(--rh-skew)) translateX(0); }
}

/* --- Centre: wrong way, countdown and lap banners --- */
#${ROOT_ID} .rh-wrong-way, #${ROOT_ID} .rh-center-main {
  font-family: "Barlow Condensed", sans-serif;
  font-style: italic;
  font-weight: 800;
  -webkit-text-stroke: 0.5vh var(--rh-ink);
  paint-order: stroke fill;
  text-shadow: 0 0.5vh 0 var(--rh-ink), 0 0 2.4vh rgba(16, 27, 56, 0.7);
}
#${ROOT_ID} .rh-wrong-way {
  position: fixed;
  top: 22%;
  left: 50%;
  transform: translate(-50%, -50%);
  white-space: nowrap;
  font-size: 8.4vh;
  letter-spacing: 0.02em;
  color: var(--rh-mag);
  animation: rh-wrong-flash 1s ease-in-out infinite;
}
@keyframes rh-wrong-flash {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}
#${ROOT_ID} .rh-center {
  position: fixed;
  left: 50%;
  top: 34%;
  transform: translate(-50%, -50%);
  text-align: center;
  opacity: 0;
  will-change: opacity, transform;
}
#${ROOT_ID} .rh-center-main { line-height: 1; white-space: nowrap; letter-spacing: -0.01em; }
#${ROOT_ID} .rh-center-sub {
  display: inline-block;
  margin-top: 1vh;
  padding: 0.6vh 1.6vh 0.3vh;
  font-size: 3vh;
  background: var(--rh-navy);
  color: var(--rh-white);
}
#${ROOT_ID} .rh-center-sub:empty { display: none; }
#${ROOT_ID}.rh-festival .rh-center:is(.rh-mode-countdown,.rh-mode-go) { top: 15%; }
#${ROOT_ID}.rh-festival .rh-center:is(.rh-mode-countdown,.rh-mode-go) .rh-center-main { font-size: min(112px, 14vh); }
#${ROOT_ID} .rh-mode-countdown .rh-center-main { font-size: 15vh; color: var(--rh-white); }
#${ROOT_ID} .rh-mode-go .rh-center-main { font-size: 15vh; color: var(--rh-yel); }
#${ROOT_ID} .rh-mode-lap .rh-center-main { font-size: 8.4vh; color: var(--rh-white); }
#${ROOT_ID} .rh-mode-final .rh-center-main { font-size: 8.8vh; color: var(--rh-mag); }
#${ROOT_ID} .rh-mode-finish .rh-center-main { font-size: 8vh; color: var(--rh-cyan); }
@keyframes rh-pop {
  0% { transform: translate(-50%, -50%) scale(1.28); }
  100% { transform: translate(-50%, -50%) scale(1); }
}
#${ROOT_ID} .rh-pop { animation: rh-pop 0.22s cubic-bezier(0.2, 0.8, 0.2, 1) forwards; }

@keyframes rh-call-still { 0%, 85% { opacity: 1; } 100% { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  #${ROOT_ID} .rh-wrong-way, #${ROOT_ID} .rh-pop, #${ROOT_ID} .rh-nitro.rh-full { animation: none; }
  #${ROOT_ID} .rh-call.rh-on { animation: rh-call-still ${CALLOUT_LIFE}s linear forwards; }
}
`;

function ensureStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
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

/** Bottom-left circuit minimap. Markers move through SVG DOM numbers: no per-frame strings. */
function createMinimap(world: World<Car>) {
  const outline = minimapOutline(world.track);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${MAP_SIZE} ${MAP_SIZE}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(
    svgEl('path', 'rh-map-under', { d: outline.d }),
    svgEl('path', 'rh-map-road', { d: outline.d }),
    svgEl('rect', 'rh-map-start', {
      x: (outline.startX - 4).toFixed(1),
      y: (outline.startY - 4).toFixed(1),
      width: '8',
      height: '8',
    }),
  );
  const rivals: { car: Car; dot: SVGCircleElement }[] = [];
  for (const car of world.cars) {
    if (car === world.player) continue;
    const dot = svgEl('circle', 'rh-map-rival', { r: '4.6', cx: '-99', cy: '-99' });
    svg.append(dot);
    rivals.push({ car, dot });
  }
  const chevron = svgEl('g', 'rh-map-player', {});
  chevron.append(svgEl('polygon', '', { points: '0,-9 7,7 0,3 -7,7' }));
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

type CalloutKind = 'near' | 'drift' | 'clean';

/** Right-side arcade callouts (NEAR MISS, DRIFT +n, CLEAN LAP) plus a live drift counter. */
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
      void slot.el.offsetWidth; // restart the animation when a slot is reused
      slot.el.classList.add('rh-on');
      feed.insertBefore(slot.el, driftLive.nextSibling); // newest first, under the live drift counter
    },
    /** `drift` < 0 hides the live counter. */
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
        driftNum.textContent = String(drift);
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

/** Frame system: race HUD overlay (timers, cluster, minimap, callouts, banners). */
export function raceHudSystem(world: World<Car>, bus: GameBus): System {
  ensureStyles();

  document.getElementById(ROOT_ID)?.remove();
  const root = document.createElement('div');
  root.id = ROOT_ID;
  if ('definition' in world.track && world.track.definition.startArea) root.classList.add('rh-festival');
  root.innerHTML = `
    <div class="rh-panel rh-left">
      <div>
        <div class="rh-label">POS</div>
        <div class="rh-pos">
          <span class="rh-pos-num" id="rh-pos-num">1</span>
          <span class="rh-pos-total" id="rh-pos-total">/ ${world.cars.length}</span>
        </div>
        <div class="rh-gap" id="rh-gap-ahead" aria-label="Gap to car ahead" hidden></div>
        <div class="rh-gap rh-gap-behind" id="rh-gap-behind" aria-label="Gap to car behind" hidden></div>
      </div>
      <div class="rh-lap-block">
        <div class="rh-label">LAP</div>
        <div class="rh-lap-val" id="rh-lap">1 / ${Math.max(1, Math.round(RACE.laps))}</div>
      </div>
    </div>
    <div class="rh-panel rh-right">
      <div class="rh-time-row">
        <span class="rh-label">LAP</span>
        <span class="rh-time-val" id="rh-lap-time">0:00.00</span>
      </div>
      <div class="rh-time-row">
        <span class="rh-label">BEST</span>
        <span class="rh-time-val rh-time-best" id="rh-best-time">--:--.--</span>
      </div>
    </div>
    <div class="rh-cluster">
      <div class="rh-panel rh-speedo" id="rh-speedo">
        <div class="rh-speed-row">
          <div class="rh-speed"><span class="rh-speed-num" id="rh-speed">0</span><span class="rh-unit">KM/H</span></div>
          <div class="rh-gear"><span class="rh-label">GEAR</span><span class="rh-gear-num" id="rh-gear">1</span></div>
        </div>
        <div class="rh-rpm"><div class="rh-bar"><i id="rh-rpm-fill"></i></div></div>
      </div>
      <div class="rh-panel rh-nitro" id="rh-nitro" aria-label="Nitro">
        <span class="rh-nitro-label">NITRO</span>
        <div class="rh-bar"><i id="rh-nitro-fill"></i></div>
      </div>
    </div>
    <div class="rh-panel rh-map" id="rh-map"></div>
    <div class="rh-feed" id="rh-feed" role="status">
      <div class="rh-call rh-drift-live" id="rh-drift" hidden><b>DRIFT</b> <span id="rh-drift-n">0</span></div>
    </div>
    <div class="rh-wrong-way" id="rh-wrong-way" role="status" hidden>WRONG WAY</div>
    <div class="rh-center" id="rh-center">
      <div class="rh-center-main" id="rh-center-main"></div>
      <div class="rh-center-sub" id="rh-center-sub"></div>
    </div>
  `;
  document.body.appendChild(root);

  const q = (id: string) => root.querySelector<HTMLElement>(`#${id}`)!;
  const gapAheadEl = q('rh-gap-ahead');
  const gapBehindEl = q('rh-gap-behind');
  const wrongWayEl = q('rh-wrong-way');
  const posNumEl = q('rh-pos-num');
  const posTotalEl = q('rh-pos-total');
  const lapEl = q('rh-lap');
  const lapTimeEl = q('rh-lap-time');
  const bestTimeEl = q('rh-best-time');
  const centerEl = q('rh-center');
  const centerMainEl = q('rh-center-main');
  const centerSubEl = q('rh-center-sub');
  const speedoEl = q('rh-speedo');
  const speedEl = q('rh-speed');
  const gearEl = q('rh-gear');
  const rpmFillEl = q('rh-rpm-fill');
  const nitroEl = q('rh-nitro');
  const nitroFillEl = q('rh-nitro-fill');

  const minimap = createMinimap(world);
  q('rh-map').append(minimap.svg);
  const feed = createFeed(root);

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
    // Force reflow so the scale-pop animation replays on consecutive ticks (3 → 2 → 1 → GO).
    void centerEl.offsetWidth;
    centerEl.classList.add('rh-pop');
    centerEl.style.opacity = '1';
  }

  function hideBanner() {
    bannerMode = 'none';
    centerEl.style.opacity = '0';
  }

  /** Style callouts only count while racing (or in a race-less sandbox). */
  const styleLive = () => !world.race || world.race.phase === 'racing';

  // Style state, driven by bus events and cleared by the reset hook.
  let boosting = false;
  let drifting = false;
  let driftMetres = 0;
  let nearMissCombo = 0;
  let sinceNearMiss = Infinity;
  let lapClean = true;

  bus.on('wrongWay', ({ car, on }) => {
    if (car === world.player) setHidden(wrongWayEl, !on);
  });

  bus.on('countdown', ({ secondsLeft }) => {
    showBanner('countdown', String(secondsLeft), '', Infinity, 0);
  });

  bus.on('raceStart', () => {
    lapClean = true;
    showBanner('go', 'GO', '', GO_DURATION, GO_FADE);
  });

  bus.on('lapComplete', ({ car, lap, lapTime }) => {
    if (car !== world.player) return;
    if (lapClean) feed.show('clean', 'CLEAN LAP', '');
    lapClean = true;
    const totalLaps = Math.max(1, Math.round(RACE.laps));
    if (lap >= totalLaps) return; // `carFinished` follows on the same step
    const nextLap = lap + 1;
    const isFinal = nextLap === totalLaps;
    const label = isFinal ? 'FINAL LAP' : `LAP ${nextLap}`;
    const sub = `LAP ${lap} · ${formatTime(lapTime)}`;
    showBanner(isFinal ? 'final' : 'lap', label, sub, LAP_FLASH_DURATION, LAP_FLASH_FADE);
  });

  bus.on('carFinished', ({ car, position, time }) => {
    if (car !== world.player) return;
    showBanner('finish', `FINISHED ${ordinal(position)}`, formatTime(time), Infinity, 0);
  });

  bus.on('nearMiss', ({ car, kind }) => {
    if (car !== world.player || !styleLive()) return;
    nearMissCombo = sinceNearMiss < NEAR_MISS_COMBO_WINDOW ? nearMissCombo + 1 : 1;
    sinceNearMiss = 0;
    feed.show('near', kind === 'car' ? 'NEAR MISS' : 'WALL SKIM', nearMissCombo > 1 ? ` ×${nearMissCombo}` : '');
  });

  bus.on('wallHit', ({ car }) => {
    if (car === world.player) lapClean = false;
  });
  bus.on('carHit', ({ a, b }) => {
    if (a === world.player || b === world.player) lapClean = false;
  });

  bus.on('driftStart', ({ car }) => {
    if (car !== world.player) return;
    drifting = true;
    driftMetres = 0;
  });
  bus.on('driftEnd', ({ car }) => {
    if (car !== world.player || !drifting) return;
    drifting = false;
    const points = Math.round(driftMetres * DRIFT_POINTS_PER_M);
    if (points >= DRIFT_MIN_POINTS && styleLive()) feed.show('drift', 'DRIFT', ` +${points}`);
  });

  bus.on('nitroStart', ({ car }) => {
    if (car === world.player) boosting = true;
  });
  bus.on('nitroEnd', ({ car }) => {
    if (car === world.player) boosting = false;
  });

  // Last values written to the DOM; NaN / '' / -1 force the next write.
  let lastPos = NaN;
  let lastTotal = NaN;
  let lastLap = NaN;
  let lastLapCs = NaN;
  let lastBestCs = NaN;
  let lastAheadCs = NaN;
  let lastBehindCs = NaN;
  let lastSpeed = NaN;
  let lastGear = '';
  let lastRpmStep = -1;
  let lastNitroStep = -1;

  world.resetHooks.push(() => {
    hideBanner();
    setHidden(gapAheadEl, true);
    setHidden(gapBehindEl, true);
    setHidden(wrongWayEl, true);
    boosting = drifting = false;
    driftMetres = 0;
    nearMissCombo = 0;
    sinceNearMiss = Infinity;
    lapClean = true;
    feed.reset();
    lastPos = lastTotal = lastLap = lastLapCs = lastBestCs = lastAheadCs = lastBehindCs = lastSpeed = NaN;
    lastGear = '';
    lastRpmStep = lastNitroStep = -1;
  });

  function updateRace() {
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
        gapAheadEl.textContent = `▲ +${(cs / 100).toFixed(2)}`;
      }
    }
    if (!behindHidden) {
      const cs = Math.round(race.gapBehind! * 100);
      if (cs !== lastBehindCs) {
        lastBehindCs = cs;
        gapBehindEl.textContent = `▼ −${(cs / 100).toFixed(2)}`;
      }
    }
    setHidden(wrongWayEl, !race.wrongWay || race.phase !== 'racing' || st.finishTime !== null);

    if (st.position !== lastPos) {
      lastPos = st.position;
      posNumEl.textContent = String(st.position);
    }
    if (world.cars.length !== lastTotal) {
      lastTotal = world.cars.length;
      posTotalEl.textContent = `/ ${lastTotal}`;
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
    }
  }

  function updateCluster() {
    const p = world.player.phys;
    const speed = Math.round(presentationSpeed(p.speed, p.stats) * 3.6);
    if (speed !== lastSpeed) {
      lastSpeed = speed;
      speedEl.textContent = String(speed);
    }
    const train = world.drivetrains.get(world.player);
    const gear = p.fwdSpeed < REVERSE_SPEED ? 'R' : train ? (GEAR_LABELS[train.gear] ?? String(train.gear)) : '1';
    if (gear !== lastGear) {
      lastGear = gear;
      gearEl.textContent = gear;
    }
    const rpm = train ? train.rpm : DRIVETRAIN.idleRpm;
    const rpmStep = barStep((rpm - DRIVETRAIN.idleRpm) / (DRIVETRAIN.redlineRpm - DRIVETRAIN.idleRpm));
    if (rpmStep !== lastRpmStep) {
      lastRpmStep = rpmStep;
      rpmFillEl.style.transform = SCALE_X[rpmStep];
      toggleClass(speedoEl, 'rh-redline', rpm >= DRIVETRAIN.shiftUpRpm);
    }
    const nitroStep = barStep(p.nitro);
    if (nitroStep !== lastNitroStep) {
      lastNitroStep = nitroStep;
      nitroFillEl.style.transform = SCALE_X[nitroStep];
    }
    toggleClass(nitroEl, 'rh-boost', boosting);
    toggleClass(nitroEl, 'rh-full', FX.enabled && !boosting && nitroStep === BAR_STEPS);
  }

  return {
    frame(dt) {
      updateRace();
      updateCluster();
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
      root.remove();
    },
  };
}
