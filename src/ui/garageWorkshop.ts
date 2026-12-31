// Bay 07 Workshop customization panel: Paint, Wheels, Body, and Tune tabs, swatches, stage controls,
// and shared garage telemetry / build summary helpers.
import { garageCueForSlot } from '../audio/garageSfx';
import {
  BODY_KITS, CALIPERS, CUSTOM_SLOTS, DRIFT_TIERS, ENGINE_TIERS, HEADLIGHTS,
  LIVERIES, LIVERY_ACCENTS, PAINT_FINISHES, PAINTS, RIM_FINISHES, STANCES,
  TUNE_SLOTS, TURBO_TIERS, TYRE_TIERS, TYRE_WALLS, UNDERGLOWS, WHEELS, WINGS,
  type LiveryPattern, type TuneSlot, type resolveLoadout,
} from '../car/customization';
import type { CarStats } from '../car/carStats';
import type { GarageFocus } from '../car/showroom';
import { HUD } from '../game/raceConfig';
import { convertSpeed } from '../game/systems/raceHudFormat';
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
  for (const key of TUNE_SLOTS) {
    const suffix = slots[key]?.split(':')[1] ?? 'stock';
    const level = tierMap[suffix] ?? 0;
    if (level > 0) tunedCount++;
    if (level > maxTier) maxTier = level;
  }
  const tags: string[] = [];
  if (tunedCount > 0) {
    tags.push(tunedCount === TUNE_SLOTS.length
      ? `${tierNames[maxTier]} Tune`
      : `${tierNames[maxTier]} (${tunedCount}/${TUNE_SLOTS.length})`);
  }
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

const hexColor = (color: number) => '#' + color.toString(16).padStart(6, '0');
const catalogueIndex = (index: number) => String(index + 1).padStart(2, '0');

const BODY_CALLOUTS = {
  bodyKit: { label: 'Body Kit', options: BODY_KITS, point: '41 24', leader: 'M0 0L-7 -14H-15' },
  wing: { label: 'Rear Wing', options: WINGS, point: '92 13', leader: 'M0 0L-5 -8H-13' },
  headlights: { label: 'Headlights', options: HEADLIGHTS, point: '9 18', leader: 'M0 0L3 -10H10' },
  underglow: { label: 'Underglow', options: UNDERGLOWS, point: '56 27', leader: 'M0 0L8 7H16' },
};

const TUNE_PARTS = {
  engine: { name: 'Engine', options: ENGINE_TIERS, icon: 'M4 6h10v9H4zM7 6V3m4 3V3M4 9H2v4h2m10-5h3v5h-3M7 9h4m-4 3h4' },
  turbo: { name: 'Turbo', options: TURBO_TIERS, icon: 'M13.5 6H17V3h-6a6 6 0 1 0 5 6M13.5 6a4 4 0 1 1-5 0' },
  tyres: { name: 'Tyres', options: TYRE_TIERS, icon: 'M4 3h10v12H4zM7 3v12m4-12v12M4 6l3 2 4-2 3 2M4 10l3 2 4-2 3 2' },
  drift: { name: 'Drift Kit', options: DRIFT_TIERS, icon: 'M2 15C10 15 6 3 16 3M6 15c7-1 4-9 10-9m-4-5 4 2-3 3' },
} satisfies Record<TuneSlot, { name: string; options: readonly { id: string; name: string }[]; icon: string }>;
type TunePart = TuneSlot;
const TUNE_KEYS: readonly TunePart[] = TUNE_SLOTS;

