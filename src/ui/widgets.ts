import type { Action } from '../input/menu';
import { isUnlocked, unlockLabel, type ContentKind } from '../meta/access';
import type { Screen, Context } from './stack';

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}

export function button(name: string, click: () => void, cls = '') {
  const b = el('button', cls, name);
  b.onclick = click;
  return b;
}

export function content(kind: ContentKind, id: string, b: HTMLButtonElement, ctx: Pick<Context, 'garage' | 'freeAll'>) {
  b.disabled = !isUnlocked(kind, id, ctx.garage, ctx.freeAll);
  if (b.disabled) b.append(el('small', 'lock', unlockLabel(kind, id)));
  return b;
}

// Retain the selected print when the browser window loses focus.
export function printMenu(...buttons: HTMLButtonElement[]) {
  const menu = list(...buttons);
  const select = (target: HTMLButtonElement) => {
    for (const btn of buttons) btn.classList.toggle('print-active', btn === target);
  };
  select(buttons[0]);
  for (const btn of buttons) btn.addEventListener('focus', () => select(btn));
  menu.addEventListener('pointermove', e => {
    if (document.body.classList.contains('kbd-nav') || (!e.movementX && !e.movementY)) return;
    const target = e.target instanceof Element ? e.target.closest<HTMLButtonElement>('button:enabled') : null;
    if (target && document.activeElement !== target) target.focus({ preventScroll: true });
  });
  return menu;
}

export function list(...buttons: HTMLButtonElement[]) {
  const box = el('section', 'list');
  box.append(...buttons);
  return box;
}
export function grid(...cards: HTMLButtonElement[]) {
  const box = el('section', 'cards');
  box.append(...cards);
  return box;
}
export function tabs(...buttons: HTMLButtonElement[]) {
  const strip = el('nav', 'tabs');
  strip.append(...buttons);
  return strip;
}
export function roll(text: string) {
  const box = el('span', 'roll');
  box.append(el('span', '', text));
  return box;
}
export function bars(
  stats: Record<string, number>,
  baseStats?: Record<string, number>,
  compareStats?: Record<string, number>,
) {
  const box = el('div', 'bars');
  for (const [name, rating] of Object.entries(stats)) {
    const base = baseStats?.[name] ?? rating;
    const compare = compareStats?.[name];
    const bar = el('i');
    for (let i = 0; i < 10; i++) {
      let cls = i < rating ? (i >= base ? 'filled boosted' : 'filled') : '';
      if (compare !== undefined) {
        if (i < compare && i >= rating) cls = 'compare-loss';
        else if (i >= compare && i < rating) cls = cls ? `${cls} compare-gain` : 'compare-gain';
      }
      bar.append(el('i', cls));
    }
    const num = roll(String(rating));
    if (rating > base) num.classList.add('boosted');
    if (compare !== undefined && rating !== compare) {
      num.classList.add(rating > compare ? 'compare-up' : 'compare-down');
    }
    box.append(el('span', '', name), bar, num);
  }
  return box;
}

/** Wraps `index` into `[0, length)`, for cyclic focus rows. */
export function wrap(index: number, length: number) {
  return ((index % length) + length) % length;
}

type Value = string | number | boolean;
const cycles = new WeakMap<HTMLElement, (delta: number) => void>();
export function option<T extends Value>(name: string, values: readonly T[], current: T,
  change: (value: T) => void, label: (v: T) => string = v => typeof v === 'boolean' ? v ? 'On' : 'Off' : String(v)) {
  const row = el('button', 'option');
  const value = el('strong', '');
  const valueText = document.createTextNode(label(current));
  value.append(valueText);
  const syncFill = () => {
    if (values.length > 2) {
      const idx = Math.max(0, values.indexOf(current));
      row.style.setProperty('--fill', String(idx / (values.length - 1)));
      row.classList.add('metered');
    }
  };
  const setValue = (v: T) => {
    current = v;
    valueText.data = label(v);
    syncFill();
  };
  const cycle = (delta: number) => {
    setValue(values[(values.indexOf(current) + delta + values.length) % values.length]);
    change(current);
  };
  const prev = el('span', '', '‹');
  row.append(el('b', '', name), prev, value, el('span', '', '›'));
  syncFill();
  row.onclick = e => cycle(e.target === prev ? -1 : 1);
  cycles.set(row, cycle);
  return Object.assign(row, {
    set(v: T) { setValue(v); },
    select(v: T) { setValue(v); change(v); },
  });
}

