// Node-safe 20 Hz Time Trial ghost engine: compact quantized binary/base64 codec,
// live GhostRecorder, and GhostPlayback with wrapped-angle interpolation and distance-indexed deltas.
import { CAR } from '../car/carConfig';
import type { CarPhysics } from '../car/CarPhysics';
import type { CarClassId } from '../car/cars';
import type { DriveInput } from '../input/Keyboard';
import { TIME_TRIAL } from './timeTrialConfig';

export const GHOST_PAYLOAD_VERSION = 1;
export const GHOST_FLAG_DRIFT = 1;
export const GHOST_FLAG_NITRO = 2;
export const GHOST_FLAG_BRAKE = 4;

const HEADER_BYTES = 28;
const SAMPLE_BYTES = 16;
const HALF_PI = Math.PI * 0.5;
const AIR_PITCH_MAX = 0.35;
const MAX_T_MS = 0xffffff;
const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export interface GhostSample {
  t: number;
  s: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  pitch: number;
  roll: number;
  flags: number;
}

export type GhostPose = GhostSample;

export interface GhostRecordingMeta {
  readonly trackId: string;
  readonly classId: CarClassId;
  readonly carId: string;
  readonly slots: Readonly<Record<string, string>>;
  readonly lapTime: number;
  readonly sectors: readonly [number, number, number];
}

export interface GhostRecording {
  readonly version: 1;
  readonly trackId: string;
  readonly classId: CarClassId;
  readonly carId: string;
  readonly slots: Record<string, string>;
  readonly lapTime: number;
  readonly sectors: readonly [number, number, number];
  readonly sampleHz: number;
  readonly payload: string;
}

export interface DecodedGhostPayload {
  readonly version: number;
  readonly sampleHz: number;
  readonly trackLength: number;
  readonly samples: GhostSample[];
}

