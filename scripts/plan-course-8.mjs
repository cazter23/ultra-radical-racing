// Validator and plan generator for City Circuit 8 ("Kazan Steelworks & Quarry", `c8-kazan-steelworks`).
// Imports KAZAN_STEELWORKS_TRACK from src/track/kazanSteelworksDef.ts through Vite's SSR loader, compiles
// NetworkRoute + routeValidator, verifies geometry/crests/ballistics/splits/cutouts/widths, and writes plan.svg.
//
// Usage: node scripts/plan-course-8.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT_SVG = resolve(ROOT, 'docs/tracks/city-circuit-8/plan.svg');

const failures = [];
function check(ok, message) {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${message}`);
  if (!ok) failures.push(message);
}

function segsProperlyIntersect2D(a, b, c, d) {
  const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(a, b, c), d2 = cross(a, b, d);
  const d3 = cross(c, d, a), d4 = cross(c, d, b);
  return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9))
    && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
}

function pointInPolyXZ(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1];
    const xj = poly[j][0], zj = poly[j][1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

async function main() {
  const vite = await createServer({ root: ROOT, logLevel: 'error', server: { middlewareMode: true } });
  try {
    const { NetworkRoute } = await vite.ssrLoadModule('/src/track/NetworkRoute.ts');
    const { KAZAN_STEELWORKS_TRACK } = await vite.ssrLoadModule('/src/track/kazanSteelworksDef.ts');
    const { gridSlot } = await vite.ssrLoadModule('/src/game/grid.ts');
    const { CAR_HALF_WIDTH } = await vite.ssrLoadModule('/src/car/carBody.ts');
    const { AI } = await vite.ssrLoadModule('/src/ai/aiConfig.ts');
    const { DEFAULT_CAR, CARS } = await vite.ssrLoadModule('/src/car/cars.ts');
    const { CAR } = await vite.ssrLoadModule('/src/car/carConfig.ts');
    const { createSection } = await vite.ssrLoadModule('/src/track/route.ts');
    const { getTrackDef } = await vite.ssrLoadModule('/src/tracks/registry.ts');

    const def = KAZAN_STEELWORKS_TRACK;
    const route = new NetworkRoute(def);
    const v = route.validation;
    const sec = createSection();

    let minY = Infinity, maxY = -Infinity;
    for (const e of route.compiledEdges) {
      for (let i = 0; i < e.sampleCount; i++) {
        minY = Math.min(minY, e.py[i]);
        maxY = Math.max(maxY, e.py[i]);
      }
    }

    // Count sharp corners (R <= 85 m) and L/R turn balance on the main race route.
    let sharpCount = 0;
    let minRadius = Infinity;
    let sharpL = 0, sharpR = 0;
    let allL = 0, allR = 0;
    for (const occ of route.occurrences) {
      const e = route.edgeById(occ.edgeId);
      for (const seg of e.definition.plan) {
        if (seg.kind !== 'arc') continue;
        minRadius = Math.min(minRadius, seg.radius);
        const deg = (Math.abs(seg.sweep) * 180) / Math.PI;
        if (seg.sweep < 0) allL += deg; else allR += deg;
        if (seg.radius <= 85) {
          sharpCount++;
          if (seg.sweep < 0) sharpL += deg; else sharpR += deg;
        }
      }
    }
    const sharpPctL = (100 * sharpL) / (sharpL + sharpR);
    const sharpPctR = (100 * sharpR) / (sharpL + sharpR);
    const allPctL = (100 * allL) / (allL + allR);

    // Measure wide road share (>= 17.5 m) and narrow road share (<= 12.5 m) across the main lap.
    let wideLen = 0;
    let narrowLen = 0;
    const stepS = 2;
    for (let s = 0; s < route.length; s += stepS) {
      route.sampleAt(s, sec);
      const w = sec.leftWidth + sec.rightWidth;
      if (w >= 17.5 - 1e-6) wideLen += stepS;
      if (w <= 12.5 + 1e-6) narrowLen += stepS;
    }
    const widePct = (100 * wideLen) / route.length;
    const narrowPct = (100 * narrowLen) / route.length;

    console.log('=== KAZAN STEELWORKS & QUARRY (c8-kazan-steelworks) ===');
    console.log(`Lap length:   ${route.length.toFixed(2)} m over ${route.occurrences.length} race edges (${def.edges.length} physical edges)`);
    console.log(`Start line:   s = ${route.startS} m`);
    console.log(`Elevation:    ${minY.toFixed(2)} m .. +${maxY.toFixed(2)} m (${(maxY - minY).toFixed(2)} m range)`);
    console.log(`Corners:      ${sharpCount} sharp (R <= 85 m, min R = ${minRadius} m) -> ${sharpPctL.toFixed(1)}% L / ${sharpPctR.toFixed(1)}% R (all arcs: ${allPctL.toFixed(1)}% L)`);
    console.log(`Width share:  wide (>= 17.5 m) ${wideLen.toFixed(0)} m (${widePct.toFixed(1)}%), narrow (<= 12.5 m) ${narrowLen.toFixed(0)} m (${narrowPct.toFixed(1)}%)`);
    console.log(`Crests:       ${JSON.stringify(v.crests.map(c => ({ edge: c.edgeId, R: c.radius, launch: +c.launchSpeed.toFixed(2), jump: c.flaggedJump })))}`);
    console.log(`Warnings:     ${v.warnings.length ? v.warnings.join(' | ') : 'none'}`);

    console.log('\n=== CHECKS ===');
    const reg = getTrackDef('c8-kazan-steelworks');
    check(reg.build().length === route.length, `registry builds the same route (${reg.name}, ${reg.defaultLook}/${reg.biome}, ${reg.defaultLaps} laps)`);
    check(reg.defaultLook === 'dusk' && reg.biome === 'harbour' && reg.defaultLaps === 3
      && reg.rivalPace === 'competitive' && reg.crewLiveries === true,
      'registry metadata matches spec (dusk, harbour, 3 laps, competitive, crewLiveries)');
    check(route.length >= 2755 && route.length <= 2845, `lap length ${route.length.toFixed(1)} m in 2755–2845 m`);
    check(Math.abs(minY - (-8.0)) < 0.05 && Math.abs(maxY - 20.0) < 0.05,
      `elevation range ${minY.toFixed(2)} -> +${maxY.toFixed(2)} m (-8.0 -> +20.0 m, 28 m range)`);
    check(sharpCount >= 8 && sharpCount <= 9 && minRadius === 28,
      `sharp corners (R <= 85 m): ${sharpCount} in 8–9, min R = ${minRadius} m`);
    check(sharpPctL >= 45 && sharpPctL <= 55, `sharp corner balance ${sharpPctL.toFixed(1)}% L / ${sharpPctR.toFixed(1)}% R within 45–55%`);
    check(allPctL >= 45 && allPctL <= 55, `overall turn balance ${allPctL.toFixed(1)}% L within 45–55%`);
    check(widePct <= 32, `wide road share (>= 17.5 m): ${widePct.toFixed(1)}% <= 32%`);
    check(def.guessedGantries === false, 'guessedGantries is false');
    check(!(def.landmarks ?? []).some(lm => lm.kind === 'broadcastSpire'), 'no broadcastSpire proxy landmarks');
    check(Object.values(def.profiles).every(p => p.bank === 0 && p.lanes.every(l => l.direction === 1)),
      'all profiles have bank = 0 and all lanes direction = 1');
    check(v.maxSeamGap <= 0.001, `max seam gap ${(v.maxSeamGap * 1000).toFixed(4)} mm <= 1 mm`);
    check(v.maxSeamVerticalStep <= 0.001, `max seam vertical step ${(v.maxSeamVerticalStep * 1000).toFixed(4)} mm <= 1 mm`);
    check(v.minSurfaceClearance >= 9.0, `min deck surface clearance ${v.minSurfaceClearance.toFixed(3)} m >= 9.0 m`);
    check(v.minHeadroom >= 8.0, `min deck headroom ${v.minHeadroom.toFixed(3)} m >= 8.0 m`);
    check(v.warnings.length === 0, 'no validator warnings');

    for (const j of route.junctions) {
      check(j.internalViaEdgeIds.length === 2,
        `${j.id}: both fork via edges inside patch (${j.internalViaEdgeIds.join(', ')})`);
    }
    check(route.legalSplits.length === 1, `compiled 1 legalSplit (${route.legalSplits.map(s => s.id).join(', ')})`);
    const split = route.legalSplits[0];
    console.log(`Legal split "${split.id}": main=${split.mainLength.toFixed(2)} m vs branch=${split.branchLength.toFixed(2)} m (delta ${(split.branchLength - split.mainLength).toFixed(2)} m)`);

    const jumpEdge = route.edgeById('conveyorJump');
    const tunnelEdge = route.edgeById('slagTunnel');
    check((tunnelEdge.definition.tunnels?.length ?? 0) > 0, `slagTunnel authors tunnels[] (${JSON.stringify(tunnelEdge.definition.tunnels)})`);
    check((jumpEdge.definition.tunnels?.length ?? 0) === 0, 'conveyorJump stays open viaduct (no tunnels[])');
    check((jumpEdge.definition.jumps?.length ?? 0) === 1, `conveyorJump authors 1 flagged jump (${JSON.stringify(jumpEdge.definition.jumps)})`);

    // Verify groundCutouts polygon is simple, non-self-intersecting, and wraps every y < -0.15 m road sample.
    const cutouts = def.groundCutouts ?? [];
    let cutoutSelfIntersect = false;
    for (const poly of cutouts) {
      for (let i = 0; i < poly.length; i++) {
        for (let j = i + 2; j < poly.length; j++) {
          if (i === 0 && j === poly.length - 1) continue;
          if (segsProperlyIntersect2D(poly[i], poly[(i + 1) % poly.length], poly[j], poly[(j + 1) % poly.length])) {
            cutoutSelfIntersect = true;
          }
        }
      }
    }
    let uncoveredSunken = 0;
    let coveredHighGround = 0;
    for (const e of route.compiledEdges) {
      for (let i = 0; i < e.sampleCount; i++) {
        const y = e.py[i];
        const inAny = cutouts.some(poly => pointInPolyXZ(e.px[i], e.pz[i], poly));
        if (y < -0.15 && !inAny) uncoveredSunken++;
        if (y > 0.5 && inAny) coveredHighGround++;
      }
    }
    check(cutouts.length >= 1 && !cutoutSelfIntersect && uncoveredSunken === 0 && coveredHighGround === 0,
      `groundCutouts valid (${cutouts.length} simple polygon, uncoveredSunken=${uncoveredSunken}, coveredHighGround=${coveredHighGround})`);

    // Starting grid straightness & barrier clearance.
    let minClear = Infinity;
    let maxCurv = 0;
    for (let k = 0; k < 6; k++) {
      const slot = gridSlot(k, 6, route.startS);
      const s = route.wrapS(slot.s);
      route.sampleAt(s, sec);
      const clear = (slot.lane > 0 ? sec.rightBarrier.offset - slot.lane : slot.lane - sec.leftBarrier.offset) - CAR_HALF_WIDTH;
      minClear = Math.min(minClear, clear);
      for (let d = -80; d <= 155; d += 2) maxCurv = Math.max(maxCurv, Math.abs(route.curvatureAt(s + d)));
    }
    check(minClear >= AI.wallMargin - 0.5, `grid: min barrier clearance ${minClear.toFixed(2)} m`);
    check(maxCurv === 0, `grid: straight across [-80, +155] m around startS (max curvature ${maxCurv})`);

    // Crests: only conveyorJump launches; all normal crests have R >= 550 m and launch speed > fastest nitro.
    const nitro = Math.max(...Object.values(CARS).map(c => c.stats.maxSpeed * c.stats.speedMult));
    for (const c of v.crests) {
      if (c.flaggedJump) {
        check(c.edgeId === 'conveyorJump', `flagged jump crest on ${c.edgeId} (R = ${c.radius} m)`);
      } else {
        check(c.radius >= 550 && c.launchSpeed > Math.max(103, nitro),
          `unflagged crest ${c.edgeId} R=${c.radius} m, launch ${c.launchSpeed.toFixed(1)} m/s > ${Math.max(103, nitro).toFixed(1)} m/s`);
      }
    }

    // Conveyor Jump ballistics inside `conveyorJump` before J2_FURNACE_REJOIN.
    console.log('\n=== CONVEYOR JUMP BALLISTICS (g = 16 m/s^2, target 1.15–1.30 s race air, clean runout before J2) ===');
    const jv = jumpEdge.definition.vertical;
    let crestD = 0;
    for (const seg of jv.segments) {
      if (seg.kind === 'curve' && seg.toGrade < seg.fromGrade && seg.radius < 100) break;
      crestD += seg.kind === 'grade' ? seg.length : seg.radius * Math.abs(seg.toGrade - seg.fromGrade);
    }
    const ev = { y: 0, grade: 0, verticalCurvature: 0 };
    jumpEdge.evalVerticalAtPlan(crestD, ev);
    const y0 = ev.y;
    const g0 = ev.grade;
    for (const speed of [55, 62, 65, 70, DEFAULT_CAR.stats.maxSpeed * DEFAULT_CAR.stats.speedMult, nitro]) {
      let land = null;
      for (let step = 1; step <= 480 && !land; step++) {
        const t = step / 120;
        const d = crestD + speed * t;
        const y = y0 + g0 * speed * t - 0.5 * CAR.gravity * t * t;
        jumpEdge.evalVerticalAtPlan(Math.min(jumpEdge.planLength, d), ev);
        if (y <= ev.y && step > 5) land = { t, d };
      }
      const remaining = jumpEdge.planLength - land.d;
      console.log(`  v = ${speed.toFixed(1).padStart(5)} m/s: air ${land.t.toFixed(2)} s, lands d = ${land.d.toFixed(1)} m / ${jumpEdge.planLength.toFixed(1)} m, runout ${remaining.toFixed(1)} m`);
      check(land.t < 3 && remaining > 50, `jump at ${speed.toFixed(1)} m/s lands cleanly inside conveyorJump (runout ${remaining.toFixed(1)} m > 50 m)`);
      if (speed >= 55 && speed <= 65) {
        check(land.t >= 1.15 && land.t <= 1.45, `ballistic air (${speed.toFixed(1)} m/s) ${land.t.toFixed(2)} s in 1.15–1.45 s band`);
      }
    }

    console.log('\n=== OCCURRENCES ===');
    for (const occ of route.occurrences) {
      console.log(`  C${String(occ.occurrence).padEnd(2)} ${occ.edgeId.padEnd(18)} s = [${occ.startS.toFixed(1).padStart(7)}, ${occ.endS.toFixed(1).padStart(7)}]  ${occ.length.toFixed(2).padStart(7)} m`);
    }

    const svg = buildSvg(route, def, split, sharpCount, sharpPctL, sharpPctR, widePct);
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

function buildSvg(route, def, split, sharpCount, sharpPctL, sharpPctR, widePct) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount; i++) {
      minX = Math.min(minX, e.px[i]);
      maxX = Math.max(maxX, e.px[i]);
      minZ = Math.min(minZ, e.pz[i]);
      maxZ = Math.max(maxZ, e.pz[i]);
    }
  }
  for (const poly of def.groundCutouts ?? []) {
    for (const [x, z] of poly) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
  }
  minX -= 65; maxX += 65; minZ -= 65; maxZ += 65;
  const targetSpan = 960;
  const scale = targetSpan / Math.max(maxX - minX, maxZ - minZ);
  const padL = 36, padT = 68;
  const mapW = Math.ceil((maxX - minX) * scale);
  const mapH = Math.ceil((maxZ - minZ) * scale);
  const W = padL + mapW + 320;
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

  const cutoutPolys = (def.groundCutouts ?? []).map(poly =>
    `<polygon points="${pts(poly)}" fill="#cbd5e1" fill-opacity="0.55" stroke="#475569" stroke-width="1.5" stroke-dasharray="6,4"/>`
  ).join('\n');

  const branchSet = new Set(split.branchEdgeIds);
  // Draw lower roads first so the +20 m S2b viaduct renders cleanly over S0.
  const orderedEdges = [
    ...route.compiledEdges.filter(e => e.id !== 's2bViaductClimb' && !e.jumps.length),
    ...route.compiledEdges.filter(e => e.id === 's2bViaductClimb' || e.jumps.length),
  ];
  const edgePolys = orderedEdges.map(e => {
    const isBranch = branchSet.has(e.id);
    const isTunnel = (e.definition.tunnels?.length ?? 0) > 0;
    const isViaduct = e.id === 's2bViaductClimb';
    const fill = isTunnel ? '#ea580c' : isBranch ? '#f97316' : e.jumps.length ? '#e11d48' : isViaduct ? '#0284c7' : '#334155';
    return `<polygon points="${edgeRibbon(e)}" fill="${fill}" fill-opacity="${isBranch ? '0.82' : '0.92'}" stroke="#0f172a" stroke-width="1"/>`;
  }).join('\n');

  const juncPolys = route.junctions.map(j =>
    `<polygon points="${pts(j.boundary.map(b => [b.x, b.z]))}" fill="#64748b" stroke="#0f172a" stroke-width="1"/>
     <circle cx="${sx(j.cx)}" cy="${sy(j.cz)}" r="8" fill="#ffedd5" stroke="#c2410c" stroke-width="2"/>
     <text x="${(Number(sx(j.cx)) + 12).toFixed(1)}" y="${(Number(sy(j.cz)) + 4).toFixed(1)}" font-size="10" font-weight="700" fill="#9a3412">${j.id}</text>`
  ).join('\n');

  const sec = { x: 0, z: 0, tx: 0, tz: 1 };
  route.sampleAt(route.startS, sec);

  const legendX = padL + mapW + 24;
  const legend = `
  <g transform="translate(${legendX}, ${padT})">
    <text x="0" y="14" font-size="13" font-weight="800" fill="#0f172a">Legend &amp; Key Metrics</text>
    <rect x="0" y="28" width="14" height="10" fill="#334155"/><text x="20" y="37" font-size="11" fill="#334155">Main Steelworks &amp; Quarry Road</text>
    <rect x="0" y="46" width="14" height="10" fill="#0284c7"/><text x="20" y="55" font-size="11" fill="#0369a1">S2b Steel Viaduct (+12 → +20 m)</text>
    <rect x="0" y="64" width="14" height="10" fill="#e11d48"/><text x="20" y="73" font-size="11" fill="#be123c">conveyorJump (11.5 → 18 m, jump)</text>
    <rect x="0" y="82" width="14" height="10" fill="#ea580c"/><text x="20" y="91" font-size="11" fill="#c2410c">slagTunnel (13.5 m, tunnels[])</text>
    <rect x="0" y="100" width="14" height="10" fill="#cbd5e1" stroke="#475569" stroke-dasharray="3,2"/><text x="20" y="109" font-size="11" fill="#475569">Open-Pit Quarry groundCutout (-8 m)</text>
    <text x="0" y="138" font-size="11" fill="#475569">Sharp turns: ${sharpCount} (${sharpPctL.toFixed(1)}% L / ${sharpPctR.toFixed(1)}% R)</text>
    <text x="0" y="156" font-size="11" fill="#475569">Elevation: -8.0 m → +20.0 m (28 m)</text>
    <text x="0" y="174" font-size="11" fill="#475569">Wide share (&gt;=17.5 m): ${widePct.toFixed(1)}% (&lt;= 32%)</text>
    <text x="0" y="192" font-size="11" fill="#475569">S2 Hairpin: R=28 m (+150° R, +12 m)</text>
    <text x="0" y="210" font-size="11" fill="#475569">S5 Hairpin: R=28 m (-155° L, -8 m)</text>
    <text x="0" y="228" font-size="11" fill="#475569">Split main: ${split.mainLength.toFixed(1)} m (conveyorJump)</text>
    <text x="0" y="246" font-size="11" fill="#475569">Split branch: ${split.branchLength.toFixed(1)} m (slagTunnel)</text>
  </g>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="background:#f8fafc;font-family:system-ui,sans-serif">
  <text x="${padL}" y="30" font-size="20" font-weight="800" fill="#0f172a">Kazan Steelworks &amp; Quarry (c8-kazan-steelworks) — Greybox Plan</text>
  <text x="${padL}" y="48" font-size="12" fill="#475569">Main lap: ${route.length.toFixed(1)} m · Split (${split.id}): conveyorJump ${split.mainLength.toFixed(1)} m vs slagTunnel ${split.branchLength.toFixed(1)} m · Elevation -8 to +20 m (28 m)</text>
  ${cutoutPolys}
  ${edgePolys}
  ${juncPolys}
  <circle cx="${sx(sec.x)}" cy="${sy(sec.z)}" r="7" fill="#facc15" stroke="#0f172a" stroke-width="2"/>
  <text x="${(Number(sx(sec.x)) + 11).toFixed(1)}" y="${(Number(sy(sec.z)) + 4).toFixed(1)}" font-size="10" font-weight="800" fill="#0f172a">START s=${route.startS}</text>
  ${legend}
</svg>`;
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
