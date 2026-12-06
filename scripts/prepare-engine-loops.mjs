// Turns the raw Dyno Sessions recordings into short seamless engine loops for public/audio/engine/.
// Plain Node, no dependencies. Run once by hand; the output WAVs are committed, the raw files are not.
//
//   node scripts/prepare-engine-loops.mjs analyze <rawDir>          print each clip's spectrum peaks
//   node scripts/prepare-engine-loops.mjs build   <rawDir> <outDir> write the loops + a seam report
//
// What `build` does to each clip (also listed in public/audio/engine/CREDITS.md):
//   1. decode the 24-bit / 96 kHz mono WAV to float
//   2. 2nd-order high-pass at 25 Hz (removes DC and sub-audible rumble)
//   3. resample to 48 kHz (windowed-sinc low-pass + decimate)
//   4. pick a loop: the start and length (near TARGET seconds) whose seam region best matches the
//      audio just before the start (normalised cross-correlation), so the seam is in phase
//   5. crossfade the last XFADE seconds of the loop into the audio just before its start, so the
//      last sample flows into the first one with no step
//   6. one common gain for the whole set (peak at -1 dBFS), so on/off and low/high keep their
//      natural relative loudness
//   7. write 16-bit mono PCM WAV with TPDF dither
import fs from 'node:fs';
import path from 'node:path';

const OUT_RATE = 48000;
const XFADE = 0.04; // s
const MIN_LOOP = 0.6; // s; loops are searched between this and 1.15 × target

/**
 * raw file -> output name, intended loop length (s). The "500" takes are not used: measured, the
 * on-load one runs at ~2580 rpm (a second take of 19_2500) and the off-load one wanders between
 * ~2000 and ~2650 rpm, too unsteady to loop. See CREDITS.md.
 */
const CLIPS = [
  { src: '19_2500_D6.wav', out: 'on_low.wav', target: 1.2 },
  { src: '20_6500_D6.wav', out: 'on_high.wav', target: 1.2 },
  { src: '21_2500_D6.wav', out: 'off_low.wav', target: 1.2 },
  { src: '21_6500_D6.wav', out: 'off_high.wav', target: 1.2 },
];

// ---------------------------------------------------------------- WAV I/O
function readWav(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error(`${file}: not a WAV`);
  let off = 12;
  let fmt = null;
  let data = null;
  while (off + 8 <= b.length) {
    const id = b.toString('ascii', off, off + 4);
    const size = b.readUInt32LE(off + 4);
    const body = off + 8;
    if (id === 'fmt ') {
      fmt = {
        format: b.readUInt16LE(body),
        channels: b.readUInt16LE(body + 2),
        rate: b.readUInt32LE(body + 4),
        bits: b.readUInt16LE(body + 14),
      };
      if (fmt.format === 0xfffe) fmt.format = b.readUInt16LE(body + 24); // WAVE_FORMAT_EXTENSIBLE
    } else if (id === 'data') {
      data = { start: body, size: Math.min(size, b.length - body) };
    }
    off = body + size + (size & 1);
  }
  if (!fmt || !data) throw new Error(`${file}: missing fmt or data chunk`);
  const { channels, bits, format } = fmt;
  const bytes = bits / 8;
  const frames = Math.floor(data.size / (bytes * channels));
  const out = new Float64Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) {
      const p = data.start + (i * channels + c) * bytes;
      let v;
      if (format === 3 && bits === 32) v = b.readFloatLE(p);
      else if (bits === 16) v = b.readInt16LE(p) / 32768;
      else if (bits === 24) v = b.readIntLE(p, 3) / 8388608;
      else if (bits === 32) v = b.readInt32LE(p) / 2147483648;
      else throw new Error(`${file}: unsupported ${bits}-bit format ${format}`);
      sum += v;
    }
    out[i] = sum / channels;
  }
  return { rate: fmt.rate, bits, channels, samples: out };
}

function writeWav16(file, rate, x) {
  const n = x.length;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0, 'ascii');
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVE', 8, 'ascii');
  b.write('fmt ', 12, 'ascii');
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); // PCM
  b.writeUInt16LE(1, 22); // mono
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36, 'ascii');
  b.writeUInt32LE(n * 2, 40);
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  for (let i = 0; i < n; i++) {
    const dither = (rnd() - rnd()) / 32768; // TPDF, ±1 LSB
    const v = Math.max(-32768, Math.min(32767, Math.round((x[i] + dither) * 32767)));
    b.writeInt16LE(v, 44 + i * 2);
  }
  fs.writeFileSync(file, b);
}

