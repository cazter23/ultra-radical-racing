import type { Settings } from '../../meta/settings';
import type { SettingsInstrumentState } from '../settingsInstruments';
import { highway, skyline, tunnel } from './environments';
import { fastback, side, wheel } from './vehicles';
import {
  box,
  disc,
  gold,
  gradient,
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

export const blur = (s: Settings) =>
  s.gfx === 'low' || s.reducedMotion ? 0 : { off: 0, subtle: 1, full: 2 }[s.motionBlur];
const shade =
  '<defs><radialGradient id="urr-art-shade" r="66%"><stop offset=".43" stop-opacity="0"/><stop offset="1" stop-opacity=".98"/></radialGradient></defs>' +
  box(0, 0, 600, 265, paint('shade'));
const trails = (n: number) =>
  repeat(15 * n, (i) =>
    i % 2 === 0 && (i * 79) % 265 >= 76 && (i * 79) % 265 <= 109
      ? ''
      : line(
          `M${i % 2 ? 600 : 0} ${(i * 79) % 265}h${(i % 2 ? -1 : 1) * n * (16 + (i % 61))}`,
          i % 2 ? mint : ivory,
          1.5,
        ),
  );
export const sparks = motion(
  'pulse',
  repeat(23, (i) =>
    line(`M${128 - i * 5} ${205 + ((i * 37) % 55)}l${-12 - (i % 7) * 6} ${(i % 7) - 3}`, i % 3 ? gold : ivory, 2),
  ),
);
const smoke = motion(
  'ride',
  group(
    '',
    repeat(9, (i) => disc(146 - i * 18, 208 - i * 6, 9 + i * 5, ivory)),
    0.14,
  ),
);

function cabinet(full: boolean) {
  const screen = highway() + group('translate(173 105) scale(.85)', fastback());
  if (full) return screen + plate(15, 15, 'FULLSCREEN');
  return (
    grid +
    metal +
    repeat(2, (i) =>
      group(
        `translate(${i ? 600 : 0} 0) scale(${i ? -1 : 1} 1)`,
        line('M0 0L134 36V158L159 216V265H0Z', steel, 3, paint('metal')) +
          line('M0 16L119 46V68L0 44Z', signal, 2, ink) +
          line('M0 58L108 79V153H0Z', mint, 2, ink) +
          ticks(14, 229, 18) +
          motion('pulse', line('M8 202H125', signal, 4)),
      ),
    ) +
    box(171, 3, 258, 260, paint('metal'), mint, 8) +
    box(183, 10, 234, 30, signal) +
    label(300, 31, 'ULTRA RADICAL RACING', ivory, 17, 'middle') +
    box(181, 47, 238, 121, ink, steel, 7) +
    group('translate(188 57) scale(.373)', screen) +
    line('M173 179H427L452 231H148Z', steel, 3, paint('metal')) +
    box(148, 232, 304, 23, ink, steel) +
    line('M218 211V174', ivory, 6) +
    disc(218, 173, 14, signal, ink, 2) +
    disc(213, 168, 4, ivory) +
    motion(
      'pulse',
      repeat(6, (i) => disc(328 + (i % 3) * 29, 195 + Math.floor(i / 3) * 22, 10, i % 2 ? gold : mint, ink, 3)),
    ) +
    ticks(220, 239, 28)
  );
}

function headlights(bloom: boolean) {
  return (
    skyline() +
    box(0, 103, 600, 162, '#17112f') +
    repeat(5, (i) =>
      group(
        `translate(${i * 121} ${24 + (i % 2) * 19})`,
        box(0, 0, 111, 44, ink, i % 2 ? signal : mint) +
          label(55, 29, ['BAY 07', '夜行', 'METRO', '東京', 'TURBO'][i], i % 2 ? signal : mint, 21, 'middle'),
      ),
    ) +
    line('M-20 265V126L137 81L421 84L570 129L597 265Z', ink, 5, '#4240a3') +
    line('M0 133L390 114L541 133L483 203L0 206Z', ivory, 3, ink) +
    line('M0 122L358 108L415 86M19 214H458L515 203', mint, 4) +
    repeat(13, (i) => line(`M${i * 15} 144l-28 52`, steel, 5)) +
    repeat(2, (i) =>
      group(
        `translate(${278 + i * 109} 160)`,
        disc(0, 0, 37, steel, ivory, 2) +
          disc(0, 0, 30, ink, mint, 4) +
          disc(0, 0, 18, ivory) +
          line('M-16 0H16', mint, 4),
      ),
    ) +
    line('M443 186L479 143H516L483 185Z', gold, 3, signal) +
    line('M0 245H338L397 223H565', ink, 12) +
    (bloom
      ? motion(
          'pulse',
          halo(278, 160, 94, mint) +
            halo(387, 160, 99, mint) +
            halo(490, 158, 60, gold) +
            halo(178, 60, 72, signal) +
            line('M68 160H570', ivory, 2),
        )
      : '')
  );
}

export function graphics({ settings: s, focusedKey: k, profile }: SettingsInstrumentState): [string, string] {
  const high = s.gfx === 'high',
    cast = high && s.shadows,
    fps = s.fpsCounter ? plate(481, 13, '120 FPS') : '';
  switch (k) {
    case 'fullscreen':
      return ['Arcade 07', cabinet(!!profile?.fullscreen)];
    case 'fpsCounter':
      return [
        'Frame monitor',
        grid +
          box(18, 36, 564, 211, ink, steel, 8) +
          group('translate(28 48) scale(.91 .58)', highway()) +
          group('translate(209 86) scale(.55)', fastback()) +
          ticks(31, 226, 90) +
          plate(19, 9, 'DEMO  /  FRAME TIME') +
          fps +
          motion(
            'pulse',
            group(
              'translate(31 198)',
              line(
                plot(537, (i) => 10 * Math.sin(i / 7) + 4 * Math.cos(i / 2)),
                mint,
                2,
              ),
            ),
          ),
      ];
    case 'shadows':
      return [
        'Minato Interchange',
        skyline(true, true) +
          box(0, 146, 600, 119, '#bd7170') +
          line('M0 0H600V14L0 98Z', ink, 4, '#30223c') +
          line('M0 83L600 1', gold, 4) +
          repeat(4, (i) => line(`M${40 + i * 172} ${78 - i * 23}V153`, ink, 30)) +
          (cast ? motion('ride', line('M0 154H600L350 186H0ZM79 221L532 214L428 251H0Z', 'none', 0, '#342439')) : '') +
          group('translate(96 89) scale(4.1)', side('breaker-gt', gold)) +
          plate(18, 12, cast ? 'SUN SHADOWS' : 'SHADOWS OFF'),
      ];
    case 'bloom':
      return ['Yotsuba Metro', headlights(s.bloom)];
    case 'vignette':
      return [
        'Arashi Dam',
        tunnel(false) + group('translate(200 143) scale(.75)', fastback()) + (s.vignette ? shade : ''),
      ];
    case 'motionBlur':
      return [
        'Tatsumi Wangan',
        skyline() +
          box(0, 148, 600, 117, ink) +
          line('M0 156H600M0 244H600', mint, 4) +
          motion('pulse', trails(blur(s))) +
          group('translate(44 71) scale(5.1)', side('ronin-rx', gold, !!blur(s))),
      ];
    case 'drivingFx':
      return [
        'Kazan Steelworks',
        gradient('forge', '#411b39', '#ff762e', '#180f25') +
          box(0, 0, 600, 265, paint('forge')) +
          repeat(5, (i) => line(`M${i * 125} 0v190l100-140H${i * 125}`, ink, 10)) +
          line('M130 167L171 44L600 0V192L174 216Z', ink, 6, signal) +
          line('M177 75L600 21M160 153L600 128', ivory, 5) +
          box(0, 223, 600, 42, ink) +
          wheel(328, 145, 112, 0.93, true) +
          (s.drivingFx ? smoke + sparks + group('translate(155 0)', sparks) : ''),
      ];
    default:
      return [
        'Shinkai Bay',
        highway(high, s.bloom) +
          trails(blur(s)) +
          (cast ? line('M80 246L214 199L496 194L359 250Z', 'none', 0, ink) : '') +
          group('translate(137 104) scale(1.12)', fastback(s.bloom)) +
          (s.drivingFx ? smoke + sparks : '') +
          (s.vignette ? shade : '') +
          plate(14, 12, high ? 'HIGH · MSAA' : 'LOW · FAST', signal) +
          fps,
      ];
  }
}
