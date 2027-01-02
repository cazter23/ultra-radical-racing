import { applyStickSteer } from '../input/gamepad';
import { box, disc, group, ink, ivory, label, line, metalGradient, motion, plot, repeat, steel, ticks } from './settingsArt/primitives';
import { KEY_ACTIONS, type GamepadLayout, type KeyAction, type KeyBindings } from '../input/inputConfig';
import { formatKeyCode } from '../input/Keyboard';
import { PLAYER_ACCENTS, SPLIT_PLAYER_PRESETS } from '../input/splitBindings';

export const ACTION_LABELS: Record<KeyAction, string> = {
  throttle: 'Accelerate',
  brake: 'Brake / Reverse',
  steerLeft: 'Steer left',
  steerRight: 'Steer right',
  handbrake: 'Drift',
  nitro: 'Nitro',
  reset: 'Reset car',
  fx: 'Effects',
  mute: 'Mute audio',
};

export const PAD_LABELS: Record<GamepadLayout, Record<KeyAction, string>> = {
  standard: {
    throttle: 'RT', brake: 'LT', steerLeft: 'Left stick', steerRight: 'Left stick',
    handbrake: 'B / RB', nitro: 'A', reset: 'View', fx: 'Y', mute: '—',
  },
  classic: {
    throttle: 'A', brake: 'X', steerLeft: 'Left stick', steerRight: 'Left stick',
    handbrake: 'B / LB', nitro: 'RB', reset: 'View', fx: 'Y', mute: '—',
  },
  bumperNitro: {
    throttle: 'RT', brake: 'LT', steerLeft: 'Left stick', steerRight: 'Left stick',
    handbrake: 'RB / B', nitro: 'LB', reset: 'View', fx: 'Y', mute: '—',
  },
};

const MINT = '#2ce6ff';
const SIGNAL = '#ff396b';
const DARK = '#080f1d';
const PRIMARY: readonly KeyAction[] = ['throttle', 'brake', 'steerLeft', 'steerRight', 'handbrake', 'nitro'];

