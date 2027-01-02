import { confirmRoomExit } from './mpSession';
import type { Context } from '../stack';
import { button, el, list } from '../widgets';
import { getActiveRelay, launchOnlineRace, mpLobbyScreen } from './mpLobby';

export interface OnlineResultsFooter {
  nodes: HTMLElement[];
  dispose(): void;
}

/** Online post-race footer controls (Host rematch / lobby return, guest wait note, leave room) and relay sync. */
export function createOnlineResultsFooter(ctx: Context): OnlineResultsFooter {
  const relay = getActiveRelay();
  const isHost = relay?.isHost ?? false;
  const onlineBtns: HTMLButtonElement[] = [];
  let offRelay: (() => void) | null = null;

  if (isHost && relay) {
    const rematchBtn = button('Rematch', () => {
      if (!launchOnlineRace(relay, ctx)) {
        relay.sendJson({ type: 'race:rematch', action: 'lobby' });
        ctx.nav.replace(mpLobbyScreen(relay));
      }
    }, 'primary');
    const syncRematch = () => {
      rematchBtn.disabled = (relay.roomState?.peers.length ?? 0) < 2;
    };
    syncRematch();
    offRelay = relay.onJson((msg) => {
      if (msg.type === 'room:state' || msg.type === 'peer:left') syncRematch();
    });
    const lobbyBtn = button('Return to Lobby', () => {
      relay.sendJson({ type: 'race:rematch', action: 'lobby' });
      ctx.nav.replace(mpLobbyScreen(relay));
    });
    onlineBtns.push(rematchBtn, lobbyBtn);
  }

  onlineBtns.push(button(isHost ? 'Close Room' : 'Leave Room', () => {
    if (!confirmRoomExit(relay)) return;
    ctx.leaveOnlineRoom?.();
    ctx.home();
  }));

  const nodes: HTMLElement[] = [
    ...(isHost ? [] : [el('p', 'mp-note', 'Waiting for host to choose the next race')]),
    list(...onlineBtns),
  ];

  return {
    nodes,
    dispose() {
      offRelay?.();
      offRelay = null;
    },
  };
}
