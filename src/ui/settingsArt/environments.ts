import {
  box,
  disc,
  gold,
  gradient,
  group,
  halo,
  ink,
  ivory,
  label,
  line,
  mint,
  motion,
  paint,
  repeat,
  signal,
  steel,
} from './primitives';

export function skyline(high = true, day = false) {
  return (
    gradient('sky', ...(day ? ['#623e78', '#ff8252', '#ffda85'] : ['#111334', '#6e448e', '#ff6979', '#ffbb78'])) +
    box(0, 0, 600, 151, paint('sky')) +
    halo(428, 70, 63, gold) +
    disc(428, 70, 34, ivory) +
    repeat(6, (i) => box(392, 74 + i * 5, 73, 1 + i * 0.32, '#ff9470')) +
    line('M0 111L85 76L122 94L213 56L284 106L365 74L461 111L517 67L600 82V151H0Z', 'none', 0, '#63416d') +
    repeat(26, (i) => {
      const h = 26 + ((i * 83) % 72),
        x = i * 24,
        y = 148 - h;
      return (
        box(x, y, 23, h, i % 2 ? ink : '#222241') +
        box(x, y, 4, h, '#483359') +
        (high
          ? line(`M${x + 11} ${y}v-14`, ink, 2) +
            box(x + 6, y - 5, 11, 5, ink) +
            repeat(Math.floor(h / 8), (j) => box(x + 6, y + 4 + j * 8, j % 2 ? 6 : 14, 2, (i + j) % 4 ? steel : gold)) +
            (i % 3 ? '' : motion('pulse', disc(x + 11, y - 14, 2, signal)))
          : '')
      );
    })
  );
}

export function highway(high = true, bloom = true, sign = true) {
  // Sample the same two quadratic spans for both the suspension cable and hangers.
  const span = (start: number, end: number, a: number, b: number, c: number) =>
    repeat(16, (i) => {
      const t = i / 16;
      const y = (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t * t * c;
      return line(`M${start + t * (end - start)} 124V${y}`, ivory, 0.8);
    }) + line(`M${start} ${a}Q${(start + end) / 2} ${b} ${end} ${c}`, ivory, 2);
  return (
    skyline(high) +
    span(0, 179, 85, 120, 25) +
    span(179, 600, 25, 199, 10) +
    line('M171 142V22H188V142M171 48H188M171 90H188', ink, 8) +
    line('M171 142V22H188V142', ivory, 2) +
    box(0, 122, 600, 9, ink) +
    line('M0 123H600', gold, 2) +
    (sign
      ? (bloom ? halo(81, 96, 54, mint) : '') + box(15, 78, 135, 29, ink, mint) + label(26, 98, 'SHINKAI BAY', mint, 17)
      : '') +
    gradient('road', '#626684', '#141531', '#080e21') +
    box(0, 142, 600, 123, paint('road')) +
    line('M0 127L303 141L600 127V169L303 141L0 169Z', ink, 2, steel) +
    line('M0 160L303 141L600 160', mint, 2) +
    repeat(9, (i) => line(`M300 142L${i * 165 - 360} 265`, '#adafff26', 1)) +
    motion('lanes', '<g stroke-dasharray="40 36">' + line('M-60 277L272 153M660 277L328 153', ivory, 5) + '</g>') +
    repeat(6, (i) => line(`M${i * 87} 166l-50 96`, i % 2 ? '#ff507022' : '#44deff14', 11))
  );
}

export function tunnel(lights: boolean) {
  return (
    gradient('wall', '#080e20', '#42355c', '#16233a') +
    box(0, 0, 600, 265, paint('wall')) +
    line('M0 265L300 125L600 265Z', steel, 2, ink) +
    repeat(7, (i) =>
      group(
        `translate(300 124) scale(${0.26 + (i * i) / 29})`,
        line('M-300 120V-48L-210-127H210L300-48V120', steel, 5) +
          line('M-205-114H-103M103-114H205M-282 21V39M282 21V39', i % 2 ? gold : mint, 8),
      ),
    ) +
    line('M0 213L300 139L600 213M91 265L300 139L509 265', ivory, 3) +
    (lights
      ? motion(
          'pulse',
          repeat(14, (i) => line(`M${i % 2 ? 600 : 0} ${i * 21}L300 132`, i % 3 ? mint : signal, 2)),
        )
      : '') +
    box(234, 91, 132, 61, '#fff0bc', ivory, 4) +
    line('M234 147L278 108L310 133L347 110L366 127V152H234Z', 'none', 0, steel) +
    line('M234 152L299 133L366 152Z', 'none', 0, ink)
  );
}
