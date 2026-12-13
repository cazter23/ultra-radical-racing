import { gridIdentities, paintBadge } from '../game/racerIdentity';
import type { Car } from '../car/Car';
import { PAINTS, resolveLoadout } from '../car/customization';
import type { World } from '../game/world';
import type { RaceResult } from '../game/systems/race';
import { RACE } from '../game/raceConfig';
import { formatTime, formatUnfinishedGap, ordinal } from '../game/systems/raceHud';
import { EVENTS, MODES } from '../meta/catalog';
import { formatCash, formatSignedCash, type RacePayout } from '../meta/economy';
import { recordRaceProgress, type PersonalBest } from '../meta/garage';
import { distances, levels } from '../meta/settings';
import { getTrackDef, trackDefForRoute } from '../tracks/registry';
import { picker, setup } from './setup';
import { button, content, el, list, option, roll, screen } from './widgets';

function logo() {
  return el('h1', 'logo', 'Ultra Radical Racing');
}

export function title() {
  return screen('title', '', (body, ctx) => {
    ctx.preview(ctx.players[0].loadout, 'title');
    const start = button('', () => {
      ctx.players[0].device = ctx.device;
      ctx.nav.replace(mainMenu());
    }, 'primary');
    start.append('Press ', el('kbd', 'key', 'Enter'), el('kbd', 'pad', 'Start'));
    body.append(logo(), start);
  });
}

function personalBestLine(best: PersonalBest | undefined, laps: number) {
  if (!best) return '';
  const race = best.raceByLaps[laps];
  return [
    best.lap !== undefined ? `Best lap ${formatTime(best.lap)}` : '',
    race !== undefined ? `Best ${laps}-lap race ${formatTime(race)}` : '',
  ].filter(Boolean).join(' · ');
}

export function mainMenu() {
  return screen('home', '', (body, ctx) => {
    const player = ctx.players[0];
    ctx.preview(player.loadout, 'home');
    const resolved = resolveLoadout(player.loadout);
    const paint = PAINTS.find(p => p.id === resolved.slots.paint) ?? PAINTS[0];
    const track = getTrackDef(ctx.trackId);
    const laps = ctx.options.laps ?? ctx.mode.defaultsFor(track).laps;
    const best = personalBestLine(ctx.garage.bestTimes[track.id]?.[resolved.car.id], laps);

    const items: { button: HTMLButtonElement; hint: string }[] = [];
    const addItem = (btn: HTMLButtonElement, hint: string) => {
      const idx = el('small', 'idx', String(items.length + 1).padStart(2, '0'));
      idx.setAttribute('aria-hidden', 'true');
      btn.style.setProperty('--i', String(items.length));
      btn.prepend(idx);
      items.push({ button: btn, hint });
      return btn;
    };

    const play = button(MODES.length === 1 ? MODES[0].name : 'Play', () => setup(ctx));
    if (MODES.length === 1) content('mode', MODES[0].id, play, ctx);
    addItem(play, MODES.length === 1
      ? `${track.name} · ${laps} ${laps === 1 ? 'lap' : 'laps'}`
      : 'Choose a mode and circuit');

    const garage = addItem(
      button('Garage', () => ctx.nav.push(picker(player, () => ctx.nav.pop()))),
      `${resolved.car.name} · ${paint.name} · ${paint.spec.finish}`,
    );
    const prefs = addItem(
      button('Settings', () => ctx.nav.push(settings())),
      'Graphics · Camera · Audio · Controls',
    );
    const buttons = [play, garage, prefs];
    if (EVENTS.length) {
      const career = button('Career', () => {});
      career.disabled = true;
      addItem(career, 'Events and progression');
      buttons.push(career);
    }

    const menu = list(...buttons);
    const hint = el('p', 'home-hint', items[0].hint);
    hint.setAttribute('aria-live', 'polite');
    for (const item of items) {
      item.button.addEventListener('focus', () => { hint.textContent = item.hint; });
    }
    menu.addEventListener('pointermove', e => {
      if (!e.movementX && !e.movementY) return;
      const target = e.target instanceof Element ? e.target.closest<HTMLButtonElement>('button:enabled') : null;
      if (target && document.activeElement !== target) target.focus({ preventScroll: true });
    });

    const nav = el('div', 'home-nav');
    nav.append(menu, hint);
    if (best) nav.append(el('p', 'home-hint', best));

    const bayTag = el('div', 'bay-tag');
    const bayCar = el('div', 'bay-car');
    const swatch = el('span', 'swatch ' + paint.spec.finish);
    swatch.style.backgroundColor = '#' + paint.spec.base.toString(16).padStart(6, '0');
    bayCar.append(swatch, el('strong', '', resolved.car.name), el('span', '', paint.name));
    bayTag.append(el('small', '', 'Shinkai Bay Overlook'), bayCar);

    const cashPill = el('div', 'cash-pill');
    cashPill.append(
      el('small', '', ctx.freeAll ? 'Free Play' : 'Cash'),
      el('strong', '', ctx.freeAll ? 'Unlocked' : formatCash(ctx.garage.cash)),
    );

    body.append(logo(), nav, cashPill, bayTag);
  }, ctx => ctx.nav.replace(title()), { backLabel: 'Title' });
}

