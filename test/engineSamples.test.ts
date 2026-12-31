// The engine loop manifest matches the files on disk and their credits.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine } from '../src/audio/AudioEngine';
import { ENGINE_SAMPLE_DIR, ENGINE_SAMPLE_STATE, ENGINE_SAMPLES_OFF, ENGINE_SAMPLES_ON } from '../src/audio/engineSamples';
import type { Car } from '../src/car/Car';
import type { World } from '../src/game/world';

const dir = path.resolve('public', ENGINE_SAMPLE_DIR);
const sets = { on: ENGINE_SAMPLES_ON, off: ENGINE_SAMPLES_OFF };

describe('engine sample manifest', () => {
  it('each set is non-empty and sorted by rpm, strictly ascending', () => {
    for (const set of Object.values(sets)) {
      expect(set.length).toBeGreaterThan(0);
      for (let i = 1; i < set.length; i++) expect(set[i].rpm).toBeGreaterThan(set[i - 1].rpm);
    }
  });

  it('every file exists under public/, is a WAV (not MP3) and the set stays small', () => {
    let total = 0;
    for (const s of [...ENGINE_SAMPLES_ON, ...ENGINE_SAMPLES_OFF]) {
      const file = path.join(dir, s.file);
      expect(fs.existsSync(file), s.file).toBe(true);
      const head = fs.readFileSync(file).subarray(0, 12).toString('ascii');
      expect(head.startsWith('RIFF') && head.endsWith('WAVE'), s.file).toBe(true);
      total += fs.statSync(file).size;
    }
    expect(total).toBeLessThan(1.5 * 1024 * 1024);
  });

  it('every file has a CC0 or public-domain licence in CREDITS.md', () => {
    const credits = fs.readFileSync(path.join(dir, 'CREDITS.md'), 'utf8');
    // CREDITS.md has one "## <file>" section per file.
    const sections = credits.split(/^## /m).slice(1);
    for (const s of [...ENGINE_SAMPLES_ON, ...ENGINE_SAMPLES_OFF]) {
      const sec = sections.find((x: string) => x.startsWith(s.file));
      expect(sec, `${s.file} has a section in CREDITS.md`).toBeDefined();
      expect(sec).toMatch(/\*\*Licence:\*\*\s*(CC0|Public domain)/i);
      expect(sec).toMatch(/\*\*Source:\*\*\s*https?:\/\//);
    }
  });
});

function createFakeAudioContext() {
  const param = () => ({
    value: 0,
    setTargetAtTime() {},
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
  });
  const node = () => ({
    connect(dest: unknown) { return dest; },
    disconnect() {},
    gain: param(),
    frequency: param(),
    detune: param(),
    delayTime: param(),
    Q: param(),
    playbackRate: param(),
    threshold: param(),
    ratio: param(),
    positionX: param(),
    positionY: param(),
    positionZ: param(),
    pan: param(),
    type: 'sine',
    loop: false,
    buffer: null as unknown,
    curve: null as unknown,
    oversample: 'none',
    start() {},
    stop() {},
    setPeriodicWave() {},
    onended: null as (() => void) | null,
  });
  const buf = (length = 1024) => ({
    duration: 1,
    length,
    getChannelData: () => new Float32Array(length),
  });
  return class FakeAudioContext {
    sampleRate = 48000;
    currentTime = 0;
    state: AudioContextState = 'running';
    destination = node();
    listener = {
      positionX: param(), positionY: param(), positionZ: param(),
      forwardX: param(), forwardY: param(), forwardZ: param(),
      upX: param(), upY: param(), upZ: param(),
    };
    createGain = node;
    createOscillator = node;
    createBiquadFilter = node;
    createWaveShaper = node;
    createDynamicsCompressor = node;
    createBufferSource = node;
    createStereoPanner = node;
    createPanner = node;
    createDelay = node;
    createConvolver = node;
    createPeriodicWave() { return {}; }
    createBuffer(_ch: number, len: number) { return buf(len); }
    decodeAudioData = vi.fn(async () => buf());
    resume = vi.fn(async () => {});
    close = vi.fn(async () => { this.state = 'closed'; });
  };
}

describe('AudioEngine ENGINE_SAMPLE_STATE lifecycle', () => {
  afterEach(() => {
    ENGINE_SAMPLE_STATE.status = 'idle';
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const fakeWorld = () => ({
    cars: [],
    player: {
      definition: { id: 'shinkai-rs' },
      phys: { x: 0, y: 0, z: 0, heading: 0, speed: 0, s: 0, grounded: true, proj: { lateral: 0 } },
    },
    track: { length: 1000, sampleAt: () => ({ x: 0, y: 0, z: 0, tx: 0, tz: 1, leftWidth: 10, rightWidth: 10 }) },
    resetHooks: [],
  }) as unknown as World<Car>;

  it('resets ENGINE_SAMPLE_STATE to idle on dispose and ignores stale in-flight sample loads', async () => {
    const resolvers: ((res: { ok: boolean; status: number; arrayBuffer: () => Promise<ArrayBuffer> }) => void)[] = [];
    vi.stubGlobal('window', { AudioContext: createFakeAudioContext() });
    vi.stubGlobal('document', { baseURI: 'http://localhost/' });
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => { resolvers.push(resolve); })));

    const engine = new AudioEngine(fakeWorld());
    expect(ENGINE_SAMPLE_STATE.status).toBe('loading');

    engine.dispose();
    expect(ENGINE_SAMPLE_STATE.status).toBe('idle');

    // Resolve all in-flight fetches after dispose: must not flip status to 'ready' or 'failed'.
    for (const resolve of resolvers) {
      resolve({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(16) });
    }
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(ENGINE_SAMPLE_STATE.status).toBe('idle');
  });

  it('resets ENGINE_SAMPLE_STATE to idle on dispose after a failed load and ignores stale rejections', async () => {
    const rejecters: ((err: Error) => void)[] = [];
    vi.stubGlobal('window', { AudioContext: createFakeAudioContext() });
    vi.stubGlobal('document', { baseURI: 'http://localhost/' });
    vi.stubGlobal('fetch', vi.fn(() => new Promise((_resolve, reject) => { rejecters.push(reject); })));
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    // First: dispose while loading, then reject in-flight fetch -> stays 'idle'.
    const engine1 = new AudioEngine(fakeWorld());
    expect(ENGINE_SAMPLE_STATE.status).toBe('loading');
    engine1.dispose();
    expect(ENGINE_SAMPLE_STATE.status).toBe('idle');
    for (const reject of rejecters) reject(new Error('network abort'));
    await Promise.resolve();
    await Promise.resolve();
    expect(ENGINE_SAMPLE_STATE.status).toBe('idle');

    // Second: let load fail, verify 'failed', then dispose -> resets to 'idle'.
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) })));
    const engine2 = new AudioEngine(fakeWorld());
    await new Promise((r) => setTimeout(r, 0));
    expect(ENGINE_SAMPLE_STATE.status).toBe('failed');
    engine2.dispose();
    expect(ENGINE_SAMPLE_STATE.status).toBe('idle');
  });
});
