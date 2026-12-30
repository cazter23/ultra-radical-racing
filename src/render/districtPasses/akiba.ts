import { BUSINESSES, SIGN_CAPACITY, shopName, DISTRICTS, FLOOR, isShoppingStreet } from '../districts';
import { RENDER } from '../renderConfig';
import { DECK, ROAD, STEP, TAKEN, rectPoints } from '../cityGrid';
import type { CompiledEdge } from '../../track/NetworkRoute';
import {
  CLEAR_GROUND, OPEN_END_MARGIN, seededRandom, hashUnit, type PlannedPole, type PlannedBuilding,
  type PlanFrame, type Ctx, POLE, BUILD_MASK, claim, edgeThickness,
  districtAt, edgeFrame,
} from '../cityPlanning';

export function shoppingAt(ctx: Ctx, x: number, z: number) {
  const near = ctx.roads.nearest(x, z, 80);
  return !!near && isShoppingStreet(ctx.route.compiledEdges[near.edge].id, districtAt(ctx, x, z, near), ctx.passes);
}

const shops = DISTRICTS.commercial;

/** Claim a whole terrace together. The grid's normal one-cell halo belongs around the
 * block, never between two shops sharing a party wall. Trim around reserved piers etc. */
function terrace(ctx: Ctx, a: PlanFrame, b: PlanFrame, side: number, rnd: () => number) {
  const front = (p: PlanFrame) => {
    const r = side * ((side > 0 ? p.rightOuter : p.leftOuter) + shops.setback());
    return { x: p.x + p.rx * r, z: p.z + p.rz * r };
  };
  const from = front(a), to = front(b);
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  const [min, max] = shops.frontage;
  const [gap] = shops.gap;
  if (length < min) return;
  const tx = (to.x - from.x) / length, tz = (to.z - from.z) / length;
  const nx = -tz * side, nz = tx * side;
  const d = 9;
  const x = (s: number, r: number) => from.x + tx * s + nx * r;
  const z = (s: number, r: number) => from.z + tz * s + nz * r;
  const count = Math.ceil(length / STEP), step = length / count;
  let start = 0;
  for (let i = 0; i <= count; i++) {
    const s = i * step;
    // Include the full projection of the blade sign at junctions and blocked stubs.
    if (i < count && [s, s + step].every(u => ctx.roads.clearance(x(u, -1.8), z(u, -1.8)) >= CLEAR_GROUND)
        && rectPoints(x(s + step/2, d/2), z(s + step/2, d/2), tx, tz, step/2, d/2,
      (px, pz) => !ctx.grid.has(px, pz, BUILD_MASK))) continue;
    let left = s - start;
    if (left >= min) {
      claim(ctx.grid, x(start + left/2, d/2), z(start + left/2, d/2), tx, tz, left/2, d/2);
      while (left >= min) {
        const w = left <= max ? left : Math.min(left - min - gap, min + rnd() * (max - min));
        const mid = start + w/2;
        const cx = x(mid, d/2), cz = z(mid, d/2);
        const [lo, hi] = shops.height;
        const h = lo + FLOOR * Math.floor(rnd() * (1 + Math.round((hi - lo) / FLOOR)));
        const seed = rnd();
        const type = rnd() * (shops.types.balcony + shops.types.bay) < shops.types.balcony ? 'balcony' : 'bay';
        const shop: PlannedBuilding = {
          kind: 'building', shop: type, cx, cz, tx, tz, nx, nz, yaw: Math.atan2(tx, tz),
          y0: 0, w, d, h, row: 0, district: 'commercial', seed,
          footprint: { cx, cz, ax: tx, az: tz, hu: w/2, hv: d/2 },
        };
        // Only add loose furniture on unoccupied pavement.
        const fx = x(mid, -1.05), fz = z(mid, -1.05);
        if (RENDER.streetscape && RENDER.buildingDetail >= 1 &&
            rectPoints(fx, fz, tx, tz, 1, 0.5, (u, v) => !ctx.grid.has(u, v, ROAD | DECK | TAKEN)
              && ctx.roads.clearance(u, v) >= CLEAR_GROUND)) {
          // Preserve the original reservation and RNG draw. The business supplies the actual prop.
          shop.furniture = shops.furniture[Math.floor(rnd() * shops.furniture.length)];
          rectPoints(fx, fz, tx, tz, 1, 0.5, (u, v) => ctx.grid.mark(u, v, TAKEN));
        }
        ctx.plan.buildings.push(shop);
        start += w + gap;
        left -= w + gap;
      }
    }
    start = s + step;
  }
}

