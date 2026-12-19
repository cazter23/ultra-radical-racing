// Validator and plan generator for City Circuit 6 ("Tatsumi Wangan Loop", `c6-tatsumi-wangan`).
// Imports TATSUMI_WANGAN_TRACK from src/track/tatsumiWanganDef.ts through Vite's SSR loader, compiles
// NetworkRoute + routeValidator, verifies geometry/crests/ballistics/headroom/widths/corners, and writes plan.svg.
//
// Usage: node scripts/plan-course-6.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT_SVG = resolve(ROOT, 'docs/tracks/city-circuit-6/plan.svg');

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

async function main() {
  const vite = await createServer({ root: ROOT, logLevel: 'error', server: { middlewareMode: true, hmr: false } });
  try {
    const { NetworkRoute } = await vite.ssrLoadModule('/src/track/NetworkRoute.ts');
    const { TATSUMI_WANGAN_TRACK } = await vite.ssrLoadModule('/src/track/tatsumiWanganDef.ts');
    const { gridSlot } = await vite.ssrLoadModule('/src/game/grid.ts');
    const { CAR_HALF_WIDTH } = await vite.ssrLoadModule('/src/car/carBody.ts');
    const { AI } = await vite.ssrLoadModule('/src/ai/aiConfig.ts');
    const { DEFAULT_CAR, CARS } = await vite.ssrLoadModule('/src/car/cars.ts');
    const { CAR } = await vite.ssrLoadModule('/src/car/carConfig.ts');
    const { createSection } = await vite.ssrLoadModule('/src/track/route.ts');
    const { getTrackDef } = await vite.ssrLoadModule('/src/tracks/registry.ts');

    const def = TATSUMI_WANGAN_TRACK;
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

    // Count sharp corners (R <= 85 m), minimum corner radius, and L/R turn balance on the main race route.
    let minRadius = Infinity;
    let sharpCount = 0;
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

    // Measure width distribution (especially wide-apron share >= 17.5 m, which must stay <= 18% on C6).
    let wideLen = 0;
    let narrowLen = 0;
    for (let s = 0; s < route.length; s += 2) {
      route.sampleAt(s, sec);
      const w = sec.leftWidth + sec.rightWidth;
      if (w >= 17.5 - 1e-6) wideLen += 2;
      if (w <= 12.5 + 1e-6) narrowLen += 2;
    }
    const widePct = (100 * wideLen) / route.length;
    const narrowPct = (100 * narrowLen) / route.length;

    const split = route.legalSplits[0];
    const splitPct = split ? (100 * split.mainStartS) / route.length : 0;

    // Tunnel length on s3ImmersedTube
    const tubeEdge = route.edgeById('s3ImmersedTube');
    const tunnelLen = (tubeEdge.definition.tunnels ?? []).reduce((a, t) => a + (t.endU - t.startU), 0);

    // Measure S2-over-S0 deck crossing headroom
    const s0Edge = route.edgeById('s0BayStraight');
    const s2Edge = route.edgeById('s2BayHop');
    let crossMinSurf = Infinity;
    let crossMinHead = Infinity;
    let crossPairs = 0;
    for (let i = 0; i < s0Edge.sampleCount; i++) {
      for (let j = 0; j < s2Edge.sampleCount; j++) {
        const dXZ = Math.hypot(s0Edge.px[i] - s2Edge.px[j], s0Edge.pz[i] - s2Edge.pz[j]);
        if (dXZ <= 14.0) {
          crossPairs++;
          const surfGap = s2Edge.py[j] - s0Edge.py[i];
          const headroom = surfGap - s2Edge.slabThickness;
          crossMinSurf = Math.min(crossMinSurf, surfGap);
          crossMinHead = Math.min(crossMinHead, headroom);
        }
      }
    }

    console.log('=== TATSUMI WANGAN LOOP (c6-tatsumi-wangan) ===');
    console.log(`Lap length:   ${route.length.toFixed(2)} m over ${route.occurrences.length} race edges (${def.edges.length} physical edges)`);
    console.log(`Start line:   s = ${route.startS} m`);
    console.log(`Elevation:    ${minY.toFixed(2)} m .. +${maxY.toFixed(2)} m (range ${(maxY - minY).toFixed(2)} m)`);
    console.log(`Corners:      min R = ${minRadius} m, ${sharpCount} sharp (R <= 85 m) -> ${sharpPctL.toFixed(1)}% L / ${sharpPctR.toFixed(1)}% R (all arcs: ${allPctL.toFixed(1)}% L)`);
    console.log(`Widths:       wide (>= 17.5 m) = ${wideLen.toFixed(0)} m (${widePct.toFixed(1)}%), narrow (<= 12.5 m) = ${narrowLen.toFixed(0)} m (${narrowPct.toFixed(1)}%)`);
    console.log(`Tunnel:       s3ImmersedTube authored tunnel = ${tunnelLen.toFixed(1)} m at y = ${minY.toFixed(2)} m`);
    console.log(`Crossing:     S2 over S0 (${crossPairs} sample pairs) -> surface gap ${crossMinSurf.toFixed(2)} m, headroom ${crossMinHead.toFixed(2)} m`);
    console.log(`Crests:       ${JSON.stringify(v.crests.map(c => ({ edge: c.edgeId, R: c.radius, launch: +c.launchSpeed.toFixed(2), jump: c.flaggedJump })))}`);
    console.log(`Warnings:     ${v.warnings.length ? v.warnings.join(' | ') : 'none'}`);

    console.log('\n=== CHECKS ===');
    const reg = getTrackDef('c6-tatsumi-wangan');
    check(reg.build().length === route.length, `registry builds the same route (${reg.name}, ${reg.defaultLook}/${reg.biome}, ${reg.defaultLaps} laps)`);
    check(reg.defaultLook === 'goldenHour' && reg.biome === 'coastal' && reg.defaultLaps === 3
      && reg.rivalPace === 'competitive' && reg.crewLiveries === true,
      'registry metadata matches spec (goldenHour, coastal, 3 laps, competitive, crewLiveries)');
    check(route.length >= 3100 && route.length <= 3200, `lap length ${route.length.toFixed(1)} m in 3100–3200 m`);
    check(Math.abs(minY - (-7.0)) < 0.05 && Math.abs(maxY - 14.0) < 0.15,
      `elevation range ${minY.toFixed(2)} -> +${maxY.toFixed(2)} m (-7.0 -> +14.0 m)`);
    check(minRadius >= 50 && minRadius <= 55, `minimum corner radius ${minRadius} m (target 52 m, zero sub-50 m hairpins)`);
    check(sharpCount >= 6 && sharpCount <= 7, `sharp corners (R <= 85 m): ${sharpCount} in 6–7`);
    check(sharpPctL >= 45 && sharpPctL <= 55, `sharp corner balance ${sharpPctL.toFixed(1)}% L / ${sharpPctR.toFixed(1)}% R within 45–55%`);
    check(widePct <= 18, `wide-apron share (>= 17.5 m) ${widePct.toFixed(1)}% <= 18%`);
    check(tunnelLen >= 270 && tunnelLen <= 330, `curved immersed bay tunnel length ${tunnelLen.toFixed(1)} m (~300 m)`);
    check(def.guessedGantries === false, 'guessedGantries is false');
    check((def.landmarks ?? []).every(l => l.kind !== 'broadcastSpire'), 'zero broadcastSpire proxy landmarks');
    check(Object.values(def.profiles).every(p => p.bank === 0 && p.lanes.every(l => l.direction === 1)),
      'all profiles have bank = 0 and all lanes direction = 1');
    check(v.maxSeamGap < 1e-6, `max seam gap ${(v.maxSeamGap * 1000).toFixed(6)} mm < 1e-6 m`);
    check(v.maxSeamVerticalStep < 1e-6, `max seam vertical step ${(v.maxSeamVerticalStep * 1000).toFixed(6)} mm < 1e-6 m`);
    check(v.minSurfaceClearance >= 5.0, `min deck surface clearance ${v.minSurfaceClearance.toFixed(3)} m >= 5 m`);
    check(v.minHeadroom >= 7.0, `min deck headroom ${v.minHeadroom.toFixed(3)} m >= 7.0 m`);
    check(crossPairs > 0 && crossMinHead >= 7.0, `S2-over-S0 viaduct crossing headroom ${crossMinHead.toFixed(2)} m >= 7.0 m`);
    check(v.warnings.length === 0, 'no validator warnings');

    for (const j of route.junctions) {
      check(j.internalViaEdgeIds.length === 2,
        `${j.id}: both fork via edges inside patch (${j.internalViaEdgeIds.join(', ')})`);
    }
    check(route.legalSplits.length === 1, `compiled 1 legalSplit (${route.legalSplits.map(s => s.id).join(', ')})`);
    check(splitPct >= 68 && splitPct <= 82, `late-lap split starts at ${splitPct.toFixed(1)}% of lap (s = ${split.mainStartS.toFixed(1)} m)`);
    check(route.startS < split.mainStartS || route.startS > split.mainEndS, 'startS lies outside legalSplit');
    console.log(`Legal split "${split.id}": main=${split.mainLength.toFixed(2)} m vs branch=${split.branchLength.toFixed(2)} m (delta ${(split.branchLength - split.mainLength).toFixed(2)} m)`);

    // Verify groundCutouts polygon is simple and non-self-intersecting.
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
    check(cutouts.length >= 1 && !cutoutSelfIntersect, `groundCutouts valid (${cutouts.length} polygon, simple/non-self-intersecting)`);

    // Starting grid straightness & barrier clearance.
    let minClear = Infinity;
    let maxCurv = 0;
    for (let k = 0; k < 6; k++) {
      const slot = gridSlot(k, 6, route.startS);
      const s = route.wrapS(slot.s);
      route.sampleAt(s, sec);
      const clear = (slot.lane > 0 ? sec.rightBarrier.offset - slot.lane : slot.lane - sec.leftBarrier.offset) - CAR_HALF_WIDTH;
      minClear = Math.min(minClear, clear);
      for (let d = -80; d <= 115; d += 2) maxCurv = Math.max(maxCurv, Math.abs(route.curvatureAt(s + d)));
    }
    check(minClear >= AI.wallMargin - 0.5, `grid: min barrier clearance ${minClear.toFixed(2)} m`);
    check(maxCurv === 0, `grid: straight across [-80, +115] m around startS (max curvature ${maxCurv})`);

    // Crests: only s2BayHop launches; all normal crests have R >= 550 m and launch speed > fastest nitro.
    const nitro = Math.max(...Object.values(CARS).map(c => c.stats.maxSpeed * c.stats.speedMult));
    for (const c of v.crests) {
      if (c.flaggedJump) {
        check(c.edgeId === 's2BayHop', `flagged jump crest on ${c.edgeId} (R = ${c.radius} m)`);
      } else {
        check(c.radius >= 550 && c.launchSpeed > Math.max(103, nitro),
          `unflagged crest ${c.edgeId} R=${c.radius} m, launch ${c.launchSpeed.toFixed(1)} m/s > ${Math.max(103, nitro).toFixed(1)} m/s`);
      }
    }

    // S2 Bay-Island Hop ballistics into sweeping R = 95 m right-hander.
    const jumpEdge = route.edgeById('s2BayHop');
    const straightLen = jumpEdge.definition.plan[0].kind === 'line'
      ? Math.hypot(
        jumpEdge.definition.plan[0].to[0] - jumpEdge.definition.plan[0].from[0],
        jumpEdge.definition.plan[0].to[1] - jumpEdge.definition.plan[0].from[1],
      )
      : 0;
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
    const brake = DEFAULT_CAR.stats.brake;
    const sweeperR = 95;
    const cornerV = Math.sqrt(AI.lateralGrip * sweeperR);
    console.log(`\n=== S2 BAY-ISLAND HOP BALLISTICS (g = ${CAR.gravity} m/s^2, straight = ${straightLen.toFixed(1)} m, sweeper R = ${sweeperR} m -> v_corner ~ ${cornerV.toFixed(1)} m/s) ===`);
    for (const speed of [DEFAULT_CAR.stats.maxSpeed, 75, 80, DEFAULT_CAR.stats.maxSpeed * DEFAULT_CAR.stats.speedMult, nitro]) {
      let land = null;
      for (let step = 1; step <= 480 && !land; step++) {
        const t = step / 120;
        const d = crestD + speed * t;
        const y = y0 + g0 * speed * t - 0.5 * CAR.gravity * t * t;
        jumpEdge.evalVerticalAtPlan(Math.min(jumpEdge.planLength, d), ev);
        if (y <= ev.y && step > 5) land = { t, d };
      }
      const straightRunout = straightLen - land.d;
      const brakeNeed = Math.max(0, (speed * speed - cornerV * cornerV) / (2 * brake));
      console.log(`  v = ${speed.toFixed(1).padStart(5)} m/s: air ${land.t.toFixed(2)} s, lands d = ${land.d.toFixed(1)} m, straight runout ${straightRunout.toFixed(1)} m (brake need ~${brakeNeed.toFixed(1)} m)`);
      check(land.t < 2.0 && straightRunout >= 110, `jump at ${speed.toFixed(1)} m/s lands cleanly with >= 110 m straight runout (${straightRunout.toFixed(1)} m)`);
      if (speed >= 70 && speed <= 80) {
        check(land.t >= 0.85 && land.t <= 1.35, `analytic unboosted jump at ${speed.toFixed(1)} m/s air time ${land.t.toFixed(2)} s in safe medium-air envelope`);
      }
    }

    console.log('\n=== OCCURRENCES ===');
    for (const occ of route.occurrences) {
      console.log(`  C${String(occ.occurrence).padEnd(2)} ${occ.edgeId.padEnd(18)} s = [${occ.startS.toFixed(1).padStart(7)}, ${occ.endS.toFixed(1).padStart(7)}]  ${occ.length.toFixed(2).padStart(7)} m`);
    }

    const svg = buildSvg(route, def, split, sharpCount, sharpPctL, sharpPctR, widePct, crossMinHead, tunnelLen, minRadius);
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

function buildSvg(route, def, split, sharpCount, sharpPctL, sharpPctR, widePct, crossMinHead, tunnelLen, minRadius) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount; i++) {
      minX = Math.min(minX, e.px[i]);
      maxX = Math.max(maxX, e.px[i]);
      minZ = Math.min(minZ, e.pz[i]);
      maxZ = Math.max(maxZ, e.pz[i]);
    }
  }
  minX -= 70; maxX += 70; minZ -= 70; maxZ += 70;
  const targetSpan = 960;
  const scale = targetSpan / Math.max(maxX - minX, maxZ - minZ);
  const padL = 36, padT = 68;
  const mapW = Math.ceil((maxX - minX) * scale);
  const mapH = Math.ceil((maxZ - minZ) * scale);
  const W = padL + mapW + 330;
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
  // Draw sunken & ground edges first, then elevated viaduct & S2 hop on top so the +13.5 m crossing over S0 reads clearly.
  const orderedEdges = [
    ...route.compiledEdges.filter(e => e.id !== 's1RainbowViaduct' && e.id !== 's2BayHop'),
    ...route.compiledEdges.filter(e => e.id === 's1RainbowViaduct' || e.id === 's2BayHop'),
  ];
  const edgePolys = orderedEdges.map(e => {
    const isBranch = branchSet.has(e.id);
    const isTube = e.id === 's3ImmersedTube';
    const isHop = e.id === 's2BayHop';
    const isToll = e.id === 'tollExpress';
    const fill = isBranch ? '#f59e0b'
      : isHop ? '#e11d48'
        : isTube ? '#0284c7'
          : isToll ? '#10b981'
            : '#334155';
    return `<polygon points="${edgeRibbon(e)}" fill="${fill}" fill-opacity="0.9" stroke="#0f172a" stroke-width="1"/>`;
  }).join('\n');

  const cutoutPolys = (def.groundCutouts ?? []).map(poly =>
    `<polygon points="${pts(poly)}" fill="#0ea5e9" fill-opacity="0.16" stroke="#0284c7" stroke-width="1.5" stroke-dasharray="5 3"/>`
  ).join('\n');

  const juncPolys = route.junctions.map(j =>
    `<polygon points="${pts(j.boundary.map(b => [b.x, b.z]))}" fill="#64748b" stroke="#0f172a" stroke-width="1"/>
     <circle cx="${sx(j.cx)}" cy="${sy(j.cz)}" r="8" fill="#fef3c7" stroke="#d97706" stroke-width="2"/>
     <text x="${(Number(sx(j.cx)) + 12).toFixed(1)}" y="${(Number(sy(j.cz)) + 4).toFixed(1)}" font-size="10" font-weight="700" fill="#92400e">${j.id}</text>`
  ).join('\n');

  const sec = { x: 0, z: 0, tx: 0, tz: 1 };
  route.sampleAt(route.startS, sec);

  const legendX = padL + mapW + 24;
  const legend = `
  <g transform="translate(${legendX}, ${padT})">
    <text x="0" y="14" font-size="13" font-weight="800" fill="#0f172a">Legend &amp; Key Metrics</text>
    <rect x="0" y="28" width="14" height="10" fill="#334155"/><text x="20" y="37" font-size="11" fill="#334155">Main Wangan Expressway</text>
    <rect x="0" y="46" width="14" height="10" fill="#e11d48"/><text x="20" y="55" font-size="11" fill="#be123c">S2 Bay-Island Hop (+14.0 m → 0 m)</text>
    <rect x="0" y="64" width="14" height="10" fill="#0284c7"/><text x="20" y="73" font-size="11" fill="#0369a1">S3 Immersed Bay Tube (-7.0 m, ${tunnelLen.toFixed(0)} m)</text>
    <rect x="0" y="82" width="14" height="10" fill="#10b981"/><text x="20" y="91" font-size="11" fill="#047857">S5 tollExpress (11.5 m, main)</text>
    <rect x="0" y="100" width="14" height="10" fill="#f59e0b"/><text x="20" y="109" font-size="11" fill="#b45309">S5 paBypass (14.0 m, Tatsumi PA)</text>
    <text x="0" y="138" font-size="11" fill="#475569">Min R: ${minRadius} m (zero sub-50 m hairpins)</text>
    <text x="0" y="156" font-size="11" fill="#475569">Sharp turns (R≤85): ${sharpCount} (${sharpPctL.toFixed(1)}% L / ${sharpPctR.toFixed(1)}% R)</text>
    <text x="0" y="174" font-size="11" fill="#475569">Wide share (≥17.5 m): ${widePct.toFixed(1)}% (≤ 18%)</text>
    <text x="0" y="192" font-size="11" fill="#475569">Elevation: -7.0 m → +14.0 m (21 m)</text>
    <text x="0" y="210" font-size="11" fill="#475569">S2-over-S0 headroom: ${crossMinHead.toFixed(2)} m</text>
    <text x="0" y="228" font-size="11" fill="#475569">Split main (${split.id}): ${split.mainLength.toFixed(1)} m</text>
    <text x="0" y="246" font-size="11" fill="#475569">Split branch (paBypass): ${split.branchLength.toFixed(1)} m</text>
  </g>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="background:#f8fafc;font-family:system-ui,sans-serif">
  <text x="${padL}" y="30" font-size="20" font-weight="800" fill="#0f172a">Tatsumi Wangan Loop (c6-tatsumi-wangan) — Greybox Plan</text>
  <text x="${padL}" y="48" font-size="12" fill="#475569">Main lap: ${route.length.toFixed(1)} m · Late-lap split (${split.id}): toll ${split.mainLength.toFixed(1)} m vs PA ${split.branchLength.toFixed(1)} m · -7.0 to +14.0 m</text>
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