// ---------------------------------------------------------------- DSP
/** RBJ 2nd-order high-pass, Q = 0.707. */
function highpass(x, rate, hz) {
  const w = (2 * Math.PI * hz) / rate;
  const alpha = Math.sin(w) / (2 * Math.SQRT1_2);
  const cw = Math.cos(w);
  const a0 = 1 + alpha;
  const b0 = (1 + cw) / 2 / a0, b1 = -(1 + cw) / a0, b2 = (1 + cw) / 2 / a0;
  const a1 = (-2 * cw) / a0, a2 = (1 - alpha) / a0;
  const y = new Float64Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

/** Windowed-sinc (Blackman) resampler. Good enough for a 2:1 decimation of engine noise. */
function resample(x, from, to) {
  if (from === to) return x;
  const ratio = to / from;
  const cutoff = Math.min(1, ratio) * 0.45; // of the input rate, leaves a transition band below Nyquist
  const half = 64;
  const n = Math.floor(x.length * ratio);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / ratio;
    const c = Math.floor(t);
    let acc = 0;
    let norm = 0;
    for (let k = c - half + 1; k <= c + half; k++) {
      if (k < 0 || k >= x.length) continue;
      const d = t - k;
      const s = d === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * d) / (Math.PI * d);
      const wpos = (d + half) / (2 * half);
      const win = 0.42 - 0.5 * Math.cos(2 * Math.PI * wpos) + 0.08 * Math.cos(4 * Math.PI * wpos);
      acc += x[k] * s * win;
      norm += s * win;
    }
    y[i] = norm ? acc / norm : 0;
  }
  return y;
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let j = 0; j < len / 2; j++) {
        const wr = Math.cos(ang * j), wi = Math.sin(ang * j);
        const ar = re[i + j + len / 2], ai = im[i + j + len / 2];
        const vr = ar * wr - ai * wi, vi = ar * wi + ai * wr;
        re[i + j + len / 2] = re[i + j] - vr;
        im[i + j + len / 2] = im[i + j] - vi;
        re[i + j] += vr;
        im[i + j] += vi;
      }
    }
  }
}

/** Magnitude spectrum of the whole clip (Hann), zero-padded to a power of two. */
function spectrum(x, rate) {
  let n = 1;
  while (n < x.length * 2) n <<= 1;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < x.length; i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (x.length - 1)));
  fft(re, im);
  const mag = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) mag[i] = Math.hypot(re[i], im[i]);
  return { mag, hzPerBin: rate / n };
}

function peaks(spec, maxHz, count) {
  const { mag, hzPerBin } = spec;
  const out = [];
  const top = Math.min(mag.length - 1, Math.floor(maxHz / hzPerBin));
  for (let i = Math.ceil(10 / hzPerBin); i < top; i++) {
    if (mag[i] > mag[i - 1] && mag[i] >= mag[i + 1]) out.push({ hz: i * hzPerBin, m: mag[i] });
  }
  out.sort((a, b) => b.m - a.m);
  const max = out[0]?.m ?? 1;
  return out.slice(0, count).map((p) => ({ hz: +p.hz.toFixed(1), db: +(20 * Math.log10(p.m / max)).toFixed(1) }));
}

function ncc(x, a, b, w) {
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < w; i++) {
    sab += x[a + i] * x[b + i];
    saa += x[a + i] * x[a + i];
    sbb += x[b + i] * x[b + i];
  }
  return sab / Math.sqrt(saa * sbb + 1e-20);
}

/** Best (start, length): the XFADE window before `start` should match the one before `start + L`. */
function findLoop(x, rate, target) {
  const X = Math.round(XFADE * rate);
  const maxL = Math.min(Math.round(target * 1.15 * rate), x.length - 2 * X - 1);
  const minL = Math.round(Math.min(MIN_LOOP * rate, maxL * 0.8));
  let best = { score: -2, s: 0, L: 0 };
  const starts = [];
  for (let s = 2 * X; s + minL < x.length - X; s += Math.round(0.05 * rate)) starts.push(s);
  for (const s of starts) {
    for (let L = minL; L <= maxL && s + L <= x.length - 1; L++) {
      const sc = ncc(x, s - X, s + L - X, X);
      if (sc > best.score) best = { score: sc, s, L };
    }
  }
  return { ...best, X };
}

