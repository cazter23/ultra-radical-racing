import { panorama } from '../courseArt';
import { carRatings, getCar } from '../../car/cars';
import { CUSTOM_SLOTS, PAINTS, resolveLoadout, type CarLoadout } from '../../car/customization';
import { classesFor } from '../../meta/catalog';
import type { LookPresetId } from '../../render/lookPresets';
import { getTrackDef } from '../../tracks/registry';
import { layout } from '../circuit';
import { el } from '../widgets';

export const LOOK_LABELS: Record<LookPresetId, string> = {
  daylight: 'Daylight',
  goldenHour: 'Golden Hour',
  dusk: 'Dusk',
  night: 'Night',
};

/** Returns a CSS hex color for a paint ID, falling back to slate grey. */
export function paintHex(paintId: string): string {
  const p = PAINTS.find((item) => item.id === paintId);
  return p ? '#' + p.spec.base.toString(16).padStart(6, '0') : '#8899aa';
}

/** Inserts a color swatch dot before the value inside an `option()` button and returns an updater. */
export function attachPaintSwatch(optEl: HTMLButtonElement, paintId: string): (nextPaintId: string) => void {
  const dot = el('i', 'mp-paint-dot');
  dot.setAttribute('aria-hidden', 'true');
  const strong = optEl.querySelector('strong');
  if (strong) {
    strong.prepend(dot);
  } else {
    optEl.append(dot);
  }
  const update = (nextId: string) => {
    dot.style.backgroundColor = paintHex(nextId);
  };
  update(paintId);
  return update;
}

const TUNE_KEYS = ['engine', 'turbo', 'tyres', 'drift'] as const;

/**
 * Applies multiplayer car balance rules to a loadout:
 * - `stockFairPlay = true`: keeps all visual cosmetics while equalizing performance tunes to stock.
 * - `stockFairPlay = false`: preserves the full Garage build including performance upgrades.
 */
export function applyFairPlayLoadout(loadout: CarLoadout, stockFairPlay: boolean): CarLoadout {
  const slots = { ...loadout.slots };
  if (stockFairPlay) {
    for (const key of TUNE_KEYS) slots[key] = CUSTOM_SLOTS[key].default;
  }
  return { carId: loadout.carId, slots };
}

export interface CarSpecSummary {
  className: string;
  tuned: boolean;
  tuneLabel: string;
  ratings: { speed: number; acceleration: number; handling: number; drift: number };
}

/** Pure summary of a car's class, tune status, and effective 1-10 ratings for MP pickers. */
export function carSpecSummary(loadout: CarLoadout, stockFairPlay: boolean): CarSpecSummary {
  const effective = applyFairPlayLoadout(loadout, stockFairPlay);
  const car = getCar(effective.carId);
  const resolved = resolveLoadout(effective);
  const className = classesFor().find((c) => c.id === car.class)?.name ?? car.class;
  const tuned = TUNE_KEYS.some((k) => resolved.slots[k] !== CUSTOM_SLOTS[k].default);
  const ratings = carRatings({ ...car, stats: resolved.stats });
  return {
    className,
    tuned,
    tuneLabel: stockFairPlay ? 'Stock' : (tuned ? 'Tuned' : 'Stock'),
    ratings,
  };
}

/** Returns indices of connected standard-mapping gamepads (safe in Node tests). */
export function connectedGamepadIndices(): number[] {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return [];
  const out: number[] = [];
  const pads = navigator.getGamepads() ?? [];
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    if (p?.connected && p.mapping === 'standard') out.push(p.index);
  }
  return out;
}

/** Compact inline SVG track outline + length/elevation/time-of-day badge for MP screens. */
export function createTrackPreview() {
  const root = el('div', 'mp-track-preview');
  const svgWrap = el('div', 'mp-track-svg');
  const meta = el('div', 'mp-track-meta');
  const title = el('strong', 'mp-track-name', '');
  const stats = el('small', 'mp-track-stats', '');
  const lookPill = el('span', 'mp-track-look', '');
  meta.append(title, stats, lookPill);
  const print = el('span', 'relay-course');
  root.append(print, svgWrap, meta);

  let lastKey = '';
  const update = (trackId: string, look: LookPresetId) => {
    const key = `${trackId}:${look}`;
    if (key === lastKey) return;
    lastKey = key;
    const def = getTrackDef(trackId);
    print.innerHTML = panorama(def, look);
    const data = layout(def);
    const high = Math.max(...data.heights);
    const low = Math.min(...data.heights);
    const elev = Math.round(high - low);
    title.textContent = def.name;
    stats.textContent = `${data.km} km${elev > 1 ? ` · ${elev} m elev` : ''}`;
    lookPill.textContent = LOOK_LABELS[look] ?? look;

    const branches = data.branches
      .map((d) => `<path d="${d}" stroke="#ffae51" stroke-width="6" fill="none" stroke-linejoin="round"/>`)
      .join('');
    const [sx, sy] = data.start;
    svgWrap.innerHTML = `<svg viewBox="0 0 300 300" aria-hidden="true">
      <path d="${data.path}" stroke="#02101e" stroke-width="14" fill="none" stroke-linejoin="round"/>
      ${branches}
      <path d="${data.path}" stroke="#00e5ff" stroke-width="7" fill="none" stroke-linejoin="round"/>
      <circle cx="${sx}" cy="${sy}" r="10" fill="#ff246a" stroke="#f2f6fc" stroke-width="3"/>
    </svg>`;
  };

  return { root, update };
}

/** Compact class badge + 4-stat bar readout for MP player rows. */
export function createCarMiniStats() {
  const root = el('div', 'mp-mini-stats');
  const tag = el('span', 'mp-class-tag', '');
  const metrics = el('div', 'mp-stat-chips');
  const statPairs: [string, HTMLElement][] = [
    ['SPD', el('b', '', '0')],
    ['ACC', el('b', '', '0')],
    ['HND', el('b', '', '0')],
    ['DRF', el('b', '', '0')],
  ];
  for (const [label, valEl] of statPairs) {
    const chip = el('span', 'mp-stat-chip');
    chip.append(el('i', '', label), valEl);
    metrics.append(chip);
  }
  root.append(tag, metrics);

  const update = (loadout: CarLoadout, stockFairPlay: boolean) => {
    const s = carSpecSummary(loadout, stockFairPlay);
    tag.textContent = `${s.className} · ${s.tuneLabel}`;
    tag.classList.toggle('tuned', s.tuned);
    statPairs[0][1].textContent = String(s.ratings.speed);
    statPairs[1][1].textContent = String(s.ratings.acceleration);
    statPairs[2][1].textContent = String(s.ratings.handling);
    statPairs[3][1].textContent = String(s.ratings.drift);
  };

  return { root, update };
}