export function createGhostPose(): GhostPose {
  return { t: 0, s: 0, x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, flags: 0 };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function finiteOr(v: number, fallback: number): number {
  return Number.isFinite(v) ? v : fallback;
}

function safeSampleHz(sampleHz: number): number {
  return Number.isFinite(sampleHz) ? clamp(Math.round(sampleHz), 1, 255) : 20;
}

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function shortestAngleDelta(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

function wrapDistance(s: number, length: number): number {
  if (!(length > 0)) return 0;
  const r = s % length;
  return r < 0 ? r + length : r;
}

function wrappedDelta(fromS: number, toS: number, length: number): number {
  let d = toS - fromS;
  if (d < -length * 0.5) d += length;
  if (d > length * 0.5) d -= length;
  return d;
}

function bytesToBase64(bytes: Uint8Array): string {
  const len = bytes.length;
  let out = '';
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < len;
    const has2 = i + 2 < len;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;
    out += B64_ALPHABET[b0 >> 2];
    out += B64_ALPHABET[((b0 & 3) << 4) | (b1 >> 4)];
    out += has1 ? B64_ALPHABET[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    out += has2 ? B64_ALPHABET[b2 & 63] : '=';
  }
  return out;
}

const B64_DECODE = new Int16Array(128).fill(-1);
for (let i = 0; i < B64_ALPHABET.length; i++) {
  B64_DECODE[B64_ALPHABET.charCodeAt(i)] = i;
}

function base64ToBytes(b64: string): Uint8Array | null {
  if (typeof b64 !== 'string' || b64.length === 0 || b64.length % 4 !== 0) return null;
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  const outLen = (b64.length / 4) * 3 - pad;
  if (outLen < HEADER_BYTES) return null;
  const out = new Uint8Array(outLen);
  let o = 0;
  for (let i = 0; i < b64.length; i += 4) {
    const c0 = b64.charCodeAt(i);
    const c1 = b64.charCodeAt(i + 1);
    const c2 = b64.charCodeAt(i + 2);
    const c3 = b64.charCodeAt(i + 3);
    const v0 = c0 < 128 ? B64_DECODE[c0] : -1;
    const v1 = c1 < 128 ? B64_DECODE[c1] : -1;
    const p2 = c2 === 61;
    const p3 = c3 === 61;
    const v2 = p2 ? 0 : (c2 < 128 ? B64_DECODE[c2] : -1);
    const v3 = p3 ? 0 : (c3 < 128 ? B64_DECODE[c3] : -1);
    if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) return null;
    if (p2 && !p3) return null;
    if ((p2 || p3) && i + 4 !== b64.length) return null;
    const n = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    out[o++] = (n >> 16) & 0xff;
    if (!p2 && o < outLen) out[o++] = (n >> 8) & 0xff;
    if (!p3 && o < outLen) out[o++] = n & 0xff;
  }
  return out;
}

/** Encodes ghost samples into a compact quantized binary base64 string (<5 cm pos, <0.01 rad angle). */
export function encodeGhostPayload(
  samples: readonly GhostSample[],
  trackLength: number,
  sampleHz = TIME_TRIAL.ghostSampleHz,
): string {
  const count = samples.length;
  const safeLength = Number.isFinite(trackLength) && trackLength > 0 ? trackLength : 1;
  const safeHz = safeSampleHz(sampleHz);

  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < count; i++) {
    const p = samples[i];
    const x = finiteOr(p.x, 0);
    const y = finiteOr(p.y, 0);
    const z = finiteOr(p.z, 0);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const cx = count > 0 ? Math.fround((minX + maxX) * 0.5) : 0;
  const cy = count > 0 ? Math.fround((minY + maxY) * 0.5) : 0;
  const cz = count > 0 ? Math.fround((minZ + maxZ) * 0.5) : 0;

  let maxAbs = 0;
  for (let i = 0; i < count; i++) {
    const p = samples[i];
    const ax = Math.abs(finiteOr(p.x, cx) - cx);
    const ay = Math.abs(finiteOr(p.y, cy) - cy);
    const az = Math.abs(finiteOr(p.z, cz) - cz);
    if (ax > maxAbs) maxAbs = ax;
    if (ay > maxAbs) maxAbs = ay;
    if (az > maxAbs) maxAbs = az;
  }
  const posScale = Math.fround(Math.max(0.001, (maxAbs / 32767) * 1.0001));

  const buf = new ArrayBuffer(HEADER_BYTES + count * SAMPLE_BYTES);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  view.setUint8(0, GHOST_PAYLOAD_VERSION);
  view.setUint8(1, safeHz);
  view.setUint16(2, 0, true);
  view.setUint32(4, count, true);
  view.setFloat32(8, cx, true);
  view.setFloat32(12, cy, true);
  view.setFloat32(16, cz, true);
  view.setFloat32(20, posScale, true);
  view.setFloat32(24, safeLength, true);

  for (let i = 0; i < count; i++) {
    const p = samples[i];
    const off = HEADER_BYTES + i * SAMPLE_BYTES;
    const tMs = clamp(Math.round(finiteOr(p.t, 0) * 1000), 0, MAX_T_MS);
    bytes[off] = tMs & 0xff;
    bytes[off + 1] = (tMs >> 8) & 0xff;
    bytes[off + 2] = (tMs >> 16) & 0xff;

    const qS = clamp(Math.round((wrapDistance(finiteOr(p.s, 0), safeLength) / safeLength) * 65535), 0, 65535);
    view.setUint16(off + 3, qS, true);
    view.setInt16(off + 5, clamp(Math.round((finiteOr(p.x, cx) - cx) / posScale), -32767, 32767), true);
    view.setInt16(off + 7, clamp(Math.round((finiteOr(p.y, cy) - cy) / posScale), -32767, 32767), true);
    view.setInt16(off + 9, clamp(Math.round((finiteOr(p.z, cz) - cz) / posScale), -32767, 32767), true);
    view.setInt16(off + 11, clamp(Math.round((wrapAngle(finiteOr(p.heading, 0)) / Math.PI) * 32767), -32767, 32767), true);
    view.setInt8(off + 13, clamp(Math.round((clamp(finiteOr(p.pitch, 0), -HALF_PI, HALF_PI) / HALF_PI) * 127), -127, 127));
    view.setInt8(off + 14, clamp(Math.round((clamp(finiteOr(p.roll, 0), -HALF_PI, HALF_PI) / HALF_PI) * 127), -127, 127));
    view.setUint8(off + 15, (finiteOr(p.flags, 0) | 0) & 0xff);
  }

  return bytesToBase64(bytes);
}

/** Decodes a base64 quantized ghost payload; returns null if corrupt or unsupported. */
export function decodeGhostPayload(payload: string): DecodedGhostPayload | null {
  const bytes = base64ToBytes(payload);
  if (!bytes || bytes.length < HEADER_BYTES) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  const version = view.getUint8(0);
  if (version !== GHOST_PAYLOAD_VERSION) return null;
  const sampleHz = view.getUint8(1);
  if (sampleHz < 1) return null;
  const count = view.getUint32(4, true);
  if (bytes.length !== HEADER_BYTES + count * SAMPLE_BYTES) return null;

  const cx = view.getFloat32(8, true);
  const cy = view.getFloat32(12, true);
  const cz = view.getFloat32(16, true);
  const posScale = view.getFloat32(20, true);
  const trackLength = view.getFloat32(24, true);
  if (
    !Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz)
    || !Number.isFinite(posScale) || posScale <= 0
    || !Number.isFinite(trackLength) || trackLength <= 0
  ) {
    return null;
  }

  const samples = new Array<GhostSample>(count);
  for (let i = 0; i < count; i++) {
    const off = HEADER_BYTES + i * SAMPLE_BYTES;
    const tMs = bytes[off] | (bytes[off + 1] << 8) | (bytes[off + 2] << 16);
    const qS = view.getUint16(off + 3, true);
    const qx = view.getInt16(off + 5, true);
    const qy = view.getInt16(off + 7, true);
    const qz = view.getInt16(off + 9, true);
    const qh = view.getInt16(off + 11, true);
    const qp = view.getInt8(off + 13);
    const qr = view.getInt8(off + 14);
    const flags = view.getUint8(off + 15);
    samples[i] = {
      t: tMs / 1000,
      s: (qS / 65535) * trackLength,
      x: cx + qx * posScale,
      y: cy + qy * posScale,
      z: cz + qz * posScale,
      heading: (qh / 32767) * Math.PI,
      pitch: (qp / 127) * HALF_PI,
      roll: (qr / 127) * HALF_PI,
      flags,
    };
  }

  return { version, sampleHz, trackLength, samples };
}

