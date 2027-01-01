// Dedicated Personal Best ghost storage (`urr.ghosts.v1`), capped at 24 Circuit × Class boards.
// Node-safe via StorageAdapter; degrades gracefully on corrupt payloads or quota errors.
import { CAR_CLASS_IDS, ROSTER, type CarClassId } from '../car/cars';
import { CUSTOM_SLOTS } from '../car/customization';
import { decodeGhostPayload, type GhostRecording } from '../game/ghost';
import type { StorageAdapter } from './garage';

export const GHOST_STORE_KEY = 'urr.ghosts.v1';
export const MAX_STORED_GHOSTS = 24;

const VALID_CLASS_IDS: ReadonlySet<string> = new Set<string>(CAR_CLASS_IDS);

export function ghostBoardKey(trackId: string, classId: CarClassId): string {
  return `${trackId}::${classId}`;
}

function resolveStore(storage?: StorageAdapter): StorageAdapter | null {
  if (storage) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function validPositive(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

function sanitizeSlots(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!Object.hasOwn(CUSTOM_SLOTS, k)) continue;
    const slot = CUSTOM_SLOTS[k];
    if (slot && typeof v === 'string' && slot.options.some(o => o.id === v)) {
      out[k] = v;
    }
  }
  return out;
}

/** Validates and sanitizes an untrusted ghost record, verifying its binary payload decodes cleanly. */
export function sanitizeGhostRecording(raw: unknown): GhostRecording | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.version !== 1) return null;
  if (typeof r.trackId !== 'string' || r.trackId.length === 0) return null;
  if (typeof r.classId !== 'string' || !VALID_CLASS_IDS.has(r.classId)) return null;
  if (typeof r.carId !== 'string' || !ROSTER.includes(r.carId)) return null;
  if (!validPositive(r.lapTime)) return null;
  if (!Array.isArray(r.sectors) || r.sectors.length !== 3 || !r.sectors.every(validPositive)) return null;
  if (typeof r.sampleHz !== 'number' || !Number.isInteger(r.sampleHz) || r.sampleHz < 1 || r.sampleHz > 255) return null;
  if (typeof r.payload !== 'string' || r.payload.length === 0) return null;

  const decoded = decodeGhostPayload(r.payload);
  if (!decoded || decoded.samples.length < 2) return null;

  return {
    version: 1,
    trackId: r.trackId,
    classId: r.classId as CarClassId,
    carId: r.carId,
    slots: sanitizeSlots(r.slots),
    lapTime: r.lapTime,
    sectors: [r.sectors[0], r.sectors[1], r.sectors[2]],
    sampleHz: r.sampleHz,
    payload: r.payload,
  };
}

/** Loads all valid PB ghosts keyed by `ghostBoardKey(trackId, classId)`. Never throws. */
export function loadAllGhosts(storage?: StorageAdapter): Record<string, GhostRecording> {
  const out: Record<string, GhostRecording> = Object.create(null);
  const store = resolveStore(storage);
  if (!store) return out;
  try {
    const raw = store.getItem(GHOST_STORE_KEY);
    if (!raw) return out;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return out;
    const root = parsed as Record<string, unknown>;
    const entriesObj = root.version === 1 && root.entries && typeof root.entries === 'object' && !Array.isArray(root.entries)
      ? root.entries as Record<string, unknown>
      : root;

    let count = 0;
    for (const value of Object.values(entriesObj)) {
      if (count >= MAX_STORED_GHOSTS) break;
      const valid = sanitizeGhostRecording(value);
      if (!valid) continue;
      const key = ghostBoardKey(valid.trackId, valid.classId);
      if (!(key in out)) count++;
      out[key] = valid;
    }
  } catch {
    return Object.create(null);
  }
  return out;
}

/** Loads the saved Personal Best ghost for `(trackId, classId)`, or null if absent/corrupt. */
export function loadGhost(
  trackId: string,
  classId: CarClassId,
  storage?: StorageAdapter,
): GhostRecording | null {
  const all = loadAllGhosts(storage);
  return all[ghostBoardKey(trackId, classId)] ?? null;
}

function writeGhostMap(entries: Record<string, GhostRecording>, storage?: StorageAdapter): boolean {
  const store = resolveStore(storage);
  if (!store || typeof store.setItem !== 'function') return false;
  try {
    store.setItem(GHOST_STORE_KEY, JSON.stringify({ version: 1, entries }));
    return true;
  } catch {
    // QuotaExceededError or blocked storage: degrade gracefully without affecting garage saves.
    return false;
  }
}

/** Saves or replaces the single PB ghost for `(recording.trackId, recording.classId)`. */
export function saveGhost(recording: GhostRecording, storage?: StorageAdapter): boolean {
  const clean = sanitizeGhostRecording(recording);
  if (!clean) return false;
  const all = loadAllGhosts(storage);
  const key = ghostBoardKey(clean.trackId, clean.classId);
  if (!(key in all)) {
    const keys = Object.keys(all);
    while (keys.length >= MAX_STORED_GHOSTS) {
      const oldest = keys.shift()!;
      delete all[oldest];
    }
  }
  all[key] = clean;
  return writeGhostMap(all, storage);
}

/** Deletes a single `(trackId, classId)` PB ghost. */
export function deleteGhost(
  trackId: string,
  classId: CarClassId,
  storage?: StorageAdapter,
): boolean {
  const all = loadAllGhosts(storage);
  const key = ghostBoardKey(trackId, classId);
  if (!(key in all)) return false;
  delete all[key];
  return writeGhostMap(all, storage);
}

/** Wipes all stored Time Trial ghosts (invoked alongside Settings -> Reset garage progress). */
export function clearAllGhosts(storage?: StorageAdapter): void {
  const store = resolveStore(storage);
  if (!store) return;
  try {
    if (typeof store.removeItem === 'function') {
      store.removeItem(GHOST_STORE_KEY);
    } else {
      store.setItem?.(GHOST_STORE_KEY, JSON.stringify({ version: 1, entries: {} }));
    }
  } catch {
    /* Ignore blocked storage. */
  }
}
