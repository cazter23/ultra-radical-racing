// GPU frame-time profiler: render-system GPU time (EXT_disjoint_timer_query_webgl2) over N frames of a
// muted autopilot race at 1920x1080, DPR 1, in headless Chrome on the iGPU (default) or the default GPU.
//
//   node scripts/gpu-profile.mjs [--root <checkout>] [--port 5191] [--mode igpu|gpu] [--tracks legacy,junction,elevation]
//                                [--variants base] [--frames 300] [--query gfx=low] [--out result.json]
//
// --root   checkout to serve and measure (default: this one), so a main checkout can be timed the same way.
// --query  extra URL flags, e.g. gfx=low or gfx=high (main ignores ?gfx=, it has no presets).
// Per variant: urr.newRace() with the same seed (same autopilot drive), 3 s of steps, the variant applied,
// 10 warm-up frames, then N timed frames with 2 fixed steps each. 'passes' times each composer pass.
// Run one profile at a time: parallel headless Chrome runs skew each other.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { withGame } from './lib/gpu-harness.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const root = opt('root', fileURLToPath(new URL('../', import.meta.url)));
const port = Number(opt('port', '5191'));
const mode = opt('mode', 'igpu');
const tracks = opt('tracks', 'c1-shinkai-bay').split(',');
const variants = opt('variants', 'base').split(',');
const FRAMES = Number(opt('frames', '300'));
const query = opt('query', '');
const outFile = opt('out', null);

// Setup snippets run in the page after the fresh race. `fx` = the game's post-fx, H.postfx = postfx.ts.
const VARIANTS = {
  base: ``,
  passes: `passes = true;`,
  noBloom: `fx.bloom.enabled = false;`,
  gfxLow: `H.postfx.setGfxPreset('low');`, // live switch (branch only)
  gfxHigh: `H.postfx.setGfxPreset('high');`,
};
for (const v of variants) if (!(v in VARIANTS)) throw new Error(`unknown variant ${v}; known: ${Object.keys(VARIANTS).join(', ')}`);

const runVariant = (name) => `(async () => {
  H.fresh();
  const g = urr.game, fx = g.fx, renderer = urr.renderer;
  let passes = false;
  ${VARIANTS[name]}
  H.step(360);
  const gl = renderer.getContext();
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!ext) throw new Error('EXT_disjoint_timer_query_webgl2 unavailable');
  const renderSys = g.frameSystems[g.frameSystems.length - 1];
  const med = a => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
  const p95 = a => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(b.length * 0.95))]; };
  const labels = passes ? fx.composer.passes.map((p, i) => i + ':' + p.constructor.name) : ['frame'];
  const samples = labels.map(() => []);
  const pending = [];
  const poll = () => {
    for (let i = pending.length - 1; i >= 0; i--) {
      const [q, k] = pending[i];
      if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) {
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) samples[k].push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(q); pending.splice(i, 1);
      }
    }
  };
  const timed = (k, fn) => { const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); fn(); gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push([q, k]); };
  if (passes) fx.composer.passes.forEach((p, k) => { const r = p.render.bind(p); p.render = (...a) => timed(k, () => r(...a)); });
  // Warm-up: compile programs and allocate targets outside the timed window.
  for (let f = 0; f < 10; f++) { H.frame(); await new Promise(r => requestAnimationFrame(() => r())); }
  let calls = 0, tris = 0;
  renderer.info.autoReset = false;
  for (let f = 0; f < ${FRAMES}; f++) {
    H.step(2);
    for (const s of g.frameSystems) if (s !== renderSys) s.frame?.(1 / 60, 1, g.world.time);
    renderer.info.reset();
    if (passes) renderSys.frame(1 / 60, 1, g.world.time);
    else timed(0, () => renderSys.frame(1 / 60, 1, g.world.time));
    calls += renderer.info.render.calls; tris += renderer.info.render.triangles;
    await new Promise(r => requestAnimationFrame(() => r()));
    poll();
  }
  renderer.info.autoReset = true;
  for (let k = 0; k < 60 && pending.length; k++) { await new Promise(r => setTimeout(r, 16)); poll(); }
  const rt = fx.composer.renderTarget1;
  const out = { variant: '${name}', gfxPreset: H.RENDER.gfxPreset ?? '(none)', calls: Math.round(calls / ${FRAMES}), tris: Math.round(tris / ${FRAMES}),
    buf: [renderer.domElement.width, renderer.domElement.height], composer: [rt.width, rt.height, rt.samples] };
  labels.forEach((l, k) => { const s = samples[k]; out[l] = s.length ? { n: s.length, med: +med(s).toFixed(2), p95: +p95(s).toFixed(2) } : null; });
  return out;
})()`;

const out = await withGame({ root, port, mode }, async ({ evaluate, open, gpuInfo, errors }) => {
  const result = { mode, root, query, errors, tracks: {} };
  for (const t of tracks) {
    await open(`track=${t}${query ? '&' + query : ''}`);
    result.gpu ??= await gpuInfo();
    result.tracks[t] = [];
    for (const v of variants) {
      const r = await evaluate(runVariant(v));
      result.tracks[t].push(r);
      console.error(t, JSON.stringify(r));
    }
  }
  return result;
});
const json = JSON.stringify(out, null, 1);
if (outFile) writeFileSync(outFile, json);
console.log(json);
