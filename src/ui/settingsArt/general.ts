import type { SettingsInstrumentState } from '../settingsInstruments';
import {
  box,
  disc,
  gold,
  grid,
  group,
  ink,
  ivory,
  label,
  line,
  metal,
  mint,
  motion,
  paint,
  plate,
  plot,
  repeat,
  signal,
  steel,
  ticks,
} from './primitives';
import { overhead, side } from './vehicles';

export const profileKeys = ['playerName', 'exportSave', 'importSave', 'resetProg'];

function terminal(out: boolean) {
  const c = out ? mint : gold;
  const computer =
    box(0, 0, 222, 178, paint('metal'), steel, 12) +
    box(13, 12, 196, 118, ink, steel, 10) +
    label(111, 42, 'BAY 07  /  DOS', c, 18, 'middle') +
    repeat(5, (i) => box(34, 58 + i * 12, 48 + ((i * 37) % 99), 4, i === 4 ? c : steel)) +
    ticks(16, 150, 15) +
    box(135, 147, 64, 6, ink) +
    disc(124, 150, 3, c);
  const cartridge =
    box(0, 0, 146, 152, ink, steel, 7) +
    box(12, 12, 122, 91, c) +
    label(73, 42, 'URR', ink, 28, 'middle') +
    label(73, 65, 'MEMORY', ink, 16, 'middle') +
    ticks(25, 80, 17, ink) +
    repeat(10, (i) => box(15 + 12 * i, 119, 8, 31, gold));
  return (
    grid +
    metal +
    group(`translate(${out ? 34 : 343} 20)`, computer) +
    group(`translate(${out ? 418 : 36} 33)`, cartridge) +
    motion(
      'pulse',
      repeat(4, (i) => line(`M${(out ? 285 : 209) + i * 29} 85l19 19-19 19`, c, 6)),
    ) +
    plate(out ? 284 : 205, 144, out ? 'EXPORT' : 'IMPORT', c)
  );
}

function network(url: string) {
  return (
    grid +
    line('M-20 179L300 16L620 179M0 63L305 213L600 63', steel, 2) +
    repeat(3, (i) =>
      group(
        `translate(${97 + i * 203} ${i === 1 ? 72 : 123})`,
        repeat(3, (j) =>
          group(
            `translate(0 ${j * 14})`,
            line('M-63 0L0-30L63 0V10L0 40L-63 10Z', steel, 2, ink) +
              line('M-63 0L0-30L63 0L0 30Z', mint, 1, '#193450') +
              disc(41, 16, 3, gold),
          ),
        ) + label(0, 93, ['THIS PC', 'RELAY', 'ROOM'][i], ivory, 15, 'middle'),
      ),
    ) +
    motion('lanes', '<g stroke-dasharray="12 7">' + line('M161 122L236 76M364 76L439 122', signal, 4) + '</g>') +
    label(300, 250, url.length > 48 ? url.slice(0, 47) + '…' : url, mint, 16, 'middle')
  );
}

export function general({ settings: s, focusedKey: k, profile: p }: SettingsInstrumentState): [string, string] {
  const cash = '$' + (p?.cash ?? 0).toLocaleString('en-US');
  const owned = `${p?.ownedCars ?? 0} / ${p?.totalCars ?? 0}`;
  const name = p?.activeCarName || '—';
  const summary =
    box(22, 216, 556, 37, ink, steel) +
    label(39, 240, cash, mint, 16) +
    label(228, 240, owned, ivory, 16) +
    label(560, 240, name, ivory, 16, 'end');
  switch (k) {
    case 'playerName': {
      const color = '#' + (p?.paint ?? 0x2ce6ff).toString(16).padStart(6, '0');
      return [
        'Driver licence',
        grid +
          box(22, 11, 556, 197, ink, mint, 9) +
          box(31, 20, 538, 34, mint) +
          label(44, 43, 'BAY 07    /    DRIVER LICENCE', ink, 19) +
          label(556, 43, 'URR', ink, 22, 'end') +
          motion(
            'pulse',
            repeat(26, (i) => line(`M${287 + i * 9} 61l-72 139`, '#345166', 2)),
          ) +
          label(45, 110, s.playerName || 'DRIVER', ivory, 26) +
          repeat(60, (i) => box(46 + i * 3, 132, i % 3 ? 1 : 3, 36, ivory)) +
          label(46, 190, 'GARAGE   /   07', mint, 14) +
          group('translate(296 76) scale(2.65)', side(p?.activeCarId ?? 'shinkai-rs', color)) +
          summary,
      ];
    }
    case 'exportSave':
      return ['Memory backup', terminal(true) + summary];
    case 'importSave':
      return ['Memory reader', terminal(false) + summary];
    case 'resetProg':
      return [
        'Garage manifest',
        grid +
          metal +
          box(24, 14, 552, 187, paint('metal'), steel) +
          repeat(12, (i) => line(`M34 ${23 + i * 15}H566`, ink, 4)) +
          repeat(22, (i) => line(`M${35 + i * 24} 177l13-23`, gold, 11)) +
          group(
            'rotate(-5 300 92)',
            box(108, 41, 383, 88, ink, signal, 4) +
              label(300, 81, p?.confirmReset ? 'CONFIRM WIPE?' : 'RESET GARAGE', signal, 34, 'middle') +
              label(300, 111, 'PROGRESS  /  SAVE DATA', ivory, 19, 'middle'),
          ) +
          (p?.confirmReset ? motion('pulse', box(24, 14, 552, 187, '#ff396b40')) : '') +
          summary,
      ];
    case 'relayUrl':
      return ['Online link', network(s.relayUrl || 'DEFAULT SERVER')];
    case 'defaultDifficulty': {
      const gap = { easy: 181, normal: 128, hard: 88 }[s.defaultDifficulty];
      return [
        'Rival pack',
        grid +
          plate(14, 10, s.defaultDifficulty.toUpperCase() + '  /  AI PACK', signal) +
          repeat(3, (i) => line(`M0 ${52 + i * 71}H600`, steel, 2)) +
          repeat(3, (i) =>
            group(
              `translate(${300 + (i - 1) * gap} ${85 + i * 65})`,
              line('M-55-27H55V27H-55', ivory, 2) +
                motion('pulse', line('M-45 12h-46M-46-12h-29', steel, 4)) +
                overhead([mint, gold, signal][i]),
            ),
          ) +
          motion(
            'pulse',
            repeat(5, (i) => disc(436 + 32 * i, 23, 10, i < 3 ? signal : steel, ink, 3)),
          ),
      ];
    }
    default:
      return [
        'Motion response',
        grid +
          plate(19, 16, s.reducedMotion ? 'DAMPED' : 'DYNAMIC') +
          line('M26 135H576M27 57V223', steel) +
          ticks(26, 213, 92) +
          motion(
            s.reducedMotion ? 'still' : 'pulse',
            group(
              'translate(27 135)',
              line(
                plot(546, (i) => 79 * Math.sin(i / 23) * (s.reducedMotion ? 0.55 * Math.exp(-i / 115) : 1)),
                mint,
                3,
              ),
            ),
          ) +
          group('translate(310 134) scale(2.6)', side('vector-s', gold)) +
          label(570, 246, 'TIME →', ivory, 13, 'end'),
      ];
  }
}
