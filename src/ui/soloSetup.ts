// Solo race setup flow: circuit atlas, car picker step, race rules/payout-risk preview, and launch.
import type { RaceDifficulty } from '../ai/aiConfig';
import { CUSTOM_SLOTS, resolveLoadout, TUNE_SLOTS } from '../car/customization';
import { formatTime } from '../game/systems/raceHudFormat';
import { isUnlocked } from '../meta/access';
import { classesFor, MODES, type Mode, type Options } from '../meta/catalog';
import {
  computeRisk,
  estimatePodiumPurses,
  estimateRaceDurationSec,
  formatCash,
  formatDurationApprox,
  riskDeltaForOption,
} from '../meta/economy';
import { LOOK_PRESET_IDS, type LookPresetId } from '../render/lookPresets';
import { getTrackDef, TRACKS } from '../tracks/registry';
import { atlas } from './atlas';
import { layout } from './circuit';
import { edition } from './courseArt';
import { picker } from './garageBrowse';
import type { Context, Screen } from './stack';
import { button, content, el, grid, option, screen } from './widgets';

const LOOK_LABELS: Record<LookPresetId, string> = {
  daylight: 'Daylight',
  goldenHour: 'Golden Hour',
  dusk: 'Dusk',
  night: 'Night',
};

const OPTION_HELP: Record<string, string> = {
  laps: 'Race distance. More laps increase base purse and podium rewards.',
  difficulty: 'AI pace & tune scaling. Hard upgrades rivals and pays +50%.',
  rivals: 'Number of AI opponents (0 for Solo Run). 5+ rivals add +10%.',
  look: 'Time of day updates live lighting. Darker conditions pay higher risk bonuses.',
  start: 'Lock in these rules and launch onto the starting grid.',
};

function track(next: () => void) {
  return screen('destination', 'Circuit select', (body, ctx) => {
    atlas(body, TRACKS.filter(t => t.selectable || ctx.dev), ctx, next);
  }, undefined, { opaque: true });
}

const HORIZON_GLYPHS: Record<LookPresetId, string> = {
  daylight: 'M15 9a4 4 0 1 0 8 0 4 4 0 1 0-8 0 M19 2V0 M26 9h2 M10 9h2 M13 3l1.5 1.5 M25 3l-1.5 1.5 M3 19h32',
  goldenHour: 'M12 16a7 7 0 0 1 14 0 M19 6V3 M10 9l2 2 M28 9l-2 2 M3 16h32 M8 20h22',
  dusk: 'M15 16a4 4 0 0 1 8 0 M3 16h32 M9 20h20 M27 3v6 M24 6h6',
  night: 'M22 2a6 6 0 1 0 5 8 6 6 0 0 1-5-8Z M10 4v5 M7.5 6.5h5 M3 19h32',
};

function signedPercent(delta: number) {
  const pct = Math.round(delta * 100);
  return `${pct > 0 ? '+' : ''}${pct}%`;
}

export function timingDisplay(opts: Options, length: number, topSpeed: number) {
  const risk = computeRisk(opts);
  const purses = estimatePodiumPurses(opts);
  const tag = (label: string) => {
    const active = risk.tags.find(t => t.label === label);
    if (!active) return undefined;
    const name = active.detail === 'Full Grid' ? '5+ rivals' : active.detail;
    return { text: `${name.toUpperCase()} ${signedPercent(active.delta)}`, positive: active.delta > 0 };
  };
  return {
    laps: `${opts.laps} ${opts.laps === 1 ? 'Lap' : 'Laps'}`,
    duration: formatDurationApprox(estimateRaceDurationSec(length, opts.laps, topSpeed)),
    base: `×${purses.lapScale.toFixed(2)} base`,
    multiplier: `×${risk.multiplier.toFixed(2)}`,
    tags: { time: tag('Time'), difficulty: tag('Difficulty'), grid: tag('Grid') },
    first: purses.first,
    podium: opts.rivals === 0 ? undefined : { second: formatCash(purses.second), third: formatCash(purses.third) },
  };
}

