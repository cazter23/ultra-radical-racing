import { claim, type Ctx, type PlannedBuilding } from '../cityPlanning';
import { rebuiltAt } from './boulevard';

export function waterfrontPlot(ctx: Ctx, b: PlannedBuilding) {
  if (!ctx.route.definition.waterfrontArea || b.tower || b.midrise || b.shop) return [b];
  return rebuiltAt(ctx, b.cx, b.cz, b.row === 2 ? 600 : 100) === 'waterfront' ? [] : [b];
}

export function waterfront(ctx: Ctx) {
  const area = ctx.route.definition.waterfrontArea;
  if (!area) return;
  ctx.plan.promenade = area;
  for (const [x,z,w,d,yaw] of area.lots) claim(ctx.grid,x,z,Math.cos(yaw),-Math.sin(yaw),w/2,d/2);
  // The piers and marina already occupy reserved water.
  ctx.plan.props = ctx.plan.props.filter(p => p.kind === 'signal' || p.kind === 'chevron' ||
    rebuiltAt(ctx, p.x, p.z, 40) !== 'waterfront');
}
