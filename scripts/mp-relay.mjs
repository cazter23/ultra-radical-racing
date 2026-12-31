import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const NET_PROTOCOL_VERSION = 1;

function randomCode() {
  let code = '';
  const bytes = crypto.randomBytes(4);
  for (let i = 0; i < 4; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return code;
}

function encodeFrame(opcode, payloadBuf) {
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuf]);
}

function wrapSocket(socket) {
  let buf = Buffer.alloc(0);
  let fragOpcode = 0;
  let fragChunks = [];
  let closed = false;
  const listeners = { text: [], binary: [], close: [] };

  const sendText = (obj) => {
    if (closed || socket.destroyed) return;
    socket.write(encodeFrame(0x1, Buffer.from(JSON.stringify(obj), 'utf8')));
  };
  const sendBinary = (data) => {
    if (closed || socket.destroyed) return;
    socket.write(encodeFrame(0x2, Buffer.isBuffer(data) ? data : Buffer.from(data)));
  };
  const close = () => {
    if (closed) return;
    closed = true;
    try { socket.write(encodeFrame(0x8, Buffer.alloc(0))); } catch { /* ignore */ }
    socket.end();
  };

  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const b0 = buf[0];
      const b1 = buf[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (buf.length < 4) return;
        payloadLen = buf.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buf.length < 10) return;
        const bigLen = buf.readBigUInt64BE(2);
        if (bigLen > 1048576n) { close(); return; }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      const maskLen = masked ? 4 : 0;
      if (buf.length < offset + maskLen + payloadLen) return;

      let payload = Buffer.from(buf.subarray(offset + maskLen, offset + maskLen + payloadLen));
      if (masked) {
        const mask = buf.subarray(offset, offset + 4);
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      }
      buf = buf.subarray(offset + maskLen + payloadLen);

      if (opcode === 0x8) {
        closed = true;
        socket.end();
        for (const fn of listeners.close) fn();
        return;
      }
      if (opcode === 0x9) {
        if (!socket.destroyed) socket.write(encodeFrame(0xa, payload));
        continue;
      }
      if (opcode === 0xa) continue;

      if (opcode !== 0x0) {
        if (!fin) {
          fragOpcode = opcode;
          fragChunks = [payload];
          continue;
        }
        if (opcode === 0x1) {
          const txt = payload.toString('utf8');
          for (const fn of listeners.text) fn(txt);
        } else if (opcode === 0x2) {
          for (const fn of listeners.binary) fn(payload);
        }
      } else if (fragOpcode !== 0) {
        fragChunks.push(payload);
        if (fin) {
          const combined = Buffer.concat(fragChunks);
          const op = fragOpcode;
          fragOpcode = 0;
          fragChunks = [];
          if (op === 0x1) {
            const txt = combined.toString('utf8');
            for (const fn of listeners.text) fn(txt);
          } else if (op === 0x2) {
            for (const fn of listeners.binary) fn(combined);
          }
        }
      }
    }
  });

  socket.on('close', () => {
    if (closed) return;
    closed = true;
    for (const fn of listeners.close) fn();
  });
  socket.on('error', () => {
    if (closed) return;
    closed = true;
    for (const fn of listeners.close) fn();
  });

  return {
    sendText,
    sendBinary,
    close,
    onText: (fn) => listeners.text.push(fn),
    onBinary: (fn) => listeners.binary.push(fn),
    onClose: (fn) => listeners.close.push(fn),
  };
}

