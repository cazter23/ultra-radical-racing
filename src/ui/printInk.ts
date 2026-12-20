import type { LookPresetId } from '../render/lookPresets';

// A shared set of inks and drawing primitives. Each scene supplies its own perspective.
export const black = '#070f21', ivory = '#fff4cf', red = '#ff493d', aqua = '#61fff1';
export const row = (n: number, draw: (i: number) => string) => Array.from({ length:n }, (_, i) => draw(i)).join('');
export const fill = (color: string, d: string, opacity = 1) => `<path fill="${color}" opacity="${opacity}" d="${d}"/>`;
export const line = (color: string, width: number, d: string, opacity = 1) =>
  `<path stroke="${color}" stroke-width="${width}" fill="none" opacity="${opacity}" d="${d}"/>`;
export const dot = (color: string, x: number, y: number, r: number, opacity = 1) =>
  `<circle fill="${color}" cx="${x}" cy="${y}" r="${r}" opacity="${opacity}"/>`;
export const group = (transform: string, body: string) => `<g transform="${transform}">${body}</g>`;
export const at = (x: number, y: number, body: string, scale = 1) => group(`translate(${x} ${y}) scale(${scale})`, body);
export const label = (word: string, x: number, y: number, size: number, color: string) =>
  `<text x="${x}" y="${y}" font-family="Impact,Arial Black,sans-serif" font-size="${size}" font-weight="900" fill="${color}">${word}</text>`;

export function inks(look: LookPresetId) {
  const [sky, haze, horizon, far, mid, rim, water] = {
    daylight: ['#087ac7','#60dcf3','#fffacf','#6499b1','#225277','#ffe59e','#1399ad'],
    goldenHour: ['#663565','#ff7651','#ffeb9a','#ad5462','#493456','#ffbd5f','#724d73'],
    dusk: ['#191344','#ab4288','#ffaf8b','#713a75','#282755','#ff789a','#393665'],
    night: ['#040d22','#153675','#18adca','#173869','#102041','#54e2ff','#0c3757'],
  }[look];
  const lit = look === 'night' || look === 'dusk';
  return { sky, haze, horizon, far, mid, rim, water, lit, look, lamp: lit ? '#fff29b' : rim };
}
export type Ink = ReturnType<typeof inks>;

export function printFrame(p: Ink, scene: string, landscape = false) {
  const id = landscape ? 'atlas' : 'grid';
  return `<svg class="${landscape ? 'landscape' : 'race-print'}" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="${id}-sky" x2="0" y2="1">
        <stop stop-color="${p.sky}"/><stop offset=".41" stop-color="${p.haze}"/><stop offset=".67" stop-color="${p.horizon}"/>
      </linearGradient>
      <pattern id="${id}-dots" patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(25)">
        <circle cx="2" cy="2" r="1" opacity=".29" fill="#071526"/>
      </pattern>
    </defs>
    <rect width="1600" height="900" fill="url(#${id}-sky)"/>
    ${p.lit ? row(p.look === 'night' ? 75 : 18, i => dot(ivory, i*379%1600, i*i*53%317, 1+i%3*.45, .72)) : ''}
    ${scene}
    <rect width="1600" height="900" fill="url(#${id}-dots)"/>
  </svg>`;
}
