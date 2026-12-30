import { emitAkibaCrossing, emitBoulevard, emitPromenadeBridge } from '../buildingKit';
import { createShinkaiCityActivity } from '../cityActivity';
import type { CircuitArtPlugin } from '../circuitArtRegistry';
import type { PlannedBuilding } from '../cityPlanning';
import { buildShinkaiDynamicGroup, emitShinkaiGroundsAndScenes } from '../districtPasses/shinkaiScenes';
import { futureArchitecture, futureSites } from '../futureArchitecture';
import { meetCars } from '../meetCars';
import { crowdMesh, spectators } from '../meetPeople';
import { meetProps } from '../meetProps';
import {
  expresswayInfrastructure,
  smartInfrastructure,
  upgradedUtilityIndices,
} from '../smartInfrastructure';
import { pixelShop, streetCulture } from '../streetCulture';
import { createShinkaiTransitRig, emitAkibaRailViaduct } from '../transitArt';
import { apexLab, tuningGarages } from '../tuningGarages';

export const shinkaiArtPlugin: CircuitArtPlugin = {
  id: 'shinkai-bay',
  splitHarbourDynamic: true,

  emitOverhead(batches, overhead, area) {
    if (area && overhead.kind === 'skytube' && overhead.authored) {
      emitPromenadeBridge(batches, overhead);
      return true;
    }
    if (overhead.kind === 'skytube') return false;
    if (overhead.span.akiba && overhead.kind === 'monorail') {
      emitAkibaRailViaduct(batches, overhead);
      return true;
    }
    if (overhead.span.akiba) {
      emitAkibaCrossing(batches, overhead);
      return true;
    }
    return false;
  },

  prepareBuildings(plan, area) {
    const { sites, replaced } = futureSites(plan);
    const lab = area ? apexLab(plan) : undefined;
    const garage = area ? pixelShop(plan) : undefined;
    const legacyExcluded = lab ? new Set<PlannedBuilding>([lab]) : undefined;
    const customExcluded = lab || garage
      ? new Set<PlannedBuilding>([lab, garage].filter((b): b is PlannedBuilding => Boolean(b)))
      : undefined;
    return { sites, replaced, legacyExcluded, customExcluded };
  },

  emitBoulevard(batches, area) {
    emitBoulevard(batches, area);
  },

  filterDecor(decorPlan, route, cityPlan) {
    const area = cityPlan.boulevard ? route.definition.startArea : undefined;
    if (!area) return;
    // Keep the original M7 reservations, but leave the spectator pavement open.
    decorPlan.props = decorPlan.props.filter(
      p => Math.abs(p.x) > area.street.lampX || p.z < area.street.from || p.z > area.street.to,
    );
    const upgradeSet = upgradedUtilityIndices(decorPlan);
    const upgradedUtilities = decorPlan.props.filter((_, i) => upgradeSet.has(i));
    decorPlan.props = decorPlan.props.filter((_, i) => !upgradeSet.has(i));
    return upgradedUtilities;
  },

  emitKit(batches, route, low, plan) {
    emitShinkaiGroundsAndScenes(batches, route, plan, low);
  },

  attachDynamic({ group, plan, route, motion, decorPlan, start, low, area, sites, upgradedUtilities }) {
    if (sites.length) group.add(futureArchitecture(sites, motion.clock, low));
    if (!area) return false;
    const people = crowdMesh(spectators(area, plan.overheads.find(o => o.kind === 'skytube'), low), low);
    const culture = streetCulture(plan, area, motion.clock, low, start);
    const garages = tuningGarages(plan, route, motion.clock, low);
    const infra = smartInfrastructure(plan, route, decorPlan, upgradedUtilities, motion.clock, low);
    motion.parked = meetCars(area, [...culture.cars, ...garages.cars]);
    const shinkaiDyn = buildShinkaiDynamicGroup(motion.clock, low, motion.lapMode);
    group.add(people, ...motion.parked, meetProps(area), culture.mesh, garages.group, infra, shinkaiDyn);
    group.userData.crowdState = people.userData.crowdState;
    return true;
  },

  createMotionRig(group, _route, low, ctx) {
    return createShinkaiTransitRig(group, ctx!.plan, low, ctx?.skywayEdgeId);
  },

  createActivityRig(group, plan, clock, area, startZ, waterY, low) {
    if (low) return undefined;
    return createShinkaiCityActivity(group, plan, clock, area, startZ, waterY);
  },

  setupExpresswayTunnel(group, frames, clock, low) {
    expresswayInfrastructure(group, frames, clock, low);
    return true;
  },
};