// The planner emits each side in street order. Also exclude nearby types across
// block boundaries and junctions. No draws from either placement stream.
export function assignBusinesses(buildings: PlannedBuilding[]) {
  const used = new Set<string>();
  const shops = buildings.filter(b => b.shop);
  for (const [slot, b] of shops.entries()) {
    if (slot >= SIGN_CAPACITY) throw new Error('Akiba sign atlas full');
    const distance = (a: PlannedBuilding) => Math.hypot(a.cx-b.cx, a.cz-b.cz);
    const nearby = shops.slice(0, slot)
      .filter(a => distance(a) < 51 || a === shops[slot-1])
      .sort((a, c) => distance(a) - distance(c))
      .slice(0, BUSINESSES.length - 1);
    let type = Math.floor(hashUnit(b.cx, b.cz, 213) * BUSINESSES.length);
    while (nearby.some(a => a.business!.type === type)) type = (type + 1) % BUSINESSES.length;
    const name = shopName(hashUnit(b.cx, b.cz, 214), used);
    used.add(name);
    b.business = { type, name, slot };
  }
}

export function shoppingStreet(ctx: Ctx, e: CompiledEdge, seed: number) {
  const tl = edgeThickness(ctx.route, e, -1), tr = edgeThickness(ctx.route, e, 1);
  const frame = (s: number) => edgeFrame(e, s, tl, tr);
  const rnd = seededRandom(seed ^ Math.floor(hashUnit(e.px[0], e.pz[0], 39) * 0xffffffff));
  for (const side of [-1, 1]) {
    const [min, max] = shops.block;
    for (let s = OPEN_END_MARGIN; s < e.length - OPEN_END_MARGIN;) {
      const end = Math.min(e.length - OPEN_END_MARGIN, s + min + rnd() * (max - min) - shops.alley);
      // Approximate bends with short straight runs so the inner row never cuts the corner.
      const a = frame(s), b = frame(end);
      const finish = a.tx * b.tx + a.tz * b.tz < 0.99 ? Math.min(s + 14, end) : end;
      if (rnd() < shops.density) terrace(ctx, a, frame(finish), side, rnd);
      s = finish + (finish < end ? 0 : shops.alley);
    }

    if (!RENDER.streetscape || RENDER.buildingDetail < 1) continue;
    let previous: PlannedPole | undefined;
    for (let s = 8; s < e.length - OPEN_END_MARGIN; s += shops.spacing) {
      for (const delta of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
        if (s + delta > e.length - OPEN_END_MARGIN) continue;
        const p = frame(s + delta);
        const r = side * ((side > 0 ? p.rightOuter : p.leftOuter) + 1.45);
        const x = p.x + p.rx * r, z = p.z + p.rz * r;
        if (ctx.grid.has(x, z, TAKEN | ROAD | POLE | DECK) || ctx.roads.clearance(x, z) < 1.0) continue;
        if (ctx.plan.buildings.some(b => b.shop &&
            Math.abs((x-b.cx)*b.tx + (z-b.cz)*b.tz) < b.w/2 + 0.2 &&
            Math.abs((x-b.cx)*b.nx + (z-b.cz)*b.nz) < b.d/2 + 1.9)) continue;
        const pole: PlannedPole = { x, z, yaw: Math.atan2(p.tx, p.tz) };
        if (previous && Math.hypot(x - previous.x, z - previous.z) < 34) {
          const start = previous;
          // Break the run before a wire would pass through a pier or gallery.
          const crosses = ctx.plan.overheads.some(({ span }) => {
            if (!span.akiba) return false;
            const along = (p: PlannedPole) => (p.x - span.x)*span.rz - (p.z - span.z)*span.rx;
            return along(start)*along(pole) <= 0;
          });
          if (!crosses) pole.from = { x: start.x, z: start.z, yaw: start.yaw };
        }
        ctx.plan.poles.push(pole);
        ctx.grid.mark(x, z, TAKEN);
        previous = pole;
        break;
      }
    }
  }
}

