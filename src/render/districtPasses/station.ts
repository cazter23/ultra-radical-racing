import type { StationArea } from '../../track/route';
import { claim, hashUnit, type Ctx, type PlannedBuilding } from '../cityPlanning';
import { FLOOR } from '../districts';

// The station forecourt also reaches plots fronting the side street at the junction.
function lots(a: StationArea): [number,number,number,number][] {
  return [[...a.hall, 13, 41], [...a.terminal, 13, 21], [...a.plaza, 10, 10], [...a.store, 11, 19]];
}

export function stationPlot(ctx: Ctx, b: PlannedBuilding) {
  const area = ctx.route.definition.stationArea;
  if (!area || b.tower || b.shop || b.midrise || b.district !== 'commercial') return [b];
  const plots = lots(area);
  for (const [x,z,w,d,yaw] of area.offices) {
    const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
    plots.push([x,z,(w*s+d*c)/2,(w*c+d*s)/2]);
  }
  const { cx,cz,ax,az,hu,hv } = b.footprint;
  const dx = Math.abs(ax)*hu + Math.abs(az)*hv;
  const dz = Math.abs(az)*hu + Math.abs(ax)*hv;
  return plots.some(([x,z,u,v]) => Math.abs(x-cx)<u+dx+1 && Math.abs(z-cz)<v+dz+1) ? [] : [b];
}

export function station({route,grid,plan}: Ctx) {
  const area = route.definition.stationArea;
  if (!area) return;
  plan.station = area;
  const sites = lots(area);
  for (const [x,z,u,v] of sites) claim(grid,x,z,1,0,u,v);
  const outside = (p: {x:number; z:number}) =>
    !sites.some(([x,z,u,v]) => Math.abs(x-p.x)<u+1 && Math.abs(z-p.z)<v+1);
  plan.props = plan.props.filter(p => p.kind === 'signal' || outside(p));
  plan.lamps = plan.lamps.filter(outside);
  plan.offices = area.offices.map(([cx,cz,w,d,yaw,floors]) => {
    const tx = Math.sin(yaw), tz = Math.cos(yaw);
    claim(grid,cx,cz,tx,tz,w/2,d/2);
    return {
      kind:'building', tower:'office', district:'commercial', row:0, y0:0,
      cx,cz,w,d,yaw,tx,tz,nx:tz,nz:-tx,h:floors*FLOOR,seed:hashUnit(cx,cz,271)*0.65,
      footprint:{cx,cz,ax:tx,az:tz,hu:w/2,hv:d/2},
    };
  });
}
