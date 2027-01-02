export const mint = '#2ce6ff',
  signal = '#ff396b',
  ink = '#080f1d',
  ivory = '#fff1d5';
export const steel = '#465974',
  gold = '#ffbb53',
  muted = '#b8b4a8';
export const repeat = (n: number, draw: (i: number) => string) => Array.from({ length: n }, (_, i) => draw(i)).join('');
const escape = (v: string) =>
  v
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
export const label = (x: number, y: number, v: string, color = ivory, size = 13, anchor = 'start') =>
  `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" text-anchor="${anchor}">${escape(v)}</text>`;
export const box = (x: number, y: number, w: number, h: number, fill = ink, stroke = 'none', radius = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${fill}" stroke="${stroke}"/>`;
export const line = (d: string, stroke = steel, width = 1, fill = 'none') =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
export const disc = (x: number, y: number, r: number, fill: string, stroke = 'none', width = 1) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
export const group = (transform: string, body: string, opacity = 1) =>
  `<g transform="${transform}" opacity="${opacity}">${body}</g>`;
export const motion = (kind: string, body: string) => `<g class="art-${kind}">${body}</g>`;
export const grid = repeat(24, (i) => line(`M${i * 25} 0v265M0 ${i * 25}h600`, '#172637'));
export const plot = (n: number, sample: (i: number) => number) =>
  'M' + repeat(n, (i) => `${i},${sample(i).toFixed(1)} `);
export const paint = (id: string) => `url(#urr-art-${id})`;
export const gradient = (id: string, ...colors: string[]) =>
  `<defs><linearGradient id="urr-art-${id}" x2="0" y2="1">` +
  colors.map((c, i) => `<stop offset="${i / (colors.length - 1)}" stop-color="${c}"/>`).join('') +
  '</linearGradient></defs>';
export const metalGradient = (id: string) => gradient(id, '#8191af', '#364764', '#14243c', '#091224');
export const metal = metalGradient('metal');
export const plate = (x: number, y: number, v: string, c = mint) =>
  box(x, y, v.length * 9 + 24, 26, ink, c, 2) + label(x + 12, y + 18, v, c, 14);
export const halo = (x: number, y: number, r: number, c: string) =>
  repeat(8, (i) => group('', disc(x, y, r * (1 - i * 0.105), c), 0.058));
export const ticks = (x: number, y: number, count: number, c = steel) =>
  repeat(count, (i) => line(`M${x + 6 * i} ${y}v${i % 5 ? 5 : 10}`, c, 2));
