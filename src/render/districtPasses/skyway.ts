import { claim, type Ctx, type RoofKit } from '../cityPlanning';
import { FLOOR, rebuiltPass } from '../districts';

export function skyway({route,plan,grid,passes}: Ctx) {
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

  const corridor = area.corridor;
  if (corridor) {
    const startLots = route.definition.startArea?.lots;
    const corridorEdges = corridor.edges.map(id => route.edgeById(id)).filter((e): e is NonNullable<typeof e> => !!e);
    const maxBandDist = corridor.bands[corridor.bands.length - 1]?.maxDist ?? 0;
    plan.buildings = plan.buildings.map(b => {
      if (b.shop || b.midrise || b.kind !== 'building') return b;
      if (startLots?.some(([u, v]) => b.cx === u && b.cz === v)) return b;
      let dist = Infinity;
      let deckY = -Infinity;
      for (const e of corridorEdges) {
        for (let i = 0; i < e.sampleCount; i++) {
          if (e.py[i] < corridor.minDeckY) continue;
          const halfW = Math.max(Math.abs(e.leftRibbonOffsets[i]), Math.abs(e.rightRibbonOffsets[i]));
          const d = Math.max(0, Math.hypot(e.px[i] - b.cx, e.pz[i] - b.cz) - halfW);
          if (d < dist) {
            dist = d;
            deckY = e.py[i];
          }
        }
      }
      if (dist > maxBandDist) return b;
      const band = corridor.bands.find(bd => dist <= bd.maxDist);
      if (!band) return b;
      const [minF, maxF] = band.floors;
      const capF = band.maxAboveDeck !== undefined
        ? Math.min(maxF, Math.floor((deckY + band.maxAboveDeck) / FLOOR))
        : maxF;
      const loF = Math.min(minF, capF);
      const floors = loF + Math.floor(b.seed * (capF - loF + 1));
      const h = floors * FLOOR;
      if (b.h <= h) return b;
      return {
        ...b,
        district: b.district ?? 'downtown',
        tower: b.tower ?? (b.seed < 0.32 ? 'hotel' : 'office'),
        plainRoof: true,
        h,
      };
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
  const edges = route.compiledEdges.filter(e => rebuiltPass(e.id, 0, passes) === 'skyway');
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
    const scale = b.plainRoof ? 0.8 : 1;
    roofs.push({x,z,y,w:w*scale,d:d*scale,yaw:b.yaw-Math.PI/2});
  }
  plan.roofs = roofs;
}
