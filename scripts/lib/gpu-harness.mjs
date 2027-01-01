// Shared headless-Chrome harness for the GPU tools (gpu-profile.mjs, pixcheck.mjs).
// Serves <root> with that checkout's own Vite, opens a muted autopilot race, and drives it over CDP.
// No key or pointer events are ever sent, so audio never starts (the URL also carries ?mute).
// mode 'igpu' forces the Intel UHD 770 through its adapter LUID (from chrome://gpu on the reference
// PC; change IGPU_LUID on another machine); mode 'gpu' uses Chrome's default (high-performance) adapter.
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const IGPU_LUID = process.env.URR_IGPU_LUID ?? '0,73834';
export const W = 1920;
export const H = 1080;

/** Mulberry32 Math.random replacement, reseeded before every newRace so each run drives the same race. */
const RESEED = `(() => { let a = 0x9e3779b9; window.__reseed = () => { a = 0x9e3779b9; }; Math.random = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })();`;

export async function withGame({ root, port, mode = 'igpu' }, body) {
  const dbg = port + 4000;
  const { createServer } = await import(pathToFileURL(join(root, 'node_modules/vite/dist/node/index.js')).href);
  const server = await createServer({ root, server: { port, strictPort: true, hmr: false }, logLevel: 'error', clearScreen: false });
  await server.listen();
  const isWin = process.platform === 'win32';
  const profile = join(process.env.TEMP ?? process.env.TMPDIR ?? tmpdir(), `urr-chrome-${port}-${mode}`);
  rmSync(profile, { recursive: true, force: true });
  const flags = [
    '--headless=new', `--remote-debugging-port=${dbg}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', `--window-size=${W},${H}`,
    '--force-device-scale-factor=1', '--mute-audio', '--autoplay-policy=user-gesture-required',
    '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl-draft-extensions', '--enable-privileged-webgl-extensions',
  ];
  if (isWin) {
    flags.push('--use-angle=d3d11');
    if (mode === 'igpu') flags.push(`--use-adapter-luid=${IGPU_LUID}`);
  } else {
    flags.push('--use-gl=angle', '--use-angle=vulkan', '--enable-features=Vulkan', '--disable-vulkan-surface');
  }
  const chromeBin = process.env.CHROME_BIN ?? (isWin ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome');
  const chrome = spawn(chromeBin, [...flags, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let ws;
  const errors = [];
  try {
    let target;
    for (let i = 0; i < 100 && !target; i++) {
      try { target = await (await fetch(`http://127.0.0.1:${dbg}/json/new?about:blank`, { method: 'PUT' })).json(); }
      catch { await new Promise((r) => setTimeout(r, 150)); }
    }
    if (!target) throw new Error('Chrome debugging endpoint did not start');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
    let id = 0;
    const pending = new Map();
    const logs = [];
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
      else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      else if (m.method === 'Runtime.consoleAPICalled') {
        const text = m.params.args.map((a) => a.value ?? a.description).join(' ');
        if (m.params.type === 'error') errors.push(text); else logs.push(text);
      }
    });
    const call = (method, params = {}) => new Promise((resolve, reject) => { const n = ++id; pending.set(n, { resolve, reject }); ws.send(JSON.stringify({ id: n, method, params })); });
    await call('Runtime.enable');
    await call('Page.enable');
    const setViewport = (w, h) => call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await setViewport(W, H);
    await call('Page.addScriptToEvaluateOnNewDocument', { source: RESEED });
    const evaluate = async (expression) => {
      const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 1500));
      return r.result.value;
    };
    /** Opens `?<query>&autopilot&mute&seed=1234` and installs window.H (stop the loop, step physics by hand). */
    const open = async (query) => {
      await call('Page.navigate', { url: `http://localhost:${port}/?${query}&autopilot&mute&seed=1234` });
      for (let i = 0; i < 200; i++) { if (await evaluate('!!window.urr?.game')) break; await new Promise((r) => setTimeout(r, 150)); }
      await evaluate(`(async () => {
        const res = performance.getEntriesByType('resource').map(e => e.name);
        const find = (p) => res.find(n => n.includes(p)) ?? p;
        const { stepWorld } = await import(find('/src/game/stepSystems.ts'));
        const { RENDER } = await import(find('/src/render/renderConfig.ts'));
        const postfx = await import(find('/src/render/postfx.ts'));
        window.H = {
          stepWorld, RENDER, RENDER0: { ...RENDER }, postfx,
          stop() { const g = urr.game; if (g.rafId !== null) cancelAnimationFrame(g.rafId); g.rafId = null; },
          step(n) { const g = urr.game; for (let i = 0; i < n; i++) stepWorld(g.world, g.stepSystems, 1 / 120); },
          frame() { const g = urr.game; for (const s of g.frameSystems) s.frame?.(1 / 60, 1, g.world.time); },
          /** Fresh race with the same seed and the RENDER values the page loaded with. */
          fresh() { Object.assign(H.RENDER, H.RENDER0); __reseed(); urr.newRace(); H.stop(); },
        };
        H.stop();
        return true;
      })()`);
    };
    const gpuInfo = () => evaluate(`(() => { const gl = urr.renderer.getContext(); const e = gl.getExtension('WEBGL_debug_renderer_info');
      return { renderer: e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), timer: !!gl.getExtension('EXT_disjoint_timer_query_webgl2'),
        dpr: devicePixelRatio, gfxPreset: H.RENDER.gfxPreset ?? '(none)', canvas: [urr.renderer.domElement.width, urr.renderer.domElement.height] }; })()`);
    return await body({ call, evaluate, open, gpuInfo, setViewport, errors, logs });
  } finally {
    ws?.close();
    chrome.kill();
    await server.close();
  }
}
