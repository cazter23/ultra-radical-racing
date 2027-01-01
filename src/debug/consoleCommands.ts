// Node-safe Developer Console command registry, execution engine, and autocomplete.
// Zero DOM/Three.js/WebGL dependencies so every command and edge case is unit-testable in Node.
import type { RaceDifficulty } from '../ai/aiConfig';
import { AUDIO } from '../audio/audioConfig';
import { ROSTER } from '../car/cars';
import { FX } from '../game/fx';
import type { RaceMode } from '../game/raceSetup';
import { TIME_TRIAL } from '../game/timeTrialConfig';
import { GFX_PRESETS, type GfxPreset } from '../render/gpuClass';
import { BIOME_THEME_IDS, LOOK_PRESET_IDS, type LookPresetId } from '../render/lookPresets';
import { RENDER } from '../render/renderConfig';
import { TRACKS } from '../tracks/registry';
import {
  BOOL_ARGS,
  completeConfigPath,
  CONFIG_NAMESPACE_NAMES,
  DIFFICULTIES,
  formatConfigDump,
  formatCurrency,
  formatNumber,
  MODES,
  PAINT_SHORT_IDS,
  parseBoolArg,
  parseFiniteNumber,
  parseTypedConfigValue,
  resolveCarId,
  resolveConfigPath,
  resolveLookPreset,
  resolvePaintOption,
  resolveRaceMode,
  resolveTrackAlias,
  tokenizeCommand,
  TRACK_SHORT_ALIASES,
  type ConsoleLine,
  type ConsoleLineKind,
} from './consoleConfig';

export {
  resolveCarId,
  resolveConfigPath,
  resolvePaintOption,
  resolveTrackAlias,
  tokenizeCommand,
  type ConsoleLine,
  type ConsoleLineKind,
};

export interface ConsoleContextChip {
  readonly label: string;
  readonly tone?: 'accent' | 'neutral' | 'warn' | 'hot';
}

export interface ConsoleResult {
  readonly lines: ConsoleLine[];
  readonly clear?: boolean;
}

export interface ConsoleBridge {
  getContextChips(): ConsoleContextChip[];
  isInRace(): boolean;
  isOnline(): boolean;
  getPlayerTrackPos(): { s: number; trackLength: number } | null;
  getPlayerStats(): Record<string, unknown> | null;

  switchTrack(trackId: string): Promise<string> | string;
  switchCar(carId: string): Promise<string> | string;
  switchPaint(paintId: string): Promise<string> | string;
  setLook(look: LookPresetId): string;
  setMode(mode: RaceMode): Promise<string> | string;
  setDifficulty(difficulty: RaceDifficulty): Promise<string> | string;
  setRivals(count: number): Promise<string> | string;
  setLaps(laps: number): Promise<string> | string;
  restartRace(): string;
  goMenu(): string;

  teleport(s: number, lateral: number): { s: number; lateral: number };
  setSpeed(kmh: number): number;
  setNitro(fraction: number): number;
  setAutopilot(enabled?: boolean): boolean;
  advanceLap(): { lap: number; completedLaps: number; totalLaps: number | null; finished: boolean } | null;
  finishRace(): boolean;
  getTimeScale(): number;
  setTimeScale(scale: number): number;

  getCash(): number;
  setCash(nextCash: number): number;
  unlockAll(): boolean;
  getGhostCount(): number;
  clearGhosts(): number;
  resetSave(): void;

  setGfx(preset: GfxPreset): string;
  getFpsEnabled(): boolean;
  setFpsEnabled(enabled: boolean): boolean;
  setOverlay(enabled?: boolean): Promise<boolean> | boolean;
  setGui(enabled?: boolean): Promise<boolean> | boolean;
  setMute(muted: boolean): boolean;
  onConfigMutated?(namespace: string, key: string): void;
}

export type CommandGroup = 'scene' | 'race' | 'garage' | 'system';

export interface CommandSpec {
  readonly name: string;
  readonly aliases?: readonly string[];
  readonly group: CommandGroup;
  readonly usage: string;
  readonly summary: string;
  readonly examples?: readonly string[];
  complete?(args: readonly string[], bridge: ConsoleBridge): string[];
  run(args: readonly string[], bridge: ConsoleBridge): Promise<ConsoleResult> | ConsoleResult;
}

