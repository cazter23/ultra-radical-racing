// K2-K4: Sculpted Basalt Mountain Landforms & Retaining Works (S1), Cliff Gallery Cut & Touge
// Overlook PA (S2), Ridge Expressway Rooftops, Interchange Station, Split Core & J2 Portal (S3),
// plus supporting ridge slopes behind S4.
// All geometry is Node-safe and baked into the shared Kurogane Harbour mesh + CityBatches.
import { Color } from 'three';
import type { NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../../track/trackMesh';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import { edgeFrame, type NetworkCityPlan, type PlanFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import type { DisplayCar } from '../meetCars';
import { CREWS } from '../../car/crews';
import { RENDER } from '../renderConfig';
import { emitRoadsideStrip, isClearOfRouteEnvelope } from '../roadsideKit';
import {
  isClearOfAllEdges,
  kuroganeHash,
  kuroganeWaterClearance,
  KUROGANE_PALETTE as P,
} from './kuroganeCommon';

/** Edge distances (m) along `s2CliffGallery` where recessed ceiling exhaust fans sit. */
export const GALLERY_FAN_US = [18, 42, 66, 90] as const;

function headingOf(tx: number, tz: number): number {
  return Math.atan2(tx, tz);
}

/** Grounded wild coastal pine/shrub seated directly into a rock slope (no urban planter box). */
function emitCliffPine(batches: CityBatches, x: number, y: number, z: number, yaw: number, scale: number): void {
  const trunkH = 2.6 * scale;
  batches.palmTrunks.push({ x, y: y - 0.5 + trunkH * 0.5, z, yaw, sx: 0.24 * scale, sy: trunkH + 1.0, sz: 0.24 * scale });
  batches.treeCrowns.push({ x, y: y + trunkH + 0.65 * scale, z, yaw, sx: 2.3 * scale, sy: 2.8 * scale, sz: 2.3 * scale });
}

/** True 3D tunnel frames for S2 Cliff Gallery covered optical-strobe section (`u = 0..112 m`). */
export function kuroganeGalleryFrames(route: NetworkRoute): PlanFrame[] {
  const s2 = route.edgeById('s2CliffGallery');
  if (!s2) return [];
  const frames: PlanFrame[] = [];
  const galEnd = Math.min(112, s2.length);
  for (let u = 0; u <= galEnd + 1e-6; u += 4) {
    frames.push(edgeFrame(s2, Math.min(galEnd, u), 0.7, 0.7));
  }
  return frames;
}

/** Shared terrace world pose & heading for K3 Touge Overlook PA and its parked cars. */
function tougeOverlookPose(route: NetworkRoute) {
  const s2 = route.edgeById('s2CliffGallery');
  if (!s2) return null;
  const f = edgeFrame(s2, 232, 0.5, 0.5);
  const lat = f.rightOuter + 11.5;
  const cx = f.x + f.rx * lat;
  const cz = f.z + f.rz * lat;
  return { cx, cz, y: f.y, yaw: headingOf(f.tx, f.tz), tx: f.tx, tz: f.tz, rx: f.rx, rz: f.rz };
}

/** 4 touge tuner cars parked on the K3 Touge Overlook Parking Area deck (`y = +14.0 m`). */
export function kuroganeOverlookCars(route: NetworkRoute): DisplayCar[] {
  const pose = tougeOverlookPose(route);
  if (!pose) return [];
  const [apex, redshift, pixel] = CREWS;
  const slots = [
    { du: -10.5, dLat: -4.2, crew: apex, modelId: 'shinkai-rs', wing: 'gt' as const },
    { du: -4.5, dLat: -4.2, crew: redshift, modelId: 'kanjo-r', wing: 'ducktail' as const },
    { du: 2.0, dLat: -4.2, crew: pixel, modelId: 'strada-evo', wing: 'gt' as const },
    { du: 8.5, dLat: -4.2, crew: apex, modelId: 'breaker-gt', wing: 'ducktail' as const },
  ];
  return slots.map(s => ({
    x: pose.cx + pose.tx * s.du + pose.rx * s.dLat,
    y: pose.y + 0.12,
    z: pose.cz + pose.tz * s.du + pose.rz * s.dLat,
    yaw: pose.yaw + Math.PI * 0.65,
    crew: s.crew,
    modelId: s.modelId,
    wing: s.wing,
    groupKey: 'k-overlook',
  }));
}

/** Additional coastal promenade street-meet cars along S6 bayside apron. */
export function kuroganePromenadeCars(route: NetworkRoute): DisplayCar[] {
  const [apex, redshift, pixel] = CREWS;
  const crews = [apex, redshift, pixel] as const;
  const models = ['shinkai-rs', 'kanjo-r', 'strada-evo', 'breaker-gt', 'velox-gt', 'solstice-lm'] as const;
  const s6 = route.edgeById('s6Promenade');
  if (!s6) return [];
  const cars: DisplayCar[] = [];
  for (let i = 0; i < 6; i++) {
    const f = edgeFrame(s6, Math.min(s6.length - 14, 52 + i * 54), 0.56, 0.56);
    if (f.y > 1.2) continue;
    const lat = f.rightOuter + 3.4;
    const x = f.x + f.rx * lat;
    const z = f.z + f.rz * lat;
    if (!isClearOfRouteEnvelope(route, x, 0.4, z, 2.0, 4.5)) continue;
    if (kuroganeWaterClearance(route, x, z) < 4.5) continue;
    cars.push({
      x,
      y: 0.14,
      z,
      yaw: headingOf(f.tx, f.tz),
      crew: crews[i % crews.length],
      modelId: models[i % models.length],
      wing: i % 2 === 0 ? 'gt' : 'ducktail',
      groupKey: 'k-promenade',
    });
  }
  return cars;
}

function addEscarpmentAndSubstation(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const s1 = route.edgeById('s1ViaductClimb');
  if (s1) {
    // 1. Layer 1: Smooth engineered concrete retaining wall along outer north/east flank of S1
    //    with clean vertical counterfort pilasters, recessed drainage bays & smooth grade follow.
    const wallStep = low ? 22 : 14;
    for (let u = 26; u <= s1.length - 4; u += wallStep) {
      const f = edgeFrame(s1, u, 0.56, 0.56);
      const frac = Math.min(1, Math.max(0, (u - 26) / (s1.length - 30)));
      const endFade = Math.min(1, frac * 3.2);
      const wallH = Math.max(2.0, f.y + 0.65 + endFade * (0.5 + Math.sin(u * 0.037) * 0.35));
      const lat = f.rightOuter + 2.35;
      const cx = f.x + f.rx * lat;
      const cz = f.z + f.rz * lat;
      if (!isClearOfAllEdges(route, cx, cz, 2.0)) continue;

      const yaw = headingOf(f.tx, f.tz);
      h.at(cx, cz, yaw);
      // Main engineered retaining concrete wall grounded below y = -1.6 m
      h.box(-0.5, (wallH - 1.6) * 0.5, 0, 2.4, wallH + 1.6, wallStep + 1.6, P.concreteDark);
      // Low coping leaves the rock cut visible above the retaining toe.
      h.box(-0.2, wallH + 0.24, 0, 2.65, 0.28, wallStep + 1.6, P.concreteMid);
      // Structural concrete pilasters every bay
      h.box(0.55, (wallH - 1.0) * 0.5, -wallStep * 0.36, 0.5, wallH + 1.0, 0.65, P.concreteMid);
      if (!low) {
        h.box(0.62, f.y + 1.2, 0, 0.22, 0.55, wallStep * 0.52, P.concreteDark);
      }

      // Sparse hardy coastal cliff pines seated directly into the rock slope above the retaining wall
      const hVar = kuroganeHash(u, 11, 3);
      if (!low && frac > 0.14 && hVar > 0.34) {
        const treeLat = f.rightOuter + 9.2 + hVar * 5.0;
        const tx = f.x + f.rx * treeLat;
        const tz = f.z + f.rz * treeLat;
        if (isClearOfAllEdges(route, tx, tz, 4.5) && kuroganeWaterClearance(route, tx, tz) > 2.5) {
          emitCliffPine(batches, tx, wallH - 0.5 + hVar * 1.2, tz, yaw + hVar * 4, 0.95 + hVar * 0.4);
        }
      }
    }
  }

  // 4. Inner Concave Curve Coastal Ventilation & Power Substation Yard (below S1 deck)
  const subX = -152;
  const subZ = -364;
  if (isClearOfAllEdges(route, subX, subZ, 16)) {
    h.at(subX, subZ, 0.25);
    h.box(0, 0.2, 0, 30, 0.5, 16, P.concreteDark);
    for (const sx of [-8.5, 8.5]) {
      h.box(sx, 3.6, -2.2, 6.2, 7.2, 6.2, P.steelDark);
      h.box(sx, 7.35, -2.2, 5.4, 0.4, 5.4, P.concrete);
    }
    for (let i = 0; i < 4; i++) {
      const tx = -4.2 + i * 2.8;
      h.box(tx, 1.75, 3.4, 1.8, 3.2, 2.4, P.basaltCap);
      h.box(tx, 3.6, 3.4, 1.2, 0.6, 1.6, P.steelMid);
    }
    h.box(0, 4.6, 3.4, 12.0, 0.35, 0.35, P.spireSilver);
    const subAmber = cityAccent(P.amber, RENDER.neonBrightness * 1.1, subX, subZ);
    batches.glow.push({ x: subX - 8.5, y: 7.7, z: subZ - 2.2, yaw: 0.25, sx: 0.55, sy: 0.3, sz: 0.55, color: subAmber });
    batches.glow.push({ x: subX + 8.5, y: 7.7, z: subZ - 2.2, yaw: 0.25, sx: 0.55, sy: 0.3, sz: 0.55, color: subAmber });
  }

  // 5. Integrated S2 Gallery Mouth Concrete Portal Headwall (s2CliffGallery u = 2 m)
  const s2 = route.edgeById('s2CliffGallery');
  if (s2) {
    const f = edgeFrame(s2, 2.0, 0.7, 0.7);
    const yaw = headingOf(f.tx, f.tz);
    const lOff = f.leftOuter;
    const rOff = f.rightOuter;
    const span = lOff + rOff + 2.8;
    const midOff = (rOff - lOff) * 0.5;
    h.at(f.x, f.z, yaw);
    // North mountain cheek (concrete abutment merging into sculpted terrain) & south colonnade pier
    h.box(-rOff - 2.6, 13.5, 0, 3.8, 29.0, 4.4, P.concreteMid);
    h.box(lOff + 1.65, 11.8, 0, 2.4, 24.4, 3.8, P.concrete);
    // Clean rock-cut concrete portal collar above 7.2 m road headroom (blends under terrain mantle!)
    h.box(-midOff - 0.8, f.y + 9.4, 0, span + 4.4, 3.4, 4.0, P.concrete);
    h.box(-midOff - 1.0, f.y + 11.2, 0.2, span + 5.2, 0.7, 4.5, P.concreteDark);

    // Restrained crisp portal beacons framing the entry without flooding the concrete headwall
    const galCyan = cityAccent(P.cyan, RENDER.neonBrightness * 1.15, f.x, f.z);
    const galAmber = cityAccent(P.amber, RENDER.neonBrightness * 1.1, f.x, f.z);
    for (const side of [-1, 1]) {
      const lat = side < 0 ? -(lOff + 0.65) : rOff + 0.95;
      batches.glow.push({
        x: f.x + f.rx * lat - f.tx * 2.15,
        y: f.y + 4.0,
        z: f.z + f.rz * lat - f.tz * 2.15,
        yaw,
        sx: 0.26,
        sy: 5.4,
        sz: 0.22,
        color: side < 0 ? galCyan : galAmber,
      });
    }
    batches.glow.push({
      x: f.x + f.rx * midOff - f.tx * 2.05,
      y: f.y + 7.85,
      z: f.z + f.rz * midOff - f.tz * 2.05,
      yaw,
      sx: span * 0.84,
      sy: 0.24,
      sz: 0.22,
      color: galCyan,
    });
  }
}

function addGalleryAndOverlookPA(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const s2 = route.edgeById('s2CliffGallery');
  if (!s2) return;

  // 1. Hardy coastal pines along the S2 gallery exit & overlook rock pockets (main landforms come from kuroganeTerrain)
  if (!low) {
    for (let u = 122; u <= 190; u += 22) {
      const f = edgeFrame(s2, u, 0.7, 0.7);
      const hVar = kuroganeHash(u, 53, 5);
      const tx = f.x + f.rx * (f.rightOuter + 7.5 + hVar * 3.5);
      const tz = f.z + f.rz * (f.rightOuter + 7.5 + hVar * 3.5);
      if (isClearOfAllEdges(route, tx, tz, 4.5)) {
        emitCliffPine(batches, tx, f.y + 0.8 + hVar * 1.4, tz, headingOf(f.tx, f.tz) + hVar * 5, 1.05 + hVar * 0.4);
      }
    }
  }

  // 4. Recessed S2 gallery ceiling exhaust fan housings at GALLERY_FAN_US (clear above y = f.y + 6.45 m)
  for (const u of GALLERY_FAN_US) {
    const f = edgeFrame(s2, u, 0.7, 0.7);
    h.at(f.x, f.z, headingOf(f.tx, f.tz));
    h.cylinder(0, f.y + 6.72, 0, 2.8, 0.55, P.steelDark);
    h.cylinder(0, f.y + 6.55, 0, 2.3, 0.22, P.steelMid);
  }

  // 5. K3 Touge Overlook Parking Area & Radio Relay Mast (north outer bend at s2 u = 232 m)
  const pose = tougeOverlookPose(route);
  if (pose && isClearOfAllEdges(route, pose.cx, pose.cz, 10.5)) {
    h.at(pose.cx, pose.cz, pose.yaw);
    // Concrete & stone terraced retaining plinth rising from y = -1.6 m to flush terrace y = 14.0 m
    h.box(0, 6.2, 0, 17.5, 15.6, 34.0, P.basaltMid);
    h.box(0, 13.85, 0, 18.4, 0.5, 35.2, P.concrete);
    for (const dz of [-12, 0, 12]) {
      h.box(8.5, 6.5, dz, 1.2, 14.5, 1.4, P.concreteMid);
    }
    // Timber overlook boardwalk & parapet railing
    h.box(-7.8, 14.12, 0, 2.8, 0.22, 32.0, P.cedar);
    h.box(-9.0, 14.65, 0, 0.2, 0.9, 32.0, P.steelMid);
    // Articulated Japanese Coastal PA Pavilion (pitched slate/cedar roof, painted cafe & vending bay)
    h.box(-3.6, 16.05, 0, 5.4, 3.9, 13.0, P.plasterCream);
    // Pitched dual-slope coastal roof with overhanging cedar eaves & exposed rafters
    h.beam([-7.2, 17.85, 0], [-3.2, 19.35, 0], 0.26, P.slateRoof, 14.8);
    h.beam([0.6, 17.85, 0], [-3.2, 19.35, 0], 0.26, P.slateRoof, 14.8);
    h.box(-3.2, 19.48, 0, 0.36, 0.22, 14.9, P.tileRoof);
    h.box(-0.7, 17.72, 0, 2.4, 0.22, 14.2, P.cedar);
    // Crisp illuminated OVERLOOK_PA fascia board facing S2 drivers (+localX)
    h.box(-0.35, 18.65, 0, 0.28, 1.32, 8.2, P.coastalNavy);
    h.panel(-0.18, 18.65, 0, 7.9, 1.18, 'OVERLOOK_PA', 0xffffff, Math.PI * 0.5);
    // Painted interior café windows + bank of 3 glowing Japanese vending machines on south wing
    h.box(-0.88, 16.0, -2.5, 0.22, 2.25, 5.8, P.windowFrame);
    h.panel(-0.74, 16.0, -2.5, 5.5, 2.05, 'SHOP_CAFE', 0xffffff, Math.PI * 0.5);
    for (const vz of [2.1, 3.55, 5.0]) {
      h.box(-0.55, 15.15, vz, 0.72, 1.92, 1.12, P.plasterLight);
      h.panel(-0.16, 15.22, vz, 0.98, 1.65, 'VENDING', 0xffffff, Math.PI * 0.5);
    }
    if (!low) {
      // Sightseeing terrace binoculars & cedar picnic benches overlooking the bay
      for (const bz of [-8.0, 0, 8.0]) {
        h.cylinder(-8.5, 14.78, bz, 0.14, 1.15, P.spireSilver);
        h.box(-8.65, 15.38, bz, 0.42, 0.2, 0.32, P.steelDark);
      }
      // Cross-braced steel lattice struts on the mountain radio relay tower
      for (let ly = 16.0; ly < 44.0; ly += 5.5) {
        h.beam([-8.4, ly, 10.3], [-6.0, ly + 5.2, 12.7], 0.14, P.spireSilver);
        h.beam([-6.0, ly, 10.3], [-8.4, ly + 5.2, 12.7], 0.14, P.spireSilver);
      }
    }
    // Two tall terrace floodlight masts + braced Mountain Radio Relay Mast (y = 14 .. 48 m)
    for (const mz of [-14.0, 14.0]) {
      h.box(-6.8, 19.2, mz, 0.35, 10.4, 0.35, P.steelMid);
    }
    h.box(-7.2, 31.0, 11.5, 2.4, 34.0, 2.4, P.steelDark);
    h.box(-7.2, 47.0, 11.5, 0.8, 12.0, 0.8, P.spireSilver);

    const kCyan = cityAccent(P.cyan, RENDER.neonBrightness * 1.05, pose.cx, pose.cz);
    const kAmber = cityAccent(P.amber, RENDER.neonBrightness * 1.1, pose.cx, pose.cz);
    batches.glow.push({
      x: pose.cx - pose.rx * 0.4,
      y: 17.85,
      z: pose.cz - pose.rz * 0.4,
      yaw: pose.yaw,
      sx: 0.18,
      sy: 0.18,
      sz: 13.8,
      color: kCyan,
    });
    for (const mz of [-14.0, 14.0]) {
      batches.glow.push({
        x: pose.cx + pose.rx * 6.8 + pose.tx * mz,
        y: 24.4,
        z: pose.cz + pose.rz * 6.8 + pose.tz * mz,
        yaw: pose.yaw,
        sx: 1.0,
        sy: 0.3,
        sz: 1.0,
        color: glow(0xffe6bd, 1.15),
      });
    }
    for (let bz = -13; bz <= 13; bz += 6.5) {
      batches.glow.push({
        x: pose.cx + pose.rx * 8.6 + pose.tx * bz,
        y: 14.95,
        z: pose.cz + pose.rz * 8.6 + pose.tz * bz,
        yaw: pose.yaw,
        sx: 0.2,
        sy: 0.2,
        sz: 0.2,
        color: kAmber,
      });
    }
    batches.glow.push({
      x: pose.cx + pose.rx * 7.2 + pose.tx * 11.5,
      y: 53.0,
      z: pose.cz + pose.rz * 7.2 + pose.tz * 11.5,
      yaw: pose.yaw,
      sx: 0.65,
      sy: 0.55,
      sz: 0.65,
      color: glow(0xff2c3d, RENDER.neonBrightness * 1.45),
    });
  }
}

/**
 * J2_REJOIN Transition Arch across `s3bSplitExit` at u = 18 m: open steel-truss portal (same chords, braces and
 * accent strips as the S0 Causeway Gateway) carrying the lit S4 hairpin warning over the braking apron.
 */
function addRejoinArch(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const s3b = route.edgeById('s3bSplitExit');
  if (!s3b) return;
  const f = edgeFrame(s3b, 18, 0.25, 0.25);
  const yaw = headingOf(f.tx, f.tz);
  const lOff = f.leftOuter + 1.1;
  const rOff = f.rightOuter + 1.1;
  const midOff = (rOff - lOff) * 0.5;
  const span = lOff + rOff;
  const loY = f.y + 7.0; // lower chord: 6.85 m clear above the road
  const hiY = f.y + 9.3;
  const legHalfX = 0.5;
  const halfZ = 0.8;

  // Local +Z = travel, local +X = driver's left, so `-lat` maps a right-positive lateral offset.
  h.at(f.x, f.z, yaw);
  for (const lat of [-lOff, rOff]) {
    const x = -lat;
    // Grounded pier up to deck level, then an open four-post lattice leg
    h.box(x, f.y * 0.5 - 0.2, 0, 1.35, f.y + 0.4, 1.9, P.steelMid);
    h.box(x, f.y + 0.75, 0, 1.6, 1.5, 2.3, P.concreteMid);
    for (const sx of [-legHalfX, legHalfX]) {
      for (const sz of [-halfZ, halfZ]) h.box(x + sx, (f.y + 1.4 + hiY) * 0.5, sz, 0.2, hiY - f.y - 1.4, 0.2, P.plasterLight);
    }
    const bays = low ? 2 : 4;
    const bayH = (loY - f.y - 1.5) / bays;
    for (let i = 0; i < bays; i++) {
      const y0 = f.y + 1.5 + i * bayH;
      const flip = i % 2 ? 1 : -1;
      for (const sz of [-halfZ, halfZ]) {
        h.beam([x - legHalfX * flip, y0, sz], [x + legHalfX * flip, y0 + bayH, sz], 0.12, P.spireSilver);
      }
      h.box(x, y0 + bayH, 0, 1.15, 0.12, halfZ * 2 + 0.15, P.steelMid);
    }
  }

  // Overhead box truss: four chords with Warren bracing on both faces
  for (const y of [loY, hiY]) {
    for (const sz of [-halfZ, halfZ]) h.box(-midOff, y, sz, span + 1.2, 0.26, 0.26, P.plasterLight);
  }
  const panels = low ? 6 : 10;
  const step = span / panels;
  for (let i = 0; i < panels; i++) {
    const x0 = -midOff - span * 0.5 + i * step;
    const up = i % 2 === 0;
    for (const sz of [-halfZ, halfZ]) {
      h.beam([x0, up ? loY : hiY, sz], [x0 + step, up ? hiY : loY, sz], 0.14, P.spireSilver);
    }
    if (!low) h.box(x0 + step * 0.5, hiY, 0, 0.12, 0.12, halfZ * 2, P.steelMid);
  }

  // Warning fascia on the approaching-driver face (-travel)
  const fasciaW = 13.2;
  const fasciaH = 2.06;
  const fasciaY = (loY + hiY) * 0.5;
  h.box(-midOff, fasciaY, -halfZ - 0.28, fasciaW + 0.4, fasciaH + 0.3, 0.2, P.coastalNavy);
  const cx = f.x + f.rx * midOff;
  const cz = f.z + f.rz * midOff;
  const faceZ = -(halfZ + 0.4);
  h.panel(-midOff, fasciaY, faceZ, fasciaW, fasciaH, 'HAIRPIN_S4', 0xffffff, Math.PI);
  batches.glow.push({
    x: cx + f.tx * faceZ, y: loY - 0.02, z: cz + f.tz * faceZ,
    yaw, sx: span * 0.9, sy: 0.12, sz: 0.16, color: cityAccent(P.amber, RENDER.neonBrightness * 1.2, f.x, f.z),
  });

  // Sodium downlights under the lower chord with soft pools on the (level) braking apron
  const nightMix = Math.min(1, RENDER.nightGlow);
  for (const lat of [-5.2, 0, 5.2]) {
    const x = cx + f.rx * lat;
    const z = cz + f.rz * lat;
    batches.glow.push({ x, y: loY - 0.2, z, yaw, sx: 1.1, sy: 0.12, sz: 0.5, color: glow(0xffc27a, 0.5 + 0.9 * nightMix) });
    if (nightMix > 0.15) {
      batches.pools.push({ x, y: f.y + 0.05, z, yaw, sx: 7.4, sy: 1, sz: 12.0, color: new Color(0xffa850).multiplyScalar(0.8 * nightMix) });
    }
  }
}

function addRidgeExpresswayAndStation(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  plan: NetworkCityPlan | undefined,
  low: boolean,
): void {
  // 1. S3 Ridge Expressway Rooftop Chiller Banks, Water Tanks & Helipads (clean, no intrusive billboards)
  const buildings = plan?.buildings ?? [];
  for (let idx = 0; idx < buildings.length; idx++) {
    const b = buildings[idx];
    if (b.kind !== 'building' || b.h > 22.0) continue;
    if (b.cx < -655 || b.cx > -445 || b.cz < -435 || b.cz > 105) continue;
    const roofY = b.y0 + b.h + 0.44;
    h.at(b.cx, b.cz, b.yaw);
    h.box(-b.d * 0.18, roofY + 0.7, -b.w * 0.18, Math.min(4.0, b.d * 0.34), 1.3, Math.min(4.0, b.w * 0.34), P.steelMid);
    h.cylinder(b.d * 0.22, roofY + 1.05, b.w * 0.2, 2.0, 2.0, P.concrete);

    if (!low && b.h <= 12.0 && b.w >= 14 && b.d >= 14) {
      h.box(0, roofY + 0.18, 0, 10.0, 0.28, 10.0, P.basaltMid);
      h.box(0, roofY + 0.35, 0, 4.4, 0.08, 1.0, P.concrete);
      for (const sx of [-1.9, 1.9]) h.box(sx, roofY + 0.35, 0, 0.9, 0.08, 4.5, P.concrete);
      const padCyan = cityAccent(P.cyan, RENDER.neonBrightness * 0.85, b.cx, b.cz);
      for (const [ox, oz] of [[-4.5, -4.5], [4.5, -4.5], [-4.5, 4.5], [4.5, 4.5]]) {
        batches.glow.push({ x: b.cx + ox, y: roofY + 0.42, z: b.cz + oz, yaw: b.yaw, sx: 0.38, sy: 0.16, sz: 0.38, color: padCyan });
      }
    }
  }

  // 2. Kurogane Ridge Interchange Station on the y = +23 m hillside viaduct (x ~ -604, z = -344..-256)
  h.at(-604.0, -300, -0.016);
  for (const side of [-1, 1]) {
    h.box(side * 3.8, 23.2, 0, 3.2, 0.55, 86.0, P.concrete);
    h.box(side * 5.2, 25.4, 0, 0.35, 4.4, 84.0, P.curtainGlass);
    // Horizontal architectural sun-louvre band along exterior transit hall
    h.box(side * 5.55, 27.6, 0, 0.35, 0.24, 84.0, P.plasterLight);
    h.box(side * 5.55, 23.6, 0, 0.35, 0.45, 84.0, P.steelMid);
  }
  for (let dz = -40; dz <= 40; dz += 10) {
    h.box(-5.3, 25.7, dz, 0.48, 5.2, 0.58, P.steelMid);
    h.box(5.3, 25.7, dz, 0.48, 5.2, 0.58, P.steelMid);
    // Sculpted arched transit hall roof trusses cantilevering cleanly over both platforms
    h.beam([-6.0, 28.1, dz], [0, 29.8, dz], 0.45, P.plasterLight, 0.58);
    h.beam([6.0, 28.1, dz], [0, 29.8, dz], 0.45, P.plasterLight, 0.58);
    h.box(0, 28.4, dz, 11.4, 0.32, 0.42, P.steelDark);
  }
  // Curved dual-slope modern aluminum station roof + cedar warm soffit underside
  h.beam([-6.2, 28.3, 0], [0, 30.05, 0], 0.32, P.spireSilver, 87.0);
  h.beam([6.2, 28.3, 0], [0, 30.05, 0], 0.32, P.spireSilver, 87.0);
  h.box(0, 28.75, 0, 8.6, 0.16, 84.0, P.cedar);
  // Two huge glowing RIDGE_STN departure boards facing s3aRidgeClimb (+localX)
  for (const bz of [-22, 22]) {
    h.box(5.75, 26.8, bz, 0.28, 2.35, 11.4, P.coastalNavy);
    h.panel(5.94, 26.8, bz, 11.0, 2.15, 'RIDGE_STN', 0xffffff, Math.PI * 0.5);
  }
  // Grounded vertical pedestrian stair & panoramic glass elevator tower descending to y = -1 m
  h.box(-8.6, 11.8, 0, 5.6, 25.6, 12.6, P.concreteMid);
  h.box(-5.8, 12.5, 0, 0.4, 23.2, 5.6, P.curtainGlass);
  for (let fy = 4.0; fy <= 22.0; fy += 4.5) {
    h.box(-5.65, fy, 0, 0.26, 0.24, 6.0, P.spireSilver);
  }
  h.box(-6.4, 23.3, 0, 3.6, 0.7, 9.0, P.concrete);

  const stnCyan = cityAccent(P.cyan, RENDER.neonBrightness * 1.15, -604, -300);
  const stnAmber = cityAccent(P.amber, RENDER.neonBrightness * 1.1, -604, -300);
  for (const side of [-1, 1]) {
    batches.glow.push({ x: -604 + side * 2.25, y: 23.5, z: -300, yaw: -0.016, sx: 0.14, sy: 0.12, sz: 84.0, color: side > 0 ? stnCyan : stnAmber });
  }
  batches.glow.push({ x: -598.1, y: 28.6, z: -300, yaw: -0.016, sx: 0.22, sy: 0.26, sz: 84.0, color: stnCyan });
  // Discrete warm station bay window accents (not one 80 m solid glow slab)
  for (let dz = -35; dz <= 35; dz += 10) {
    batches.glow.push({ x: -598.7, y: 25.4, z: -300 + dz, yaw: -0.016, sx: 0.18, sy: 1.15, sz: 5.8, color: glow(0xffdfb0, 0.68) });
    batches.glow.push({ x: -598.6, y: 28.5, z: -300 + dz, yaw: -0.016, sx: 0.38, sy: 0.28, sz: 0.55, color: stnAmber });
  }
  batches.glow.push({ x: -609.6, y: 12.5, z: -300, yaw: -0.016, sx: 0.22, sy: 21.0, sz: 0.75, color: stnCyan });

  // 3. Split Island Telemetry Core & Glass Bridge Walkways (restrained narrow light ribs)
  const spCyan = cityAccent(P.cyan, RENDER.neonBrightness * 1.05, -527.5, -113);
  const spMag = cityAccent(P.magenta, RENDER.neonBrightness * 1.05, -527.5, -113);
  for (const cz of [-152, -74]) {
    h.at(-527.5, cz, 0);
    h.box(0, 12.0, 0, 4.4, 2.4, 14.0, P.smokedGlass);
    h.box(0, 13.3, 0, 4.8, 0.3, 14.4, P.concreteMid);
  }
  for (const tz of [-165, -135, -105, -75]) {
    h.at(-527.5, tz, 0);
    h.box(0, 19.6, 0, 1.4, 3.6, 2.0, P.steelMid);
    h.box(0, 21.5, 0, 1.8, 0.26, 2.4, P.concrete);
    batches.glow.push({ x: -526.75, y: 19.6, z: tz, yaw: 0, sx: 0.12, sy: 2.2, sz: 0.24, color: spCyan });
    batches.glow.push({ x: -528.25, y: 19.6, z: tz, yaw: 0, sx: 0.12, sy: 2.2, sz: 0.24, color: spMag });
  }

  addRejoinArch(h, batches, route, low);
}

/**
 * Emits 2 signature coastal-modernist skyline hero towers inside Kurogane's inner-bay downtown
 * basin (reserved in `reserveKurogane`) so the skyline features bespoke curved glass crowns,
 * sky-garden terraces, diagonal exoskeleton trusses, and external elevator spines like Shinkai.
 */
function addSkylineHeroTowers(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const nightMix = Math.min(1, RENDER.nightGlow);

  // Hero 1: Kurogane Bay Crown Tower (-118, -168) — 86 m rounded-corner curtain glass + sky gardens
  const t1x = -118, t1z = -168;
  if (isClearOfAllEdges(route, t1x, t1z, 16) && kuroganeWaterClearance(route, t1x, t1z) > 14) {
    h.at(t1x, t1z, 0.12);
    const w = 22, d = 18, H = 82;
    const r = 3.2;
    // Limestone podium colonnade base
    h.box(0, 4.5, 0, w + 2.4, 9.0, d + 2.4, P.plasterLight);
    h.box(0, 9.2, 0, w + 3.0, 0.45, d + 3.0, P.brass);
    // Main glazed shaft with rounded corner drums + horizontal limestone slab rings
    h.box(0, 42.0, 0, w - r * 1.4, 66.0, d, P.curtainGlass);
    h.box(0, 42.0, 0, w, 66.0, d - r * 1.4, P.curtainGlass);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        h.cylinder(sx * (w * 0.5 - r), 42.0, sz * (d * 0.5 - r), r * 2, 66.0, P.curtainGlass);
      }
    }
    const flStep = low ? 9.0 : 4.5;
    for (let fy = 13.5; fy <= 74.0; fy += flStep) {
      h.box(0, fy, 0, w + 0.5, 0.34, d + 0.5, P.plasterCream);
    }
    // Two recessed sky-garden terrace decks (y = 36 m and y = 58.5 m) with coastal greenery & warm glow
    for (const gy of [36.0, 58.5]) {
      h.box(0, gy + 0.25, 0, w + 1.6, 0.5, d + 1.6, P.plasterLight);
      h.box(0, gy + 1.25, d * 0.5 + 0.35, w * 0.84, 1.45, 0.9, P.foliageLight);
      h.box(0, gy + 1.25, -d * 0.5 - 0.35, w * 0.84, 1.45, 0.9, P.mossRock);
      if (nightMix > 0.15) {
        batches.glow.push({ x: t1x, y: gy + 2.6, z: t1z + d * 0.52, yaw: 0.12, sx: w * 0.72, sy: 0.28, sz: 0.28, color: glow(P.warmLobby, 1.05 * nightMix) });
      }
    }
    // Vertical brass architectural fins + stepped twin split crown & spire
    for (const fx of [-w * 0.28, 0, w * 0.28]) {
      h.box(fx, 43.0, d * 0.5 + 0.18, 0.32, 66.0, 0.44, P.brass);
      h.box(fx, 43.0, -d * 0.5 - 0.18, 0.32, 66.0, 0.44, P.brass);
    }
    h.box(-3.6, 79.5, 0, 10.5, 9.5, 13.5, P.curtainGlass);
    h.box(4.6, 77.5, 0, 8.8, 5.5, 12.2, P.plasterLight);
    h.box(-3.6, 84.5, 0, 11.2, 0.65, 14.2, P.spireSilver);
    h.cylinder(-3.6, 92.5, 0, 0.55, 15.5, P.spireSilver);
    const crownCyan = cityAccent(P.cyan, RENDER.neonBrightness * 1.4, t1x, t1z);
    batches.glow.push({ x: t1x - 3.6, y: 84.5, z: t1z, yaw: 0.12, sx: 11.4, sy: 0.42, sz: 14.4, color: crownCyan });
    batches.glow.push({ x: t1x - 3.6, y: 100.4, z: t1z, yaw: 0.12, sx: 0.65, sy: 0.55, sz: 0.65, color: glow(0xff2c3d, RENDER.neonBrightness * 1.55) });
    void H;
  }

  // Hero 2: Kurogane Harbour Terrace Tower (-168, -112) — 72 m stepped exoskeleton + external elevator spine
  const t2x = -168, t2z = -112;
  if (isClearOfAllEdges(route, t2x, t2z, 16) && kuroganeWaterClearance(route, t2x, t2z) > 14) {
    h.at(t2x, t2z, -0.18);
    // Three stepped tapered curtain-glass tiers with cantilevered limestone terraces
    const tiers = [
      { y0: 0, h: 28, w: 20, d: 18 },
      { y0: 28, h: 24, w: 16.5, d: 15 },
      { y0: 52, h: 18, w: 12.8, d: 12 },
    ] as const;
    for (const t of tiers) {
      h.box(0, t.y0 + t.h * 0.5, 0, t.w, t.h, t.d, P.curtainGlass);
      h.box(0, t.y0 + t.h, 0, t.w + 0.9, 0.5, t.d + 0.9, P.plasterCream);
      // Horizontal floor spandrels & diagonal external steel diagrid X-bracing on flanks
      for (let fy = t.y0 + 4.5; fy < t.y0 + t.h - 1; fy += low ? 9.0 : 4.5) {
        h.box(0, fy, 0, t.w + 0.35, 0.28, t.d + 0.35, P.concreteMid);
      }
      if (!low) {
        for (const side of [-1, 1]) {
          h.beam([side * (t.w * 0.5 + 0.2), t.y0, -t.d * 0.44], [side * (t.w * 0.5 + 0.2), t.y0 + t.h, t.d * 0.44], 0.4, P.plasterLight);
          h.beam([side * (t.w * 0.5 + 0.2), t.y0, t.d * 0.44], [side * (t.w * 0.5 + 0.2), t.y0 + t.h, -t.d * 0.44], 0.4, P.plasterLight);
        }
      }
    }
    // External panoramic glass elevator spine on bay-facing flank + illuminated floor marker bars
    h.box(0, 35.0, 9.6, 2.6, 68.0, 2.2, P.coastalNavy);
    for (const sx of [-1.35, 1.35]) {
      h.box(sx, 35.0, 10.6, 0.22, 68.0, 0.32, P.spireSilver);
    }
    const accentAmber = cityAccent(P.amber, RENDER.neonBrightness * 1.35, t2x, t2z);
    for (let fy = 12; fy <= 64; fy += 10) {
      batches.glow.push({ x: t2x - Math.sin(-0.18) * 10.8, y: fy, z: t2z + Math.cos(-0.18) * 10.8, yaw: -0.18, sx: 2.2, sy: 0.28, sz: 0.2, color: accentAmber });
    }
    // Iconic twin cantilevered rooftop crown fins + warm architectural crown band
    for (const sx of [-4.2, 4.2]) {
      h.box(sx, 73.5, 0, 0.65, 6.8, 12.6, P.plasterLight);
      batches.glow.push({ x: t2x + sx * Math.cos(-0.18), y: 76.9, z: t2z - sx * Math.sin(-0.18), yaw: -0.18, sx: 0.72, sy: 0.32, sz: 12.8, color: accentAmber });
    }
  }
}

