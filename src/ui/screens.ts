import type { Car } from '../car/Car';
import type { World } from '../game/world';
import type { RaceResult } from '../game/systems/race';
import { RACE } from '../game/raceConfig';
import { formatTime, formatUnfinishedGap, ordinal } from '../game/systems/raceHud';
import { getCar } from '../car/cars';
import { EVENTS, MODES } from '../meta/catalog';
import { distances, levels } from '../meta/settings';
import { picker, setup } from './setup';
import { button, content, el, list, option, screen } from './widgets';

function logo() {
  const mark = el('h1', 'logo', 'Ultra');
  mark.append(el('em', '', 'Radical'), el('span', '', 'Racing'));
  return mark;
}

export function title() {
  return screen('title', '', (body, ctx) => {
    body.append(logo(), button('Press Start / Enter', () => {
      ctx.players[0].device = ctx.device;
      ctx.nav.replace(mainMenu());
    }, 'primary'));
  });
}

export function mainMenu() {
  return screen('home', '', (body, ctx) => {
    const player = ctx.players[0];
    ctx.preview(player.loadout);
    const play = button(MODES.length === 1 ? MODES[0].name : 'Play', () => setup(ctx));
    if (MODES.length === 1) content('mode', MODES[0].id, play);
    const menu = list(play, button('Garage', () => ctx.nav.push(picker(player, () => ctx.nav.pop()))),
      button('Settings', () => ctx.nav.push(settings())));
    if (EVENTS.length) {
      const career = button('Career', () => {});
      career.disabled = true;
      menu.append(career);
    }
    const caption = el('div', 'caption');
    caption.append(el('small', '', 'P1   /   Garage'), el('strong', '', getCar(player.loadout.carId).name));
    body.append(logo(), menu, caption);
  }, ctx => ctx.nav.replace(title()));
}

export function settings() {
  return screen('board', 'Settings', (body, ctx) => {
    const s = ctx.settings;
    const volume = (key: 'master' | 'music' | 'sfx') =>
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
      volume('master'), volume('music'), volume('sfx'),
      button('Done', () => ctx.nav.pop(), 'primary')), controls);
  });
}

export function pause() {
  return screen('board pause', 'Paused', (body, ctx) => {
    body.append(list(button('Resume', ctx.resume), button('Restart', ctx.retry),
      button('Settings', () => ctx.nav.push(settings())), button('Quit to menu', () => ctx.home())));
  }, ctx => ctx.resume());
}

export function results(world: World<Car>, order: RaceResult[], track: string) {
  const table = el('table');
  const header = table.createTHead().insertRow();
  header.append(el('th', '', 'Pos'), el('th', '', 'Racer'), el('th', 'rh-num', 'Time'), el('th', 'rh-num', 'Best lap'));
  const rows = table.createTBody();
  const fastest = Math.min(...order.flatMap(r => r.lapTimes));
  const rivals = world.cars.filter(c => c !== world.player);
  let headline = 'Finished';
  for (const r of order) {
    const row = rows.insertRow();
    const player = r.car === world.player;
    if (player) {
      row.className = 'rh-you';
      headline += ' ' + ordinal(r.position);
    }
    const car = world.cars.find(c => c === r.car)!;
    const swatch = el('span', 'rh-swatch');
    swatch.style.background = '#' + car.hex.toString(16).padStart(6, '0');
    row.insertCell().textContent = ordinal(r.position);
    row.insertCell().append(swatch, player ? 'YOU' : 'RIVAL ' + (rivals.indexOf(car) + 1));
    const time = row.insertCell();
    time.className = 'rh-num';
    if (r.finishTime !== null) time.textContent = formatTime(r.finishTime);
    else {
      time.classList.add('rh-dnf');
      time.textContent = formatUnfinishedGap(r.progress, Math.max(1, Math.round(RACE.laps)), world.track.length);
    }
    const best = Math.min(...r.lapTimes);
    row.append(el('td', best === fastest && isFinite(best) ? 'rh-num rh-fastest' : 'rh-num',
      isFinite(best) ? formatTime(best) : '—'));
  }
  return screen('board results', headline, (body, ctx) => {
    body.append(el('p', '', track + '   /   Results'), table, el('p', 'reward', 'Rewards     —'),
      list(button('Retry', ctx.retry), button('Next', () => ctx.home(true)), button('Menu', () => ctx.home())));
  }, ctx => ctx.home());
}
