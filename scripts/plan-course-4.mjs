// Validator and plan generator for City Circuit 4 ("Arashi Dam & Canyon", `c4-arashi-dam`).
// Imports ARASHI_DAM_TRACK from src/track/arashiDamDef.ts through Vite's SSR loader, compiles
// NetworkRoute + routeValidator, verifies geometry/crests/ballistics/splits/corners, and writes plan.svg.
//
// Usage: node scripts/plan-course-4.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT_SVG = resolve(ROOT, 'docs/tracks/city-circuit-4/plan.svg');

const failures = [];
function check(ok, message) {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${message}`);
  if (!ok) failures.push(message);
}

async function main() {
  const vite = await createServer({ root: ROOT, logLevel: 'error', server: { middlewareMode: true } });
  try {
    const { NetworkRoute } = await vite.ssrLoadModule('/src/track/NetworkRoute.ts');
    const { ARASHI_DAM_TRACK } = await vite.ssrLoadModule('/src/track/arashiDamDef.ts');
    const { gridSlot } = await vite.ssrLoadModule('/src/game/grid.ts');
    const { CAR_HALF_WIDTH } = await vite.ssrLoadModule('/src/car/carBody.ts');
    const { AI } = await vite.ssrLoadModule('/src/ai/aiConfig.ts');
    const { DEFAULT_CAR, CARS } = await vite.ssrLoadModule('/src/car/cars.ts');
    const { CAR } = await vite.ssrLoadModule('/src/car/carConfig.ts');
    const { createSection } = await vite.ssrLoadModule('/src/track/route.ts');
    const { getTrackDef } = await vite.ssrLoadModule('/src/tracks/registry.ts');

    const def = ARASHI_DAM_TRACK;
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
    let sharpL = 0, sharpR = 0;
    let allL = 0, allR = 0;
    for (const occ of route.occurrences) {
      const e = route.edgeById(occ.edgeId);
      for (const seg of e.definition.plan) {
        if (seg.kind !== 'arc') continue;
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

    console.log('=== ARASHI DAM & CANYON (c4-arashi-dam) ===');
    console.log(`Lap length:   ${route.length.toFixed(2)} m over ${route.occurrences.length} race edges (${def.edges.length} physical edges)`);
    console.log(`Start line:   s = ${route.startS} m`);
    console.log(`Elevation:    ${minY.toFixed(2)} m .. +${maxY.toFixed(2)} m`);
    console.log(`Corners:      ${sharpCount} sharp (R <= 85 m) -> ${sharpPctL.toFixed(1)}% L / ${sharpPctR.toFixed(1)}% R (all arcs: ${allPctL.toFixed(1)}% L)`);
    console.log(`Crests:       ${JSON.stringify(v.crests.map(c => ({ edge: c.edgeId, R: c.radius, launch: +c.launchSpeed.toFixed(2), jump: c.flaggedJump })))}`);
    console.log(`Warnings:     ${v.warnings.length ? v.warnings.join(' | ') : 'none'}`);

    console.log('\n=== CHECKS ===');
    const reg = getTrackDef('c4-arashi-dam');
    check(reg.build().length === route.length, `registry builds the same route (${reg.name}, ${reg.defaultLook}/${reg.biome}, ${reg.defaultLaps} laps)`);
    check(reg.defaultLook === 'dusk' && reg.biome === 'coastal' && reg.rivalPace === 'competitive' && reg.crewLiveries === true,
      'registry metadata matches spec (dusk, coastal, competitive, crewLiveries)');
    check(route.length >= 2660 && route.length <= 2740, `lap length ${route.length.toFixed(1)} m in 2660–2740 m`);
    check(Math.abs(minY) < 1e-6 && Math.abs(maxY - 24.0) < 0.05, `elevation range ${minY.toFixed(2)} -> +${maxY.toFixed(2)} m (0 -> +24.0 m)`);
    check(sharpCount === 9, `sharp corners (R <= 85 m): ${sharpCount} === 9`);
    check(sharpPctL >= 45 && sharpPctL <= 55, `sharp corner balance ${sharpPctL.toFixed(1)}% L / ${sharpPctR.toFixed(1)}% R within 45–55%`);
    check(allPctL >= 45 && allPctL <= 55, `overall turn balance ${allPctL.toFixed(1)}% L within 45–55%`);
    check(def.guessedGantries === false, 'guessedGantries is false');
    check(Object.values(def.profiles).every(p => p.bank === 0 && p.lanes.every(l => l.direction === 1)),
      'all profiles have bank = 0 and all lanes direction = 1');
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

    const westEdge = route.edgeById('damTunnelWest');
    const eastEdge = route.edgeById('damTunnelEast');
    check((westEdge.definition.tunnels?.length ?? 0) > 0, `damTunnelWest authors tunnels[] (${JSON.stringify(westEdge.definition.tunnels)})`);
    check((eastEdge.definition.tunnels?.length ?? 0) === 0, 'damTunnelEast stays open gallery (no tunnels[])');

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

    // Crests: only s5SpillwayJump launches; all normal crests have R >= 550 m and launch speed > fastest nitro.
    const nitro = Math.max(...Object.values(CARS).map(c => c.stats.maxSpeed * c.stats.speedMult));
    for (const c of v.crests) {
      if (c.flaggedJump) {
        check(c.edgeId === 's5SpillwayJump', `flagged jump crest on ${c.edgeId} (R = ${c.radius} m)`);
      } else {
        check(c.radius >= 550 && c.launchSpeed > Math.max(103, nitro),
          `unflagged crest ${c.edgeId} R=${c.radius} m, launch ${c.launchSpeed.toFixed(1)} m/s > ${Math.max(103, nitro).toFixed(1)} m/s`);
      }
    }

    // Spillway jump ballistics into S6a (R = 26 m).
    console.log('\n=== SPILLWAY JUMP BALLISTICS (g = 16 m/s^2, S6a R = 26 m -> v_corner ~ 33.0 m/s) ===');
    const jumpEdge = route.edgeById('s5SpillwayJump');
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
    const cornerV = Math.sqrt(AI.lateralGrip * 26);
    for (const speed of [45, 65, 80, DEFAULT_CAR.stats.maxSpeed * DEFAULT_CAR.stats.speedMult, nitro]) {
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
      check(land.t < 3 && remaining + 25 > brakeNeed * 0.9, `jump at ${speed.toFixed(1)} m/s lands inside s5SpillwayJump with S6a braking gamble`);
      if (speed >= 65) check(land.t >= 1.1, `jump at ${speed.toFixed(1)} m/s achieves >= 1.1 s air (${land.t.toFixed(2)} s)`);
    }

    console.log('\n=== OCCURRENCES ===');
    for (const occ of route.occurrences) {
      console.log(`  C${String(occ.occurrence).padEnd(2)} ${occ.edgeId.padEnd(18)} s = [${occ.startS.toFixed(1).padStart(7)}, ${occ.endS.toFixed(1).padStart(7)}]  ${occ.length.toFixed(2).padStart(7)} m`);
    }

    const svg = buildSvg(route, def, split, sharpCount, sharpPctL, sharpPctR);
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

function buildSvg(route, def, split, sharpCount, sharpPctL, sharpPctR) {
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
  minX -= 65; maxX += 65; minZ -= 65; maxZ += 65;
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

  const branchSet = new Set(split.branchEdgeIds);
  const edgePolys = route.compiledEdges.map(e => {
    const isBranch = branchSet.has(e.id);
    const isTunnel = (e.definition.tunnels?.length ?? 0) > 0;
    const isDam = e.id === 's3DamCrest';
    const fill = isBranch ? '#10b981' : e.jumps.length ? '#e11d48' : isTunnel ? '#7c3aed' : isDam ? '#0284c7' : '#334155';
    return `<polygon points="${edgeRibbon(e)}" fill="${fill}" fill-opacity="${isBranch ? '0.68' : '0.92'}" stroke="#0f172a" stroke-width="1"/>`;
  }).join('\n');

  const juncPolys = route.junctions.map(j =>
    `<polygon points="${pts(j.boundary.map(b => [b.x, b.z]))}" fill="#64748b" stroke="#0f172a" stroke-width="1"/>
     <circle cx="${sx(j.cx)}" cy="${sy(j.cz)}" r="8" fill="#d1fae5" stroke="#059669" stroke-width="2"/>
     <text x="${(Number(sx(j.cx)) + 12).toFixed(1)}" y="${(Number(sy(j.cz)) + 4).toFixed(1)}" font-size="10" font-weight="700" fill="#065f46">${j.id}</text>`
  ).join('\n');

  const lmSvgs = (def.landmarks ?? []).map(lm =>
    `<circle cx="${sx(lm.x)}" cy="${sy(lm.z)}" r="8" fill="#38bdf8" stroke="#0284c7" stroke-width="2"/>
     <text x="${(Number(sx(lm.x)) + 12).toFixed(1)}" y="${(Number(sy(lm.z)) + 4).toFixed(1)}" font-size="10" font-weight="700" fill="#0369a1">Relay Mast (68 m)</text>`
  ).join('\n');

  const sec = { x: 0, z: 0, tx: 0, tz: 1 };
  route.sampleAt(route.startS, sec);

  const legendX = padL + mapW + 24;
  const legend = `
  <g transform="translate(${legendX}, ${padT})">
    <text x="0" y="14" font-size="13" font-weight="800" fill="#0f172a">Legend &amp; Key Metrics</text>
    <rect x="0" y="28" width="14" height="10" fill="#334155"/><text x="20" y="37" font-size="11" fill="#334155">Main Canyon Road</text>
    <rect x="0" y="46" width="14" height="10" fill="#0284c7"/><text x="20" y="55" font-size="11" fill="#0369a1">S3 Dam Crest (11.5 m, +24 m)</text>
    <rect x="0" y="64" width="14" height="10" fill="#7c3aed"/><text x="20" y="73" font-size="11" fill="#6d28d9">damTunnelWest (10.5 m, tunnels[])</text>
    <rect x="0" y="82" width="14" height="10" fill="#10b981"/><text x="20" y="91" font-size="11" fill="#047857">damTunnelEast (13.0 m gallery)</text>
    <rect x="0" y="100" width="14" height="10" fill="#e11d48"/><text x="20" y="109" font-size="11" fill="#be123c">S5 Spillway Plunge Jump</text>
    <text x="0" y="138" font-size="11" fill="#475569">Sharp turns: ${sharpCount} (${sharpPctL.toFixed(1)}% L / ${sharpPctR.toFixed(1)}% R)</text>
    <text x="0" y="156" font-size="11" fill="#475569">Elevation: 0.0 m → +24.0 m</text>
    <text x="0" y="174" font-size="11" fill="#475569">S2 Hairpin: R=28 m (+145° R, 19 m)</text>
    <text x="0" y="192" font-size="11" fill="#475569">S6 Hairpin: R=26 m (-140° L, 19 m)</text>
    <text x="0" y="210" font-size="11" fill="#475569">Split main: ${split.mainLength.toFixed(1)} m</text>
    <text x="0" y="228" font-size="11" fill="#475569">Split branch: ${split.branchLength.toFixed(1)} m</text>
  </g>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="background:#f8fafc;font-family:system-ui,sans-serif">
  <text x="${padL}" y="30" font-size="20" font-weight="800" fill="#0f172a">Arashi Dam &amp; Canyon (c4-arashi-dam) — Greybox Plan</text>
  <text x="${padL}" y="48" font-size="12" fill="#475569">Main lap: ${route.length.toFixed(1)} m · Twin tunnel split (${split.id}): West ${split.mainLength.toFixed(1)} m vs East ${split.branchLength.toFixed(1)} m · Elevation 0–24 m</text>
  ${edgePolys}
  ${juncPolys}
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
