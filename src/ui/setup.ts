import { cut } from './courseArt';
import { garageCueForSlot } from '../audio/garageSfx';
import { carRatings, getCar } from '../car/cars';
import {
  BODY_KITS, CALIPERS, CUSTOM_SLOTS, DRIFT_TIERS, ENGINE_TIERS, HEADLIGHTS,
  LIVERIES, LIVERY_ACCENTS, PAINT_FINISHES, PAINTS, RIM_FINISHES, STANCES,
  TURBO_TIERS, TYRE_TIERS, TYRE_WALLS, UNDERGLOWS, WHEELS, WINGS,
  resolveLoadout, type CarLoadout, type LiveryPattern,
} from '../car/customization';
import type { CarStats } from '../car/carStats';
import { HUD } from '../game/raceConfig';
import { convertSpeed, formatTime } from '../game/systems/raceHud';
import { isUnlocked, unlockLabel, unlockRequirement } from '../meta/access';
import { carsFor, classesFor, MODES, type Mode, type Options } from '../meta/catalog';
import {
  carPrice,
  computeRisk,
  estimatePodiumPurses,
  estimateRaceDurationSec,
  formatCash,
  formatDurationApprox,
  itemPrice,
  riskDeltaForOption,
} from '../meta/economy';
import { buyCar, buyParts, isCarOwned, isSlotOwned, loadoutFor, slotContentKind } from '../meta/garage';
import type { LookPresetId } from '../render/lookPresets';
import type { GarageFocus } from '../car/showroom';
import { getTrackDef, TRACKS } from '../tracks/registry';
import { atlas } from './atlas';
import { layout, MARQUES, carProfileSvg } from './circuit';
import type { Context, Player, Screen } from './stack';
import { bars, button, content, el, grid, list, option, roll, screen, tabs } from './widgets';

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

type ModTab = 'paint' | 'wheels' | 'body' | 'tune';
type PickerView = 'browse' | 'customize';
const MOD_TABS: readonly { id: ModTab; label: string }[] = [
  { id: 'paint', label: 'Paint' },
  { id: 'wheels', label: 'Wheels' },
  { id: 'body', label: 'Body' },
  { id: 'tune', label: 'Tune' },
];

function imprint(id: string, index: number, count: number) {
  const line = el('div', 'imprint');
  const make = MARQUES[id];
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
  return screen('destination', 'Circuit select', (body, ctx) => {
    atlas(body, TRACKS.filter(t => t.selectable || ctx.dev), ctx, next);
  });
}

