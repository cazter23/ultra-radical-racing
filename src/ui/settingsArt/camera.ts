import type { SettingsInstrumentState } from '../settingsInstruments';
import { highway, tunnel } from './environments';
import { fastback, overhead, side } from './vehicles';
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
  repeat,
  signal,
  steel,
  ticks,
} from './primitives';

function dial(mph: boolean) {
  return (
    metal +
    grid +
    group(
      'translate(300 132) scale(.93)',
      disc(0, 0, 140, paint('metal'), steel, 3) +
        disc(0, 0, 129, ink, ivory, 2) +
        repeat(41, (i) =>
          group(`rotate(${-120 + i * 6})`, line(`M0-121v${i % 5 ? 8 : 17}`, i > 31 ? signal : mint, 3)),
        ) +
        repeat(9, (i) => {
          const a = ((i * 30 - 120) * Math.PI) / 180;
          return label(Math.sin(a) * 90, 5 - Math.cos(a) * 90, String(i * (mph ? 25 : 40)), ivory, 15, 'middle');
        }) +
        label(0, -45, 'BAY 07', steel, 16, 'middle') +
        group(
          `rotate(${(mph ? 154 / 200 : 248 / 320) * 240 - 120})`,
          motion('needle', line('M-5 18L0-107L5 18Z', signal, 2, signal)),
        ) +
        disc(0, 0, 13, ink, ivory, 3) +
        box(-72, 56, 144, 40, ink, mint, 4) +
        label(0, 83, mph ? '154 MPH' : '248 KM/H', mint, 22, 'middle'),
    ) +
    repeat(2, (i) =>
      group(
        `translate(${i ? 460 : 20} 84)`,
        ticks(0, 0, 20) + ticks(0, 81, 20) + label(58, 51, i ? '6 MT' : 'DEMO', gold, 21, 'middle'),
      ),
    )
  );
}

export function camera(state: SettingsInstrumentState): [string, string] {
  const { settings: s, focusedKey: k } = state;
  switch (k) {
    case 'hudLayout':
      return ['Mini race HUD', hud(state)];
    case 'speedUnit':
      return ['Speedometer', dial(s.speedUnit === 'mph')];
    case 'speedFx':
      return ['Wind streaks', tunnel(s.speedFx) + group('translate(178 122) scale(.93)', fastback())];
    case 'fov': {
      const zoom = Math.tan((40 * Math.PI) / 180) / Math.tan((s.fov * Math.PI) / 360);
      return [
        'Driver view',
        group(`translate(300 124) scale(${zoom}) translate(-300 -124)`, highway(true, false, false)) +
          line(
            'M0 0H600V13L534 178L600 155V265H0V155L66 178L0 13ZM24 16L94 177Q300 154 506 177L576 16Z',
            steel,
            4,
            ink,
          ) +
          disc(212, 266, 83, 'none', steel, 18) +
          disc(212, 266, 39, ink, ivory, 4) +
          ticks(351, 202, 26) +
          box(246, 10, 108, 34, ink, steel, 6) +
          label(300, 34, s.fov + '°', mint, 22, 'middle'),
      ];
    }
    case 'speedFov': {
      const boost = s.reducedMotion ? 'off' : s.speedFov;
      const spread = { off: 102, subtle: 171, full: 259 }[boost];
      return [
        'Nitro perspective',
        highway() +
          line('M45 176V39H555V176', ink, 9) +
          box(119, 18, 362, 54, '#075161', ivory, 3) +
          label(300, 52, '↑   WANGAN   /   07   ↑', ivory, 23, 'middle') +
          line('M198 73L300 232L402 73', ivory, 2) +
          motion('pulse', line(`M${300 - spread} 73L300 232L${300 + spread} 73`, mint, 4, '#2ce6ff22')) +
          group('translate(215 158) scale(.65)', fastback()) +
          plate(14, 216, boost.toUpperCase()),
      ];
    }
    case 'cameraShake': {
      const n = s.reducedMotion ? 0 : { off: 0, low: 1, normal: 2, high: 3 }[s.cameraShake];
      return [
        'Landing impact',
        grid +
          line('M0 201H434L600 122V265H0Z', steel, 3, ink) +
          ticks(27, 205, 69) +
          repeat(
            n,
            (i) =>
              `<ellipse cx="235" cy="196" rx="${175 + i * 24}" ry="${9 + i * 12}" fill="none" stroke="${signal}"/>`,
          ) +
          group('translate(42 69) scale(4)', motion(n ? 'ride' : 'still', side('strada-evo', gold))) +
          plate(17, 18, n ? s.cameraShake.toUpperCase() : 'STEADY'),
      ];
    }
    case 'driftCamera': {
      const angle = s.driftCamera && !s.reducedMotion ? 32 : 0;
      const bend = 'M-12 207H422a75 75 0 0 0 0-150H-12';
      return [
        'Drift line',
        grid +
          line(bend, ivory, 108) +
          line(bend, '#27344e', 99) +
          '<g stroke-dasharray="18 14">' +
          line(bend, steel, 3) +
          '</g>' +
          line('M131 211Q358 185 426 223Q487 231 500 134M144 187Q358 161 426 199Q473 209 481 135', ink, 5) +
          group(`translate(463 191) rotate(${-42 - angle})`, overhead(gold)) +
          group(
            `translate(303 192) rotate(${-angle})`,
            line('M0 0L189-53V53Z', mint, 2, '#2ce6ff22') + disc(0, 0, 10, mint, ink, 3),
          ) +
          plate(12, 120, angle ? 'DRIFT ROLL' : 'LOCKED'),
      ];
    }
    default:
      return ['Chase rig', rig(state)];
  }
}

