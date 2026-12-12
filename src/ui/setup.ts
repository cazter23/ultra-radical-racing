import { carRatings, getCar } from '../car/cars';
import { CUSTOM_SLOTS, PAINTS } from '../car/customization';
import { isUnlocked } from '../meta/access';
import { carsFor, classesFor, MODES, type Mode, type Options } from '../meta/catalog';
import { getTrackDef, TRACKS } from '../tracks/registry';
import { artwork, circuit } from './circuit';
import type { Context, Player, Screen } from './stack';
import { bars, button, content, el, grid, list, option, screen, tabs } from './widgets';

// Fictional marque artwork is presentation-only. Unbranded cars still use the class strip.
const marques: Record<string, [string, string]> = {
  'shinkai-rs': ['Aomi', 'M0 30 28 2H46L18 30ZM25 30 48 7 65 30H49L46 24H34Z'],
  'breaker-gt': ['Redline Works', 'M0 4H63L55 12H36L32 17H51L36 32H22L28 24H13L21 14H9Z'],
  'vector-s': ['Velora', 'M0 1H19L30 20 45 1H64L36 31H25ZM24 1H40L31 13Z'],
};

function imprint(id: string, index: number, count: number) {
  const line = el('div', 'imprint');
  const make = marques[id];
  if (make) {
    const badge = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    badge.setAttribute('viewBox', '0 0 65 34');
    badge.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(badge.namespaceURI, 'path');
    path.setAttribute('d', make[1]);
    badge.append(path);
    line.append(badge, el('strong', '', make[0]));
  }
  line.append(el('span', '', String(index + 1).padStart(2, '0') + ' / ' + String(count).padStart(2, '0')));
  return line;
}

function track(next: () => void) {
  return screen('board', 'Select track', (body, ctx) => {
    const tracks = TRACKS.filter(t => t.selectable || ctx.dev);
    body.classList.toggle('single', tracks.length === 1);
    body.append(grid(...tracks.map(t => {
      const b = content('track', t.id, button('', () => { ctx.trackId = t.id; next(); }, 'track'));
      artwork(b, t);
      b.append(el('strong', '', t.name), el('small', '', t.description), circuit(t));
      b.autofocus = ctx.trackId === t.id;
      return b;
    })));
  });
}