export function picker(player: Player, done: () => void, mode?: Mode) {
  const classes = classesFor(...(mode ? [mode] : []));
  let group = classes.find(c => c.id === getCar(player.loadout.carId).class) ?? classes[0];
  let activeTab: ModTab = 'paint';
  let view: PickerView = 'browse';
  let exitCustomize = () => false;
  let cleanupLookKey = () => {};
  return screen('picker', mode ? 'Select car' : 'Garage', (body, ctx) => {
    view = 'browse';
    body.dataset.view = view;
    const cards = grid();
    const byline = el('div', 'byline');
    byline.setAttribute('aria-live', 'polite');
    const specs = el('section', 'specs');
    const confirm = button(mode ? 'Continue' : 'Done', () => finish(), 'primary');
    const paints = CUSTOM_SLOTS.paint.options.map(o => PAINTS.find(p => p.id === o.id)!);

    let previewCarId = player.loadout.carId;
    let previewSlots = { ...loadoutFor(ctx.garage, previewCarId).slots };
    const previewLoadout = (): CarLoadout => ({ carId: previewCarId, slots: previewSlots });

    const finish = () => {
      cleanupLookKey();
      player.loadout = loadoutFor(ctx.garage, ctx.garage.activeCarId);
      // Drop unbought previewed parts or cars from the showroom car behind the next screen.
      ctx.setFocus?.('overview');
      ctx.setLook?.('night');
      ctx.preview(player.loadout);
      done();
    };

    let studioLook: LookPresetId = 'night';
    const toggleStudioLook = () => {
      studioLook = studioLook === 'night' ? 'daylight' : 'night';
      lookToggle.replaceChildren(
        document.createTextNode(studioLook === 'night' ? 'Bay · Night ' : 'Bay · Day '),
        el('kbd', 'key', 'L'),
      );
      ctx.setLook?.(studioLook);
    };
    const lookToggle = button('', toggleStudioLook, 'studio-look-toggle');
    lookToggle.replaceChildren(document.createTextNode('Bay · Night '), el('kbd', 'key', 'L'));
    lookToggle.title = 'Toggle Bay Lighting (L)';
    lookToggle.tabIndex = -1;
    lookToggle.onmousedown = e => e.preventDefault();
    const onLookKey = (e: KeyboardEvent) => {
      if (!body.isConnected) { cleanupLookKey(); return; }
      if (e.code === 'KeyL' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggleStudioLook();
      }
    };
    cleanupLookKey();
    if (typeof window !== 'undefined') window.addEventListener('keydown', onLookKey);
    cleanupLookKey = () => { if (typeof window !== 'undefined') window.removeEventListener('keydown', onLookKey); };

    const cashPill = el('div', 'cash-pill');
    const cashValue = el('strong', '');
    cashPill.append(el('small', '', ctx.freeAll ? 'Free Play' : 'Cash'), cashValue);
    const updateCash = () => {
      cashValue.textContent = ctx.freeAll ? 'Unlocked' : formatCash(ctx.garage.cash);
    };
    updateCash();

    const modTabs = el('nav', 'mod-tabs');
    const modPanel = el('div', 'mod-panel');
    const buyBar = el('div', 'buy-bar');
    const workshopHead = el('div', 'workshop-head');
    const workshopTitle = el('div', 'workshop-title');
    const workshopCar = el('strong', '');
    const workshopMeta = el('small', '');
    workshopTitle.append(workshopCar, workshopMeta);
    const backToCarsBtn = button('← Change Car', () => setView('browse', 'card'), 'back-cars-btn');
    workshopHead.append(backToCarsBtn, workshopTitle);

    const browseActions = el('div', 'browse-actions');
    const buildBadge = el('div', 'build-summary');
    const customizeBtn = button('Customize & Tune', () => setView('customize', 'first'), 'customize-btn');
    browseActions.append(buildBadge, customizeBtn);

    let setView = (_next: PickerView, _focus?: 'first' | 'card') => {};
    const focusForKey = (key: string): GarageFocus =>
      key === 'headlights' ? 'headlights'
      : key === 'underglow' ? 'underglow'
      : key === 'wing' ? 'body'
      : key === 'bodyKit' ? 'overview'
      : key === 'tyreWall' ? 'wheels'
      : key === 'finish' || key === 'liveryAccent' || key === 'livery' ? 'paint'
      : activeTab;
    const tabButtons = new Map<ModTab, HTMLButtonElement>();
    for (const tab of MOD_TABS) {
      const b = button(tab.label, () => {
        activeTab = tab.id;
        ctx.setFocus?.(tab.id);
        renderTab();
        update();
      });
      tabButtons.set(tab.id, b);
      modTabs.append(b);
    }

    let activeRows: { row: HTMLButtonElement; key: string }[] = [];
    let lastKey = '';
    /** After the panel is rebuilt, focus the row last changed, else the first row, else the tab. */
    const refocus = () => (activeRows.find(r => r.key === lastKey)?.row
      ?? activeRows[0]?.row ?? tabButtons.get(activeTab))?.focus();
    function slotRow(name: string, key: string, listOpts: readonly { id: string; name: string }[]) {
      const current = previewSlots[key] ?? CUSTOM_SLOTS[key].default;
      const row = option(name, listOpts.map(o => o.id), current, id => {
        previewSlots[key] = id;
        lastKey = key;
        ctx.playGarageSfx?.(garageCueForSlot(key));
        ctx.setFocus?.(focusForKey(key));
        if (isCarOwned(ctx.garage, previewCarId, ctx.freeAll)
          && isSlotOwned(ctx.garage, previewCarId, key, id, ctx.freeAll)) {
          loadoutFor(ctx.garage, previewCarId).slots[key] = id;
          ctx.saveGarage();
        }
        update();
      }, id => {
        const baseName = listOpts.find(o => o.id === id)?.name ?? listOpts[0].name;
        const owned = isSlotOwned(ctx.garage, previewCarId, key, id, ctx.freeAll);
        return owned ? baseName : `${baseName} · ${unlockLabel(slotContentKind(key), id)}`;
      });
      if (activeTab === 'body') {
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

    let swatches: HTMLElement | null = null;
    interface SwatchSpec {
      id: string;
      name: string;
      color?: number | null;
      lipColor?: number;
      off?: boolean;
      auto?: boolean;
      glow?: boolean;
    }
    let miniStrips: { key: string; box: HTMLElement; items: SwatchSpec[] }[] = [];
    let tierStrips: { key: string; box: HTMLElement; options: readonly { id: string; name: string }[] }[] = [];
    let accentRowEl: HTMLButtonElement | null = null;
    let accentStripEl: HTMLElement | null = null;
    let accentHintEl: HTMLElement | null = null;

    function miniSwatchStrip(
      key: string,
      row: ReturnType<typeof option<string>>,
      items: SwatchSpec[],
    ) {
      const box = el('div', 'mini-swatches');
      const current = previewSlots[key] ?? CUSTOM_SLOTS[key].default;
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
      const current = previewSlots[key] ?? CUSTOM_SLOTS[key].default;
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
          previewSlots.paint = id;
          lastKey = 'paint';
          ctx.playGarageSfx?.('paint');
          ctx.setFocus?.('paint');
          if (isCarOwned(ctx.garage, previewCarId, ctx.freeAll)
            && isSlotOwned(ctx.garage, previewCarId, 'paint', id, ctx.freeAll)) {
            loadoutFor(ctx.garage, previewCarId).slots.paint = id;
            ctx.saveGarage();
          }
          update();
        }, id => {
          const p = paints.find(x => x.id === id) ?? paints[0];
          const owned = isSlotOwned(ctx.garage, previewCarId, 'paint', id, ctx.freeAll);
          const tag = owned ? '' : ` · ${unlockLabel('paint', id)}`;
          const finOverride = PAINT_FINISHES.find(f => f.id === previewSlots.finish)?.finish;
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

    const order = el('section', 'work-order');
    order.setAttribute('aria-live', 'polite');
    function stamp() {
      const mark = el('span', 'paid-mark', 'Paid');
      body.append(mark);
      setTimeout(() => mark.remove(), 1450);
    }

    let specsKey = '';
    function update() {
      const carId = previewCarId;
      const car = getCar(carId);
      const loadout = previewLoadout();
      const resolved = resolveLoadout(loadout);
      const validClass = car.class === group?.id && isUnlocked('class', car.class, ctx.garage, ctx.freeAll);
      const carOwned = isCarOwned(ctx.garage, carId, ctx.freeAll);

      for (const b of cards.children) {
        b.classList.toggle('chosen', b.id === carId);
        b.classList.toggle('equipped', b.id === ctx.garage.activeCarId);
      }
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

      if (byline.dataset.car !== carId) {
        byline.dataset.car = carId;
        const index = [...cards.children].findIndex(b => b.id === carId);
        cards.style.setProperty('--selected', String(index));
        byline.replaceChildren(imprint(carId, index, cards.childElementCount));
      }
      const activeId = ctx.garage.activeCarId;
      const compareActive = carId !== activeId ? resolveLoadout(loadoutFor(ctx.garage, activeId)) : null;
      const nextSpecs = `${carId}:${activeId}:${HUD.speedUnit}:${resolved.slots.engine}:${resolved.slots.turbo}:${resolved.slots.tyres}:${resolved.slots.drift}`;
      if (specsKey !== nextSpecs) {
        specsKey = nextSpecs;
        const baseRatings = carRatings(car);
        const tunedRatings = carRatings({ ...car, stats: resolved.stats });
        const compareRatings = compareActive
          ? carRatings({ ...compareActive.car, stats: compareActive.stats })
          : undefined;
        const tel = garageTelemetry(resolved.stats, HUD.speedUnit);
        const telRow = el('div', 'spec-telemetry');
        telRow.append(
          el('span', '', `Top ${tel.topSpeed}`),
          el('span', '', `Boost ${tel.boostSpeed}`),
          el('span', '', `Nitro ${tel.boostSec}`),
        );
        const nodes: HTMLElement[] = [bars(tunedRatings, baseRatings, compareRatings), telRow];
        if (compareActive) {
          nodes.push(el('small', 'compare-note', `Comparing vs equipped ${compareActive.car.name}`));
        }
        nodes.push(el('p', '', car.tagline));
        specs.replaceChildren(...nodes);
      }

      const pending: { slotKey: string; id: string; price: number }[] = [];
      for (const [slotKey, id] of Object.entries(resolved.slots)) {
        if (!isSlotOwned(ctx.garage, carId, slotKey, id, ctx.freeAll)) {
          pending.push({ slotKey, id, price: itemPrice(slotKey, id) });
        }
      }

      order.replaceChildren();
      confirm.classList.remove('has-pending');
      if (!carOwned) {
        const price = carPrice(carId);
        const canAfford = price > 0 && ctx.garage.cash >= price;
        confirm.textContent = price <= 0 ? unlockLabel('car', carId)
          : canAfford ? `Buy · ${formatCash(price)}` : `Need ${formatCash(price)}`;
        confirm.disabled = !canAfford || !validClass;
        confirm.dataset.noUiConfirm = '1';
        confirm.onclick = () => {
          if (!buyCar(ctx.garage, carId)) { ctx.playGarageSfx?.('reject'); return; }
          ctx.playGarageSfx?.('buyCar', carId);
          stamp();
          player.loadout = loadoutFor(ctx.garage, carId);
          previewSlots = { ...player.loadout.slots };
          ctx.saveGarage();
          updateCash();
          updateClassTabCounts();
          showGroup();
          cards.querySelector<HTMLButtonElement>(`button[id="${carId}"]`)?.focus();
        };
        const activeCar = getCar(ctx.garage.activeCarId);
        const returnBtn = button(`Back to ${activeCar.name}`, () => {
          const targetGroup = classes.find(c => c.id === activeCar.class);
          if (targetGroup && targetGroup !== group) {
            group = targetGroup;
            previewCarId = activeCar.id;
            previewSlots = { ...loadoutFor(ctx.garage, activeCar.id).slots };
            showGroup();
          } else {
            selectCar(activeCar.id);
          }
          cards.querySelector<HTMLButtonElement>(`button[id="${activeCar.id}"]`)?.focus();
        }, 'revert-btn');
        if (pending.length > 0) {
          buyBar.replaceChildren(el('span', 'buy-note', 'Buy car to install parts'), returnBtn);
        } else {
          buyBar.replaceChildren(returnBtn);
        }
      } else {
        if (pending.length > 0) {
          confirm.classList.add('has-pending');
          confirm.replaceChildren(
            el('span', '', mode ? 'Continue' : 'Done'),
            el('small', 'pending-warn', `Drops ${pending.length} unbought`),
          );
        } else {
          confirm.textContent = mode ? 'Continue' : 'Done';
        }
        confirm.disabled = !validClass;
        delete confirm.dataset.noUiConfirm;
        confirm.onclick = () => finish();
        if (pending.length > 0) {
          const total = pending.reduce((sum, item) => sum + item.price, 0);
          order.append(el('strong', '', 'Bay 07 / Work order'));
          for (const item of pending) {
            const part = CUSTOM_SLOTS[item.slotKey].options.find(o => o.id === item.id);
            const partName = part && 'name' in part ? String(part.name) : item.slotKey;
            const line = el('div', 'work-order-line');
            const rm = button('×', () => {
              ctx.playGarageSfx?.('revert');
              const saved = loadoutFor(ctx.garage, carId).slots[item.slotKey] ?? CUSTOM_SLOTS[item.slotKey].default;
              previewSlots[item.slotKey] = saved;
              renderTab();
              update();
              refocus();
            }, 'work-order-remove');
            rm.tabIndex = -1;
            rm.title = `Revert ${partName}`;
            rm.setAttribute('aria-label', `Revert ${partName}`);
            line.append(
              el('span', '', partName),
              el('b', '', item.price ? formatCash(item.price) : 'Locked'),
              rm,
            );
            order.append(line);
          }
          const due = el('div', '', total > ctx.garage.cash ? 'Short by' : 'Balance after');
          due.append(el('b', '', formatCash(Math.abs(ctx.garage.cash - total))));
          order.append(due);
          const reward = pending.find(item => item.price <= 0);
          const canAfford = !reward && ctx.garage.cash >= total;
          const label = canAfford
            ? `Buy ${pending.length === 1 ? 'Part' : `${pending.length} Parts`} · ${formatCash(total)}`
            : `Need ${formatCash(total)}`;
          const buyBtn = button(label, () => {
            if (!buyParts(ctx.garage, carId, pending)) { ctx.playGarageSfx?.('reject'); return; }
            ctx.playGarageSfx?.('buyPart');
            stamp();
            player.loadout = loadoutFor(ctx.garage, carId);
            previewSlots = { ...player.loadout.slots };
            ctx.saveGarage();
            updateCash();
            renderTab();
            update();
            refocus();
          }, 'buy-btn');
          buyBtn.disabled = !canAfford;
          const revertBtn = button('Revert All', () => {
            ctx.playGarageSfx?.('revert');
            previewSlots = { ...loadoutFor(ctx.garage, carId).slots };
            renderTab();
            update();
            refocus();
          }, 'revert-btn');
          buyBar.replaceChildren(reward
            ? el('span', 'buy-note', unlockRequirement(slotContentKind(reward.slotKey), reward.id) ?? 'Locked')
            : buyBtn, revertBtn);
        } else {
          buyBar.replaceChildren();
        }
      }

      workshopCar.textContent = car.name;
      const clsName = classes.find(c => c.id === car.class)?.name ?? car.class;
      workshopMeta.textContent = `${clsName} · ${carOwned ? 'Owned' : unlockLabel('car', carId)}`;
      buildBadge.textContent = carOwned ? garageBuildSummary(resolved.slots) : `Locked · ${unlockLabel('car', carId)}`;
      customizeBtn.textContent = carOwned ? 'Customize & Tune' : 'Preview Mods';
      customizeBtn.classList.toggle('secondary-preview', !carOwned);

      if (validClass) ctx.preview(loadout, mode ? 'picker' : 'garage');
    }

    setView = (next: PickerView, focusTarget?: 'first' | 'card') => {
      view = next;
      body.dataset.view = next;
      const isCustom = next === 'customize';
      strip.hidden = isCustom;
      byline.hidden = isCustom;
      cards.hidden = isCustom;
      browseActions.hidden = isCustom;
      workshopHead.hidden = !isCustom;
      modTabs.hidden = !isCustom;
      modPanel.hidden = !isCustom;
      if (isCustom) {
        ctx.setFocus?.(activeTab);
        renderTab();
        update();
        if (focusTarget === 'first') {
          (activeRows[0]?.row ?? tabButtons.get(activeTab))?.focus();
        }
      } else {
        previewSlots = { ...loadoutFor(ctx.garage, previewCarId).slots };
        ctx.setFocus?.('overview');
        update();
        if (focusTarget === 'card') {
          cards.querySelector<HTMLButtonElement>(`button[id="${previewCarId}"]`)?.focus();
        }
      }
    };
    exitCustomize = () => {
      if (view !== 'customize') return false;
      setView('browse', 'card');
      return true;
    };

    function selectCar(carId: string) {
      const changed = previewCarId !== carId;
      previewCarId = carId;
      if (changed) {
        ctx.playGarageSfx?.('selectCar', carId);
        previewSlots = { ...loadoutFor(ctx.garage, carId).slots };
      }
      if (isCarOwned(ctx.garage, carId, ctx.freeAll)) {
        ctx.garage.activeCarId = carId;
        player.loadout = loadoutFor(ctx.garage, carId);
        if (changed) ctx.saveGarage();
      }
      if (changed) renderTab();
      update();
    }

    const classButtons = new Map<string, HTMLButtonElement>();
    function showGroup() {
      for (const [id, b] of classButtons) b.classList.toggle('active', id === group?.id);
      byline.dataset.car = '';
      cards.replaceChildren();
      if (!group || !isUnlocked('class', group.id, ctx.garage, ctx.freeAll)) { renderTab(); update(); return; }
      const groupCars = carsFor(group.id);
      if (!groupCars.some(c => c.id === previewCarId)) {
        const preferred = groupCars.find(c => isCarOwned(ctx.garage, c.id, ctx.freeAll)) ?? groupCars[0];
        if (preferred) {
          previewCarId = preferred.id;
          previewSlots = { ...loadoutFor(ctx.garage, previewCarId).slots };
        }
      }
      for (const car of groupCars) {
        const owned = isCarOwned(ctx.garage, car.id, ctx.freeAll);
        const b = button(car.name, () => {});
        b.onclick = event => {
          selectCar(car.id);
          // A pointer picks for preview. Enter and gamepad confirm advance on owned cars when picking
          // for a race; in the standalone Garage they move on to customization instead of leaving.
          if (!event.detail) {
            if (!isCarOwned(ctx.garage, car.id, ctx.freeAll)) {
              if (!confirm.disabled) confirm.focus();
              else ctx.playGarageSfx?.('reject');
            } else if (mode) finish();
            else setView('customize', 'first');
          }
        };
        b.id = car.id;
        const make = MARQUES[car.id];
        if (make) {
          const parts = car.name.toUpperCase().split(/\s+/);
          const model = parts[0];
          const series = parts.slice(1).join(' ');
          const badge = el('span', 'make-badge');
          badge.innerHTML = `<svg viewBox="0 0 66 34" fill="currentColor" aria-hidden="true"><path d="${make[1]}"/></svg>`;
          const word = el('span', 'model-lettering');
          word.append(el('small', '', make[0]));
          const type = el('span', 'model-name');
          type.innerHTML = cut(model);
          word.append(type);
          b.setAttribute('aria-label', make[0] + ' ' + car.name + (owned ? '' : ' ' + unlockLabel('car', car.id)));
          if (series.length > 0) b.replaceChildren(badge, word, el('em', 'model-series', series));
          else b.replaceChildren(badge, word);
        }
        if (!owned) {
          b.classList.add('locked');
          b.append(el('small', 'price', unlockLabel('car', car.id)));
        } else {
          b.append(el('small', 'equipped-tag', 'Equipped'));
        }
        b.onfocus = () => selectCar(car.id);
        b.autofocus = previewCarId === car.id;

        cards.append(b);
      }
      cards.style.setProperty('--count', String(Math.max(1, cards.childElementCount)));
      renderTab();
      update();
    }
    const updateClassTabCounts = () => {
      for (const c of classes) {
        const b = classButtons.get(c.id);
        if (!b) continue;
        const list = carsFor(c.id);
        const ownedCount = list.filter(car => isCarOwned(ctx.garage, car.id, ctx.freeAll)).length;
        let badge = b.querySelector<HTMLElement>('.tab-count');
        if (!badge) {
          badge = el('small', 'tab-count');
          b.append(badge);
        }
        badge.textContent = `${ownedCount}/${list.length}`;
      }
    };
    const strip = tabs(...classes.map(c => {
      const b = content('class', c.id, button(c.name, () => {
        group = c;
        showGroup();
        cards.querySelector<HTMLButtonElement>('button:enabled')?.focus();
      }), ctx);
      classButtons.set(c.id, b);
      return b;
    }));
    updateClassTabCounts();
    strip.prepend(el('span', '', 'P' + (player.index + 1)));
    const pickerPanel = el('section', 'picker-panel');
    const heading = body.querySelector('h1');
    if (heading) pickerPanel.append(heading);
    pickerPanel.append(strip, byline, workshopHead, specs, browseActions, modTabs, modPanel, buyBar);
    const topbar = el('div', 'garage-topbar');
    topbar.append(lookToggle, cashPill);
    body.append(pickerPanel, topbar, cards, confirm, order);
    showGroup();
    setView('browse');
  }, backCtx => {
    if (exitCustomize()) return;
    cleanupLookKey();
    player.loadout = loadoutFor(backCtx.garage, backCtx.garage.activeCarId);
    backCtx.setFocus?.('overview');
    backCtx.setLook?.('night');
    backCtx.preview(player.loadout);
    backCtx.nav.pop();
  });
}

const LOOK_LABELS: Record<string, string> = {
  daylight: 'Daylight',
  goldenHour: 'Golden Hour',
  dusk: 'Dusk',
  night: 'Night',
};

const OPTION_HELP: Record<keyof Options | 'start', string> = {
  laps: 'Race distance. More laps increase base purse and podium rewards.',
  difficulty: 'AI pace & tune scaling. Hard upgrades rivals and pays +50%.',
  rivals: 'Number of AI opponents (0 for Solo Run). Full 5-rival grids add +10%.',
  look: 'Time of day updates live lighting. Darker conditions pay higher risk bonuses.',
  start: 'Lock in these rules and launch onto the starting grid.',
};

function options(mode: Mode, next: () => void) {
  return screen('board pre-race solo-options', 'Race Setup', (body, ctx) => {
    const route = getTrackDef(ctx.trackId);
    const mapData = layout(route);
    const className = (id: string) => classesFor().find(c => c.id === getCar(id).class)?.name ?? getCar(id).class;

    const leadLoadout = ctx.players[0].loadout;
    const resolvedCar = resolveLoadout(leadLoadout);
    const isTuned = ['engine', 'turbo', 'tyres', 'drift'].some(
      k => (resolvedCar.slots[k] ?? CUSTOM_SLOTS[k].default) !== CUSTOM_SLOTS[k].default,
    );
    const bestLap = ctx.garage.bestTimes[route.id]?.[resolvedCar.car.id]?.lap;

    const cashPill = el('div', 'cash-pill');
    cashPill.append(
      el('small', '', ctx.freeAll ? 'Free Play' : 'Cash'),
      el('strong', '', ctx.freeAll ? 'Unlocked' : formatCash(ctx.garage.cash)),
    );

    const summaryStrip = el('div', 'pre-race-summary');
    summaryStrip.append(
      el('strong', '', route.name),
      el('span', '', `${mapData.km} km`),
      el('span', '', '·'),
      el('strong', '', `${resolvedCar.car.name}`),
      el('span', '', `${className(resolvedCar.car.id)} · ${isTuned ? 'Tuned' : 'Stock'}`),
    );
    if (bestLap !== undefined) {
      summaryStrip.append(el('span', '', '·'), el('span', 'pre-race-best', `Best lap ${formatTime(bestLap)}`));
    }

    const defaults = {
      ...mode.defaultsFor(route),
      difficulty: ctx.settings.defaultDifficulty,
    };
    ctx.preview(leadLoadout, 'home');
    ctx.setLook?.((ctx.options.look ?? defaults.look) as LookPresetId);

    const riskCard = el('aside', 'risk-card');
    const helpBar = el('p', 'option-help', OPTION_HELP.start);

    const renderRisk = () => {
      const merged = { ...defaults, ...ctx.options };
      const riskOpts = {
        laps: merged.laps,
        difficulty: merged.difficulty,
        look: merged.look,
        rivals: merged.rivals,
      };
      const risk = computeRisk(riskOpts);
      const purses = estimatePodiumPurses(riskOpts);
      const approxDur = formatDurationApprox(
        estimateRaceDurationSec(mapData.length, merged.laps, resolvedCar.stats.maxSpeed),
      );
      const rivalTuneLabel = merged.difficulty === 'easy'
        ? 'Relaxed pace'
        : merged.difficulty === 'hard'
          ? 'Up-tuned · Aggressive'
          : 'Matched tune';

      const multCls = risk.multiplier >= 1.4 ? ' high' : risk.multiplier < 1 ? ' low' : '';
      const hero = el('div', 'risk-hero');
      const multEl = roll(`×${risk.multiplier.toFixed(2)}`);
      multEl.classList.add('risk-mult');
      if (multCls) multEl.classList.add(multCls.trim());
      hero.append(multEl, el('span', '', 'Risk Multiplier'));

      const listBox = el('div', 'risk-list');
      const distLine = el('div');
      distLine.append(
        el('span', '', `Distance · ${merged.laps} ${merged.laps === 1 ? 'Lap' : 'Laps'} (${approxDur})`),
        el('strong', '', `×${purses.lapScale.toFixed(2)} base`),
      );
      listBox.append(distLine);

      if (merged.rivals > 0) {
        const paceLine = el('div');
        paceLine.append(
          el('span', '', `Rivals · ${merged.rivals} AI`),
          el('strong', '', rivalTuneLabel),
        );
        listBox.append(paceLine);
      }

      if (risk.tags.length === 0) {
        const line = el('div');
        line.append(el('span', '', 'Standard stakes'), el('strong', '', '×1.00'));
        listBox.append(line);
      } else {
        for (const tag of risk.tags) {
          const pct = Math.round(tag.delta * 100);
          const line = el('div');
          line.append(
            el('span', '', `${tag.label} · ${tag.detail}`),
            el('strong', tag.delta < 0 ? 'neg' : 'pos', `${pct > 0 ? '+' : ''}${pct}%`),
          );
          listBox.append(line);
        }
      }

      const estBox = el('div', 'risk-est');
      const estRow = el('div', 'risk-est-row');
      estRow.append(el('span', '', 'Est. 1st Place'), el('strong', '', formatCash(purses.first)));
      estBox.append(estRow);
      if (merged.rivals > 0) {
        const podium = el('div', 'risk-podium');
        podium.append(
          el('span', '', `2nd ${formatCash(purses.second)}`),
          el('span', '', `3rd ${formatCash(purses.third)}`),
        );
        estBox.append(podium);
      }
      estBox.append(el('small', 'risk-note', 'Plus fastest lap, near-miss, drift & clean-lap bonuses'));

      riskCard.replaceChildren(el('h2', '', 'Payout & Risk'), hero, listBox, estBox);
    };

    const rows = mode.options.map(o => {
      const label = o.key === 'look'
        ? (v: Options[keyof Options]) => LOOK_LABELS[String(v)] ?? String(v)
        : undefined;
      const defaultValue = defaults[o.key];
      const values: readonly Options[keyof Options][] = o.values;
      const choices = values.includes(defaultValue) ? values : [...values, defaultValue];
      const initial = ctx.options[o.key] ?? defaultValue;

      let syncBadge: ((v: Options[keyof Options]) => void) | undefined;
      const row = option<Options[keyof Options]>(o.name, choices, initial, value => {
        ctx.options = { ...ctx.options, [o.key]: value };
        if (o.key === 'look') ctx.setLook?.(value as LookPresetId);
        ctx.playUiSfx?.('step', choices.length > 1 ? choices.indexOf(value) / (choices.length - 1) : 0.5);
        syncBadge?.(value);
        renderRisk();
      }, label);

      if (o.key === 'difficulty' || o.key === 'look' || o.key === 'rivals') {
        const badge = el('span', 'opt-delta');
        row.querySelector('strong')?.append(badge);
        syncBadge = (val) => {
          const pct = Math.round(riskDeltaForOption(o.key as 'difficulty' | 'look' | 'rivals', val) * 100);
          badge.hidden = pct === 0;
          badge.className = 'opt-delta' + (pct > 0 ? ' pos' : pct < 0 ? ' neg' : '');
          badge.textContent = `${pct > 0 ? '+' : ''}${pct}%`;
        };
        syncBadge(initial);
      }

      row.onfocus = () => { helpBar.textContent = OPTION_HELP[o.key]; };
      if (o.available && !o.available(route)) {
        row.disabled = true;
        row.querySelector('strong')!.textContent = 'Unavailable';
      }
      return row;
    });

    renderRisk();
    const start = button('Start Race', next, 'primary');
    start.autofocus = true;
    start.onfocus = () => { helpBar.textContent = OPTION_HELP.start; };

    const controlsCol = el('section', 'pre-race-controls');
    const scrollBox = el('div', 'pre-race-scroll');
    scrollBox.append(list(...rows));
    const ctaBox = el('div', 'pre-race-cta');
    ctaBox.append(start);
    controlsCol.append(scrollBox, helpBar, ctaBox);

    const gridWrap = el('div', 'pre-race-grid');
    gridWrap.append(controlsCol, riskCard);
    body.append(cashPill, summaryStrip, gridWrap);
  }, undefined, { hints: [{ key: '←/→', pad: 'D-Pad', text: 'Adjust' }] });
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
