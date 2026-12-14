import type { LookPresetId } from '../render/lookPresets';
import { AUDIO } from './audioConfig';

export const RACE_MUSIC_DIR = 'audio/music/';

export interface MusicTrackMeta {
  readonly file: string;
  readonly title: string;
  readonly mood: 'menu' | 'night' | 'dusk' | 'day';
}

export const MENU_TRACKS: readonly MusicTrackMeta[] = [
  { file: 'shinkai-menu.mp3', title: 'Shinkai PA Midnight', mood: 'menu' },
  { file: 'shinkai-menu-2.mp3', title: 'Bay 07 Afterhours', mood: 'menu' },
  { file: 'shinkai-menu-3.mp3', title: 'Rainy Cyber-Garage', mood: 'menu' },
];

export const RACE_TRACKS: readonly MusicTrackMeta[] = [
  { file: 'shinkai-night-1.mp3', title: 'Shinkai Midnight Drill', mood: 'night' },
  { file: 'shinkai-night-2.mp3', title: 'Wangan Dark DnB', mood: 'night' },
  { file: 'shinkai-night-3.mp3', title: 'Bay Tunnel Electro', mood: 'night' },
  { file: 'shinkai-dusk-1.mp3', title: 'Kuroshio Sunset Breaks', mood: 'dusk' },
  { file: 'shinkai-dusk-2.mp3', title: 'Twilight Horizon Trap', mood: 'dusk' },
  { file: 'shinkai-dusk-3.mp3', title: 'Amber Skyway DnB', mood: 'dusk' },
  { file: 'shinkai-day-1.mp3', title: 'Shinkai Summer Velocity', mood: 'day' },
  { file: 'shinkai-day-2.mp3', title: 'Harbour Dorian Break', mood: 'day' },
  { file: 'shinkai-day-3.mp3', title: 'Coastal Electro Drive', mood: 'day' },
];

