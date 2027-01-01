// Node-safe tokenizing, entity/alias resolution, and live config path inspection for the Developer Console.
import { AI, COMPETITIVE_AI, type RaceDifficulty } from '../ai/aiConfig';
import { AUDIO } from '../audio/audioConfig';
import { CAMERA } from '../camera/cameraConfig';
import { CAR } from '../car/carConfig';
import { CARS, ROSTER } from '../car/cars';
import { PAINTS } from '../car/customization';
import { NITRO } from '../car/nitroConfig';
import { FX } from '../game/fx';
import { RACE } from '../game/raceConfig';
import type { RaceMode } from '../game/raceSetup';
import { TIME_TRIAL } from '../game/timeTrialConfig';
import { GFX_PRESETS } from '../render/gpuClass';
import { BIOME_THEME_IDS, LOOK_PRESET_IDS, type LookPresetId } from '../render/lookPresets';
import { RENDER } from '../render/renderConfig';
import { TRACKS } from '../tracks/registry';

export type ConsoleLineKind = 'cmd' | 'ok' | 'info' | 'warn' | 'err';

export interface ConsoleLine {
  readonly kind: ConsoleLineKind;
  readonly text: string;
}

export interface PlayerStatsSource {
  getPlayerStats(): Record<string, unknown> | null;
}

const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const DIFFICULTIES: readonly RaceDifficulty[] = ['easy', 'normal', 'hard'];
export const MODES: readonly RaceMode[] = ['race', 'time-trial'];
export const BOOL_ARGS = ['on', 'off'];

export const CONFIG_OBJECTS: Readonly<Record<string, Record<string, unknown>>> = {
  CAR: CAR as unknown as Record<string, unknown>,
  NITRO: NITRO as unknown as Record<string, unknown>,
  AI: AI as unknown as Record<string, unknown>,
  COMPETITIVE_AI: COMPETITIVE_AI as unknown as Record<string, unknown>,
  RENDER: RENDER as unknown as Record<string, unknown>,
  FX: FX as unknown as Record<string, unknown>,
  AUDIO: AUDIO as unknown as Record<string, unknown>,
  RACE: RACE as unknown as Record<string, unknown>,
  TIME_TRIAL: TIME_TRIAL as unknown as Record<string, unknown>,
  CAMERA: CAMERA as unknown as Record<string, unknown>,
};

export const CONFIG_NAMESPACE_NAMES = [...Object.keys(CONFIG_OBJECTS), 'player.stats'] as const;

export const TRACK_SHORT_ALIASES: readonly string[] = TRACKS
  .map((t) => /^c\d+(?=-)/i.exec(t.id)?.[0]?.toLowerCase())
  .filter((x): x is string => Boolean(x));

export const PAINT_SHORT_IDS: readonly string[] = PAINTS.map((p) => p.id.replace(/^paint:/, ''));

/** Splits a command line into tokens, supporting quoted strings and backslash escapes. */
export function tokenizeCommand(raw: string): { tokens: string[]; error?: string } {
  const tokens: string[] = [];
  let current = '';
  let inToken = false;
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (quote) {
      if (ch === '\\' && i + 1 < raw.length) current += raw[++i];
      else if (ch === quote) quote = null;
      else current += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      inToken = true;
    } else if (/\s/.test(ch)) {
      if (inToken) {
        tokens.push(current);
        current = '';
        inToken = false;
      }
    } else {
      current += ch;
      inToken = true;
    }
  }
  if (quote) return { tokens, error: `Unterminated ${quote} quote.` };
  if (inToken) tokens.push(current);
  return { tokens };
}

/** Resolves a full track id (`c1-shinkai-bay`, `test`) or short alias (`c1`..`c8`). */
export function resolveTrackAlias(raw: string): string | undefined {
  const key = raw.trim().toLowerCase();
  if (!key) return undefined;
  const exact = TRACKS.find((t) => t.id.toLowerCase() === key);
  if (exact) return exact.id;
  if (/^c\d+$/.test(key)) {
    const prefix = `${key}-`;
    return TRACKS.find((t) => t.id.toLowerCase().startsWith(prefix))?.id;
  }
  return undefined;
}

