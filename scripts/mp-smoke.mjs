// Exercise a running Cloudflare Worker (local or deployed), including its static game files.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const base = process.argv[2] || 'http://127.0.0.1:8787';
const vite = await createServer({ configFile: false, logLevel: 'error',
  server: { middlewareMode: true, watch: null } });
const clients = [];
function next(client, type) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { off(); reject(new Error(`Timed out waiting for ${type}`)); }, 5000);
    const off = client.onJson(msg => {
      if (msg.type === type) { clearTimeout(timer); off(); resolve(msg); }
    });
  });
}
function binary(client) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { off(); reject(new Error('Binary forwarding timed out')); }, 5000);
    const off = client.onBinary(buf => { clearTimeout(timer); off(); resolve(buf); });
  });
}
try {
  const { RelayClient, probeRelay } = await vite.ssrLoadModule('/src/net/RelayClient.ts');
  const { buildMultiplayerSetup } = await vite.ssrLoadModule('/src/game/raceSetup.ts');
  const { encodeClientInput, decodeClientInput, encodeRaceEvent, decodeRaceEvent } =
    await vite.ssrLoadModule('/src/net/protocol.ts');
  const page = await fetch(`${base}/?gfx=low&mute`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /<title>/);
  const script = /src="([^"]+\.js)"/.exec(html)?.[1];
  assert.ok(script, 'Production game script missing');
  assert.equal((await fetch(new URL(script, page.url))).status, 200);
  assert.equal((await probeRelay(base)).ok, true, 'WebSocket ping failed');
  for (let i = 0; i < 6; i++) clients.push(new RelayClient());
  const [host, guest, p3, p4, extra, other] = clients;
  const loadout = { carId: 'shinkai-rs', slots: {} };
  const room = await host.createRoom(base, 'Host', loadout, { aiCount: 0 });
  for (const [i, c] of [guest, p3, p4].entries()) await c.joinRoom(base, room.code, `P${i + 2}`, loadout);
  await assert.rejects(extra.joinRoom(base, room.code, 'Extra', loadout), /full/i);
  await assert.rejects(extra.joinRoom(base, '0000', 'Extra', loadout), /not found/i);
  const second = await other.createRoom(base, 'Other', loadout);
  assert.notEqual(second.code, room.code);
  const setup = buildMultiplayerSetup({ trackId: 'c1-shinkai-bay', players: [{}, {}, {}, {}],
    aiCount: 0, laps: 1, difficulty: 'normal', seed: 1 });
  const carMap = setup.entrants.map((e, i) => ({ entrantIndex: i, playerIndex: e.playerIndex, peerId: i }));
  for (let race = 0; race < 2; race++) {
    for (const c of [guest, p3, p4]) {
      const ready = next(host, 'room:state');
      c.sendJson({ type: 'lobby:ready', ready: true });
      await ready;
    }
    const load = next(guest, 'race:load');
    host.sendJson({ type: 'race:load', setup, seed: 1, carMap });
    await load;
    const loaded = next(host, 'race:loaded');
    guest.sendJson({ type: 'race:loaded' });
    assert.equal((await loaded).peerId, guest.peerId);
    const go = next(guest, 'race:go');
    host.sendJson({ type: 'race:go', hostTime: 0 });
    await go;
    const input = binary(host);
    guest.sendBinary(encodeClientInput({ playerIndex: 1, seq: 1,
      input: { throttle: 1, brake: 0, steer: 0, nitro: false, handbrake: false }, resetPressed: true }));
    assert.equal(decodeClientInput(await input).resetPressed, true);
    const finish = binary(guest);
    host.sendBinary(encodeRaceEvent({ kind: 'raceFinish', results: [] }));
    assert.equal(decodeRaceEvent(await finish).kind, 'raceFinish');
    const rematch = next(guest, 'race:rematch');
    const lobby = next(guest, 'room:state');
    host.sendJson({ type: 'race:rematch', action: 'lobby' });
    await rematch;
    assert.equal((await lobby).state.phase, 'lobby');
  }
  assert.equal(other.roomState.peers.length, 1);
  const left = next(host, 'peer:left'), guestLeft = next(guest, 'peer:left');
  p4.close();
  assert.equal((await left).isHost, false);
  await guestLeft;
  const hostLeft = next(guest, 'peer:left');
  host.close();
  assert.equal((await hostLeft).isHost, true);
  console.log('PASS: game assets, WebSocket ping, four players, full/missing rooms, load/go, inputs/reset, finish, rematch, isolation and departures');
} finally {
  clients.forEach(c => c.close());
  await vite.close();
}
