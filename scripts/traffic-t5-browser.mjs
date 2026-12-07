// T5 muted headless Chromium check: review screenshots of civilian traffic on the elevation fixture
// (ramp, bridge over street traffic, jump) and a 20-race newRace leak check mixing tracks.
// No keyboard or pointer events are sent, so audio never starts; the URL also carries ?mute.
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const root = fileURLToPath(new URL('../', import.meta.url));
const output = new URL('../docs/screens/traffic-t5/', import.meta.url);
mkdirSync(output, { recursive: true });
const server = await createServer({ root, server: { port: 5175, strictPort: true, hmr: false }, logLevel: 'error' });
await server.listen();
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--remote-debugging-port=9325', `--user-data-dir=${root}node_modules/.cache/t5-chrome`,
  '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding', '--window-size=1440,900', 'about:blank'], { windowsHide: true, stdio: 'ignore' });
let ws;
try {
  let target;
  for (let i = 0; i < 100; i++) {
    try { target = await (await fetch('http://127.0.0.1:9325/json/new?about:blank', { method: 'PUT' })).json(); break; }
    catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  if (!target) throw new Error('Chrome debugging endpoint did not start');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
  let id = 0; const pending = new Map(), errors = [];
  ws.addEventListener('message', (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id) { const p = pending.get(msg.id); pending.delete(msg.id); msg.error ? p.reject(msg.error) : p.resolve(msg.result); }
    else if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails);
  });
  const call = (method, params = {}) => new Promise((resolve, reject) => { const n = ++id; pending.set(n, { resolve, reject }); ws.send(JSON.stringify({ id: n, method, params })); });
  await call('Runtime.enable'); await call('Page.enable');
  await call('Page.navigate', { url: 'http://localhost:5175/?track=elevation&traffic&autopilot&mute&seed=1234' });
  const evaluate = async (expression) => {
    const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  for (let i = 0; i < 150; i++) { if (await evaluate('!!window.urr?.traffic')) break; await new Promise((r) => setTimeout(r, 200)); }

  const setup = await evaluate(`(async()=>{
    const u=window.urr,g=u.game;cancelAnimationFrame(g.rafId);
    const {stepWorld}=await import('/src/game/stepSystems.ts');
    const {AUDIO}=await import('/src/audio/audioConfig.ts');
    window.t5Step=(n)=>{for(let i=0;i<n;i++)stepWorld(g.world,g.stepSystems,1/120);};
    // Frame systems with frame(dt, alpha, time), letting the chase camera settle behind the player.
    window.t5Render=(camBack=15,camUp=4.5,lookUp=2)=>{
      for(let i=0;i<90;i++)for(const s of g.frameSystems)s.frame?.(1/60,1,g.world.time+i/60);
      if(camBack){const p=u.player.phys,fx=Math.sin(p.heading),fz=Math.cos(p.heading);
        u.camera.position.set(p.x-fx*camBack,p.y+camUp,p.z-fz*camBack);u.camera.lookAt(p.x+fx*25,p.y+lookUp,p.z+fz*25);}
      g.frameSystems[g.frameSystems.length-1].frame?.(1/60,1,g.world.time+2);
    };
    window.t5Occ=(id)=>u.track.occurrences.find(o=>o.edgeId===id).startS;
    // Clear the population, freeze spawning, park the field and hand the player to nobody (stationary camera anchor).
    window.t5Stage=(playerS,playerLat)=>{
      const t=u.traffic;t.spawner.step=()=>0;
      for(const slot of t.pool.slots)if(slot.active)t.pool.retire(slot.id);
      t.stepTraffic(g.world);
      for(let i=0;i<u.cars.length;i++){const c=u.cars[i];c.phys.placeAt(60+i*14,i%2?4:-4);c.driver=null;g.world.race.cars.get(c).finishTime=null;}
      u.player.phys.placeAt(playerS,playerLat);
      g.world.race.phase='racing';
    };
    t5Step(520); // past the countdown
    const gl=u.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
    return {url:location.href,muted:AUDIO.muted,gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),
      networkTraffic:!!u.traffic?.network,lanes:u.traffic?.laneIds};
  })()`);
  console.log('Browser setup', JSON.stringify(setup));
  const screenshot = async (name, back, up, look) => {
    await evaluate(`t5Render(${back ?? 15},${up ?? 4.5},${look ?? 2})`);
    const r = await call('Page.captureScreenshot', { format: 'png' });
    writeFileSync(new URL(name, output), Buffer.from(r.data, 'base64'));
  };
  const snapshot = `u.traffic.pool.slots.filter(s=>s.active).map(s=>{const p=u.traffic.vehicles[s.id];return {edge:s.edgeId,lane:s.laneId,u:+s.u.toFixed(1),y:+p.y.toFixed(2),lateral:+p.proj.lateral.toFixed(2),grounded:p.grounded,launchProbe:p.launchProbe,wrecked:s.wrecked};})`;

  // 1. Civilians climbing the 7 % ramp in both lanes, player at the foot of the ramp.
  const ramp = await evaluate(`(()=>{const u=urr,t=u.traffic,r=t5Occ('ramp');t5Stage(r-12,0);
    t.activateAtLane('a',r+2,14,14);t.activateAtLane('b',r+14,14,14);t.activateAtLane('a',r+30,15,15);t.activateAtLane('b',r+46,15,15);
    t5Step(70);return ${snapshot};})()`);
  await screenshot('ramp.png', 9, 3, 3.5);

  // 2. From the street, looking north under the y = 8 bridge: street traffic passes beneath while
  //    bridge traffic crosses overhead at the same plan point.
  const crossing = await evaluate(`(()=>{const u=urr,t=u.traffic,b=t5Occ('bridge');t5Stage(212,0);
    t.activateAtLane('a',222,16,16);t.activateAtLane('b',230,16,16);
    t.activateAtLane('a',b+88,16,16);t.activateAtLane('b',b+82,16,16);t.activateAtLane('a',b+70,16,16);
    t5Step(60);
    const rows=${snapshot};const ids=t.pool.slots.filter(s=>s.active).map(s=>s.id);
    let minXZ=Infinity;for(const i of ids)for(const j of ids){if(i>=j)continue;const a=t.vehicles[i],c=t.vehicles[j];if(Math.abs(a.y-c.y)>4)minXZ=Math.min(minXZ,Math.hypot(a.x-c.x,a.z-c.z));}
    return {rows,minPlanDistanceAcrossLevels:+minXZ.toFixed(2),contacts:u.game.world.contacts.length};})()`);
  await screenshot('bridge-crossing.png', 10, 1.8, 6.5);
  await screenshot('bridge-crossing-high.png', 16, 14, 1);

  // 3. Civilians over the jump crest: a convoy holds the crest cap and stays grounded; one carried
  //    over too fast (32 m/s) flies on the launch probe and lands back in its lane.
  const jump = await evaluate(`(()=>{const u=urr,t=u.traffic,j=t5Occ('jump');t5Stage(j-2,0);
    t.activateAtLane('a',j+18,12,12);t.activateAtLane('a',j+4,12,12);const fast=t.activateAtLane('b',j+3,32,32);
    let flew=false,ticks=0;for(;ticks<240;ticks++){t5Step(1);if(!t.vehicles[fast].grounded){flew=true;break;}}
    t5Step(18);const inAir=${snapshot};
    return {flew,ticks,inAir};})()`);
  await screenshot('jump.png', 9, 3.2, 3);
  const landing = await evaluate(`(()=>{const u=urr,t=u.traffic;t5Step(360);return ${snapshot};})()`);

  // 4. Leak check: 20 races through window.urr.newRace, elevation with traffic mixed with other tracks.
  const leakRun = (traffic) => evaluate(`(async()=>{
    const seq=['elevation','legacy','elevation','junction','elevation','two-way','elevation','test','elevation','junction'];
    const rows=[];
    for(let i=0;i<20;i++){
      const trackId=seq[i%seq.length];
      urr.newRace({trackId,traffic:{enabled:${traffic}}});
      const g=urr.game;cancelAnimationFrame(g.rafId);
      const {stepWorld}=await import('/src/game/stepSystems.ts');
      for(let k=0;k<240;k++){stepWorld(g.world,g.stepSystems,1/120);if(k%2)for(const s of g.frameSystems)s.frame?.(1/60,1,g.world.time);}
      const info=urr.renderer.info;
      rows.push({race:i+1,trackId,traffic:!!urr.traffic,active:urr.traffic?.pool.activeCount??0,geometries:info.memory.geometries,textures:info.memory.textures,programs:info.programs?.length??-1});
    }
    return rows;})()`);
  const leakNoTraffic = await leakRun(false);
  const leak = await leakRun(true);
  // Flat = every track's counts are identical across the whole second cycle (races 11-20) and equal to
  // that track's last first-cycle value once each track has loaded at least once (app-lifetime caches
  // such as the city art build lazily on a track's first load).
  const flat = (rows) => {
    const byTrack = {};
    for (const r of rows) (byTrack[r.trackId] ??= []).push(r);
    return Object.values(byTrack).every((list) => {
      const second = list.filter((r) => r.race > 10);
      const key = (r) => `${r.geometries}/${r.textures}/${r.programs}`;
      return second.every((r) => key(r) === key(second[0]));
    }) && Math.max(...rows.filter((r) => r.race > 10).map((r) => r.textures + r.programs + r.geometries))
      === Math.max(...rows.filter((r) => r.race > 4 && r.race <= 10).map((r) => r.textures + r.programs + r.geometries));
  };
  const leakFlat = flat(leak);
  const report = { setup, ramp, crossing, jump, landing, leak, leakFlat, leakNoTraffic, leakNoTrafficFlat: flat(leakNoTraffic), errors };
  writeFileSync(new URL('browser-check.json', output), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ setup, crossing: { minPlanDistanceAcrossLevels: crossing.minPlanDistanceAcrossLevels, contacts: crossing.contacts }, flew: jump.flew, landing, leakFlat, leak, errors: errors.length }, null, 1));
  if (!setup.muted || !jump.flew || !leakFlat || errors.length) process.exitCode = 1;
} finally { ws?.close(); chrome.kill(); await server.close(); }
