import { streetCulture, pixelShop } from './streetCulture';
import { apexLab, tuningGarages } from './tuningGarages';
import { smartInfrastructure, upgradedUtilityIndices } from './smartInfrastructure';
import { futureArchitecture, futureSites } from './futureArchitecture';
import { cityMotion } from './cityMotion';
import { festivalArt, festivalPose, startFestival } from './startFestival';
import { crowdMesh, spectators } from './meetPeople';
import { meetCars } from './meetCars';
import { stationMesh } from './stationArt';
import { Harbour, harbourGeometry, harbourMesh } from './harbourArt';
import { meetProps } from './meetProps';
// Browser-side emitter for the 3D network city (C1a-4): turns a Node-safe `NetworkCityPlan`
// (cityPlan.ts) into city-kit batches and one pavement mesh. Visual only: no colliders, nothing the
// fixed step reads. Flat routes never come here (city.ts keeps its own flat placer).
import * as THREE from 'three';
import { emitBoulevard, emitPromenadeBridge, towerLooks, emitTower, emitAkibaCrossing, emitMidrise, emitPole, emitShop } from './buildingKit';
import { RENDER } from './renderConfig';
import { glow } from '../track/trackMesh';
import type { NetworkRoute } from '../track/NetworkRoute';
import { cityDecoratorFor } from '../tracks/registry';
import { cityAccent, seeded } from './buildingMaterials';
import { emitNeoTokyoBuilding, emitTransitSkytube, NEON_PALETTE } from './buildingPrefabs';
import { assembleCityGroup, createCityBatches, type CityBatches, type CityKitResources } from './cityKit';
import { emitLandmark } from './landmarks';
import {
  emitCornerChevron,
  emitPalmTree,
  emitSidewalkGuardrail,
  emitStreetTree,
  emitTrafficSignal,
  emitTransitShelter,
} from './streetscape';
import { emitHarbourIndustrialYard, emitMonorailViaduct, emitNeonTunnel, emitPedestrianSkybridge } from './infrastructure';
import { emitAkibaRailViaduct } from './transitArt';
import { emitArashiKit, reserveArashi } from './arashiKit';
import { emitKuroganeKit, reserveKurogane } from './kuroganeKit';
import { emitMinatoKit, reserveMinato } from './minatoKit';
import { emitYotsubaKit, reserveYotsuba } from './yotsubaKit';
import { emitTatsumiKit, reserveTatsumi } from './tatsumiKit';
import { emitSakuragiKit, reserveSakuragi } from './sakuragiKit';
import { emitKazanKit, reserveKazan } from './kazanKit';
import { kuroganePaddockCars, kuroganeSpectators } from './districtPasses/kuroganePaddock';
import { kuroganeOverlookCars } from './districtPasses/kuroganeRidge';
import { minatoCustomsCars, minatoSpectators } from './districtPasses/minatoInterchange';
import { yotsubaPlazaCars, yotsubaSpectators } from './districtPasses/yotsubaConcourse';
import { planNetworkCity, type NetworkCityPlan, type NetworkCityPlanOptions, type PavementStrip } from './cityPlan';
import { createNetworkDecor, type DecorProp } from './networkDecor';

/** Salt so the emitter's styling stream never aliases the planner's plot stream. */
const EMIT_SALT = 0x5c17a4;

const neon = (rnd: () => number, x: number, z: number) =>
  cityAccent(NEON_PALETTE[Math.floor(rnd() * NEON_PALETTE.length)], RENDER.neonBrightness * 0.9 * (0.85 + rnd() * 0.3), x, z);

export interface NetworkCityOptions extends NetworkCityPlanOptions {
  /**
   * C1a-5 hook: called after every planned item is emitted and before the group is assembled, so the
   * city pack can add junction markings, barricade props, viaduct kit pieces or signage into the same
   * instanced batches (no extra draw calls), using the plan's stubs, piers and occupancy grid.
   */
  decorate?: (batches: CityBatches, plan: NetworkCityPlan, route: NetworkRoute) => void;
}

