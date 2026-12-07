// Per-frame, browser-only race HUD: countdown, live position/lap/timers, lap flashes,
// finish banner and post-race results table. Purely read-only against `world.race` and bus events.
import type { Car } from '../../car/Car';
import type { GameBus } from '../events';
import { RACE } from '../raceConfig';
import type { System } from '../system';
import type { CarEntity, World } from '../world';
import type { RaceResult } from './race';

const STYLE_ID = 'race-hud-style';
const ROOT_ID = 'race-hud';

const GO_DURATION = 1.05;
const GO_FADE = 0.55;
const LAP_FLASH_DURATION = 2.0;
const LAP_FLASH_FADE = 0.55;

function ordinal(n: number): string {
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

function formatTime(seconds: number): string {
  const totalCs = Math.max(0, Math.round(seconds * 100));
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const sec = totalSec % 60;
  const min = Math.floor(totalSec / 60);
  return `${min}:${String(sec).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function hexToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

function formatUnfinishedGap(progress: number, totalLaps: number, trackLength: number): string {
  const distShort = Math.max(0, totalLaps * trackLength - progress);
  if (distShort >= trackLength) {
    const lapsBehind = Math.floor(distShort / trackLength);
    return lapsBehind === 1 ? '+1 lap' : `+${lapsBehind} laps`;
  }
  return `+${Math.max(1, Math.round(distShort))} m`;
}

const CSS = `
#${ROOT_ID} {
  position: fixed;
  inset: 0;
  pointer-events: none;
  user-select: none;
  font-family: ui-monospace, Consolas, monospace;
  color: #9ff;
  font-variant-numeric: tabular-nums;
  z-index: 10;
}

#${ROOT_ID} .rh-panel {
  position: fixed;
  top: 16px;
  background: rgba(5, 2, 14, 0.74);
  border: 1px solid rgba(0, 255, 255, 0.35);
  border-radius: 6px;
  padding: 10px 16px;
  box-shadow: 0 0 16px rgba(0, 255, 255, 0.14), inset 0 0 14px rgba(0, 255, 255, 0.06);
  backdrop-filter: blur(6px);
}

#${ROOT_ID} .rh-left {
  left: 16px;
  display: flex;
  align-items: baseline;
  gap: 20px;
}

#${ROOT_ID} .rh-right {
  right: 16px;
  text-align: right;
  min-width: 156px;
}

#${ROOT_ID} .rh-label {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.16em;
  color: #a8a3c9;
  text-shadow: 0 1px 3px rgba(5, 2, 12, 0.9);
  text-transform: uppercase;
}

#${ROOT_ID} .rh-pos {
  display: flex;
  align-items: baseline;
  gap: 4px;
  line-height: 1;
}

#${ROOT_ID} .rh-pos-num {
  font-size: 36px;
  font-weight: 800;
  color: #dff;
  text-shadow: 0 2px 8px rgba(5, 2, 12, 0.95), 0 0 10px #0ff, 0 0 22px rgba(0, 255, 255, 0.55);
}

#${ROOT_ID} .rh-pos-total {
  font-size: 16px;
  font-weight: 600;
  color: #7cd8e6;
  text-shadow: 0 1px 4px rgba(5, 2, 12, 0.95), 0 0 6px rgba(0, 255, 255, 0.5);
}

#${ROOT_ID} .rh-gap {
  margin-top: 6px;
  font-size: 15px;
  font-weight: 700;
  color: #9ff;
  text-shadow: 0 0 8px rgba(0, 255, 255, 0.7);
}

#${ROOT_ID} .rh-gap-behind { color: #f9f; }
#${ROOT_ID} [hidden] { display: none; }

#${ROOT_ID} .rh-wrong-way {
  position: fixed;
  top: 22%;
  left: 50%;
  transform: translate(-50%, -50%);
  white-space: nowrap;
  font-size: clamp(28px, 5vw, 58px);
  font-weight: 900;
  letter-spacing: 0.12em;
  color: #ffe8fc;
  text-shadow: 0 3px 12px #05020c, 0 0 14px #ff2bd6, 0 0 32px #ff2bd6;
  animation: rh-wrong-flash 1s ease-in-out infinite;
}

@keyframes rh-wrong-flash {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}

