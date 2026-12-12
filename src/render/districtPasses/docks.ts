import { claim, type Ctx, type PlannedBuilding } from '../cityPlanning';
import { rebuiltAt } from './boulevard';

export function docksPlot(ctx: Ctx, b: PlannedBuilding) {
  if (!ctx.route.definition.docksArea || b.tower || b.midrise || b.shop) return [b];
  return b.district === 'industrial' || rebuiltAt(ctx, b.cx, b.cz, b.row === 2 ? 600 : 100) === 'industrial' ? [] : [b];
}

export function docks(ctx: Ctx) {
  const area = ctx.route.definition.docksArea;
  if (!area) return;
  ctx.plan.docks = area;
  reserveDocks(ctx);
  ctx.plan.props = ctx.plan.props.filter(p => p.kind === 'signal' || p.kind === 'chevron' ||
    rebuiltAt(ctx, p.x, p.z, 40) !== 'industrial');
}

export function reserveDocks(ctx: Ctx) {
  const area = ctx.plan.docks;
  if (!area) return;
  for (const [x,z,rows,heights] of area.blocks) {
    claim(ctx.grid,x+1.4*(rows-1),z+6.2*(heights.length-1),1,0,1.4*rows,6.2*heights.length);
  }
  for (const [x,z,w,d,yaw] of area.lots) claim(ctx.grid,x,z,Math.cos(yaw),-Math.sin(yaw),w/2,d/2);
  for (const [x,z] of area.cranes) claim(ctx.grid,x,z,1,0,10,10);
  claim(ctx.grid,...area.lighthouse,1,0,5,5);
  claim(ctx.grid,...area.gate,1,0,10,2);
}
