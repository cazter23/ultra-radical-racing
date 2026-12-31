import type { Settings } from '../meta/settings';

export type SettingsTabId = 'graphics' | 'audio' | 'camera' | 'controls' | 'gameplay';
export interface SettingsInstrumentState {
  settings: Settings;
  focusedKey: string;
  profile?: { cash: number; ownedCars: number; totalCars: number; activeCarName: string; fullscreen?: boolean };
}

const mint = '#65e5b1', signal = '#ff7138', coral = '#ff6875', ink = '#080f1d', ivory = '#fff1d5';
const steel = '#465974', muted = '#b8b4a8';
const repeat = (n: number, draw: (i: number) => string) => Array.from({ length: n }, (_, i) => draw(i)).join('');
const escape = (v: string) => v.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&apos;');
const label = (x: number, y: number, v: string, color = ivory, size = 13, anchor = 'start') =>
  `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" text-anchor="${anchor}">${escape(v)}</text>`;
const box = (x: number, y: number, w: number, h: number, fill = ink, stroke = 'none') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}"/>`;
const line = (d: string, stroke = steel, width = 1, fill = 'none') =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
const grid = repeat(24, i => line(`M${i * 25} 0v265M0 ${i * 25}h600`, '#172637'));
const plot = (n: number, sample: (i: number) => number) =>
  'M' + repeat(n, i => `${i},${sample(i).toFixed(1)} `);
const on = (v: boolean) => v ? 'ON' : 'OFF';
const blur = (s: Settings) => s.gfx === 'low' || s.reducedMotion ? 0 : { off: 0, subtle: 1, full: 2 }[s.motionBlur];

function highway(high: boolean, bloom: boolean) {
  return `<defs>
    <linearGradient id="baySky" x2="0" y2="1"><stop stop-color="#101a34"/><stop offset="1" stop-color="#b35d72"/></linearGradient>
    <linearGradient id="bayRoad" x2="0" y2="1"><stop stop-color="#40506a"/><stop offset="1" stop-color="#101826"/></linearGradient>
  </defs>` + box(0, 0, 600, 132, 'url(#baySky)') +
    '<circle cx="389" cy="61" r="30" fill="#fff1d5"/>' +
    repeat(30, i => {
      const h = 22 + (i * 47 % 73), x = i * 21;
      return box(x, 132 - h, 20, h, i % 2 ? ink : '#1b2434') +
        repeat(Math.floor(h / 10), j => box(x + 4, 137 - h + j * 10, j % 3 ? 5 : 12, 2, j % 3 ? steel : muted));
    }) +
    line('M0 47Q130 154 232 56Q321 123 462 106M226 121V45h12v76', ivory, 2) +
    (bloom ? '<g opacity=".22">' + box(64, 59, 124, 37, mint) + '</g>' : '') +
    box(70, 65, 112, 25, ink, mint) + label(126, 82, 'SHINKAI BAY', mint, 14, 'middle') +
    box(0, 125, 600, 140, 'url(#bayRoad)') +
    (high ? repeat(13, i => line(`M300 123L${i * 115 - 390} 265`, '#384961')) +
      repeat(7, i => line(`M0 ${128 + i * i * 3}h600`, '#384961')) : '') +
    line('M0 120L300 125 0 155M600 120L300 125 600 155', ink, 1, '#536685') +
    line('M0 151L300 125 600 151', mint, 2) +
    line('M65 265L152 213M197 187L248 156M535 265L448 213M403 187L352 156', ivory, 5);
}