/** Deterministic Mulberry32 PRNG for repeatable seed-based shuffles. */
function seededRand(seed: number): () => number {
  let state = (Math.trunc(seed) >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher-Yates shuffle returning a fresh array. */
export function shuffleTracks(files: readonly string[], rand: () => number = Math.random): string[] {
  const out = [...files];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Avoid repeating `last` as the opening track when at least two tracks exist. */
function avoidOpener(list: string[], last?: string): string[] {
  if (last && list.length > 1 && list[0] === last) {
    [list[0], list[1]] = [list[1], list[0]];
  }
  return list;
}

/** Shuffled 3-track menu playlist. */
export function menuPlaylist(rand: () => number = Math.random, last?: string): string[] {
  return avoidOpener(shuffleTracks(MENU_TRACKS.map(t => t.file), rand), last);
}

export interface RaceMusicOptions {
  look?: LookPresetId;
  seed?: number;
}

function moodForLook(look: LookPresetId = 'night'): 'day' | 'dusk' | 'night' {
  return look === 'daylight' ? 'day' : (look === 'dusk' || look === 'goldenHour') ? 'dusk' : 'night';
}

/** Look-matched 3-track race playlist (Daylight = day, Dusk/Golden Hour = dusk, Night = night). */
export function racePlaylist(look: LookPresetId = 'night', seed?: number, rand?: () => number, last?: string): string[] {
  const mood = moodForLook(look);
  const files = RACE_TRACKS.filter(t => t.mood === mood).map(t => t.file);
  const rng = rand ?? (seed !== undefined ? seededRand(seed) : Math.random);
  return avoidOpener(shuffleTracks(files, rng), last);
}

const lastOpener = new Map<string, string>();

/** Clear remembered playlist openers (primarily for tests). */
export function resetPlaylistMemory() {
  lastOpener.clear();
}

/** Randomly shuffled menu playlist that never starts on the same track twice in a row. */
export function nextMenuPlaylist(rand: () => number = Math.random): string[] {
  const list = menuPlaylist(rand, lastOpener.get('menu'));
  if (list[0]) lastOpener.set('menu', list[0]);
  return list;
}

/** Randomly shuffled look-matched race playlist that never starts on the same track twice in a row. */
export function nextRacePlaylist(look: LookPresetId = 'night', rand: () => number = Math.random): string[] {
  const mood = moodForLook(look);
  const list = racePlaylist(look, undefined, rand, lastOpener.get(mood));
  if (list[0]) lastOpener.set(mood, list[0]);
  return list;
}

interface PlayingTrack {
  src: AudioBufferSourceNode;
  gain: GainNode;
}

/**
 * Shared shuffled Web Audio playlist player: decodes lazily on demand, caches decoded buffers,
 * crossfades cleanly on skip (`next()`), auto-advances and re-shuffles without back-to-back repeats.
 */
export class PlaylistPlayer {
  private readonly cancel = new AbortController();
  private readonly cache = new Map<string, AudioBuffer>();
  private readonly playlist: string[];
  private readonly onExternalAbort?: () => void;
  private index = 0;
  private generation = 0;
  private current?: PlayingTrack;
  private disposed = false;

  constructor(
    private readonly ctx: AudioContext,
    private readonly output: AudioNode,
    initialPlaylist: readonly string[],
    private readonly externalSignal?: AbortSignal,
  ) {
    this.playlist = [...initialPlaylist];
    if (externalSignal) {
      if (externalSignal.aborted) {
        this.dispose();
        return;
      }
      this.onExternalAbort = () => this.dispose();
      externalSignal.addEventListener('abort', this.onExternalAbort, { once: true });
    }
    if (this.playlist.length > 0) this.playIndex(0);
  }

  /** Advance to the next track; re-shuffles at the end of a cycle avoiding immediate repeats. */
  next() {
    if (this.disposed || this.playlist.length <= 1) return;
    const lastFile = this.playlist[this.index];
    this.index++;
    if (this.index >= this.playlist.length) {
      const reshuffled = shuffleTracks(this.playlist);
      if (reshuffled[0] === lastFile && reshuffled.length > 1) {
        [reshuffled[0], reshuffled[1]] = [reshuffled[1], reshuffled[0]];
      }
      this.playlist.splice(0, this.playlist.length, ...reshuffled);
      this.index = 0;
    }
    this.playIndex(this.index);
  }

  private stopCurrent(fadeSeconds: number) {
    const active = this.current;
    if (!active) return;
    this.current = undefined;
    active.src.onended = null;
    const t = this.ctx.currentTime;
    if (fadeSeconds > 0) {
      active.gain.gain.setTargetAtTime(0, t, fadeSeconds * 0.35);
    } else {
      active.gain.gain.setValueAtTime(0, t);
    }
    const stopAt = t + Math.max(0, fadeSeconds);
    active.src.onended = () => {
      try { active.src.disconnect(); } catch { /* ignore */ }
      try { active.gain.disconnect(); } catch { /* ignore */ }
    };
    try {
      active.src.stop(stopAt);
    } catch {
      try { active.src.disconnect(); } catch { /* ignore */ }
      try { active.gain.disconnect(); } catch { /* ignore */ }
    }
  }

  private playIndex(idx: number) {
    const gen = ++this.generation;
    this.stopCurrent(0.18);
    const file = this.playlist[idx];
    if (!file) return;

    const load = async () => {
      let buffer = this.cache.get(file);
      if (!buffer) {
        const url = new URL(RACE_MUSIC_DIR + file, document.baseURI);
        const res = await fetch(url, { signal: this.cancel.signal });
        if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
        buffer = await this.ctx.decodeAudioData(await res.arrayBuffer());
        this.cache.set(file, buffer);
      }
      if (this.disposed || gen !== this.generation) return;

      const src = this.ctx.createBufferSource();
      const gain = this.ctx.createGain();
      src.buffer = buffer;
      src.loop = this.playlist.length === 1;
      gain.gain.value = 0;
      src.connect(gain).connect(this.output);
      src.onended = () => {
        try { src.disconnect(); } catch { /* ignore */ }
        try { gain.disconnect(); } catch { /* ignore */ }
        if (!this.disposed && gen === this.generation && !src.loop) {
          this.next();
        }
      };
      src.start();
      gain.gain.setTargetAtTime(1, this.ctx.currentTime, 0.35);
      this.current = { src, gain };
    };

    void load().catch((err) => {
      if (this.disposed || (err instanceof DOMException && err.name === 'AbortError')) return;
      console.warn('Music load failed:', file, err);
    });
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.generation++;
    if (this.externalSignal && this.onExternalAbort) {
      this.externalSignal.removeEventListener('abort', this.onExternalAbort);
    }
    this.cancel.abort();
    this.stopCurrent(0);
  }
}

/**
 * Race soundtrack player: wraps `PlaylistPlayer` with look-matched track selection,
 * finish softening, and Bay Tunnel lowpass filtering.
 */
export class RaceMusic {
  private readonly filter: BiquadFilterNode;
  private readonly out: GainNode;
  private readonly player: PlaylistPlayer;

  constructor(private readonly ctx: AudioContext, output: AudioNode, options: RaceMusicOptions = {}) {
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 20000;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.filter.connect(this.out).connect(output);
    this.player = new PlaylistPlayer(ctx, this.filter, nextRacePlaylist(options.look));
  }

  next() {
    this.player.next();
  }

  /** Per-frame mix update (allocation-free). */
  update(audible: boolean, inTunnel: boolean, finished: boolean) {
    const t = this.ctx.currentTime;
    this.out.gain.setTargetAtTime(audible ? AUDIO.music * (finished ? 0.4 : 0.58) : 0, t, 0.2);
    this.filter.frequency.setTargetAtTime(inTunnel ? 2200 : 20000, t, 0.18);
  }

  dispose() {
    this.player.dispose();
    try { this.filter.disconnect(); } catch { /* ignore */ }
    try { this.out.disconnect(); } catch { /* ignore */ }
  }
}
