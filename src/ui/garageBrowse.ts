// Garage Car Bay & vehicle picker screen: class tabs, car cards, marque imprint, studio look
// toggle, live comparison ratings, purchase work order, and transition into Bay 07 Workshop.
import { carRatings, getCar } from '../car/cars';
import { CUSTOM_SLOTS, resolveLoadout, type CarLoadout } from '../car/customization';
import { HUD } from '../game/raceConfig';
import { isUnlocked, unlockLabel, unlockRequirement } from '../meta/access';
import { carsFor, classesFor, type Mode } from '../meta/catalog';
import { carPrice, formatCash, itemPrice } from '../meta/economy';
import { buyCar, buyParts, isCarOwned, isSlotOwned, loadoutFor, slotContentKind } from '../meta/garage';
import type { LookPresetId } from '../render/lookPresets';
import { MARQUES } from './circuit';
import { cut } from './courseArt';
import {
  createWorkshopController,
  garageBuildSummary,
  garageTelemetry,
  type ModTab,
} from './garageWorkshop';
import type { Player } from './stack';
import { bars, button, content, el, grid, screen, tabs } from './widgets';

type PickerView = 'browse' | 'customize';
const TUNE_STAT_LABELS: Record<string, string> = { speed: 'SPD', acceleration: 'ACC', handling: 'HND', drift: 'DRF' };
const TUNE_SLOT_LABELS: Record<string, string> = { engine: 'Engine', turbo: 'Turbo', tyres: 'Tyres', drift: 'Drift' };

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