function graphics({ settings: s, focusedKey: k, profile }: SettingsInstrumentState) {
  const high = s.gfx === 'high', cast = high && s.shadows;
  const hot = (key: string, fallback: string) => k === key ? signal : fallback;
  return highway(high, s.bloom) +
    repeat(blur(s) * 7, i => {
      const y = (i * 71) % 265;
      return line(`M0 ${y}l${47 * blur(s)} ${(130 - y) * blur(s) / 6}M600 ${y}l-${47 * blur(s)} ${(130 - y) * blur(s) / 6}`, hot('motionBlur', muted), 1.4);
    }) +
    (cast ? line('M170 219L369 178 464 227 230 247Z', hot('shadows', ink), 2, ink)
      : `<ellipse cx="269" cy="203" rx="118" ry="27" fill="${ink}" stroke="${hot('shadows', ink)}"/>`) +
    // Fastback, rear fascia and staggered wheels.
    line('M161 173L232 127 318 123 361 151 395 162 398 184 309 216 165 214Z', ivory, 2, signal) +
    line('M184 162L234 132 306 129 279 161ZM294 160L316 130 351 151Z', steel, 2, ink) +
    line('M304 176L393 158 395 185 309 216Z', ink, 1, '#ae392a') +
    line('M161 173H307V215H161Z', ink, 2, '#1b2434') +
    line('M150 166H311L322 162M176 166v9M288 166v9', ink, 6) +
    repeat(2, i => `<ellipse cx="${i ? 376 : 324}" cy="${i ? 185 : 201}" rx="13" ry="21" fill="${ink}"/>
      <ellipse cx="${i ? 376 : 324}" cy="${i ? 185 : 201}" rx="7" ry="13" fill="${steel}" stroke="${ivory}"/>`) +
    (s.bloom ? '<g opacity=".24">' + line('M164 185H218M252 185H305', coral, 23) +
      line('M177 208h20M270 208h20', mint, 17) + '</g>' : '') +
    line('M169 185H216M254 185H300', hot('bloom', coral), 8) +
    line('M172 184H213M257 184H297', ivory, 2) + label(234, 203, '07', ivory, 15, 'middle') +
    line('M177 208h20M270 208h20', mint, 5) +
    (s.drivingFx ? repeat(7, i => `<circle cx="${149 - 10 * i}" cy="${213 - i * 3}" r="${10 + i * 2}" fill="${ivory}" opacity=".13"/>` +
      line(`M317 220l-${24 + i * 8} ${i * 4}`, signal, k === 'drivingFx' ? 3 : 1.5)) : '') +
    (s.vignette ? '<defs><radialGradient id="bayShade" r="68%"><stop offset=".52" stop-opacity="0"/><stop offset="1" stop-opacity=".9"/></radialGradient></defs>' +
      box(0, 0, 600, 265, 'url(#bayShade)') : '') +
    line('M12 37V12H37M563 12H588V37M12 228V253H37M563 253H588V228', hot('fullscreen', profile?.fullscreen ? signal : hot('vignette', muted)), profile?.fullscreen ? 4 : 2) +
    box(22, 22, 114, 24) + label(31, 39, high ? 'HIGH · MSAA' : 'LOW · FAST', hot('gfx', ivory)) +
    (s.fpsCounter ? box(493, 22, 85, 24) + label(505, 39, '120 FPS', hot('fpsCounter', mint)) : '');
}