const CHASSIS_X_RAY = `<svg viewBox="0 0 260 92" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
  <g class="tune-chassis">
    <path d="M22 46c0-10 2-16 7-19l21-5 31 2 24-4h52l24 4 28-2 19 5 7 7v24l-7 7-19 5-28-2-24 4h-52l-24-4-31 2-21-5c-5-3-7-9-7-19Z"/>
    <path d="M29 33l14-5 16-1m-30 32 14 5 16 1m140-37 23 4 5 6v16l-5 6-23 4M86 24l9 8h69l15-8m-93 44 9-8h69l15 8"/>
    <path d="M94 46l5-13 14 4h43l12-4 7 13-7 13-12-4h-43l-14 4-5-13Zm19-9-3 9 3 9m43-18 4 9-4 9M86 44h108v4H86M58 26v40m147-40v40"/>
    <path class="tune-datum" d="M15 46h231M58 7v78m147-78v78M22 8h213M22 5v6m213-6v6M22 84h213m-213-3v6m213-6v6"/>
  </g>
  <g class="tune-part" data-key="tyres">
    <rect x="45" y="19" width="25" height="10" rx="2"/><rect x="45" y="63" width="25" height="10" rx="2"/>
    <rect x="192" y="19" width="25" height="10" rx="2"/><rect x="192" y="63" width="25" height="10" rx="2"/>
    <path d="m51 20 3 8m1-8 3 8m1-8 3 8m1-8 3 8m-15 36 3 8m1-8 3 8m1-8 3 8m1-8 3 8m132-52 3 8m1-8 3 8m1-8 3 8m1-8 3 8m-15 36 3 8m1-8 3 8m1-8 3 8m1-8 3 8M45 24H34l-5-8H8"/>
    <text x="8" y="12">TYRES</text>
  </g>
  <g class="tune-part" data-key="engine">
    <rect x="55" y="34" width="31" height="24" rx="3"/>
    <path d="M60 40h21m-21 6h21m-21 6h21m-16-16v20m11-20v20M70 34V20l17-4h11"/>
    <text x="86" y="12">ENG</text>
  </g>
  <g class="tune-part" data-key="turbo">
    <rect x="28" y="36" width="7" height="20" rx="1"/>
    <path d="M30 40h3m-3 4h3m-3 4h3m-3 4h3M35 53h7l4-5m3-8V32h-9m10 8 14-24h67"/>
    <path d="M51 41h4v-3h-5a6.5 6.5 0 1 0 5 8m-5-5a3.5 3.5 0 1 0 2 5"/>
    <text x="103" y="12">/ TRB</text>
  </g>
  <g class="tune-part" data-key="drift">
    <circle cx="205" cy="46" r="8"/>
    <path d="M201 46h8m-4-4v8m0-12v-8m0 24v9M234 22q12 8 15 19m-15 29q12-8 15-19M241 18q12 8 15 19m-15 37q12-8 15-19M210 52l12 25h27"/>
    <text x="229" y="87">DRIFT</text>
  </g>
</svg>`;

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
  readonly tunePrint: HTMLElement;
  renderTab(): void;
  syncControls(carId: string, resolved: ReturnType<typeof resolveLoadout>, installed?: ReturnType<typeof resolveLoadout>): void;
  focusFirst(): void;
  refocus(): void;
}

