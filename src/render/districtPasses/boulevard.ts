import { FLOOR, rebuiltDistrict } from '../districts';
import { RENDER } from '../renderConfig';
import { DECK, ROAD, TAKEN, rectPoints } from '../cityGrid';
import { hashUnit, type PlannedBuilding, type Ctx, claim } from '../cityPlanning';

export function rebuiltAt(ctx: Ctx, x: number, z: number, radius: number) {
  if (!RENDER.cityDistricts) return;
  const near = ctx.roads.nearest(x, z, radius);
  if (!near) return;
  const edge = ctx.route.compiledEdges[near.edge];
  return rebuiltDistrict(edge.id, edge.length - near.u);
}

export function boulevardPlot(ctx: Ctx, b: PlannedBuilding): PlannedBuilding[] {
  const area = ctx.route.definition.startArea;
  if (!area || b.shop || b.midrise || rebuiltAt(ctx, b.cx, b.cz, 200) !== 'downtown') return [b];
  if (!b.row) return []; // Re-plat the street wall around the concourse and plaza.
  if (b.row === 2 && (b.cx > area.skyline.east || b.cz < area.skyline.north)) return [b];
  const cluster = b.cz < area.skyline.cluster;
  const seed = hashUnit(b.cx, b.cz, 211);
  const floors = cluster ? 30 + Math.floor(seed*17) : 21 + Math.floor(seed*12) - Math.round(b.cz/35);
  return [{ ...b, seed, tower: 'office', h: floors*FLOOR }];
}

export function boulevard(ctx: Ctx) {
  const { plan, grid } = ctx;
  const area = ctx.route.definition.startArea;
  if (!area) return;
  const { street } = area;
  plan.boulevard = true;
  const bridge = plan.overheads.find(o => o.kind === 'skytube' && o.authored);
  if (bridge) bridge.span.clearanceY = 9.725;
  // Lots along the axis face inwards. Transverse lots close the view beyond J1-N.
  function lot(x: number, z: number, w: number, d: number, floors: number, transverse = false) {
    const tx = transverse ? 1 : 0, tz = transverse ? 0 : 1;
    const nx = transverse ? 0 : Math.sign(x), nz = transverse ? -1 : 0;
    const seed = hashUnit(x, z, 212);
    const row = floors > 35 ? 2 : 0;
    if (row && RENDER.cityLayers < 2) return;
    if (!rectPoints(x, z, tx, tz, w/2, d/2, (u, v) => !grid.has(u, v, ROAD | DECK | TAKEN))) return;
    claim(grid, x, z, tx, tz, w/2, d/2);
    plan.buildings.push({
      kind: 'building', tower: seed < 0.4 ? 'hotel' : 'office', district: 'downtown',
      cx: x, cz: z, w, d, h: floors*FLOOR, tx, tz, nx, nz, yaw: Math.atan2(tx, tz), y0: 0, seed, row,
      footprint: { cx: x, cz: z, ax: tx, az: tz, hu: w/2, hv: d/2 },
    });
  }
  for (const plot of area.lots) lot(...plot);
  // Reserve the concourse, the sponsor portal and the civic square for subsequent passes.
  claim(grid, ...area.stand, 0, 1, 36, 4.4);
  claim(grid, ...area.portal, 1, 0, 4.3, 0.5);
  claim(grid, ...area.square, 1, 0, 10, 6.5);
  // Replace the scattered kerb dressing only along the rebuilt straight.
  const outside = (p: { x: number; z: number }) => Math.abs(p.x) > street.halfWidth || p.z < street.from || p.z > street.to;
  plan.props = plan.props.filter(outside);
  plan.lamps = plan.lamps.filter(outside);
  for (const {side, lamps, trees} of area.rows) {
    for (const z of lamps) {
      plan.lamps.push({ banner: area.banners[z], x: side*street.lampX, z, y0: 0, nx: side, nz: 0, reach: 3, yaw: 0, hex: 0xfff8e9 });
    }
    if (!RENDER.streetscape || RENDER.buildingDetail < 1) continue;
    for (const z of trees) {
      plan.props.push({ kind: 'tree', x: side*street.treeX, y0: 0, z, yaw: 0, scale: 1.25 });
    }
    for (const z of street.shelters) plan.props.push({ kind: 'shelter', x: side*street.treeX, y0: 0, z, tx: 0, tz: side, yaw: 0 });
  }
}
