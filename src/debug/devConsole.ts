// Stylized in-game drop-down Developer Console ("URR // OVERRIDE DECK").
// Lazy-builds its DOM on first Backquote press, persists history in sessionStorage,
// isolates keyboard input without pausing the active race, and delegates execution to consoleCommands.ts.
import { setKeyboardCaptured } from '../input/Keyboard';
import {
  executeConsoleCommand,
  getAutocomplete,
  type CompletionResult,
  type ConsoleBridge,
  type ConsoleLine,
  type ConsoleLineKind,
} from './consoleCommands';

const HISTORY_KEY = 'urr.console.history.v1';
const MAX_HISTORY = 80;
const MAX_LOG_LINES = 200;
const MAX_VISIBLE_PILLS = 12;

const LINE_TAGS: Readonly<Record<ConsoleLineKind, string>> = {
  cmd: '>',
  ok: 'OK',
  info: 'INFO',
  warn: 'WARN',
  err: 'ERR',
};

export interface DevConsoleHandle {
  open(): void;
  close(): void;
  toggle(): void;
  isOpen(): boolean;
  log(kind: ConsoleLineKind, text: string): void;
  execute(command: string): Promise<void>;
  refreshContext(): void;
  dispose(): void;
}

interface ConsoleDom {
  root: HTMLElement;
  chips: HTMLDivElement;
  logEl: HTMLDivElement;
  input: HTMLInputElement;
  ghostTyped: HTMLSpanElement;
  ghostSuffix: HTMLSpanElement;
  pills: HTMLDivElement;
}

function isExternalTextField(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  if (el.closest?.('#urr-console')) return false;
  if (el.isContentEditable) return true;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName ?? '')) return true;
  return Boolean(el.closest?.('.lil-gui'));
}

function loadHistory(): string[] {
  try {
    if (typeof sessionStorage === 'undefined') return [];
    const raw = sessionStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).slice(-MAX_HISTORY);
  } catch {
    return [];
  }
}

function saveHistory(history: readonly string[]): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(-MAX_HISTORY)));
  } catch {
    /* Ignore private-mode / quota errors. */
  }
}

function shouldAppendSpace(token: string): boolean {
  return !token.endsWith('.');
}

