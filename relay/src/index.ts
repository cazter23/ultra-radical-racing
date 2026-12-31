export interface Env {
  ROOMS: DurableObjectNamespace;
  ASSETS: Fetcher;
}

interface PeerRecord {
  peerId: number;
  name: string;
  loadout: unknown;
  ready: boolean;
  rttMs: number;
  ws: WebSocket;
}

const NET_PROTOCOL_VERSION = 1;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }
    const match = /^\/room\/([A-Z0-9]{4})$/i.exec(url.pathname);
    const code = match ? match[1].toUpperCase() : (url.searchParams.get('room') ?? '').toUpperCase();
    if (!url.pathname.startsWith('/room/')) return env.ASSETS.fetch(request);
    if (!/^[A-Z0-9]{4}$/.test(code)) return new Response('Invalid room code', { status: 400, headers: CORS });
    const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
    return stub.fetch(request);
  },
};

export class RoomDurableObject implements DurableObject {
  private code = '';
  private hostId = 0;
  private nextPeerId = 1;
  private phase: 'lobby' | 'racing' = 'lobby';
  private config: Record<string, unknown> = {
    trackId: 'c1-shinkai-bay',
    laps: 3,
    difficulty: 'normal',
    look: 'night',
    aiCount: 2,
    mpCatchup: false,
    stockFairPlay: true,
  };
  private peers = new Map<number, PeerRecord>();

  private publicState() {
    return {
      code: this.code,
      hostId: this.hostId,
      phase: this.phase,
      config: this.config,
      peers: [...this.peers.values()].map((p) => ({
        peerId: p.peerId,
        name: p.name,
        loadout: p.loadout,
        ready: p.ready,
        rttMs: p.rttMs,
      })),
    };
  }

  private sendText(ws: WebSocket, msg: unknown) {
    try { ws.send(JSON.stringify(msg)); } catch { /* closed */ }
  }