/** Starts a lightweight room relay server matching the Cloudflare Worker Durable Object protocol. */
export function startRelayServer(port = Number(process.env.PORT ?? 8787)) {
  const rooms = new Map();

  const publicState = (room) => ({
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    config: room.config,
    peers: [...room.peers.values()].map((p) => ({
      peerId: p.peerId,
      name: p.name,
      loadout: p.loadout,
      ready: p.ready,
      rttMs: p.rttMs,
    })),
  });

  const broadcastText = (room, obj, exceptPeerId = -1) => {
    for (const peer of room.peers.values()) {
      if (peer.peerId !== exceptPeerId) peer.ws.sendText(obj);
    }
  };

  const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('URR MP Relay');
  });

  server.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key) { socket.destroy(); return; }
    const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n'
      + 'Upgrade: websocket\r\n'
      + 'Connection: Upgrade\r\n'
      + `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );

    const ws = wrapSocket(socket);
    let currentRoom = null;
    let currentPeer = null;

    ws.onText((raw) => {
      let msg;
      try { msg = JSON.parse(raw); } catch { return; }
      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'net:ping') {
        if (currentPeer && typeof msg.rttMs === 'number') {
          currentPeer.rttMs = Math.max(0, Math.round(msg.rttMs));
        }
        ws.sendText({ type: 'net:pong', t0: msg.t0, serverNow: Date.now() });
        return;
      }

      if (msg.type === 'room:create') {
        if (msg.protocolVersion !== undefined && msg.protocolVersion !== NET_PROTOCOL_VERSION) {
          ws.sendText({
            type: 'room:error',
            code: 'VERSION_MISMATCH',
            message: `Incompatible multiplayer protocol (client v${String(msg.protocolVersion)}, relay v${NET_PROTOCOL_VERSION}). Refresh to update.`,
          });
          return;
        }
        let code = typeof msg.code === 'string' ? msg.code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) : '';
        if (code.length !== 4 || rooms.has(code)) {
          do { code = randomCode(); } while (rooms.has(code));
        }
        const room = {
          code,
          hostId: 0,
          nextPeerId: 1,
          phase: 'lobby',
          config: {
            trackId: 'c1-shinkai-bay',
            laps: 3,
            difficulty: 'normal',
            look: 'night',
            aiCount: 2,
            mpCatchup: false,
            stockFairPlay: true,
            ...(msg.config ?? {}),
          },
          peers: new Map(),
        };
        const peer = {
          peerId: 0,
          name: String(msg.name || 'Host').slice(0, 16),
          loadout: msg.loadout ?? { carId: 'default', slots: {} },
          ready: true,
          rttMs: 0,
          ws,
        };
        room.peers.set(0, peer);
        rooms.set(code, room);
        currentRoom = room;
        currentPeer = peer;
        ws.sendText({ type: 'room:joined', peerId: 0, code });
        ws.sendText({ type: 'room:state', state: publicState(room) });
        return;
      }

      if (msg.type === 'room:join') {
        if (msg.protocolVersion !== undefined && msg.protocolVersion !== NET_PROTOCOL_VERSION) {
          ws.sendText({
            type: 'room:error',
            code: 'VERSION_MISMATCH',
            message: `Incompatible multiplayer protocol (client v${String(msg.protocolVersion)}, relay v${NET_PROTOCOL_VERSION}). Refresh to update.`,
          });
          return;
        }
        const code = String(msg.code ?? '').toUpperCase().trim();
        const room = rooms.get(code);
        if (!room) {
          ws.sendText({ type: 'room:error', code: 'NOT_FOUND', message: `Room ${code} not found.` });
          return;
        }
        if (room.phase !== 'lobby') {
          ws.sendText({ type: 'room:error', code: 'IN_PROGRESS', message: 'Race already in progress.' });
          return;
        }
        if (room.peers.size >= 4) {
          ws.sendText({ type: 'room:error', code: 'FULL', message: 'Room is full (max 4 players).' });
          return;
        }
        const peerId = room.nextPeerId++;
        const peer = {
          peerId,
          name: String(msg.name || `P${peerId + 1}`).slice(0, 16),
          loadout: msg.loadout ?? { carId: 'default', slots: {} },
          ready: false,
          rttMs: 0,
          ws,
        };
        room.peers.set(peerId, peer);
        currentRoom = room;
        currentPeer = peer;
        ws.sendText({ type: 'room:joined', peerId, code });
        broadcastText(room, { type: 'room:state', state: publicState(room) });
        return;
      }

      if (!currentRoom || !currentPeer) return;

      if (msg.type === 'lobby:config' && currentPeer.peerId === currentRoom.hostId) {
        currentRoom.config = { ...currentRoom.config, ...msg.config };
        const maxAi = Math.max(0, Math.min(6, 8 - currentRoom.peers.size));
        currentRoom.config.aiCount = Math.max(0, Math.min(maxAi, Math.round(currentRoom.config.aiCount ?? 0)));
        broadcastText(currentRoom, { type: 'room:state', state: publicState(currentRoom) });
        return;
      }

      if (msg.type === 'lobby:car') {
        if (msg.loadout) currentPeer.loadout = msg.loadout;
        broadcastText(currentRoom, { type: 'room:state', state: publicState(currentRoom) });
        return;
      }

      if (msg.type === 'lobby:ready') {
        currentPeer.ready = Boolean(msg.ready);
        broadcastText(currentRoom, { type: 'room:state', state: publicState(currentRoom) });
        return;
      }

      if (msg.type === 'race:load' && currentPeer.peerId === currentRoom.hostId) {
        currentRoom.phase = 'racing';
        broadcastText(currentRoom, msg, currentPeer.peerId);
        return;
      }

      if (msg.type === 'race:loaded') {
        const host = currentRoom.peers.get(currentRoom.hostId);
        if (host && currentPeer.peerId !== currentRoom.hostId) {
          host.ws.sendText({ type: 'race:loaded', peerId: currentPeer.peerId });
        }
        return;
      }

      if (msg.type === 'race:go' && currentPeer.peerId === currentRoom.hostId) {
        broadcastText(currentRoom, msg, currentPeer.peerId);
        return;
      }

      if (msg.type === 'race:rematch' && currentPeer.peerId === currentRoom.hostId) {
        if (msg.action === 'lobby') {
          currentRoom.phase = 'lobby';
          for (const p of currentRoom.peers.values()) p.ready = p.peerId === currentRoom.hostId;
        }
        broadcastText(currentRoom, msg, currentPeer.peerId);
        if (msg.action === 'lobby') {
          broadcastText(currentRoom, { type: 'room:state', state: publicState(currentRoom) });
        }
      }
    });

    ws.onBinary((payload) => {
      if (!currentRoom || !currentPeer || payload.length < 1) return;
      const packetType = payload[0];
      if (packetType === 0x01) {
        // CLIENT_INPUT: forward from Guest -> Host
        if (currentPeer.peerId !== currentRoom.hostId) {
          const host = currentRoom.peers.get(currentRoom.hostId);
          host?.ws.sendBinary(payload);
        }
      } else if (packetType === 0x02 || packetType === 0x03) {
        // WORLD_SNAPSHOT / RACE_EVENT: forward from Host -> all Guests
        if (currentPeer.peerId === currentRoom.hostId) {
          for (const peer of currentRoom.peers.values()) {
            if (peer.peerId !== currentRoom.hostId) peer.ws.sendBinary(payload);
          }
        }
      }
    });

    ws.onClose(() => {
      if (!currentRoom || !currentPeer) return;
      const room = currentRoom;
      const leavingId = currentPeer.peerId;
      const isHost = leavingId === room.hostId;
      room.peers.delete(leavingId);
      currentRoom = null;
      currentPeer = null;
      if (room.peers.size === 0) {
        rooms.delete(room.code);
        return;
      }
      broadcastText(room, { type: 'peer:left', peerId: leavingId, isHost });
      if (isHost) {
        rooms.delete(room.code);
      } else {
        broadcastText(room, { type: 'room:state', state: publicState(room) });
      }
    });
  });

  return new Promise((resolve) => {
    server.listen(port, '0.0.0.0', () => {
      const addr = server.address();
      resolve({ server, port: typeof addr === 'object' && addr ? addr.port : port });
    });
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  startRelayServer().then(({ port }) => {
    console.log(`[urr-relay] listening on ws://0.0.0.0:${port}`);
  });
}
