// Per-channel pixel diff of two PNG screenshots (or every same-named PNG in two folders).
//
//   node scripts/pixdiff.mjs <a.png|dirA> <b.png|dirB> [--tol 1]
//
// Prints, per pair: max per-channel difference (0-255), how many pixels differ at all, how many differ
// by more than --tol, and PASS/FAIL (FAIL when any channel differs by more than --tol). Exit code 1 on FAIL.
// Self-contained 8-bit PNG decoder (RGB / RGBA, non-interlaced), which is what Chrome screenshots are.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { inflateSync } from 'node:zlib';

function decodePng(file) {
  const buf = readFileSync(file);
  let off = 8, w = 0, h = 0, colorType = 0, depth = 0, interlace = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off), type = buf.toString('ascii', off + 4, off + 8), data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; colorType = data[9]; interlace = data[12]; }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  const bpp = { 2: 3, 6: 4 }[colorType];
  if (depth !== 8 || !bpp || interlace) throw new Error(`${file}: unsupported PNG (depth ${depth}, colour type ${colorType}, interlace ${interlace})`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * bpp, px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, row = y * stride, up = row - stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[row + x - bpp] : 0, b = y ? px[up + x] : 0, c = x >= bpp && y ? px[up + x - bpp] : 0;
      let pred = 0;
      if (f === 1) pred = a;
      else if (f === 2) pred = b;
      else if (f === 3) pred = (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[row + x] = (raw[src + x] + pred) & 255;
    }
  }
  return { w, h, bpp, px };
}

function diff(fa, fb, tol) {
  const a = decodePng(fa), b = decodePng(fb);
  if (a.w !== b.w || a.h !== b.h) return { size: `${a.w}x${a.h} vs ${b.w}x${b.h}`, pass: false };
  let max = 0, changed = 0, over = 0;
  for (let i = 0, n = a.w * a.h; i < n; i++) {
    let m = 0;
    for (let ch = 0; ch < 3; ch++) m = Math.max(m, Math.abs(a.px[i * a.bpp + ch] - b.px[i * b.bpp + ch]));
    if (m > 0) changed++;
    if (m > tol) over++;
    if (m > max) max = m;
  }
  return { maxDiff: max, changedPx: changed, overTolPx: over, pass: over === 0 };
}

const args = process.argv.slice(2);
const ti = args.indexOf('--tol');
const tol = ti >= 0 ? Number(args[ti + 1]) : 1;
const [A, B] = args.filter((x, i) => !x.startsWith('--') && (ti < 0 || i !== ti + 1));
const pairs = statSync(A).isDirectory()
  ? readdirSync(A).filter((f) => f.endsWith('.png')).map((f) => [join(A, f), join(B, f)])
  : [[A, B]];
let ok = true;
for (const [fa, fb] of pairs) {
  const r = diff(fa, fb, tol);
  ok &&= r.pass;
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${basename(fa)}  ${JSON.stringify(r)}`);
}
process.exit(ok ? 0 : 1);