@media (prefers-reduced-motion: reduce) {
  #${ROOT_ID} .rh-wrong-way { animation: none; }
}

#${ROOT_ID} .rh-lap-block {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-left: 16px;
  border-left: 1px solid rgba(0, 255, 255, 0.25);
}

#${ROOT_ID} .rh-lap-val {
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: #9ff;
  text-shadow: 0 2px 6px rgba(5, 2, 12, 0.95), 0 0 8px #0ff;
}

#${ROOT_ID} .rh-time-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 14px;
  line-height: 1.45;
}

#${ROOT_ID} .rh-time-val {
  font-size: 17px;
  font-weight: 700;
  color: #dff;
  text-shadow: 0 2px 6px rgba(5, 2, 12, 0.95), 0 0 8px rgba(0, 255, 255, 0.75);
}

#${ROOT_ID} .rh-time-best {
  color: #f9f;
  text-shadow: 0 2px 6px rgba(5, 2, 12, 0.95), 0 0 8px rgba(255, 43, 214, 0.8);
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

#${ROOT_ID} .rh-center-main {
  font-weight: 900;
  letter-spacing: 0.1em;
  line-height: 1.05;
  white-space: nowrap;
}

#${ROOT_ID} .rh-center-sub {
  margin-top: 8px;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.14em;
  color: #dff;
  text-shadow: 0 2px 8px rgba(5, 2, 12, 0.98), 0 0 10px rgba(0, 255, 255, 0.8);
}

#${ROOT_ID} .rh-mode-countdown .rh-center-main {
  font-size: 112px;
  color: #eff;
  text-shadow:
    0 4px 18px rgba(5, 2, 12, 0.98),
    0 0 14px #0ff,
    0 0 36px rgba(0, 255, 255, 0.85),
    0 0 64px rgba(0, 255, 255, 0.45);
}

#${ROOT_ID} .rh-mode-go .rh-center-main {
  font-size: 112px;
  color: #e8ffe8;
  text-shadow:
    0 4px 18px rgba(5, 2, 12, 0.98),
    0 0 14px #39ff14,
    0 0 36px rgba(57, 255, 20, 0.85),
    0 0 64px rgba(0, 255, 255, 0.5);
}

#${ROOT_ID} .rh-mode-lap .rh-center-main {
  font-size: 62px;
  color: #eff;
  text-shadow:
    0 4px 16px rgba(5, 2, 12, 0.98),
    0 0 12px #0ff,
    0 0 32px rgba(0, 255, 255, 0.8);
}

#${ROOT_ID} .rh-mode-final .rh-center-main {
  font-size: 66px;
  color: #ffe8fc;
  text-shadow:
    0 4px 16px rgba(5, 2, 12, 0.98),
    0 0 12px #ff2bd6,
    0 0 34px rgba(255, 43, 214, 0.9),
    0 0 56px rgba(255, 212, 0, 0.45);
}

#${ROOT_ID} .rh-mode-finish .rh-center-main {
  font-size: 58px;
  color: #fff;
  text-shadow:
    0 4px 16px rgba(5, 2, 12, 0.98),
    0 0 12px #0ff,
    0 0 30px rgba(255, 43, 214, 0.85);
}

@keyframes rh-pop {
  0% { transform: translate(-50%, -50%) scale(1.28); }
  100% { transform: translate(-50%, -50%) scale(1); }
}

#${ROOT_ID} .rh-pop {
  animation: rh-pop 0.22s cubic-bezier(0.2, 0.8, 0.2, 1) forwards;
}

#${ROOT_ID} .rh-results {
  position: fixed;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: min(560px, calc(100vw - 48px));
  background: rgba(5, 2, 16, 0.86);
  border: 1px solid rgba(0, 255, 255, 0.5);
  border-radius: 10px;
  padding: 22px 26px 20px;
  box-shadow:
    0 12px 44px rgba(0, 0, 0, 0.72),
    0 0 28px rgba(0, 255, 255, 0.22),
    0 0 48px rgba(255, 43, 214, 0.14),
    inset 0 0 20px rgba(0, 255, 255, 0.08);
  backdrop-filter: blur(10px);
  display: none;
}

#${ROOT_ID} .rh-results.rh-open {
  display: block;
}