export function settings() {
  return screen('board', 'Settings', (body, ctx) => {
    const s = ctx.settings;
    // No music exists yet, so there is no Music slider; the stored value is kept for when it does.
    const volume = (key: 'master' | 'sfx') =>
      option(key, levels, s[key], value => { s[key] = value; ctx.applySettings(); }, v => v + '%');
    const controls = el('aside');
    controls.append(el('h2', '', 'Controls'));
    for (const [name, keys, pad] of [
      ['Steer', 'A / D', 'Left stick'], ['Accelerate', 'W', 'RT'], ['Brake / Reverse', 'S', 'LT'],
      ['Drift', 'Shift', 'B / RB'], ['Nitro', 'Space', 'A'], ['Reset car', 'R', 'View'],
      ['Effects', 'F', 'Y'], ['Pause', 'Esc', 'Start'],
    ]) {
      const line = el('div');
      line.append(el('b', '', name), el('span', '', keys), el('span', '', pad));
      controls.append(line);
    }
    body.append(list(option('Graphics', ['low', 'high'] as const, s.gfx, v => { s.gfx = v; ctx.applySettings(); }),
      option('Camera distance', distances, s.distance, v => { s.distance = v; ctx.applySettings(); }, v => v + ' m'),
      volume('master'), volume('sfx'),
      button('Done', () => ctx.nav.pop(), 'primary')), controls);
  });
}

export function pause() {
  return screen('board pause', 'Paused', (body, ctx) => {
    body.append(list(button('Resume', ctx.resume), button('Restart', ctx.retry),
      button('Settings', () => ctx.nav.push(settings())), button('Quit to menu', () => ctx.home())));
  }, ctx => ctx.resume());
}