export interface CompletionResult {
  readonly replaceStart: number;
  readonly matches: readonly string[];
  readonly inlineSuffix: string;
  readonly commonPrefix: string;
}

const ok = (text: string): ConsoleResult => ({ lines: [{ kind: 'ok', text }] });
const info = (text: string): ConsoleResult => ({ lines: [{ kind: 'info', text }] });
const warn = (text: string): ConsoleResult => ({ lines: [{ kind: 'warn', text }] });
const err = (text: string): ConsoleResult => ({ lines: [{ kind: 'err', text }] });

function guardOfflineRace(bridge: ConsoleBridge): ConsoleResult | null {
  if (!bridge.isInRace()) return err('Not in an active race.');
  if (bridge.isOnline()) return err('Disabled during online multiplayer.');
  return null;
}

const GROUP_LABELS: Readonly<Record<CommandGroup, string>> = {
  scene: 'SCENE & RACE',
  race: 'SPATIAL & DRIVING',
  garage: 'GARAGE & TRIAL',
  system: 'VISUAL, AUDIO & CONFIG',
};

function sceneCommands(): CommandSpec[] {
  return [
    {
      name: 'track', aliases: ['map'], group: 'scene', usage: 'track <id|c1..c8>',
      summary: 'Jump straight into any registered track without reloading.',
      examples: ['track c1', 'track c5-yotsuba-metro', 'track test'],
      complete: () => [...TRACK_SHORT_ALIASES, ...TRACKS.map((t) => t.id)],
      async run(args, bridge) {
        if (!args[0]) return err('Usage: track <id|c1..c8>');
        if (bridge.isInRace() && bridge.isOnline()) return err('Cannot switch tracks during online multiplayer. Run "menu" first.');
        const id = resolveTrackAlias(args[0]);
        if (!id) return err(`Unknown track "${args[0]}". Try c1..c8, ${TRACKS.map((t) => t.id).join(', ')}.`);
        return ok(await bridge.switchTrack(id));
      },
    },
    {
      name: 'car', group: 'scene', usage: 'car <id>',
      summary: 'Switch player car immediately (relaunches race or updates showroom).',
      examples: ['car vector-s', 'car shinkai-rs'],
      complete: () => [...ROSTER],
      async run(args, bridge) {
        if (!args[0]) return err('Usage: car <id>');
        if (bridge.isInRace() && bridge.isOnline()) return err('Cannot switch cars during online multiplayer.');
        const id = resolveCarId(args[0]);
        if (!id) return err(`Unknown car "${args[0]}". Roster: ${ROSTER.join(', ')}.`);
        return ok(await bridge.switchCar(id));
      },
    },
    {
      name: 'paint', group: 'scene', usage: 'paint <id>',
      summary: 'Change player paint (e.g. bay-blue or paint:bay-blue).',
      examples: ['paint bay-blue', 'paint candy-red'],
      complete: () => [...PAINT_SHORT_IDS],
      async run(args, bridge) {
        if (!args[0]) return err('Usage: paint <id>');
        if (bridge.isInRace() && bridge.isOnline()) return err('Cannot change paint during online multiplayer.');
        const paint = resolvePaintOption(args.join(' '));
        if (!paint) return err(`Unknown paint "${args[0]}". Try: ${PAINT_SHORT_IDS.slice(0, 8).join(', ')}...`);
        return ok(await bridge.switchPaint(paint.id));
      },
    },
    {
      name: 'look', group: 'scene', usage: 'look <daylight|goldenHour|dusk|night>',
      summary: 'Live-update lighting in the current race or menu showroom.',
      examples: ['look night', 'look goldenHour'],
      complete: () => [...LOOK_PRESET_IDS],
      run(args, bridge) {
        if (!args[0]) return err(`Usage: look <${LOOK_PRESET_IDS.join('|')}>`);
        const preset = resolveLookPreset(args[0]);
        if (!preset) return err(`Unknown look "${args[0]}". Options: ${LOOK_PRESET_IDS.join(', ')}.`);
        return ok(bridge.setLook(preset));
      },
    },
    {
      name: 'mode', group: 'scene', usage: 'mode <race|time-trial>',
      summary: 'Switch mode and relaunch the current track.',
      examples: ['mode time-trial', 'mode race'],
      complete: () => [...MODES],
      async run(args, bridge) {
        if (!args[0]) return err('Usage: mode <race|time-trial>');
        if (bridge.isInRace() && bridge.isOnline()) return err('Cannot switch mode during online multiplayer.');
        const mode = resolveRaceMode(args[0]);
        if (!mode) return err('Unknown mode. Options: race, time-trial.');
        return ok(await bridge.setMode(mode));
      },
    },
    {
      name: 'difficulty', aliases: ['diff'], group: 'scene', usage: 'difficulty <easy|normal|hard>',
      summary: 'Switch AI difficulty and relaunch.',
      examples: ['difficulty hard'],
      complete: () => [...DIFFICULTIES],
      async run(args, bridge) {
        if (!args[0]) return err('Usage: difficulty <easy|normal|hard>');
        if (bridge.isInRace() && bridge.isOnline()) return err('Cannot change difficulty during online multiplayer.');
        const diff = DIFFICULTIES.find((d) => d === args[0].toLowerCase());
        if (!diff) return err('Unknown difficulty. Options: easy, normal, hard.');
        return ok(await bridge.setDifficulty(diff));
      },
    },
    {
      name: 'rivals', group: 'scene', usage: 'rivals <0-5>',
      summary: 'Set AI rival count and relaunch.',
      examples: ['rivals 0', 'rivals 5'],
      complete: () => ['0', '1', '2', '3', '4', '5'],
      async run(args, bridge) {
        if (bridge.isInRace() && bridge.isOnline()) return err('Cannot change rivals during online multiplayer.');
        const n = parseFiniteNumber(args[0]);
        if (n === null || !Number.isInteger(n) || n < 0 || n > 5) return err('rivals must be an integer between 0 and 5.');
        return ok(await bridge.setRivals(n));
      },
    },
    {
      name: 'laps', group: 'scene', usage: 'laps <n>',
      summary: 'Set lap count (1-20) and relaunch.',
      examples: ['laps 1', 'laps 5'],
      complete: () => ['1', '2', '3', '5', '10'],
      async run(args, bridge) {
        if (bridge.isInRace() && bridge.isOnline()) return err('Cannot change laps during online multiplayer.');
        const n = parseFiniteNumber(args[0]);
        if (n === null || !Number.isInteger(n) || n < 1 || n > 20) return err('laps must be an integer between 1 and 20.');
        return ok(await bridge.setLaps(n));
      },
    },
    {
      name: 'restart', aliases: ['rs'], group: 'scene', usage: 'restart',
      summary: 'Fast in-world race restart without reloading the circuit.',
      run(_args, bridge) {
        const blocked = guardOfflineRace(bridge);
        return blocked ?? ok(bridge.restartRace());
      },
    },
    {
      name: 'menu', aliases: ['home'], group: 'scene', usage: 'menu',
      summary: 'Return to the Main Menu.',
      run: (_args, bridge) => ok(bridge.goMenu()),
    },
  ];
}