// Reuse the footprint but never mutate the original plot (the styling replay needs its height).
export function akibaPlot(ctx: Ctx, b: PlannedBuilding): PlannedBuilding[] {
  if (!b.row) {
    return b.district === 'commercial' && shoppingAt(ctx, b.cx - b.nx*b.d/2, b.cz - b.nz*b.d/2) ? [] : [b];
  }
  if (b.row === 1) return ctx.shoppingBackRows.has(b) ? [midrise(b)] : [b];
  const near = ctx.roads.nearest(b.cx, b.cz, 650);
  if (!near) return [b];
  const e = ctx.route.compiledEdges[near.edge];
  if (!isShoppingStreet(e.id, e.definition.district, ctx.passes)) return [b];

  // Include the near side of a large plot. Keep the distant continuation of the two
  // sightlines low too, without changing the downtown cluster or authored landmarks.
  const distance = Math.hypot(near.x - b.cx, near.z - b.cz);
  const vista = ctx.route.definition.shopVistas;
  const inVista = vista && (
    (b.cz < vista.north[1] && Math.abs(b.cx-vista.north[0]) < vista.halfWidth + distance*0.09) ||
    (b.cx > vista.east[0] && Math.abs(b.cz-vista.east[1]) < vista.halfWidth + distance*0.09));
  if (distance > 70 + Math.max(near.lo, near.ro) + Math.max(b.w, b.d)/2 && !inVista) return [b];
  return [midrise(b)];
}

function midrise(b: PlannedBuilding): PlannedBuilding {
  const seed = hashUnit(b.cx, b.cz, 173);
  return { ...b, midrise: seed < 0.55 ? 'flats' : 'office', seed,
    h: FLOOR * (6 + Math.floor(hashUnit(b.cx, b.cz, 174) * 7)) };
}

export function shopCorners(ctx: Ctx) {
  for (const { kind, x: cx, z: cz } of ctx.route.definition.shopCorners ?? []) {
    // The main face looks into the approach. +t is the second shopfront.
    const plaza = kind === 'plaza';
    const tx = plaza ? 1 : 0, tz = plaza ? 0 : -1;
    const nx = -tz, nz = -tx;
    const reach = plaza ? 13 : 3;
    const x = cx - nx*reach/2, z = cz - nz*reach/2;
    const hu = 9, hv = 6 + reach/2;
    if (!rectPoints(x, z, tx, tz, hu, hv, (u, v) =>
      !ctx.grid.has(u, v, ROAD | DECK | TAKEN) && ctx.roads.clearance(u, v) >= CLEAR_GROUND)) {
      ctx.plan.warnings.push('No clear footprint for ' + kind);
      continue;
    }
    claim(ctx.grid, x, z, tx, tz, hu, hv);
    ctx.plan.buildings.push({
      kind: 'building', shop: 'corner', corner: kind, cx, cz, tx, tz, nx, nz,
      yaw: Math.atan2(tx, tz), y0: 0, w: 12, d: 12, h: FLOOR*(plaza ? 6 : 8),
      row: 0, district: 'commercial', seed: plaza ? 0.32 : 0.09,
      footprint: { cx: x, cz: z, ax: tx, az: tz, hu, hv },
    });
  }
}