/** Builds and manages the Bay 07 customization tabs, option rows, swatches, and tune stages. */
export function createWorkshopController(host: WorkshopHost): WorkshopController {
  const { ctx } = host;
  const paints = CUSTOM_SLOTS.paint.options.map(o => PAINTS.find(p => p.id === o.id)!);
  const modTabs = el('nav', 'mod-tabs');
  const modPanel = el('div', 'mod-panel');
  const paintPrint = el('div', 'catalogue-plate paint-print');
  const paintSample = el('div', 'paint-sample');
  const vinylStripe = el('span', 'vinyl-stripe');
  const paintName = el('strong', 'plate-name');
  const paintFinish = el('small', 'plate-tag finish-badge');
  const paintReadout = el('div', 'plate-readout');
  paintSample.append(vinylStripe);
  paintReadout.append(paintName, paintFinish);
  paintPrint.append(paintSample, paintReadout);

  const rimPrint = el('div', 'catalogue-plate rim-print');
  const rimDrawing = el('div', 'rim-drawing');
  const rimReadout = el('div', 'plate-readout');
  const rimHeader = el('div', 'plate-header');
  const rimIndex = el('small', 'plate-index');
  const rimName = el('strong', 'plate-name');
  const rimFinish = el('small', 'plate-finish');
  const rimTags = el('div', 'plate-tags');
  const stanceTag = el('small', 'plate-tag');
  const caliperTag = el('small', 'plate-tag');
  const forgedStamp = el('small', 'forged-stamp', '鍛造ホイール');
  forgedStamp.lang = 'ja';
  rimHeader.append(el('small', '', 'Tread 7 / '), forgedStamp, rimIndex);
  rimTags.append(stanceTag, caliperTag);
  rimReadout.append(rimHeader, rimName, rimFinish, rimTags);
  rimPrint.append(rimDrawing, rimReadout);

  const bodyPrint = el('div', 'catalogue-plate body-print');
  const bodyDrawing = el('div', 'body-drawing');
  const bodyReadout = el('div', 'plate-header');
  const bodyComponent = el('small', '');
  const bodyPart = el('strong', 'plate-name');
  bodyReadout.append(bodyComponent, bodyPart);
  bodyPrint.append(bodyReadout, bodyDrawing);

  function syncBodyReadout(key: string, slots: Record<string, string>) {
    const part = BODY_CALLOUTS[key as keyof typeof BODY_CALLOUTS] ?? BODY_CALLOUTS.bodyKit;
    const selected = part.options.find(o => o.id === slots[key]) ?? part.options[0];
    bodyPrint.dataset.part = key;
    bodyComponent.textContent = part.label + ' →';
    bodyPart.textContent = selected.name;
  }

  const tunePrint = el('div', 'catalogue-plate tune-print');
  const tuneHeader = el('div', 'tune-header');
  const tuneComponent = el('span', 'tune-component');
  const tuneTier = el('strong', 'tune-tier');
  const tuneReadout = el('span', 'tune-readout');
  const tuneCallout = el('span', 'tune-callout');
  tuneCallout.append(tuneComponent, ' → ', tuneTier);
  tuneHeader.append(tuneCallout, tuneReadout);
  tunePrint.innerHTML = CHASSIS_X_RAY;
  tunePrint.prepend(tuneHeader);
  const chassisParts = tunePrint.querySelectorAll<SVGGElement>('.tune-part');
  let tunePart: TunePart = 'engine';

  function syncTuneCallout(key: TunePart, slots: Record<string, string>) {
    const { name, options } = TUNE_PARTS[key];
    tunePart = key;
    tunePrint.dataset.part = key;
    tuneComponent.textContent = name;
    tuneTier.textContent = (options.find(opt => opt.id === slots[key]) ?? options[0]).name;
  }

  function syncTunePrint(preview: ReturnType<typeof resolveLoadout>, installed: ReturnType<typeof resolveLoadout>) {
    const before = garageTelemetry(installed.stats);
    const after = garageTelemetry(preview.stats);
    const top = Number.parseInt(before.topSpeed, 10);
    const gain = Number.parseInt(after.topSpeed, 10) - top;
    const boostBefore = Number.parseInt(before.boostSpeed, 10);
    const boost = Number.parseInt(after.boostSpeed, 10);
    const boostGain = boost - boostBefore;
    const speed = gain ? `${top} → ${after.topSpeed} (${gain > 0 ? '+' : ''}${gain})` : after.topSpeed;
    const nos = boostGain ? `NOS ${boost} (${boostGain > 0 ? '+' : ''}${boostGain})` : `NOS ${boost}`;
    tuneReadout.textContent = `${speed} · ${nos}`;
    tuneReadout.title = `Top speed ${before.topSpeed} → ${after.topSpeed} · Nitro cap ${before.boostSpeed} → ${after.boostSpeed}`;
    tuneReadout.classList.toggle('tune-gain', gain > 0 || boostGain > 0);
    for (const part of chassisParts) {
      const key = part.dataset.key as TunePart;
      part.classList.toggle('installed', preview.slots[key] !== CUSTOM_SLOTS[key].default);
    }
  }

  const focusForKey = (key: string): GarageFocus =>
    key === 'headlights' ? 'headlights'
    : key === 'underglow' ? 'underglow'
    : key === 'wing' ? 'body'
    : key === 'bodyKit' ? 'overview'
    : key === 'tyreWall' ? 'wheels'
    : key === 'finish' || key === 'liveryAccent' || key === 'livery' ? 'paint'
    : host.getActiveTab();

  const tabButtons = new Map<ModTab, HTMLButtonElement>();
  for (const [index, tab] of MOD_TABS.entries()) {
    const b = button(tab.label, () => {
      host.setActiveTab(tab.id);
      ctx.setFocus?.(tab.id);
      renderTab();
      host.onChange();
      if (modPanel.parentElement) modPanel.parentElement.scrollTop = 0;
    });
    const prefix = el('span', 'mod-tab-index', catalogueIndex(index));
    prefix.setAttribute('aria-hidden', 'true');
    b.prepend(prefix, ' ');
    tabButtons.set(tab.id, b);
    modTabs.append(b);
  }

  let activeRows: { row: ReturnType<typeof option<string>>; key: string }[] = [];
  let lastKey = '';
  let swatches: HTMLElement | null = null;
  let miniStrips: { key: string; box: HTMLElement; items: SwatchSpec[] }[] = [];
  let tuneStages: { key: TunePart; stages: HTMLButtonElement[] }[] = [];
  let accentRowEl: HTMLButtonElement | null = null;
  let accentStripEl: HTMLElement | null = null;

  const focusFirst = () => (activeRows[0]?.row ?? tabButtons.get(host.getActiveTab()))?.focus();
  const refocus = () => {
    const row = activeRows.find(r => r.key === lastKey && !r.row.hidden)?.row;
    if (row) row.focus();
    else focusFirst();
  };

  function slotRow(
    name: string, key: string, listOpts: readonly { id: string; name: string }[],
    format?: (name: string, owned: boolean, id: string) => string,
    onPreview?: () => void,
  ) {
    const previewSlots = host.getPreviewSlots();
    const current = previewSlots[key] ?? CUSTOM_SLOTS[key].default;
    const row = option(name, listOpts.map(o => o.id), current, id => {
      const carId = host.getPreviewCarId();
      host.getPreviewSlots()[key] = id;
      lastKey = key;
      if (host.getActiveTab() === 'body') syncBodyReadout(key, host.getPreviewSlots());
      onPreview?.();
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
      if (format) return format(baseName, owned, id);
      return owned ? baseName : `${baseName} · ${unlockLabel(slotContentKind(key), id)}`;
    });
    row.onfocus = () => {
      if (host.getActiveTab() === 'body') syncBodyReadout(key, host.getPreviewSlots());
      onPreview?.();
      ctx.setFocus?.(focusForKey(key));
    };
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
        b.style.backgroundColor = hexColor(item.color);
        if (item.glow) b.classList.add('swatch-glow');
      }
      if (item.lipColor !== undefined) {
        b.style.setProperty('--lip', hexColor(item.lipColor));
        b.classList.add('swatch-lip');
      }
      b.classList.toggle('chosen', item.id === current);
      b.classList.toggle('unowned', !owned);
      box.append(b);
    }
    miniStrips.push({ key, box, items });
    return box;
  }

  function tuneRow(key: TunePart) {
    const { name, options, icon } = TUNE_PARTS[key];
    const row = slotRow(name, key, options, (stage, owned, id) => {
      const price = itemPrice(key, id);
      return owned ? (price ? `${stage} ✓` : stage) : `${stage} · ${formatCompactPrice(price)}`;
    }, () => {
      lastKey = key;
      syncTuneCallout(key, host.getPreviewSlots());
    });
    row.classList.add('tune-row');
    row.querySelector('b')!.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 18 18" aria-hidden="true"
      fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><path d="${icon}"/></svg>`);

    // Overlay sibling buttons so the option remains a valid, single keyboard stop.
    const control = el('div', 'tune-control');
    const stageRail = el('div', 'tune-stages');
    stageRail.style.setProperty('--stage-count', String(Math.max(1, options.length)));
    const stages = options.map(opt => {
      const b = el('button', 'tune-stage');
      b.tabIndex = -1;
      b.onmousedown = e => e.preventDefault();
      b.onclick = e => {
        e.stopPropagation();
        row.focus();
        const current = host.getPreviewSlots()[key] ?? CUSTOM_SLOTS[key].default;
        if (opt.id !== current) row.select(opt.id);
      };
      const price = itemPrice(key, opt.id);
      b.title = `${name}: ${opt.name}${price ? ` · ${formatCash(price)}` : ''}`;
      b.setAttribute('aria-label', b.title);
      return b;
    });
    stageRail.append(...stages);
    control.append(row, stageRail);
    tuneStages.push({ key, stages });
    return control;
  }

  function renderTab() {
    const activeTab = host.getActiveTab();
    const previewCarId = host.getPreviewCarId();
    const previewSlots = host.getPreviewSlots();
    for (const [id, b] of tabButtons) b.classList.toggle('active', id === activeTab);
    modPanel.dataset.section = activeTab;
    swatches = null;
    miniStrips = [];
    tuneStages = [];
    accentRowEl = null;
    accentStripEl = null;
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
        b.style.backgroundColor = hexColor(p.spec.base);
        if (p.spec.flop !== undefined) {
          b.style.setProperty('--flop', hexColor(p.spec.flop));
        }
        b.classList.toggle('chosen', p.id === currentPaint);
        b.tabIndex = -1;
        if (tag) b.append(el('small', 'price', tag));
        swatchBox.append(b);
      }
      swatches = swatchBox;
      const finishRow = slotRow('Finish', 'finish', PAINT_FINISHES);
      const liveryRow = slotRow('Livery', 'livery', LIVERIES);
      const accentRow = slotRow('Vinyl Color', 'liveryAccent', LIVERY_ACCENTS);
      const accentStrip = miniSwatchStrip('liveryAccent', accentRow, LIVERY_ACCENTS.map(a => ({
        id: a.id, name: a.name, color: a.color, auto: a.color === undefined,
      })));
      accentRowEl = accentRow;
      accentStripEl = accentStrip;
      modPanel.replaceChildren(
        paintPrint,
        paintRow,
        swatchBox,
        finishRow,
        liveryRow,
        accentRow,
        accentStrip,
      );
    } else if (activeTab === 'wheels') {
      const rimStyleRow = slotRow('Rim Style', 'wheels', WHEELS);
      const rimFinishRow = slotRow('Rim Finish', 'rimFinish', RIM_FINISHES);
      const tyreWallRow = slotRow('Tyre Wall', 'tyreWall', TYRE_WALLS);
      const caliperRow = slotRow('Calipers', 'caliper', CALIPERS);
      modPanel.replaceChildren(
        rimPrint,
        rimStyleRow,
        rimFinishRow,
        miniSwatchStrip('rimFinish', rimFinishRow, RIM_FINISHES.map(r => ({
          id: r.id, name: r.name, color: r.color, lipColor: r.lipColor, auto: r.color === undefined,
        }))),
        tyreWallRow,
        caliperRow,
        miniSwatchStrip('caliper', caliperRow, CALIPERS.map(c => ({
          id: c.id, name: c.name, color: c.color, auto: c.color === undefined,
        }))),
        slotRow('Stance', 'stance', STANCES),
      );
    } else if (activeTab === 'body') {
      const kitRow = slotRow('Body Kit', 'bodyKit', BODY_KITS);
      const wingRow = slotRow('Rear Wing', 'wing', WINGS);
      const headRow = slotRow('Headlights', 'headlights', HEADLIGHTS);
      const glowRow = slotRow('Underglow', 'underglow', UNDERGLOWS);
      bodyPrint.dataset.part = activeRows.some(({ key }) => key === lastKey) ? lastKey : 'bodyKit';
      const callouts = Object.entries(BODY_CALLOUTS).map(([key, info]) => `
        <g class="profile-callout marker-${key}" transform="translate(${info.point})">
          <path d="${info.leader}"/><circle r="2.3"/><circle class="callout-ring" r="3.8"/>
        </g>`).join('');
      bodyDrawing.innerHTML = carProfileSvg(previewCarId, '#99968f')
        .replace('0 0 100 32', '0 0 100 36').replace('</svg>', callouts + '</svg>');
      modPanel.replaceChildren(
        bodyPrint,
        kitRow,
        wingRow,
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
      modPanel.replaceChildren(...TUNE_KEYS.map(tuneRow));
      syncTuneCallout(tunePart, previewSlots);
    }
  }

  function syncRimPrint({ slots, mods }: ReturnType<typeof resolveLoadout>) {
    const index = WHEELS.findIndex(wheel => wheel.id === slots.wheels);
    if (rimDrawing.dataset.style !== slots.wheels) {
      rimDrawing.dataset.style = slots.wheels;
      const count = [5, 6, 4, 16, 10, 3][index] ?? 5;
      const spokes = Array.from({ length: count }, (_, i) =>
        `<path transform="rotate(${i * 360 / count})" d="M-2 0L${count === 16 ? 3 : -3} -17H${count === 3 ? 14 : 2}L2 0Z"/>`);
      rimDrawing.innerHTML = `<svg viewBox="-24 -24 48 48" fill="currentColor" aria-hidden="true">
        <circle r="22" fill="var(--bay-ink)" stroke="var(--bay-rule)"/>
        <circle r="18" stroke="currentColor" stroke-width="${count === 4 ? 4 : 1.5}" fill="var(--bay-enamel)"/>
        ${spokes.join('')}<circle r="5"/><circle r="2" fill="var(--bay-ink)"/>
        <circle r="20" stroke="var(--rim-lip, currentColor)" stroke-width="1.5" fill="none"/>
      </svg>`;
    }
    rimDrawing.style.color = mods.rimColor === undefined ? '' : hexColor(mods.rimColor);
    rimDrawing.style.setProperty('--rim-lip', mods.rimLipColor === undefined ? '' : hexColor(mods.rimLipColor));
    rimIndex.textContent = catalogueIndex(index) + '/' + String(WHEELS.length).padStart(2, '0');
    rimName.textContent = WHEELS[index].name;
    rimFinish.textContent = RIM_FINISHES.find(f => f.id === slots.rimFinish)!.name;
    stanceTag.textContent = 'Stance / ' + STANCES.find(s => s.id === slots.stance)!.name;
    caliperTag.textContent = 'Caliper / ' + CALIPERS.find(c => c.id === slots.caliper)!.name;
  }

  function syncControls(carId: string, resolved: ReturnType<typeof resolveLoadout>, installed?: ReturnType<typeof resolveLoadout>) {
    if (modPanel.dataset.section === 'wheels') syncRimPrint(resolved);
    if (modPanel.dataset.section === 'body') syncBodyReadout(bodyPrint.dataset.part ?? 'bodyKit', resolved.slots);
    if (installed) {
      syncTuneCallout(tunePart, resolved.slots);
      syncTunePrint(resolved, installed);
    }
    if (swatches) {
      const box = swatches;
      paints.forEach((p, i) => {
        const b = box.children[i];
        const owned = isSlotOwned(ctx.garage, carId, 'paint', p.id, ctx.freeAll);
        b.classList.toggle('chosen', p.id === resolved.slots.paint);
        b.classList.toggle('cant-afford', !owned && itemPrice('paint', p.id) > ctx.garage.cash);
      });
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
    for (const { key, stages } of tuneStages) {
      const { options } = TUNE_PARTS[key];
      const val = resolved.slots[key];
      const selected = options.findIndex(opt => opt.id === val);
      const owned = isSlotOwned(ctx.garage, carId, key, val, ctx.freeAll);
      stages.forEach((stage, index) => {
        stage.classList.toggle('reached', index > 0 && index <= selected);
        stage.classList.toggle('preview', !owned);
        stage.setAttribute('aria-pressed', String(index === selected));
      });
    }
    if (accentRowEl && accentStripEl) {
      const { paint, mods, slots } = resolved;
      const active = liveryUsesAccent(mods.livery);
      accentRowEl.hidden = !active;
      accentStripEl.hidden = !active;
      vinylStripe.hidden = !active;
      vinylStripe.style.backgroundColor = hexColor(mods.liveryAccent ?? paint.accent ?? 0x00e5ff);
      paintSample.dataset.finish = paint.finish;
      paintSample.style.backgroundColor = hexColor(paint.base);
      paintSample.style.setProperty('--flop', paint.flop === undefined ? '' : hexColor(paint.flop));
      paintName.textContent = paints.find(p => p.id === slots.paint)!.name;
      paintFinish.textContent = paint.finish;
    }
    for (const { row, key } of activeRows) {
      const val = resolved.slots[key];
      const owned = isSlotOwned(ctx.garage, carId, key, val, ctx.freeAll);
      const price = itemPrice(key, val);
      row.set(val);
      row.classList.toggle('unowned', !owned);
      row.classList.toggle('cant-afford', !owned && price > ctx.garage.cash);
    }
  }

  return { modTabs, modPanel, tunePrint, renderTab, syncControls, focusFirst, refocus };
}