function raceCommands(): CommandSpec[] {
  return [
    {
      name: 'tp', group: 'race', usage: 'tp <s|+delta|-delta> [lateral]',
      summary: 'Teleport player car along the route and snap chase camera.',
      examples: ['tp 500', 'tp +200', 'tp -150 2.5'],
      complete: () => ['0', '+200', '+500', '-150'],
      run(args, bridge) {
        const blocked = guardOfflineRace(bridge);
        if (blocked) return blocked;
        if (!args[0]) return err('Usage: tp <s|+delta|-delta> [lateral]');
        const pos = bridge.getPlayerTrackPos();
        if (!pos) return err('Player track position unavailable.');
        const rawS = args[0].trim();
        const val = parseFiniteNumber(rawS);
        if (val === null) return err(`Invalid distance "${args[0]}".`);
        const targetS = rawS.startsWith('+') || rawS.startsWith('-') ? pos.s + val : val;
        let lat = 0;
        if (args[1] !== undefined) {
          const parsedLat = parseFiniteNumber(args[1]);
          if (parsedLat === null) return err(`Invalid lateral offset "${args[1]}".`);
          lat = parsedLat;
        }
        const placed = bridge.teleport(targetS, lat);
        return ok(`Teleported to s=${placed.s.toFixed(1)}m, lat=${placed.lateral.toFixed(1)}m (track ${Math.round(pos.trackLength)}m).`);
      },
    },
    {
      name: 'speed', group: 'race', usage: 'speed <kmh>',
      summary: 'Set player forward speed (0-600 km/h) aligned with heading.',
      examples: ['speed 200', 'speed 0'],
      complete: () => ['0', '120', '200', '300'],
      run(args, bridge) {
        const blocked = guardOfflineRace(bridge);
        if (blocked) return blocked;
        const kmh = parseFiniteNumber(args[0]);
        if (kmh === null || kmh < 0 || kmh > 600) return err('speed must be a number between 0 and 600 km/h.');
        const applied = bridge.setSpeed(kmh);
        return ok(`Speed set to ${formatNumber(applied)} km/h (${(applied / 3.6).toFixed(1)} m/s).`);
      },
    },
    {
      name: 'nitro', group: 'race', usage: 'nitro <0-100|full>',
      summary: 'Set player nitro tank percentage.',
      examples: ['nitro 100', 'nitro full', 'nitro 0'],
      complete: () => ['full', '100', '50', '0'],
      run(args, bridge) {
        const blocked = guardOfflineRace(bridge);
        if (blocked) return blocked;
        if (!args[0]) return err('Usage: nitro <0-100|full>');
        const key = args[0].trim().toLowerCase();
        const pct = key === 'full' ? 100 : key === 'empty' ? 0 : parseFiniteNumber(key);
        if (pct === null || pct < 0 || pct > 100) return err('nitro must be 0..100 or "full".');
        const applied = bridge.setNitro(pct / 100);
        return ok(`Nitro set to ${Math.round(applied * 100)}%.`);
      },
    },
    {
      name: 'autopilot', aliases: ['ap'], group: 'race', usage: 'autopilot [on|off]',
      summary: 'Toggle AI autopilot on the player car live.',
      examples: ['autopilot', 'autopilot on', 'autopilot off'],
      complete: () => BOOL_ARGS,
      run(args, bridge) {
        const blocked = guardOfflineRace(bridge);
        if (blocked) return blocked;
        const parsed = parseBoolArg(args[0]);
        if (parsed === 'invalid') return err('Usage: autopilot [on|off]');
        const active = bridge.setAutopilot(parsed === null ? undefined : parsed);
        return ok(`Autopilot ${active ? 'ON' : 'OFF'}.`);
      },
    },
    {
      name: 'lap', group: 'race', usage: 'lap',
      summary: 'Advance/complete the player current lap cleanly.',
      run(_args, bridge) {
        const blocked = guardOfflineRace(bridge);
        if (blocked) return blocked;
        const res = bridge.advanceLap();
        if (!res) return warn('Race is already finished.');
        if (res.finished) return ok(`Completed final lap (${res.completedLaps}/${res.totalLaps}).`);
        const suffix = res.totalLaps === null ? ` (lap ${res.lap})` : ` (lap ${res.lap}/${res.totalLaps})`;
        return ok(`Completed lap ${res.completedLaps}${suffix}.`);
      },
    },
    {
      name: 'finish', group: 'race', usage: 'finish',
      summary: 'Finish the active race or Time Trial session immediately.',
      run(_args, bridge) {
        const blocked = guardOfflineRace(bridge);
        if (blocked) return blocked;
        return bridge.finishRace() ? ok('Triggered race finish.') : warn('Race is already finished.');
      },
    },
    {
      name: 'timescale', aliases: ['ts'], group: 'race', usage: 'timescale <0.1-2>',
      summary: 'Set simulation playback speed (fixed 120 Hz step unchanged).',
      examples: ['timescale 0.25', 'timescale 1', 'timescale 2'],
      complete: () => ['0.25', '0.5', '1', '1.5', '2'],
      run(args, bridge) {
        const blocked = guardOfflineRace(bridge);
        if (blocked) return blocked;
        if (!args[0]) return info(`Time scale is ${formatNumber(bridge.getTimeScale())}x.`);
        const scale = parseFiniteNumber(args[0]);
        if (scale === null || scale < 0.1 || scale > 2) return err('timescale must be between 0.1 and 2.0.');
        return ok(`Time scale set to ${formatNumber(bridge.setTimeScale(scale))}x.`);
      },
    },
  ];
}

