import { claim } from '../cityPlanning';
import type { DistrictPassPipeline } from '../circuitPlanRegistry';
import { DISTRICT_PASSES, edgeHasPass, isShoppingStreet } from '../districts';
import { RENDER } from '../renderConfig';
import { akibaPlot, shoppingAt, shopCorners, shoppingStreet, assignBusinesses } from './akiba';
import { docksPlot, docks, reserveDocks } from './docks';
import { stationPlot, station } from './station';
import { skyway } from './skyway';
import { waterfrontPlot, waterfront } from './waterfront';
import { rebuiltAt, boulevard, boulevardPlot, reserveBoulevard } from './boulevard';

export const shinkaiDistrictPasses: DistrictPassPipeline = {
  shoppingAt,
  rebuiltAt,
  prepare(ctx, options) {
    const { route, plan, grid } = ctx;
    const passBuilders = {
      akiba: {
        replace: akibaPlot,
        fill() {
          shopCorners(ctx);
          for (const edge of route.compiledEdges) {
            if (isShoppingStreet(edge.id, edge.definition.district, ctx.passes)) shoppingStreet(ctx, edge, options.seed ?? RENDER.citySeed);
          }
          assignBusinesses(plan.buildings);
        },
      },
      boulevard: { replace: boulevardPlot, fill: () => boulevard(ctx) },
      docks: { replace: docksPlot, fill: () => docks(ctx) },
      waterfront: { replace: waterfrontPlot, fill: () => waterfront(ctx) },
      station: { replace: stationPlot, fill: () => station(ctx) },
      skyway: { fill: () => skyway(ctx) },
    };
    const active = DISTRICT_PASSES.filter(pass =>
      RENDER.cityDistricts && route.compiledEdges.some(edge => edgeHasPass(edge.id, pass, 0, ctx.passes)));
    if (!active.length) return;
    const reserved = grid.bits.slice();

    return dressStreets => {
      plan.originalPlots = plan.buildings;
      // Each pass sees all earlier districts at their original placement time.
      // Restore infrastructure, then re-claim surviving plots before filling vacancies.
      for (const pass of active) {
        // The legacy street slot counter spans districts. Finish it on the D1 grid.
        if (pass === 'boulevard') dressStreets();
        const entry = passBuilders[pass];
        // Additive passes keep the preceding pass's occupancy, including non-building lots.
        if (!('replace' in entry)) {
          entry.fill();
          continue;
        }
        grid.bits.set(reserved);
        const { replace, fill } = entry;
        plan.buildings = plan.buildings.flatMap(b => replace(ctx, b));
        for (const { footprint: f } of [...plan.buildings, ...plan.landmarks]) {
          claim(grid, f.cx, f.cz, f.ax, f.az, f.hu, f.hv);
        }
        reserveBoulevard(ctx);
        reserveDocks(ctx);
        if (plan.promenade) {
          for (const [x,z,w,d,yaw] of plan.promenade.lots) claim(grid,x,z,Math.cos(yaw),-Math.sin(yaw),w/2,d/2);
        }
        fill();
      }
      if (!active.includes('boulevard')) dressStreets();
    };
  },
};
