import type { SettingsInstrumentState } from '../settingsInstruments';
import {
  box,
  disc,
  gold,
  grid,
  group,
  halo,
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
import { skyline } from './environments';
import { fastback, wheel } from './vehicles';
import { sparks } from './graphics';

export const channels = ['master', 'music', 'engine', 'opponents', 'ambience', 'sfx'] as const;
const chassis =
  metal +
  grid +
  box(35, 15, 530, 188, paint('metal'), steel, 9) +
  repeat(
    4,
    (i) =>
      disc(i % 2 ? 551 : 49, i < 2 ? 28 : 190, 4, ink, steel) +
      line(`M${i % 2 ? 548 : 46} ${i < 2 ? 28 : 190}h6`, steel),
  );
const reel =
  disc(0, 0, 39, ink, steel, 2) +
  disc(0, 0, 30, ivory) +
  motion(
    'spin',
    repeat(6, (i) => group(`rotate(${i * 60})`, disc(0, 19, 7, ink))),
  ) +
  disc(0, 0, 9, steel, ink, 2);

function deck(level: number) {
  return (
    chassis +
    box(111, 25, 378, 166, ink, steel, 9) +
    box(123, 37, 354, 123, ivory, 'none', 5) +
    box(123, 71, 354, 62, signal) +
    box(163, 69, 274, 70, ink, steel, 30) +
    label(139, 59, 'A   /   BAY 07    •    NIGHT RUN', ink, 16) +
    label(463, 59, 'C90', ink, 16, 'end') +
    group('translate(209 105)', reel) +
    group('translate(391 105)', reel) +
    box(258, 86, 84, 39, steel) +
    ticks(267, 88, 12, ivory) +
    box(262, 104, 76 * level, 15, mint) +
    line('M163 190L176 166H424L437 190Z', steel, 2, ink) +
    repeat(4, (i) => disc(205 + i * 63, 179, 6, steel, ink, 2)) +
    repeat(2, (i) =>
      group(
        `translate(${i ? 504 : 64} 45)`,
        repeat(14, (j) => box(0, j * 9, 32, 5, j < 14 - level * 14 ? ink : j < 3 ? signal : mint)),
      ),
    )
  );
}

function amplifier(level: number) {
  return (
    chassis +
    repeat(2, (i) =>
      group(
        `translate(${60 + 247 * i} 34)`,
        box(0, 0, 232, 111, ink, steel, 6) +
          box(6, 6, 220, 98, '#ffc077', ink, 5) +
          repeat(29, (j) =>
            group(`rotate(${j * 3 - 42} 116 110)`, line(`M116 13v${j % 4 ? 6 : 13}`, j > 22 ? '#d82539' : ink, 2)),
          ) +
          label(116, 63, i ? 'VU  /  R' : 'VU  /  L', ink, 14, 'middle') +
          group(`rotate(${-42 + level * 81} 116 101)`, motion('needle', line('M116 101V14', '#b92637', 3))) +
          disc(116, 99, 9, ink),
      ),
    ) +
    repeat(2, (i) => ticks(i ? 358 : 67, 171, 30, mint)) +
    disc(300, 174, 25, ink, steel, 3) +
    group(`rotate(${level * 260 - 130} 300 174)`, line('M300 153v13', ivory, 4))
  );
}

function engine(level: number) {
  return (
    grid +
    metal +
    box(43, 45, 338, 151, paint('metal'), steel, 6) +
    repeat(4, (i) =>
      group(
        `translate(${58 + 79 * i} 56)`,
        box(0, 0, 63, 130, ink, steel, 4) +
          halo(31, 21, 25 * level, gold) +
          motion(
            i % 2 ? 'piston' : 'return',
            line('M31 47V107', steel, 14) +
              box(6, 25, 51, 37, paint('metal'), ivory, 3) +
              line('M7 32H56M7 39H56', ink, 3) +
              disc(31, 55, 6, ink, steel),
          ) +
          disc(31, 107, 17, ink, steel, 5) +
          disc(31, 107, 7, mint),
      ),
    ) +
    line('M58 48V29H416Q483 29 483 93', steel, 25) +
    line('M58 41V23H416Q483 23 489 93', ivory, 3) +
    group(
      'translate(476 119)',
      disc(0, 0, 75, paint('metal'), steel, 3) +
        disc(0, 0, 60, ink, mint, 2) +
        motion(
          'spin',
          repeat(14, (i) => group(`rotate(${(i * 360) / 14})`, line('M0 0Q34-21 14-55Q8-32 0 0', ivory, 1, steel))),
        ) +
        disc(0, 0, 13, ink, ivory, 3),
    )
  );
}

function channelScene(key: (typeof channels)[number] | 'muted', level: number): [string, string] {
  switch (key) {
    case 'music':
      return ['Cassette deck', deck(level)];
    case 'master':
      return ['Stereo amplifier', amplifier(level)];
    case 'engine':
      return ['Turbo cutaway', engine(level)];
    case 'opponents':
      return [
        'Kurogane Ridge',
        skyline(true, true) +
          line('M0 60L110 92L153 59L217 96L312 31L415 88L488 42L600 99V215H0Z', steel, 3, '#182442') +
          box(0, 127, 600, 81, ink) +
          line('M0 134H600M0 191H600', gold, 2) +
          repeat(3, (i) =>
            group(`translate(${16 + i * 183} ${87 + 14 * i}) scale(.66)`, fastback(false, [mint, gold, signal][i])),
          ) +
          motion(
            'pulse',
            repeat(Math.ceil(level * 6), (i) =>
              line(`M${260 - i * 9} 173q-11-18 0-36M${321 + i * 9} 173q11-18 0-36`, mint, 2),
            ),
          ),
      ];
    case 'ambience':
      return [
        'Sakuragi Canal',
        skyline() +
          box(0, 118, 600, 85, '#131537') +
          motion(
            'pulse',
            repeat(72, (i) => box((i * 71) % 589, 122 + ((i * 37) % 80), 4 + (i % 13), 2, [mint, signal, gold][i % 3])),
          ) +
          box(0, 82, 600, 7, ink) +
          repeat(6, (i) => box(i * 109, 87, 9, 64, ink)) +
          motion(
            'train',
            repeat(
              4,
              (i) =>
                box(151 + i * 74, 60, 73, 22, ivory, ink, 3) +
                box(154 + i * 74, 65, 67, 9, ink) +
                box(151 + i * 74, 76, 73, 3, signal),
            ),
          ) +
          line('M0 152L211 119L0 208ZM600 152L423 119L600 208Z', steel, 3, ink),
      ];
    case 'sfx':
      return [
        'Overrun',
        grid +
          line('M212 0H600V151L230 122Z', ink, 4, signal) +
          line('M242 35L600 82M253 87L600 128', ink, 13) +
          wheel(456, 102, 102) +
          disc(255, 113, 54, steel, ivory, 2) +
          disc(255, 113, 45, ink) +
          group(
            `translate(257 114) scale(${level})`,
            motion(
              'pulse',
              halo(0, 0, 58, gold) +
                line('M0-22L-192-62L-119-20L-250 21L-78 13L-130 50L0 25Z', signal, 4, gold) +
                line('M0-13L-135 0L0 11Z', mint, 4, ivory) +
                group('translate(0 -156)', sparks),
            ),
          ),
      ];
    default:
      return [
        'Bay 07 hi-fi',
        chassis +
          repeat(3, (i) =>
            group(
              `translate(63 ${29 + 53 * i})`,
              box(0, 0, 475, 48, ink, steel, 4) +
                disc(28, 24, 15, steel, ivory) +
                motion('pulse', disc(28, 24, 6, level ? mint : ink)) +
                label(59, 29, ['POWER', 'TUNER', 'AMP'][i], ivory, 14) +
                repeat(28, (j) => box(141 + 9 * j, 11, 6, 25, j >= level * 28 ? steel : j > 21 ? signal : mint)) +
                repeat(2, (j) => disc(421 + 29 * j, 24, 10, paint('metal'), steel)),
            ),
          ),
      ];
  }
}

export function audio({ settings: s, focusedKey }: SettingsInstrumentState): [string, string] {
  const key = channels.find((c) => c === focusedKey) ?? 'master';
  const level = s.muted ? 0 : (s.master / 100) * (key === 'master' ? 1 : s[key] / 100);
  const [tag, scene] = channelScene(focusedKey === 'muted' ? 'muted' : key, level);
  const trace = plot(255, (i) => 20 + level * (13 * Math.sin(i * 0.15) + 6 * Math.sin(i * 0.44)));
  return [
    tag,
    `<g class="${level ? 'art-on' : 'art-still'}" style="--art-rate:${(3 - level * 2.5).toFixed(2)}s">${scene}</g>` +
      box(0, 205, 600, 60, ink) +
      line('M0 205H600', steel) +
      plate(16, 222, key.toUpperCase() + ' ' + s[key] + '%') +
      group('translate(173 216)', line(trace, mint, 2)) +
      plate(466, 222, (s.muted ? 0 : s.master) + '% OUT', gold) +
      (s.muted ? box(0, 0, 600, 203, '#080f1d99') + plate(239, 93, 'AUDIO MUTED', signal) : ''),
  ];
}