/** Resolves a car id from `ROSTER` or legacy `CARS` aliases (case-insensitive). */
export function resolveCarId(raw: string): string | undefined {
  const key = raw.trim().toLowerCase();
  if (!key) return undefined;
  for (const id of ROSTER) {
    if (id.toLowerCase() === key) return id;
  }
  for (const id of Object.keys(CARS)) {
    if (id.toLowerCase() === key) return CARS[id].id;
  }
  return undefined;
}

/** Resolves a paint id (`bay-blue`, `paint:bay-blue`, or display name). */
export function resolvePaintOption(raw: string): (typeof PAINTS)[number] | undefined {
  const key = raw.trim().toLowerCase();
  if (!key) return undefined;
  const normalized = key.startsWith('paint:') ? key : `paint:${key}`;
  return PAINTS.find((p) => p.id.toLowerCase() === normalized || p.name.toLowerCase() === key);
}

export function resolveLookPreset(raw: string): LookPresetId | undefined {
  const key = raw.trim().toLowerCase();
  return LOOK_PRESET_IDS.find((id) => id.toLowerCase() === key);
}

export function resolveRaceMode(raw: string): RaceMode | undefined {
  const key = raw.trim().toLowerCase();
  if (key === 'race') return 'race';
  if (key === 'time-trial' || key === 'timetrial' || key === 'tt') return 'time-trial';
  return undefined;
}

export function parseBoolArg(raw: string | undefined): boolean | null | 'invalid' {
  if (raw === undefined) return null;
  const key = raw.trim().toLowerCase();
  if (key === 'on' || key === 'true' || key === '1') return true;
  if (key === 'off' || key === 'false' || key === '0') return false;
  return 'invalid';
}

export function parseFiniteNumber(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function formatNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : Number(n.toFixed(4)).toString();
}

