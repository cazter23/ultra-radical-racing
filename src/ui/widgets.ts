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

export function cycleOption(target: HTMLElement, delta: number): boolean {
  const cycle = cycles.get(target);
  if (!cycle) return false;
  cycle(delta);
  return true;
}

export interface FooterHint {
  key: string;
  pad: string;
  text: string;
}

export interface ScreenNavContext {
  body: HTMLElement;
  all: (HTMLButtonElement | HTMLInputElement)[];
  active: HTMLButtonElement | HTMLInputElement;
  cycle: (el: HTMLElement, delta: number) => boolean;
}

export interface ScreenOptions {
  opaque?: boolean;
  showFooter?: boolean;
  backLabel?: string;
  hints?: readonly FooterHint[];
  footerExtra?: (foot: HTMLElement, ctx: Context) => void;
  backSfx?: boolean;
  seamlessFrom?: readonly string[];
  suppressMoveSfx?: (target: HTMLElement) => boolean;
  suppressConfirmSfx?: (btn: HTMLButtonElement) => boolean;
  onNavigate?: (action: Action, nav: ScreenNavContext) => boolean;
  onStart?: (ctx: Context) => boolean | void;
}

export function footerPrompt(key: string, pad: string, text: string, click: () => void) {
  const b = button('', click);
  b.tabIndex = -1;
  b.onmousedown = e => e.preventDefault();
  b.append(el('kbd', 'key', key), el('kbd', 'pad', pad), text);
  return b;
}

function footer(back: () => void, ctx: Context, opts?: ScreenOptions) {
  const foot = el('footer');
  foot.append(footerPrompt('Esc', 'B', opts?.backLabel ?? 'Back', back), footerPrompt('Enter', 'A', 'Select', () => {
    const active = document.activeElement;
    if (active instanceof HTMLButtonElement && !foot.contains(active)) active.click();
  }));
  if (opts?.hints) {
    for (const h of opts.hints) {
      const span = el('span', 'foot-hint');
      span.append(el('kbd', 'key', h.key), el('kbd', 'pad', h.pad), h.text);
      foot.append(span);
    }
  }
  opts?.footerExtra?.(foot, ctx);
  foot.append(el('span', 'emblem', 'URR'));
  return foot;
}

/** Each screen owns its focus cursor. Only its mounted DOM holds widget listeners. */
export function screen(style: string, title: string, draw: (body: HTMLElement, ctx: Context) => void,
  back: (ctx: Context) => void = ctx => ctx.nav.pop(), opts?: ScreenOptions): Screen {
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
    if (opts?.backSfx !== false) ctx.playUiSfx?.('back');
    back(ctx);
  };
  return {
    opaque: opts?.opaque,
    onStart: opts?.onStart,
    mount(root, context) {
      ctx = context;
      ready = false;
      const prev = root.dataset.screen ?? '';
      const seamless = Boolean(opts?.seamlessFrom?.includes(prev));
      root.className = style;
      root.dataset.screen = style;
      body = el('article');
      body.addEventListener('focusin', e => {
        if (!ready || !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) || e.target.disabled) return;
        if (opts?.suppressMoveSfx?.(e.target)) return;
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
        if (opts?.suppressConfirmSfx?.(btn)) return;
        ctx.playUiSfx?.('confirm');
      });
      if (title) body.append(el('h1', '', title));
      root.append(body);
      if (!seamless) root.append(el('div', 'wipe'));
      draw(body, ctx);
      if (opts?.showFooter !== false) root.append(footer(goBack, ctx, opts));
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
      if (opts?.onNavigate?.(action, { body, all, active, cycle: cycleOption })) return;
      if (action === 'tabPrev' || action === 'tabNext') {
        const tabButtons = all.filter(b => b.closest('.tabs'));
        if (tabButtons.length) {
          const curIdx = Math.max(0, tabButtons.findIndex(b => b.classList.contains('active')));
          const nextTab = tabButtons[wrap(curIdx + (action === 'tabPrev' ? -1 : 1), tabButtons.length)];
          nextTab.click();
          nextTab.focus();
        }
        return;
      }
      const delta = action === 'up' || action === 'left' ? -1 : 1;
      if ((action === 'left' || action === 'right') && cycleOption(active, delta)) return;
      all[(all.indexOf(active) + delta + all.length) % all.length].focus();
    },
  };
}