const channels = ['master', 'music', 'engine', 'opponents', 'ambience', 'sfx'] as const;
function audio({ settings: s, focusedKey: k }: SettingsInstrumentState) {
  const amp = s.muted ? 0 : (s.master / 100) * (0.35 + 0.65 * (s.engine / 100));
  const wave = plot(185, i => {
    const t = i * .125;
    return 52 + amp * (26 * Math.sin(t) - 16 * Math.sin(2 * t) + 10 * Math.sin(3 * t) - 5 * Math.sin(6 * t));
  });
  const trace = k === 'master' || k === 'muted' ? signal : mint;
  return grid + `<g opacity="${s.muted ? .35 : 1}">` +
    channels.map((key, i) => {
      const x = 22 + 58 * i, level = s[key], color = key === k ? signal : mint;
      return box(x, 22, 48, 220, ink, key === k ? signal : steel) +
        label(x + 24, 44, ['MST','MUS','ENG','OPP','AMB','SFX'][i], color, 15, 'middle') +
        repeat(20, j => box(x + 9, 194 - j * 7, 30, 5, j * 5 < level ? color : '#233248')) +
        label(x + 24, 226, level + '%', ivory, 14, 'middle');
    }).join('') +
    box(383, 22, 195, 220, 'none', trace) + label(398, 46, 'MASTER BUS', trace) +
    line('M384 125H577M480 60V190') + `<g transform="translate(389 73)">${line(wave, trace, 2)}</g>` +
    label(481, 225, s.muted ? 'MUTED' : s.master + '% OUT', ivory, 20, 'middle') + '</g>' +
    (s.muted ? box(175, 105, 250, 53, ink, coral) + label(300, 139, 'AUDIO MUTED', coral, 24, 'middle') : '');
}

function hud({ settings: s, focusedKey: k }: SettingsInstrumentState) {
  const road = highway(true, true);
  if (s.hudLayout === 'off') {
    return road + box(178, 108, 244, 46, ink, k === 'hudLayout' ? signal : steel) +
      label(300, 136, 'HUD OFF · CLEAN VIEW', k === 'hudLayout' ? signal : ivory, 16, 'middle');
  }
  const color = k === 'hudLayout' ? signal : mint;
  return road + box(411, 14, 175, 31) + label(423, 35, 'LAP 2/3  POS 2/6', color, 15) +
    box(422, 200, 164, 50) + label(504, 234, s.speedUnit === 'mph' ? '154 MPH' : '248 KM/H', k === 'speedUnit' ? signal : ivory, 26, 'middle') +
    (s.hudLayout === 'full' ? box(14, 14, 139, 82) +
      ['01 RIN  -0.42','02 YOU   —','03 KAI  +1.30'].map((v, i) => label(26, 36 + i * 23, v, i === 1 ? color : ivory)).join('') +
      box(224, 54, 152, 28) + label(300, 73, 'NEAR MISS +50', signal, 15, 'middle') +
      box(14, 164, 126, 86) + line('M34 228Q19 187 65 196L105 177Q148 202 91 218Z', ivory, 4) +
      line('M57 190l14 5-14 6Z', color, 2, color) : '');
}

function rig({ settings: s, focusedKey: k }: SettingsInstrumentState) {
  const x = 205 - (s.distance - 6) * 43;
  const spread = 48 + (s.fov - 60) * 1.6;
  const wedge = (h: number) => `M${x} 120L548 ${120 - h}V${120 + h}Z`;
  const boost = !s.reducedMotion && s.speedFov !== 'off';
  const roll = !s.reducedMotion && s.driftCamera;
  const rings = s.reducedMotion ? 0 : { off: 0, low: 1, normal: 2, high: 3 }[s.cameraShake];
  return grid + line(wedge(spread), k === 'fov' ? signal : mint, 2, '#13333a') +
    (boost ? `<g stroke-dasharray="6 5">${line(wedge(spread + (s.speedFov === 'full' ? 25 : 12)), signal, k === 'speedFov' ? 3 : 1.5)}</g>` : '') +
    label(470, 117, s.fov + '°', k === 'fov' ? signal : mint, 22) +
    (s.speedFx ? repeat(5, i => line(`M${230 + i * 11} ${94 + i * 14}h66`, k === 'speedFx' ? signal : steel, 2)) : '') +
    line('M327 168V144L353 137 375 112H422L453 138 493 148V168Z', ivory, 2, ink) +
    line('M367 136L380 118H418L441 136Z', mint, 1, steel) +
    repeat(2, i => `<circle cx="${359 + i * 103}" cy="168" r="16" fill="${ink}" stroke="${ivory}" stroke-width="3"/>`) +
    repeat(rings, i => `<circle cx="${x - 24}" cy="120" r="${33 + i * 7}" fill="none" stroke="${k === 'cameraShake' ? signal : steel}"/>`) +
    (roll ? line(`M${x - 73} 88q43 -61 92 -17l-13 1`, signal, 2) + label(x - 72, 36, 'DRIFT ROLL', k === 'driftCamera' ? signal : ivory) : '') +
    `<g transform="translate(${x} 120) rotate(${roll ? -12 : 0})">` +
    line('M0 -14L-16 -6V-15H-51V15H-16V6L0 14Z', k === 'distance' ? signal : ivory, 2, ink) + '</g>' +
    line(`M${x} 202v16m0 -8H407m0 -8v16`, k === 'distance' ? signal : mint, 2) +
    label((x + 407) / 2, 240, s.distance + ' m', ivory, 18, 'middle');
}