export function formatCurrency(n: number): string {
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

export interface ResolvedConfig {
  readonly namespace: string;
  readonly target: Record<string, unknown>;
  readonly key?: string;
}

function matchOwnKey(obj: Record<string, unknown>, rawKey: string): string | undefined {
  if (BLOCKED_KEYS.has(rawKey)) return undefined;
  if (Object.hasOwn(obj, rawKey)) return rawKey;
  const lower = rawKey.toLowerCase();
  return Object.keys(obj).find((k) => k.toLowerCase() === lower && !BLOCKED_KEYS.has(k));
}

/** Resolves `<NAMESPACE>` or `<NAMESPACE.key>` safely (blocking prototype traversal). */
export function resolveConfigPath(
  path: string,
  source: PlayerStatsSource,
): { ok: true; value: ResolvedConfig } | { ok: false; error: string } {
  const trimmed = path.trim();
  if (!trimmed) return { ok: false, error: 'Missing config path (e.g. RENDER.exposure or player.stats.maxSpeed).' };
  const parts = trimmed.split('.');
  for (const part of parts) {
    if (!part) return { ok: false, error: `Invalid config path "${trimmed}".` };
    if (BLOCKED_KEYS.has(part)) return { ok: false, error: `Blocked property "${part}".` };
  }
  if (parts[0].toLowerCase() === 'player') {
    if (parts.length < 2 || parts[1].toLowerCase() !== 'stats' || parts.length > 3) {
      return { ok: false, error: 'Use player.stats or player.stats.<key>.' };
    }
    const stats = source.getPlayerStats();
    if (!stats) return { ok: false, error: 'player.stats is only available during an active race.' };
    if (parts.length === 2) return { ok: true, value: { namespace: 'player.stats', target: stats } };
    const matched = matchOwnKey(stats, parts[2]);
    if (!matched) return { ok: false, error: `Unknown key "${parts[2]}" on player.stats.` };
    return { ok: true, value: { namespace: 'player.stats', target: stats, key: matched } };
  }
  if (parts.length > 2) return { ok: false, error: `Unsupported nested path "${trimmed}".` };
  const ns = Object.keys(CONFIG_OBJECTS).find((k) => k.toLowerCase() === parts[0].toLowerCase());
  if (!ns) {
    return {
      ok: false,
      error: `Unknown config namespace "${parts[0]}". Available: ${CONFIG_NAMESPACE_NAMES.join(', ')}.`,
    };
  }
  const target = CONFIG_OBJECTS[ns];
  if (parts.length === 1) return { ok: true, value: { namespace: ns, target } };
  const matched = matchOwnKey(target, parts[1]);
  if (!matched) return { ok: false, error: `Unknown key "${parts[1]}" on ${ns}.` };
  return { ok: true, value: { namespace: ns, target, key: matched } };
}

export function parseTypedConfigValue(
  raw: string,
  current: unknown,
  namespace: string,
  key: string,
): { ok: true; value: number | boolean | string } | { ok: false; error: string } {
  const kind = typeof current;
  if (kind === 'number') {
    const n = parseFiniteNumber(raw);
    if (n === null) return { ok: false, error: `${namespace}.${key} expects a finite number (got "${raw}").` };
    return { ok: true, value: n };
  }
  if (kind === 'boolean') {
    const b = parseBoolArg(raw);
    if (b === 'invalid' || b === null) {
      return { ok: false, error: `${namespace}.${key} expects a boolean (true/false/on/off).` };
    }
    return { ok: true, value: b };
  }
  if (kind === 'string') {
    if (namespace === 'RENDER' && key === 'gfxPreset') {
      const preset = GFX_PRESETS.find((p) => p.toLowerCase() === raw.trim().toLowerCase());
      if (!preset) return { ok: false, error: `RENDER.gfxPreset must be one of: ${GFX_PRESETS.join(', ')}.` };
      return { ok: true, value: preset };
    }
    if (namespace === 'RENDER' && key === 'lookPreset') {
      const preset = resolveLookPreset(raw);
      if (!preset) return { ok: false, error: `RENDER.lookPreset must be one of: ${LOOK_PRESET_IDS.join(', ')}.` };
      return { ok: true, value: preset };
    }
    if (namespace === 'RENDER' && key === 'cityBiome') {
      const biome = BIOME_THEME_IDS.find((id) => id.toLowerCase() === raw.trim().toLowerCase());
      if (!biome) return { ok: false, error: `RENDER.cityBiome must be one of: ${BIOME_THEME_IDS.join(', ')}.` };
      return { ok: true, value: biome };
    }
    if (/^#[0-9a-f]{6}$/i.test(current as string)) {
      const color = raw.trim();
      if (!/^#[0-9a-f]{6}$/i.test(color)) {
        return { ok: false, error: `${namespace}.${key} expects a 6-digit hex color like #1a2b3c (got "${raw}").` };
      }
      return { ok: true, value: color };
    }
    if (!raw.length) return { ok: false, error: `${namespace}.${key} cannot be empty.` };
    return { ok: true, value: raw };
  }
  return { ok: false, error: `${namespace}.${key} is not a primitive setting (${kind}).` };
}

export function completeConfigPath(partial: string, source: PlayerStatsSource): string[] {
  const lower = partial.toLowerCase();
  if (!partial.includes('.') || (lower !== 'player.stats.' && 'player.stats'.startsWith(lower))) {
    return CONFIG_NAMESPACE_NAMES.map((n) => `${n}.`);
  }
  if (lower.startsWith('player.stats.')) {
    const stats = source.getPlayerStats();
    if (!stats) return [];
    return Object.keys(stats)
      .filter((k) => typeof stats[k] !== 'object' && typeof stats[k] !== 'function')
      .map((k) => `player.stats.${k}`);
  }
  const dot = partial.indexOf('.');
  const nsRaw = partial.slice(0, dot);
  const ns = Object.keys(CONFIG_OBJECTS).find((k) => k.toLowerCase() === nsRaw.toLowerCase());
  if (!ns) return CONFIG_NAMESPACE_NAMES.map((n) => `${n}.`);
  const target = CONFIG_OBJECTS[ns];
  return Object.keys(target)
    .filter((k) => {
      const t = typeof target[k];
      return t === 'number' || t === 'boolean' || t === 'string';
    })
    .map((k) => `${ns}.${k}`);
}

export function formatConfigDump(namespace: string, target: Record<string, unknown>): ConsoleLine[] {
  const entries = Object.keys(target)
    .filter((k) => {
      const t = typeof target[k];
      return t === 'number' || t === 'boolean' || t === 'string';
    })
    .map((k) => `${k}=${typeof target[k] === 'number' ? formatNumber(target[k] as number) : String(target[k])}`);
  const lines: ConsoleLine[] = [{ kind: 'info', text: `${namespace} (${entries.length} keys):` }];
  for (let i = 0; i < entries.length; i += 4) {
    lines.push({ kind: 'info', text: `  ${entries.slice(i, i + 4).join('   ')}` });
  }
  return lines;
}
