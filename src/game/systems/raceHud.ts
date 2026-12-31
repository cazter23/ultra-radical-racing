import { gridIdentities } from '../racerIdentity';
import { instruments, RPM_STEPS } from './raceInstruments';
import type { Car } from '../../car/Car';
import { presentationSpeed } from '../../car/drivetrain';
import { DRIVETRAIN } from '../../car/drivetrainConfig';
import type { GameBus } from '../events';
import { FX } from '../fx';
import { HUD, type SpeedUnit } from '../raceConfig';
import { trackDefForRoute } from '../../tracks/registry';
import type { System } from '../system';
import type { World } from '../world';
import {
  BAR_STEPS,
  barStep,
  convertSpeed,
  formatTime,
  improvedLap,
  ordinal,
  rankGain,
  tachLitSegments,
} from './raceHudFormat';
import { createFeed, createMinimap, createTimingTower, hexColor, setHidden, toggleClass } from './raceHudWidgets';

export {
  BAR_STEPS,
  MAP_PAD,
  MAP_SAMPLES,
  MAP_SIZE,
  TACH_SEGMENTS,
  barStep,
  convertSpeed,
  fitMinimap,
  formatTime,
  formatUnfinishedGap,
  improvedLap,
  minimapHeadingDeg,
  minimapOutline,
  minimapX,
  minimapY,
  ordinal,
  rankGain,
  selectRacerLapDisplay,
  tachLitSegments,
} from './raceHudFormat';
export type { MinimapFit, RacerLapDisplay } from './raceHudFormat';

const ROOT_ID = 'race-hud';

const GO_DURATION = 1.05;
const GO_FADE = 0.55;
const LAP_FLASH_DURATION = 2.0;
const LAP_FLASH_FADE = 0.55;

const DRIFT_POINTS_PER_M = 10;
const DRIFT_MIN_POINTS = 50;
const NEAR_MISS_COMBO_WINDOW = 2.5;
const REVERSE_SPEED = -0.5;
const GEAR_LABELS = ['N', '1', '2', '3', '4', '5', '6', '7', '8'];
const NITRO_GAIN_FLASH_SEC = 0.45;
const SHIFT_POP_SEC = 0.12;

/** Frame system: race HUD overlay (rank, timing tower, cluster, minimap, callouts, banners). */
export function raceHudSystem(world: World<Car>, bus: GameBus): System {

  document.getElementById(ROOT_ID)?.remove();
  const root = document.createElement('div');
  root.id = ROOT_ID;
  if ('definition' in world.track && world.track.definition.startArea) root.classList.add('rh-festival');
  const initTotalLaps = world.race?.totalLaps ?? null;
  const initLapText = initTotalLaps === null ? '1' : `1 / ${initTotalLaps}`;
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
      <span class="rh-lap-val" id="rh-lap">${initLapText}</span>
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
      const totalLaps = world.race?.totalLaps ?? null;
      if (totalLaps !== null && lap >= totalLaps) return;
      const nextLap = lap + 1;
      const isFinal = totalLaps !== null && nextLap === totalLaps;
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
    const totalLaps = race.totalLaps;
    const lapKey = st.lap * 1000 + (totalLaps ?? 0);
    if (lapKey !== lastLap) {
      lastLap = lapKey;
      lapEl.textContent = totalLaps === null ? String(st.lap) : `${st.lap} / ${totalLaps}`;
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