function garageCommands(): CommandSpec[] {
  return [
    {
      name: 'cash', group: 'garage', usage: 'cash <amount|+delta|-delta>',
      summary: 'Set or adjust garage cash balance and save.',
      examples: ['cash +50000', 'cash 100000'],
      complete: () => ['+10000', '+50000', '100000'],
      run(args, bridge) {
        if (!args[0]) return info(`Cash balance: ${formatCurrency(bridge.getCash())}.`);
        const raw = args[0].trim();
        const val = parseFiniteNumber(raw);
        if (val === null) return err(`Invalid cash amount "${args[0]}".`);
        const before = bridge.getCash();
        const isRelative = raw.startsWith('+') || raw.startsWith('-');
        if (!isRelative && val < 0) return err('Absolute cash amount cannot be negative (use -delta to subtract).');
        const next = Math.max(0, Math.round(isRelative ? before + val : val));
        return ok(`Cash: ${formatCurrency(before)} → ${formatCurrency(bridge.setCash(next))}.`);
      },
    },
    {
      name: 'unlock', group: 'garage', usage: 'unlock all',
      summary: 'Enable free Garage unlock mode for this session.',
      examples: ['unlock all'],
      complete: () => ['all'],
      run(args, bridge) {
        if (args[0]?.toLowerCase() !== 'all') return err('Usage: unlock all');
        bridge.unlockAll();
        return ok('All cars, parts, and classes unlocked for this session.');
      },
    },
    {
      name: 'ghost', group: 'garage', usage: 'ghost <on|off|clear>',
      summary: 'Toggle Time Trial ghost display or clear stored PB ghosts.',
      examples: ['ghost on', 'ghost off', 'ghost clear'],
      complete: () => ['on', 'off', 'clear'],
      run(args, bridge) {
        if (!args[0]) {
          return info(`Ghost display: ${TIME_TRIAL.ghostEnabled ? 'ON' : 'OFF'} · Stored PB ghosts: ${bridge.getGhostCount()}.`);
        }
        const sub = args[0].toLowerCase();
        if (sub === 'clear') {
          const removed = bridge.clearGhosts();
          return ok(`Cleared ${removed} stored PB ghost${removed === 1 ? '' : 's'} (urr.ghosts.v1).`);
        }
        const parsed = parseBoolArg(sub);
        if (parsed === 'invalid' || parsed === null) return err('Usage: ghost <on|off|clear>');
        TIME_TRIAL.ghostEnabled = parsed;
        return ok(`Time Trial ghost display ${parsed ? 'ON' : 'OFF'}.`);
      },
    },
    {
      name: 'reset', group: 'garage', usage: 'reset save confirm',
      summary: 'Reset garage save and stored PB ghosts to starter defaults.',
      examples: ['reset save confirm'],
      complete: (args) => (args.length <= 1 ? ['save'] : args[0]?.toLowerCase() === 'save' ? ['confirm'] : []),
      run(args, bridge) {
        if (args[0]?.toLowerCase() !== 'save') return err('Usage: reset save confirm');
        if (args[1]?.toLowerCase() !== 'confirm') {
          return warn('Destructive: wipes cash, cars, builds, and PB ghosts. Run "reset save confirm" to proceed.');
        }
        bridge.resetSave();
        return ok('Garage save and stored PB ghosts reset to defaults.');
      },
    },
  ];
}

