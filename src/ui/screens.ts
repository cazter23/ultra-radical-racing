import { resultsTier } from '../audio/uiSfx';
import { gridIdentities, paintBadge } from '../game/racerIdentity';
import type { Car } from '../car/Car';
import { resolveLoadout } from '../car/customization';
import type { World } from '../game/world';
import type { RaceResult } from '../game/systems/race';
import { RACE } from '../game/raceConfig';
import { formatTime, formatUnfinishedGap, ordinal } from '../game/systems/raceHud';
import { EVENTS, MODES } from '../meta/catalog';
import { formatCash, formatSignedCash, type RacePayout } from '../meta/economy';
import { recordRaceProgress, type PersonalBest } from '../meta/garage';
import { getTrackDef, trackDefForRoute } from '../tracks/registry';
import { getActiveRelay, mpLobbyScreen } from './screens/mpLobby';
import { mpMenu } from './screens/mpMenu';
import { settings } from './settingsScreen';
import { picker, setup } from './setup';
import { button, content, el, list, roll, screen } from './widgets';

function logo() {
  return el('h1', 'logo', 'Ultra Radical Racing');
}

export function title() {
  return screen('title', '', (body, ctx) => {
    ctx.preview(ctx.players[0].loadout, 'title');
    ctx.setLook?.('night');
    const start = button('', () => {
      ctx.players[0].device = ctx.device;
      ctx.nav.replace(mainMenu());
    }, 'primary');
    start.append('Press ', el('kbd', 'key', 'Enter'), el('kbd', 'pad', 'Start'));
    body.append(logo(), start);
  });
}

function personalBestLine(best: PersonalBest | undefined, laps: number) {
  if (!best) return '';
  const race = best.raceByLaps[laps];
  return [
    best.lap !== undefined ? `Best lap ${formatTime(best.lap)}` : '',
    race !== undefined ? `Best ${laps}-lap race ${formatTime(race)}` : '',
  ].filter(Boolean).join(' · ');
}

export function mainMenu() {
  return screen('home', '', (body, ctx) => {
    const player = ctx.players[0];
    ctx.preview(player.loadout, 'home');
    ctx.setLook?.('night');
    const resolved = resolveLoadout(player.loadout);
    const track = getTrackDef(ctx.trackId);
    const laps = ctx.options.laps ?? ctx.mode.defaultsFor(track).laps;
    const best = personalBestLine(ctx.garage.bestTimes[track.id]?.[resolved.car.id], laps);

    const items: HTMLButtonElement[] = [];
    const addItem = (btn: HTMLButtonElement) => {
      const idx = el('small', 'idx', String(items.length + 1).padStart(2, '0'));
      idx.setAttribute('aria-hidden', 'true');
      btn.style.setProperty('--i', String(items.length));
      btn.prepend(idx);
      items.push(btn);
      return btn;
    };

    const play = button(MODES.length === 1 ? MODES[0].name : 'Play', () => setup(ctx));
    if (MODES.length === 1) content('mode', MODES[0].id, play, ctx);
    addItem(play);

    const mp = addItem(button('Multiplayer', () => ctx.nav.push(mpMenu())));
    const garage = addItem(button('Garage', () => ctx.nav.push(picker(player, () => ctx.nav.pop()))));
    const prefs = addItem(button('Settings', () => ctx.nav.push(settings())));
    const buttons = [play, mp, garage, prefs];
    if (EVENTS.length) {
      const career = button('Career', () => {});
      career.disabled = true;
      addItem(career);
      buttons.push(career);
    }

    const menu = list(...buttons);
    menu.addEventListener('pointermove', e => {
      if (!e.movementX && !e.movementY) return;
      const target = e.target instanceof Element ? e.target.closest<HTMLButtonElement>('button:enabled') : null;
      if (target && document.activeElement !== target) target.focus({ preventScroll: true });
    });

    const nav = el('div', 'home-nav');
    nav.append(menu);
    if (best) nav.append(el('p', 'home-hint', best));

    const cashPill = el('div', 'cash-pill');
    cashPill.append(
      el('small', '', ctx.freeAll ? 'Free Play' : 'Cash'),
      el('strong', '', ctx.freeAll ? 'Unlocked' : formatCash(ctx.garage.cash)),
    );

    body.append(logo(), nav, cashPill);
  }, ctx => ctx.nav.replace(title()), { backLabel: 'Title' });
}