const profileKeys = ['playerName', 'exportSave', 'importSave', 'resetProg'];
function general({ settings: s, focusedKey: k, profile: p }: SettingsInstrumentState) {
  if (profileKeys.includes(k)) {
    const accent = k === 'resetProg' ? coral : signal;
    return ['Garage manifest', grid + box(28, 19, 544, 227, ink, accent) + box(28, 19, 544, 38, accent) +
      label(45, 44, 'BAY 07  /  DRIVER LICENCE', ink, 17) +
      label(551, 44, k === 'resetProg' ? 'WIPE' : 'URR', ink, 17, 'end') +
      label(48, 106, s.playerName || 'DRIVER', ivory, 30) +
      repeat(44, i => box(403 + i * 3.3, 77, i % 3 ? 1 : 3, 35, muted)) +
      line('M48 130H550') + label(48, 155, 'BALANCE', muted) + label(325, 155, 'OWNED', muted) +
      label(48, 186, '$' + (p?.cash ?? 0).toLocaleString('en-US'), mint, 24) +
      label(325, 186, `${p?.ownedCars ?? 0} / ${p?.totalCars ?? 0}`, mint, 24) +
      label(48, 225, 'ACTIVE CAR', muted) + label(159, 225, p?.activeCarName || '—', ivory, 19)];
  }
  if (k === 'relayUrl') {
    const url = s.relayUrl || 'AUTO EDGE';
    return ['Relay topology', grid + repeat(2, i => `<g transform="translate(${142 + 205 * i} 112)">` +
      line('M0 0H110M10 -7L0 0 10 7M100 -7L110 0 100 7', mint, 2) + '</g>') +
      ['THIS PC', 'RELAY', 'ONLINE ROOM'].map((name, i) => {
        const x = 95 + i * 205, c = i === 1 ? signal : mint;
        return box(x - 46, 66, 92, 92, ink, c) + `<g transform="translate(${x} 112)">` +
          line(['M-24 -19H24V12H-24ZM0 12V20M-14 20H14', 'M-23 -20H23V-4H-23ZM-23 4H23V20H-23ZM10 -12H16M10 12H16',
            'M-8 -25H8V-9H-8ZM0 -9V0M-18 8V0H18V8M-26 8H-10V24H-26ZM10 8H26V24H10Z'][i], c, 3) +
          '</g>' + label(x, 184, name, ivory, 15, 'middle');
      }).join('') + label(300, 231, url.length > 48 ? url.slice(0, 47) + '…' : url, signal, 16, 'middle')];
  }
  if (k === 'defaultDifficulty') {
    const gap = { easy: 185, normal: 107, hard: 72 }[s.defaultDifficulty];
    return ['Rival pack', grid + label(25, 29, s.defaultDifficulty.toUpperCase() + '  /  AI PACK', signal, 16) +
      line('M24 48H576M24 244H576', muted, 2) +
      '<g stroke-dasharray="21 15">' + line('M24 113H576M24 178H576', steel, 2) + '</g>' +
      repeat(3, i => `<g transform="translate(${300 + (i - 1) * gap} ${[146, 80, 153][i]})">` +
        (s.defaultDifficulty === 'hard' ? line('M-43 -16L-149 -26M-43 16L-149 26M-47 0H-115', mint, 2) : '') +
        line('M-39 -20H25Q44 -20 44 0T25 20H-39Z', ivory, 1, [mint, ivory, signal][i]) +
        line('M-23 -16L17 -14V14L-23 16ZM-34 -14V14', ink, 3, ink) +
        label(-4, 5, '0' + (3 - i), ivory, 14, 'middle') + '</g>')];
  }
  return ['Motion response', grid + label(28, 36, s.reducedMotion ? 'DAMPED' : 'DYNAMIC', signal, 17) +
    line('M26 135H576M27 57V223', muted) +
    `<g transform="translate(27 135)">` + line(plot(546, i => 79 * Math.sin(i / 23) *
      (s.reducedMotion ? .55 * Math.exp(-i / 115) : 1)), mint, 3) + '</g>' + label(570, 242, 'TIME →', muted, 13, 'end')];
}

