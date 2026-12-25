// Bay 07 Workshop customization panel: Paint, Wheels, Body, and Tune tabs, swatches, tier strips,
// and shared garage telemetry / build summary helpers.
import { garageCueForSlot } from '../audio/garageSfx';
import {
  BODY_KITS, CALIPERS, CUSTOM_SLOTS, DRIFT_TIERS, ENGINE_TIERS, HEADLIGHTS,
  LIVERIES, LIVERY_ACCENTS, PAINT_FINISHES, PAINTS, RIM_FINISHES, STANCES,
  TURBO_TIERS, TYRE_TIERS, TYRE_WALLS, UNDERGLOWS, WHEELS, WINGS,
  type LiveryPattern, type resolveLoadout,
} from '../car/customization';
import type { CarStats } from '../car/carStats';
import type { GarageFocus } from '../car/showroom';
import { HUD } from '../game/raceConfig';
import { convertSpeed } from '../game/systems/raceHud';
import { unlockLabel } from '../meta/access';
import { formatCash, itemPrice } from '../meta/economy';
import { isCarOwned, isSlotOwned, loadoutFor, slotContentKind } from '../meta/garage';
import { carProfileSvg } from './circuit';
import type { Context } from './stack';
import { button, el, option } from './widgets';

const ACCENT_LIVERIES = new Set<LiveryPattern>([
  'stripes', 'kanjo', 'skyline-twin', 'heat-split', 'cyber-circuit',
  'midnight-sweep', 'akiba-drift', 'two-tone',
]);

/** Whether a livery pattern actually renders the Vinyl Color (`liveryAccent`) slot. */
export function liveryUsesAccent(pattern: LiveryPattern): boolean {
  return ACCENT_LIVERIES.has(pattern);
}

/** Real equilibrium top speed, boosted cap, and full-tank nitro duration for Garage telemetry. */
export function garageTelemetry(stats: CarStats, speedUnit: 'kmh' | 'mph' = HUD.speedUnit) {
  const a = stats.accel / (stats.maxSpeed * stats.maxSpeed);
  const b = stats.drag;
  const topMs = (-b + Math.sqrt(b * b + 4 * a * stats.accel)) / (2 * a);
  const boostMs = stats.maxSpeed * stats.speedMult;
  const unit = speedUnit === 'mph' ? 'mph' : 'km/h';
  const topVal = Math.round(convertSpeed(topMs, speedUnit));
  const boostVal = Math.round(convertSpeed(boostMs, speedUnit));
  const boostSec = (1 / Math.max(0.05, stats.drainRate)).toFixed(1);
  return {
    topSpeed: `${topVal} ${unit}`,
    boostSpeed: `${boostVal} ${unit}`,
    boostSec: `${boostSec}s`,
  };
}

