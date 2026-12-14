import { expect, it } from 'vitest';
import fs from 'node:fs';
import { doppler, spatialGain, voiceFor } from '../src/audio/roadSounds';
import { loadSettings } from '../src/meta/settings';

it('keeps the six combustion profiles distinct and provides a fallback', () => {
  const cars = ['shinkai-rs','kanjo-r','strada-evo','breaker-gt','vector-s','solstice-lm'];
  expect(new Set(cars.map(id => voiceFor(id).pitch)).size).toBe(cars.length);
  expect(voiceFor('missing')).toBe(voiceFor('shinkai-rs'));
  expect(voiceFor('kanjo-r').turbo).toBe(0);
  expect(voiceFor('vector-s').cylinders).toBe(10);
});

it('raises the pitch of approaching traffic and fades distant voices', () => {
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
