// Solo race setup flow: circuit atlas, car picker step, race rules/payout-risk preview, and launch.
import { getCar } from '../car/cars';
import { CUSTOM_SLOTS, resolveLoadout } from '../car/customization';
import { formatTime } from '../game/systems/raceHud';
import { isUnlocked } from '../meta/access';
import { classesFor, MODES, type Mode, type Options } from '../meta/catalog';
import {
  computeRisk,
  estimatePodiumPurses,
  estimateRaceDurationSec,
  formatCash,
  formatDurationApprox,
  riskDeltaForOption,
} from '../meta/economy';
import type { LookPresetId } from '../render/lookPresets';
import { getTrackDef, TRACKS } from '../tracks/registry';
import { atlas } from './atlas';
import { layout } from './circuit';
import { picker } from './garageBrowse';
import type { Context, Screen } from './stack';
import { button, content, el, grid, list, option, roll, screen } from './widgets';

const LOOK_LABELS: Record<string, string> = {
  daylight: 'Daylight',
  goldenHour: 'Golden Hour',
  dusk: 'Dusk',
  night: 'Night',
};

const OPTION_HELP: Record<keyof Options | 'start', string> = {
  laps: 'Race distance. More laps increase base purse and podium rewards.',
  difficulty: 'AI pace & tune scaling. Hard upgrades rivals and pays +50%.',
  rivals: 'Number of AI opponents (0 for Solo Run). Full 5-rival grids add +10%.',
  look: 'Time of day updates live lighting. Darker conditions pay higher risk bonuses.',
  start: 'Lock in these rules and launch onto the starting grid.',
};

function track(next: () => void) {
  return screen('destination', 'Circuit select', (body, ctx) => {
    atlas(body, TRACKS.filter(t => t.selectable || ctx.dev), ctx, next);
  });
}