export function results(
  world: World<Car>,
  order: RaceResult[],
  track: string,
  payout?: RacePayout,
  balance?: number,
) {
  const table = el('table');
  const header = table.createTHead().insertRow();
  header.append(el('th', '', 'Pos'), el('th', '', 'Racer'), el('th', 'rh-num', 'Time'), el('th', 'rh-num', 'Best lap'));
  const rows = table.createTBody();
  const fastest = Math.min(...order.flatMap(r => r.lapTimes));
  const identities = gridIdentities(world);
  const playerResult = order.find(r => r.car === world.player)!;
  const place = playerResult.position;
  const trackId = trackDefForRoute(world.track)?.id;
  const carId = world.player.definition.id;
  let progress: ReturnType<typeof recordRaceProgress> | undefined;
  for (const r of order) {
    const row = rows.insertRow();
    const player = r.car === world.player;
    if (player) row.className = 'rh-you';
    const car = world.cars.find(c => c === r.car)!;
    const swatch = el('span', 'rh-badge');
    const identity = identities.get(car)!;
    paintBadge(swatch, car, identity);
    row.insertCell().textContent = String(r.position);
    const racer = row.insertCell();
    racer.append(swatch, identity.name);
    const time = row.insertCell();
    time.className = 'rh-num';
    if (r.finishTime !== null) time.append(roll(formatTime(r.finishTime)));
    else {
      time.classList.add('rh-dnf');
      time.textContent = formatUnfinishedGap(r.progress, Math.max(1, Math.round(RACE.laps)), world.track.length);
    }
    const best = Math.min(...r.lapTimes);
    if (best === fastest && isFinite(best)) racer.append(el('span', 'stamp', 'Fastest lap'));
    const lap = row.insertCell();
    lap.className = 'rh-num';
    lap.append(roll(isFinite(best) ? formatTime(best) : '—'));
  }
  return screen('results' + (place === 1 ? ' win' : ''), '', (body, ctx) => {
    if (trackId && payout && !payout.autopilot && !progress) {
      progress = recordRaceProgress(ctx.garage, trackId, carId, playerResult);
      if (progress.lapImproved || progress.raceImproved || progress.unlocked.length) ctx.saveGarage();
    }
    const podium = el('h1', 'podium');
    podium.append(el('strong', '', String(place)), el('sup', '', ordinal(place).replace(/^\d+/, '')),
      el('em', '', place === 1 ? 'Victory' : 'Finish'));
    let rewardEl: HTMLElement;
    if (payout) {
      const box = el('section', 'payout');
      const head = el('div', 'payout-head');
      const total = roll(formatSignedCash(payout.total));
      total.classList.add('payout-total');
      head.append(
        el('span', '', payout.autopilot ? 'Autopilot · No Payout' : 'Race settlement'),
        total,
        el('small', 'payout-bank', 'Bank ' + formatCash(balance ?? 0)),
      );

      const lines = el('div', 'payout-lines');
      const lapCount = Math.max(1, Math.round(RACE.laps));
      const baseLabel = (world.cars.length > 1 ? ordinal(payout.position) + ' Place' : 'Solo Run')
        + ` · ${lapCount} ${lapCount === 1 ? 'Lap' : 'Laps'}`;
      const appendLine = (label: string, amount: string) => {
        const line = el('div', 'payout-line');
        line.append(el('span', '', label), el('strong', '', amount));
        lines.append(line);
      };
      appendLine(baseLabel, formatCash(payout.basePurse));
      for (const s of payout.styleLines) appendLine(s.label, formatSignedCash(s.amount));

      const riskBar = el('div', 'payout-risk');
      riskBar.append(el('b', '', `Risk ×${payout.risk.multiplier.toFixed(2)}`));
      if (payout.risk.tags.length === 0) {
        riskBar.append(el('span', '', 'Standard ×1.00'));
      } else {
        for (const t of payout.risk.tags) {
          const pct = Math.round(t.delta * 100);
          riskBar.append(el('span', t.delta < 0 ? 'neg' : 'pos', `${t.detail} ${pct > 0 ? '+' : ''}${pct}%`));
        }
      }
      box.append(head, lines, riskBar);
      rewardEl = box;
    } else {
      const reward = el('p', 'reward', 'Rewards');
      reward.append(el('span', '', '—'));
      rewardEl = reward;
    }
    const best = trackId && personalBestLine(ctx.garage.bestTimes[trackId]?.[carId], playerResult.lapTimes.length);
    body.append(podium, el('h2', '', 'Results'), el('p', '', track), table);
    if (best) {
      const records = progress?.lapImproved || progress?.raceImproved;
      const record = el('p', 'reward', best);
      if (records) record.prepend(el('span', 'stamp', 'New personal best'));
      body.append(record);
    }
    for (const reward of progress?.unlocked ?? []) body.append(el('p', 'reward', `Unlocked ${reward}`));
    body.append(rewardEl, list(button('Retry', ctx.retry), button('Next', () => ctx.home(true)), button('Menu', () => ctx.home())));
  }, ctx => ctx.home());
}