export function payoutDelta(previous: number | undefined, current: number) {
  if (previous === undefined || current === previous) return undefined;
  const delta = current - previous;
  return delta > 0 ? `↑ +${formatCash(delta)}` : `↓ -${formatCash(-delta)}`;
}

function eventHeader(route: ReturnType<typeof getTrackDef>, km: string, ctx: Context, resolved: ReturnType<typeof resolveLoadout>) {
  const { car, slots } = resolved;
  const className = classesFor().find(c => c.id === car.class)?.name ?? car.class;
  const tuned = TUNE_SLOTS.some(key => slots[key] !== CUSTOM_SLOTS[key].default);
  const bestLap = ctx.garage.bestTimes[route.id]?.[car.id]?.lap;
  const header = el('header', 'solo-event');
  const identity = el('div', 'solo-identity');
  const code = el('p', 'solo-code', `${(route.id.match(/^c\d+(?=-)/i)?.[0] ?? route.id).toUpperCase()} / ${km} KM`);
  code.style.setProperty('--solo-accent', edition(route).ink);
  identity.append(code, el('h1', '', route.name));
  if (bestLap !== undefined) identity.append(el('p', 'solo-best', `Best ${formatTime(bestLap)}`));
  const vehicle = el('div', 'solo-vehicle');
  vehicle.append(
    el('strong', '', `${car.name} · ${className}`),
    el('span', '', ctx.freeAll ? 'Free Play · Unlocked' : `${tuned ? 'Tuned' : 'Stock'} · Cash ${formatCash(ctx.garage.cash)}`),
  );
  header.append(identity, vehicle);
  return header;
}