function systemCommands(allSpecs: () => readonly CommandSpec[]): CommandSpec[] {
  return [
    {
      name: 'gfx', group: 'system', usage: 'gfx <low|high>',
      summary: 'Switch graphics preset live.',
      examples: ['gfx low', 'gfx high'],
      complete: () => [...GFX_PRESETS],
      run(args, bridge) {
        if (!args[0]) return info(`Graphics preset: ${RENDER.gfxPreset.toUpperCase()}.`);
        const preset = GFX_PRESETS.find((p) => p.toLowerCase() === args[0].toLowerCase());
        if (!preset) return err(`Unknown preset "${args[0]}". Options: ${GFX_PRESETS.join(', ')}.`);
        return ok(bridge.setGfx(preset));
      },
    },
    {
      name: 'fps', group: 'system', usage: 'fps [on|off]',
      summary: 'Toggle the FPS counter overlay.',
      complete: () => BOOL_ARGS,
      run(args, bridge) {
        const parsed = parseBoolArg(args[0]);
        if (parsed === 'invalid') return err('Usage: fps [on|off]');
        const next = bridge.setFpsEnabled(parsed === null ? !bridge.getFpsEnabled() : parsed);
        return ok(`FPS counter ${next ? 'ON' : 'OFF'}.`);
      },
    },
    {
      name: 'overlay', group: 'system', usage: 'overlay [on|off]',
      summary: 'Toggle the 3D route authoring overlay.',
      complete: () => BOOL_ARGS,
      async run(args, bridge) {
        if (!bridge.isInRace()) return err('Route overlay is only available during a race.');
        const parsed = parseBoolArg(args[0]);
        if (parsed === 'invalid') return err('Usage: overlay [on|off]');
        const active = await bridge.setOverlay(parsed === null ? undefined : parsed);
        return ok(`Route overlay ${active ? 'ON' : 'OFF'}.`);
      },
    },
    {
      name: 'fx', group: 'system', usage: 'fx [on|off]',
      summary: 'Toggle speed-feel effects (FX.enabled).',
      complete: () => BOOL_ARGS,
      run(args) {
        const parsed = parseBoolArg(args[0]);
        if (parsed === 'invalid') return err('Usage: fx [on|off]');
        FX.enabled = parsed === null ? !FX.enabled : parsed;
        return ok(`Speed FX ${FX.enabled ? 'ON' : 'OFF'}.`);
      },
    },
    {
      name: 'gui', group: 'system', usage: 'gui [on|off]',
      summary: 'Toggle lil-gui tuning panel (lazy-loads even without ?dev).',
      complete: () => BOOL_ARGS,
      async run(args, bridge) {
        if (!bridge.isInRace()) return err('Tuning panel is only available during a race.');
        const parsed = parseBoolArg(args[0]);
        if (parsed === 'invalid') return err('Usage: gui [on|off]');
        const visible = await bridge.setGui(parsed === null ? undefined : parsed);
        return ok(`Tuning panel ${visible ? 'SHOWN' : 'HIDDEN'}.`);
      },
    },
    {
      name: 'mute', group: 'system', usage: 'mute [on|off]',
      summary: 'Toggle global audio mute (AUDIO.muted).',
      complete: () => BOOL_ARGS,
      run(args, bridge) {
        const parsed = parseBoolArg(args[0]);
        if (parsed === 'invalid') return err('Usage: mute [on|off]');
        const muted = bridge.setMute(parsed === null ? !AUDIO.muted : parsed);
        return ok(`Audio ${muted ? 'MUTED' : 'UNMUTED'}.`);
      },
    },
    {
      name: 'get', group: 'system', usage: 'get <NAMESPACE[.key]>',
      summary: 'Inspect a live config value or list a config namespace.',
      examples: ['get RENDER.exposure', 'get player.stats.maxSpeed', 'get FX'],
      complete: (args, bridge) => (args.length <= 1 ? completeConfigPath(args[0] ?? '', bridge) : []),
      run(args, bridge) {
        if (!args[0]) return err(`Usage: get <NAMESPACE[.key]> (${CONFIG_NAMESPACE_NAMES.join(', ')})`);
        const resolved = resolveConfigPath(args[0], bridge);
        if (!resolved.ok) return err(resolved.error);
        const { namespace, target, key } = resolved.value;
        if (!key) return { lines: formatConfigDump(namespace, target) };
        const val = target[key];
        return ok(`${namespace}.${key} = ${typeof val === 'number' ? formatNumber(val) : String(val)} (${typeof val})`);
      },
    },
    {
      name: 'set', group: 'system', usage: 'set <NAMESPACE.key> <value>',
      summary: 'Mutate a live config value with type validation.',
      examples: ['set RENDER.exposure 1.25', 'set FX.enabled false', 'set player.stats.maxSpeed 90'],
      complete(args, bridge) {
        if (args.length <= 1) return completeConfigPath(args[0] ?? '', bridge);
        if (args.length === 2) {
          const resolved = resolveConfigPath(args[0] ?? '', bridge);
          if (resolved.ok && resolved.value.key) {
            const cur = resolved.value.target[resolved.value.key];
            if (typeof cur === 'boolean') return ['true', 'false'];
            if (resolved.value.namespace === 'RENDER' && resolved.value.key === 'gfxPreset') return [...GFX_PRESETS];
            if (resolved.value.namespace === 'RENDER' && resolved.value.key === 'lookPreset') return [...LOOK_PRESET_IDS];
            if (resolved.value.namespace === 'RENDER' && resolved.value.key === 'cityBiome') return [...BIOME_THEME_IDS];
          }
        }
        return [];
      },
      run(args, bridge) {
        if (args.length < 2) return err('Usage: set <NAMESPACE.key> <value>');
        const resolved = resolveConfigPath(args[0], bridge);
        if (!resolved.ok) return err(resolved.error);
        const { namespace, target, key } = resolved.value;
        if (!key) return err(`Specify a key on ${namespace} (e.g. set ${namespace}.<key> <value>).`);
        const prev = target[key];
        const parsed = parseTypedConfigValue(args.slice(1).join(' '), prev, namespace, key);
        if (!parsed.ok) return err(parsed.error);
        target[key] = parsed.value;
        bridge.onConfigMutated?.(namespace, key);
        const prevStr = typeof prev === 'number' ? formatNumber(prev) : String(prev);
        const nextStr = typeof parsed.value === 'number' ? formatNumber(parsed.value) : String(parsed.value);
        return ok(`${namespace}.${key}: ${prevStr} → ${nextStr}`);
      },
    },
    {
      name: 'clear', aliases: ['cls'], group: 'system', usage: 'clear',
      summary: 'Clear console output history.',
      run: () => ({ lines: [], clear: true }),
    },
    {
      name: 'help', aliases: ['?'], group: 'system', usage: 'help [command]',
      summary: 'Show grouped command list or detailed help for one command.',
      examples: ['help', 'help tp', 'help set'],
      complete: () => allSpecs().map((s) => s.name),
      run(args) {
        if (args[0]) {
          const spec = findCommand(args[0]);
          if (!spec) return err(`Unknown command "${args[0]}". Type "help" for all commands.`);
          const lines: ConsoleLine[] = [{ kind: 'ok', text: `${spec.usage} — ${spec.summary}` }];
          if (spec.aliases?.length) lines.push({ kind: 'info', text: `Aliases: ${spec.aliases.join(', ')}` });
          if (spec.examples?.length) lines.push({ kind: 'info', text: `Examples: ${spec.examples.join('  |  ')}` });
          return { lines };
        }
        const groups: CommandGroup[] = ['scene', 'race', 'garage', 'system'];
        const lines: ConsoleLine[] = groups.map((group) => ({
          kind: 'info',
          text: `[${GROUP_LABELS[group]}] ${allSpecs().filter((s) => s.group === group).map((s) => s.usage).join('  ·  ')}`,
        }));
        lines.push({ kind: 'info', text: 'Tip: run "help <command>" for details, or press Tab to complete.' });
        return { lines };
      },
    },
  ];
}