function emitPlan(batches: CityBatches, plan: NetworkCityPlan, rnd: () => number, route: NetworkRoute) {
  const decorator = cityDecoratorFor(route.definition);
  const shinkai = decorator === 'shinkai-bay';
  const kurogane = decorator === 'kurogane-ridge';
  const minato = decorator === 'minato-interchange';
  const arashi = decorator === 'arashi-dam';
  const yotsuba = decorator === 'yotsuba-metro';
  const sakuragi = decorator === 'sakuragi-canal';
  const kazan = decorator === 'kazan-steelworks';
  const area = plan.boulevard ? route.definition.startArea : undefined;
  // Tunnels (authored edge.tunnels with true 3D frames, or a guessed showcase tunnel). Authored tunnels get
  // the M4 architectural portals and a lane board with one arrow per lane (C1a-5).
  for (const t of plan.tunnels) {
    if (arashi && t.edgeId === 'damTunnelWest') continue;
    if (kazan && t.edgeId === 'slagTunnel') continue;
    if (!t.authored || !t.edgeId) {
      emitNeonTunnel(batches, t.frames, 0x00e8ff, 0xff36c6);
      continue;
    }
    if (plan.portals && t.edgeId === route.definition.skywayArea?.tunnel) {
      emitNeonTunnel(batches,t.frames,0x64eaff,0xfff3d9,{portalStyle:'external'});
      continue;
    }
    const e = route.edgeById(t.edgeId);
    const laneCount = e ? e.profileAt(e.length / 2).lanes.length : 3;
    emitNeonTunnel(batches, t.frames, 0x00e8ff, 0xff36c6, { portalStyle: 'architectural', laneCount });
  }

  // Overhead spans.
  for (const o of plan.overheads) {
    if (shinkai && area && o.kind === 'skytube' && o.authored) emitPromenadeBridge(batches, o);
    else if (o.kind === 'skytube') emitTransitSkytube(batches, o.span);
    else if (shinkai && o.span.akiba && o.kind === 'monorail') emitAkibaRailViaduct(batches, o);
    else if (shinkai && o.span.akiba) emitAkibaCrossing(batches, o);
    else if (o.kind === 'monorail') emitMonorailViaduct(batches, o.span);
    else emitPedestrianSkybridge(batches, o.span);
  }

  // Sign gantries (open steel trusses matching M6b fork gantries, never flat black slabs).
  const tiles = route.definition.guessedGantries || ([0, 1, 2, 3] as const);
  for (const g of plan.gantries) {
    const H = g.height;
    for (const [px, pz] of g.pillars) batches.trusses.push({ x: px, y: H / 2, z: pz, yaw: g.yaw, sx: 0.72, sy: H, sz: 0.72 });
    const mid = (g.R - g.L) / 2;
    const span = g.L + g.R;
    batches.trusses.push({ x: g.x + g.rx * mid, y: H, z: g.z + g.rz * mid, yaw: g.yaw, sx: span + 0.8, sy: 0.85, sz: 0.72 });
    batches.glow.push({ x: g.x + g.rx * mid, y: H - 0.5, z: g.z + g.rz * mid, yaw: g.yaw, sx: span, sy: 0.12, sz: 0.14, color: neon(rnd, g.x, g.z) });
    const panels = span > 32 ? 3 : 2;
    for (let k = 0; k < panels; k++) {
      const lat = -g.L + 2.5 + ((span - 5) * (k + 0.5)) / panels;
      batches.gantrySigns.push({
        x: g.x + g.rx * lat,
        y: H - 1.65,
        z: g.z + g.rz * lat,
        yaw: g.yaw,
        sx: Math.min(5.6, span / panels - 1.1),
        sy: 1.95,
        sz: 0.18,
        variant: tiles[(g.index * 2 + k) % tiles.length],
      });
    }
  }

  // Street lamps.
  for (const l of plan.lamps) {
    const H = 8.5;
    if (l.banner !== undefined) {
      const colors = [0x00e5ff,0xff246a,0xffda28,0x101b38,0xff246a];
      // Stagger the cloth strips to give each pennant a cut tail.
      for (let i=0;i<6;i++) {
        const sx = 2.3-Math.abs(i-2.5)*0.28;
        batches.containers.push({x:l.x+l.nx*sx/2,y:7.8-i*0.25,z:l.z,sx,sy:0.26,sz:0.07,yaw:0,
          color:new THREE.Color(i===4 ? 0xfff8e9 : colors[l.banner])});
        batches.containers.push({x:l.x,y:1.7+i*0.22,z:l.z,sx:0.25,sy:0.15,sz:0.25,yaw:i,
          color:new THREE.Color(colors[i%5])});
      }
    }
    const arm = l.reach + 1.1;
    batches.dark.push({ x: l.x, y: l.y0 + H / 2, z: l.z, yaw: l.yaw, sx: 0.22, sy: H, sz: 0.22 });
    batches.dark.push({ x: l.x - l.nx * (arm / 2), y: l.y0 + H - 0.1, z: l.z - l.nz * (arm / 2), yaw: l.yaw, sx: arm, sy: 0.15, sz: 0.15 });
    const hx = l.x - l.nx * (arm - 0.5);
    const hz = l.z - l.nz * (arm - 0.5);
    batches.glow.push({ x: hx, y: l.y0 + H - 0.28, z: hz, yaw: l.yaw, sx: 1, sy: 0.16, sz: 0.45, color: glow(l.hex, RENDER.lampBrightness) });
    batches.pools.push({ x: hx, y: l.y0 + 0.05, z: hz, yaw: l.yaw, sx: 16, sy: 1, sz: 16, color: new THREE.Color(l.hex).multiplyScalar(RENDER.lampPoolStrength) });
  }

  // Buildings: street rows, back rows and skyline, in plan order.
  // Legacy prefabs consume a variable number of draws. Replay replaced lots into
  // scratch batches so every subsequent district keeps its exact styling seed.
  const { sites, replaced } = shinkai ? futureSites(plan) : { sites: [], replaced: new Set() };
  const lab = shinkai && area ? apexLab(plan) : undefined;
  const retained = new Set(plan.buildings.filter(b=>!replaced.has(b) && b!==lab));
  const scratch = createCityBatches();
  for (const b of plan.originalPlots ?? plan.buildings) {
    if (b.kind === 'yard') {
      if (retained.has(b)) emitHarbourIndustrialYard(batches, { cx: b.cx, y0: b.y0, cz: b.cz, yaw: b.yaw, tx: b.tx, tz: b.tz, nx: b.nx, nz: b.nz, w: b.w, d: b.d, seed: b.seed });
      continue;
    }
    emitNeoTokyoBuilding(retained.has(b) ? batches : scratch, {
      archetype: b.archetype,
      style: b.style,
      cx: b.cx,
      y0: b.y0,
      cz: b.cz,
      yaw: b.yaw,
      tx: b.tx,
      tz: b.tz,
      nx: b.nx,
      nz: b.nz,
      w: b.w,
      d: b.d,
      h: b.h,
      row: b.row,
      rnd,
      district: b.district,
    });
  }

  const looks = area && towerLooks(plan.buildings,area);
  const garage = shinkai && area ? pixelShop(plan) : undefined;
  for (const b of plan.buildings) {
    if (b===garage || b===lab || replaced.has(b)) continue;
    if (b.tower && area && looks) emitTower(batches,b,area,looks.get(b)!);
    else if (b.shop) emitShop(batches, b);
    else if (b.midrise) emitMidrise(batches, b);
  }
  if (area && plan.offices) {
    const officeLooks = towerLooks(plan.offices,area);
    for (const b of plan.offices) if(!replaced.has(b)) emitTower(batches,b,area,officeLooks.get(b)!);
  }
  if (shinkai && area) emitBoulevard(batches,area);
  for (const p of plan.poles) emitPole(batches, p);

  // Hero landmarks (kurogane-ridge, minato-interchange, arashi-dam & yotsuba-metro render their bespoke towers inside their kits).
  for (const lm of plan.landmarks) {
    if ((kurogane || minato || arashi || yotsuba || sakuragi || kazan) && lm.kind === 'broadcastSpire') continue;
    emitLandmark(batches, { daylightSpire: plan.boulevard, kind: lm.kind, x: lm.x, y0: lm.y0, z: lm.z, yaw: lm.yaw, scale: lm.scale });
  }

  // Eye-level streetscape.
  const occupied = area ? [...area.meet.cars,...area.meet.tents,area.meet.truck,area.meet.booth] : [];
  for (const p of plan.props) {
    // Preserve the D2 placement stream. Leave vendor and car bays free at emission.
    if (area && p.kind === 'tree' && Math.abs(p.x) === area.street.treeX &&
        occupied.some(([x,z]) =>
          Math.sign(p.x) === Math.sign(x) && Math.abs(p.z-z)<5)) continue;
    switch (p.kind) {
      case 'palm':
        emitPalmTree(batches, p.x, p.y0, p.z, p.yaw, p.scale);
        break;
      case 'tree':
        emitStreetTree(batches, p.x, p.y0, p.z, p.yaw, p.scale);
        break;
      case 'signal':
        emitTrafficSignal(batches, p.x, p.y0, p.z, p.yaw, p.inX, p.inZ, p.arm);
        break;
      case 'shelter':
        if (!area) emitTransitShelter(batches, p.x, p.y0, p.z, p.yaw, p.tx, p.tz);
        break;
      case 'guardrail':
        emitSidewalkGuardrail(batches, p.x, p.y0, p.z, p.yaw, p.tx, p.tz, p.len);
        break;
      case 'chevron':
        emitCornerChevron(batches, p.x, p.y0, p.z, p.yaw, p.turnSign, p.hex);
        break;
    }
  }
  return sites;
}

