/** Network multiplayer tuning & relay URL helpers. Mutable & Node-safe. */
export const NET = {
  /** Active relay WebSocket URL (empty string until resolved or configured). */
  relayUrl: '',
  /** Optional public default relay URL (empty unless configured for a deployment). */
  defaultRelayUrl: '',
  /** Client-to-host DriveInput send rate (Hz). */
  inputSendHz: 60,
  /** Host-to-client WorldSnapshot broadcast rate (Hz). */
  snapshotHz: 25,
  /** Remote car visual interpolation delay behind latest host timestamp (ms). */
  interpDelayMs: 90,
  /** Max linear extrapolation window past newest snapshot on jitter (ms). */
  maxExtrapMs: 150,
  /** Prediction drift below this (m) is ignored cleanly. */
  reconcileDeadzoneM: 0.15,
  /** Prediction drift above this (m) triggers a hard snap to host state. */
  reconcileSnapM: 3.5,
  /** Exponential convergence rate (1/s) for moderate local prediction drift. */
  reconcileRate: 12,
  /** Time (ms) before missing remote guest input decays throttle/steer to neutral. */
  staleInputMs: 250,
  /** Max wait (s) after `race:load` before host starts countdown even if a slow guest is still loading. */
  loadTimeoutSec: 10,
};

/** URL override > saved settings > local dev relay > deployment default > same-origin relay. */
export function resolveRelayUrl(search = '', savedUrl = '', hostname = '', origin = ''): string {
  const fromUrl = new URLSearchParams(search).get('relay')?.trim();
  if (fromUrl) return fromUrl;
  const saved = savedUrl.trim();
  if (saved) return saved;
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return 'ws://localhost:8787';
  }
  return NET.defaultRelayUrl || origin.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:');
}

/** Builds a WebSocket URL targeting `/room/<CODE>` cleanly from any http/https/ws/wss base URL. */
export function relayRoomWsUrl(baseUrl: string, code = 'LOBY'): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  const wsBase = trimmed
    .replace(/^https:\/\//i, 'wss://')
    .replace(/^http:\/\//i, 'ws://');
  const room = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'LOBY';
  return /\/room\/[A-Z0-9]{4}$/i.test(wsBase) ? wsBase : `${wsBase}/room/${room}`;
}

/** Builds the HTTP `/health` URL corresponding to a WebSocket relay URL. */
export function relayHealthHttpUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  const httpBase = trimmed
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://')
    .replace(/\/room\/[A-Z0-9]{4}$/i, '');
  return `${httpBase}/health`;
}
