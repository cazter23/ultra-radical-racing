import { CAR_ROOF_PATHS } from '../circuit';
import { box, disc, group, halo, ink, ivory, label, line, mint, motion, repeat, signal, steel } from './primitives';

export function wheel(x: number, y: number, r: number, aspect = 1, spin = false) {
  const spokes = repeat(10, (i) => group(`rotate(${36 * i})`, line('M-2 1L-6-29L-2-30L3 0Z', steel, 1, ivory)));
  return group(
    `translate(${x} ${y}) scale(${(aspect * r) / 40} ${r / 40})`,
    disc(0, 0, 40, '#060918', ink, 2) +
      disc(0, 0, 32, ink, steel, 2) +
      disc(0, 0, 25, steel) +
      repeat(20, (i) => group(`rotate(${18 * i})`, disc(0, 21, 1.4, ink))) +
      box(-26, -10, 10, 21, '#ff592d', ink, 3) +
      (spin ? motion('spin', spokes) : spokes) +
      disc(0, 0, 8, ink, ivory) +
      disc(0, 0, 4, steel),
  );
}

// Roster profiles use the same roof geometry as the starting grid, in 100 x 32 units.
export function side(id: string, c: string, spin = false) {
  return (
    line(`M2 25L5 19L23 15${CAR_ROOF_PATHS[id] ?? CAR_ROOF_PATHS['shinkai-rs']}L96 16V26L90 27H2Z`, ink, 0.9, c) +
    line('M3 24L94 18V25H4Z', 'none', 0, '#10153266') +
    line('M27 15L37 8H57L72 15ZM7 21L12 18H19L14 21Z', ink, 0.5, ink) +
    line('M29 14L38 9H48L40 14ZM54 9H57L67 14H59Z', 'none', 0, steel) +
    line('M52 7L53 15M37 15L36 24H59L63 15M69 18H73L67 23', ink, 0.5) +
    line('M5 19L24 15L92 16M34 24H62M5 20L15 19', ivory, 0.55) +
    line('M1 27H95M55 17H59', ink, 1) +
    line('M88 17H96', '#ff592d', 1.6) +
    wheel(21, 24, 7.6, 1, spin) +
    wheel(79, 24, 7.6, 1, spin)
  );
}

// Rear three-quarter view. The axle line recedes to the right.
export function fastback(bloom = true, c = signal) {
  return (
    group('', line('M-9 119L242 119L341 64L144 59Z', 'none', 0, ink), 0.75) +
    box(17, 74, 38, 38, ink, ink, 6) +
    box(166, 83, 46, 34, ink, ink, 5) +
    motion(
      'ride',
      line('M5 59L46 42L94 7L184 3L211 9L252 39L299 46L307 74L206 110L8 103Z', ink, 3, c) +
        line('M7 59L202 62L250 40L191 43L99 47Z', 'none', 0, '#fff0ce77') +
        line('M61 42L99 10L178 8L181 40ZM195 38L190 9L208 13L242 39Z', ink, 3, ink) +
        line('M70 39L101 12L152 10L126 17ZM197 35L194 12L207 15L219 26Z', 'none', 0, steel) +
        line('M205 65L301 49L306 73L207 108Z', 'none', 0, '#250b38aa') +
        line('M202 61L297 47M213 98L304 70M51 42L93 6L180 3', ivory, 2) +
        line('M243 41L256 53L261 80L239 87L233 62M237 58L247 56M203 74L298 52', ink, 1.5) +
        line('M233 41L243 31L254 32L252 39Z', ink, 2, c) +
        line('M6 62L201 65L206 109L9 103Z', ink, 2, '#242035') +
        line('M9 83L201 86M11 97L202 103', c, 4) +
        line('M-2 46L188 48L206 43M31 47L36 62M163 47L159 62', ink, 6) +
        line('M2 43L187 45L203 41', ivory, 1.5) +
        box(83, 84, 40, 14, ivory) +
        label(103, 95, '07-07', ink, 11, 'middle') +
        repeat(2, (i) =>
          group(
            `translate(${17 + i * 116} ${69 + i * 2})`,
            (bloom ? motion('pulse', halo(31, 5, 35, signal)) : '') +
              box(0, 0, 61, 10, signal, ink, 2) +
              line('M3 4H57', ivory, 2) +
              line('M8 7H53', ink, 1) +
              disc(i ? 43 : 13, 25, 6, ink, steel, 2) +
              disc(i ? 28 : 28, 25, 6, ink, steel, 2),
          ),
        ) +
        line('M1 104L205 111L306 75', ink, 5),
    ) +
    wheel(222, 91, 25, 0.62) +
    wheel(289, 72, 19, 0.56)
  );
}

export function overhead(c = mint) {
  return (
    line('M-41-19L12-20Q45-21 45-9V9Q45 21 12 20L-41 19Z', ink, 2, c) +
    line('M-29-15H22Q28 0 22 15H-29Z', ink, 1, ink) +
    box(-17, -12, 26, 24, c) +
    line('M-40-22V22M32-14V14', ink, 4) +
    line('M40-15V-7M40 7V15', ivory, 3) +
    line('M-36-16V-6M-36 6V16', signal, 3) +
    label(-4, 4, '07', ink, 12, 'middle')
  );
}
