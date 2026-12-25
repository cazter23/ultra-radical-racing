import type { CarLoadout } from '../car/customization';
import { relayRoomWsUrl } from './netConfig';
import { NET_PROTOCOL_VERSION, randomRoomCode, type LobbyConfig, type LobbyMessage, type RoomState } from './protocol';

export interface RelayProbeResult {
  ok: boolean;
  rttMs?: number;
  error?: string;
}

/** Opens a socket with cancellation; failed and cancelled handshakes always close it. */
function openSocket(url: string, signal: AbortSignal): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(signal.reason); return; }
    const ws = new WebSocket(url);
    ws.binaryType = 'arraybuffer';
    const cleanup = () => {
      ws.removeEventListener('open', opened);
      ws.removeEventListener('error', failed);
      ws.removeEventListener('close', failed);
      signal.removeEventListener('abort', aborted);
    };
    const fail = (error: unknown) => {
      cleanup();
      try { ws.close(); } catch { /* already closed */ }
      reject(error);
    };
    const opened = () => { cleanup(); resolve(ws); };
    const failed = () => fail(new Error('Cannot connect. Check your connection and try again.'));
    const aborted = () => fail(signal.reason);
    ws.addEventListener('open', opened);
    ws.addEventListener('error', failed);
    ws.addEventListener('close', failed);
    signal.addEventListener('abort', aborted, { once: true });
  });
}

/** Verifies an actual WebSocket round trip without creating or joining a room. */
export async function probeRelay(baseUrl: string, timeoutMs = 5000, signal?: AbortSignal): Promise<RelayProbeResult> {
  if (!baseUrl.trim()) return { ok: false, error: 'No server configured' };
  const ctrl = new AbortController();
  const cancel = () => ctrl.abort(signal?.reason);
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) cancel();
  const timer = setTimeout(() => ctrl.abort(new Error('Connection timed out')), timeoutMs);
  const t0 = performance.now();
  let ws: WebSocket | undefined;
  try {
    ws = await openSocket(relayRoomWsUrl(baseUrl), ctrl.signal);
    const socket = ws;
    await new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        socket.removeEventListener('message', message);
        socket.removeEventListener('close', closed);
        socket.removeEventListener('error', closed);
        ctrl.signal.removeEventListener('abort', aborted);
      };
      const closed = () => { cleanup(); reject(new Error('Connection closed')); };
      const aborted = () => { cleanup(); reject(ctrl.signal.reason); };
      const message = (ev: MessageEvent) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.type === 'net:pong' && msg.t0 === t0) { cleanup(); resolve(); }
        } catch { /* ignore unrelated data */ }
      };
      socket.addEventListener('message', message);
      socket.addEventListener('close', closed);
      socket.addEventListener('error', closed);
      ctrl.signal.addEventListener('abort', aborted, { once: true });
      if (ctrl.signal.aborted) { aborted(); return; }
      socket.send(JSON.stringify({ type: 'net:ping', t0 }));
    });
    return { ok: true, rttMs: Math.round(performance.now() - t0) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unreachable' };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
    ws?.close();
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
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pending: AbortController | null = null;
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
      if (this.ws !== ws) return;
      if (this.pingTimer !== null) { clearInterval(this.pingTimer); this.pingTimer = null; }
      this.ws = null;
      if (!this.closed) {
        this.closed = true;
        for (const fn of [...this.closeSubs]) fn(ev.reason || 'Disconnected');
      }
    });

    this.pingTimer = setInterval(() => {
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
    const code = randomRoomCode();
    return this.connect(baseUrl, code, {
      type: 'room:create',
      code,
      name,
      loadout,
      config,
      protocolVersion: NET_PROTOCOL_VERSION,
    });
  }

  /** Connects to the relay and joins an existing room as a Guest. */
  async joinRoom(baseUrl: string, code: string, name: string, loadout: CarLoadout): Promise<RoomState> {
    const normalized = code.toUpperCase().trim();
    if (!/^[A-Z0-9]{4}$/.test(normalized)) throw new Error('Enter the four-character room code.');
    return this.connect(baseUrl, normalized, {
      type: 'room:join',
      code: normalized,
      name,
      loadout,
      protocolVersion: NET_PROTOCOL_VERSION,
    });
  }

  private async connect(baseUrl: string, code: string, message: LobbyMessage): Promise<RoomState> {
    this.close();
    this.closed = false;
    const ctrl = new AbortController();
    this.pending = ctrl;
    const timer = setTimeout(() => ctrl.abort(new Error('Connection timed out. Try again.')), 5000);
    try {
      const ws = await openSocket(relayRoomWsUrl(baseUrl, code), ctrl.signal);
      if (ctrl.signal.aborted) { ws.close(); throw ctrl.signal.reason; }
      this.attachSocket(ws);
      return await new Promise<RoomState>((resolve, reject) => {
        const cleanup = () => { offJson(); offClose(); ctrl.signal.removeEventListener('abort', aborted); };
        const fail = (error: unknown) => { cleanup(); reject(error); };
        const aborted = () => fail(ctrl.signal.reason);
        const offClose = this.onClose(() => fail(new Error('Connection lost. Try again.')));
        const offJson = this.onJson((msg) => {
          if (msg.type === 'room:state') { cleanup(); resolve(msg.state); }
          else if (msg.type === 'room:error') fail(new Error(msg.message));
        });
        ctrl.signal.addEventListener('abort', aborted, { once: true });
        this.sendJson(message);
      });
    } catch (err) {
      if (this.pending === ctrl) this.close();
      throw err;
    } finally {
      clearTimeout(timer);
      if (this.pending === ctrl) this.pending = null;
    }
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
    const pending = this.pending;
    this.pending = null;
    pending?.abort(new Error('Connection cancelled'));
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
    this._rttMs = 0;
  }
}