export function createDevConsole(bridge: ConsoleBridge): DevConsoleHandle {
  let dom: ConsoleDom | null = null;
  let opened = false;
  let disposed = false;
  let chipTimer: ReturnType<typeof setInterval> | null = null;

  const history = loadHistory();
  let historyIndex = history.length;
  let draftInput = '';
  const logLines: ConsoleLine[] = [
    { kind: 'info', text: 'URR Override Deck ready. Type "help" for commands, Tab to complete.' },
  ];

  let lastCompletion: CompletionResult = { replaceStart: 0, matches: [], inlineSuffix: '', commonPrefix: '' };
  let cycleMatches: readonly string[] = [];
  let cycleReplaceStart = 0;
  let cycleIndex = -1;

  function resetCycle(): void {
    cycleMatches = [];
    cycleReplaceStart = 0;
    cycleIndex = -1;
  }

  function renderLog(): void {
    if (!dom) return;
    dom.logEl.replaceChildren();
    for (const line of logLines) {
      const row = document.createElement('div');
      row.className = `dc-line dc-line--${line.kind}`;
      const tag = document.createElement('span');
      tag.className = 'dc-tag';
      tag.textContent = LINE_TAGS[line.kind];
      const text = document.createElement('span');
      text.className = 'dc-text';
      text.textContent = line.text;
      row.append(tag, text);
      dom.logEl.append(row);
    }
    dom.logEl.scrollTop = dom.logEl.scrollHeight;
  }

  function appendLine(kind: ConsoleLineKind, text: string): void {
    logLines.push({ kind, text });
    if (logLines.length > MAX_LOG_LINES) {
      logLines.splice(0, logLines.length - MAX_LOG_LINES);
    }
    renderLog();
  }

  function refreshContext(): void {
    if (!dom) return;
    const items = bridge.getContextChips();
    dom.chips.replaceChildren();
    for (const item of items) {
      const chip = document.createElement('span');
      chip.className = `dc-chip${item.tone ? ` dc-chip--${item.tone}` : ''}`;
      const inner = document.createElement('span');
      inner.textContent = item.label;
      chip.append(inner);
      dom.chips.append(chip);
    }
  }

  function applyCompletion(value: string, replaceStart: number, addTrailingSpace: boolean): void {
    if (!dom) return;
    const prefix = dom.input.value.slice(0, replaceStart);
    const suffix = addTrailingSpace && shouldAppendSpace(value) ? ' ' : '';
    dom.input.value = `${prefix}${value}${suffix}`;
    dom.input.setSelectionRange?.(dom.input.value.length, dom.input.value.length);
  }

  function updateAutocomplete(keepCycle = false): void {
    if (!dom) return;
    if (!keepCycle) resetCycle();
    const val = dom.input.value;
    lastCompletion = getAutocomplete(val, bridge);
    dom.ghostTyped.textContent = val;
    dom.ghostSuffix.textContent = val.length > 0 ? lastCompletion.inlineSuffix : '';

    const activeMatches = cycleMatches.length > 0 ? cycleMatches : lastCompletion.matches;
    const activeStart = cycleMatches.length > 0 ? cycleReplaceStart : lastCompletion.replaceStart;
    const showPills = val.trim().length > 0 && activeMatches.length > 1;
    dom.pills.hidden = !showPills;
    dom.pills.replaceChildren();
    if (!showPills) return;

    const visible = activeMatches.slice(0, MAX_VISIBLE_PILLS);
    visible.forEach((match, idx) => {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = `dc-pill${idx === cycleIndex ? ' active' : ''}`;
      pill.textContent = match;
      pill.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        resetCycle();
        applyCompletion(match, activeStart, true);
        updateAutocomplete();
        dom?.input.focus();
      });
      dom!.pills.append(pill);
    });
    if (activeMatches.length > MAX_VISIBLE_PILLS) {
      const more = document.createElement('span');
      more.className = 'dc-pill-more';
      more.textContent = `+${activeMatches.length - MAX_VISIBLE_PILLS} more`;
      dom.pills.append(more);
    }
  }

  function handleTab(backwards: boolean): void {
    if (!dom) return;
    if (cycleMatches.length > 1) {
      cycleIndex = (cycleIndex + (backwards ? -1 : 1) + cycleMatches.length) % cycleMatches.length;
      applyCompletion(cycleMatches[cycleIndex], cycleReplaceStart, false);
      updateAutocomplete(true);
      return;
    }

    const comp = getAutocomplete(dom.input.value, bridge);
    if (comp.matches.length === 0) return;

    if (comp.matches.length === 1) {
      applyCompletion(comp.matches[0], comp.replaceStart, true);
      updateAutocomplete();
      return;
    }

    const typedToken = dom.input.value.slice(comp.replaceStart);
    if (comp.commonPrefix.length > typedToken.length) {
      applyCompletion(comp.commonPrefix, comp.replaceStart, false);
      updateAutocomplete();
      return;
    }

    cycleMatches = comp.matches;
    cycleReplaceStart = comp.replaceStart;
    cycleIndex = backwards ? comp.matches.length - 1 : 0;
    applyCompletion(cycleMatches[cycleIndex], cycleReplaceStart, false);
    updateAutocomplete(true);
  }

  function navigateHistory(delta: -1 | 1): void {
    if (!dom || history.length === 0) return;
    resetCycle();
    if (historyIndex === history.length && delta === -1) {
      draftInput = dom.input.value;
    }
    const next = Math.max(0, Math.min(history.length, historyIndex + delta));
    if (next === historyIndex) return;
    historyIndex = next;
    dom.input.value = historyIndex === history.length ? draftInput : history[historyIndex];
    dom.input.setSelectionRange?.(dom.input.value.length, dom.input.value.length);
    updateAutocomplete();
  }

  async function runInput(raw: string): Promise<void> {
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (history[history.length - 1] !== trimmed) {
      history.push(trimmed);
      if (history.length > MAX_HISTORY) history.splice(0, history.length - MAX_HISTORY);
      saveHistory(history);
    }
    historyIndex = history.length;
    draftInput = '';
    resetCycle();

    appendLine('cmd', trimmed);
    const result = await executeConsoleCommand(trimmed, bridge);
    if (disposed) return;
    if (result.clear) {
      logLines.length = 0;
      renderLog();
    } else {
      for (const line of result.lines) appendLine(line.kind, line.text);
    }
    refreshContext();
  }

  function ensureDom(): ConsoleDom {
    if (dom) return dom;
    const root = document.createElement('section');
    root.id = 'urr-console';
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', 'Developer Console');
    root.setAttribute('aria-hidden', 'true');

    const deck = document.createElement('div');
    deck.className = 'dc-deck';

    const header = document.createElement('header');
    header.className = 'dc-header';
    const brand = document.createElement('div');
    brand.className = 'dc-brand';
    const pulse = document.createElement('span');
    pulse.className = 'dc-pulse';
    const title = document.createElement('span');
    title.textContent = 'URR // ';
    const accent = document.createElement('span');
    accent.className = 'dc-brand-accent';
    accent.textContent = 'OVERRIDE DECK';
    brand.append(pulse, title, accent);

    const chips = document.createElement('div');
    chips.className = 'dc-chips';

    const hint = document.createElement('div');
    hint.className = 'dc-hint';
    hint.textContent = 'TAB COMPLETE · ↑↓ HISTORY · ` / ESC CLOSE';
    header.append(brand, chips, hint);

    const logEl = document.createElement('div');
    logEl.className = 'dc-log';

    const promptWrap = document.createElement('div');
    promptWrap.className = 'dc-prompt-wrap';
    const chevron = document.createElement('span');
    chevron.className = 'dc-chevron';
    chevron.textContent = '›';

    const stack = document.createElement('div');
    stack.className = 'dc-input-stack';

    const ghost = document.createElement('div');
    ghost.className = 'dc-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    const ghostTyped = document.createElement('span');
    const ghostSuffix = document.createElement('span');
    ghostSuffix.className = 'dc-ghost-suffix';
    ghost.append(ghostTyped, ghostSuffix);

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'dc-input';
    input.spellcheck = false;
    input.autocomplete = 'off';
    input.placeholder = 'help · track c1 · car vector-s · tp +200 · set RENDER.exposure 1.2';

    stack.append(ghost, input);
    promptWrap.append(chevron, stack);

    const pills = document.createElement('div');
    pills.className = 'dc-pills';
    pills.hidden = true;

    deck.append(header, logEl, promptWrap, pills);
    root.append(deck);
    document.body.append(root);

    input.addEventListener('input', () => {
      historyIndex = history.length;
      updateAutocomplete();
    });

    input.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        handleTab(e.shiftKey);
        return;
      }
      if (e.code === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        navigateHistory(-1);
        return;
      }
      if (e.code === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        navigateHistory(1);
        return;
      }
      if (e.code === 'Enter' || e.code === 'NumpadEnter') {
        e.preventDefault();
        e.stopPropagation();
        const cmd = input.value;
        input.value = '';
        updateAutocomplete();
        void runInput(cmd);
      }
    });

    dom = { root, chips, logEl, input, ghostTyped, ghostSuffix, pills };
    renderLog();
    refreshContext();
    return dom;
  }

  function open(): void {
    if (disposed || opened) return;
    const ui = ensureDom();
    opened = true;
    setKeyboardCaptured(true);
    refreshContext();
    ui.root.classList.add('open');
    ui.root.setAttribute('aria-hidden', 'false');
    ui.input.focus();
    updateAutocomplete();
    if (!chipTimer) {
      chipTimer = setInterval(() => {
        if (opened && !disposed) refreshContext();
      }, 250);
    }
  }

  function close(): void {
    if (!opened) return;
    opened = false;
    setKeyboardCaptured(false);
    if (chipTimer) {
      clearInterval(chipTimer);
      chipTimer = null;
    }
    if (dom) {
      dom.root.classList.remove('open');
      dom.root.setAttribute('aria-hidden', 'true');
      dom.input.blur();
    }
  }

  function toggle(): void {
    if (opened) close();
    else open();
  }

  const onWindowKeyDown = (e: KeyboardEvent) => {
    if (disposed) return;
    if (e.code === 'Backquote' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      if (!opened && (isExternalTextField(e.target) || isExternalTextField(document.activeElement))) {
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      toggle();
      return;
    }
    if (!opened) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
      return;
    }
    // Keep console open & isolated even if focus moved outside the input box (e.g. clicking a log line).
    if (dom && document.activeElement !== dom.input && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.code === 'Tab') {
        e.preventDefault();
        e.stopImmediatePropagation();
        dom.input.focus();
        handleTab(e.shiftKey);
        return;
      }
      if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        e.preventDefault();
        e.stopImmediatePropagation();
        dom.input.focus();
        navigateHistory(e.code === 'ArrowUp' ? -1 : 1);
        return;
      }
      if (e.key.length === 1 || e.code === 'Backspace') {
        dom.input.focus();
      }
    }
  };

  window.addEventListener('keydown', onWindowKeyDown, true);

  return {
    open,
    close,
    toggle,
    isOpen: () => opened,
    log(kind, text) {
      appendLine(kind, text);
    },
    async execute(command) {
      ensureDom();
      await runInput(command);
    },
    refreshContext,
    dispose() {
      if (disposed) return;
      disposed = true;
      close();
      window.removeEventListener('keydown', onWindowKeyDown, true);
      dom?.root.remove();
      dom = null;
    },
  };
}
