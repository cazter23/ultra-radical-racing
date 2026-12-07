// Deterministic screenshots for picture checks (compare them with scripts/pixdiff.mjs).
//
//   node scripts/pixcheck.mjs --out <dir> [--root <checkout>] [--port 5192] [--mode gpu|igpu]
//                             [--tracks legacy,junction,elevation] [--shots grid,chase,resized] [--query gfx=high] [--hud]
//
// Every shot starts from urr.newRace() with the same seed, so two checkouts (or two presets) render the
// same frame. A throwaway first render after load is taken before the named shots (the first render
// after a page load can differ from later ones). The DOM HUD is hidden unless --hud is given.
//   grid    — on the starting grid during the countdown (still frame)
//   chase   — chase camera at speed, 6 s into the race
//   resized — as chase, but the window is resized to 1280x720 and back to 1920x1080 first
// Files: <dir>/<track>-<shot>.png. Prints a JSON map of short sha256 hashes.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { W, H, withGame } from './lib/gpu-harness.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const root = opt('root', fileURLToPath(new URL('../', import.meta.url)));
const port = Number(opt('port', '5192'));
const mode = opt('mode', 'gpu');
const tracks = opt('tracks', 'legacy,junction,elevation').split(',');
const shots = opt('shots', 'grid,chase,resized').split(',');
const query = opt('query', '');
const outDir = opt('out', null);
const hud = args.includes('--hud');
if (!outDir) throw new Error('--out <dir> is required');
mkdirSync(outDir, { recursive: true });

const STEPS = { grid: 60, chase: 720, resized: 720 };
for (const s of shots) if (!(s in STEPS)) throw new Error(`unknown shot ${s}; known: ${Object.keys(STEPS).join(', ')}`);

const result = await withGame({ root, port, mode }, async ({ call, evaluate, open, gpuInfo, setViewport, errors }) => {
  const nextFrame = () => evaluate('new Promise(r => requestAnimationFrame(() => r(true)))');
  const resizeTo = async (w, h) => {
    await setViewport(w, h);
    await evaluate(`(async () => { for (let k = 0; k < 20 && (innerWidth !== ${w} || innerHeight !== ${h}); k++) await new Promise(r => setTimeout(r, 25));
      window.dispatchEvent(new Event('resize')); return [innerWidth, innerHeight]; })()`);
  };
  const render = async (shot) => {
    await evaluate(`(() => { H.fresh(); H.step(${STEPS[shot]}); return true; })()`);
    if (shot === 'resized') { await resizeTo(1280, 720); await nextFrame(); await resizeTo(W, H); }
    await evaluate(`(async () => {
      ${hud ? '' : `for (const el of document.body.children) if (el.tagName !== 'CANVAS') el.style.visibility = 'hidden';`}
      for (let k = 0; k < 30; k++) H.frame();
      return true; })()`);
    await nextFrame();
    const r = await call('Page.captureScreenshot', { format: 'png' });
    return Buffer.from(r.data, 'base64');
  };
  const out = { mode, root, query, errors, tracks: {} };
  for (const t of tracks) {
    await open(`track=${t}${query ? '&' + query : ''}`);
    out.gpu ??= await gpuInfo();
    await render('chase'); // throwaway warm-up render
    out.tracks[t] = {};
    for (const s of shots) {
      const png = await render(s);
      writeFileSync(join(outDir, `${t}-${s}.png`), png);
      out.tracks[t][s] = createHash('sha256').update(png).digest('hex').slice(0, 16);
      console.error(t, s, out.tracks[t][s]);
    }
  }
  return out;
});
console.log(JSON.stringify(result, null, 1));