export function renderTabInstrument(tab: Exclude<SettingsTabId, 'controls'>, state: SettingsInstrumentState):
  { tag: string; svg: string; cells: readonly { label: string; value: string; hot?: boolean }[] } {
  const { settings: s, focusedKey: k } = state;
  const cell = (label: string, value: string, ...keys: string[]) => ({ label, value, hot: keys.includes(k) });
  const instrument = (tag: string, body: string, ...cells: ReturnType<typeof cell>[]) => ({
    tag, cells, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 265" aria-hidden="true" font-family="monospace" font-weight="bold" stroke-linejoin="round">${body}</svg>`,
  });
  switch (tab) {
    case 'graphics':
      return instrument('Shinkai Bay', graphics(state),
        cell('Preset', s.gfx, 'gfx', 'fullscreen', 'fpsCounter'),
        cell('Shadows', on(s.shadows && s.gfx === 'high'), 'shadows', 'gfx'),
        cell('Post-FX', [s.bloom, s.vignette, s.drivingFx].filter(Boolean).length + ' / 3', 'bloom', 'vignette', 'drivingFx'),
        cell('Blur', ['Off', 'Subtle', 'Full'][blur(s)], 'motionBlur', 'gfx'));
    case 'audio': {
      const mix = channels.slice(1).reduce((sum, key) => sum + s[key], 0) / 5;
      return instrument('Mix console', audio(state),
        cell('Output', s.muted ? 'Muted' : s.master + '%', 'master', 'muted'),
        cell('Mix', Math.round(mix) + '% avg', ...channels.slice(1)),
        cell('Engine', s.engine + '%', 'engine'), cell('Amb / FX', `${s.ambience}% / ${s.sfx}%`, 'ambience', 'sfx'));
    }
    case 'camera': {
      const race = k === 'speedUnit' || k === 'hudLayout';
      return instrument(race ? 'Mini race HUD' : 'Chase rig', race ? hud(state) : rig(state),
        cell('Rig dist', s.distance + ' m', 'distance', 'cameraShake'),
        cell('FOV', s.fov + '°', 'fov', 'speedFov', 'speedFx'),
        cell('Drift', on(s.driftCamera && !s.reducedMotion), 'driftCamera'),
        cell('HUD', s.hudLayout, 'speedUnit', 'hudLayout'));
    }
    case 'gameplay': {
      const [tag, body] = general(state);
      return instrument(tag, body, cell('Comfort', s.reducedMotion ? 'Reduced' : 'Dynamic', 'reducedMotion'),
        cell('AI', s.defaultDifficulty, 'defaultDifficulty'), cell('Driver', s.playerName || 'DRIVER', ...profileKeys),
        cell('Relay', s.relayUrl ? 'Custom' : 'Auto', 'relayUrl'));
    }
  }
}