#${ROOT_ID} .rh-res-header {
  text-align: center;
  margin-bottom: 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid rgba(0, 255, 255, 0.25);
}

#${ROOT_ID} .rh-res-title {
  font-size: 32px;
  font-weight: 900;
  letter-spacing: 0.1em;
  color: #fff;
  text-shadow: 0 2px 10px rgba(5, 2, 12, 0.95), 0 0 12px #0ff, 0 0 26px rgba(255, 43, 214, 0.7);
}

#${ROOT_ID} .rh-res-sub {
  margin-top: 4px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.22em;
  color: #a8a3c9;
  text-transform: uppercase;
}

#${ROOT_ID} .rh-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
}

#${ROOT_ID} .rh-table th {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.16em;
  color: #a8a3c9;
  text-transform: uppercase;
  text-align: left;
  padding: 0 8px 8px;
  border-bottom: 1px solid rgba(0, 255, 255, 0.2);
}

#${ROOT_ID} .rh-table th.rh-num,
#${ROOT_ID} .rh-table td.rh-num {
  text-align: right;
}

#${ROOT_ID} .rh-table td {
  padding: 9px 8px;
  border-bottom: 1px solid rgba(168, 163, 201, 0.12);
  color: #d7f7ff;
  text-shadow: 0 1px 4px rgba(5, 2, 12, 0.9);
}

#${ROOT_ID} .rh-table tr:last-child td {
  border-bottom: none;
}

#${ROOT_ID} .rh-table tr.rh-you td {
  background: rgba(0, 240, 255, 0.12);
  color: #fff;
  font-weight: 700;
  text-shadow: 0 1px 4px rgba(5, 2, 12, 0.95), 0 0 8px rgba(0, 255, 255, 0.75);
}

#${ROOT_ID} .rh-table tr.rh-you td:first-child {
  box-shadow: inset 3px 0 0 #0ff;
}

#${ROOT_ID} .rh-racer {
  display: flex;
  align-items: center;
  gap: 10px;
}

#${ROOT_ID} .rh-swatch {
  display: inline-block;
  width: 14px;
  height: 14px;
  border-radius: 3px;
  border: 1px solid rgba(255, 255, 255, 0.55);
  flex-shrink: 0;
}

#${ROOT_ID} .rh-you-tag {
  color: #0ff;
  letter-spacing: 0.08em;
}

#${ROOT_ID} .rh-table td.rh-dnf {
  color: #a8a3c9;
}

#${ROOT_ID} .rh-table td.rh-fastest,
#${ROOT_ID} .rh-table tr.rh-you td.rh-fastest {
  color: #ff7ae9;
  text-shadow: 0 1px 4px rgba(5, 2, 12, 0.95), 0 0 8px rgba(255, 43, 214, 0.85);
}

