import type { Car } from '../../car/Car';
import { presentationSpeed } from '../../car/drivetrain';
import { DRIVETRAIN } from '../../car/drivetrainConfig';
import type { ViewportRect } from '../../render/viewports';
import { splitInfoRect } from '../../render/viewports';
import type { GameBus } from '../events';
import { FX } from '../fx';
import { HUD } from '../raceConfig';
import { gridIdentities } from '../racerIdentity';
import type { System } from '../system';
import type { World } from '../world';
import { convertSpeed, ordinal } from './raceHudFormat';

export interface SplitHudViewport {
  car: Car;
  rect: ViewportRect;
  label: string;
  accent: string;
}

const GEAR_LABELS = ['N', '1', '2', '3', '4', '5', '6', '7', '8'];

function makeDiv(cls: string, text = '') {
  const d = document.createElement('div');
  if (cls) d.className = cls;
  if (text) d.textContent = text;
  return d;
}

/**
 * Compact multi-viewport race HUD for 2-4 player splitscreen.
 * Draws crisp viewport dividers, per-quadrant speed/gear/nitro/pos/lap/wrong-way readouts,
 * a shared 3-2-1-GO countdown overlay, and (in 3p mode) a live standings panel in the 4th tile.
 */
export function splitRaceHudSystem(
  world: World<Car>,
  bus: GameBus,
  viewports: readonly SplitHudViewport[],
): System {
  const existing = document.getElementById('split-hud');
  if (existing) existing.remove();

  const root = document.createElement('div');
  root.id = 'split-hud';
  document.body.appendChild(root);

  const identities = gridIdentities(world);
  const totalRacers = world.cars.length;

  interface Cell {
    car: Car;
    posEl: HTMLElement;
    lapEl: HTMLElement;
    speedEl: HTMLElement;
    unitEl: HTMLElement;
    gearEl: HTMLElement;
    nitroFillEl: HTMLElement;
    wrongEl: HTMLElement;
    finishEl: HTMLElement;
    lastPos: number;
    lastLap: number;
    lastSpeed: number;
    lastGear: string;
    lastNitro: number;
    lastFinish: boolean;
  }

  const cells: Cell[] = [];
  const cellByCar = new Map<Car, Cell>();

  for (const vp of viewports) {
    const pane = makeDiv('sh-pane');
    pane.style.left = `${vp.rect.x * 100}%`;
    pane.style.top = `${vp.rect.y * 100}%`;
    pane.style.width = `${vp.rect.w * 100}%`;
    pane.style.height = `${vp.rect.h * 100}%`;
    pane.style.setProperty('--sh-accent', vp.accent);

    const topLeft = makeDiv('sh-tl');
    const tag = makeDiv('sh-tag', vp.label);
    const posEl = makeDiv('sh-pos', `1st / ${totalRacers}`);
    topLeft.append(tag, posEl);

    const topRight = makeDiv('sh-tr');
    const initTotalLaps = world.race?.totalLaps ?? null;
    const lapEl = makeDiv('sh-lap', initTotalLaps === null ? 'LAP 1' : `LAP 1/${initTotalLaps}`);
    topRight.append(lapEl);

    const bottomRight = makeDiv('sh-br');
    const cluster = makeDiv('sh-cluster');
    const gearEl = makeDiv('sh-gear', '1');
    const speedWrap = makeDiv('sh-speed-wrap');
    const speedEl = makeDiv('sh-speed', '0');
    const unitEl = makeDiv('sh-unit', HUD.speedUnit === 'mph' ? 'MPH' : 'KM/H');
    speedWrap.append(speedEl, unitEl);
    cluster.append(gearEl, speedWrap);

    const nitroBar = makeDiv('sh-nitro');
    const nitroFillEl = makeDiv('sh-nitro-fill');
    nitroBar.append(nitroFillEl);
    bottomRight.append(cluster, nitroBar);

    const wrongEl = makeDiv('sh-wrong', 'WRONG WAY');
    wrongEl.hidden = true;
    const finishEl = makeDiv('sh-done', 'FINISHED');
    finishEl.hidden = true;

    pane.append(topLeft, topRight, bottomRight, wrongEl, finishEl);
    root.appendChild(pane);

    const cell: Cell = {
      car: vp.car,
      posEl,
      lapEl,
      speedEl,
      unitEl,
      gearEl,
      nitroFillEl,
      wrongEl,
      finishEl,
      lastPos: -1,
      lastLap: -1,
      lastSpeed: -1,
      lastGear: '',
      lastNitro: -1,
      lastFinish: false,
    };
    cells.push(cell);
    cellByCar.set(vp.car, cell);
  }

  // In 3-player splitscreen, fill the empty 4th tile with live standings.
  const infoRect = splitInfoRect(viewports.length);
  const standingsRows: { row: HTMLElement; pos: HTMLElement; name: HTMLElement; tag: HTMLElement }[] = [];
  if (infoRect) {
    const infoPane = makeDiv('sh-pane sh-info');
    infoPane.style.left = `${infoRect.x * 100}%`;
    infoPane.style.top = `${infoRect.y * 100}%`;
    infoPane.style.width = `${infoRect.w * 100}%`;
    infoPane.style.height = `${infoRect.h * 100}%`;

    const title = makeDiv('sh-info-title', 'LIVE STANDINGS');
    const list = makeDiv('sh-info-list');
    for (let i = 0; i < totalRacers; i++) {
      const row = makeDiv('sh-srow');
      const pos = makeDiv('sh-spos', String(i + 1));
      const name = makeDiv('sh-sname');
      const tag = makeDiv('sh-stag');
      row.append(pos, name, tag);
      list.append(row);
      standingsRows.push({ row, pos, name, tag });
    }
    infoPane.append(title, list);
    root.appendChild(infoPane);
  }

  // Shared center countdown banner across all viewports.
  const center = makeDiv('sh-center');
  const centerMain = makeDiv('sh-center-main');
  center.append(centerMain);
  root.appendChild(center);

  let goTimer = 0;
  let lastUnit = HUD.speedUnit;

  const showCountdown = (text: string, isGo = false) => {
    centerMain.textContent = text;
    center.classList.toggle('sh-go', isGo);
    center.style.opacity = '1';
    goTimer = isGo ? 1.0 : 99;
  };

  const unsubs = [
    bus.on('countdown', ({ secondsLeft }) => showCountdown(String(secondsLeft), false)),
    bus.on('raceStart', () => showCountdown('GO!', true)),
    bus.on('wrongWay', ({ car, on }) => {
      const c = cellByCar.get(car as Car);
      if (c) c.wrongEl.hidden = !on;
    }),
  ];

  const resetAll = () => {
    goTimer = 0;
    center.style.opacity = '0';
    for (const c of cells) {
      c.wrongEl.hidden = true;
      c.finishEl.hidden = true;
      c.lastPos = -1;
      c.lastLap = -1;
      c.lastFinish = false;
    }
  };
  world.resetHooks.push(resetAll);

  return {
    frame(dt) {
      const race = world.race;
      if (goTimer > 0 && Number.isFinite(goTimer) && goTimer < 90) {
        goTimer -= dt;
        if (goTimer <= 0) center.style.opacity = '0';
        else if (goTimer < 0.45) center.style.opacity = String(Math.max(0, goTimer / 0.45));
      }

      const unitChanged = HUD.speedUnit !== lastUnit;
      if (unitChanged) lastUnit = HUD.speedUnit;
      const totalLaps = race?.totalLaps ?? null;

      for (const c of cells) {
        const st = race?.cars.get(c.car);
        if (st) {
          if (st.position !== c.lastPos) {
            c.lastPos = st.position;
            c.posEl.textContent = `${ordinal(st.position)} / ${totalRacers}`;
          }
          const lapKey = st.lap * 1000 + (totalLaps ?? 0);
          if (lapKey !== c.lastLap) {
            c.lastLap = lapKey;
            c.lapEl.textContent = totalLaps === null ? `LAP ${st.lap}` : `LAP ${st.lap}/${totalLaps}`;
          }
          const done = st.finishTime !== null;
          if (done !== c.lastFinish) {
            c.lastFinish = done;
            c.finishEl.hidden = !done;
            c.finishEl.textContent = `FINISHED · ${ordinal(st.position)}`;
          }
        }
        const p = c.car.phys;
        const speed = Math.round(convertSpeed(presentationSpeed(p.speed, p.stats), HUD.speedUnit));
        if (speed !== c.lastSpeed) {
          c.lastSpeed = speed;
          c.speedEl.textContent = String(speed);
        }
        if (unitChanged) c.unitEl.textContent = HUD.speedUnit === 'mph' ? 'MPH' : 'KM/H';

        const train = world.drivetrains.get(c.car);
        const gear = p.fwdSpeed < -0.5 ? 'R' : train ? (GEAR_LABELS[train.gear] ?? String(train.gear)) : '1';
        if (gear !== c.lastGear) {
          c.lastGear = gear;
          c.gearEl.textContent = gear;
        }
        const nitroPct = Math.round(Math.max(0, Math.min(1, p.nitro)) * 100);
        if (nitroPct !== c.lastNitro) {
          c.lastNitro = nitroPct;
          c.nitroFillEl.style.width = `${nitroPct}%`;
        }
        c.nitroFillEl.classList.toggle('sh-boosting', p.boosting && FX.enabled);
        c.gearEl.classList.toggle('sh-redline', Boolean(train && train.rpm >= DRIVETRAIN.shiftUpRpm));
      }

      if (race && standingsRows.length > 0) {
        for (let i = 0; i < standingsRows.length; i++) {
          const st = race.standings[i];
          const r = standingsRows[i];
          if (!st) { r.row.hidden = true; continue; }
          r.row.hidden = false;
          const id = identities.get(st.car as Car);
          r.pos.textContent = String(st.position);
          r.name.textContent = id?.name ?? `CAR ${i + 1}`;
          r.row.classList.toggle('sh-human', st.car.role === 'player');
          r.tag.textContent = st.finishTime !== null ? 'FIN' : `L${st.lap}`;
        }
      }
    },
    dispose() {
      for (const u of unsubs) u();
      root.remove();
    },
  };
}