function timingBar(showDistance: boolean, showRisk: boolean, next: () => void) {
  const bar = el('section', 'solo-timing');
  bar.classList.toggle('distance-only', showDistance && !showRisk);
  bar.classList.toggle('start-only', !showDistance);
  const cell = (label: string, cls = '') => {
    const column = el('div', `solo-timing-cell ${cls}`);
    const heading = el('h2', '', label);
    column.append(heading);
    bar.append(column);
    return { column, heading };
  };
  let updateDistance: ((state: ReturnType<typeof timingDisplay>, write: (node: HTMLElement, value: string) => void) => void) | undefined;
  if (showDistance) {
    const distance = cell('Distance');
    const laps = el('strong', 'solo-timing-value');
    const duration = el('span');
    const base = el('span');
    const distanceDetails = el('div', 'solo-distance-detail');
    distanceDetails.append(duration, el('span', '', '·'), base);
    distance.column.append(laps, distanceDetails);
    updateDistance = (state, write) => {
      write(laps, state.laps);
      write(duration, state.duration);
      write(base, state.base);
    };
  }

  let updateRisk: ((state: ReturnType<typeof timingDisplay>, write: (node: HTMLElement, value: string) => void) => void) | undefined;
  let dispose = () => {};
  if (showDistance && showRisk) {
    const risk = cell('Risk');
    const multiplier = el('strong', 'solo-timing-value');
    const tags = el('div', 'solo-risk-tags');
    const standard = el('span', '', 'Standard');
    const time = el('span');
    const difficulty = el('span');
    const gridTag = el('span');
    tags.append(standard, time, difficulty, gridTag);
    risk.column.append(multiplier, tags);

    const estimate = cell('Est. 1st');
    const first = el('strong', 'solo-timing-value');
    const change = el('span', 'solo-payout-delta');
    change.hidden = true;
    const valueLine = el('div', 'solo-payout');
    valueLine.append(first, change);
    estimate.column.append(valueLine, el('span', 'solo-bonuses', '+ Driving bonuses'));

    const podium = cell('Podium', 'solo-podium');
    const places = el('div', 'solo-places');
    const second = el('strong');
    const third = el('strong');
    places.append(el('span', '', '2nd'), second, el('span', '', '3rd'), third);
    const solo = el('strong', 'solo-no-rivals', 'No rivals');
    podium.column.append(places, solo);

    let previousPayout: number | undefined;
    let hideDelta: ReturnType<typeof setTimeout> | undefined;
    dispose = () => {
      clearTimeout(hideDelta);
      hideDelta = undefined;
    };
    updateRisk = (state, write) => {
      write(multiplier, state.multiplier);
      standard.hidden = Object.values(state.tags).some(Boolean);
      for (const [node, tag] of [[time, state.tags.time], [difficulty, state.tags.difficulty], [gridTag, state.tags.grid]] as const) {
        node.hidden = !tag;
        node.classList.toggle('pos', tag?.positive === true);
        node.classList.toggle('neg', tag?.positive === false);
        write(node, tag?.text ?? '');
      }

      write(estimate.heading, state.podium ? 'Est. 1st' : 'Solo finish');
      write(first, formatCash(state.first));
      const delta = payoutDelta(previousPayout, state.first);
      previousPayout = state.first;
      if (delta) {
        clearTimeout(hideDelta);
        change.hidden = false;
        change.classList.toggle('pos', delta.startsWith('↑'));
        change.classList.toggle('neg', delta.startsWith('↓'));
        write(change, delta);
        hideDelta = setTimeout(() => {
          hideDelta = undefined;
          change.hidden = true;
        }, 1100);
      }

      write(podium.heading, state.podium ? 'Podium' : 'Solo run');
      solo.hidden = !!state.podium;
      places.hidden = !state.podium;
      if (state.podium) {
        write(second, state.podium.second);
        write(third, state.podium.third);
      }
    };
  }

  const start = button('', next, 'solo-start');
  start.append(el('span', '', 'Start'), el('span', '', 'Race ↗'));
  start.setAttribute('aria-label', 'Start Race');
  start.autofocus = true;
  bar.append(start);

  let initialized = false;
  const update = (state: ReturnType<typeof timingDisplay>) => {
    const changed: HTMLElement[] = [];
    const write = (node: HTMLElement, text: string) => {
      if (node.textContent === text) return;
      node.textContent = text;
      if (initialized && !node.hidden) changed.push(node);
    };
    updateDistance?.(state, write);
    updateRisk?.(state, write);
    if (changed.length) {
      for (const node of changed) node.classList.remove('solo-pulse');
      // Restart the pulse on repeated input with a single layout read.
      void bar.offsetWidth;
      for (const node of changed) node.classList.add('solo-pulse');
    }
    initialized = true;
  };
  return { bar, start, update, dispose };
}

function deltaBadge() {
  const badge = el('span', 'solo-opt-delta');
  return {
    badge,
    sync(delta: number) {
      badge.hidden = delta === 0;
      badge.classList.toggle('pos', delta > 0);
      badge.classList.toggle('neg', delta < 0);
      badge.textContent = signedPercent(delta);
    },
  };
}

function horizon(
  presets: readonly LookPresetId[],
  initial: LookPresetId,
  change: (value: LookPresetId) => void,
  showRisk: boolean,
) {
  const delta = deltaBadge();
  const strip = el('span', 'solo-horizon-strip');
  strip.setAttribute('aria-hidden', 'true');
  const marker = el('span', 'solo-horizon-marker');
  const row = option('Time of Day', presets, initial, value => {
    sync(value);
    change(value);
  }, value => LOOK_LABELS[value]);
  row.classList.add('solo-horizon');
  row.querySelector('b')?.append(delta.badge);
  strip.style.setProperty('--stops', String(presets.length));
  let current = initial;
  const stops = presets.map(preset => {
    const stop = el('span', 'solo-horizon-stop');
    stop.tabIndex = -1;
    stop.title = LOOK_LABELS[preset];
    const ns = 'http://www.w3.org/2000/svg';
    const glyph = document.createElementNS(ns, 'svg');
    glyph.setAttribute('viewBox', '0 0 38 22');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', HORIZON_GLYPHS[preset]);
    glyph.append(path);
    stop.append(glyph);
    stop.onmousedown = e => e.preventDefault();
    stop.onclick = e => {
      e.stopPropagation();
      row.focus();
      if (preset !== current) row.select(preset);
    };
    return stop;
  });
  strip.append(...stops, marker);
  row.append(strip);

  function sync(value: LookPresetId) {
    current = value;
    const index = Math.max(0, presets.indexOf(value));
    strip.style.setProperty('--stop', String(index));
    for (const [i, stop] of stops.entries()) stop.classList.toggle('active', i === index);
    const risk = showRisk ? riskDeltaForOption('look', value) : 0;
    delta.sync(risk);
    row.setAttribute('aria-label', `Time of Day: ${LOOK_LABELS[value]}${risk ? `, ${signedPercent(risk)} risk` : ''}`);
  }
  sync(initial);
  return row;
}