export interface FooterHint {
  key: string;
  pad: string;
  text: string;
}

function footer(back: () => void, picker: boolean, backLabel = 'Back', hints?: readonly FooterHint[]) {
  const foot = el('footer');
  const prompt = (key: string, pad: string, text: string, click: () => void) => {
    const b = button('', click);
    b.tabIndex = -1;
    b.onmousedown = e => e.preventDefault();
    b.append(el('kbd', 'key', key), el('kbd', 'pad', pad), text);
    return b;
  };
  foot.append(prompt('Esc', 'B', backLabel, back), prompt('Enter', 'A', 'Select', () => {
    const active = document.activeElement;
    if (active instanceof HTMLButtonElement && !foot.contains(active)) active.click();
  }));
  if (hints) {
    for (const h of hints) {
      const span = el('span', 'foot-hint');
      span.append(el('kbd', 'key', h.key), el('kbd', 'pad', h.pad), h.text);
      foot.append(span);
    }
  }
  if (picker) {
    const cust = prompt('↑', '↑', 'Customize', () => {
      document.querySelector<HTMLButtonElement>('#shell .customize-btn:enabled, #shell .mod-tabs button:enabled, #shell .option:enabled')?.focus();
    });
    cust.classList.add('customize-prompt');
    foot.append(cust, el('span', 'drag-hint', 'Drag to orbit · Scroll to zoom'));
  }
  foot.append(el('span', 'emblem', 'URR'));
  return foot;
}