/** Node-safe pitch & roll extraction matching Car.ts YXZ attitude convention. */
export function sampleCarAttitude(phys: CarPhysics): { pitch: number; roll: number } {
  if (phys.airborne) {
    const speed = Math.hypot(phys.vx, phys.vz);
    return {
      pitch: clamp(-Math.atan2(phys.vy, Math.max(speed, 0.001)) * CAR.airPitchFollow, -AIR_PITCH_MAX, AIR_PITCH_MAX),
      roll: 0,
    };
  }
  const n = phys.support;
  const s = Math.sin(phys.heading);
  const c = Math.cos(phys.heading);
  const nFwd = n.nx * s + n.nz * c;
  const nRight = -n.nx * c + n.nz * s;
  const groundPitch = n.nx === 0 && n.nz === 0 ? 0 : Math.atan2(nFwd, n.ny);
  const groundRoll = n.nx === 0 && n.nz === 0 ? 0 : Math.atan2(nRight, Math.hypot(n.ny, nFwd));
  const bodyRoll = clamp(phys.yawRate * phys.fwdSpeed * phys.stats.bodyRoll, -phys.stats.bodyRollMax, phys.stats.bodyRollMax);
  return { pitch: groundPitch, roll: groundRoll + bodyRoll };
}

export function extractCarGhostSample(
  lapElapsed: number,
  phys: CarPhysics,
  input: DriveInput | undefined,
  wrappedS: number,
): GhostSample {
  const attitude = sampleCarAttitude(phys);
  let flags = 0;
  if (phys.drifting || phys.handbraking) flags |= GHOST_FLAG_DRIFT;
  if (phys.boosting) flags |= GHOST_FLAG_NITRO;
  if ((input?.brake ?? 0) > 0.1) flags |= GHOST_FLAG_BRAKE;
  return {
    t: Math.max(0, lapElapsed),
    s: wrappedS,
    x: phys.x,
    y: phys.y,
    z: phys.z,
    heading: phys.heading,
    pitch: attitude.pitch,
    roll: attitude.roll,
    flags,
  };
}