export function picker(player: Player, done: () => void, mode?: Mode) {
  const classes = classesFor(...(mode ? [mode] : []));
  let group = classes.find(c => c.id === getCar(player.loadout.carId).class) ?? classes[0];
  return screen('picker', mode ? 'Select car' : 'Garage', (body, ctx) => {
    const cards = grid();
    const byline = el('div', 'byline');
    byline.setAttribute('aria-live', 'polite');
    const specs = el('section', 'specs');
    const confirm = button(mode ? 'Continue' : 'Done', done, 'primary');
    const paints = CUSTOM_SLOTS.paint.options.map(o => PAINTS.find(p => p.id === o.id)!);
    const available = paints.filter(p => isUnlocked('paint', p.id));
    const swatches = el('div', 'swatches');
    const paint = option('Paint', available.map(p => p.id), player.loadout.slots.paint, id => {
      player.loadout.slots.paint = id;
      update();
    }, id => {
      const paint = paints.find(p => p.id === id);
      return paint ? paint.name + ' · ' + paint.spec.finish : 'Locked';
    });
    paint.disabled = !available.length;
    for (const p of paints) {
      const b = content('paint', p.id, button('', () => {
        paint.focus();
        paint.select(p.id);
      }));
      b.title = p.name + ' / ' + p.spec.finish;
      b.setAttribute('aria-label', b.title);
      b.className = p.spec.finish;
      b.style.backgroundColor = '#' + p.spec.base.toString(16).padStart(6, '0');
      b.tabIndex = -1;
      swatches.append(b);
    }
    function update() {
      const { carId, slots } = player.loadout;
      const car = getCar(carId);
      const valid = car.class === group?.id && isUnlocked('class', car.class) && isUnlocked('car', carId);
      confirm.disabled = !valid || !isUnlocked('paint', slots.paint);
      for (const b of cards.children) b.classList.toggle('chosen', b.id === carId);
      paints.forEach((p, i) => swatches.children[i].classList.toggle('chosen', p.id === slots.paint));
      if (byline.dataset.car !== carId) {
        byline.dataset.car = carId;
        const index = [...cards.children].findIndex(b => b.id === carId);
        cards.style.setProperty('--selected', String(index));
        byline.replaceChildren(imprint(carId, index, cards.childElementCount));
        specs.replaceChildren(bars(carRatings(car)), el('p', '', car.tagline));
      }
      if (valid) ctx.preview(player.loadout, mode ? 'picker' : 'garage');
    }
    function showGroup() {
      cards.replaceChildren();
      if (!group || !isUnlocked('class', group.id)) { update(); return; }
      for (const car of carsFor(group.id)) {
        const b = content('car', car.id, button(car.name, () => {}));
        b.onclick = event => {
          choose();
          // A pointer picks for preview. Enter and gamepad confirm also advance.
          if (!event.detail && !confirm.disabled) done();
        };
        const choose = () => { player.loadout.carId = car.id; update(); };
        b.id = car.id;
        b.onfocus = choose;
        b.autofocus = player.loadout.carId === car.id;
        b.prepend(el('small', '', String(cards.childElementCount + 1).padStart(2, '0')));
        cards.append(b);
      }
      const first = cards.querySelector('button:enabled');
      if (first && !cards.querySelector('button[autofocus]:enabled')) player.loadout.carId = first.id;
      update();
    }
    const strip = tabs(...classes.map(c => content('class', c.id, button(c.name, () => {
      group = c;
      showGroup();
      cards.querySelector<HTMLButtonElement>('button:enabled')?.focus();
    }))));
    strip.prepend(el('span', '', 'P' + (player.index + 1)));
    body.append(strip, byline, specs, paint, swatches, cards, confirm);
    showGroup();
  });
}

function options(mode: Mode, next: () => void) {
  return screen('board', 'Options', (body, ctx) => {
    const route = getTrackDef(ctx.trackId);
    body.append(el('p', '', route.name + '   /   ' + ctx.players.map(p => getCar(p.loadout.carId).name).join(' + ')));
    const rows = mode.options.map(o => {
      const row = option<Options[keyof Options]>(o.name, o.values, ctx.options[o.key] ?? o.default,
        value => { ctx.options = { ...ctx.options, [o.key]: value }; });
      if (o.available && !o.available(route)) {
        row.disabled = true;
        row.querySelector('strong')!.textContent = 'Unavailable';
      }
      return row;
    });
    const start = button('Start', next, 'primary');
    start.autofocus = true;
    body.append(list(...rows, start));
  });
}

function begin(ctx: Context, mode: Mode) {
  if (ctx.mode.id !== mode.id) ctx.options = {};
  ctx.mode = mode;
  const steps: (() => Screen)[] = [];
  const advance = (i: number) => {
    if (steps[i]) return ctx.nav.push(steps[i]());
    const options = { ...ctx.options };
    for (const o of mode.options) {
      if (o.available && !o.available(getTrackDef(ctx.trackId))) delete options[o.key];
    }
    ctx.start(mode.toRaceSetup({ trackId: ctx.trackId, players: ctx.players, options }));
  };
  for (const step of mode.steps) {
    const players = step === 'car' ? ctx.players : [ctx.players[0]];
    for (const player of players) {
      const i = steps.length;
      const next = () => advance(i + 1);
      steps.push(() => {
        switch (step) {
          case 'track': return track(next);
          case 'car': return picker(player, next, mode);
          case 'options': return options(mode, next);
        }
      });
    }
  }
  advance(0);
}

export function setup(ctx: Context) {
  if (MODES.length === 1) {
    if (isUnlocked('mode', MODES[0].id)) begin(ctx, MODES[0]);
    return;
  }
  ctx.nav.push(screen('board', 'Select mode', body => {
    body.append(grid(...MODES.map(m => {
      const b = content('mode', m.id, button(m.name, () => begin(ctx, m)));
      b.append(el('small', '', m.description));
      return b;
    })));
  }));
}
