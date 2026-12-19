// Validator and plan generator for City Circuit 3 ("Minato Freight & Interchange", `c3-minato-interchange`).
// Imports MINATO_INTERCHANGE_TRACK from src/track/minatoInterchangeDef.ts through Vite's SSR loader, compiles
// NetworkRoute + routeValidator, verifies closure, 3-tier clearances, crests, jump ballistics, and splits,
// and writes docs/tracks/city-circuit-3/plan.svg.
//
// Usage: node scripts/plan-course-3.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT_SVG = resolve(ROOT, 'docs/tracks/city-circuit-3/plan.svg');

const failures = [];
function check(ok, message) {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${message}`);
  if (!ok) failures.push(message);
}

async function main() {
  const vite = await createServer({ root: ROOT, logLevel: 'error', server: { middlewareMode: true } });
  try {
    const { NetworkRoute } = await vite.ssrLoadModule('/src/track/NetworkRoute.ts');
    const { MINATO_INTERCHANGE_TRACK } = await vite.ssrLoadModule('/src/track/minatoInterchangeDef.ts');
    const { gridSlot } = await vite.ssrLoadModule('/src/game/grid.ts');
    const { CAR_HALF_WIDTH } = await vite.ssrLoadModule('/src/car/carBody.ts');
    const { AI } = await vite.ssrLoadModule('/src/ai/aiConfig.ts');
    const { DEFAULT_CAR, CARS } = await vite.ssrLoadModule('/src/car/cars.ts');
    const { CAR } = await vite.ssrLoadModule('/src/car/carConfig.ts');
    const { createSection } = await vite.ssrLoadModule('/src/track/route.ts');
    const { getTrackDef } = await vite.ssrLoadModule('/src/tracks/registry.ts');

    const def = MINATO_INTERCHANGE_TRACK;
    const route = new NetworkRoute(def);
    const v = route.validation;
    const sec = createSection();

    console.log('=== MINATO FREIGHT & INTERCHANGE (c3-minato-interchange) ===');
    console.log(`Lap length:   ${route.length.toFixed(2)} m over ${route.occurrences.length} race edges (${def.edges.length} physical edges)`);
    console.log(`Start line:   s = ${route.startS} m`);
    console.log(`Crests:       ${JSON.stringify(v.crests.map(c => ({ edge: c.edgeId, R: c.radius, launch: +c.launchSpeed.toFixed(2), jump: c.flaggedJump })))}`);
    console.log(`Warnings:     ${v.warnings.length ? v.warnings.join(' | ') : 'none'}`);

    // Compute elevation range, sharp corner count, L/R turn balance, and narrow-road share on canonical route.
    let minY = Infinity, maxY = -Infinity;
    let leftTurnDeg = 0, rightTurnDeg = 0;
    let narrowDist = 0;
    const sharpArcs = [];
    const routeEdgeSet = new Set(def.route.map(r => r.edgeId));
    for (const r of def.route) {
      const e = def.edges.find(ed => ed.id === r.edgeId);
      for (const seg of e.plan) {
        if (seg.kind === 'arc') {
          const deg = (seg.sweep * 180) / Math.PI;
          if (deg > 0) rightTurnDeg += deg;
          else leftTurnDeg += -deg;
          if (seg.radius <= 85 && e.id !== 'jSplitFlyover' && e.id !== 'portFlyover' && e.id !== 'jRejoinFlyover') {
            sharpArcs.push({ edge: e.id, R: seg.radius, deg: +deg.toFixed(1) });
          }
        }
      }
    }
    const step = 2;
    for (let s = 0; s < route.length; s += step) {
      route.sampleAt(s, sec);
      minY = Math.min(minY, sec.position.y);
      maxY = Math.max(maxY, sec.position.y);
      const w = sec.leftWidth + sec.rightWidth;
      if (w <= 12.5 + 1e-6) narrowDist += step;
    }
    const leftPct = (100 * leftTurnDeg) / (leftTurnDeg + rightTurnDeg);
    const rightPct = (100 * rightTurnDeg) / (leftTurnDeg + rightTurnDeg);
    const narrowPct = (100 * narrowDist) / route.length;

    // Check 3-tier vertical stack (0 / +9 / +18 m) at the Central Interchange Hub.
    const s0Edge = route.edgeById('s0CustomsStraight');
    const s2aEdge = route.edgeById('s2aInterchangeMid');
    const s2bEdge = route.edgeById('s2bHelicalClimb');
    const hubX = s2aEdge.px[s2aEdge.sampleCount - 1];
    const hubZ = s2aEdge.pz[s2aEdge.sampleCount - 1];
    const s2aHubY = s2aEdge.py[s2aEdge.sampleCount - 1];
    const s2bHubY = s2bEdge.py[s2bEdge.sampleCount - 1];
    const s2bHubDist = Math.hypot(s2bEdge.px[s2bEdge.sampleCount - 1] - hubX, s2bEdge.pz[s2bEdge.sampleCount - 1] - hubZ);
    const s0HubY = 0;
    const s0CoversHub = hubZ >= s0Edge.pz[s0Edge.sampleCount - 1] && hubZ <= s0Edge.pz[0] && Math.abs(hubX) < 1e-3;

    console.log(`Elevation:    ${minY.toFixed(2)} m -> ${maxY.toFixed(2)} m (3-tier hub at (${hubX.toFixed(2)}, ${hubZ.toFixed(2)}): y = ${s0HubY} / ${s2aHubY.toFixed(2)} / ${s2bHubY.toFixed(2)} m)`);
    console.log(`Turns:        L=${leftTurnDeg.toFixed(1)}° (${leftPct.toFixed(1)}%) / R=${rightTurnDeg.toFixed(1)}° (${rightPct.toFixed(1)}%), ${sharpArcs.length} sharp corners (R <= 85 m)`);
    console.log(`Narrow road:  ${narrowPct.toFixed(1)}% of lap at <= 12.5 m width`);
    console.log(`Sharp list:   ${sharpArcs.map(a => `${a.edge}:R${a.R}(${a.deg}°)`).join(', ')}`);

    console.log('\n=== CHECKS ===');
    const reg = getTrackDef('c3-minato-interchange');
    check(reg.build().length === route.length, `registry builds the same route (${reg.name}, ${reg.defaultLaps} laps, ${reg.defaultLook}/${reg.biome})`);
    check(route.length >= 2860 && route.length <= 2940, `lap length ${route.length.toFixed(1)} m in 2860–2940 m`);
    check(v.maxSeamGap <= 0.001, `max seam gap ${(v.maxSeamGap * 1000).toFixed(4)} mm <= 1 mm`);
    check(v.maxSeamVerticalStep <= 0.001, `max seam vertical step ${(v.maxSeamVerticalStep * 1000).toFixed(4)} mm <= 1 mm`);
    check(v.minSurfaceClearance >= 8.8, `min deck surface clearance ${v.minSurfaceClearance.toFixed(3)} m >= 8.8 m`);
    check(v.minHeadroom >= 7.8, `min deck headroom ${v.minHeadroom.toFixed(3)} m >= 7.8 m`);
    check(s0CoversHub && s2bHubDist < 0.01 && Math.abs(s2aHubY - 9) < 0.01 && Math.abs(s2bHubY - 18) < 0.01,
      `3-tier vertical stack at (${hubX.toFixed(1)}, ${hubZ.toFixed(1)}): 0 / ${s2aHubY.toFixed(2)} / ${s2bHubY.toFixed(2)} m (offset ${s2bHubDist.toFixed(4)} m)`);
    check(v.warnings.length === 0, 'no validator warnings');
    check(def.guessedGantries === false, 'guessedGantries is false (no leaked Shinkai copy)');
    check(sharpArcs.length >= 7 && sharpArcs.length <= 10, `sharp corner count ${sharpArcs.length} in 7–10 (target 8)`);
    check(leftPct >= 45 && leftPct <= 55, `L/R turn balance ${leftPct.toFixed(1)}% L / ${rightPct.toFixed(1)}% R within 45/55–55/45`);
    check(narrowPct >= 20 && narrowPct <= 38, `narrow <=12.5 m share ${narrowPct.toFixed(1)}%`);

    // Verify all profiles bank = 0 and all lanes direction = 1 with persistent fwd1/fwd2.
    for (const [name, p] of Object.entries(def.profiles)) {
      check(p.bank === 0, `profile "${name}" bank = 0`);
      check(p.lanes.every(l => l.direction === 1), `profile "${name}" all lanes direction = 1`);
      check(p.lanes.some(l => l.id === 'fwd1') && p.lanes.some(l => l.id === 'fwd2'), `profile "${name}" has fwd1 & fwd2`);
    }

    for (const j of route.junctions) {
      check(j.internalViaEdgeIds.length === 2,
        `${j.id}: both fork via edges inside patch (${j.internalViaEdgeIds.join(', ')})`);
    }
    check(route.legalSplits.length === 1, `compiled 1 legalSplit (${route.legalSplits.map(s => s.id).join(', ')})`);
    const split = route.legalSplits[0];
    console.log(`Legal split "${split.id}": main (portFlyover)=${split.mainLength.toFixed(2)} m vs branch (portRailYard)=${split.branchLength.toFixed(2)} m (delta ${(split.branchLength - split.mainLength).toFixed(2)} m)`);
    const railEdge = route.edgeById('portRailYard');
    let railMinY = Infinity;
    for (let i = 0; i < railEdge.sampleCount; i++) railMinY = Math.min(railMinY, railEdge.py[i]);
    check(railMinY <= 5.5, `portRailYard plunges to y = ${railMinY.toFixed(2)} m (<= 5.5 m) before climbing back to +9 m`);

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

    // Crests: only s5QuayJump launches; all non-jump crests stay above > 103 m/s (fastest nitro speed).
    const nitro = Math.max(...Object.values(CARS).map(c => c.stats.maxSpeed * c.stats.speedMult), 103);
    for (const c of v.crests) {
      if (c.flaggedJump) check(c.edgeId === 's5QuayJump', `flagged jump crest on ${c.edgeId} (R = ${c.radius} m)`);
      else check(c.launchSpeed > nitro, `unflagged crest ${c.edgeId} launch ${c.launchSpeed.toFixed(1)} m/s > ${nitro.toFixed(1)} m/s`);
    }

    // Jump ballistics into S6a Terminal Hairpin (R = 34 m).
    console.log('\n=== S5 CONTAINER QUAY JUMP BALLISTICS (g = 16 m/s^2, S6a R = 34 m -> v_corner ~ 37.8 m/s) ===');
    const jumpEdge = route.edgeById('s5QuayJump');
    const s6aEdge = route.edgeById('s6aTerminalHairpin');
    const s6StraightLead = s6aEdge.definition.plan[0].kind === 'line'
      ? Math.hypot(s6aEdge.definition.plan[0].to[0] - s6aEdge.definition.plan[0].from[0], s6aEdge.definition.plan[0].to[1] - s6aEdge.definition.plan[0].from[1])
      : 0;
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
    const cornerV = Math.sqrt(AI.lateralGrip * 34);
    const defaultNitro = DEFAULT_CAR.stats.maxSpeed * DEFAULT_CAR.stats.speedMult;
    const stockMax = DEFAULT_CAR.stats.maxSpeed;
    for (const speed of [45, 60, stockMax, 80, defaultNitro, nitro]) {
      let land = null;
      for (let step = 1; step <= 480 && !land; step++) {
        const t = step / 120;
        const d = crestD + speed * t;
        const y = y0 + g0 * speed * t - 0.5 * CAR.gravity * t * t;
        jumpEdge.evalVerticalAtPlan(Math.min(jumpEdge.planLength, d), ev);
        if (y <= ev.y && step > 5) land = { t, d };
      }
      const remainingOnEdge = jumpEdge.planLength - land.d;
      const runoutToCorner = remainingOnEdge + s6StraightLead;
      const brakeNeed = Math.max(0, (speed * speed - cornerV * cornerV) / (2 * brake));
      console.log(`  v = ${speed.toFixed(1).padStart(5)} m/s: air ${land.t.toFixed(2)} s, lands d = ${land.d.toFixed(1)} m, runout ${runoutToCorner.toFixed(1)} m (${remainingOnEdge.toFixed(1)} on S5 + ${s6StraightLead.toFixed(0)} lead, brake need ~${brakeNeed.toFixed(1)} m)`);
      if (speed === stockMax) {
        check(land.t >= 1.1, `stock S5 jump air ${land.t.toFixed(2)} s >= 1.1 s`);
        check(runoutToCorner >= 95, `stock S5 jump runout ${runoutToCorner.toFixed(1)} m >= 95 m`);
      }
      if (speed === defaultNitro) {
        check(runoutToCorner >= 95, `boosted default S5 jump runout ${runoutToCorner.toFixed(1)} m >= 95 m`);
      }
      check(land.t < 3 && remainingOnEdge > 20 && runoutToCorner > brakeNeed * 0.95,
        `jump at ${speed.toFixed(1)} m/s lands inside s5QuayJump with S6a braking margin`);
    }

    console.log('\n=== OCCURRENCES ===');
    for (const occ of route.occurrences) {
      console.log(`  C${String(occ.occurrence).padEnd(2)} ${occ.edgeId.padEnd(20)} s = [${occ.startS.toFixed(1).padStart(7)}, ${occ.endS.toFixed(1).padStart(7)}]  ${occ.length.toFixed(2).padStart(7)} m`);
    }

    const svg = buildSvg(route, def, split, { hubX, hubZ, leftPct, rightPct, sharpCount: sharpArcs.length });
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

function buildSvg(route, def, split, meta) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount; i++) {
      minX = Math.min(minX, e.px[i]);
      maxX = Math.max(maxX, e.px[i]);
      minZ = Math.min(minZ, e.pz[i]);
      maxZ = Math.max(maxZ, e.pz[i]);
    }
  }
  for (const lm of def.landmarks ?? []) {
    minX = Math.min(minX, lm.x);
    maxX = Math.max(maxX, lm.x);
    minZ = Math.min(minZ, lm.z);
    maxZ = Math.max(maxZ, lm.z);
  }
  minX -= 60; maxX += 60; minZ -= 60; maxZ += 60;
  const targetSpan = 960;
  const scale = targetSpan / Math.max(maxX - minX, maxZ - minZ);
  const padL = 36, padT = 68;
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

  // Draw edges sorted by mean elevation so higher tiers paint cleanly over lower tiers!
  const branchSet = new Set(split.branchEdgeIds);
  const mainSplitSet = new Set(split.mainEdgeIds);
  const sortedEdges = [...route.compiledEdges].sort((a, b) => {
    const ya = a.py[Math.floor(a.sampleCount / 2)];
    const yb = b.py[Math.floor(b.sampleCount / 2)];
    return ya - yb;
  });

  const edgePolys = sortedEdges.map(e => {
    const midY = e.py[Math.floor(e.sampleCount / 2)];
    const fill = branchSet.has(e.id)
      ? '#10b981'
      : mainSplitSet.has(e.id)
        ? '#f59e0b'
        : e.jumps.length
          ? '#e11d48'
          : midY >= 14
            ? '#6366f1'
            : midY >= 5
              ? '#0284c7'
              : '#334155';
    return `<polygon points="${edgeRibbon(e)}" fill="${fill}" fill-opacity="0.88" stroke="#0f172a" stroke-width="1"/>`;
  }).join('\n');

  const juncPolys = route.junctions.map(j =>
    `<polygon points="${pts(j.boundary.map(b => [b.x, b.z]))}" fill="#64748b" stroke="#0f172a" stroke-width="1"/>
     <circle cx="${sx(j.cx)}" cy="${sy(j.cz)}" r="9" fill="#d1fae5" stroke="#059669" stroke-width="2"/>
     <text x="${(Number(sx(j.cx)) + 13).toFixed(1)}" y="${(Number(sy(j.cz)) + 4).toFixed(1)}" font-size="10" font-weight="700" fill="#065f46">${j.id} (y=+${j.y}m)</text>`
  ).join('\n');

  const lmSvgs = (def.landmarks ?? []).map(lm =>
    `<circle cx="${sx(lm.x)}" cy="${sy(lm.z)}" r="8" fill="#38bdf8" stroke="#0284c7" stroke-width="2"/>
     <text x="${(Number(sx(lm.x)) + 12).toFixed(1)}" y="${(Number(sy(lm.z)) + 4).toFixed(1)}" font-size="10" font-weight="700" fill="#0369a1">Port Control Tower (75m)</text>`
  ).join('\n');

  const hubSvg = `<circle cx="${sx(meta.hubX)}" cy="${sy(meta.hubZ)}" r="10" fill="none" stroke="#facc15" stroke-width="2.5" stroke-dasharray="4 2"/>
    <text x="${(Number(sx(meta.hubX)) + 14).toFixed(1)}" y="${(Number(sy(meta.hubZ)) - 8).toFixed(1)}" font-size="10" font-weight="800" fill="#b45309">3-TIER HUB (0 / +9 / +18m)</text>`;

  const sec = { x: 0, z: 0, tx: 0, tz: 1 };
  route.sampleAt(route.startS, sec);

  const legendX = padL + mapW + 24;
  const legend = `
    <g font-size="11" fill="#334155">
      <text x="${legendX}" y="${padT + 14}" font-size="13" font-weight="800" fill="#0f172a">Legend &amp; Elevations</text>
      <rect x="${legendX}" y="${padT + 26}" width="14" height="10" fill="#334155"/><text x="${legendX + 20}" y="${padT + 35}">Ground Apron (y = 0 m)</text>
      <rect x="${legendX}" y="${padT + 44}" width="14" height="10" fill="#0284c7"/><text x="${legendX + 20}" y="${padT + 53}">Mid-Deck Collector (y = +9 m)</text>
      <rect x="${legendX}" y="${padT + 62}" width="14" height="10" fill="#6366f1"/><text x="${legendX + 20}" y="${padT + 71}">Upper Flyover (y = +18 m)</text>
      <rect x="${legendX}" y="${padT + 80}" width="14" height="10" fill="#f59e0b"/><text x="${legendX + 20}" y="${padT + 89}">Split Main: portFlyover (11 m)</text>
      <rect x="${legendX}" y="${padT + 98}" width="14" height="10" fill="#10b981"/><text x="${legendX + 20}" y="${padT + 107}">Split Branch: portRailYard (14 m)</text>
      <rect x="${legendX}" y="${padT + 116}" width="14" height="10" fill="#e11d48"/><text x="${legendX + 20}" y="${padT + 125}">S5 Container Quay Jump</text>
      <text x="${legendX}" y="${padT + 152}" font-weight="700" fill="#0f172a">Metrics</text>
      <text x="${legendX}" y="${padT + 170}">Main Lap: ${route.length.toFixed(1)} m</text>
      <text x="${legendX}" y="${padT + 186}">portFlyover: ${split.mainLength.toFixed(1)} m</text>
      <text x="${legendX}" y="${padT + 202}">portRailYard: ${split.branchLength.toFixed(1)} m</text>
      <text x="${legendX}" y="${padT + 218}">Split Delta: +${(split.branchLength - split.mainLength).toFixed(1)} m</text>
      <text x="${legendX}" y="${padT + 234}">Turns: ${meta.leftPct.toFixed(1)}% L / ${meta.rightPct.toFixed(1)}% R</text>
      <text x="${legendX}" y="${padT + 250}">Sharp (R &lt;= 85 m): ${meta.sharpCount}</text>
      <text x="${legendX}" y="${padT + 266}">Min Headroom: ${route.validation.minHeadroom.toFixed(2)} m</text>
    </g>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="background:#f8fafc;font-family:system-ui,sans-serif">
  <text x="${padL}" y="30" font-size="20" font-weight="800" fill="#0f172a">Minato Freight &amp; Interchange (c3-minato-interchange) — Greybox Plan</text>
  <text x="${padL}" y="50" font-size="12" fill="#475569">Main lap: ${route.length.toFixed(1)} m · Split (${split.id}): flyover ${split.mainLength.toFixed(1)} m vs railYard ${split.branchLength.toFixed(1)} m · 3-tier 0 / +9 / +18 m (min headroom ${route.validation.minHeadroom.toFixed(2)} m)</text>
  ${edgePolys}
  ${juncPolys}
  ${hubSvg}
  ${lmSvgs}
  <circle cx="${sx(sec.x)}" cy="${sy(sec.z)}" r="7" fill="#facc15" stroke="#0f172a" stroke-width="2"/>
  <text x="${(Number(sx(sec.x)) + 11).toFixed(1)}" y="${(Number(sy(sec.z)) + 4).toFixed(1)}" font-size="10" font-weight="800" fill="#0f172a">START s=${route.startS}</text>
  ${legend}
</svg>`;
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