export { settings };

export function pause(isOnline = false) {
  return screen('board pause', 'Paused', (body, ctx) => {
    const resumeBtn = button('Resume', ctx.resume);
    resumeBtn.dataset.noUiConfirm = '1';
    const items = [resumeBtn];
    if (!isOnline) items.push(button('Restart', ctx.retry));
    items.push(
      button('Settings', () => ctx.nav.push(settings())),
      button(isOnline ? 'Leave Room' : 'Quit to menu', () => {
        if (isOnline) ctx.leaveOnlineRoom?.();
        ctx.home();
      }),
    );
    body.append(list(...items));
  }, ctx => ctx.resume());
}

export function results(
  world: World<Car>,
  order: RaceResult[],
  track: string,
  payout?: RacePayout,
  balance?: number,
  isOnline = false,
) {
  const table = el('table');
  const header = table.createTHead().insertRow();
  header.append(el('th', '', 'Pos'), el('th', '', 'Racer'), el('th', 'rh-num', 'Time'), el('th', 'rh-num', 'Best lap'));
  const rows = table.createTBody();
  const fastest = Math.min(...order.flatMap(r => r.lapTimes));
  const identities = gridIdentities(world);
  const isMp = world.players.length > 1;
  const playerResult = order.find(r => r.car === world.player)!;
  const winner = order[0];
  const place = isMp ? winner.position : playerResult.position;
  const winnerLabel = isMp
    ? (winner.car.role === 'player' ? `${identities.get(winner.car as Car)?.name ?? 'Player'} Victory` : 'AI Victory')
    : (place === 1 ? 'Victory' : 'Finish');
  const trackId = trackDefForRoute(world.track)?.id;
  const carId = world.player.definition.id;
  let progress: ReturnType<typeof recordRaceProgress> | undefined;
  for (const r of order) {
    const row = rows.insertRow();
    const isHuman = isMp ? r.car.role === 'player' : r.car === world.player;
    if (isHuman) row.className = 'rh-you';
    const car = world.cars.find(c => c === r.car)!;
    const swatch = el('span', 'rh-badge');
    const identity = identities.get(car)!;
    paintBadge(swatch, car, identity);
    row.insertCell().textContent = String(r.position);
    const racer = row.insertCell();
    racer.append(swatch, identity.name);
    const time = row.insertCell();
    time.className = 'rh-num';
    if (r.finishTime !== null) time.append(roll(formatTime(r.finishTime)));
    else {
      time.classList.add('rh-dnf');
      time.textContent = formatUnfinishedGap(r.progress, Math.max(1, Math.round(RACE.laps)), world.track.length);
    }
    const best = Math.min(...r.lapTimes);
    if (best === fastest && isFinite(best)) racer.append(el('span', 'stamp', 'Fastest lap'));
    const lap = row.insertCell();
    lap.className = 'rh-num';
    lap.append(roll(isFinite(best) ? formatTime(best) : '—'));
  }
  return screen('results' + (place === 1 ? ' win' : ''), '', (body, ctx) => {
    if (!isMp && trackId && payout && !payout.autopilot && !progress) {
      progress = recordRaceProgress(ctx.garage, trackId, carId, playerResult);
      if (progress.lapImproved || progress.raceImproved || progress.unlocked.length) ctx.saveGarage();
    }
    ctx.playUiSfx?.(resultsTier(isMp ? 1 : place));
    const hasPayout = Boolean(payout && !payout.autopilot && payout.total > 0);
    const hasRecord = Boolean(progress && (progress.lapImproved || progress.raceImproved || progress.unlocked.length > 0));
    if (hasPayout) {
      setTimeout(() => { if (body.isConnected) ctx.playUiSfx?.('payout'); }, 360);
    }
    if (hasRecord) {
      setTimeout(() => { if (body.isConnected) ctx.playUiSfx?.('record'); }, hasPayout ? 740 : 400);
    }
    const podium = el('h1', 'podium');
    if (isMp) {
      podium.append(el('strong', '', '1'), el('sup', '', 'st'), el('em', '', winnerLabel));
    } else {
      podium.append(el('strong', '', String(place)), el('sup', '', ordinal(place).replace(/^\d+/, '')),
        el('em', '', winnerLabel));
    }
    let rewardEl: HTMLElement;
    if (payout) {
      const box = el('section', 'payout');
      const head = el('div', 'payout-head');
      const total = roll(formatSignedCash(payout.total));
      total.classList.add('payout-total');
      head.append(
        el('span', '', payout.autopilot ? 'Autopilot · No Payout' : 'Race settlement'),
        total,
        el('small', 'payout-bank', 'Bank ' + formatCash(balance ?? 0)),
      );

      const lines = el('div', 'payout-lines');
      const lapCount = Math.max(1, Math.round(RACE.laps));
      const baseLabel = (world.cars.length > 1 ? ordinal(payout.position) + ' Place' : 'Solo Run')
        + ` · ${lapCount} ${lapCount === 1 ? 'Lap' : 'Laps'}`;
      const appendLine = (label: string, amount: string) => {
        const line = el('div', 'payout-line');
        line.append(el('span', '', label), el('strong', '', amount));
        lines.append(line);
      };
      appendLine(baseLabel, formatCash(payout.basePurse));
      for (const s of payout.styleLines) appendLine(s.label, formatSignedCash(s.amount));

      const riskBar = el('div', 'payout-risk');
      riskBar.append(el('b', '', `Risk ×${payout.risk.multiplier.toFixed(2)}`));
      if (payout.risk.tags.length === 0) {
        riskBar.append(el('span', '', 'Standard ×1.00'));
      } else {
        for (const t of payout.risk.tags) {
          const pct = Math.round(t.delta * 100);
          riskBar.append(el('span', t.delta < 0 ? 'neg' : 'pos', `${t.detail} ${pct > 0 ? '+' : ''}${pct}%`));
        }
      }
      box.append(head, lines, riskBar);
      rewardEl = box;
    } else if (!isMp) {
      const reward = el('p', 'reward', 'Rewards');
      reward.append(el('span', '', '—'));
      rewardEl = reward;
    } else {
      const reward = el('p', 'reward', 'Multiplayer');
      reward.append(el('span', '', 'Free Play'));
      rewardEl = reward;
    }
    const best = !isMp && trackId ? personalBestLine(ctx.garage.bestTimes[trackId]?.[carId], playerResult.lapTimes.length) : '';
    body.append(podium, el('h2', '', 'Results'), el('p', '', track), table);
    if (best) {
      const records = progress?.lapImproved || progress?.raceImproved;
      const record = el('p', 'reward', best);
      if (records) record.prepend(el('span', 'stamp', 'New personal best'));
      body.append(record);
    }
    for (const reward of progress?.unlocked ?? []) body.append(el('p', 'reward', `Unlocked ${reward}`));
    if (isOnline) {
      const relay = getActiveRelay();
      const isHost = relay?.isHost ?? false;
      const onlineBtns: HTMLButtonElement[] = [];
      if (isHost && relay) {
        onlineBtns.push(button('Return to Lobby', () => {
          relay.sendJson({ type: 'race:rematch', action: 'lobby' });
          ctx.nav.replace(mpLobbyScreen(relay));
        }, 'primary'));
      }
      onlineBtns.push(button('Leave Room', () => {
        ctx.leaveOnlineRoom?.();
        ctx.home();
      }));
      body.append(rewardEl, ...(isHost ? [] : [el('p', 'mp-note', 'Waiting for Host to return to lobby...')]), list(...onlineBtns));
    } else {
      body.append(rewardEl, list(button('Retry', ctx.retry), button('Next', () => ctx.home(true)), button('Menu', () => ctx.home())));
    }
  }, ctx => {
    if (isOnline) ctx.leaveOnlineRoom?.();
    ctx.home();
  });
}