export const COMMAND_SPECS: readonly CommandSpec[] = [
  ...sceneCommands(),
  ...raceCommands(),
  ...garageCommands(),
  ...systemCommands(() => COMMAND_SPECS),
];

const COMMAND_BY_NAME = new Map<string, CommandSpec>();
for (const spec of COMMAND_SPECS) {
  COMMAND_BY_NAME.set(spec.name.toLowerCase(), spec);
  for (const alias of spec.aliases ?? []) COMMAND_BY_NAME.set(alias.toLowerCase(), spec);
}

export function findCommand(name: string): CommandSpec | undefined {
  return COMMAND_BY_NAME.get(name.trim().toLowerCase());
}

function isSubsequence(needle: string, haystack: string): boolean {
  let j = 0;
  for (let i = 0; i < haystack.length && j < needle.length; i++) {
    if (haystack[i] === needle[j]) j++;
  }
  return j === needle.length;
}

function filterCandidates(candidates: readonly string[], query: string): string[] {
  const seen = new Set<string>();
  const unique = candidates.filter((c) => {
    const key = c.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (!query) return unique;
  const q = query.toLowerCase();
  const prefix = unique.filter((c) => c.toLowerCase().startsWith(q));
  if (prefix.length > 0) return prefix;
  return unique.filter((c) => c.toLowerCase().includes(q) || isSubsequence(q, c.toLowerCase()));
}

function longestCommonPrefix(items: readonly string[]): string {
  if (items.length === 0) return '';
  let prefix = items[0];
  for (let i = 1; i < items.length; i++) {
    let j = 0;
    const other = items[i];
    while (j < prefix.length && j < other.length && prefix[j].toLowerCase() === other[j].toLowerCase()) j++;
    prefix = prefix.slice(0, j);
    if (!prefix) break;
  }
  return prefix;
}

/** Computes prefix/fuzzy completion candidates and ghosted inline suffix for the current input string. */
export function getAutocomplete(input: string, bridge: ConsoleBridge): CompletionResult {
  const trailingSpace = /\s$/.test(input);
  const parsed = tokenizeCommand(input);
  if (parsed.error) {
    return { replaceStart: input.length, matches: [], inlineSuffix: '', commonPrefix: '' };
  }
  const { tokens } = parsed;

  if (tokens.length === 0 || (tokens.length === 1 && !trailingSpace)) {
    const query = tokens[0] ?? '';
    const replaceStart = input.length - query.length;
    const matches = filterCandidates(COMMAND_SPECS.map((s) => s.name), query);
    const first = matches[0] ?? '';
    const inlineSuffix = query && first.toLowerCase().startsWith(query.toLowerCase())
      ? first.slice(query.length)
      : '';
    return { replaceStart, matches, inlineSuffix, commonPrefix: longestCommonPrefix(matches) };
  }

  const spec = findCommand(tokens[0]);
  if (!spec?.complete) {
    return { replaceStart: input.length, matches: [], inlineSuffix: '', commonPrefix: '' };
  }
  const argTokens = trailingSpace ? [...tokens.slice(1), ''] : tokens.slice(1);
  const current = argTokens[argTokens.length - 1] ?? '';
  const replaceStart = input.length - current.length;
  const matches = filterCandidates(spec.complete(argTokens, bridge), current);
  const first = matches[0] ?? '';
  const inlineSuffix = first.toLowerCase().startsWith(current.toLowerCase()) ? first.slice(current.length) : '';
  return { replaceStart, matches, inlineSuffix, commonPrefix: longestCommonPrefix(matches) };
}

/** Parses and executes a single console command string against `bridge`. */
export async function executeConsoleCommand(
  rawInput: string,
  bridge: ConsoleBridge,
): Promise<ConsoleResult> {
  const trimmed = rawInput.trim();
  if (!trimmed) return { lines: [] };
  const parsed = tokenizeCommand(trimmed);
  if (parsed.error) return err(parsed.error);
  const [cmdName, ...args] = parsed.tokens;
  const spec = findCommand(cmdName);
  if (!spec) {
    const suggestions = filterCandidates(COMMAND_SPECS.map((s) => s.name), cmdName).slice(0, 4);
    const hint = suggestions.length ? ` Did you mean: ${suggestions.join(', ')}?` : ' Type "help" for commands.';
    return err(`Unknown command "${cmdName}".${hint}`);
  }
  try {
    return await spec.run(args, bridge);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return err(`Command "${spec.name}" failed: ${msg}`);
  }
}
