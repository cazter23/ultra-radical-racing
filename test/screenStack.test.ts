import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Action } from '../src/input/menu';
import { pause } from '../src/ui/screens';
import { closeActiveRelay, setRelay } from '../src/ui/screens/mpSession';
import { createOnlineResultsFooter } from '../src/ui/screens/onlineResultsFooter';
import { ScreenStack, type Context, type Screen } from '../src/ui/stack';
import { button, el, option, screen } from '../src/ui/widgets';

type Listener = (event: Record<string, unknown>) => void;

class FakeClassList {
  private set = new Set<string>();
  syncFrom(cls: string) {
    this.set = new Set(cls.split(/\s+/).filter(Boolean));
  }
  toString() {
    return [...this.set].join(' ');
  }
  add(...tokens: string[]) {
    for (const t of tokens) if (t) this.set.add(t);
  }
  remove(...tokens: string[]) {
    for (const t of tokens) this.set.delete(t);
  }
  toggle(token: string, force?: boolean) {
    const next = force ?? !this.set.has(token);
    if (next) this.set.add(token);
    else this.set.delete(token);
    return next;
  }
  contains(token: string) {
    return this.set.has(token);
  }
}

class FakeStyle {
  private props = new Map<string, string>();
  setProperty(k: string, v: string) { this.props.set(k, v); }
  getPropertyValue(k: string) { return this.props.get(k) ?? ''; }
  removeProperty(k: string) { this.props.delete(k); }
}

function matchesSimple(node: FakeElement, selector: string): boolean {
  const sel = selector.trim();
  if (!sel) return false;
  if (sel.includes(',')) return sel.split(',').some(part => matchesSimple(node, part));
  if (sel.includes(':not([tabindex="-1"])') && node.tabIndex === -1) return false;
  if (sel.includes(':enabled') && node.disabled) return false;
  const base = sel.replace(/:enabled/g, '').replace(/:not\(\[tabindex="-1"\]\)/g, '');
  if (base === '[hidden]') return node.hidden;
  const tagMatch = /^([a-z0-9]+)/i.exec(base);
  if (tagMatch && node.tagName.toLowerCase() !== tagMatch[1].toLowerCase()) return false;
  const classes = [...base.matchAll(/\.([a-z0-9_-]+)/gi)].map(m => m[1]);
  for (const cls of classes) if (!node.classList.contains(cls)) return false;
  return true;
}

