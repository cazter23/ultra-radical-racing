// Validator and plan generator for City Circuit 1 ("Shinkai Bay Circuit", `c1-shinkai-bay`).
// Single source of truth: imports SHINKAI_BAY_TRACK from src/track/shinkaiBayDef.ts through Vite's SSR
// loader, compiles it with the real NetworkRoute + routeValidator, runs the design checks (closure,
// seams, deck clearances, grid fit, crests, jump ballistics, shortcut delta) and writes
// docs/tracks/city-circuit-1/plan.svg. Exits non-zero if any check fails.
//
// Usage: node scripts/plan-city-circuit.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT_SVG = resolve(ROOT, 'docs/tracks/city-circuit-1/plan.svg');

/** Plan-only annotation: names and label nudges for the junction markers (geometry comes from the route). */
const JUNCTION_LABELS = {
  J1: { name: 'Civic Cross', dx: -96, dy: 24 },
  J2: { name: 'Akiba Cross (T6 fork)', dx: 12, dy: -16 },
  J3: { name: 'North Tech Cross', dx: -112, dy: -14 },
  J4: { name: 'Skyway Plaza (T6 rejoin)', dx: 18, dy: 4 },
  J5: { name: 'Harbour Gate', dx: -86, dy: -8 },
  J6: { name: 'Bayview Turn', dx: 14, dy: 24 },
};
const LANDMARK_NAMES = {
  broadcastSpire: ['L1', 'Shinkai Broadcast Spire'],
  transitHub: ['L2', 'Akiba Transit Hub'],
  helixTower: ['L3', 'Helix Tower'],
  megaGate: ['L4', 'Shuto Mega Gate'],
  expoDome: ['L5', 'Shinkai Expo Dome'],
};
const OVERHEAD_NAMES = { monorail: 'D1: Monorail Viaduct', skybridge: 'D2: Akiba Skybridge', skytube: 'D3: Civic Skytube' };
/** Plan-only district outlines (the city placer reads edge.district). */
const DISTRICTS = [
  { name: 'CIVIC PLAZA (DOWNTOWN)', fill: '#38bdf8', stroke: '#0284c7', pts: [[-70, -165], [70, -165], [70, 215], [-70, 215]], label: [16, 184] },
  { name: 'AKIBA TECH ALLEY (COMMERCIAL)', fill: '#f472b6', stroke: '#db2777', pts: [[74, -360], [470, -360], [470, -90], [74, -90]], label: [248, -278] },
  { name: 'SHUTO SKYWAY & BAY TUNNEL', fill: '#f59e0b', stroke: '#d97706', pts: [[-260, -80], [405, -80], [405, 6], [-138, 6], [-185, 86], [-260, 86]], label: [186, -64] },
  { name: 'KUROSHIO DOCKS (INDUSTRIAL)', fill: '#fb923c', stroke: '#ea580c', pts: [[-275, 92], [-128, 92], [-128, 378], [-275, 378]], label: [-210, 244] },
  { name: 'WATERFRONT PROMENADE', fill: '#2dd4bf', stroke: '#0d9488', pts: [[-275, 382], [-130, 382], [-130, 250], [60, 250], [60, 318], [-275, 318]], label: [-40, 296] },
];
const ELEVATED = new Set(['shutoRamp', 'bayTunnel', 'shinkaiOverpass', 'skywaySweeper', 'harbourJump']);