/**
 * Dresses the otherwise bare mountain climb (`s1ViaductClimb`, `s2CliffGallery`, `ridgeUpper`) with
 * rock-cut buttress ribs, steel rockfall catch-fences, coastal scrub pines & emergency reflector posts.
 */
function addTougeClimbDressing(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const edges = ['s1ViaductClimb', 's2CliffGallery', 'ridgeUpper'] as const;
  const step = low ? 34 : 20;
  for (const id of edges) {
    const e = route.edgeById(id);
    if (!e) continue;
    for (let u = 16; u < e.length - 16; u += step) {
      const f = edgeFrame(e, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      // Mountain side (+right on climb/gallery) gets rockfall catch-fences, buttress ribs & scrub pines
      // Note: in Harbour local coords (yaw = heading), local -X points along +right (outward into the mountain).
      const lat = f.rightOuter + 2.9;
      const wx = f.x + f.rx * lat;
      const wz = f.z + f.rz * lat;
      if (!isClearOfAllEdges(route, wx, wz, 2.6)) continue;
      if (kuroganeWaterClearance(route, wx, wz) < 3.0) continue;
      h.at(wx, wz, yaw);
      // Stepped concrete rockfall kerb + tall angled catch-fence H-post + top rail
      h.box(0, f.y + 0.55, 0, 1.2, 1.4, 2.2, P.concreteMid);
      h.box(-0.25, f.y + 2.6, 0, 0.26, 4.1, 0.26, P.steelMid);
      h.box(-0.25, f.y + 4.3, 0, 0.18, 0.22, step * 0.42, P.cableSteel);
      h.box(-0.25, f.y + 2.9, 0, 0.14, 0.16, step * 0.42, P.steelMid);
      // Sculpted coastal cliff scrub pine cluster perched outward behind the catch-fence
      if (!low && Math.floor(u / step) % 2 === 0 && isClearOfAllEdges(route, wx + f.rx * 2.4, wz + f.rz * 2.4, 2.6)) {
        h.cylinder(-2.4, f.y + 1.8, 0, 0.36, 3.6, P.cedarDark);
        h.cone(-2.4, f.y + 3.9, 0, 3.1, 2.4, P.mossRock);
        h.cone(-2.4, f.y + 5.2, 0, 2.2, 2.0, P.foliageLight);
      }
      // Subtle amber roadside touge delineation strobe on every other stanchion
      if (Math.floor(u / step) % 2 === 1) {
        batches.glow.push({
          x: wx - f.rx * 0.35, y: f.y + 1.45, z: wz - f.rz * 0.35, yaw,
          sx: 0.24, sy: 0.38, sz: 0.18,
          color: cityAccent(P.amber, RENDER.neonBrightness * 1.15, wx, wz),
        });
      }
    }
  }

  // Phase 5 + Visual Polish V2 Phase C: dress every previously bare ridge, cliffside & switchback flank
  const s1 = route.edgeById('s1ViaductClimb');
  if (s1) {
    // Inner/bay left flank of S1 viaduct climb: canyon railing posts, coastal pines & stone buttresses
    emitRoadsideStrip(h, batches, {
      route, edge: s1, fromU: 16, toU: s1.length - 16, side: -1,
      theme: 'canyon', low, spacing: low ? 26 : 16, seed: 18,
    });
    const s1Step = low ? 34 : 22;
    for (let u = 28; u <= s1.length - 20; u += s1Step) {
      const f = edgeFrame(s1, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      const lat = -(f.leftOuter + 7.5 + (kuroganeHash(u, 5, 2) * 5.0));
      const px = f.x + f.rx * lat;
      const pz = f.z + f.rz * lat;
      if (!isClearOfRouteEnvelope(route, px, f.y, pz, 4.2, 6.0)) continue;
      if (kuroganeWaterClearance(route, px, pz) < 3.5) continue;
      // Stepped coastal basalt rock outcrop + hillside pine grove down the inner slope
      const baseY = Math.max(-0.6, f.y - 3.6);
      h.at(px, pz, yaw);
      h.box(0, baseY + 1.4, 0, 5.2, 3.6, 6.4, P.basaltMid);
      h.box(0.5, baseY + 3.2, 0.4, 3.8, 1.4, 4.8, P.mossRock);
      emitCliffPine(batches, px, baseY + 3.6, pz, yaw + u * 0.17, 1.05 + kuroganeHash(u, 7, 1) * 0.45);
      if (!low && kuroganeHash(u, 13, 4) > 0.35) {
        const px2 = f.x + f.rx * (lat - 5.2);
        const pz2 = f.z + f.rz * (lat - 5.2);
        if (isClearOfRouteEnvelope(route, px2, baseY, pz2, 3.4, 5.0) && kuroganeWaterClearance(route, px2, pz2) > 4.0) {
          emitCliffPine(batches, px2, Math.max(0, baseY + 1.2), pz2, yaw + 1.4, 0.92);
        }
      }
    }
  }

  const s2 = route.edgeById('s2CliffGallery');
  if (s2) {
    // Open coastal bay flank (left / south) past the covered gallery mouth (u = 114..end)
    emitRoadsideStrip(h, batches, {
      route, edge: s2, fromU: 116, toU: s2.length - 14, side: -1,
      theme: 'canyon', low, spacing: low ? 26 : 18, seed: 19,
    });
    for (let u = 128; u <= s2.length - 24; u += low ? 44 : 28) {
      const f = edgeFrame(s2, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      const px = f.x - f.rx * (f.leftOuter + 6.4);
      const pz = f.z - f.rz * (f.leftOuter + 6.4);
      if (!isClearOfRouteEnvelope(route, px, f.y, pz, 3.8, 6.0)) continue;
      if (kuroganeWaterClearance(route, px, pz) < 3.0) continue;
      // Low cedar/stone scenic cliff overlook perch & wind-sculpted coastal pine framing the bay vista
      const deckY = Math.max(0.4, f.y - 1.2);
      h.at(px, pz, yaw);
      h.box(0, deckY * 0.5, 0, 4.4, deckY + 1.2, 5.6, P.basaltDark);
      h.box(0, deckY + 0.65, 0, 4.8, 0.22, 6.0, P.cedar);
      emitCliffPine(batches, px - f.rx * 3.2, Math.max(0, deckY - 1.8), pz - f.rz * 3.2, yaw + 0.8, 0.95);
    }
  }

  const s3a = route.edgeById('s3aRidgeClimb');
  if (s3a) {
    emitRoadsideStrip(h, batches, {
      route, edge: s3a, fromU: 14, toU: s3a.length - 14, side: 1,
      theme: 'canyon', low, avalancheGallery: true, spacing: low ? 26 : 18, seed: 21,
    });
    emitRoadsideStrip(h, batches, {
      route, edge: s3a, fromU: 12, toU: s3a.length - 12, side: -1,
      theme: 'canyon', low, spacing: low ? 26 : 18, seed: 22,
    });
  }

  // Dress both flanks of ridgeUpper, ridgeLower, s3bSplitExit, and all J1/J2 split legs
  for (const [id, seedBase] of [
    ['ridgeUpper', 27],
    ['ridgeLower', 29],
    ['s3bSplitExit', 31],
    ['jSplitMain', 23],
    ['jSplitBranch', 24],
    ['jRejoinMain', 33],
    ['jRejoinBranch', 35],
  ] as const) {
    const e = route.edgeById(id);
    if (!e) continue;
    const margin = Math.min(10, e.length * 0.15);
    if (e.length > margin * 2 + 6) {
      emitRoadsideStrip(h, batches, { route, edge: e, fromU: margin, toU: e.length - margin, side: 1, theme: 'canyon', low, spacing: low ? 24 : 16, seed: seedBase });
      emitRoadsideStrip(h, batches, { route, edge: e, fromU: margin, toU: e.length - margin, side: -1, theme: 'canyon', low, spacing: low ? 24 : 16, seed: seedBase + 1 });
    }
  }

  // Touge roadside tea-and-vending rest shelter + pine grove on s3bSplitExit (previously props: 0!)
  const s3b = route.edgeById('s3bSplitExit');
  if (s3b) {
    for (const [u, side] of [[24, 1], [54, -1], [82, 1]] as const) {
      if (u >= s3b.length - 8) continue;
      const f = edgeFrame(s3b, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      const outer = side < 0 ? f.leftOuter : f.rightOuter;
      const px = f.x + f.rx * side * (outer + 7.4);
      const pz = f.z + f.rz * side * (outer + 7.4);
      if (!isClearOfRouteEnvelope(route, px, f.y, pz, 4.5, 6.5)) continue;
      if (kuroganeWaterClearance(route, px, pz) < 3.0) continue;
      h.at(px, pz, yaw);
      h.box(0, f.y * 0.5, 0, 6.4, f.y + 0.5, 8.8, P.concreteDark);
      h.box(0, f.y + 1.85, 0, 5.2, 3.2, 7.6, P.plasterCream);
      h.box(0, f.y + 3.65, 0, 6.0, 0.45, 8.6, P.tileRoof);
      h.box(0, f.y + 4.15, 0, 4.2, 0.65, 7.4, P.tileRoof);
      // Warm vending-machine kiosk & lantern glow along roadside face
      const faceSign = side > 0 ? 1 : -1;
      h.box(faceSign * 2.7, f.y + 1.25, -1.6, 0.55, 2.0, 1.2, P.coastalNavy);
      h.box(faceSign * 2.7, f.y + 1.25, 0.4, 0.55, 2.0, 1.2, P.terracotta);
      batches.glow.push({
        x: px - f.rx * side * 3.05, y: f.y + 1.55, z: pz - f.rz * side * 3.05, yaw,
        sx: 0.14, sy: 0.9, sz: 2.8, color: glow(P.warmLobby, RENDER.neonBrightness * 1.15),
      });
      emitCliffPine(batches, px + f.rx * side * 4.4, f.y, pz + f.rz * side * 4.4, yaw + 0.5, 1.15);
    }
  }

  // S4 Touge Switchback Hairpins (`s4aSwitchback1`, `s4bChute`, `s4cSwitchback2`):
  // Fill gaps between village houses with oldTown roadside strips, dense black-pine hillside groves,
  // reflective red-and-white touge hairpin chevron boards, and a vermilion roadside Torii Shrine lookout!
  for (const [edgeId, seedBase] of [
    ['s4aSwitchback1', 41],
    ['s4bChute', 43],
    ['s4cSwitchback2', 45],
  ] as const) {
    const e = route.edgeById(edgeId);
    if (!e) continue;
    emitRoadsideStrip(h, batches, { route, edge: e, fromU: 10, toU: e.length - 10, side: 1, theme: 'oldTown', low, spacing: low ? 26 : 16, seed: seedBase });
    emitRoadsideStrip(h, batches, { route, edge: e, fromU: 10, toU: e.length - 10, side: -1, theme: 'oldTown', low, spacing: low ? 26 : 16, seed: seedBase + 1 });

    // Outer hairpin reflective touge chevron boards + dense hillside black-pine clusters
    const cStep = low ? 24 : 15;
    for (let u = 14; u <= e.length - 12; u += cStep) {
      const f = edgeFrame(e, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      for (const side of [-1, 1] as const) {
        const outer = side < 0 ? f.leftOuter : f.rightOuter;
        const bx = f.x + f.rx * side * (outer + 2.4);
        const bz = f.z + f.rz * side * (outer + 2.4);
        if (!isClearOfRouteEnvelope(route, bx, f.y, bz, 1.4, 4.5)) continue;
        // Preserve S4c Bridge Reveal Gate vista window (x in [-375, -285], z in [-55, 35])
        if (edgeId === 's4cSwitchback2' && bx >= -375 && bx <= -285 && bz >= -55 && bz <= 35) continue;
        // Bold red-and-white Japanese touge hairpin chevron board on outer apex curves
        if ((edgeId === 's4aSwitchback1' && side === 1) || (edgeId === 's4cSwitchback2' && side === -1)) {
          h.at(bx, bz, yaw);
          h.box(0, f.y + 1.35, 0, 0.16, 2.7, 0.16, P.steelMid);
          h.box(0, f.y + 2.15, 0, 0.18, 0.95, 1.75, P.terracotta);
          h.box(side > 0 ? 0.12 : -0.12, f.y + 2.15, 0, 0.08, 0.52, 1.35, P.plasterLight);
          batches.glow.push({
            x: bx - f.rx * side * 0.16, y: f.y + 2.68, z: bz - f.rz * side * 0.16, yaw,
            sx: 0.18, sy: 0.18, sz: 0.18, color: glow(P.amber, RENDER.neonBrightness * 1.15),
          });
        }
        // Layered Japanese black-pine & cedar hillside grove behind roadside verge
        const tx = f.x + f.rx * side * (outer + 12.2 + kuroganeHash(u, side + 9, 5) * 5.0);
        const tz = f.z + f.rz * side * (outer + 12.2 + kuroganeHash(u, side + 9, 5) * 5.0);
        if (
          !(edgeId === 's4cSwitchback2' && tx >= -375 && tx <= -285 && tz >= -55 && tz <= 35) &&
          isClearOfRouteEnvelope(route, tx, f.y, tz, 4.0, 6.0) &&
          kuroganeWaterClearance(route, tx, tz) > 4.0
        ) {
          emitCliffPine(batches, tx, Math.max(0.2, f.y - 0.6), tz, yaw + u * 0.21, 1.1 + kuroganeHash(u, 3, side + 2) * 0.45);
        }
      }
    }
  }

  // Vermilion Japanese Hillside Torii Shrine Gate & stone lantern terrace overlooking S4a switchback
  const s4a = route.edgeById('s4aSwitchback1');
  if (s4a && s4a.length > 68) {
    const f = edgeFrame(s4a, 64, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const sx = f.x + f.rx * (f.rightOuter + 14.5);
    const sz = f.z + f.rz * (f.rightOuter + 14.5);
    if (isClearOfRouteEnvelope(route, sx, f.y, sz, 5.5, 8.0) && kuroganeWaterClearance(route, sx, sz) > 5.0) {
      const baseY = f.y + 0.6;
      h.at(sx, sz, yaw + Math.PI * 0.5);
      // Stone shrine plinth & stepped access stairs
      h.box(0, baseY * 0.5, 0, 9.4, baseY + 0.8, 7.6, P.basaltMid);
      // Classic vermilion Torii twin columns + curved upper kasagi crossbeam + lower nuki tie-beam
      const vermilion = 0xc93828;
      for (const lx of [-2.4, 2.4]) {
        h.cylinder(lx, baseY + 3.2, 0, 0.52, 6.0, vermilion);
        h.box(lx, baseY + 0.55, 0, 0.85, 0.9, 0.85, P.basaltDark);
      }
      h.box(0, baseY + 6.35, 0, 7.2, 0.46, 0.72, vermilion);
      h.box(0, baseY + 6.68, 0, 7.8, 0.28, 0.86, P.basaltDark);
      h.box(0, baseY + 5.15, 0, 6.2, 0.34, 0.48, vermilion);
      h.box(0, baseY + 5.75, 0, 0.58, 0.85, 0.36, P.basaltDark);
      // Pair of warm glowing stone toro shrine lanterns
      for (const lx of [-3.8, 3.8]) {
        h.box(lx, baseY + 1.15, 1.8, 0.62, 1.9, 0.62, P.concreteMid);
        batches.glow.push({
          x: sx + f.tx * lx - f.rx * 1.8, y: baseY + 1.85, z: sz + f.tz * lx - f.rz * 1.8, yaw,
          sx: 0.34, sy: 0.38, sz: 0.34, color: glow(P.amber, RENDER.neonBrightness * 1.25),
        });
      }
    }
  }

  // Dress S5 Bridge Jump solid approaches (leave the mid-bay jump flight path completely open)
  const s5 = route.edgeById('s5BridgeJump');
  if (s5) {
    for (const [u0, u1] of [[10, 72], [360, s5.length - 10]] as const) {
      emitRoadsideStrip(h, batches, {
        route, edge: s5, fromU: u0, toU: u1, side: -1,
        theme: 'canyon', low, spacing: low ? 26 : 18, seed: 25,
      });
      emitRoadsideStrip(h, batches, {
        route, edge: s5, fromU: u0, toU: u1, side: 1,
        theme: 'canyon', low, spacing: low ? 26 : 18, seed: 26,
      });
    }
  }
}

/**
 * Emits K2 Sculpted Basalt Escarpment & Substation, K3 Cliff Gallery Rock-Cut & Touge Overlook PA,
 * K4 Ridge Expressway rooftops, Interchange Station, Split Core, and Skyline Hero Towers.
 */
export function emitKuroganeRidge(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  plan: NetworkCityPlan | undefined,
  low: boolean,
): void {
  addEscarpmentAndSubstation(h, batches, route, low);
  addGalleryAndOverlookPA(h, batches, route, low);
  addRidgeExpresswayAndStation(h, batches, route, plan, low);
  addSkylineHeroTowers(h, batches, route, low);
  addTougeClimbDressing(h, batches, route, low);
}
