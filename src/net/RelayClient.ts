import type { CarLoadout } from '../car/customization';
import { relayHealthHttpUrl, relayRoomWsUrl } from './netConfig';
import { randomRoomCode, type LobbyConfig, type LobbyMessage, type RoomState } from './protocol';

export interface RelayProbeResult {
  ok: boolean;
  rttMs?: number;
  error?: string;
}

/** Tests reachability of a relay server via `/health` (and falls back cleanly on timeout/CORS block). */
export async function probeRelay(baseUrl: string, timeoutMs = 1500): Promise<RelayProbeResult> {
  const url = relayHealthHttpUrl(baseUrl);
  if (!url) return { ok: false, error: 'No relay URL configured' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const t0 = performance.now();
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    return { ok: true, rttMs: Math.round(performance.now() - t0) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unreachable' };
  } finally {
    clearTimeout(timer);
  }
}

export interface NetTransport {
  readonly peerId: number;
  readonly isHost: boolean;
  readonly roomState: RoomState | null;
  sendJson(msg: LobbyMessage): void;
  sendBinary(buf: ArrayBuffer): void;
  onJson(fn: (msg: LobbyMessage) => void): () => void;
  onBinary(fn: (buf: ArrayBuffer) => void): () => void;
  onClose(fn: (reason: string) => void): () => void;
}

/**
 * Browser WebSocket client managing one Multiplayer room connection.
 * Survives individual `Game` load/race/rematch cycles cleanly until explicitly `close()`d.
 */
export class RelayClient implements NetTransport {
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  private jsonSubs = new Set<(msg: LobbyMessage) => void>();
  private binSubs = new Set<(buf: ArrayBuffer) => void>();
  private closeSubs = new Set<(reason: string) => void>();
  private _peerId = -1;
  private _roomState: RoomState | null = null;
  private _rttMs = 0;
  private closed = false;

  get peerId(): number { return this._peerId; }
  get isHost(): boolean { return this._roomState ? this._peerId === this._roomState.hostId : this._peerId === 0; }
  get roomState(): RoomState | null { return this._roomState; }
  get rttMs(): number { return this._rttMs; }
  get connected(): boolean { return this.ws !== null && this.ws.readyState === WebSocket.OPEN; }

  private openSocket(wsUrl: string): Promise<WebSocket> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      ws.binaryType = 'arraybuffer';
      const onErr = () => {
        ws.removeEventListener('open', onOpen);
        reject(new Error(`Unable to connect to ${wsUrl}`));
      };
      const onOpen = () => {
        ws.removeEventListener('error', onErr);
        resolve(ws);
      };
      ws.addEventListener('error', onErr);
      ws.addEventListener('open', onOpen);
    });
  }

  private attachSocket(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener('message', (ev) => {
      if (typeof ev.data === 'string') {
        try {
          const msg = JSON.parse(ev.data) as LobbyMessage;
          if (msg.type === 'net:pong') {
            this._rttMs = Math.max(0, Math.round(performance.now() - msg.t0));
            return;
          }
          if (msg.type === 'room:joined') this._peerId = msg.peerId;
          else if (msg.type === 'room:state') this._roomState = msg.state;
          for (const fn of [...this.jsonSubs]) fn(msg);
        } catch { /* ignore invalid JSON */ }
      } else if (ev.data instanceof ArrayBuffer) {
        for (const fn of [...this.binSubs]) fn(ev.data);
      }
    });

    ws.addEventListener('close', (ev) => {
      if (this.pingTimer !== null) { clearInterval(this.pingTimer); this.pingTimer = null; }
      this.ws = null;
      if (!this.closed) {
        this.closed = true;
        for (const fn of [...this.closeSubs]) fn(ev.reason || 'Disconnected');
      }
    });

    this.pingTimer = window.setInterval(() => {
      this.sendJson({ type: 'net:ping', t0: performance.now(), rttMs: this._rttMs });
    }, 1000);
  }

  /** Connects to the relay and creates a new 4-letter room as Host (`peerId = 0`). */
  async createRoom(
    baseUrl: string,
    name: string,
    loadout: CarLoadout,
    config?: Partial<LobbyConfig>,
  ): Promise<RoomState> {
    this.close();
    this.closed = false;
    const candidate = randomRoomCode();
    const ws = await this.openSocket(relayRoomWsUrl(baseUrl, candidate));
    this.attachSocket(ws);

    return new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error('Room creation timed out'));
      }, 4000);
      const off = this.onJson((msg) => {
        if (done) return;
        if (msg.type === 'room:state') {
          done = true;
          cleanup();
          resolve(msg.state);
        } else if (msg.type === 'room:error') {
          done = true;
          cleanup();
          reject(new Error(msg.message));
        }
      });
      const cleanup = () => { clearTimeout(timer); off(); };
      this.sendJson({ type: 'room:create', code: candidate, name, loadout, config });
    });
  }

  /** Connects to the relay and joins an existing 4-letter room code as a Guest. */
  async joinRoom(baseUrl: string, code: string, name: string, loadout: CarLoadout): Promise<RoomState> {
    this.close();
    this.closed = false;
    const normCode = code.toUpperCase().trim();
    const ws = await this.openSocket(relayRoomWsUrl(baseUrl, normCode));
    this.attachSocket(ws);

    return new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error('Join room timed out'));
      }, 4000);
      const off = this.onJson((msg) => {
        if (done) return;
        if (msg.type === 'room:state') {
          done = true;
          cleanup();
          resolve(msg.state);
        } else if (msg.type === 'room:error') {
          done = true;
          cleanup();
          reject(new Error(msg.message));
        }
      });
      const cleanup = () => { clearTimeout(timer); off(); };
      this.sendJson({ type: 'room:join', code: normCode, name, loadout });
    });
  }

  sendJson(msg: LobbyMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  sendBinary(buf: ArrayBuffer): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(buf);
    }
  }

  onJson(fn: (msg: LobbyMessage) => void): () => void {
    this.jsonSubs.add(fn);
    return () => { this.jsonSubs.delete(fn); };
  }

  onBinary(fn: (buf: ArrayBuffer) => void): () => void {
    this.binSubs.add(fn);
    return () => { this.binSubs.delete(fn); };
  }

  onClose(fn: (reason: string) => void): () => void {
    this.closeSubs.add(fn);
    return () => { this.closeSubs.delete(fn); };
  }

  close(): void {
    this.closed = true;
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      try { this.ws.close(1000, 'Client closed'); } catch { /* ignore */ }
      this.ws = null;
    }
    this._peerId = -1;
    this._roomState = null;
  }
}