/** Records a live Time Trial lap at `sampleHz` and packs a `GhostRecording` on clean completion. */
export class GhostRecorder {
  private readonly samples: GhostSample[] = [];
  private active = false;
  private sampleHz: number;
  private interval: number;
  private nextSampleTime = 0;

  constructor(
    private readonly trackLength: number,
    sampleHz = TIME_TRIAL.ghostSampleHz,
  ) {
    this.sampleHz = safeSampleHz(sampleHz);
    this.interval = 1 / this.sampleHz;
  }

  get isRecording(): boolean {
    return this.active;
  }

  get sampleCount(): number {
    return this.samples.length;
  }

  beginLap(initialSample?: GhostSample, sampleHz = TIME_TRIAL.ghostSampleHz): void {
    this.samples.length = 0;
    this.sampleHz = safeSampleHz(sampleHz);
    this.interval = 1 / this.sampleHz;
    this.active = true;
    this.nextSampleTime = 0;
    if (initialSample) {
      this.samples.push({ ...initialSample, t: Math.max(0, initialSample.t) });
      this.nextSampleTime = this.interval;
    }
  }

  discard(): void {
    this.samples.length = 0;
    this.active = false;
    this.nextSampleTime = 0;
  }

  recordSample(sample: GhostSample): boolean {
    if (!this.active) return false;
    if (sample.t + 1e-9 < this.nextSampleTime) return false;
    this.samples.push({ ...sample });
    const stepIndex = Math.floor((sample.t + 1e-9) / this.interval) + 1;
    this.nextSampleTime = stepIndex * this.interval;
    return true;
  }

  maybeRecordCar(
    lapElapsed: number,
    phys: CarPhysics,
    input: DriveInput | undefined,
    wrappedS: number,
  ): boolean {
    if (!this.active || lapElapsed + 1e-9 < this.nextSampleTime) return false;
    return this.recordSample(extractCarGhostSample(lapElapsed, phys, input, wrappedS));
  }

  finishLap(meta: GhostRecordingMeta, finalSample?: GhostSample): GhostRecording | null {
    if (!this.active) return null;
    if (finalSample) {
      const last = this.samples[this.samples.length - 1];
      if (!last || finalSample.t > last.t + 1e-4) {
        this.samples.push({ ...finalSample, t: Math.max(0, meta.lapTime) });
      }
    }
    if (this.samples.length < 2) {
      this.discard();
      return null;
    }
    const payload = encodeGhostPayload(this.samples, this.trackLength, this.sampleHz);
    const recording: GhostRecording = {
      version: 1,
      trackId: meta.trackId,
      classId: meta.classId,
      carId: meta.carId,
      slots: { ...meta.slots },
      lapTime: meta.lapTime,
      sectors: [meta.sectors[0], meta.sectors[1], meta.sectors[2]],
      sampleHz: this.sampleHz,
      payload,
    };
    this.discard();
    return recording;
  }
}

/** Allocation-free playback & distance-indexed live delta evaluator for a `GhostRecording`. */
export class GhostPlayback {
  readonly recording: GhostRecording;
  readonly samples: readonly GhostSample[];
  readonly trackLength: number;
  private readonly startS: number;
  private readonly monoDist: Float64Array;

  constructor(recording: GhostRecording, decodedOverride?: DecodedGhostPayload) {
    const decoded = decodedOverride ?? decodeGhostPayload(recording.payload);
    if (!decoded || decoded.samples.length < 2) {
      throw new Error('Invalid ghost payload');
    }
    this.recording = recording;
    this.samples = decoded.samples;
    this.trackLength = decoded.trackLength;
    this.startS = decoded.samples[0].s;

    const n = decoded.samples.length;
    const mono = new Float64Array(n);
    let unwrapped = 0;
    mono[0] = 0;
    for (let i = 1; i < n; i++) {
      unwrapped += wrappedDelta(decoded.samples[i - 1].s, decoded.samples[i].s, this.trackLength);
      mono[i] = Math.max(mono[i - 1], unwrapped);
    }
    this.monoDist = mono;
  }

