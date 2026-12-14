// Validator and plan generator for City Circuit 2 ("Kurogane Ridge & Viaduct", `c2-kurogane-ridge`).
// Imports KUROGANE_RIDGE_TRACK from src/track/kuroganeRidgeDef.ts through Vite's SSR loader, compiles
// NetworkRoute + routeValidator, verifies geometry/crests/ballistics/splits, and writes plan.svg.
//
// Usage: node scripts/plan-course-2.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT_SVG = resolve(ROOT, 'docs/tracks/city-circuit-2/plan.svg');

const failures = [];
function check(ok, message) {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${message}`);
  if (!ok) failures.push(message);
}

async function main() {
  const vite = await createServer({ root: ROOT, logLevel: 'error', server: { middlewareMode: true } });
  try {
    const { NetworkRoute } = await vite.ssrLoadModule('/src/track/NetworkRoute.ts');
    const { KUROGANE_RIDGE_TRACK } = await vite.ssrLoadModule('/src/track/kuroganeRidgeDef.ts');
    const { gridSlot } = await vite.ssrLoadModule('/src/game/grid.ts');
    const { CAR_HALF_WIDTH } = await vite.ssrLoadModule('/src/car/carBody.ts');
    const { AI } = await vite.ssrLoadModule('/src/ai/aiConfig.ts');
    const { DEFAULT_CAR, CARS } = await vite.ssrLoadModule('/src/car/cars.ts');
    const { CAR } = await vite.ssrLoadModule('/src/car/carConfig.ts');
    const { createSection } = await vite.ssrLoadModule('/src/track/route.ts');
    const { getTrackDef } = await vite.ssrLoadModule('/src/tracks/registry.ts');
    const { NetworkLaneMap } = await vite.ssrLoadModule('/src/traffic/networkLanes.ts');

    const def = KUROGANE_RIDGE_TRACK;
    const route = new NetworkRoute(def);
    const v = route.validation;
    const sec = createSection();

    console.log('=== KUROGANE RIDGE & VIADUCT (c2-kurogane-ridge) ===');
    console.log(`Lap length:   ${route.length.toFixed(2)} m over ${route.occurrences.length} race edges (${def.edges.length} physical edges)`);
    console.log(`Start line:   s = ${route.startS} m`);
    console.log(`Crests:       ${JSON.stringify(v.crests.map(c => ({ edge: c.edgeId, R: c.radius, launch: +c.launchSpeed.toFixed(2), jump: c.flaggedJump })))}`);
    console.log(`Warnings:     ${v.warnings.length ? v.warnings.join(' | ') : 'none'}`);

    console.log('\n=== CHECKS ===');
    const reg = getTrackDef('c2-kurogane-ridge');
    check(reg.build().length === route.length, `registry builds the same route (${reg.name}, ${reg.defaultLaps} laps, traffic ${reg.traffic.allowed ? 'on' : 'off'})`);
    check(route.length >= 2780 && route.length <= 2860, `lap length ${route.length.toFixed(1)} m in 2780–2860 m`);
    check(v.maxSeamGap <= 0.001, `max seam gap ${(v.maxSeamGap * 1000).toFixed(4)} mm <= 1 mm`);
    check(v.maxSeamVerticalStep <= 0.001, `max seam vertical step ${(v.maxSeamVerticalStep * 1000).toFixed(4)} mm <= 1 mm`);
    check(v.minSurfaceClearance >= 5, `min deck surface clearance ${v.minSurfaceClearance.toFixed(3)} m >= 5 m`);
    check(v.minHeadroom >= 3, `min deck headroom ${v.minHeadroom.toFixed(3)} m >= 3 m`);
    check(v.warnings.length === 0, 'no validator warnings');

    for (const j of route.junctions) {
      check(j.internalViaEdgeIds.length === 2,
        `${j.id}: both fork via edges inside patch (${j.internalViaEdgeIds.join(', ')})`);
    }
    check(route.legalSplits.length === 1, `compiled 1 legalSplit (${route.legalSplits.map(s => s.id).join(', ')})`);
    const split = route.legalSplits[0];
    console.log(`Legal split "${split.id}": main=${split.mainLength.toFixed(2)} m vs branch=${split.branchLength.toFixed(2)} m (delta ${(split.branchLength - split.mainLength).toFixed(2)} m)`);

    // Traffic lane chain integrity around the canonical loop.
    const lanes = new NetworkLaneMap(route);
    check(lanes.chainIds.length === 2 && lanes.chainIds.includes('fwd1') && lanes.chainIds.includes('fwd2'),
      `traffic lane chains carry both forward lanes (${lanes.chainIds.join(', ')})`);

    // Starting grid straightness & barrier clearance.
    let minClear = Infinity;
    let maxCurv = 0;
    for (let k = 0; k < 6; k++) {
      const slot = gridSlot(k, 6, route.startS);
      const s = route.wrapS(slot.s);
      route.sampleAt(s, sec);
      const clear = (slot.lane > 0 ? sec.rightBarrier.offset - slot.lane : slot.lane - sec.leftBarrier.offset) - CAR_HALF_WIDTH;
      minClear = Math.min(minClear, clear);
      for (let d = -80; d <= 190; d += 2) maxCurv = Math.max(maxCurv, Math.abs(route.curvatureAt(s + d)));
    }
    check(minClear >= AI.wallMargin - 0.5, `grid: min barrier clearance ${minClear.toFixed(2)} m`);
    check(maxCurv === 0, `grid: straight across [-80, +190] m around startS (max curvature ${maxCurv})`);

    // Crests: only bridgeJump launches; all non-jump crests stay above fastest nitro speed.
    const nitro = Math.max(...Object.values(CARS).map(c => c.stats.maxSpeed * c.stats.speedMult));
    for (const c of v.crests) {
      if (c.flaggedJump) check(c.edgeId === 's5BridgeJump', `flagged jump crest on ${c.edgeId} (R = ${c.radius} m)`);
      else check(c.launchSpeed > nitro, `unflagged crest ${c.edgeId} launch ${c.launchSpeed.toFixed(1)} m/s > fastest nitro ${nitro.toFixed(1)} m/s`);
    }

    // Jump ballistics into S5b (R = 32 m).
    console.log('\n=== BRIDGE JUMP BALLISTICS (g = 16 m/s^2, S5b R = 32 m -> v_corner ~ 36.7 m/s) ===');
    const jumpEdge = route.edgeById('s5BridgeJump');
    const jv = jumpEdge.definition.vertical;
    let crestD = 0;
    for (const seg of jv.segments) {
      if (seg.kind === 'curve' && seg.toGrade < seg.fromGrade) break;
      crestD += seg.kind === 'grade' ? seg.length : seg.radius * Math.abs(seg.toGrade - seg.fromGrade);
    }
    const ev = { y: 0, grade: 0, verticalCurvature: 0 };
    jumpEdge.evalVerticalAtPlan(crestD, ev);
    const y0 = ev.y;
    const g0 = ev.grade;
    const brake = DEFAULT_CAR.stats.brake;
    const cornerV = Math.sqrt(AI.lateralGrip * 32);
    for (const speed of [25, 45, 60, 80, DEFAULT_CAR.stats.maxSpeed * DEFAULT_CAR.stats.speedMult, nitro]) {
      let land = null;
      for (let step = 1; step <= 480 && !land; step++) {
        const t = step / 120;
        const d = crestD + speed * t;
        const y = y0 + g0 * speed * t - 0.5 * CAR.gravity * t * t;
        jumpEdge.evalVerticalAtPlan(Math.min(jumpEdge.planLength, d), ev);
        if (y <= ev.y && step > 5) land = { t, d };
      }
      const remaining = jumpEdge.planLength - land.d;
      const brakeNeed = Math.max(0, (speed * speed - cornerV * cornerV) / (2 * brake));
      console.log(`  v = ${speed.toFixed(1).padStart(5)} m/s: air ${land.t.toFixed(2)} s, lands d = ${land.d.toFixed(1)} m, runout ${remaining.toFixed(1)} m (brake need ~${brakeNeed.toFixed(1)} m)`);
      check(land.t < 3 && remaining > brakeNeed * 0.9, `jump at ${speed.toFixed(1)} m/s lands inside s5BridgeJump with S5b braking gamble`);
    }

    console.log('\n=== OCCURRENCES ===');
    for (const occ of route.occurrences) {
      console.log(`  C${String(occ.occurrence).padEnd(2)} ${occ.edgeId.padEnd(16)} s = [${occ.startS.toFixed(1).padStart(7)}, ${occ.endS.toFixed(1).padStart(7)}]  ${occ.length.toFixed(2).padStart(7)} m`);
    }

    const svg = buildSvg(route, def, split);
    mkdirSync(dirname(OUT_SVG), { recursive: true });
    writeFileSync(OUT_SVG, svg, 'utf8');
    console.log(`\nWrote ${OUT_SVG} (${svg.length} bytes)`);
  } finally {
    await vite.close();
  }
  if (failures.length) {
    console.error(`\n${failures.length} check(s) failed:\n- ${failures.join('\n- ')}`);
    process.exit(1);
  }
  console.log('\nAll checks passed.');
}

function buildSvg(route, def, split) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount; i++) {
      minX = Math.min(minX, e.px[i]);
      maxX = Math.max(maxX, e.px[i]);
      minZ = Math.min(minZ, e.pz[i]);
      maxZ = Math.max(maxZ, e.pz[i]);
    }
  }
  minX -= 60; maxX += 60; minZ -= 60; maxZ += 60;
  const targetSpan = 960;
  const scale = targetSpan / Math.max(maxX - minX, maxZ - minZ);
  const padL = 36, padT = 64;
  const mapW = Math.ceil((maxX - minX) * scale);
  const mapH = Math.ceil((maxZ - minZ) * scale);
  const W = padL + mapW + 300;
  const H = padT + mapH + 36;
  const sx = x => (padL + (x - minX) * scale).toFixed(1);
  const sy = z => (padT + (z - minZ) * scale).toFixed(1);
  const pts = list => list.map(([x, z]) => `${sx(x)},${sy(z)}`).join(' ');

  function edgeRibbon(e) {
    const left = [], right = [];
    for (let i = 0; i < e.sampleCount; i++) {
      if (i !== e.sampleCount - 1 && i % 2) continue;
      const rx = -e.planTz[i], rz = e.planTx[i];
      left.push([e.px[i] + rx * e.leftRibbonOffsets[i], e.pz[i] + rz * e.leftRibbonOffsets[i]]);
      right.push([e.px[i] + rx * e.rightRibbonOffsets[i], e.pz[i] + rz * e.rightRibbonOffsets[i]]);
    }
    return pts([...left, ...right.reverse()]);
  }

  const branchSet = new Set(split.branchEdgeIds);
  const edgePolys = route.compiledEdges.map(e => {
    const fill = branchSet.has(e.id) ? '#10b981' : e.jumps.length ? '#e11d48' : '#334155';
    return `<polygon points="${edgeRibbon(e)}" fill="${fill}" fill-opacity="${branchSet.has(e.id) ? '0.6' : '0.92'}" stroke="#0f172a" stroke-width="1"/>`;
  }).join('\n');

  const juncPolys = route.junctions.map(j =>
    `<polygon points="${pts(j.boundary.map(b => [b.x, b.z]))}" fill="#64748b" stroke="#0f172a" stroke-width="1"/>
     <circle cx="${sx(j.cx)}" cy="${sy(j.cz)}" r="9" fill="#d1fae5" stroke="#059669" stroke-width="2"/>
     <text x="${(Number(sx(j.cx)) + 13).toFixed(1)}" y="${(Number(sy(j.cz)) + 4).toFixed(1)}" font-size="10" font-weight="700" fill="#065f46">${j.id}</text>`
  ).join('\n');

  const lmSvgs = (def.landmarks ?? []).map(lm =>
    `<circle cx="${sx(lm.x)}" cy="${sy(lm.z)}" r="8" fill="#38bdf8" stroke="#0284c7" stroke-width="2"/>
     <text x="${(Number(sx(lm.x)) + 12).toFixed(1)}" y="${(Number(sy(lm.z)) + 4).toFixed(1)}" font-size="10" font-weight="700" fill="#0369a1">Observatory Spire</text>`
  ).join('\n');

  const sec = { x: 0, z: 0, tx: 0, tz: 1 };
  route.sampleAt(route.startS, sec);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="background:#f8fafc;font-family:system-ui,sans-serif">
  <text x="${padL}" y="30" font-size="20" font-weight="800" fill="#0f172a">Kurogane Ridge &amp; Viaduct (c2-kurogane-ridge) — Greybox Plan</text>
  <text x="${padL}" y="48" font-size="12" fill="#475569">Main lap: ${route.length.toFixed(1)} m · Split branch (${split.id}): main ${split.mainLength.toFixed(1)} m vs branch ${split.branchLength.toFixed(1)} m · Elevation 0–16 m</text>
  ${edgePolys}
  ${juncPolys}
  ${lmSvgs}
  <circle cx="${sx(sec.x)}" cy="${sy(sec.z)}" r="7" fill="#facc15" stroke="#0f172a" stroke-width="2"/>
  <text x="${(Number(sx(sec.x)) + 11).toFixed(1)}" y="${(Number(sy(sec.z)) + 4).toFixed(1)}" font-size="10" font-weight="800" fill="#0f172a">START s=${route.startS}</text>
</svg>`;
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