function options(mode: Mode, next: () => void) {
  return screen('board pre-race solo-options', 'Race Setup', (body, ctx) => {
    const route = getTrackDef(ctx.trackId);
    const mapData = layout(route);
    const className = (id: string) => classesFor().find(c => c.id === getCar(id).class)?.name ?? getCar(id).class;

    const leadLoadout = ctx.players[0].loadout;
    const resolvedCar = resolveLoadout(leadLoadout);
    const isTuned = ['engine', 'turbo', 'tyres', 'drift'].some(
      k => (resolvedCar.slots[k] ?? CUSTOM_SLOTS[k].default) !== CUSTOM_SLOTS[k].default,
    );
    const bestLap = ctx.garage.bestTimes[route.id]?.[resolvedCar.car.id]?.lap;

    const cashPill = el('div', 'cash-pill');
    cashPill.append(
      el('small', '', ctx.freeAll ? 'Free Play' : 'Cash'),
      el('strong', '', ctx.freeAll ? 'Unlocked' : formatCash(ctx.garage.cash)),
    );

    const summaryStrip = el('div', 'pre-race-summary');
    summaryStrip.append(
      el('strong', '', route.name),
      el('span', '', `${mapData.km} km`),
      el('span', '', '·'),
      el('strong', '', `${resolvedCar.car.name}`),
      el('span', '', `${className(resolvedCar.car.id)} · ${isTuned ? 'Tuned' : 'Stock'}`),
    );
    if (bestLap !== undefined) {
      summaryStrip.append(el('span', '', '·'), el('span', 'pre-race-best', `Best lap ${formatTime(bestLap)}`));
    }

    const defaults = {
      ...mode.defaultsFor(route),
      difficulty: ctx.settings.defaultDifficulty,
    };
    ctx.preview(leadLoadout, 'home');
    ctx.setLook?.((ctx.options.look ?? defaults.look) as LookPresetId);

    const showRisk = mode.showRiskCard !== false;
    const riskCard = showRisk ? el('aside', 'risk-card') : undefined;
    const helpBar = el('p', 'option-help', OPTION_HELP.start);

    const renderRisk = () => {
      if (!showRisk || !riskCard) return;
      const merged = { ...defaults, ...ctx.options };
      const riskOpts = {
        laps: merged.laps,
        difficulty: merged.difficulty,
        look: merged.look,
        rivals: merged.rivals,
      };
      const risk = computeRisk(riskOpts);
      const purses = estimatePodiumPurses(riskOpts);
      const approxDur = formatDurationApprox(
        estimateRaceDurationSec(mapData.length, merged.laps, resolvedCar.stats.maxSpeed),
      );
      const rivalTuneLabel = merged.difficulty === 'easy'
        ? 'Relaxed pace'
        : merged.difficulty === 'hard'
          ? 'Up-tuned · Aggressive'
          : 'Matched tune';

      const multCls = risk.multiplier >= 1.4 ? ' high' : risk.multiplier < 1 ? ' low' : '';
      const hero = el('div', 'risk-hero');
      const multEl = roll(`×${risk.multiplier.toFixed(2)}`);
      multEl.classList.add('risk-mult');
      if (multCls) multEl.classList.add(multCls.trim());
      hero.append(multEl, el('span', '', 'Risk Multiplier'));

      const listBox = el('div', 'risk-list');
      const distLine = el('div');
      distLine.append(
        el('span', '', `Distance · ${merged.laps} ${merged.laps === 1 ? 'Lap' : 'Laps'} (${approxDur})`),
        el('strong', '', `×${purses.lapScale.toFixed(2)} base`),
      );
      listBox.append(distLine);

      if (merged.rivals > 0) {
        const paceLine = el('div');
        paceLine.append(
          el('span', '', `Rivals · ${merged.rivals} AI`),
          el('strong', '', rivalTuneLabel),
        );
        listBox.append(paceLine);
      }

      if (risk.tags.length === 0) {
        const line = el('div');
        line.append(el('span', '', 'Standard stakes'), el('strong', '', '×1.00'));
        listBox.append(line);
      } else {
        for (const tag of risk.tags) {
          const pct = Math.round(tag.delta * 100);
          const line = el('div');
          line.append(
            el('span', '', `${tag.label} · ${tag.detail}`),
            el('strong', tag.delta < 0 ? 'neg' : 'pos', `${pct > 0 ? '+' : ''}${pct}%`),
          );
          listBox.append(line);
        }
      }

      const estBox = el('div', 'risk-est');
      const estRow = el('div', 'risk-est-row');
      estRow.append(el('span', '', 'Est. 1st Place'), el('strong', '', formatCash(purses.first)));
      estBox.append(estRow);
      if (merged.rivals > 0) {
        const podium = el('div', 'risk-podium');
        podium.append(
          el('span', '', `2nd ${formatCash(purses.second)}`),
          el('span', '', `3rd ${formatCash(purses.third)}`),
        );
        estBox.append(podium);
      }
      estBox.append(el('small', 'risk-note', 'Plus fastest lap, near-miss, drift & clean-lap bonuses'));

      riskCard.replaceChildren(el('h2', '', 'Payout & Risk'), hero, listBox, estBox);
    };

    const rows = mode.options.map(o => {
      const label = o.key === 'look'
        ? (v: Options[keyof Options]) => LOOK_LABELS[String(v)] ?? String(v)
        : undefined;
      const defaultValue = defaults[o.key];
      const values: readonly Options[keyof Options][] = o.values;
      const choices = values.includes(defaultValue) ? values : [...values, defaultValue];
      const initial = ctx.options[o.key] ?? defaultValue;

      let syncBadge: ((v: Options[keyof Options]) => void) | undefined;
      const row = option<Options[keyof Options]>(o.name, choices, initial, value => {
        ctx.options = { ...ctx.options, [o.key]: value };
        if (o.key === 'look') ctx.setLook?.(value as LookPresetId);
        ctx.playUiSfx?.('step', choices.length > 1 ? choices.indexOf(value) / (choices.length - 1) : 0.5);
        syncBadge?.(value);
        renderRisk();
      }, label);

      if (showRisk && (o.key === 'difficulty' || o.key === 'look' || o.key === 'rivals')) {
        const badge = el('span', 'opt-delta');
        row.querySelector('strong')?.append(badge);
        syncBadge = (val) => {
          const pct = Math.round(riskDeltaForOption(o.key as 'difficulty' | 'look' | 'rivals', val) * 100);
          badge.hidden = pct === 0;
          badge.className = 'opt-delta' + (pct > 0 ? ' pos' : pct < 0 ? ' neg' : '');
          badge.textContent = `${pct > 0 ? '+' : ''}${pct}%`;
        };
        syncBadge(initial);
      }

      row.onfocus = () => { helpBar.textContent = OPTION_HELP[o.key]; };
      if (o.available && !o.available(route)) {
        row.disabled = true;
        row.querySelector('strong')!.textContent = 'Unavailable';
      }
      return row;
    });

    renderRisk();
    const start = button('Start Race', next, 'primary');
    start.autofocus = true;
    start.onfocus = () => { helpBar.textContent = OPTION_HELP.start; };

    const controlsCol = el('section', 'pre-race-controls');
    const scrollBox = el('div', 'pre-race-scroll');
    scrollBox.append(list(...rows));
    const ctaBox = el('div', 'pre-race-cta');
    ctaBox.append(start);
    controlsCol.append(scrollBox, helpBar, ctaBox);

    const gridWrap = el('div', 'pre-race-grid');
    if (riskCard) gridWrap.append(controlsCol, riskCard);
    else gridWrap.append(controlsCol);
    body.append(cashPill, summaryStrip, gridWrap);
  }, undefined, { hints: [{ key: '←/→', pad: 'D-Pad', text: 'Adjust' }] });
}

function begin(ctx: Context, mode: Mode) {
  if (ctx.mode.id !== mode.id) ctx.options = {};
  ctx.mode = mode;
  const steps: (() => Screen)[] = [];
  const advance = (i: number) => {
    if (steps[i]) return ctx.nav.push(steps[i]());
    const opts = { ...ctx.options };
    for (const o of mode.options) {
      if (o.available && !o.available(getTrackDef(ctx.trackId))) delete opts[o.key];
    }
    ctx.start(mode.toRaceSetup({ trackId: ctx.trackId, players: ctx.players, options: opts }));
  };
  for (const step of mode.steps) {
    const players = step === 'car' ? ctx.players : [ctx.players[0]];
    for (const player of players) {
      const next = () => advance(index + 1);
      const index = steps.length;
      steps.push(step === 'track' ? () => track(next)
        : step === 'car' ? () => picker(player, next, mode)
          : () => options(mode, next));
    }
  }
  advance(0);
}

export function setup(ctx: Context) {
  if (MODES.length === 1 && isUnlocked('mode', MODES[0].id, ctx.garage, ctx.freeAll)) return begin(ctx, MODES[0]);
  ctx.nav.push(screen('board', 'Select mode', body => {
    body.append(grid(...MODES.map(m => {
      const b = content('mode', m.id, button('', () => begin(ctx, m)), ctx);
      b.append(el('strong', '', m.name), el('small', '', m.description));
      return b;
    })));
  }));
}