class FakeElement {
  id = '';
  tagName: string;
  children: (FakeElement | FakeText)[] = [];
  parentElement: FakeElement | null = null;
  hidden = false;
  disabled = false;
  tabIndex = 0;
  dataset: Record<string, string> = {};
  style = new FakeStyle();
  classList = new FakeClassList();
  textContent = '';
  onclick: ((e: unknown) => void) | null = null;
  onmousedown: ((e: unknown) => void) | null = null;
  private listeners = new Map<string, Listener[]>();
  private attrs = new Map<string, string>();

  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }
  get className() { return this.classList.toString(); }
  set className(val: string) { this.classList.syncFrom(val); }

  append(...nodes: (FakeElement | FakeText | string)[]) {
    for (const n of nodes) {
      if (typeof n === 'string') {
        const t = new FakeText(n);
        t.parentElement = this;
        this.children.push(t);
      } else {
        n.parentElement = this;
        this.children.push(n);
      }
    }
  }
  replaceChildren(...nodes: (FakeElement | FakeText | string)[]) {
    for (const c of this.children) c.parentElement = null;
    this.children = [];
    this.append(...nodes);
  }
  remove() {
    if (!this.parentElement) return;
    const idx = this.parentElement.children.indexOf(this);
    if (idx >= 0) this.parentElement.children.splice(idx, 1);
    this.parentElement = null;
  }
  contains(target: unknown): boolean {
    if (target === this) return true;
    for (const c of this.children) {
      if (c instanceof FakeElement && c.contains(target)) return true;
    }
    return false;
  }
  setAttribute(k: string, v: string) { this.attrs.set(k, v); }
  hasAttribute(k: string) { return this.attrs.has(k); }
  getAttributeNames() { return [...this.attrs.keys()]; }
  matches(selector: string) { return matchesSimple(this, selector); }
  closest(selector: string): FakeElement | null {
    let cur: FakeElement | null = this;
    while (cur) {
      if (matchesSimple(cur, selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }
  querySelectorAll(selector: string): FakeElement[] {
    const out: FakeElement[] = [];
    const walk = (node: FakeElement) => {
      for (const c of node.children) {
        if (c instanceof FakeElement) {
          if (matchesSimple(c, selector)) out.push(c);
          walk(c);
        }
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector: string): FakeElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  addEventListener(type: string, fn: Listener) {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }
  dispatch(type: string, extra: Record<string, unknown> = {}) {
    const event = { target: this, preventDefault: () => {}, ...extra };
    let cur: FakeElement | null = this;
    while (cur) {
      for (const fn of cur.listeners.get(type) ?? []) fn(event);
      cur = cur.parentElement;
    }
  }
  focus() {
    (globalThis as unknown as { document: { activeElement: FakeElement | null } }).document.activeElement = this;
    this.dispatch('focusin');
  }
  click() {
    if (this.disabled) return;
    this.onclick?.({ target: this });
    this.dispatch('click');
  }
}

class FakeText {
  parentElement: FakeElement | null = null;
  constructor(public data: string) {}
}

class FakeButtonElement extends FakeElement {
  constructor() { super('button'); }
}

class FakeInputElement extends FakeElement {
  constructor() { super('input'); }
}

function makeFakeDocument() {
  const body = new FakeElement('body');
  const doc = {
    body,
    activeElement: null as FakeElement | null,
    createElement(tag: string) {
      if (tag === 'button') return new FakeButtonElement();
      if (tag === 'input') return new FakeInputElement();
      return new FakeElement(tag);
    },
    createTextNode(text: string) { return new FakeText(text); },
  };
  return doc;
}

function makeContext(overrides: Partial<Context> = {}): Context {
  return {
    nav: {} as ScreenStack,
    players: [],
    device: 'keyboard',
    mode: {} as Context['mode'],
    trackId: 'test',
    options: {},
    dev: false,
    freeAll: false,
    settings: {} as Context['settings'],
    garage: {} as Context['garage'],
    saveGarage: () => {},
    applySettings: () => {},
    preview: () => {},
    start: () => {},
    home: () => {},
    resume: () => {},
    retry: () => {},
    ...overrides,
  };
}

describe('ScreenStack & declarative screen()', () => {
  let fakeDoc: ReturnType<typeof makeFakeDocument>;

  beforeEach(() => {
    fakeDoc = makeFakeDocument();
    vi.stubGlobal('document', fakeDoc);
    vi.stubGlobal('Element', FakeElement);
    vi.stubGlobal('HTMLElement', FakeElement);
    vi.stubGlobal('HTMLButtonElement', FakeButtonElement);
    vi.stubGlobal('HTMLInputElement', FakeInputElement);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('mounts ScreenStack into a custom container and reports active screen + opaque flag', () => {
    const container = fakeDoc.createElement('div');
    const changes: Array<{ style: string; screen?: Screen; opaque: boolean }> = [];
    let ctx!: Context;
    const stack = new ScreenStack(
      () => ctx,
      (style, active) => changes.push({ style, screen: active, opaque: Boolean(active?.opaque) }),
      container as unknown as HTMLElement,
    );
    ctx = makeContext({ nav: stack });

    expect(fakeDoc.body.children).toHaveLength(0);
    expect(container.children).toHaveLength(1);

    const log: string[] = [];
    const s1: Screen = {
      opaque: false,
      mount: (r) => { r.className = 'alpha'; log.push('s1:mount'); },
      unmount: () => log.push('s1:unmount'),
      onInput: () => {},
    };
    const s2: Screen = {
      opaque: true,
      mount: (r) => { r.className = 'beta'; log.push('s2:mount'); },
      unmount: () => log.push('s2:unmount'),
      onInput: () => {},
    };
    const s3: Screen = {
      opaque: false,
      mount: (r) => { r.className = 'gamma'; log.push('s3:mount'); },
      unmount: () => log.push('s3:unmount'),
      onInput: () => {},
    };

    stack.push(s1);
    stack.push(s2);
    stack.replace(s3);
    stack.pop();
    stack.clear();
    stack.dispose();

    expect(changes.map(c => [c.style, c.opaque])).toEqual([
      ['alpha', false],
      ['beta', true],
      ['gamma', false],
      ['alpha', false],
      ['', false],
      ['', false],
    ]);
    expect(changes[0].screen).toBe(s1);
    expect(changes[1].screen).toBe(s2);
    expect(changes[4].screen).toBeUndefined();
    expect(container.children).toHaveLength(0);
    expect(log).toEqual([
      's1:mount',
      's1:unmount', 's2:mount',
      's2:unmount', 's3:mount',
      's3:unmount', 's1:mount',
      's1:unmount',
    ]);
  });

  it('honors showFooter, seamlessFrom, footerExtra, backSfx, and SFX suppression hooks', () => {
    const sfx: string[] = [];
    const container = fakeDoc.createElement('div');
    let ctx!: Context;
    const stack = new ScreenStack(() => ctx, undefined, container as unknown as HTMLElement);
    ctx = makeContext({ nav: stack, playUiSfx: (cue) => sfx.push(cue) });

    const root = container.children[0] as FakeElement;
    const noFooter = screen('alpha', 'Alpha', (body) => {
      body.append(button('Go', () => {}));
    }, undefined, { showFooter: false, seamlessFrom: ['beta'] });

    stack.push(noFooter);
    expect(root.querySelector('footer')).toBeNull();
    expect(root.querySelector('.wipe')).not.toBeNull();

    const withHooks = screen('beta', 'Beta', (body) => {
      const cardBox = el('div', 'cards');
      const cardBtn = button('Card', () => {});
      const plainBtn = button('Plain', () => {});
      cardBox.append(cardBtn);
      body.append(cardBox, plainBtn);
    }, () => {}, {
      backSfx: false,
      backLabel: 'Leave',
      hints: [{ key: 'Q', pad: 'LB', text: 'Swap' }],
      footerExtra: (foot) => {
        foot.append(el('span', 'extra-slot', 'Extra'));
      },
      suppressMoveSfx: (target) => Boolean(target.closest('.cards')),
      suppressConfirmSfx: (btn) => Boolean(btn.closest('.cards')),
    });

    stack.replace(withHooks);
    expect(root.querySelector('footer')).not.toBeNull();
    expect(root.querySelector('.extra-slot')).not.toBeNull();
    expect(root.querySelector('.foot-hint')).not.toBeNull();

    // Move & confirm inside .cards are suppressed; plain button still fires SFX.
    const article = root.querySelector('article')!;
    const cardBtn = root.querySelector('.cards')!.querySelector('button')!;
    const plainBtn = article.querySelectorAll('button')[1];
    sfx.length = 0;
    cardBtn.focus();
    cardBtn.click();
    expect(sfx).toEqual([]);

    plainBtn.focus();
    plainBtn.click();
    expect(sfx).toEqual(['move', 'confirm']);

    // backSfx: false suppresses the 'back' cue.
    sfx.length = 0;
    withHooks.onInput('back');
    expect(sfx).toEqual([]);

    // Transitioning back to alpha from beta omits .wipe via seamlessFrom.
    stack.replace(noFooter);
    expect(root.querySelector('.wipe')).toBeNull();

    stack.dispose();
  });

  it('delegates navigation to onNavigate and falls through to default linear/cycle nav when false', () => {
    const container = fakeDoc.createElement('div');
    let ctx!: Context;
    const stack = new ScreenStack(() => ctx, undefined, container as unknown as HTMLElement);
    ctx = makeContext({ nav: stack });

    const seen: Action[] = [];
    let currentOpt = 'a';
    const scr = screen('custom', 'Custom', (body) => {
      const opt = option('Mode', ['a', 'b', 'c'] as const, currentOpt, (v) => { currentOpt = v; });
      const go = button('Go', () => {});
      body.append(opt, go);
    }, undefined, {
      onNavigate(action, { active, cycle }) {
        seen.push(action);
        if (action === 'right') return cycle(active, 1);
        return false;
      },
    });

    stack.push(scr);
    const root = container.children[0] as FakeElement;
    const [optBtn, goBtn] = root.querySelector('article')!.querySelectorAll('button');
    expect(fakeDoc.activeElement).toBe(optBtn);

    // Handled by onNavigate via cycle helper.
    scr.onInput('right');
    expect(currentOpt).toBe('b');
    expect(fakeDoc.activeElement).toBe(optBtn);

    // Returns false -> falls through to default linear focus movement.
    scr.onInput('down');
    expect(fakeDoc.activeElement).toBe(goBtn);

    // Still falls through to default linear focus movement.
    scr.onInput('up');
    expect(fakeDoc.activeElement).toBe(optBtn);

    expect(seen).toEqual(['right', 'down', 'up']);
    stack.dispose();
  });

  it('wires pause() onStart and backSfx: false declaratively', () => {
    let resumes = 0;
    const sfx: string[] = [];
    const container = fakeDoc.createElement('div');
    let ctx!: Context;
    const stack = new ScreenStack(() => ctx, undefined, container as unknown as HTMLElement);
    ctx = makeContext({
      nav: stack,
      playUiSfx: (cue) => sfx.push(cue),
      resume: () => { resumes++; },
    });

    const p = pause();
    stack.push(p);
    expect(p.onStart?.(ctx)).toBe(true);
    expect(resumes).toBe(1);

    p.onInput('back');
    expect(resumes).toBe(2);
    expect(sfx).toEqual([]);
    stack.dispose();
  });

  it('keeps src/ui/widgets.ts free of screen-specific class-name branches', () => {
    const source = fs.readFileSync(path.resolve('src/ui/widgets.ts'), 'utf8');
    expect(source).not.toMatch(/style\s*===|style\.includes\(|style\s*!==/);
    expect(source).not.toMatch(/['"`](picker|settings|split-setup|pause|title|home)['"`]/);
  });

  it('syncs Host rematch availability in createOnlineResultsFooter and unsubscribes on dispose', () => {
    const listeners = new Set<(msg: { type: string }) => void>();
    const relay = {
      isHost: true,
      roomState: { peers: [{ id: 'a' }, { id: 'b' }] },
      onJson(fn: (msg: { type: string }) => void) {
        listeners.add(fn);
        return () => { listeners.delete(fn); };
      },
      onClose: () => () => {},
      sendJson: vi.fn(),
      close: vi.fn(),
    };
    const ctx = makeContext();
    setRelay(relay as never, ctx, {
      openLobby: () => ({ mount() {}, unmount() {}, onInput() {} }),
      openRoom: () => ({ mount() {}, unmount() {}, onInput() {} }),
    });
    const baseListeners = listeners.size;
    try {
      const footer = createOnlineResultsFooter(ctx);
      const listSection = footer.nodes.at(-1) as unknown as FakeElement;
      const rematchBtn = listSection.querySelectorAll('button')[0];
      expect(rematchBtn.disabled).toBe(false);
      expect(listeners.size).toBe(baseListeners + 1);

      // Peer leaves -> rematch disables live.
      relay.roomState.peers = [{ id: 'a' }];
      for (const fn of listeners) fn({ type: 'peer:left' });
      expect(rematchBtn.disabled).toBe(true);

      // Dispose removes the footer's relay listener so later messages have no effect.
      footer.dispose();
      expect(listeners.size).toBe(baseListeners);
      relay.roomState.peers = [{ id: 'a' }, { id: 'b' }];
      for (const fn of listeners) fn({ type: 'room:state' });
      expect(rematchBtn.disabled).toBe(true);
    } finally {
      closeActiveRelay();
    }
  });
});
