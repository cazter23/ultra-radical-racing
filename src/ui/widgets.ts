import type { Action } from '../input/menu';
import { isUnlocked, priceOf, type ContentKind } from '../meta/access';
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

export function content(kind: ContentKind, id: string, b: HTMLButtonElement) {
  const price = priceOf(kind, id);
  b.disabled = !isUnlocked(kind, id);
  if (b.disabled || price !== null) b.append(el('small', 'lock',
    [b.disabled && 'Locked', price !== null && String(price)].filter(Boolean).join(' · ')));
  return b;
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
export function bars(stats: Record<string, number>, baseStats?: Record<string, number>) {
  const box = el('div', 'bars');
  for (const [name, rating] of Object.entries(stats)) {
    const base = baseStats?.[name] ?? rating;
    const bar = el('i');
    for (let i = 0; i < 10; i++) {
      const cls = i < rating ? (i >= base ? 'filled boosted' : 'filled') : '';
      bar.append(el('i', cls));
    }
    const num = roll(String(rating));
    if (rating > base) num.classList.add('boosted');
    box.append(el('span', '', name), bar, num);
  }
  return box;
}

/** Wraps `index` into `[0, length)`, for cyclic focus rows. */
export function wrap(index: number, length: number) {
  return ((index % length) + length) % length;
}

type Value = string | number | boolean;
const cycles = new WeakMap<HTMLButtonElement, (delta: number) => void>();
export function option<T extends Value>(name: string, values: readonly T[], current: T,
  change: (value: T) => void, label: (v: T) => string = v => typeof v === 'boolean' ? v ? 'On' : 'Off' : String(v)) {
  const row = el('button', 'option');
  const value = el('strong', '', label(current));
  const cycle = (delta: number) => {
    current = values[(values.indexOf(current) + delta + values.length) % values.length];
    value.textContent = label(current);
    change(current);
  };
  const prev = el('span', '', '‹');
  row.append(el('b', '', name), prev, value, el('span', '', '›'));
  row.onclick = e => cycle(e.target === prev ? -1 : 1);
  cycles.set(row, cycle);
  return Object.assign(row, { select(v: T) { current = v; value.textContent = label(v); change(v); } });
}

function footer(back: () => void, picker: boolean, backLabel = 'Back') {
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
  if (picker) {
    foot.append(prompt('↑', '↑', 'Customize', () => {
      document.querySelector<HTMLButtonElement>('#shell .mod-tabs button, #shell .option')?.focus();
    }));
  }
  foot.append(el('span', 'emblem', 'URR'));
  return foot;
}

/** Each screen owns its focus cursor. Only its mounted DOM holds widget listeners. */
export function screen(style: string, title: string, draw: (body: HTMLElement, ctx: Context) => void,
  back: (ctx: Context) => void = ctx => ctx.nav.pop(), opts?: { backLabel?: string }): Screen {
  let body: HTMLElement;
  let ctx: Context;
  let cursor = -1;
  const buttons = () => [...body.querySelectorAll<HTMLButtonElement>('button:enabled:not([tabindex="-1"])')];
  return {
    mount(root, context) {
      ctx = context;
      const prev = root.dataset.screen ?? '';
      const seamless = (prev === 'title' && style === 'home') || (prev === 'home' && style === 'title');
      root.className = style;
      root.dataset.screen = style;
      body = el('article');
      if (title) body.append(el('h1', '', title));
      root.append(body);
      if (!seamless) root.append(el('div', 'wipe'));
      draw(body, ctx);
      if (style !== 'title') root.append(footer(() => back(ctx), style === 'picker', opts?.backLabel));
      const all = buttons();
      (all[cursor] ?? all.find(b => b.hasAttribute('autofocus')) ?? all[0])?.focus();
    },
    unmount() {
      cursor = buttons().findIndex(b => b === document.activeElement);
      body.replaceChildren();
    },
    onInput(action: Action) {
      if (action === 'back') return back(ctx);
      const all = buttons();
      const active = all.find(b => b === document.activeElement) ?? all[0];
      if (!active) return;
      if (action === 'confirm' || action === 'start') return active.click();
      if (style === 'picker') {
        const cards = all.filter(b => b.closest('.cards'));
        const classTabs = all.filter(b => b.closest('.tabs'));
        const rail = all.filter(b => !!b.closest('.mod-tabs, .mod-panel, .buy-bar'));
        if (classTabs.includes(active)) {
          if (action === 'down') {
            return (body.querySelector<HTMLButtonElement>('.mod-tabs button.active:enabled')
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
            return (body.querySelector<HTMLButtonElement>('.option:enabled')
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
          return cards.find(b => b.matches('.chosen'))?.focus();
        }
        if (rail.includes(active) && (action === 'up' || action === 'down')) {
          const idx = rail.indexOf(active);
          if (active.closest('.mod-tabs')) {
            if (action === 'down') {
              return (rail.find(b => !b.closest('.mod-tabs'))
                ?? cards.find(b => b.matches('.chosen')))?.focus();
            }
            return (body.querySelector<HTMLButtonElement>('.tabs button.active:enabled')
              ?? classTabs[0])?.focus();
          }
          if (action === 'down') {
            const next = rail[idx + 1];
            if (next && !active.closest('.buy-bar')) return next.focus();
            return cards.find(b => b.matches('.chosen'))?.focus();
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