function options(mode: Mode, next: () => void) {
  let cleanupTiming = () => {};
  const scr = screen('solo-options', '', (body, ctx) => {
    const route = getTrackDef(ctx.trackId);
    const map = layout(route);
    const leadLoadout = ctx.players[0].loadout;
    const resolved = resolveLoadout(leadLoadout);
    const available = mode.options.filter(o => !o.available || o.available(route));
    const defaults = { ...mode.defaultsFor(route) };
    const hasDifficulty = available.some(o => o.key === 'difficulty');
    if (hasDifficulty) defaults.difficulty = ctx.settings.defaultDifficulty;
    const selected = () => {
      const merged = { ...defaults, ...ctx.options };
      for (const o of mode.options) {
        if (!available.includes(o)) Object.assign(merged, { [o.key]: defaults[o.key] });
      }
      return merged;
    };
    ctx.preview(leadLoadout, 'home');
    const lookValue = selected().look;
    if (typeof lookValue === 'string' && LOOK_PRESET_IDS.includes(lookValue as LookPresetId)) {
      ctx.setLook?.(lookValue as LookPresetId);
    } else if (route.defaultLook) {
      ctx.setLook?.(route.defaultLook);
    }

    const hasLaps = available.some(o => o.key === 'laps');
    const showDistance = hasLaps;
    const showRisk = mode.showRiskCard !== false && hasLaps;
    const timing = timingBar(showDistance, showRisk, () => {
      if (hasDifficulty && ctx.options.difficulty === undefined) {
        ctx.options = { ...ctx.options, difficulty: defaults.difficulty };
      }
      next();
    });
    cleanupTiming = timing.dispose;
    const refresh = () => {
      if (!showDistance) return;
      const opts = selected();
      if (typeof opts.laps !== 'number') return;
      const normalized: Options = {
        laps: opts.laps,
        difficulty: opts.difficulty === 'easy' || opts.difficulty === 'hard' ? opts.difficulty : 'normal',
        rivals: typeof opts.rivals === 'number' ? opts.rivals : 0,
        look: typeof opts.look === 'string' && LOOK_PRESET_IDS.includes(opts.look as LookPresetId)
          ? (opts.look as LookPresetId)
          : (route.defaultLook ?? 'night'),
      };
      timing.update(timingDisplay(normalized, map.length, resolved.stats.maxSpeed));
    };
    const help = el('p', 'option-help', OPTION_HELP.start);
    const controls = el('section', 'solo-conditions');
    const rows = el('div', 'solo-condition-rows');
    controls.append(el('h2', '', 'Race Conditions'), rows);

    for (const o of mode.options) {
      if (o.key === 'look') continue;
      const values: readonly unknown[] = o.values;
      const fallback = defaults[o.key];
      const choices = values.includes(fallback) ? values : [...values, fallback];
      const rawInitial = ctx.options[o.key];
      const initial = rawInitial !== undefined && choices.includes(rawInitial) ? rawInitial : fallback;
      const delta = deltaBadge();
      const key = o.key;
      const syncBadge = (value: unknown) => {
        if (showRisk && (key === 'difficulty' || key === 'rivals')) {
          delta.sync(riskDeltaForOption(key, value as RaceDifficulty | number));
        }
      };
      const format = o.format ? (v: string | number | boolean) => o.format!(v) : undefined;
      const row = option(o.name, choices as readonly (string | number | boolean)[], initial as string | number | boolean, value => {
        ctx.options = { ...ctx.options, [key]: value };
        syncBadge(value);
        ctx.playUiSfx?.('step', choices.length > 1 ? choices.indexOf(value) / (choices.length - 1) : 0.5);
        refresh();
      }, format);
      row.onfocus = () => { help.textContent = o.help ?? OPTION_HELP[key] ?? ''; };
      if (!available.includes(o)) {
        row.disabled = true;
        row.querySelector('strong')!.textContent = 'Unavailable';
      } else if (showRisk && (key === 'difficulty' || key === 'rivals')) {
        row.querySelector('strong')?.append(delta.badge);
        syncBadge(initial);
      }
      rows.append(row);
    }
    const look = available.find(o => o.key === 'look');
    if (look) {
      const defaultLook = typeof defaults.look === 'string' && LOOK_PRESET_IDS.includes(defaults.look as LookPresetId)
        ? (defaults.look as LookPresetId)
        : (route.defaultLook ?? 'night');
      const choices = LOOK_PRESET_IDS.filter(preset => look.values.includes(preset) || preset === defaultLook);
      const currentLook = selected().look;
      const initialLook = typeof currentLook === 'string' && LOOK_PRESET_IDS.includes(currentLook as LookPresetId)
        ? (currentLook as LookPresetId)
        : defaultLook;
      const row = horizon(choices, initialLook, value => {
        ctx.options = { ...ctx.options, look: value };
        ctx.setLook?.(value);
        ctx.playUiSfx?.('step', choices.length > 1 ? choices.indexOf(value) / (choices.length - 1) : 0.5);
        refresh();
      }, showRisk);
      row.onfocus = () => { help.textContent = look.help ?? OPTION_HELP.look; };
      controls.append(row);
    }
    controls.append(help);
    timing.start.onfocus = () => { help.textContent = OPTION_HELP.start; };
    refresh();
    body.append(eventHeader(route, map.km, ctx, resolved), controls, timing.bar);
  }, undefined, { hints: [{ key: '←/→', pad: 'D-Pad', text: 'Adjust' }] });
  const baseUnmount = scr.unmount;
  scr.unmount = () => {
    cleanupTiming();
    cleanupTiming = () => {};
    baseUnmount();
  };
  return scr;
}

