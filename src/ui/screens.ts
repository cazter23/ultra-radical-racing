import { cut, edition, panorama } from './courseArt';
import { MARQUES } from './circuit';
import { resultsTier } from '../audio/uiSfx';
import { gridIdentities, paintBadge } from '../game/racerIdentity';
import type { Car } from '../car/Car';
import { resolveLoadout } from '../car/customization';
import type { World } from '../game/world';
import type { RaceResult } from '../game/systems/race';
import { RACE } from '../game/raceConfig';
import { formatTime, formatUnfinishedGap, ordinal } from '../game/systems/raceHud';
import { PLAYER_ACCENTS } from '../input/splitBindings';
import { EVENTS, MODES } from '../meta/catalog';
import { formatCash, formatSignedCash, type RacePayout } from '../meta/economy';
import { recordRaceProgress, type PersonalBest } from '../meta/garage';
import { getTrackDef, trackDefForRoute } from '../tracks/registry';
import { getActiveRelay, launchOnlineRace, mpLobbyScreen } from './screens/mpLobby';
import { mpMenu } from './screens/mpMenu';
import { settings } from './settingsScreen';
import { picker, setup } from './setup';
import { button, content, el, list, printMenu, roll, screen } from './widgets';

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
      const icon = el('span', 'cover-icon');
      const paths = [
        'M4 30L10 3M10 5Q16 0 22 5T34 4L31 18Q25 23 19 18T7 18M15 5L12 16M26 8L23 19M10 10L31 13',
        'M3 6H17L13 18H2ZM21 13H35L31 25H17ZM6 23H12M23 7H29',
        'M3 22L7 13L12 7H26L32 14L35 23H3ZM7 14H31M8 19H12M26 19H30M7 24V28M31 24V28',
        'M4 7H32M4 16H32M4 25H32M12 3V11M24 12V20M16 21V29',
      ];
      icon.innerHTML = `<svg aria-hidden="true" viewBox="0 0 38 32" stroke="currentColor" stroke-width="3" fill="none"><path d="${paths[items.length] ?? ''}"/></svg>`;
      btn.prepend(idx);
      btn.append(icon);
      items.push(btn);
      return btn;
    };

    const play = button(MODES.length === 1 ? 'Solo Race' : 'Play', () => setup(ctx));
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

    const hintEl = el('p', 'home-hint');
    const hintTitle = el('strong', '');
    const hintDesc = el('span', '');
    hintEl.append(hintTitle, hintDesc);
    const setHint = (heading: string, desc: string) => {
      hintTitle.textContent = heading;
      hintDesc.textContent = desc;
    };
    const soloContext = `${resolved.car.name} · ${track.name}`;
    const soloDesc = best ? `${best} · Earn cash & personal bests` : 'Earn cash, unlock parts & set personal bests';
    play.onfocus = () => setHint(soloContext, soloDesc);
    mp.onfocus = () => setHint('2–4 Players · Free Play', 'Local splitscreen or online room codes · All cars unlocked');
    garage.onfocus = () => setHint(resolved.car.name, 'Customize paint, wheels, body kits & performance tunes');
    prefs.onfocus = () => setHint('Settings', 'Graphics, audio mix, chase camera, controls & save data');
    setHint(soloContext, soloDesc);

    const menu = printMenu(...buttons);

    const nav = el('div', 'home-nav');
    nav.append(menu, hintEl);

    const cashPill = el('div', 'cash-pill');
    cashPill.append(
      el('small', '', ctx.freeAll ? 'Free Play' : 'Cash'),
      el('strong', '', ctx.freeAll ? 'Unlocked' : formatCash(ctx.garage.cash)),
    );

    const make = MARQUES[resolved.car.id];
    const plate = el('span', 'cover-plate');
    plate.append(el('small', '', make?.[0] ?? 'P1'), el('strong', '', resolved.car.name));
    cashPill.prepend(plate);
    body.append(logo(), nav, cashPill);
  }, ctx => ctx.nav.replace(title()), { backLabel: 'Title' });
}

export { settings };