type KeySpec = readonly [code: string, label?: string, width?: number, height?: number];
interface Keycap {
  code: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

function keyRow(x: number, y: number, specs: readonly KeySpec[]): Keycap[] {
  return specs.map(([code, label = formatKeyCode(code), width = 1, height = 1]) => {
    const key = { code, label, x, y, w: width * 23 - 3, h: height * 21 - 3 };
    x += width * 23;
    return key;
  });
}

const letters = (row: string): KeySpec[] => Array.from(row, letter => [`Key${letter}`]);
const keys = [
  ...keyRow(10, 23, [['Backquote', '`'], ...Array.from('1234567890', (n): KeySpec => [`Digit${n}`]),
    ['Minus', '−'], ['Equal', '='], ['Backspace', 'Bksp', 2]]),
  ...keyRow(10, 44, [['Tab', 'Tab', 1.5], ...letters('QWERTYUIOP'), ['BracketLeft', '['],
    ['BracketRight', ']'], ['Backslash', '\\', 1.5]]),
  ...keyRow(10, 65, [['CapsLock', 'Caps', 1.75], ...letters('ASDFGHJKL'), ['Semicolon', ';'],
    ['Quote', "'"], ['Enter', 'Enter', 2.25]]),
  ...keyRow(10, 86, [['ShiftLeft', 'Shift', 2.25], ...letters('ZXCVBNM'), ['Comma', ','],
    ['Period', '.'], ['Slash', '/'], ['ShiftRight', 'Shift', 2.75]]),
  ...keyRow(10, 107, [['ControlLeft', 'Ctrl', 1.25], ['MetaLeft', '◆', 1.25], ['AltLeft', 'Alt', 1.25],
    ['Space', 'Space', 6.25], ['AltRight', 'Alt', 1.25], ['MetaRight', '◆', 1.25],
    ['ContextMenu', '≡', 1.25], ['ControlRight', 'Ctrl', 1.25]]),
  ...keyRow(360, 23, [['Insert', 'Ins'], ['Home', 'Hm'], ['PageUp', 'Pg↑']]),
  ...keyRow(360, 44, [['Delete', 'Del'], ['End', 'End'], ['PageDown', 'Pg↓']]),
  ...keyRow(383, 86, [['ArrowUp']]),
  ...keyRow(360, 107, [['ArrowLeft'], ['ArrowDown'], ['ArrowRight']]),
  ...keyRow(437, 23, [['NumLock', 'Num'], ['NumpadDivide', '/'], ['NumpadMultiply', '×'], ['NumpadSubtract', '−']]),
  ...keyRow(437, 44, [['Numpad7', '7'], ['Numpad8', '8'], ['Numpad9', '9'], ['NumpadAdd', '+', 1, 2]]),
  ...keyRow(437, 65, [['Numpad4', '4'], ['Numpad5', '5'], ['Numpad6', '6']]),
  ...keyRow(437, 86, [['Numpad1', '1'], ['Numpad2', '2'], ['Numpad3', '3'], ['NumpadEnter', '↵', 1, 2]]),
  ...keyRow(437, 107, [['Numpad0', '0', 2], ['NumpadDecimal', '.']]),
];

const escapeText = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function svg(label: string, drawing: string) {
  return `<svg viewBox="0 0 536 166" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg">
    <g font-family="monospace" font-weight="700">${drawing}</g>
  </svg>`;
}

function keyboardFrame() {
  return box(1,12,534,124,'#24334e',steel,7) +
    ticks(10,3,22) + label(524,10,'BAY 07   /   KEY MATRIX',MINT,9,'end') +
    `<rect x="3" y="16" width="530" height="116" rx="6" fill="${DARK}" fill-opacity=".82" stroke="#3c4e66"/>
    <path d="M10 137h104m308 0h104M10 140v-6m516 6v-6" fill="none" stroke="#3c4e66"/>`;
}

function keycap(
  key: Keycap, { color = '#3c4e66', fill = '#141e2e', ink = '#b8b4a8', opacity = 1, attributes = '' } = {},
) {
  const { x, y, w, h, label } = key;
  return `<g opacity="${opacity}">
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${fill}" stroke="${color}" ${attributes}/>
    <path d="M${x+2} ${y+h-2}h${w-4}" stroke="#050919" stroke-width="2" pointer-events="none"/>
    <path d="M${x+2} ${y+2}h${w-4}" stroke="${color}" opacity=".55" pointer-events="none"/>
    <text x="${x + w / 2}" y="${y + h / 2}" dominant-baseline="central" text-anchor="middle"
      font-size="10.5" fill="${ink}" pointer-events="none">${escapeText(label)}</text>
  </g>`;
}

export function renderKeyboardHighlight(bindings: KeyBindings, action: KeyAction | null): string {
  if (!action) return '';
  const code = bindings[action];
  const key = keys.find(key => key.code === code);
  const highlight = key ? keycap(key, {
    color: SIGNAL, fill: '#4a142a', ink: '#ff9db6', attributes: 'data-active="true"',
  }) : '';
  const keyLabel = formatKeyCode(code);
  const label = keyLabel.length > 30 ? `${keyLabel.slice(0, 29)}…` : keyLabel;
  return `${highlight}<rect x="78" y="141" width="380" height="21" rx="10" fill="${DARK}" stroke="${SIGNAL}"/>
    <text x="268" y="152" text-anchor="middle" dominant-baseline="central" font-size="11" fill="${SIGNAL}"
      >${ACTION_LABELS[action].toUpperCase()} · ${escapeText(label)}</text>`;
}

export function renderKeyboardSchematic(bindings: KeyBindings, activeAction: KeyAction | null = null): string {
  const drawnKeys = keys.map(key => {
    const action = KEY_ACTIONS.find(action => bindings[action] === key.code);
    if (!action) return keycap(key);
    const primary = PRIMARY.includes(action);
    return keycap(key, {
      color: primary ? MINT : '#4f9bb5',
      fill: primary ? '#113f52' : '#112a3a',
      ink: MINT,
      attributes: `data-key-action="${action}"`,
    });
  }).join('');
  return svg('Keyboard bindings', `${keyboardFrame()}${drawnKeys}
    <g class="controls-key-highlight" pointer-events="none">${renderKeyboardHighlight(bindings, activeAction)}</g>`);
}

export interface SplitSchematicOptions {
  playerCount?: number;
  p1Bindings?: KeyBindings;
}

export function renderSplitKeyboardSchematic(
  highlightPlayer?: number | null,
  opts?: SplitSchematicOptions,
): string {
  const count = Math.max(1, Math.min(SPLIT_PLAYER_PRESETS.length, opts?.playerCount ?? SPLIT_PLAYER_PRESETS.length));
  const owners = new Map<string, number>();
  for (let player = count - 1; player >= 0; player--) {
    const codes = player === 0 && opts?.p1Bindings
      ? [opts.p1Bindings.throttle, opts.p1Bindings.brake, opts.p1Bindings.steerLeft, opts.p1Bindings.steerRight,
        opts.p1Bindings.handbrake, opts.p1Bindings.nitro, opts.p1Bindings.reset]
      : (() => {
        const preset = SPLIT_PLAYER_PRESETS[player];
        return [...preset.throttle, ...preset.brake, ...preset.steerLeft, ...preset.steerRight,
          ...preset.handbrake, ...preset.nitro, preset.reset];
      })();
    for (const code of codes) owners.set(code, player);
  }
  const drawnKeys = keys.map(key => {
    const player = owners.get(key.code);
    if (player === undefined) return keycap(key);
    const accent = PLAYER_ACCENTS[player];
    return keycap(key, {
      color: accent,
      fill: `${accent}36`,
      ink: accent,
      opacity: highlightPlayer == null || highlightPlayer === player ? 1 : .28,
      attributes: `data-player="P${player + 1}"`,
    });
  }).join('');
  return svg(`Splitscreen keyboard zones for players 1 through ${count}`, keyboardFrame() + drawnKeys);
}

type PadControl = 'LT' | 'RT' | 'LB' | 'RB' | 'Left stick' | 'View' | 'Menu' | 'Y' | 'X' | 'B' | 'A';

interface PadOptions {
  stickDeadzone: number; steerCurve: number; activeAction?: KeyAction | null;
  focusedKey?: string; rumble?: boolean; strength?: number; trigger?: number;
}

function calibration(opts: PadOptions) {
  if (opts.activeAction) return '';
  const dz = opts.stickDeadzone;
  const panel = (title: string, body: string) => box(2,40,144,124,ink,steel,5) +
    label(74,56,title,MINT,11,'middle') + body;
  switch (opts.focusedKey) {
    case 'stickDeadzone':
      return panel('STICK DZ  '+dz+'%',disc(74,110,43,ink,MINT,2)+disc(74,110,31,ink,steel)+
        line('M29 110H119M74 65V155')+disc(74,110,43*dz/100,SIGNAL));
    case 'steerCurve':
      return panel('CURVE  '+opts.steerCurve.toFixed(1),line('M17 67V149H132M17 149L132 67')+
        group('translate(17 149)',line(plot(116,i=>-82*applyStickSteer(i/115,0,dz/100,opts.steerCurve)),MINT,2)));
    case 'triggerDeadzone':
      return panel('LT / RT   '+opts.trigger+'%',line('M23 76H104L126 111H105L77 94H23Z',MINT,2,steel)+
        disc(37,85,5,ink,ivory)+ticks(17,131,20)+box(17,117,115,9,MINT)+box(17,117,1.15*(opts.trigger??0),9,SIGNAL));
    case 'rumble':
    case 'rumbleStrength': {
      const strength = opts.rumble ? opts.strength??0 : 0;
      const motor = disc(0,0,12,ink,MINT)+disc(0,0,5,steel)+
        motion('pulse',repeat(Math.ceil(strength/25),i=>disc(0,0,14+i*3,'none',SIGNAL)));
      return group('translate(180 130)',motor)+group('translate(356 130)',motor)+
        label(268,145,opts.rumble?'RUMBLE '+strength+'%':'RUMBLE OFF',ivory,12,'middle')+
        box(211,151,114,5,steel)+box(211,151,1.14*strength,5,SIGNAL);
    }
    default: return '';
  }
}

export function renderGamepadSchematic(layout: GamepadLayout, opts: PadOptions): string {
  const hasPanel = !opts.activeAction && ['stickDeadzone', 'steerCurve', 'triggerDeadzone'].includes(opts.focusedKey ?? '');
  const labels = PAD_LABELS[layout];
  const actionOn = (control: PadControl) => KEY_ACTIONS.find(action => labels[action].split(' / ').includes(control));
  const color = (control: PadControl) => opts.activeAction && labels[opts.activeAction].split(' / ').includes(control)
    ? SIGNAL : MINT;
  const text = (x: number, y: number, label: string, ink = MINT, anchor = 'middle', size = 13) =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${ink}" font-size="${size}">${label}</text>`;
  const leader = (control: PadControl, fromX: number, fromY: number, row: number, side: 'left' | 'right') => {
    if (hasPanel && side === 'left' && row > 40) return '';
    const action = actionOn(control);
    const label = control === 'Left stick' ? 'STEER LEFT/RIGHT' : control === 'Menu' ? 'PAUSE'
      : action ? ACTION_LABELS[action].toUpperCase() : '—';
    const left = side === 'left';
    const ink = color(control);
    return `<g data-pad-callout="${control}">
      <path d="M${fromX} ${fromY}l${left ? -14 : 14} ${row - fromY}H${left ? 145 : 389}"
        fill="none" stroke="${ink}" stroke-opacity=".65"/>
      ${text(left ? 138 : 396, row + 4, label, ink, left ? 'end' : 'start')}
    </g>`;
  };
  const tab = (control: PadControl, x: number, y: number, width: number) =>
    `<g data-pad-control="${control}">
      <rect x="${x}" y="${y}" width="${width}" height="15" rx="4" fill="#141e2e" stroke="${color(control)}"/>
      ${text(x + width / 2, y + 11, control, color(control), 'middle', 10)}
    </g>`;
  const face = (control: PadControl, x: number, y: number) =>
    `<g data-pad-control="${control}"><circle cx="${x}" cy="${y}" r="8" fill="#141e2e" stroke="${color(control)}"/>
      ${text(x, y + 3.5, control, color(control), 'middle', 10)}</g>`;
  const deadzone = Math.max(0, Math.min(100, opts.stickDeadzone));
  return svg('Gamepad bindings and steering response', `
    ${metalGradient('pad-metal')}<path d="M175 38H361M175 35v6m186-6v6" stroke="#3c4e66"/>
    ${tab('LT', 189, 3, 44)}${tab('LB', 189, 21, 44)}${tab('RT', 303, 3, 44)}${tab('RB', 303, 21, 44)}
    ${leader('LT', 189, 11, 11, 'left')}${leader('LB', 189, 28, 29, 'left')}
    ${leader('RT', 347, 11, 11, 'right')}${leader('RB', 347, 28, 29, 'right')}
    <path d="M197 46C178 47 169 62 164 84l-10 43c-7 32 21 45 40 22l25-29h98l25 29
      c19 23 47 10 40-22l-10-43c-5-22-14-37-33-38Z" fill="url(#urr-art-pad-metal)" fill-opacity=".98" stroke="#5a7390"/>
    ${repeat(9,i=>line(`M${161+i} ${134-i*5}l22 11M${375-i} ${134-i*5}l-22 11`,steel,2))}
    <path d="M182 58h172M221 120l7-9h80l7 9" fill="none" stroke="#2b3b52"/>
    <g data-pad-control="Left stick" stroke="${color('Left stick')}">
      <circle cx="205" cy="78" r="18" fill="#141e2e"/><path d="M192 78h26m-13-13v26" opacity=".45"/>
      <circle data-deadzone cx="205" cy="78" r="${18 * deadzone / 100}" fill="none" stroke="${SIGNAL}"
        stroke-dasharray="2 1"/>
    </g>
    <path d="M222 95h8v8h8v8h-8v8h-8v-8h-8v-8h8Z" fill="#141e2e" stroke="#6d84a0"/>
    <circle cx="303" cy="107" r="12" fill="#141e2e" stroke="#6d84a0"/>
    <circle cx="303" cy="107" r="7" fill="none" stroke="#3c4e66"/>
    ${tab('View', 226, 64, 32)}${tab('Menu', 263, 64, 32)}
    ${face('Y', 331, 63)}${face('X', 315, 79)}${face('B', 347, 79)}${face('A', 331, 95)}
    ${leader('Left stick', 187, 78, 68, 'left')}
    ${text(138, 88, `DZ ${deadzone}% · CURVE ${opts.steerCurve.toFixed(1)}`, SIGNAL, 'end', 12)}
    ${leader('View', 243, 79, 116, 'left')}${leader('Menu', 279, 79, 143, 'left')}
    ${leader('Y', 339, 61, 49, 'right')}${leader('B', 355, 79, 72, 'right')}
    ${leader('A', 339, 96, 96, 'right')}${leader('X', 319, 86, 124, 'right')}${calibration(opts)}`);
}