const failures = [];
function check(ok, message) {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${message}`);
  if (!ok) failures.push(message);
}

/** Plan length of a lane-connector `plan` (lines and arcs). */
function planLength(plan) {
  let len = 0;
  for (const seg of plan) {
    if (seg.kind === 'line') len += Math.hypot(seg.to[0] - seg.from[0], seg.to[1] - seg.from[1]);
    else if (seg.kind === 'arc') len += Math.abs(seg.sweep) * seg.radius;
    else throw new Error('cubic connector plans are not measured here');
  }
  return len;
}

async function main() {
  const vite = await createServer({ root: ROOT, logLevel: 'error', server: { middlewareMode: true } });
  try {
    const { NetworkRoute } = await vite.ssrLoadModule('/src/track/NetworkRoute.ts');
    const { SHINKAI_BAY_TRACK } = await vite.ssrLoadModule('/src/track/shinkaiBayDef.ts');
    const { gridSlot } = await vite.ssrLoadModule('/src/game/grid.ts');
    const { CAR_HALF_WIDTH } = await vite.ssrLoadModule('/src/car/carBody.ts');
    const { AI } = await vite.ssrLoadModule('/src/ai/aiConfig.ts');
    const { DEFAULT_CAR, CARS } = await vite.ssrLoadModule('/src/car/cars.ts');
    const { CAR } = await vite.ssrLoadModule('/src/car/carConfig.ts');
    const { createSection } = await vite.ssrLoadModule('/src/track/route.ts');
    const { getTrackDef } = await vite.ssrLoadModule('/src/tracks/registry.ts');

    const def = SHINKAI_BAY_TRACK;
    // Compiling runs every routeValidator rule; any violation throws here.
    const route = new NetworkRoute(def);
    const v = route.validation;
    const sec = createSection();

    console.log('=== SHINKAI BAY CIRCUIT (c1-shinkai-bay) ===');
    console.log(`Lap length:   ${route.length.toFixed(2)} m over ${route.occurrences.length} race edges (${def.edges.length} physical edges)`);
    console.log(`Start line:   s = ${route.startS} m`);
    console.log(`Crests:       ${JSON.stringify(v.crests.map(c => ({ edge: c.edgeId, R: c.radius, launch: +c.launchSpeed.toFixed(2), jump: c.flaggedJump })))}`);
    console.log(`Warnings:     ${v.warnings.length ? v.warnings.join(' | ') : 'none'}`);

    console.log('\n=== CHECKS ===');
    const reg = getTrackDef('c1-shinkai-bay');
    check(reg.build().length === route.length, `registry builds the same route (${reg.name}, ${reg.defaultLaps} laps, traffic ${reg.traffic.allowed ? 'on' : 'off'})`);
    check(route.length >= 2600 && route.length <= 2700, `lap length ${route.length.toFixed(1)} m in 2600–2700 m`);
    check(v.maxSeamGap <= 0.001, `max seam gap ${(v.maxSeamGap * 1000).toFixed(4)} mm <= 1 mm (route seams + junction mouths)`);
    check(v.maxSeamVerticalStep <= 0.001, `max seam vertical step ${(v.maxSeamVerticalStep * 1000).toFixed(4)} mm <= 1 mm`);
    check(v.minSurfaceClearance >= 5, `min deck surface clearance ${v.minSurfaceClearance.toFixed(3)} m >= 5 m`);
    check(v.minHeadroom >= 3, `min deck headroom ${v.minHeadroom.toFixed(3)} m >= 3 m (CONCEPT 7.8 m)`);
    check(v.warnings.length === 0, 'no validator warnings');
    for (const j of route.junctions) {
      check(j.internalViaEdgeIds.length === 1,
        `${j.id}: via ${j.internalViaEdgeIds.join(',') || '(none)'} inside the patch; mouths ${j.mouths.map(m => m.id).join(', ')}`);
    }

    // Starting grid on the straight.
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
    check(maxCurv === 0, `grid: straight from 80 m behind the back row to 190 m ahead of pole (max curvature ${maxCurv})`);

    // Crests: only the Harbour Jump launches; the ramp crest stays above every nitro speed.
    const nitro = Math.max(...Object.values(CARS).map(c => c.stats.maxSpeed * c.stats.speedMult));
    for (const c of v.crests) {
      if (c.flaggedJump) check(c.edgeId === 'harbourJump', `flagged jump crest on ${c.edgeId} (R = ${c.radius} m)`);
      else check(c.launchSpeed > nitro, `unflagged crest ${c.edgeId} launch ${c.launchSpeed.toFixed(1)} m/s > fastest nitro ${nitro.toFixed(1)} m/s`);
    }

    // Jump ballistics: every speed lands on harbourJump, ahead of the Pier 7 hairpin with braking room.
    console.log('\n=== JUMP BALLISTICS (g = 16 m/s², from the crest start) ===');
    const jumpEdge = route.edgeById('harbourJump');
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
    for (const speed of [22, 40, 60, 65, DEFAULT_CAR.stats.maxSpeed * DEFAULT_CAR.stats.speedMult, nitro]) {
      let land = null;
      for (let step = 1; step <= 480 && !land; step++) {
        const t = step / 120;
        const d = crestD + speed * t;
        const y = y0 + g0 * speed * t - 0.5 * CAR.gravity * t * t;
        jumpEdge.evalVerticalAtPlan(Math.min(jumpEdge.planLength, d), ev);
        if (y <= ev.y && step > 5) land = { t, d };
      }
      const remaining = jumpEdge.planLength - land.d;
      const brakeTo41 = Math.max(0, (speed * speed - 41 * 41) / (2 * brake));
      console.log(`  v = ${speed.toFixed(1).padStart(5)} m/s: air ${land.t.toFixed(2)} s, lands d = ${land.d.toFixed(1)} m, ${remaining.toFixed(1)} m of runout, braking to 41 m/s needs ${brakeTo41.toFixed(1)} m`);
      check(land.t < 3 && remaining > brakeTo41, `jump at ${speed.toFixed(1)} m/s lands on harbourJump with braking room for Pier 7`);
    }

    // Shortcut delta: J2 fork connector + branch + J4 merge connector vs the race edges it skips.
    console.log('\n=== SHORTCUT (midtownBranch, strict by default) ===');
    const branch = route.edgeById('midtownBranch');
    const fork = route.junctionById('J2').definition.connectors.find(c => c.toEdgeId === 'midtownBranch' && c.toLaneId === 'fwd1');
    const merge = route.junctionById('J4').definition.connectors.find(c => c.fromEdgeId === 'midtownBranch' && c.fromLaneId === 'fwd1');
    const branchPath = planLength(fork.plan) + branch.length + planLength(merge.plan);
    const firstSkipped = route.occurrences.findIndex(o => o.edgeId === 'j2Turn');
    const lastSkipped = route.occurrences.findIndex(o => o.edgeId === 'j4Thru');
    const skipped = route.occurrences.slice(firstSkipped, lastSkipped + 1).reduce((sum, o) => sum + o.length, 0);
    console.log(`  branch path ${branchPath.toFixed(1)} m (edge ${branch.length.toFixed(1)} m) vs race ${skipped.toFixed(1)} m`);
    check(branch.definition.shortcut?.rejoinsAt === 'rampApproach', 'midtownBranch tagged shortcut { rejoinsAt: rampApproach }');
    check(skipped - branchPath > 250, `shortcut saves ${(skipped - branchPath).toFixed(1)} m, so the checkpoint guard matters`);

    console.log('\n=== OCCURRENCES & CHECKPOINTS ===');
    const checkpoints = [];
    for (const occ of route.occurrences) {
      route.sampleAt(occ.startS, sec);
      checkpoints.push({ id: `C${occ.occurrence}`, x: sec.x, z: sec.z });
      const district = def.edges.find(e => e.id === occ.edgeId).district;
      console.log(`  C${String(occ.occurrence).padEnd(2)} ${occ.edgeId.padEnd(16)} s = [${occ.startS.toFixed(1).padStart(7)}, ${occ.endS.toFixed(1).padStart(7)}]  ${occ.length.toFixed(2).padStart(7)} m  ${district}`);
    }

    const svg = buildSvg(route, def, { branchPath, skipped, checkpoints, branch });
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

function buildSvg(route, def, info) {
  const minX = -325;
  const maxX = 565;
  const minZ = -425;
  const maxZ = 600;
  const scale = 1.2;
  const padL = 38;
  const padT = 76;
  const mapW = Math.ceil((maxX - minX) * scale);
  const mapH = Math.ceil((maxZ - minZ) * scale);
  const panelW = 330;
  const W = padL + mapW + panelW + 24;
  const H = padT + mapH + 36;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const sx = x => (padL + (x - minX) * scale).toFixed(1);
  const sy = z => (padT + (z - minZ) * scale).toFixed(1);
  const pts = list => list.map(([x, z]) => `${sx(x)},${sy(z)}`).join(' ');

  /** Ribbon polygon of a compiled edge between sample indices, at its barrier faces. */
  function edgeRibbon(e, from = 0, to = e.sampleCount - 1) {
    const left = [];
    const right = [];
    for (let i = from; i <= to; i++) {
      if (i !== to && (i - from) % 2) continue;
      const rx = -e.planTz[i];
      const rz = e.planTx[i];
      left.push([e.px[i] + rx * e.leftRibbonOffsets[i], e.pz[i] + rz * e.leftRibbonOffsets[i]]);
      right.push([e.px[i] + rx * e.rightRibbonOffsets[i], e.pz[i] + rz * e.rightRibbonOffsets[i]]);
    }
    return pts([...left, ...right.reverse()]);
  }
  function edgeCentre(e, from = 0, to = e.sampleCount - 1) {
    const list = [];
    for (let i = from; i <= to; i++) if (i === to || !((i - from) % 2)) list.push(`${sx(e.px[i])},${sy(e.pz[i])}`);
    return `M ${list.join(' L ')}`;
  }

  const internalVia = new Set(route.junctions.flatMap(j => j.internalViaEdgeIds));
  function renderEdge(e) {
    const out = [];
    const dash = `<path d="${edgeCentre(e)}" fill="none" stroke="#f8fafc" stroke-width="1.2" stroke-dasharray="6,5" opacity="0.85"/>`;
    if (e.id === 'harbourJump') {
      // Split into flat / ramp / jump-range chunks for colour.
      const tag = i => (e.jumps.some(j => e.sampleU[i] >= j.startU - 10 && e.sampleU[i] <= j.endU) ? 'jump' : e.py[i] > 0.25 ? 'ramp' : 'flat');
      let start = 0;
      for (let i = 1; i < e.sampleCount; i++) {
        if (i === e.sampleCount - 1 || tag(i) !== tag(start)) {
          const t = tag(start);
          const col = t === 'jump' ? '#e11d48' : t === 'ramp' ? '#06b6d4' : '#334155';
          out.push(`<polygon points="${edgeRibbon(e, start, i)}" fill="${col}" stroke="#0f172a" stroke-width="1"/>`);
          start = i;
        }
      }
      out.push(dash);
      return out.join('\n');
    }
    const fill = e.id === 'bayTunnel' ? '#6366f1' : e.id === 'shutoRamp' ? '#06b6d4' : ELEVATED.has(e.id) ? '#f59e0b' : '#334155';
    if (ELEVATED.has(e.id)) out.push(`<polygon points="${edgeRibbon(e)}" fill="#0f172a" opacity="0.25" transform="translate(3,3)"/>`);
    const viaStroke = internalVia.has(e.id) ? ' stroke-dasharray="3,2"' : '';
    out.push(`<polygon points="${edgeRibbon(e)}" fill="${fill}" stroke="#0f172a" stroke-width="1.1"${viaStroke}/>`);
    if (e.id === 'bayTunnel') {
      for (const t of e.definition.tunnels ?? []) {
        const a = e.sampleU.findIndex(u => u >= t.startU);
        let b = e.sampleU.findIndex(u => u >= t.endU);
        if (b < 0) b = e.sampleCount - 1;
        out.push(`<polygon points="${edgeRibbon(e, a, b)}" fill="url(#tunnelHatch)" stroke="#312e81" stroke-width="1.8"/>`);
      }
    }
    out.push(dash);
    return out.join('\n');
  }

  const routeEdges = route.occurrences.map(o => route.edgeById(o.edgeId));
  const ground = routeEdges.filter(e => !ELEVATED.has(e.id));
  const elevated = routeEdges.filter(e => ELEVATED.has(e.id));

  // Junction patches, blocked arms (stub + barricade line) and lane connectors.
  const junctionSvgs = route.junctions.map(j => {
    const poly = pts(j.boundary.map(b => [b.x, b.z]));
    const arms = j.blockedArms.map(a => {
      const l = Math.hypot(a.dirXZ[0], a.dirXZ[1]);
      const dx = a.dirXZ[0] / l;
      const dz = a.dirXZ[1] / l;
      const hw = a.width / 2;
      const [ox, , oz] = a.origin;
      const rx = -dz;
      const rz = dx;
      const stub = [[ox - rx * hw, oz - rz * hw], [ox + rx * hw, oz + rz * hw], [ox + rx * hw + dx * a.visualLength, oz + rz * hw + dz * a.visualLength], [ox - rx * hw + dx * a.visualLength, oz - rz * hw + dz * a.visualLength]];
      const bx = ox + dx * a.barricadeSetback;
      const bz = oz + dz * a.barricadeSetback;
      return `<polygon points="${pts(stub)}" fill="#94a3b8" opacity="0.55"/>
      <line x1="${sx(bx - rx * hw)}" y1="${sy(bz - rz * hw)}" x2="${sx(bx + rx * hw)}" y2="${sy(bz + rz * hw)}" stroke="#dc2626" stroke-width="3.2"/>
      <text x="${sx(ox + dx * (a.visualLength * 0.6) + rx * (hw + 3))}" y="${sy(oz + dz * (a.visualLength * 0.6) + rz * (hw + 3))}" font-size="8" font-weight="700" fill="#991b1b">${esc(`${a.id} (${a.blockerStyle})`)}</text>`;
    });
    return `<g><polygon points="${poly}" fill="#475569" stroke="#0f172a" stroke-width="0.8"/>${arms.join('\n')}</g>`;
  });
  const connectorSvgs = route.junctions.flatMap(j => j.definition.connectors.filter(c => c.plan).map(c => {
    const samples = [];
    for (const seg of c.plan) {
      if (seg.kind === 'line') samples.push(seg.from, seg.to);
      else for (let k = 0; k <= 12; k++) {
        const a = seg.startAngle + (seg.sweep * k) / 12;
        samples.push([seg.center[0] + Math.cos(a) * seg.radius, seg.center[1] + Math.sin(a) * seg.radius]);
      }
    }
    return `<polyline points="${pts(samples)}" fill="none" stroke="#10b981" stroke-width="1.4" stroke-dasharray="3,2"/>`;
  }));
  const markerSvgs = route.junctions.map(j => {
    const lbl = JUNCTION_LABELS[j.id] ?? { name: j.id, dx: 12, dy: 0 };
    const open = j.definition.connectors.some(c => c.offRoute);
    const stroke = open ? '#10b981' : '#dc2626';
    return `<g><circle cx="${sx(j.cx)}" cy="${sy(j.cz)}" r="10" fill="${open ? '#d1fae5' : '#fee2e2'}" fill-opacity="0.9" stroke="${stroke}" stroke-width="2.2"/>
      <text x="${sx(j.cx)}" y="${(Number(sy(j.cz)) + 3.5).toFixed(1)}" font-size="9" font-weight="800" fill="#0f172a" text-anchor="middle">${j.id}</text>
      <text x="${(Number(sx(j.cx)) + lbl.dx).toFixed(1)}" y="${(Number(sy(j.cz)) + lbl.dy).toFixed(1)}" font-size="9.5" font-weight="700" fill="${open ? '#047857' : '#991b1b'}">${esc(lbl.name)}</text></g>`;
  });

  const branchSvg = `<polygon points="${edgeRibbon(info.branch)}" fill="#10b981" fill-opacity="0.35" stroke="#059669" stroke-width="1.8" stroke-dasharray="6,3"/>
    <path d="${edgeCentre(info.branch)}" fill="none" stroke="#047857" stroke-width="1.5" stroke-dasharray="5,4"/>
    <text x="${sx(330)}" y="${sy(-128)}" font-size="9.5" font-weight="700" fill="#047857" text-anchor="middle">OPEN T6 BRANCH / SHORTCUT: midtownBranch (${info.branch.length.toFixed(1)} m)</text>`;

  const water = def.waterfront;
  const waterSvg = water
    ? `<polygon points="${pts(water.water)}" fill="#38bdf8" fill-opacity="0.25" stroke="none"/>
       <polyline points="${pts(water.seawall ?? [])}" fill="none" stroke="#0369a1" stroke-width="2.4"/>
       <text x="${sx(-40)}" y="${sy(560)}" font-size="10.5" font-weight="700" fill="#0369a1" letter-spacing="1.2">SHINKAI BAY (WATER &amp; SEAWALL)</text>`
    : '';

  const districtSvgs = DISTRICTS.map(d => `<g><polygon points="${pts(d.pts)}" fill="${d.fill}" fill-opacity="0.1" stroke="${d.stroke}" stroke-width="1.2" stroke-dasharray="7,4" stroke-opacity="0.6"/>
    <text x="${sx(d.label[0])}" y="${sy(d.label[1])}" font-size="10.5" font-weight="700" fill="${d.stroke}">${esc(d.name)}</text></g>`);

  const overheadSvgs = (def.overheads ?? []).map(o => {
    const rx = -Math.cos(o.yaw);
    const rz = Math.sin(o.yaw);
    const a = [o.x - rx * o.leftPier, o.z - rz * o.leftPier];
    const b = [o.x + rx * o.rightPier, o.z + rz * o.rightPier];
    return `<g><line x1="${sx(a[0])}" y1="${sy(a[1])}" x2="${sx(b[0])}" y2="${sy(b[1])}" stroke="#7c3aed" stroke-width="4" stroke-dasharray="4,2"/>
      <text x="${(Number(sx(b[0])) + 4).toFixed(1)}" y="${(Number(sy(b[1])) + 10).toFixed(1)}" font-size="9" font-weight="600" fill="#6d28d9">${esc(OVERHEAD_NAMES[o.kind])}</text></g>`;
  });

  const landmarkSvgs = (def.landmarks ?? []).map(l => {
    const [id, name] = LANDMARK_NAMES[l.kind];
    const x = Number(sx(l.x));
    const y = Number(sy(l.z));
    return `<g><polygon points="${x},${y - 9} ${x + 8},${y} ${x},${y + 9} ${x - 8},${y}" fill="#7c3aed" stroke="#ffffff" stroke-width="1.4"/>
      <text x="${x}" y="${y + 3}" font-size="7.5" font-weight="800" fill="#ffffff" text-anchor="middle">${id}</text>
      <text x="${x}" y="${y + 20}" font-size="9" font-weight="700" fill="#4c1d95" text-anchor="middle">${esc(name)}</text></g>`;
  });

  const cpSvgs = info.checkpoints.filter(c => c.id !== 'C0').map(c => `<g><circle cx="${sx(c.x)}" cy="${sy(c.z)}" r="4" fill="#facc15" stroke="#0f172a" stroke-width="1"/>
    <text x="${(Number(sx(c.x)) + 6).toFixed(1)}" y="${(Number(sy(c.z)) - 5).toFixed(1)}" font-size="8" font-weight="700" fill="#854d0e">${c.id}</text></g>`);

  const arrowSvgs = [];
  for (let s = 165; s < route.length; s += 190) {
    const i = Math.min(route.n - 1, route.sampleS.findIndex(v => v >= s));
    const ang = (Math.atan2(route.planTz[i], route.planTx[i]) * 180) / Math.PI;
    arrowSvgs.push(`<g transform="translate(${sx(route.px[i])},${sy(route.pz[i])}) rotate(${ang.toFixed(1)})"><polygon points="8,0 -5,-4.5 -2.5,0 -5,4.5" fill="#ffffff" stroke="#0f172a" stroke-width="0.8"/></g>`);
  }

  const start = route.sampleAt(route.startS, { x: 0, z: 0, tx: 0, tz: 1, position: { x: 0, y: 0, z: 0 }, tangent: { x: 0, y: 0, z: 1 }, right: { x: -1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, leftWidth: 0, rightWidth: 0, bank: 0, lanes: [], leftBarrier: null, rightBarrier: null });
  const gridLines = [];
  for (let gx = -300; gx <= 500; gx += 100) {
    gridLines.push(`<line x1="${sx(gx)}" y1="${padT}" x2="${sx(gx)}" y2="${padT + mapH}" stroke="#cbd5e1" stroke-width="0.6" stroke-dasharray="3,4"/>`);
    gridLines.push(`<text x="${sx(gx)}" y="${padT + mapH + 14}" font-size="9" fill="#64748b" text-anchor="middle">${gx}m</text>`);
  }
  for (let gz = -400; gz <= 600; gz += 100) {
    gridLines.push(`<line x1="${padL}" y1="${sy(gz)}" x2="${padL + mapW}" y2="${sy(gz)}" stroke="#cbd5e1" stroke-width="0.6" stroke-dasharray="3,4"/>`);
    gridLines.push(`<text x="${padL - 6}" y="${(Number(sy(gz)) + 3).toFixed(1)}" font-size="9" fill="#64748b" text-anchor="end">${gz}m</text>`);
  }

  const v = route.validation;
  const legX = padL + mapW + 18;
  const order = route.occurrences.map((o, k) => `<text x="16" y="${818 + k * 13}">${k + 1}. ${esc(o.edgeId)} (${o.length.toFixed(0)} m)</text>`);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif">
  <defs>
    <pattern id="tunnelHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2="8" stroke="#c7d2fe" stroke-width="2.5" opacity="0.7"/>
    </pattern>
  </defs>
  <rect width="${W}" height="${H}" fill="#f8fafc"/>
  <rect x="${padL}" y="${padT}" width="${mapW}" height="${mapH}" fill="#eef4fa" stroke="#94a3b8" stroke-width="1.2" rx="4"/>
  <text x="${padL}" y="32" font-size="22" font-weight="800" fill="#0f172a">SHINKAI BAY CIRCUIT (c1-shinkai-bay): top-down plan</text>
  <text x="${padL}" y="53" font-size="12" fill="#475569">Generated from src/track/shinkaiBayDef.ts · lap ${route.length.toFixed(1)} m · ${route.occurrences.length} race edges · junctions J1–J6 · overpass y = 9 m over Shinkai Blvd</text>
  <g id="grid">${gridLines.join('\n')}</g>
  <g id="water">${waterSvg}</g>
  <g id="districts">${districtSvgs.join('\n')}</g>
  <g id="junctions">${junctionSvgs.join('\n')}</g>
  <g id="ground-roads">${ground.map(renderEdge).join('\n')}</g>
  <g id="t6-branch">${branchSvg}</g>
  <g id="connectors">${connectorSvgs.join('\n')}</g>
  <g id="elevated-roads">${elevated.map(renderEdge).join('\n')}</g>
  <g id="overheads">${overheadSvgs.join('\n')}</g>
  <g id="arrows">${arrowSvgs.join('\n')}</g>
  <g id="start">
    <line x1="${sx(start.x - 8)}" y1="${sy(start.z)}" x2="${sx(start.x + 8)}" y2="${sy(start.z)}" stroke="#0f172a" stroke-width="5" stroke-dasharray="2,2"/>
    <text x="${(Number(sx(start.x)) + 16).toFixed(1)}" y="${(Number(sy(start.z)) + 4).toFixed(1)}" font-size="10.5" font-weight="800" fill="#0f172a">START / FINISH (s = ${route.startS} m, grid behind)</text>
  </g>
  <g id="checkpoints">${cpSvgs.join('\n')}</g>
  <g id="junction-markers">${markerSvgs.join('\n')}</g>
  <g id="landmarks">${landmarkSvgs.join('\n')}</g>
  <g id="legend" transform="translate(${legX}, ${padT})">
    <rect x="0" y="0" width="${panelW}" height="${mapH}" rx="6" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.2"/>
    <text x="16" y="28" font-size="14" font-weight="800" fill="#0f172a">LEGEND &amp; VALIDATED SPECS</text>
    <g font-size="10.5" fill="#1e293b">
      <rect x="16" y="50" width="22" height="10" fill="#334155"/><text x="46" y="59">Ground street (y = 0)</text>
      <rect x="16" y="68" width="22" height="10" fill="#475569" stroke="#0f172a" stroke-width="0.8"/><text x="46" y="77">Junction patch (via edge dashed)</text>
      <rect x="16" y="86" width="22" height="10" fill="#06b6d4"/><text x="46" y="95">Ramp / landing slope</text>
      <rect x="16" y="104" width="22" height="10" fill="#f59e0b"/><text x="46" y="113">Elevated skyway, y = 9 m (sound walls)</text>
      <rect x="16" y="122" width="22" height="10" fill="#6366f1"/><text x="46" y="131">Bay Tunnel (covered span hatched)</text>
      <rect x="16" y="140" width="22" height="10" fill="#e11d48"/><text x="46" y="149">Harbour Jump kicker &amp; crest</text>
      <rect x="16" y="158" width="22" height="10" fill="#10b981" fill-opacity="0.35" stroke="#059669"/><text x="46" y="167">Off-route branch + lane connectors</text>
      <line x1="16" y1="181" x2="38" y2="181" stroke="#dc2626" stroke-width="3"/><text x="46" y="185">Blocked arm barricade (collider)</text>
      <circle cx="27" cy="200" r="4" fill="#facc15" stroke="#0f172a"/><text x="46" y="204">Checkpoint at each race-edge join</text>
    </g>
    <text x="16" y="236" font-size="11" font-weight="700" fill="#0f766e">ROUTEVALIDATOR</text>
    <g font-size="10" fill="#1e293b">
      <text x="16" y="254">• Lap length: ${route.length.toFixed(1)} m</text>
      <text x="16" y="270">• Max seam gap: ${(v.maxSeamGap * 1000).toFixed(4)} mm (≤ 1 mm)</text>
      <text x="16" y="286">• Overpass surface gap: ${v.minSurfaceClearance.toFixed(2)} m (≥ 5 m)</text>
      <text x="16" y="302">• Overpass headroom: ${v.minHeadroom.toFixed(2)} m (≥ 3 m)</text>
      <text x="16" y="318">• Warnings: ${v.warnings.length}</text>
      <text x="16" y="334">• Shortcut: ${info.branchPath.toFixed(1)} m vs ${info.skipped.toFixed(1)} m (strict)</text>
      <text x="16" y="350">• Tightest: R = 36 m (J1, J2); hairpin R = 40 m</text>
    </g>
    <text x="16" y="800" font-size="11" font-weight="700" fill="#334155">DRIVING ORDER (${route.occurrences.length} RACE EDGES)</text>
    <g font-size="9.4" fill="#475569">${order.join('\n')}</g>
    <text x="16" y="${mapH - 16}" font-size="8.8" fill="#64748b">Generated by scripts/plan-city-circuit.mjs</text>
  </g>
</svg>`;
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