/** One merged, upward-facing pavement mesh (y = -0.04, like the flat placer) from the plan's strips. */
function pavementGeometry(strips: readonly PavementStrip[]) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const s of strips) {
    const n = s.v.length;
    const base = pos.length / 3;
    for (let i = 0; i < n; i++) {
      pos.push(s.inner[i * 2], -0.04, s.inner[i * 2 + 1], s.outer[i * 2], -0.04, s.outer[i * 2 + 1]);
      uv.push(0, s.v[i], s.w[i] / 4, s.v[i]);
    }
    for (let i = 0; i < n - 1; i++) {
      const a = base + i * 2; // inner i
      const b = a + 1; // outer i
      const c = a + 2; // inner i+1
      const d = a + 3; // outer i+1
      // Face normal (b - a) x (c - a) must point up (+Y) for the front side.
      const ux = pos[b * 3] - pos[a * 3];
      const uz = pos[b * 3 + 2] - pos[a * 3 + 2];
      const vx = pos[c * 3] - pos[a * 3];
      const vz = pos[c * 3 + 2] - pos[a * 3 + 2];
      const ny = uz * vx - ux * vz;
      if (ny >= 0) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/**
 * Plans and assembles the city group for a NetworkRoute with `presentation: 'city'`. Network details
 * reserve their footprints before city placement and emit after planning. The circuit's decorator
 * can also opt into assets built for its specific layout.
 */
export function buildNetworkCityGroup(route: NetworkRoute, resources: CityKitResources, options: NetworkCityOptions = {}) {
  const seed = options.seed ?? RENDER.citySeed;
  const decor = createNetworkDecor(route, seed);
  const kurogane = cityDecoratorFor(route.definition) === 'kurogane-ridge';
  const minato = cityDecoratorFor(route.definition) === 'minato-interchange';
  const arashi = cityDecoratorFor(route.definition) === 'arashi-dam';
  const yotsuba = cityDecoratorFor(route.definition) === 'yotsuba-metro';
  const tatsumi = cityDecoratorFor(route.definition) === 'tatsumi-wangan';
  const sakuragi = cityDecoratorFor(route.definition) === 'sakuragi-canal';
  const kazan = cityDecoratorFor(route.definition) === 'kazan-steelworks';
  const plan = planNetworkCity(route, {
    ...options,
    reserve: (grid, roads) => {
      decor.reserve(grid, roads);
      if (kurogane) reserveKurogane(route, grid, roads);
      if (minato) reserveMinato(route, grid, roads);
      if (arashi) reserveArashi(route, grid, roads);
      if (yotsuba) reserveYotsuba(route, grid, roads);
      if (tatsumi) reserveTatsumi(route, grid, roads);
      if (sakuragi) reserveSakuragi(route, grid, roads);
      if (kazan) reserveKazan(route, grid, roads);
      options.reserve?.(grid, roads);
    },
  });
  const batches = createCityBatches();
  resources.materials.setShopSigns(plan.buildings.flatMap(b => b.business ? [b.business] : []));
  const sites=emitPlan(batches, plan, seeded((seed ^ EMIT_SALT) >>> 0), route);
  const decorator = cityDecoratorFor(route.definition);
  const shinkai = decorator === 'shinkai-bay';
  const area = plan.boulevard ? route.definition.startArea : undefined;
  let upgradedUtilities: DecorProp[] = [];
  if (shinkai && area && decor.plan) {
    // Keep the original M7 reservations, but leave the spectator pavement open.
    decor.plan.props = decor.plan.props.filter(p => Math.abs(p.x) > area.street.lampX || p.z < area.street.from || p.z > area.street.to);
    const upgradeSet = upgradedUtilityIndices(decor.plan);
    upgradedUtilities = decor.plan.props.filter((_, i) => upgradeSet.has(i));
    decor.plan.props = decor.plan.props.filter((_, i) => !upgradeSet.has(i));
  }
  if (arashi && decor.plan) {
    // Keep Arashi Dam's mountain hydro canyon free of generic urban kiosks/canopies/parked cars,
    // and clear S0 Powerhouse straight of extra floodlight masts so the Arch Dam vista stays clean.
    decor.plan.props = decor.plan.props.filter(
      p => (p.kind === 'floodlight' || p.kind === 'utility') && !(p.x > -24 && p.x < 24 && p.z > -255 && p.z < -25),
    );
  }
  if (yotsuba && decor.plan) {
    // Keep S0 concourse & S2 sunken rail cutting clear of generic sidewalk canopies/kiosks,
    // and strip generic neon canopies across S1 market storefronts & S5 plaza planters.
    decor.plan.props = decor.plan.props.filter(
      p => p.kind !== 'canopy' && !(p.x >= -20 && p.x <= 20 && p.z >= -180 && p.z <= -10) && !(p.x >= 320 && p.x <= 435 && p.z >= -340 && p.z <= -120),
    );
  }
  if (tatsumi && decor.plan) {
    // Keep East Tokyo Bay water, S3 immersed tube cutting, and S5 PA/ETC plazas clear of generic urban props,
    // and suppress generic Shinkai fork gantries (tatsumiKit authors dedicated J1/J2 Wangan split portals).
    decor.plan.forks = [];
    decor.plan.props = decor.plan.props.filter(
      p => p.kind !== 'canopy' && p.x <= 18 && !(p.x >= -525 && p.x <= -135 && p.z >= 170 && p.z <= 350),
    );
  }
  if (sakuragi && decor.plan) {
    // Keep S0 tramway, S2 Market Arcade canopy & Main Canal basin clear of generic neon canopies/kiosks.
    decor.plan.props = decor.plan.props.filter(
      p => p.kind !== 'canopy' && !(p.x >= -20 && p.x <= -8 && p.z >= -205 && p.z <= -8) && !(p.x >= 18 && p.x <= 58 && p.z >= -30 && p.z <= 155),
    );
  }
  if (kazan && decor.plan) {
    // Keep Kazan Steelworks & open-pit quarry free of generic urban kiosks/canopies/parked cars & floating rim masts.
    decor.plan.props = decor.plan.props.filter(
      p => (p.kind === 'floodlight' || p.kind === 'utility')
        && !(p.x > -24 && p.x < 24 && p.z > -255 && p.z < -20)
        && !(p.x >= -520 && p.x <= 20 && p.z >= 100 && p.z <= 580),
    );
  }
  const low = RENDER.gfxPreset === 'low';
  decor.decorate(batches, plan);
  if (kurogane) emitKuroganeKit(batches, route, low, plan);
  if (minato) emitMinatoKit(batches, route, low, plan);
  if (arashi) emitArashiKit(batches, route, low, plan);
  if (yotsuba) emitYotsubaKit(batches, route, low, plan);
  if (tatsumi) emitTatsumiKit(batches, route, low, plan);
  if (sakuragi) emitSakuragiKit(batches, route, low, plan);
  if (kazan) emitKazanKit(batches, route, low, plan);
  options.decorate?.(batches, plan, route);
  const splitDynamic = Boolean(shinkai && !low);
  const harbour = plan.docks || plan.promenade
    ? harbourMesh(harbourGeometry(batches, plan.docks, plan.promenade, decor.plan?.waterfront?.waterY, splitDynamic))
    : undefined;
  const paveMesh = new THREE.Mesh(pavementGeometry(plan.pavement), resources.materials.pavement);
  const group = assembleCityGroup(batches, resources, [paveMesh], {
    gantries: plan.gantries.length,
    landmarks: plan.landmarks.length,
    tunnelS: plan.tunnels.length ? 0 : -1,
    overheads: plan.overheads.length,
    lampsPlanned: plan.lamps.length,
    skippedUnderDeck: plan.skippedUnderDeck,
  });
  if (harbour) group.add(harbour);
  if (plan.station || plan.roofs) group.add(stationMesh({...plan,
    roofs:plan.roofs?.filter(r=>!sites.some(s=>s.tower==='aero' && s.x===r.x && s.z===r.z))}));
  const start = festivalPose(route);
  const motion = cityMotion(group, plan, low, start, {
    decorator,
    area,
    waterY: decor.plan?.waterfront?.waterY,
    skywayEdgeId: route.definition.skywayArea?.tunnel,
    route,
  });
  group.userData.motion = motion;
  if (sites.length) group.add(futureArchitecture(sites, motion.clock, low));
  if (shinkai && area) {
    const people = crowdMesh(spectators(area,plan.overheads.find(o => o.kind === 'skytube'),low),low);
    const culture = streetCulture(plan, area, motion.clock, low, start);
    const garages = tuningGarages(plan,route,motion.clock,low);
    const infra = smartInfrastructure(plan,route,decor.plan,upgradedUtilities,motion.clock,low);
    motion.parked=meetCars(area,[...culture.cars,...garages.cars]);
    group.add(people, ...motion.parked, meetProps(area),culture.mesh,garages.group,infra);
    group.userData.crowdState = people.userData.crowdState;
  } else if (kurogane) {
    motion.parked = meetCars(undefined, [...kuroganePaddockCars(), ...kuroganeOverlookCars(route)]);
    group.add(...motion.parked);
    if (!low) {
      const people = crowdMesh(kuroganeSpectators(low), low);
      group.add(people);
      group.userData.crowdState = people.userData.crowdState;
    }
  } else if (minato) {
    const cars = minatoCustomsCars(route);
    if (cars.length) {
      motion.parked = meetCars(undefined, cars);
      group.add(...motion.parked);
    }
    if (!low) {
      const figs = minatoSpectators(route, low);
      if (figs.length) {
        const people = crowdMesh(figs, low);
        group.add(people);
        group.userData.crowdState = people.userData.crowdState;
      }
    }
  } else if (yotsuba) {
    const cars = yotsubaPlazaCars(route);
    if (cars.length) {
      motion.parked = meetCars(undefined, cars);
      group.add(...motion.parked);
    }
    if (!low) {
      const figs = yotsubaSpectators(route, low);
      if (figs.length) {
        const people = crowdMesh(figs, low);
        group.add(people);
        group.userData.crowdState = people.userData.crowdState;
      }
    }
  } else if (route.definition.startArea) {
    const festival = new Harbour();
    startFestival(festival, route.definition.startArea, start);
    group.add(harbourMesh(festival.finish(), festivalArt));
  }
  const kit = decor.plan;
  group.userData.networkPlan = { stubs: plan.stubs, piers: plan.piers, warnings: [...plan.warnings, ...(kit?.warnings ?? [])] };
  group.userData.decor = kit
    ? {
        crosswalks: kit.crosswalks.length,
        arrows: kit.arrows.length,
        barricades: kit.barricades.length,
        piers: kit.piers.length,
        girders: kit.girders.length,
        retainingRuns: kit.retaining.length,
        jumps: kit.jumps.length,
        signs: kit.signs.length,
        forks: kit.forks.length,
        props: kit.props.length,
        waterfront: kit.waterfront ? 1 : 0,
      }
    : null;
  return group;
}