function formatCompactPrice(price: number): string {
  if (price >= 1000) {
    const k = price / 1000;
    return `$${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return formatCash(price);
}

export function garageBuildSummary(slots: Record<string, string>): string {
  const tierNames = ['Stock', 'Street', 'Pro', 'Radical'] as const;
  const tierMap: Record<string, number> = { stock: 0, street: 1, pro: 2, radical: 3 };
  let maxTier = 0;
  let tunedCount = 0;
  for (const key of ['engine', 'turbo', 'tyres', 'drift']) {
    const suffix = slots[key]?.split(':')[1] ?? 'stock';
    const level = tierMap[suffix] ?? 0;
    if (level > 0) tunedCount++;
    if (level > maxTier) maxTier = level;
  }
  const tags: string[] = [];
  if (tunedCount > 0) tags.push(tunedCount === 4 ? `${tierNames[maxTier]} Tune` : `${tierNames[maxTier]} (${tunedCount}/4)`);
  const kit = BODY_KITS.find(k => k.id === slots.bodyKit);
  if (kit && kit.style !== 'stock') tags.push(kit.name);
  const wing = WINGS.find(w => w.id === slots.wing);
  if (wing && wing.style !== 'stock') tags.push(wing.name);
  const livery = LIVERIES.find(l => l.id === slots.livery);
  if (livery && livery.pattern !== 'clean') tags.push(livery.name);
  return tags.length > 0 ? tags.join(' · ') : 'Stock build';
}

export type ModTab = 'paint' | 'wheels' | 'body' | 'tune';

export const MOD_TABS: readonly { id: ModTab; label: string }[] = [
  { id: 'paint', label: 'Paint' },
  { id: 'wheels', label: 'Wheels' },
  { id: 'body', label: 'Body' },
  { id: 'tune', label: 'Tune' },
];

interface SwatchSpec {
  id: string;
  name: string;
  color?: number | null;
  lipColor?: number;
  off?: boolean;
  auto?: boolean;
  glow?: boolean;
}

export interface WorkshopHost {
  ctx: Context;
  getPreviewCarId(): string;
  getPreviewSlots(): Record<string, string>;
  getActiveTab(): ModTab;
  setActiveTab(tab: ModTab): void;
  onChange(): void;
}

export interface WorkshopController {
  readonly modTabs: HTMLElement;
  readonly modPanel: HTMLElement;
  renderTab(): void;
  syncControls(carId: string, resolved: ReturnType<typeof resolveLoadout>): void;
  focusFirst(): void;
  refocus(): void;
}

/** Builds and manages the Bay 07 customization tabs, option rows, swatches, and tune tier strips. */
export function createWorkshopController(host: WorkshopHost): WorkshopController {
  const { ctx } = host;
  const paints = CUSTOM_SLOTS.paint.options.map(o => PAINTS.find(p => p.id === o.id)!);
  const modTabs = el('nav', 'mod-tabs');
  const modPanel = el('div', 'mod-panel');

  const focusForKey = (key: string): GarageFocus =>
    key === 'headlights' ? 'headlights'
    : key === 'underglow' ? 'underglow'
    : key === 'wing' ? 'body'
    : key === 'bodyKit' ? 'overview'
    : key === 'tyreWall' ? 'wheels'
    : key === 'finish' || key === 'liveryAccent' || key === 'livery' ? 'paint'
    : host.getActiveTab();

  const tabButtons = new Map<ModTab, HTMLButtonElement>();
  for (const tab of MOD_TABS) {
    const b = button(tab.label, () => {
      host.setActiveTab(tab.id);
      ctx.setFocus?.(tab.id);
      renderTab();
      host.onChange();
    });
    tabButtons.set(tab.id, b);
    modTabs.append(b);
  }

  let activeRows: { row: HTMLButtonElement; key: string }[] = [];
  let lastKey = '';
  let swatches: HTMLElement | null = null;
  let miniStrips: { key: string; box: HTMLElement; items: SwatchSpec[] }[] = [];
  let tierStrips: { key: string; box: HTMLElement; options: readonly { id: string; name: string }[] }[] = [];
  let accentRowEl: HTMLButtonElement | null = null;
  let accentStripEl: HTMLElement | null = null;
  let accentHintEl: HTMLElement | null = null;

  const focusFirst = () => (activeRows[0]?.row ?? tabButtons.get(host.getActiveTab()))?.focus();
  const refocus = () => (activeRows.find(r => r.key === lastKey)?.row
    ?? activeRows[0]?.row ?? tabButtons.get(host.getActiveTab()))?.focus();

  function slotRow(name: string, key: string, listOpts: readonly { id: string; name: string }[]) {
    const previewCarId = host.getPreviewCarId();
    const previewSlots = host.getPreviewSlots();
    const current = previewSlots[key] ?? CUSTOM_SLOTS[key].default;
    const row = option(name, listOpts.map(o => o.id), current, id => {
      const carId = host.getPreviewCarId();
      host.getPreviewSlots()[key] = id;
      lastKey = key;
      ctx.playGarageSfx?.(garageCueForSlot(key));
      ctx.setFocus?.(focusForKey(key));
      if (isCarOwned(ctx.garage, carId, ctx.freeAll)
        && isSlotOwned(ctx.garage, carId, key, id, ctx.freeAll)) {
        loadoutFor(ctx.garage, carId).slots[key] = id;
        ctx.saveGarage();
      }
      host.onChange();
    }, id => {
      const carId = host.getPreviewCarId();
      const baseName = listOpts.find(o => o.id === id)?.name ?? listOpts[0].name;
      const owned = isSlotOwned(ctx.garage, carId, key, id, ctx.freeAll);
      return owned ? baseName : `${baseName} · ${unlockLabel(slotContentKind(key), id)}`;
    });
    if (host.getActiveTab() === 'body') {
      const tech = el('span', 'body-print');
      const point = { bodyKit: [44, 26], wing: [92, 13], headlights: [9, 19], underglow: [50, 28] }[key];
      tech.innerHTML = carProfileSvg(previewCarId, '#739db7').replace('</svg>',
        `<circle cx="${point?.[0]}" cy="${point?.[1]}" r="5" fill="#ff4f29" stroke="white"/></svg>`);
      row.querySelector('b')?.prepend(tech);
    }
    row.onfocus = () => ctx.setFocus?.(focusForKey(key));
    activeRows.push({ row, key });
    return row;
  }

  function miniSwatchStrip(
    key: string,
    row: ReturnType<typeof option<string>>,
    items: SwatchSpec[],
  ) {
    const box = el('div', 'mini-swatches');
    const previewCarId = host.getPreviewCarId();
    const current = host.getPreviewSlots()[key] ?? CUSTOM_SLOTS[key].default;
    for (const item of items) {
      const owned = isSlotOwned(ctx.garage, previewCarId, key, item.id, ctx.freeAll);
      const price = itemPrice(key, item.id);
      const b = button('', () => {
        row.focus();
        row.select(item.id);
      });
      b.dataset.id = item.id;
      b.tabIndex = -1;
      b.title = item.name + (owned ? '' : ` · ${formatCash(price)}`);
      b.setAttribute('aria-label', b.title);
      if (item.off) {
        b.classList.add('swatch-off');
      } else if (item.auto || item.color === undefined || item.color === null) {
        b.classList.add('swatch-auto');
      } else {
        b.style.backgroundColor = '#' + item.color.toString(16).padStart(6, '0');
        if (item.glow) b.classList.add('swatch-glow');
      }
      if (item.lipColor !== undefined) {
        b.style.setProperty('--lip', '#' + item.lipColor.toString(16).padStart(6, '0'));
        b.classList.add('swatch-lip');
      }
      b.classList.toggle('chosen', item.id === current);
      b.classList.toggle('unowned', !owned);
      box.append(b);
    }
    miniStrips.push({ key, box, items });
    return box;
  }

  function tierStrip(
    key: string,
    row: ReturnType<typeof option<string>>,
    options: readonly { id: string; name: string }[],
  ) {
    const box = el('div', 'tier-strip');
    const previewCarId = host.getPreviewCarId();
    const current = host.getPreviewSlots()[key] ?? CUSTOM_SLOTS[key].default;
    for (const opt of options) {
      const owned = isSlotOwned(ctx.garage, previewCarId, key, opt.id, ctx.freeAll);
      const price = itemPrice(key, opt.id);
      const b = button('', () => {
        row.focus();
        row.select(opt.id);
      });
      b.dataset.id = opt.id;
      b.tabIndex = -1;
      b.append(
        el('span', '', opt.name),
        el('small', '', owned ? (price === 0 ? 'Base' : '✓') : formatCompactPrice(price)),
      );
      b.classList.toggle('chosen', opt.id === current);
      b.classList.toggle('owned', owned);
      b.classList.toggle('unowned', !owned);
      b.classList.toggle('cant-afford', !owned && price > ctx.garage.cash);
      box.append(b);
    }
    tierStrips.push({ key, box, options });
    return box;
  }

  function renderTab() {
    const activeTab = host.getActiveTab();
    const previewCarId = host.getPreviewCarId();
    const previewSlots = host.getPreviewSlots();
    for (const [id, b] of tabButtons) b.classList.toggle('active', id === activeTab);
    modPanel.dataset.section = activeTab;
    swatches = null;
    miniStrips = [];
    tierStrips = [];
    accentRowEl = null;
    accentStripEl = null;
    accentHintEl = null;
    activeRows = [];
    if (activeTab === 'paint') {
      const currentPaint = previewSlots.paint ?? CUSTOM_SLOTS.paint.default;
      const paintRow = option('Paint', paints.map(p => p.id), currentPaint, id => {
        const carId = host.getPreviewCarId();
        host.getPreviewSlots().paint = id;
        lastKey = 'paint';
        ctx.playGarageSfx?.('paint');
        ctx.setFocus?.('paint');
        if (isCarOwned(ctx.garage, carId, ctx.freeAll)
          && isSlotOwned(ctx.garage, carId, 'paint', id, ctx.freeAll)) {
          loadoutFor(ctx.garage, carId).slots.paint = id;
          ctx.saveGarage();
        }
        host.onChange();
      }, id => {
        const carId = host.getPreviewCarId();
        const p = paints.find(x => x.id === id) ?? paints[0];
        const owned = isSlotOwned(ctx.garage, carId, 'paint', id, ctx.freeAll);
        const tag = owned ? '' : ` · ${unlockLabel('paint', id)}`;
        const finOverride = PAINT_FINISHES.find(f => f.id === host.getPreviewSlots().finish)?.finish;
        return `${p.name} · ${finOverride ?? p.spec.finish}${tag}`;
      });
      paintRow.onfocus = () => ctx.setFocus?.('paint');
      activeRows.push({ row: paintRow, key: 'paint' });
      const swatchBox = el('div', 'swatches');
      for (const p of paints) {
        const owned = isSlotOwned(ctx.garage, previewCarId, 'paint', p.id, ctx.freeAll);
        const tag = owned ? '' : unlockLabel('paint', p.id);
        const b = button('', () => {
          paintRow.focus();
          paintRow.select(p.id);
        });
        b.title = p.name + ' / ' + p.spec.finish + (tag ? ' · ' + tag : '');
        b.setAttribute('aria-label', b.title);
        b.className = p.spec.finish;
        if (!owned) b.classList.add('unowned');
        b.style.backgroundColor = '#' + p.spec.base.toString(16).padStart(6, '0');
        if (p.spec.flop !== undefined) {
          b.style.setProperty('--flop', '#' + p.spec.flop.toString(16).padStart(6, '0'));
        }
        b.classList.toggle('chosen', p.id === currentPaint);
        b.tabIndex = -1;
        if (tag) b.append(el('small', 'price', tag));
        swatchBox.append(b);
      }
      swatches = swatchBox;
      const accentRow = slotRow('Vinyl Color', 'liveryAccent', LIVERY_ACCENTS);
      const accentStrip = miniSwatchStrip('liveryAccent', accentRow, LIVERY_ACCENTS.map(a => ({
        id: a.id, name: a.name, color: a.color, auto: a.color === undefined,
      })));
      const accentHint = el('small', 'slot-hint', 'Pick a tuner livery above to tint vinyl');
      accentRowEl = accentRow;
      accentStripEl = accentStrip;
      accentHintEl = accentHint;
      modPanel.replaceChildren(
        paintRow,
        swatchBox,
        slotRow('Finish', 'finish', PAINT_FINISHES),
        slotRow('Livery', 'livery', LIVERIES),
        accentRow,
        accentStrip,
        accentHint,
      );
    } else if (activeTab === 'wheels') {
      const rimFinishRow = slotRow('Rim Finish', 'rimFinish', RIM_FINISHES);
      const caliperRow = slotRow('Calipers', 'caliper', CALIPERS);
      modPanel.replaceChildren(
        slotRow('Rim Style', 'wheels', WHEELS),
        rimFinishRow,
        miniSwatchStrip('rimFinish', rimFinishRow, RIM_FINISHES.map(r => ({
          id: r.id, name: r.name, color: r.color, lipColor: r.lipColor, auto: r.color === undefined,
        }))),
        slotRow('Tyre Wall', 'tyreWall', TYRE_WALLS),
        caliperRow,
        miniSwatchStrip('caliper', caliperRow, CALIPERS.map(c => ({
          id: c.id, name: c.name, color: c.color, auto: c.color === undefined,
        }))),
        slotRow('Stance', 'stance', STANCES),
      );
    } else if (activeTab === 'body') {
      const headRow = slotRow('Headlights', 'headlights', HEADLIGHTS);
      const glowRow = slotRow('Underglow', 'underglow', UNDERGLOWS);
      modPanel.replaceChildren(
        slotRow('Body Kit', 'bodyKit', BODY_KITS),
        slotRow('Rear Wing', 'wing', WINGS),
        headRow,
        miniSwatchStrip('headlights', headRow, HEADLIGHTS.map(h => ({
          id: h.id, name: h.name, color: h.color, glow: true,
        }))),
        glowRow,
        miniSwatchStrip('underglow', glowRow, UNDERGLOWS.map(u => ({
          id: u.id, name: u.name, color: u.color, off: u.id === 'glow:off', auto: u.color === null, glow: u.color !== null && u.id !== 'glow:off',
        }))),
      );
    } else {
      const engRow = slotRow('Engine', 'engine', ENGINE_TIERS);
      const trbRow = slotRow('Turbo', 'turbo', TURBO_TIERS);
      const tyrRow = slotRow('Tyres', 'tyres', TYRE_TIERS);
      const drfRow = slotRow('Drift Kit', 'drift', DRIFT_TIERS);
      modPanel.replaceChildren(
        engRow, tierStrip('engine', engRow, ENGINE_TIERS),
        trbRow, tierStrip('turbo', trbRow, TURBO_TIERS),
        tyrRow, tierStrip('tyres', tyrRow, TYRE_TIERS),
        drfRow, tierStrip('drift', drfRow, DRIFT_TIERS),
      );
    }
  }

  function syncControls(carId: string, resolved: ReturnType<typeof resolveLoadout>) {
    if (swatches) {
      paints.forEach((p, i) => swatches!.children[i]?.classList.toggle('chosen', p.id === resolved.slots.paint));
    }
    for (const { key, box, items } of miniStrips) {
      const val = resolved.slots[key];
      items.forEach((item, i) => {
        const btn = box.children[i];
        if (!btn) return;
        const owned = isSlotOwned(ctx.garage, carId, key, item.id, ctx.freeAll);
        btn.classList.toggle('chosen', item.id === val);
        btn.classList.toggle('unowned', !owned);
        btn.classList.toggle('cant-afford', !owned && itemPrice(key, item.id) > ctx.garage.cash);
      });
    }
    for (const { key, box, options } of tierStrips) {
      const val = resolved.slots[key];
      options.forEach((opt, i) => {
        const btn = box.children[i];
        if (!btn) return;
        const owned = isSlotOwned(ctx.garage, carId, key, opt.id, ctx.freeAll);
        const price = itemPrice(key, opt.id);
        btn.classList.toggle('chosen', opt.id === val);
        btn.classList.toggle('owned', owned);
        btn.classList.toggle('unowned', !owned);
        btn.classList.toggle('cant-afford', !owned && price > ctx.garage.cash);
        const tag = btn.querySelector('small');
        if (tag) tag.textContent = owned ? (price === 0 ? 'Base' : '✓') : formatCompactPrice(price);
      });
    }
    if (accentRowEl && accentStripEl && accentHintEl) {
      const active = liveryUsesAccent(resolved.mods.livery);
      accentRowEl.classList.toggle('inactive-slot', !active);
      accentStripEl.classList.toggle('inactive-slot', !active);
      accentHintEl.hidden = active;
    }
    for (const { row, key } of activeRows) {
      const val = resolved.slots[key];
      const owned = isSlotOwned(ctx.garage, carId, key, val, ctx.freeAll);
      const price = itemPrice(key, val);
      if (key === 'wheels') {
        const rim = row.querySelector('.rim-print') ?? el('span', 'rim-print');
        const count = [5, 6, 4, 16, 10, 3][WHEELS.findIndex(w => w.id === val)] ?? 5;
        const spokes = Array.from({ length: count }, (_, i) =>
          `<path transform="rotate(${i * 360 / count})" d="M-2 0L${count === 16 ? 3 : -3} -18H${count === 3 ? 14 : 2}L2 0Z"/>`);
        rim.innerHTML = `<svg viewBox="-24 -24 48 48" aria-hidden="true" fill="currentColor">
          <circle r="20" stroke="currentColor" stroke-width="${count === 4 ? 6 : 2}" fill="#12172a"/>
          ${spokes.join('')}<circle r="5"/><circle r="2" fill="#12172a"/></svg>`;
        row.querySelector('b')?.prepend(rim);
      }
      row.classList.toggle('unowned', !owned);
      row.classList.toggle('cant-afford', !owned && price > ctx.garage.cash);
    }
  }

  return { modTabs, modPanel, renderTab, syncControls, focusFirst, refocus };
}
