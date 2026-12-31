import { expect, it } from 'vitest';
import fs from 'node:fs';
import { AUDIO } from '../src/audio/audioConfig';
import { garageCueForSlot } from '../src/audio/garageSfx';
import { MENU_TRACKS, RACE_TRACKS, menuPlaylist, nextMenuPlaylist, nextRacePlaylist, racePlaylist, resetPlaylistMemory } from '../src/audio/raceMusic';
import { landingStrength, NITRO_FULL_THRESHOLD, NITRO_REARM_THRESHOLD, WRONG_WAY_INTERVAL } from '../src/audio/raceSfx';
import { doppler, spatialGain, voiceFor } from '../src/audio/roadSounds';
import { ROSTER, getCar } from '../src/car/cars';
import { resultsTier, stepPitch } from '../src/audio/uiSfx';
import { loadSettings } from '../src/meta/settings';

it('keeps all roster car voice profiles distinct and provides a fallback', () => {
  expect(ROSTER.length).toBeGreaterThanOrEqual(15);
  expect(new Set(ROSTER.map(id => voiceFor(id).pitch)).size).toBe(ROSTER.length);
  expect(voiceFor('missing')).toBe(voiceFor('shinkai-rs'));
  expect(voiceFor('kanjo-r').turbo).toBe(0);
  expect(voiceFor('vector-s').cylinders).toBe(10);
  expect(voiceFor('sirocco').cylinders).toBe(12);
  expect(voiceFor('velune-45').hybrid).toBeGreaterThan(1);
});

it('keeps car-specific shift crackle and cam crossover flags on EngineVoiceSpec', () => {
  const crackleCars = ['strada-evo', 'koru-spec-v'] as const;
  const camCars = ['kanjo-r', 'ronin-rx'] as const;
  const baselineRoster = [
    'shinkai-rs', 'kanjo-r', 'kitsune', 'sora-spyder', 'bayside-280',
    'breaker-gt', 'strada-evo', 'ronin-rx', 'kurogane-gt', 'koru-spec-v',
    'vector-s', 'solstice-lm', 'sirocco', 'velune-45', 'helios-9',
  ] as const;

  for (const id of crackleCars) {
    expect(getCar(id).voice.upshiftCrackle).toBe(true);
  }
  for (const id of camCars) {
    expect(getCar(id).voice.camCrossoverRpm).toBe(5300);
  }
  for (const id of baselineRoster) {
    if (!(crackleCars as readonly string[]).includes(id)) {
      expect(getCar(id).voice.upshiftCrackle, id).toBeUndefined();
    }
    if (!(camCars as readonly string[]).includes(id)) {
      expect(getCar(id).voice.camCrossoverRpm, id).toBeUndefined();
    }
  }
});

it('raises the pitch of approaching rivals and fades distant voices', () => {
  expect(doppler(20)).toBeGreaterThan(1);
  expect(doppler(-20)).toBeLessThan(1);
  expect(doppler(0)).toBe(1);
  expect(doppler(500)).toBeLessThan(1.4);
  expect(spatialGain(0)).toBe(1);
  expect(spatialGain(8)).toBeGreaterThan(spatialGain(30));
  expect(spatialGain(72)).toBe(0);
  expect(spatialGain(200)).toBe(0);
});

it('keeps legacy muted saves quiet and accepts independent channel levels', () => {
  const read = (data: object) => loadSettings('low', { getItem: () => JSON.stringify(data), setItem() {} });
  expect(read({sfx:0})).toMatchObject({sfx:0,engine:0,ambience:0,opponents:0});
  expect(read({sfx:0,engine:80,opponents:40,ambience:30})).toMatchObject({engine:80,opponents:40,ambience:30});
});

it('ships credited mono PCM takes and continuous loop seams', () => {
  const root = 'public/audio/road/';
  const credits = fs.readFileSync(root + 'CREDITS.md','utf8');
  for(const name of ['rain','tires','idle','impact','turbo','shift','start']) {
    const bytes = fs.readFileSync(root + name + '.wav');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const sample = (offset: number) => view.getInt16(offset,true);
    expect(credits).toContain(name + '.wav');
    expect(bytes.subarray(0,4).toString('ascii')).toBe('RIFF');
    expect(view.getUint16(22,true)).toBe(1);
    expect(view.getUint32(24,true)).toBe(24000);
    expect(view.getUint16(34,true)).toBe(16);
    const jumps: number[] = [];
    for(let i=46;i<bytes.length;i+=2) jumps.push(Math.abs(sample(i)-sample(i-2)));
    jumps.sort((a,b)=>a-b);
    expect(jumps[Math.floor(jumps.length*.95)]).toBeGreaterThan(0);
    expect(Math.abs(sample(44)-sample(bytes.length-2))).toBeLessThan(jumps[Math.floor(jumps.length*.999)]);
  }
});