function makeLoop(x, { s, L, X }) {
  const y = new Float64Array(L);
  for (let i = 0; i < L; i++) y[i] = x[s + i];
  for (let j = 0; j < X; j++) {
    const f = 0.5 - 0.5 * Math.cos((Math.PI * (j + 0.5)) / X); // raised cosine 0 -> 1
    const i = L - X + j;
    y[i] = x[s + i] * (1 - f) + x[s - X + j] * f;
  }
  return y;
}

/** Seam step vs the typical sample-to-sample step: ~1 means no click. */
function seamReport(y) {
  const n = y.length;
  const diffs = [];
  for (let i = 1; i < n; i++) diffs.push(Math.abs(y[i] - y[i - 1]));
  diffs.sort((a, b) => a - b);
  const median = diffs[Math.floor(diffs.length / 2)];
  const p99 = diffs[Math.floor(diffs.length * 0.99)];
  const seam = Math.abs(y[0] - y[n - 1]);
  // Curvature (2nd difference) at the seam vs its 99.9th percentile over the whole loop: a click is
  // a spike far above anything else in the loop.
  const d2 = (i) => Math.abs(y[(i + 1) % n] - 2 * y[i % n] + y[(i - 1 + n) % n]);
  const all = [];
  for (let i = 0; i < n; i++) all.push(d2(i));
  all.sort((a, b) => a - b);
  const seamD2 = Math.max(d2(n - 2), d2(n - 1), d2(n), d2(n + 1));
  return { seamStep: seam, medianStep: median, p99Step: p99, ratioToMedian: seam / median, d2VsP999: seamD2 / all[Math.floor(n * 0.999)] };
}

// ---------------------------------------------------------------- main
const [mode, rawDir, outDir] = process.argv.slice(2);
if (!mode || !rawDir) {
  console.error('usage: prepare-engine-loops.mjs analyze|build <rawDir> [outDir]');
  process.exit(1);
}

// Freesound saves downloads as "<id>__<user>__<name>.wav" (lower case), so match on the ending.
const rawFiles = fs.readdirSync(rawDir);
const findRaw = (name) => {
  const hit = rawFiles.find((f) => f.toLowerCase().endsWith(name.toLowerCase()));
  if (!hit) throw new Error(`${name} not found in ${rawDir}`);
  return path.join(rawDir, hit);
};

const prepared = CLIPS.map((c) => {
  const w = readWav(findRaw(c.src));
  const hp = highpass(w.samples, w.rate, 25);
  const x = resample(hp, w.rate, OUT_RATE);
  return { ...c, info: `${w.rate} Hz ${w.bits}-bit ${w.channels}ch ${(w.samples.length / w.rate).toFixed(3)} s`, x };
});

if (mode === 'analyze') {
  for (const c of prepared) {
    console.log(`\n${c.src}  (${c.info})`);
    console.log('  peaks < 600 Hz:', JSON.stringify(peaks(spectrum(c.x, OUT_RATE), 600, 10)));
  }
} else if (mode === 'build') {
  fs.mkdirSync(outDir, { recursive: true });
  const loops = prepared.map((c) => {
    const lp = findLoop(c.x, OUT_RATE, c.target);
    return { ...c, lp, y: makeLoop(c.x, lp) };
  });
  let peak = 0;
  for (const l of loops) for (const v of l.y) peak = Math.max(peak, Math.abs(v));
  const gain = Math.pow(10, -1 / 20) / peak;
  for (const l of loops) {
    for (let i = 0; i < l.y.length; i++) l.y[i] *= gain;
    const file = path.join(outDir, l.out);
    writeWav16(file, OUT_RATE, l.y);
    const r = seamReport(l.y);
    console.log(
      `${l.out.padEnd(13)} from ${l.src.padEnd(15)} start ${(l.lp.s / OUT_RATE).toFixed(3)} s, ` +
        `loop ${(l.lp.L / OUT_RATE).toFixed(3)} s, seam match ${l.lp.score.toFixed(3)}, ` +
        `seam step ${r.ratioToMedian.toFixed(2)}× median (p99 ${(r.p99Step / r.medianStep).toFixed(1)}×), ` +
        `seam curvature ${r.d2VsP999.toFixed(2)}× p99.9, ` +
        `${fs.statSync(file).size} bytes`,
    );
  }
  console.log(`common gain ${(20 * Math.log10(gain)).toFixed(1)} dB`);
}