/** Each screen owns its focus cursor. Only its mounted DOM holds widget listeners. */
export function screen(style: string, title: string, draw: (body: HTMLElement, ctx: Context) => void,
  back: (ctx: Context) => void = ctx => ctx.nav.pop(), opts?: { backLabel?: string; hints?: readonly FooterHint[] }): Screen {
  let body: HTMLElement;
  let ctx: Context;
  let cursor = -1;
  let ready = false;
  const focusables = () => [
    ...body.querySelectorAll<HTMLButtonElement | HTMLInputElement>(
      'button:enabled:not([tabindex="-1"]), input:enabled:not([tabindex="-1"])',
    ),
  ].filter(node => !node.closest('[hidden]'));
  const goBack = () => {
    if (!style.includes('pause')) ctx.playUiSfx?.('back');
    back(ctx);
  };
  return {
    mount(root, context) {
      ctx = context;
      ready = false;
      const prev = root.dataset.screen ?? '';
      const seamless = (prev === 'title' && style === 'home') || (prev === 'home' && style === 'title');
      root.className = style;
      root.dataset.screen = style;
      body = el('article');
      body.addEventListener('focusin', e => {
        if (!ready || !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) || e.target.disabled) return;
        if (style === 'picker' && e.target.closest('.cards')) return;
        ctx.playUiSfx?.('move');
      });
      body.addEventListener('keydown', e => {
        if (!(e.target instanceof HTMLInputElement)) return;
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        const all = focusables();
        const idx = all.indexOf(e.target);
        if (idx < 0) return;
        e.preventDefault();
        all[wrap(idx + (e.key === 'ArrowUp' ? -1 : 1), all.length)]?.focus();
      });
      body.addEventListener('click', e => {
        const btn = e.target instanceof Element ? e.target.closest<HTMLButtonElement>('button') : null;
        if (!btn || btn.disabled || btn.classList.contains('option') || btn.dataset.noUiConfirm !== undefined) return;
        if (style === 'picker' && (btn.closest('.cards') || btn.closest('.swatches')
          || btn.closest('.mini-swatches') || btn.closest('.tier-strip')
          || btn.classList.contains('work-order-remove')
          || btn.classList.contains('buy-btn') || btn.classList.contains('revert-btn'))) return;
        ctx.playUiSfx?.('confirm');
      });
      if (title) body.append(el('h1', '', title));
      root.append(body);
      if (!seamless) root.append(el('div', 'wipe'));
      draw(body, ctx);
      if (style !== 'title') root.append(footer(goBack, style === 'picker', opts?.backLabel, opts?.hints));
      const all = focusables();
      (all[cursor] ?? all.find(b => b.hasAttribute('autofocus')) ?? all[0])?.focus();
      ready = true;
    },
    unmount() {
      ready = false;
      cursor = focusables().findIndex(b => b === document.activeElement);
      body.replaceChildren();
    },
    onInput(action: Action) {
      if (action === 'back') return goBack();
      const all = focusables();
      const active = all.find(b => b === document.activeElement) ?? all[0];
      if (!active) return;
      if (action === 'confirm' || action === 'start') {
        if (active instanceof HTMLButtonElement) active.click();
        return;
      }
      if (action === 'tabPrev' || action === 'tabNext') {
        const tabButtons = all.filter(b => b.closest('.tabs'));
        if (tabButtons.length) {
          const curIdx = Math.max(0, tabButtons.findIndex(b => b.classList.contains('active')));
          const nextTab = tabButtons[wrap(curIdx + (action === 'tabPrev' ? -1 : 1), tabButtons.length)];
          nextTab.click();
          nextTab.focus();
          return;
        }
        if (style.includes('split-setup')) {
          const inCard = Boolean(active.closest('aside.mp-card'));
          const targetCol = all.filter(b => Boolean(b.closest('aside.mp-card')) !== inCard);
          targetCol[0]?.focus();
          return;
        }
        return;
      }
      if (style.includes('settings')) {
        const tabButtons = all.filter(b => b.closest('.tabs'));
        const panelBtns = all.filter(b => b.closest('.settings-panel'));
        const actionBtns = all.filter(b => b.closest('.settings-actions'));
        if (tabButtons.includes(active)) {
          if (action === 'left' || action === 'right') {
            const nextTab = tabButtons[wrap(tabButtons.indexOf(active) + (action === 'left' ? -1 : 1), tabButtons.length)];
            nextTab.click();
            nextTab.focus();
            return;
          }
          if (action === 'down') return (panelBtns[0] ?? actionBtns[0])?.focus();
          if (action === 'up') return (actionBtns[0] ?? panelBtns.at(-1))?.focus();
        }
        if (panelBtns.includes(active)) {
          const cycle = cycles.get(active);
          if (cycle && (action === 'left' || action === 'right')) return cycle(action === 'left' ? -1 : 1);
          const idx = panelBtns.indexOf(active);
          if (action === 'up') {
            return (panelBtns[idx - 1] ?? tabButtons.find(b => b.classList.contains('active')) ?? tabButtons[0])?.focus();
          }
          if (action === 'down') {
            return (panelBtns[idx + 1] ?? actionBtns[0])?.focus();
          }
        }
        if (actionBtns.includes(active)) {
          if (action === 'left' || action === 'right') {
            return actionBtns[wrap(actionBtns.indexOf(active) + (action === 'left' ? -1 : 1), actionBtns.length)].focus();
          }
          if (action === 'up') return (panelBtns.at(-1) ?? tabButtons.find(b => b.classList.contains('active')))?.focus();
          if (action === 'down') return (tabButtons.find(b => b.classList.contains('active')) ?? tabButtons[0])?.focus();
        }
      }
      if (style === 'picker') {
        const cards = all.filter(b => b.closest('.cards'));
        const classTabs = all.filter(b => b.closest('.tabs'));
        const rail = all.filter(b => !!b.closest('.workshop-head, .browse-actions, .mod-tabs, .mod-panel, .buy-bar'));
        if (classTabs.includes(active)) {
          if (action === 'down') {
            return (body.querySelector<HTMLButtonElement>('.customize-btn:enabled')
              ?? body.querySelector<HTMLButtonElement>('.mod-tabs button.active:enabled')
              ?? body.querySelector<HTMLButtonElement>('.mod-tabs button:enabled')
              ?? rail[0])?.focus();
          }
          if (action === 'left' || action === 'right') {
            const index = classTabs.indexOf(active) + (action === 'left' ? -1 : 1);
            return classTabs[(index + classTabs.length) % classTabs.length].focus();
          }
        }
        if (cards.includes(active)) {
          if (action === 'up') {
            return (body.querySelector<HTMLButtonElement>('.customize-btn:enabled')
              ?? body.querySelector<HTMLButtonElement>('.option:enabled')
              ?? body.querySelector<HTMLButtonElement>('.mod-tabs button:enabled'))?.focus();
          }
          const primary = body.querySelector<HTMLButtonElement>('.primary:enabled');
          if (action === 'down') return primary?.focus();
          const index = cards.indexOf(active) + (action === 'left' ? -1 : 1);
          if (action === 'right' && index === cards.length && primary) return primary.focus();
          return cards[wrap(index, cards.length)].focus();
        }
        if (action === 'left' && active.matches('.primary') && cards.length) {
          return (cards.find(b => b.matches('.chosen')) ?? cards.at(-1))?.focus();
        }
        if (active.closest('.mod-tabs') && (action === 'left' || action === 'right')) {
          const modTabs = rail.filter(b => b.closest('.mod-tabs'));
          return modTabs[wrap(modTabs.indexOf(active) + (action === 'left' ? -1 : 1), modTabs.length)].focus();
        }
        if (action === 'up' && active.matches('.primary')) {
          return (cards.find(b => b.matches('.chosen')) ?? rail.at(-1))?.focus();
        }
        if (rail.includes(active) && (action === 'up' || action === 'down')) {
          const idx = rail.indexOf(active);
          if (active.closest('.workshop-head')) {
            if (action === 'down') {
              return (body.querySelector<HTMLButtonElement>('.mod-tabs button.active:enabled') ?? rail[idx + 1])?.focus();
            }
            return body.querySelector<HTMLButtonElement>('.primary:enabled')?.focus();
          }
          if (active.closest('.mod-tabs')) {
            if (action === 'down') {
              return (rail.find(b => !b.closest('.mod-tabs, .workshop-head'))
                ?? cards.find(b => b.matches('.chosen')))?.focus();
            }
            return (body.querySelector<HTMLButtonElement>('.back-cars-btn:enabled')
              ?? body.querySelector<HTMLButtonElement>('.tabs button.active:enabled')
              ?? classTabs[0])?.focus();
          }
          if (action === 'down') {
            const next = rail[idx + 1];
            if (next && !active.closest('.buy-bar')) return next.focus();
            return (cards.find(b => b.matches('.chosen'))
              ?? body.querySelector<HTMLButtonElement>('.primary:enabled'))?.focus();
          }
          const prev = rail[idx - 1];
          if (prev?.closest('.mod-tabs')) {
            return (body.querySelector<HTMLButtonElement>('.mod-tabs button.active:enabled') ?? prev).focus();
          }
          return (prev ?? body.querySelector<HTMLButtonElement>('.tabs button.active:enabled') ?? classTabs[0])?.focus();
        }
      }
      const delta = action === 'up' || action === 'left' ? -1 : 1;
      const cycle = cycles.get(active);
      if (cycle && (action === 'left' || action === 'right')) return cycle(delta);
      all[(all.indexOf(active) + delta + all.length) % all.length].focus();
    },
  };
}
