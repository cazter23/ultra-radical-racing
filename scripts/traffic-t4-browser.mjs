// Muted headless Chromium check and review screenshots; no keyboard/pointer events.
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const root = fileURLToPath(new URL('../',import.meta.url));
const output = new URL('../docs/screens/traffic-t4/',import.meta.url);
mkdirSync(output,{recursive:true});
const server = await createServer({root,server:{port:5174,strictPort:true,hmr:false},logLevel:'error'});
await server.listen();
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[
  '--headless=new','--remote-debugging-port=9324',`--user-data-dir=${root}node_modules/.cache/t4-chrome`,
  '--no-first-run','--no-default-browser-check','--disable-background-timer-throttling',
  '--disable-renderer-backgrounding','--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
let ws;
try {
  let target;
  for(let i=0;i<100;i++) {
    try { target=await (await fetch('http://127.0.0.1:9324/json/new?about:blank',{method:'PUT'})).json();break; }
    catch { await new Promise(r=>setTimeout(r,100)); }
  }
  if(!target) throw new Error('Chrome debugging endpoint did not start');
  ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
  let id=0;const pending=new Map(),errors=[];
  ws.addEventListener('message',e=>{const msg=JSON.parse(e.data);if(msg.id){const p=pending.get(msg.id);pending.delete(msg.id);msg.error?p.reject(msg.error):p.resolve(msg.result);}else if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails);});
  const call=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}));});
  await call('Runtime.enable');await call('Page.enable');
  await call('Page.navigate',{url:'http://localhost:5174/?track=two-way&traffic&autopilot&mute&seed=1234'});
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
  for(let i=0;i<150;i++){if(await evaluate('!!window.urr?.traffic'))break;await new Promise(r=>setTimeout(r,200));}
  const setup=await evaluate(`(async()=>{
    const u=window.urr,g=u.game;cancelAnimationFrame(g.rafId);
    const {stepWorld}=await import('/src/game/stepSystems.ts');
    const {AUDIO}=await import('/src/audio/audioConfig.ts');
    const {AIDriver}=await import('/src/ai/AIDriver.ts');
    window.t4Driver=(c,lane,skill)=>{c.driver=new AIDriver(u.track,lane,skill,0,1234);};
    window.t4Step=(n)=>{for(let i=0;i<n;i++)stepWorld(g.world,g.stepSystems,1/120);};
    window.t4Render=()=>{
      for(let i=0;i<120;i++)for(const s of g.frameSystems)s.frame?.(1/60,1,g.world.time+i/60);
      // Staging can teleport the camera through an exact 180-degree reversal. Use the
      // normal chase framing at the staged pose instead of interpolating that teleport.
      const p=u.player.phys,fx=Math.sin(p.heading),fz=Math.cos(p.heading);
      u.camera.position.set(p.x-fx*15,4.5,p.z-fz*15);u.camera.lookAt(p.x+fx*12,1,p.z+fz*12);
      g.frameSystems[g.frameSystems.length-1].frame?.(1/60,1,g.world.time+2);
    };
    t4Step(400);
    window.t4Stage=()=>{
      const t=u.traffic;
      t.spawner.step=()=>0;
      for(const slot of t.pool.slots)if(slot.active)t.pool.retire(slot.id);
      t.stepTraffic(g.world);
      for(let i=0;i<u.cars.length;i++){u.cars[i].phys.placeAt(100+i*12,9);u.cars[i].driver?.snapLane(9,100+i*12);u.cars[i].driver=null;g.world.race.cars.get(u.cars[i]).finishTime=null;}
      g.world.race.phase='racing';
    };
    const gl=u.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
    return {url:location.href,muted:AUDIO.muted,gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)};
  })()`);
  console.log('Browser setup',JSON.stringify(setup));
  const screenshot=async name=>{await evaluate('t4Render()');const r=await call('Page.captureScreenshot',{format:'png'});writeFileSync(new URL(name,output),Buffer.from(r.data,'base64'));};
  // Clear deterministic scene; normal lane-following opponents visible facing the player.
  const wide=await evaluate(`(()=>{t4Stage();const u=urr,t=u.traffic,p=u.player.phys;
    p.placeAt(350,3.5);t4Driver(u.player,3.5,1);u.player.driver.snapLane(3.5,350);
    t.activateAtLane('reverse',375,20);t.activateAtLane('reverse',405,18);t.activateAtLane('forward',390,16);
    for(let i=0;i<12;i++){t.stepTraffic(u.game.world);t.driveCivilians(1/120);t.stepPhysics(u.game.world,1/120);}
    return t.pool.slots.filter(s=>s.active).map(s=>({lane:s.laneId,direction:s.direction,u:s.u,heading:s.heading}));})()`);
  await screenshot('wide-oncoming.png');
  // Place a rival behind a civilian on the two-lane street, then run the real driver until passing.
  const pass=await evaluate(`(()=>{t4Stage();const u=urr,t=u.traffic,r=u.cars.find(c=>c.role==='rival');
    t4Driver(r,3.5,.94);r.phys.placeAt(1180,3.5);r.phys.activateAt(r.phys.x,0,r.phys.z,r.phys.heading,25);r.driver.snapLane(3.5,1180);
    u.player.phys.placeAt(1080,3.5);
    const id=t.activateAtLane('forward',1205,10,10);
    let found=false,ticks=0;for(;ticks<1800;ticks++){t4Step(1);if(r.phys.proj.lateral<-.2 && r.phys.s>t.pool.slots[id].u-7 && r.phys.s<t.pool.slots[id].u+6){found=true;break;}}
    u.player.phys.placeAt(r.phys.s-12,3.5);
    return {found,ticks,rivalS:r.phys.s,rivalLateral:r.phys.proj.lateral,civilianS:t.pool.slots[id].u};})()`);
  await screenshot('rival-opposing-pass.png');
  const wreck=await evaluate(`(()=>{t4Stage();const u=urr,t=u.traffic,p=u.player.phys;
    p.placeAt(350,-3.5);p.activateAt(p.x,0,p.z,p.heading,70);
    const id=t.activateAtLane('reverse',353.5,20,20);t.stepPhysics(u.game.world,1/120);
    const result={wrecked:t.pool.slots[id].wrecked,racerSpeed:p.vx*p.proj.tx+p.vz*p.proj.tz,racerY:p.y,civilianY:t.vehicles[id].y,contacts:u.game.world.contacts.length};
    for(let i=0;i<24;i++){p.drive({throttle:0,brake:0,steer:0,nitro:false,handbrake:false},1/120);t.driveCivilians(1/120);t.stepPhysics(u.game.world,1/120);}
    return result;})()`);
  await screenshot('head-on-wreck.png');
  const report={setup,wide,pass,wreck,errors};
  writeFileSync(new URL('browser-check.json',output),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
  if(!setup.muted||!pass.found||!wreck.wrecked||errors.length)process.exitCode=1;
}finally{ws?.close();chrome.kill();await server.close();}