it('ships all 12 credited music MP3s and shuffles Menu, Night, Dusk and Day playlists', () => {
  const root = 'public/audio/music/';
  const credits = fs.readFileSync(root + 'CREDITS.md', 'utf8');
  for (const { file } of [...MENU_TRACKS, ...RACE_TRACKS]) {
    expect(credits).toContain(file);
    const bytes = fs.readFileSync(root + file);
    expect(bytes.length).toBeGreaterThan(1_000_000);
    const isId3 = bytes.subarray(0, 3).toString('ascii') === 'ID3';
    const isFrameSync = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
    expect(isId3 || isFrameSync).toBe(true);
  }
  expect(AUDIO.music).toBeGreaterThan(0);

  const menuFiles = MENU_TRACKS.map(t => t.file);
  expect(new Set(menuPlaylist())).toEqual(new Set(menuFiles));
  expect(menuPlaylist(() => 0)).not.toEqual(menuPlaylist(() => 0.99));

  const nightFiles = ['shinkai-night-1.mp3', 'shinkai-night-2.mp3', 'shinkai-night-3.mp3'];
  const duskFiles = ['shinkai-dusk-1.mp3', 'shinkai-dusk-2.mp3', 'shinkai-dusk-3.mp3'];
  const dayFiles = ['shinkai-day-1.mp3', 'shinkai-day-2.mp3', 'shinkai-day-3.mp3'];

  expect(new Set(racePlaylist('night', 0))).toEqual(new Set(nightFiles));
  expect(new Set(racePlaylist('dusk', 0))).toEqual(new Set(duskFiles));
  expect(new Set(racePlaylist('goldenHour', 0))).toEqual(new Set(duskFiles));
  expect(new Set(racePlaylist('daylight', 0))).toEqual(new Set(dayFiles));

  expect(racePlaylist('night', 42)).toEqual(racePlaylist('night', 42));
  const nightOpeners = new Set(Array.from({ length: 12 }, (_, s) => racePlaylist('night', s)[0]));
  const duskOpeners = new Set(Array.from({ length: 12 }, (_, s) => racePlaylist('dusk', s)[0]));
  const dayOpeners = new Set(Array.from({ length: 12 }, (_, s) => racePlaylist('daylight', s)[0]));
  expect(nightOpeners.size).toBeGreaterThan(1);
  expect(duskOpeners.size).toBeGreaterThan(1);
  expect(dayOpeners.size).toBeGreaterThan(1);

  resetPlaylistMemory();
  let prevMenu = nextMenuPlaylist(() => 0)[0];
  for (let i = 0; i < 6; i++) {
    const next = nextMenuPlaylist(() => 0)[0];
    expect(next).not.toBe(prevMenu);
    prevMenu = next;
  }
  let prevNight = nextRacePlaylist('night', () => 0)[0];
  for (let i = 0; i < 6; i++) {
    const next = nextRacePlaylist('night', () => 0)[0];
    expect(next).not.toBe(prevNight);
    prevNight = next;
  }
});

it('scales landing impact strength and exposes positive race SFX thresholds', () => {
  expect(landingStrength(0.5, 0.05)).toBe(0);
  const soft = landingStrength(4, 0.25);
  const medium = landingStrength(9, 0.5);
  const heavy = landingStrength(24, 1.5);
  expect(soft).toBeGreaterThan(0);
  expect(medium).toBeGreaterThan(soft);
  expect(heavy).toBe(1);
  expect(NITRO_REARM_THRESHOLD).toBeLessThan(NITRO_FULL_THRESHOLD);
  expect(NITRO_FULL_THRESHOLD).toBeLessThanOrEqual(1);
  expect(WRONG_WAY_INTERVAL).toBeGreaterThan(0);
});

it('maps Garage customization slots to tactile SFX categories and ships CC0 foley', () => {
  for (const k of ['paint', 'finish', 'livery', 'liveryAccent']) expect(garageCueForSlot(k)).toBe('paint');
  for (const k of ['headlights', 'underglow']) expect(garageCueForSlot(k)).toBe('neon');
  for (const k of ['engine', 'turbo', 'tyres', 'drift']) expect(garageCueForSlot(k)).toBe('tune');
  for (const k of ['wheels', 'rimFinish', 'tyreWall', 'caliper', 'stance', 'bodyKit', 'wing']) {
    expect(garageCueForSlot(k)).toBe('wrench');
  }
  const root = 'public/audio/garage/';
  const credits = fs.readFileSync(root + 'CREDITS.md', 'utf8');
  expect(credits).toContain('creativecommons.org/publicdomain/zero/1.0');
  for (const file of ['paint.mp3', 'wrench.mp3', 'door.mp3']) {
    expect(credits).toContain(file);
    const bytes = fs.readFileSync(root + file);
    expect(bytes.length).toBeGreaterThan(5000);
    const isId3 = bytes.subarray(0, 3).toString('ascii') === 'ID3';
    const isSync = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
    expect(isId3 || isSync).toBe(true);
  }
});

it('scales UI option step pitch monotonically, maps results tiers, and ships CC0 UI foley', () => {
  const low = stepPitch(0);
  const mid = stepPitch(0.5);
  const high = stepPitch(1);
  expect(low).toBeGreaterThan(400);
  expect(mid).toBeGreaterThan(low);
  expect(high).toBeGreaterThan(mid);
  expect(stepPitch(-2)).toBe(low);
  expect(stepPitch(5)).toBe(high);
  expect(stepPitch(Number.NaN)).toBe(mid);

  expect(resultsTier(1)).toBe('resultsWin');
  expect(resultsTier(2)).toBe('resultsPodium');
  expect(resultsTier(3)).toBe('resultsPodium');
  expect(resultsTier(4)).toBe('resultsFinish');
  expect(resultsTier(6)).toBe('resultsFinish');

  const root = 'public/audio/ui/';
  const credits = fs.readFileSync(root + 'CREDITS.md', 'utf8');
  expect(credits).toContain('creativecommons.org/publicdomain/zero/1.0');
  for (const file of ['dial.mp3', 'toggle.mp3', 'shutter.mp3', 'bay.mp3']) {
    expect(credits).toContain(file);
    const bytes = fs.readFileSync(root + file);
    expect(bytes.length).toBeGreaterThan(5000);
    const isId3 = bytes.subarray(0, 3).toString('ascii') === 'ID3';
    const isSync = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
    expect(isId3 || isSync).toBe(true);
  }
});