#${ROOT_ID} .rh-res-footer {
  margin-top: 14px;
  padding-top: 10px;
  border-top: 1px solid rgba(0, 255, 255, 0.2);
  text-align: center;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.18em;
  color: #9ff;
  text-shadow: 0 1px 4px rgba(5, 2, 12, 0.95), 0 0 8px rgba(0, 255, 255, 0.65);
}
`;

function ensureStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

/** Frame system: neon race HUD overlay (countdown, position/lap/timers, lap flash, finish & results). */
export function raceHudSystem(world: World<Car>, bus: GameBus): System {
  ensureStyles();

  document.getElementById(ROOT_ID)?.remove();
  const root = document.createElement('div');
  root.id = ROOT_ID;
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
        <div class="rh-lap-val" id="rh-lap">LAP 1 / ${Math.max(1, Math.round(RACE.laps))}</div>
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
    <div class="rh-wrong-way" id="rh-wrong-way" role="status" hidden>WRONG WAY</div>
    <div class="rh-center" id="rh-center">
      <div class="rh-center-main" id="rh-center-main"></div>
      <div class="rh-center-sub" id="rh-center-sub"></div>
    </div>
    <div class="rh-results" id="rh-results">
      <div class="rh-res-header">
        <div class="rh-res-title" id="rh-res-title"></div>
        <div class="rh-res-sub">RACE RESULTS</div>
      </div>
      <table class="rh-table">
        <thead>
          <tr>
            <th>POS</th>
            <th>RACER</th>
            <th class="rh-num">TIME</th>
            <th class="rh-num">BEST LAP</th>
          </tr>
        </thead>
        <tbody id="rh-res-body"></tbody>
      </table>
      <div class="rh-res-footer">PRESS ENTER TO RESTART</div>
    </div>
  `;
  document.body.appendChild(root);

  const gapAheadEl = root.querySelector<HTMLElement>('#rh-gap-ahead')!;
  const gapBehindEl = root.querySelector<HTMLElement>('#rh-gap-behind')!;
  const wrongWayEl = root.querySelector<HTMLElement>('#rh-wrong-way')!;
  const posNumEl = root.querySelector<HTMLElement>('#rh-pos-num')!;
  const posTotalEl = root.querySelector<HTMLElement>('#rh-pos-total')!;
  const lapEl = root.querySelector<HTMLElement>('#rh-lap')!;
  const lapTimeEl = root.querySelector<HTMLElement>('#rh-lap-time')!;
  const bestTimeEl = root.querySelector<HTMLElement>('#rh-best-time')!;
  const centerEl = root.querySelector<HTMLElement>('#rh-center')!;
  const centerMainEl = root.querySelector<HTMLElement>('#rh-center-main')!;
  const centerSubEl = root.querySelector<HTMLElement>('#rh-center-sub')!;
  const resultsEl = root.querySelector<HTMLElement>('#rh-results')!;
  const resTitleEl = root.querySelector<HTMLElement>('#rh-res-title')!;
  const resBodyEl = root.querySelector<HTMLElement>('#rh-res-body')!;

  // Stable display names and colours per car entity.
  const carInfo = new Map<CarEntity, { label: string; hex: number; isPlayer: boolean }>();
  let rivalIndex = 1;
  for (const car of world.cars) {
    const isPlayer = car === world.player;
    carInfo.set(car, {
      label: isPlayer ? 'YOU' : `RIVAL ${rivalIndex++}`,
      hex: car.hex,
      isPlayer,
    });
  }

  type BannerMode = 'none' | 'countdown' | 'go' | 'lap' | 'final' | 'finish';
  let bannerMode: BannerMode = 'none';
  let bannerTime = 0;
  let bannerDuration = Infinity;
  let bannerFade = 0;
  let playerFinishPos: number | null = null;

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

  function renderResults(results: RaceResult[]) {
    hideBanner();
    const totalLaps = Math.max(1, Math.round(RACE.laps));
    const playerResult = results.find((r) => r.car === world.player);
    const headlinePos = playerFinishPos ?? playerResult?.position ?? null;
    resTitleEl.textContent = headlinePos !== null ? `FINISHED ${ordinal(headlinePos)}` : 'RACE FINISHED';

    // Overall fastest lap across all cars for purple/magenta highlight.
    let overallBest = Infinity;
    for (const r of results) {
      for (const lt of r.lapTimes) {
        if (lt < overallBest) overallBest = lt;
      }
    }

    resBodyEl.textContent = '';
    for (const r of results) {
      const info = carInfo.get(r.car) ?? { label: 'RIVAL', hex: 0x00f0ff, isPlayer: r.car === world.player };
      const tr = document.createElement('tr');
      if (info.isPlayer) tr.className = 'rh-you';

      const tdPos = document.createElement('td');
      tdPos.textContent = ordinal(r.position);

      const tdRacer = document.createElement('td');
      const racerWrap = document.createElement('div');
      racerWrap.className = 'rh-racer';
      const swatch = document.createElement('span');
      swatch.className = 'rh-swatch';
      const cssColor = hexToCss(info.hex);
      swatch.style.background = cssColor;
      swatch.style.boxShadow = `0 0 8px ${cssColor}`;
      const nameSpan = document.createElement('span');
      nameSpan.textContent = info.label;
      if (info.isPlayer) nameSpan.className = 'rh-you-tag';
      racerWrap.append(swatch, nameSpan);
      tdRacer.appendChild(racerWrap);

      const tdTime = document.createElement('td');
      tdTime.className = 'rh-num';
      if (r.finishTime !== null) {
        tdTime.textContent = formatTime(r.finishTime);
      } else {
        tdTime.classList.add('rh-dnf');
        tdTime.textContent = formatUnfinishedGap(r.progress, totalLaps, world.track.length);
      }

      const tdBest = document.createElement('td');
      tdBest.className = 'rh-num';
      if (r.lapTimes.length > 0) {
        const best = Math.min(...r.lapTimes);
        tdBest.textContent = formatTime(best);
        if (Math.abs(best - overallBest) < 1e-6) tdBest.classList.add('rh-fastest');
      } else {
        tdBest.classList.add('rh-dnf');
        tdBest.textContent = '—';
      }

      tr.append(tdPos, tdRacer, tdTime, tdBest);
      resBodyEl.appendChild(tr);
    }

    resultsEl.classList.add('rh-open');
  }

  bus.on('wrongWay', ({ car, on }) => {
    if (car === world.player) wrongWayEl.hidden = !on;
  });

  bus.on('countdown', ({ secondsLeft }) => {
    showBanner('countdown', String(secondsLeft), '', Infinity, 0);
  });

  bus.on('raceStart', () => {
    showBanner('go', 'GO', '', GO_DURATION, GO_FADE);
  });

  bus.on('lapComplete', ({ car, lap, lapTime }) => {
    if (car !== world.player) return;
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
    playerFinishPos = position;
    if (!resultsEl.classList.contains('rh-open')) {
      showBanner('finish', `FINISHED ${ordinal(position)}`, formatTime(time), Infinity, 0);
    }
  });

  bus.on('raceFinish', ({ results }) => {
    renderResults(results);
  });

  let lastPos = '';
  let lastTotal = '';
  let lastLap = '';
  let lastLapTime = '';
  let lastBest = '';

  world.resetHooks.push(() => {
    hideBanner();
    resultsEl.classList.remove('rh-open');
    resBodyEl.textContent = '';
    playerFinishPos = null;
    gapAheadEl.hidden = gapBehindEl.hidden = wrongWayEl.hidden = true;
    lastPos = lastTotal = lastLap = lastLapTime = lastBest = '';
  });

  return {
    frame(dt) {
      const race = world.race;
      if (race) {
        const st = race.cars.get(world.player);
        if (st) {
          gapAheadEl.hidden = race.phase === 'countdown' || race.gapAhead === null;
          gapBehindEl.hidden = race.phase !== 'racing' || st.finishTime !== null || race.gapBehind === null;
          if (!gapAheadEl.hidden) gapAheadEl.textContent = `▲ +${race.gapAhead!.toFixed(2)}`;
          if (!gapBehindEl.hidden) gapBehindEl.textContent = `▼ −${race.gapBehind!.toFixed(2)}`;
          wrongWayEl.hidden = !race.wrongWay || race.phase !== 'racing' || st.finishTime !== null;
          const totalLaps = Math.max(1, Math.round(RACE.laps));
          const posStr = String(st.position);
          const totalStr = `/ ${world.cars.length}`;
          const lapStr = `LAP ${st.lap} / ${totalLaps}`;

          if (posStr !== lastPos) {
            lastPos = posStr;
            posNumEl.textContent = posStr;
          }
          if (totalStr !== lastTotal) {
            lastTotal = totalStr;
            posTotalEl.textContent = totalStr;
          }
          if (lapStr !== lastLap) {
            lastLap = lapStr;
            lapEl.textContent = lapStr;
          }

          let curLapSeconds: number;
          if (st.finishTime !== null && st.lapTimes.length > 0) {
            curLapSeconds = st.lapTimes[st.lapTimes.length - 1];
          } else {
            let completedSum = 0;
            for (const lt of st.lapTimes) completedSum += lt;
            curLapSeconds = Math.max(0, race.elapsed - completedSum);
          }
          const lapTimeStr = formatTime(curLapSeconds);
          if (lapTimeStr !== lastLapTime) {
            lastLapTime = lapTimeStr;
            lapTimeEl.textContent = lapTimeStr;
          }

          const bestStr = st.lapTimes.length > 0 ? formatTime(Math.min(...st.lapTimes)) : '--:--.--';
          if (bestStr !== lastBest) {
            lastBest = bestStr;
            bestTimeEl.textContent = bestStr;
          }
        }
      }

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
