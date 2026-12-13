// T4 acceptance measurements. Run alone on the reference machine, not alongside Vitest.
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { cpus, platform, release } from 'node:os';
const root = fileURLToPath(new URL('../', import.meta.url));
const caseArg=process.argv.find(a=>a.startsWith('--case='));
if(process.argv.includes('--cost')&&!caseArg) {
  const rows=[];
  for(const mode of ['steady','pileup','stream'])for(const track of ['legacy','two-way'])for(const count of [20,40,80]) {
    if(mode==='stream' && count!==20)continue;
    const key=`${mode}:${track}:${count}`;
    const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--cost',`--case=${key}`],{cwd:root,stdio:'inherit'});
    if(child.status!==0 && child.status!==1)throw new Error(`Benchmark cell failed: ${key}`);
    const cell=JSON.parse(readFileSync(new URL(`../node_modules/.cache/t4-${mode}-${track}-${count}.json`,import.meta.url)));
    rows.push(cell);
  }
  const passed=rows.every(c=>c.passed);
  const report={machine:rows[0].machine,cost:rows.flatMap(c=>c.cost),costMethod:rows[0].costMethod,passed};
  writeFileSync(new URL('../docs/screens/traffic-t4/timings.json',import.meta.url),JSON.stringify(report,null,2));
  process.exit(passed?0:1);
}
const server = await createServer({ root, configFile: false, logLevel: 'error', server: { middlewareMode: true, watch: null, hmr: false } });
try {
  const { initPhysics } = await server.ssrLoadModule('/src/physics/rapier.ts');
  await initPhysics();
  const { t4Rig, measureRace } = await server.ssrLoadModule('/test/t4Harness.ts');
  const { TRAFFIC } = await server.ssrLoadModule('/src/traffic/trafficConfig.ts');
  const { RACE } = await server.ssrLoadModule('/src/game/raceConfig.ts');
  RACE.laps = 100;
  const machine = { cpu: cpus()[0].model, os: `${platform()} ${release()}`, node: process.version };
  console.log(JSON.stringify(machine));
  const report = { machine };
  if (process.argv.includes('--profile')) {
    TRAFFIC.maxActive=20;TRAFFIC.laneMetresPerCar=1;TRAFFIC.windowAhead=TRAFFIC.windowBehind=2000;
    const r=t4Rig(1234,'two-way',true,false), t=r.world.traffic;
    for(let i=0;t.pool.activeCount<20;i++)t.activateAtLane(t.laneIds[i%t.laneIds.length],350+Math.floor(i/t.laneIds.length)*32,18);
    const names=['traffic','rivalAssistance','driving','physics','nitro','events','gears','race','dda'];
    const sums=Array(r.systems.length).fill(0), rows=Array.from({length:r.systems.length},()=>[]);
    for(let i=0;i<8400;i++) {
      for(let k=0;k<r.systems.length;k++){
        const start=performance.now();r.systems[k].step?.(1/120);const elapsed=performance.now()-start;
        if(i>=2400){sums[k]+=elapsed;rows[k].push(elapsed);}
      }
      r.world.time+=1/120;
    }
    report.profile=r.systems.map((_,k)=>{rows[k].sort((a,b)=>a-b);return {name:names[k] ?? `system${k}`,mean:sums[k]/6000,p95:rows[k][5699]};});console.log(report.profile);
    r.free();
  }
  if (process.argv.includes('--races')) {
    report.races = [];
    for (const track of ['two-way', 'legacy']) for (const seed of [1234, 42, 991122]) {
      const row = measureRace(seed, track); report.races.push(row); console.log(JSON.stringify(row));
    }
  }
  if (process.argv.includes('--cost')) {
    const percentile = a => { a.sort((x,y) => x-y); return { p50ms: a[Math.ceil(a.length*.5)-1], p95ms: a[Math.ceil(a.length*.95)-1] }; };
    report.cost = [];
    const warmup = 2400, steps = 5000;
    // Matched full population stress fixture, with recycling/spawning and all nine systems live.
    // The cap and density are frozen before setup. Seed missing slots around the entire loop
    // using legal lane centres; this measures 20/40/80 bodies, not a mostly-empty 80-slot pool.
    for (const mode of ['steady', 'pileup', 'stream']) for (const track of ['legacy', 'two-way']) for (const count of [20,40,80]) {
      if(mode==='stream' && count!==20)continue;
      if(caseArg && caseArg.slice(7)!==`${mode}:${track}:${count}`)continue;
      const samples = { off: [], on: [] }, population = [], awake = [];
      for (const on of [false,true,true,false]) {
        TRAFFIC.maxActive = count;
        TRAFFIC.laneMetresPerCar = mode==='stream' ? 65 : 1;
        TRAFFIC.windowAhead = mode==='stream' ? 350 : 2000;
        TRAFFIC.windowBehind = mode==='stream' ? 150 : 2000;
        const r = t4Rig(1234, track, on, false);
        const t = r.world.traffic;
        if (t && mode!=='stream') {
          for (let i = 0; i < count * 10 && t.pool.activeCount < count; i++) {
            const lane = t.laneIds[i % t.laneIds.length];
            const u = r.world.track.wrapS(350 + Math.floor(i / t.laneIds.length) * 32);
            if (!t.pool.slots.some(s => s.active && s.laneId === lane && Math.abs(s.u-u) < 20)) t.activateAtLane(lane, u, 18);
          }
        }
        const stagePileup = () => {
          const sec = {x:0,z:0,tx:0,tz:1};
          for(let k=0;k<r.world.cars.length;k++) {
            const p=r.world.cars[k].phys;
            const lat=k%2===0 ? 3.5 : -3.5;
            const u=300-Math.floor(k/2)*14;
            p.placeAt(u,lat);p.activateAt(p.x,0,p.z,p.heading,70);r.world.cars[k].driver.snapLane(lat,u);
          }
          if(!t)return;
          for(let k=0;k<t.capacity;k++) {
            const slot=t.pool.slots[k];if(!slot.active)continue;
            const u=r.world.track.wrapS(320+Math.floor(k/t.laneIds.length)*10);
            r.world.track.sampleAt(u,sec);
            const lane=sec.lanes.find(l=>l.id===slot.laneId);
            if(!lane)continue;
            const h=Math.atan2(sec.tx,sec.tz)+(slot.direction===-1?Math.PI:0);
            const p=t.vehicles[k];p.activateAt(sec.x-sec.tz*lane.centre,0,sec.z+sec.tx*lane.centre,h,slot.direction===-1?20:0);
            slot.u=u;slot.x=p.x;slot.y=0;slot.z=p.z;slot.heading=h;slot.speed=slot.direction===-1?20:0;
            slot.wrecked=false;slot.wreckSleeping=false;slot.wreckSleepTimer=0;slot.wreckTime=0;
          }
        };
        let activeSum = 0, awakeSum = 0;
        for (let i=0;i<warmup+steps;i++) {
          if(mode==='pileup' && i%240===0)stagePileup();
          const start = performance.now(); r.step(); const duration = performance.now()-start;
          if (i>=warmup) { samples[on?'on':'off'].push(duration);
            if (t) { activeSum += t.pool.activeCount; for (let j=0;j<t.capacity;j++) if(t.pool.slots[j].active && !t.vehicles[j].body.isSleeping()) awakeSum++; }
          }
        }
        if (on) { population.push(activeSum/steps); awake.push(awakeSum/steps); }
        r.free();
      }
      const off=percentile(samples.off), on=percentile(samples.on);
      const row={mode,track,count,off,on,addedP95ms:on.p95ms-off.p95ms,averageActive:population,averageAwake:awake};
      report.cost.push(row); console.log(JSON.stringify(row));
    }
    report.costMethod = {warmup,steps,order:'off/on/on/off',systems:9,freshProcessPerCell:true,description:'Full-loop population retained to measure exact body counts. Pileup restaged every 240 ticks outside timed region; all nine systems timed including contacts, events, braking and respawn checks.'};
    report.passed = report.cost.filter(r=>r.count===20).every(r=>r.on.p95ms<=1 && r.addedP95ms<=.5);
    if (!report.passed) process.exitCode=1;
  }
  mkdirSync(new URL('../docs/screens/traffic-t4/',import.meta.url),{recursive:true});
  const file = process.argv.includes('--cost') ? 'timings.json' : process.argv.includes('--profile') ? 'profile.json' : 'races.json';
  const destination=caseArg ? `../node_modules/.cache/t4-${caseArg.slice(7).replaceAll(':','-')}.json` : `../docs/screens/traffic-t4/${file}`;
  writeFileSync(new URL(destination,import.meta.url),JSON.stringify(report,null,2));
} finally { await server.close(); }