export function picker(player: Player, done: () => void, mode?: Mode) {
  const classes = classesFor(...(mode ? [mode] : []));
  let group = classes.find(c => c.id === getCar(player.loadout.carId).class) ?? classes[0];
  let activeTab: ModTab = 'paint';
  let view: PickerView = 'browse';
  let exitCustomize = () => false;
  let toggleBayLight = () => {};

  const pickerScreen = screen('picker', mode ? 'Select car' : 'Garage', (body, ctx) => {
    view = 'browse';
    body.dataset.view = view;
    body.dataset.picker = mode ? 'solo' : 'garage';
    const cards = grid();
    const byline = el('div', 'byline');
    byline.setAttribute('aria-live', 'polite');
    const specs = el('section', 'specs');
    const ratings = el('div', 'spec-ratings');
    const telemetry = el('p', 'spec-telemetry');
    const tagline = el('p', 'spec-tagline');
    specs.append(ratings, telemetry, tagline);
    const confirmLabel = mode ? 'Continue ↗' : 'Done ↗';
    const confirm = button(confirmLabel, () => finish(), 'primary');

    let previewCarId = player.loadout.carId;
    let previewSlots = { ...loadoutFor(ctx.garage, previewCarId).slots };
    const previewLoadout = (): CarLoadout => ({ carId: previewCarId, slots: previewSlots });

    const finish = () => {
      player.loadout = loadoutFor(ctx.garage, ctx.garage.activeCarId);
      // Drop unbought previewed parts or cars from the showroom car behind the next screen.
      ctx.setFocus?.('overview');
      ctx.setLook?.('night');
      ctx.preview(player.loadout);
      done();
    };

    let studioLook: LookPresetId = 'night';
    toggleBayLight = () => {
      studioLook = studioLook === 'night' ? 'daylight' : 'night';
      lookToggle.replaceChildren(
        document.createTextNode(studioLook === 'night' ? 'Bay Light · Night ' : 'Bay Light · Day '),
        el('kbd', 'key', 'L'),
      );
      ctx.setLook?.(studioLook);
    };
    const lookToggle = button('', toggleBayLight, 'studio-look-toggle');
    lookToggle.replaceChildren(document.createTextNode('Bay Light · Night '), el('kbd', 'key', 'L'));
    lookToggle.title = 'Toggle Bay Lighting (L)';
    lookToggle.tabIndex = -1;
    lookToggle.onmousedown = e => e.preventDefault();

    const cashPill = el('div', 'cash-pill');
    const cashValue = el('strong', '');
    cashPill.append(el('small', '', ctx.freeAll ? 'Free Play' : 'Cash'), cashValue);
    const updateCash = () => {
      cashValue.textContent = ctx.freeAll ? 'Unlocked' : formatCash(ctx.garage.cash);
    };
    updateCash();

    const buyBar = el('div', 'buy-bar');
    const workshopHead = el('div', 'workshop-head');
    const workshopTitle = el('div', 'workshop-title');
    const workshopCar = el('strong', '');
    const workshopMeta = el('small', '');
    workshopTitle.append(workshopCar, workshopMeta);
    const backToCarsBtn = button('← Cars', () => setView('browse', 'card'), 'back-cars-btn');
    workshopHead.append(backToCarsBtn, workshopTitle);

    const browseActions = el('div', 'browse-actions');
    const carStatus = el('p', 'car-status');
    const buyCarBtn = button('', () => confirm.click(), 'car-buy-btn');
    // Purchase remains on the rail's primary stop for keyboard and gamepad.
    buyCarBtn.tabIndex = -1;
    buyCarBtn.dataset.noUiConfirm = '1';
    const customizeBtn = button('Customize & Tune', () => setView('customize', 'first'), 'customize-btn');
    browseActions.append(carStatus, buyCarBtn, customizeBtn);

    let setView = (_next: PickerView, _focus?: 'first' | 'card') => {};
    const workshop = createWorkshopController({
      ctx,
      getPreviewCarId: () => previewCarId,
      getPreviewSlots: () => previewSlots,
      getActiveTab: () => activeTab,
      setActiveTab: tab => { activeTab = tab; },
      onChange: () => update(),
    });
    const { modTabs, modPanel, tunePrint } = workshop;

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
      const isBrowse = view === 'browse';
      const isTune = view === 'customize' && activeTab === 'tune';
      const showRatings = isBrowse || isTune;
      const validClass = car.class === group?.id && isUnlocked('class', car.class, ctx.garage, ctx.freeAll);
      const carOwned = isCarOwned(ctx.garage, carId, ctx.freeAll);
      const equipped = carId === ctx.garage.activeCarId;
      const price = carPrice(carId);
      const carRequirement = unlockRequirement('car', carId);
      const carLocked = Boolean(carRequirement) || price <= 0 || !validClass;
      const canBuyCar = !carLocked && ctx.garage.cash >= price;
      const carState = carOwned ? (equipped ? 'equipped' : 'owned')
        : carLocked ? 'locked' : canBuyCar ? 'affordable' : 'cant-afford';
      body.dataset.carState = carState;
      body.classList.toggle('tune-view', isTune);
      const saved = isTune || (isBrowse && !equipped)
        ? resolveLoadout(loadoutFor(ctx.garage, isTune ? carId : ctx.garage.activeCarId))
        : undefined;

      for (const b of cards.children) {
        b.classList.toggle('chosen', b.id === carId);
        const isEquipped = b.id === ctx.garage.activeCarId;
        b.classList.toggle('equipped', isEquipped);
        b.setAttribute('aria-pressed', String(b.id === carId));
        const tag = b.querySelector('.equipped-tag');
        if (tag) tag.textContent = isEquipped ? 'Equipped' : 'Owned';
      }
      workshop.syncControls(carId, resolved, isTune ? saved : undefined);

      if (byline.dataset.car !== carId) {
        byline.dataset.car = carId;
        const index = [...cards.children].findIndex(b => b.id === carId);
        byline.style.setProperty('--brand', car.ui.brand);
        byline.replaceChildren(
          imprint(carId, index, cards.childElementCount),
          el('h2', 'catalogue-model', car.name),
        );
      }
      tunePrint.hidden = !isTune;
      ratings.hidden = !showRatings;
      telemetry.hidden = isTune;
      tagline.hidden = !isBrowse;
      tagline.textContent = car.tagline;
      if (!isTune) {
        const tel = garageTelemetry(resolved.stats, HUD.speedUnit);
        const summary = `${tel.topSpeed} · ${garageBuildSummary(resolved.slots)}`;
        telemetry.title = telemetry.textContent = summary;
      }
      if (showRatings) {
        const baseRatings = carRatings(car);
        const tunedRatings = carRatings({ ...car, stats: resolved.stats });
        let compareRatings;
        let compareLabel = '';
        if (saved) {
          const savedRatings = carRatings({ ...saved.car, stats: saved.stats });
          if (isBrowse || Object.entries(tunedRatings).some(([stat, value]) =>
            savedRatings[stat as keyof typeof savedRatings] !== value)) {
            compareRatings = savedRatings;
            compareLabel = isBrowse ? `vs. equipped ${saved.car.name}` : 'vs. installed tune';
          }
        }
        const nextSpecs = JSON.stringify([baseRatings, tunedRatings, compareRatings, compareLabel, isTune]);
        if (specsKey !== nextSpecs) {
          specsKey = nextSpecs;
          const meter = bars(tunedRatings, baseRatings, compareRatings);
          if (isTune) {
            for (const label of meter.querySelectorAll<HTMLElement>(':scope > span:not(.roll)')) {
              label.title = label.textContent;
              label.textContent = TUNE_STAT_LABELS[label.title];
            }
          }
          ratings.replaceChildren(meter);
          if (compareLabel) ratings.append(el('small', 'compare-note', compareLabel));
        }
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
        confirm.textContent = carLocked ? carRequirement ?? 'Locked'
          : canBuyCar ? `Buy · ${formatCash(price)}` : `Need ${formatCash(price)}`;
        confirm.disabled = !canBuyCar;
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
            el('span', '', confirmLabel),
            el('small', 'pending-warn', `Drops ${pending.length} unbought`),
          );
        } else {
          confirm.textContent = confirmLabel;
        }
        confirm.disabled = !validClass;
        delete confirm.dataset.noUiConfirm;
        confirm.onclick = () => finish();
        if (pending.length > 0) {
          const total = pending.reduce((sum, item) => sum + item.price, 0);
          order.append(el('strong', '', 'Bay 07 / Work order'));
          for (const item of pending) {
            const part = CUSTOM_SLOTS[item.slotKey].options.find(o => o.id === item.id);
            const rawName = part && 'name' in part ? String(part.name) : item.slotKey;
            const partName = TUNE_SLOT_LABELS[item.slotKey] ? `${TUNE_SLOT_LABELS[item.slotKey]} · ${rawName}` : rawName;
            const line = el('div', 'work-order-line');
            const rm = button('×', () => {
              ctx.playGarageSfx?.('revert');
              const saved = loadoutFor(ctx.garage, carId).slots[item.slotKey] ?? CUSTOM_SLOTS[item.slotKey].default;
              previewSlots[item.slotKey] = saved;
              workshop.renderTab();
              update();
              workshop.refocus();
            }, 'work-order-remove');
            rm.title = `Remove ${partName}`;
            rm.setAttribute('aria-label', rm.title);
            line.append(
              el('span', '', partName),
              el('b', '', item.price ? formatCash(item.price) : 'Locked'),
              rm,
            );
            order.append(line);
          }
          const totalLine = el('div', 'work-order-total', 'Total');
          totalLine.append(el('b', '', formatCash(total)));
          order.append(totalLine);
          const due = el('div', 'work-order-balance', total > ctx.garage.cash ? 'Short by' : 'Balance after');
          due.classList.toggle('short', total > ctx.garage.cash);
          due.append(el('b', '', formatCash(Math.abs(ctx.garage.cash - total))));
          order.append(due);
          const reward = pending.find(item => item.price <= 0);
          const canAfford = !reward && ctx.garage.cash >= total;
          const label = canAfford
            ? `Buy All · ${formatCash(total)}`
            : `Need ${formatCash(total)}`;
          const buyBtn = button(label, () => {
            if (!buyParts(ctx.garage, carId, pending)) { ctx.playGarageSfx?.('reject'); return; }
            ctx.playGarageSfx?.('buyPart');
            stamp();
            player.loadout = loadoutFor(ctx.garage, carId);
            previewSlots = { ...player.loadout.slots };
            ctx.saveGarage();
            updateCash();
            workshop.renderTab();
            update();
            workshop.refocus();
          }, 'buy-btn');
          buyBtn.disabled = !canAfford;
          const revertBtn = button('Revert All', () => {
            ctx.playGarageSfx?.('revert');
            previewSlots = { ...loadoutFor(ctx.garage, carId).slots };
            workshop.renderTab();
            update();
            workshop.refocus();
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
      const showOffer = !carOwned && canBuyCar;
      carStatus.hidden = showOffer;
      buyCarBtn.hidden = !showOffer;
      buyCarBtn.textContent = `Buy · ${formatCash(price)}`;
      carStatus.textContent = carOwned ? (equipped ? 'Equipped' : 'Owned')
        : carLocked ? carRequirement ?? 'Progression locked'
        : `Short by ${formatCash(price - ctx.garage.cash)}`;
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
      pickerContent.scrollTop = 0;
      if (isCustom) {
        ctx.setFocus?.(activeTab);
        workshop.renderTab();
        update();
        if (focusTarget === 'first') workshop.focusFirst();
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
      if (changed) workshop.renderTab();
      update();
    }

    const classButtons = new Map<string, HTMLButtonElement>();
    function showGroup() {
      for (const [id, b] of classButtons) b.classList.toggle('active', id === group?.id);
      byline.dataset.car = '';
      cards.replaceChildren();
      if (!group || !isUnlocked('class', group.id, ctx.garage, ctx.freeAll)) { workshop.renderTab(); update(); return; }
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
        b.style.setProperty('--brand', car.ui.brand);
        b.style.setProperty('--angle', car.ui.angle);
        b.classList.toggle('compact-name', Boolean(car.ui.compactName));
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
          if (series.length > 0) type.append(el('em', 'model-series', series));
          b.replaceChildren(badge, word);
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
      workshop.renderTab();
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
    const pickerPanel = el('section', 'picker-panel');
    const pickerContent = el('div', 'picker-content');
    pickerContent.append(byline, tunePrint, specs, browseActions, modPanel);
    pickerPanel.append(strip, workshopHead, modTabs, pickerContent, buyBar);
    const topbar = el('div', 'garage-topbar');
    const heading = body.querySelector('h1');
    if (heading) {
      heading.textContent = `Bay 07 / ${mode ? 'Select Car' : 'Garage'}`;
      const workshopStamp = el('span', 'garage-stamp', '整備');
      workshopStamp.lang = 'ja';
      heading.append(workshopStamp);
      topbar.append(heading);
    }
    topbar.append(lookToggle, cashPill);
    body.append(pickerPanel, topbar, cards, confirm, order);
    showGroup();
    setView('browse');
  }, backCtx => {
    if (exitCustomize()) return;
    player.loadout = loadoutFor(backCtx.garage, backCtx.garage.activeCarId);
    backCtx.setFocus?.('overview');
    backCtx.setLook?.('night');
    backCtx.preview(player.loadout);
    backCtx.nav.pop();
  });
  pickerScreen.onSeatKey = (code, repeat) => {
    if (code !== 'KeyL') return false;
    if (!repeat) toggleBayLight();
    return true;
  };
  return pickerScreen;
}