  /** Interpolates ghost pose at `lapElapsed` (s) into `outPose`. Handles `±π` heading wrap. */
  sampleAtTime(lapElapsed: number, outPose: GhostPose): boolean {
    const samples = this.samples;
    const n = samples.length;
    if (n === 0 || !Number.isFinite(lapElapsed)) return false;
    if (lapElapsed <= samples[0].t) {
      Object.assign(outPose, samples[0]);
      return true;
    }
    if (lapElapsed >= samples[n - 1].t) {
      Object.assign(outPose, samples[n - 1]);
      return true;
    }

    let lo = 0;
    let hi = n - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (samples[mid].t <= lapElapsed) lo = mid;
      else hi = mid;
    }

    const a = samples[lo];
    const b = samples[hi];
    const span = b.t - a.t;
    const alpha = span > 1e-9 ? (lapElapsed - a.t) / span : 0;

    outPose.t = lapElapsed;
    outPose.s = wrapDistance(a.s + wrappedDelta(a.s, b.s, this.trackLength) * alpha, this.trackLength);
    outPose.x = a.x + (b.x - a.x) * alpha;
    outPose.y = a.y + (b.y - a.y) * alpha;
    outPose.z = a.z + (b.z - a.z) * alpha;
    outPose.heading = wrapAngle(a.heading + shortestAngleDelta(a.heading, b.heading) * alpha);
    outPose.pitch = a.pitch + (b.pitch - a.pitch) * alpha;
    outPose.roll = a.roll + (b.roll - a.roll) * alpha;
    outPose.flags = alpha < 0.5 ? a.flags : b.flags;
    return true;
  }

  /**
   * Signed time delta (s) at track position `wrappedS`:
   * negative = player is ahead of ghost, positive = player is behind ghost.
   */
  deltaAtProgress(wrappedS: number, currentLapElapsed: number): number {
    if (!Number.isFinite(wrappedS) || !Number.isFinite(currentLapElapsed)) return 0;
    const samples = this.samples;
    const n = samples.length;
    const L = this.trackLength;
    let dist = wrapDistance(wrappedS - this.startS, L);

    // Prevent small negative start-line projection jitter at lap start from wrapping to ~L.
    const earlyWindow = Math.max(2, this.recording.lapTime * 0.25);
    if (dist > L * 0.85 && currentLapElapsed < earlyWindow) {
      dist = 0;
    }

    const mono = this.monoDist;
    let ghostT: number;
    if (dist <= mono[0]) {
      ghostT = samples[0].t;
    } else if (dist >= mono[n - 1]) {
      const tailGap = L - mono[n - 1];
      if (tailGap > 1e-3 && dist < L) {
        const frac = (dist - mono[n - 1]) / tailGap;
        ghostT = samples[n - 1].t + (this.recording.lapTime - samples[n - 1].t) * frac;
      } else {
        ghostT = this.recording.lapTime;
      }
    } else {
      let lo = 0;
      let hi = n - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (mono[mid] <= dist) lo = mid;
        else hi = mid;
      }
      const span = mono[hi] - mono[lo];
      const frac = span > 1e-6 ? (dist - mono[lo]) / span : 0;
      ghostT = samples[lo].t + (samples[hi].t - samples[lo].t) * frac;
    }
    return currentLapElapsed - ghostT;
  }
}

/** Safely constructs a `GhostPlayback` or returns null if the recording is corrupt. */
export function createGhostPlayback(recording: GhostRecording | null | undefined): GhostPlayback | null {
  if (!recording) return null;
  const decoded = decodeGhostPayload(recording.payload);
  if (!decoded || decoded.samples.length < 2) return null;
  return new GhostPlayback(recording, decoded);
}
