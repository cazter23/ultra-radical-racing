import { claim, type Ctx, type RoofKit } from '../cityPlanning';
import { rebuiltPass } from '../districts';

export function skyway({route,plan,grid}: Ctx) {
  const area = route.definition.skywayArea;
  if (!area) return;
  const tunnel = plan.tunnels.find(t => t.authored && t.edgeId === area.tunnel);
  const edge = route.edgeById(area.tunnel);
  if (edge && tunnel) {
    plan.portals = ([-1,1] as const).map(end => {
      const frame = tunnel.frames[end < 0 ? 0 : tunnel.frames.length-1];
      const u = (frame.x-edge.px[0])*frame.tx + (frame.z-edge.pz[0])*frame.tz;
      return { frame, end, name:area.name, lanes:edge.profileAt(u).lanes.map(l => l.centre) };
    });
  }

  const roofs: RoofKit[] = [];
  for (const [x,z,w,d,y,brand] of area.wings) {
    const near = plan.roads.nearest(x,z,120);
    if (!near) continue;
    claim(grid,x,z,1,0,w/2,d/2);
    roofs.push({x,z,w,d,y,brand,wing:true,yaw:Math.atan2(near.x-x,near.z-z)});
  }
  // Shops and midrises already have their own tank or condenser kit.
  const edges = route.compiledEdges.filter(e => rebuiltPass(e.id) === 'skyway');
  for (const b of plan.buildings) {
    if (b.shop || b.midrise || b.kind !== 'building') continue;
    const {cx:x,cz:z,h:y,w,d} = b;
    let distance = 120;
    let elevation = -Infinity;
    for (const e of edges) {
      for (let i=0;i<e.sampleCount;i++) {
        const r = Math.hypot(e.px[i]-x,e.pz[i]-z);
        if (r < distance) {
          distance = r;
          elevation = e.py[i];
        }
      }
    }
    if (y > elevation+20) continue;
    roofs.push({x,z,y,w,d,yaw:b.yaw-Math.PI/2});
  }
  plan.roofs = roofs;
}