function begin(ctx: Context, mode: Mode) {
  if (ctx.mode.id !== mode.id) ctx.options = {};
  ctx.mode = mode;
  const steps: (() => Screen)[] = [];
  const advance = (i: number) => {
    if (steps[i]) return ctx.nav.push(steps[i]());
    const opts = { ...ctx.options };
    for (const o of mode.options) {
      if (o.available && !o.available(getTrackDef(ctx.trackId))) delete opts[o.key];
    }
    ctx.start(mode.toRaceSetup({ trackId: ctx.trackId, players: ctx.players, options: opts }));
  };
  for (const step of mode.steps) {
    const players = step === 'car' ? ctx.players : [ctx.players[0]];
    for (const player of players) {
      const next = () => advance(index + 1);
      const index = steps.length;
      steps.push(step === 'track' ? () => track(next)
        : step === 'car' ? () => picker(player, next, mode)
          : () => options(mode, next));
    }
  }
  advance(0);
}

export function setup(ctx: Context) {
  if (MODES.length === 1 && isUnlocked('mode', MODES[0].id, ctx.garage, ctx.freeAll)) return begin(ctx, MODES[0]);
  ctx.nav.push(screen('board', 'Select mode', body => {
    body.append(grid(...MODES.map(m => {
      const b = content('mode', m.id, button('', () => begin(ctx, m)), ctx);
      b.append(el('strong', '', m.name), el('small', '', m.description));
      return b;
    })));
  }));
}