function hud({ settings: s, focusedKey: k }: SettingsInstrumentState) {
  const road = highway(true, false, false) + group('translate(202 123) scale(.87)', fastback());
  if (s.hudLayout === 'off') {
    return (
      road +
      box(178, 108, 244, 46, ink, k === 'hudLayout' ? signal : steel) +
      label(300, 136, 'HUD OFF · CLEAN VIEW', k === 'hudLayout' ? signal : ivory, 16, 'middle')
    );
  }
  const color = k === 'hudLayout' ? signal : mint;
  return (
    road +
    box(411, 14, 175, 31) +
    label(423, 35, 'LAP 2/3  POS 2/6', color, 15) +
    box(422, 200, 164, 50) +
    label(504, 234, s.speedUnit === 'mph' ? '154 MPH' : '248 KM/H', k === 'speedUnit' ? signal : ivory, 26, 'middle') +
    (s.hudLayout === 'full'
      ? box(14, 14, 139, 82) +
        ['01 RIN  -0.42', '02 YOU   —', '03 KAI  +1.30']
          .map((v, i) => label(26, 36 + i * 23, v, i === 1 ? color : ivory))
          .join('') +
        box(224, 54, 152, 28) +
        label(300, 73, 'NEAR MISS +50', signal, 15, 'middle') +
        box(14, 164, 126, 86) +
        line('M34 228Q19 187 65 196L105 177Q148 202 91 218Z', ivory, 4) +
        line('M57 190l14 5-14 6Z', color, 2, color)
      : '')
  );
}

function rig({ settings: s, focusedKey: k }: SettingsInstrumentState) {
  const x = 205 - (s.distance - 6) * 43;
  const spread = 48 + (s.fov - 60) * 1.6;
  const wedge = (h: number) => `M${x} 120L548 ${120 - h}V${120 + h}Z`;
  const boost = !s.reducedMotion && s.speedFov !== 'off';
  const roll = !s.reducedMotion && s.driftCamera;
  const rings = s.reducedMotion ? 0 : { off: 0, low: 1, normal: 2, high: 3 }[s.cameraShake];
  return (
    grid +
    line(wedge(spread), k === 'fov' ? signal : mint, 2, '#0e2c3f') +
    (boost
      ? `<g stroke-dasharray="6 5">${line(wedge(spread + (s.speedFov === 'full' ? 25 : 12)), signal, k === 'speedFov' ? 3 : 1.5)}</g>`
      : '') +
    label(470, 117, s.fov + '°', k === 'fov' ? signal : mint, 22) +
    (s.speedFx
      ? repeat(5, (i) => line(`M${230 + i * 11} ${94 + i * 14}h66`, k === 'speedFx' ? signal : steel, 2))
      : '') +
    group('translate(493 119) scale(-1.65 1.65)', side('shinkai-rs', mint)) +
    repeat(
      rings,
      (i) =>
        `<circle cx="${x - 24}" cy="120" r="${33 + i * 7}" fill="none" stroke="${k === 'cameraShake' ? signal : steel}"/>`,
    ) +
    (roll
      ? line(`M${x - 73} 88q43 -61 92 -17l-13 1`, signal, 2) +
        label(x - 72, 36, 'DRIFT ROLL', k === 'driftCamera' ? signal : ivory)
      : '') +
    `<g transform="translate(${x} 120) rotate(${roll ? -12 : 0})">` +
    line('M0 -14L-16 -6V-15H-51V15H-16V6L0 14Z', k === 'distance' ? signal : ivory, 2, ink) +
    '</g>' +
    line(`M${x} 202v16m0 -8H407m0 -8v16`, k === 'distance' ? signal : mint, 2) +
    label((x + 407) / 2, 240, s.distance + ' m', ivory, 18, 'middle')
  );
}