export function pause(isOnline = false, world?: World<Car>) {
  return screen('board pause', isOnline ? 'Race Live' : 'Paused', (body, ctx) => {
    if (isOnline) {
      body.append(el('p', 'mp-live-note', 'Online race stays live in the background — press Esc to return to track.'));
    }
    if (world) {
      const strip = el('div', 'race-interrupt');
      strip.append(el('strong', '', trackDefForRoute(world.track)?.name ?? 'Circuit'));
      const race = world.race;
      if (race && !isOnline) {
        for (const player of world.players) {
          const status = race.cars.get(player);
          if (!status) continue;
          const driver = world.players.length > 1 ? `P${(player.playerIndex ?? 0) + 1}  /  ` : '';
          strip.append(el('span', '', `${driver}${ordinal(status.position)}  ·  Lap ${status.lap}`));
        }
        strip.append(el('b', '', formatTime(race.elapsed)));
      }
      body.append(strip);
    }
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

export interface ResultsSummary {
  place: number;
  label: string;
  isWin: boolean;
  sfxPlace: number;
}

export function resolveResultsSummary(opts: {
  isMp: boolean;
  isOnline: boolean;
  localPosition: number;
  winnerPosition: number;
  winnerIsHuman: boolean;
  winnerName: string;
  bestHumanPosition: number;
}): ResultsSummary {
  if (!opts.isMp || opts.isOnline) {
    const place = opts.localPosition;
    return {
      place,
      label: place === 1 ? 'Victory' : 'Finish',
      isWin: place === 1,
      sfxPlace: place,
    };
  }
  return {
    place: opts.winnerIsHuman ? opts.winnerPosition : opts.bestHumanPosition,
    label: opts.winnerIsHuman ? `${opts.winnerName} Victory` : 'AI Victory',
    isWin: opts.winnerIsHuman,
    sfxPlace: opts.winnerIsHuman ? 1 : opts.bestHumanPosition,
  };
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
  const bestHumanPosition = Math.min(...order.filter(r => r.car.role === 'player').map(r => r.position));
  const summary = resolveResultsSummary({
    isMp,
    isOnline,
    localPosition: playerResult.position,
    winnerPosition: winner.position,
    winnerIsHuman: winner.car.role === 'player',
    winnerName: identities.get(winner.car as Car)?.name ?? 'Player',
    bestHumanPosition: isFinite(bestHumanPosition) ? bestHumanPosition : playerResult.position,
  });
  const circuit = trackDefForRoute(world.track);
  const trackId = circuit?.id;
  const carId = world.player.definition.id;
  let progress: ReturnType<typeof recordRaceProgress> | undefined;
  for (const r of order) {
    const row = rows.insertRow();
    const car = world.cars.find(c => c === r.car)!;
    if (!isMp) {
      if (r.car === world.player) row.className = 'rh-you';
    } else if (isOnline) {
      if (r.car === world.player) row.className = 'rh-you';
      else if (r.car.role === 'player') {
        row.className = 'rh-human';
        row.style.setProperty('--p-accent', PLAYER_ACCENTS[(car.playerIndex ?? 0) % PLAYER_ACCENTS.length]);
      }
    } else if (r.car.role === 'player') {
      row.className = 'rh-human';
      row.style.setProperty('--p-accent', PLAYER_ACCENTS[(car.playerIndex ?? 0) % PLAYER_ACCENTS.length]);
    }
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
  let offRelay: (() => void) | null = null;
  const scr = screen('results' + (summary.isWin ? ' win' : ''), '', (body, ctx) => {
    if (!isMp && trackId && payout && !payout.autopilot && !progress) {
      progress = recordRaceProgress(ctx.garage, trackId, carId, playerResult);
      if (progress.lapImproved || progress.raceImproved || progress.unlocked.length) ctx.saveGarage();
    }
    ctx.playUiSfx?.(resultsTier(summary.sfxPlace));
    const hasPayout = Boolean(payout && !payout.autopilot && payout.total > 0);
    const hasRecord = Boolean(progress && (progress.lapImproved || progress.raceImproved || progress.unlocked.length > 0));
    if (hasPayout) {
      setTimeout(() => { if (body.isConnected) ctx.playUiSfx?.('payout'); }, 360);
    }
    if (hasRecord) {
      setTimeout(() => { if (body.isConnected) ctx.playUiSfx?.('record'); }, hasPayout ? 740 : 400);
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
    const victor = winner.car as Car;
    const cover = el('div', 'finish-print');
    const scene = el('div', 'finish-scene');
    if (circuit) scene.innerHTML = panorama(circuit, 'dusk');
    const mast = el('div', 'press-name', 'Midnight Press');
    mast.append(el('small', '', circuit ? edition(circuit).kana || track : track));
    const place = el('h1', 'ink-place');
    place.setAttribute('aria-label', ordinal(summary.place) + ' ' + summary.label);
    place.innerHTML = cut(String(summary.place).padStart(2, '0'));
    const titles: Record<string, string[]> = {
      'c1-shinkai-bay': ['Bay champion', 'Bay podium', 'Bay after dark'],
      'c2-kurogane-ridge': ['Ridge king', 'Ridge podium', 'Over the ridge'],
      'c3-minato-interchange': ['Port champion', 'Port podium', 'Last freight'],
      'c4-arashi-dam': ['Canyon crown', 'Canyon podium', 'Through the canyon'],
      'c5-yotsuba-metro': ['Metro champion', 'Metro podium', 'After the last train'],
      'c6-tatsumi-wangan': ['Wangan champion', 'Wangan podium', 'Sunset over Tatsumi'],
      'c7-sakuragi-canal': ['Canal champion', 'Canal podium', 'Across the drawbridge'],
      'c8-kazan-steelworks': ['Foundry champion', 'Foundry podium', 'Out of the quarry'],
    };
    const tier = summary.isWin ? 0 : summary.place <= 3 ? 1 : 2;
    const headline = titles[trackId ?? '']?.[tier] ?? ['Victory', 'Podium', 'Finish'][tier];
    const stamp = el('span', 'ink-stamp', isMp && !isOnline ? summary.label : headline);
    const winnerTime = winner.finishTime === null ? '—' : formatTime(winner.finishTime);
    const ticker = el('div', 'press-ticker');
    ticker.append(el('b', '', `Winner / ${identities.get(victor)?.name}`), el('span', '', victor.definition.name),
      el('b', '', winnerTime));
    cover.append(scene, mast, place, stamp, ticker);
    if (isMp && !isOnline) {
      const places = el('div', 'local-places');
      for (const result of order.slice(0, 3)) {
        const car = result.car as Car;
        const tile = el('span', '', `${ordinal(result.position)}  /  ${identities.get(car)?.name}`);
        if (car.role === 'player') tile.style.borderColor = PLAYER_ACCENTS[car.playerIndex ?? 0];
        places.append(tile);
      }
      cover.append(places);
    }
    body.dataset.finish = summary.isWin ? 'win' : summary.place <= 3 ? 'podium' : 'finish';
    body.append(cover, el('h2', '', 'Results'), el('p', '', track), table);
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
        offRelay?.();
        offRelay = relay.onJson((msg) => {
          if (msg.type === 'room:state' || msg.type === 'peer:left') syncRematch();
        });
        const lobbyBtn = button('Return to Lobby', () => {
          relay.sendJson({ type: 'race:rematch', action: 'lobby' });
          ctx.nav.replace(mpLobbyScreen(relay));
        });
        onlineBtns.push(rematchBtn, lobbyBtn);
      }
      onlineBtns.push(button('Leave Room', () => {
        ctx.leaveOnlineRoom?.();
        ctx.home();
      }));
      body.append(
        rewardEl,
        ...(isHost ? [] : [el('p', 'mp-note', 'Waiting for Host to start a rematch or return to lobby...')]),
        list(...onlineBtns),
      );
    } else if (isMp) {
      body.append(
        rewardEl,
        list(
          button('Retry', ctx.retry),
          button('Setup', () => ctx.home('split')),
          button('Menu', () => ctx.home()),
        ),
      );
    } else {
      body.append(
        rewardEl,
        list(
          button('Retry', ctx.retry),
          button('Next', () => ctx.home('sp')),
          button('Garage', () => ctx.home('garage')),
          button('Menu', () => ctx.home()),
        ),
      );
    }
  }, ctx => {
    if (isOnline) ctx.leaveOnlineRoom?.();
    ctx.home();
  });
  return {
    mount: scr.mount,
    onInput: scr.onInput,
    unmount() {
      offRelay?.();
      offRelay = null;
      scr.unmount();
    },
  };
}