  private broadcastText(msg: unknown, exceptPeerId = -1) {
    const raw = JSON.stringify(msg);
    for (const p of this.peers.values()) {
      if (p.peerId !== exceptPeerId) {
        try { p.ws.send(raw); } catch { /* closed */ }
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket', { status: 426 });
    }
    const url = new URL(request.url);
    const match = /^\/room\/([A-Z0-9]{4})$/i.exec(url.pathname);
    const urlCode = match ? match[1].toUpperCase() : (url.searchParams.get('room') ?? 'ROOM').toUpperCase();
    if (!this.code) this.code = urlCode;

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();

    let attachedPeer: PeerRecord | null = null;

    server.addEventListener('message', (ev) => {
      if (typeof ev.data !== 'string') {
        if (!attachedPeer) return;
        const buf = new Uint8Array(ev.data as ArrayBuffer);
        if (buf.length < 1) return;
        if (buf[0] === 0x01 && attachedPeer.peerId !== this.hostId) {
          this.peers.get(this.hostId)?.ws.send(ev.data);
        } else if ((buf[0] === 0x02 || buf[0] === 0x03) && attachedPeer.peerId === this.hostId) {
          for (const p of this.peers.values()) {
            if (p.peerId !== this.hostId) p.ws.send(ev.data);
          }
        }
        return;
      }

      let msg: Record<string, unknown>;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'net:ping') {
        if (attachedPeer && typeof msg.rttMs === 'number') {
          attachedPeer.rttMs = Math.max(0, Math.round(msg.rttMs));
        }
        this.sendText(server, { type: 'net:pong', t0: msg.t0, serverNow: Date.now() });
        return;
      }

      if (msg.type === 'room:create') {
        if (msg.protocolVersion !== undefined && msg.protocolVersion !== NET_PROTOCOL_VERSION) {
          this.sendText(server, {
            type: 'room:error',
            code: 'VERSION_MISMATCH',
            message: `Incompatible multiplayer protocol (client v${String(msg.protocolVersion)}, relay v${NET_PROTOCOL_VERSION}). Refresh to update.`,
          });
          return;
        }
        if (this.peers.size > 0) {
          this.sendText(server, { type: 'room:error', code: 'IN_PROGRESS', message: 'Room code already active, retry.' });
          return;
        }
        this.hostId = 0;
        this.nextPeerId = 1;
        this.phase = 'lobby';
        this.config = { ...this.config, ...(msg.config as object ?? {}) };
        attachedPeer = {
          peerId: 0,
          name: String(msg.name || 'Host').slice(0, 16),
          loadout: msg.loadout ?? { carId: 'default', slots: {} },
          ready: true,
          rttMs: 0,
          ws: server,
        };
        this.peers.set(0, attachedPeer);
        this.sendText(server, { type: 'room:joined', peerId: 0, code: this.code });
        this.sendText(server, { type: 'room:state', state: this.publicState() });
        return;
      }

      if (msg.type === 'room:join') {
        if (msg.protocolVersion !== undefined && msg.protocolVersion !== NET_PROTOCOL_VERSION) {
          this.sendText(server, {
            type: 'room:error',
            code: 'VERSION_MISMATCH',
            message: `Incompatible multiplayer protocol (client v${String(msg.protocolVersion)}, relay v${NET_PROTOCOL_VERSION}). Refresh to update.`,
          });
          return;
        }
        if (this.peers.size === 0) {
          this.sendText(server, { type: 'room:error', code: 'NOT_FOUND', message: `Room ${this.code} not found.` });
          return;
        }
        if (this.phase !== 'lobby') {
          this.sendText(server, { type: 'room:error', code: 'IN_PROGRESS', message: 'Race already in progress.' });
          return;
        }
        if (this.peers.size >= 4) {
          this.sendText(server, { type: 'room:error', code: 'FULL', message: 'Room is full (max 4 players).' });
          return;
        }
        const peerId = this.nextPeerId++;
        attachedPeer = {
          peerId,
          name: String(msg.name || `P${peerId + 1}`).slice(0, 16),
          loadout: msg.loadout ?? { carId: 'default', slots: {} },
          ready: false,
          rttMs: 0,
          ws: server,
        };
        this.peers.set(peerId, attachedPeer);
        this.sendText(server, { type: 'room:joined', peerId, code: this.code });
        this.broadcastText({ type: 'room:state', state: this.publicState() });
        return;
      }

      if (!attachedPeer) return;

      if (msg.type === 'lobby:config' && attachedPeer.peerId === this.hostId) {
        this.config = { ...this.config, ...(msg.config as object ?? {}) };
        const maxAi = Math.max(0, Math.min(6, 8 - this.peers.size));
        this.config.aiCount = Math.max(0, Math.min(maxAi, Math.round(Number(this.config.aiCount ?? 0))));
        this.broadcastText({ type: 'room:state', state: this.publicState() });
      } else if (msg.type === 'lobby:car') {
        if (msg.loadout) attachedPeer.loadout = msg.loadout;
        this.broadcastText({ type: 'room:state', state: this.publicState() });
      } else if (msg.type === 'lobby:ready') {
        attachedPeer.ready = Boolean(msg.ready);
        this.broadcastText({ type: 'room:state', state: this.publicState() });
      } else if (msg.type === 'race:load' && attachedPeer.peerId === this.hostId) {
        this.phase = 'racing';
        this.broadcastText(msg, attachedPeer.peerId);
      } else if (msg.type === 'race:loaded' && attachedPeer.peerId !== this.hostId) {
        const host = this.peers.get(this.hostId);
        if (host) this.sendText(host.ws, { type: 'race:loaded', peerId: attachedPeer.peerId });
      } else if (msg.type === 'race:go' && attachedPeer.peerId === this.hostId) {
        this.broadcastText(msg, attachedPeer.peerId);
      } else if (msg.type === 'race:rematch' && attachedPeer.peerId === this.hostId) {
        if (msg.action === 'lobby') {
          this.phase = 'lobby';
          for (const p of this.peers.values()) p.ready = p.peerId === this.hostId;
        }
        this.broadcastText(msg, attachedPeer.peerId);
        if (msg.action === 'lobby') this.broadcastText({ type: 'room:state', state: this.publicState() });
      }
    });

    const cleanup = () => {
      if (!attachedPeer) return;
      const leavingId = attachedPeer.peerId;
      const isHost = leavingId === this.hostId;
      this.peers.delete(leavingId);
      attachedPeer = null;
      this.broadcastText({ type: 'peer:left', peerId: leavingId, isHost });
      if (isHost) {
        for (const p of this.peers.values()) { try { p.ws.close(1000, 'Host left'); } catch { /* ignore */ } }
        this.peers.clear();
        this.phase = 'lobby';
      } else {
        this.broadcastText({ type: 'room:state', state: this.publicState() });
      }
    };
    server.addEventListener('close', () => {
      cleanup();
      try { server.close(1000, 'Closed'); } catch { /* already closed */ }
    });
    server.addEventListener('error', () => {
      cleanup();
      try { server.close(1011, 'Connection error'); } catch { /* already closed */ }
    });

    return new Response(null, { status: 101, webSocket: client });
  }
}
