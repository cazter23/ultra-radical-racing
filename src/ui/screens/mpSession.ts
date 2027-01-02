import { buildMultiplayerSetup } from '../../game/raceSetup';
import { ClientSession } from '../../net/ClientSession';
import { HostSession } from '../../net/HostSession';
import type { CarAssignment, RoomState } from '../../net/protocol';
import type { RelayClient } from '../../net/RelayClient';
import type { Context, Screen } from '../stack';
import { applyFairPlayLoadout } from './mpWidgets';

let activeRelay: RelayClient | null = null;
let detachGlobalHandlers: (() => void) | null = null;

export interface RelayScreenHandlers {
  readonly openLobby: (relay: RelayClient) => Screen;
  readonly openRoom: (notice: string) => Screen;
}

export function getActiveRelay(): RelayClient | null {
  return activeRelay;
}

export function closeActiveRelay(): void {
  detachGlobalHandlers?.();
  detachGlobalHandlers = null;
  const relay = activeRelay;
  activeRelay = null;
  relay?.close();
}

function attachGlobalRaceHandlers(relay: RelayClient, ctx: Context, handlers: RelayScreenHandlers) {
  const offJson = relay.onJson((msg) => {
    if (msg.type === 'race:load') {
      if (relay.isHost) return;
      const clientSession = new ClientSession(relay, msg.carMap);
      ctx.start({ ...msg.setup, localPlayerIndex: clientSession.localPlayerIndex }, clientSession);
    } else if (msg.type === 'race:rematch' && msg.action === 'lobby') {
      if (!relay.isHost && relay.roomState) {
        ctx.nav.replace(handlers.openLobby(relay));
      }
    } else if (msg.type === 'peer:left' && msg.isHost) {
      closeActiveRelay();
      ctx.home();
      ctx.nav.push(handlers.openRoom('Host closed the room.'));
    }
  });
  const offClose = relay.onClose(() => {
    if (activeRelay === relay) {
      detachGlobalHandlers?.();
      detachGlobalHandlers = null;
      activeRelay = null;
      ctx.home();
      ctx.nav.push(handlers.openRoom('Connection to room relay lost.'));
    }
  });
  return () => {
    offJson();
    offClose();
  };
}

export function setRelay(relay: RelayClient, ctx: Context, handlers: RelayScreenHandlers): void {
  detachGlobalHandlers?.();
  activeRelay?.close();
  activeRelay = relay;
  detachGlobalHandlers = attachGlobalRaceHandlers(relay, ctx, handlers);
}

/** Normalizes user-entered room codes to 4 uppercase alphanumeric characters. */
export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

/** Reads a 4-character invite code from `?room=` or `?join=` search parameters. */
export function roomCodeFromSearch(search: string): string {
  const params = new URLSearchParams(search);
  const raw = params.get('room') ?? params.get('join') ?? '';
  const code = normalizeRoomCode(raw);
  return code.length === 4 ? code : '';
}

/** Builds a clean shareable room invite link preserving subpath deployments (e.g. GitHub Pages). */
export function buildRoomInviteUrl(baseHref: string, code: string, customRelayUrl = ''): string {
  const url = new URL(baseHref);
  url.search = '';
  url.hash = '';
  const normalized = normalizeRoomCode(code);
  if (normalized) url.searchParams.set('room', normalized);
  const relay = customRelayUrl.trim();
  if (relay) url.searchParams.set('relay', relay);
  return url.toString();
}

/** Host helper: builds setup & carMap from current room state and launches the race (or rematch). */
export function launchOnlineRace(relay: RelayClient, ctx: Context, state: RoomState | null = relay.roomState): boolean {
  if (!state || !relay.isHost || state.peers.length < 2) return false;
  const orderedPeers = [...state.peers].sort((a, b) => a.peerId - b.peerId);
  const maxAi = Math.max(0, Math.min(6, 8 - orderedPeers.length));
  const aiCount = Math.max(0, Math.min(maxAi, state.config.aiCount));
  const seed = (Date.now() >>> 0) || 1;
  const stockFairPlay = state.config.stockFairPlay !== false;
  const setup = buildMultiplayerSetup({
    trackId: state.config.trackId,
    players: orderedPeers.map((p) => {
      const loadout = applyFairPlayLoadout(p.loadout, stockFairPlay);
      return {
        label: p.name,
        carId: loadout.carId,
        loadout,
      };
    }),
    aiCount,
    laps: state.config.laps,
    difficulty: state.config.difficulty,
    look: state.config.look,
    seed,
    mpCatchup: state.config.mpCatchup,
  });
  const carMap: CarAssignment[] = setup.entrants.map((e, entrantIndex) => ({
    entrantIndex,
    ...(e.driver === 'player'
      ? {
          playerIndex: e.playerIndex,
          peerId: orderedPeers[e.playerIndex ?? 0]?.peerId ?? 0,
        }
      : { peerId: 'ai' as const }),
  }));
  relay.sendJson({ type: 'race:load', setup, seed, carMap });
  const hostSession = new HostSession(relay, carMap);
  ctx.start({ ...setup, localPlayerIndex: hostSession.localPlayerIndex }, hostSession);
  return true;
}

export function confirmRoomExit(relay = getActiveRelay()) {
  return !relay?.isHost || (relay.roomState?.peers.length ?? 0) < 2 ||
    window.confirm('Close this room and disconnect all drivers?');
}
