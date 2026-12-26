// Bespoke environmental set-pieces for Course 7 ("Sakuragi Old Town & Canal", `c7-sakuragi-canal`):
// 1. Blossom Avenue (`s0TramAve` -> `j1Turn` -> `s1OldTownEast`): mature forked leaning cherry trees
//    with irregular multi-tone blossom clouds & dark undersides, plus 5-tier vermilion Pagoda on a wooded rise.
// 2. Festival Market (`s1MarketApproach` -> `marketArcade` & `canalEmbankment`): timber frames, staggered cloth
//    awnings with sunlit gaps, sagging lantern strings, distinct food stalls, bicycle delivery nook, stone steps,
//    moored wooden canal boats and waterside seating terraces.
// 3. Canal Reveal (`s3WarehouseIn` / `s3WarehouseLink`, `s5DrawbridgeJump`, `s6DepotHairpin` / `s6CanalReturn`):
//    white-plaster Kura storehouses with black tile ridges & courtyards, weeping willows & curved pedestrian
//    footbridge framing the moving waterbus, and depot tram sheds + railway signal lamps.
// Pure Node-safe geometry batched into the shared Harbour mesh + CityBatches.
import type { NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../../track/trackMesh';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';
import {
  headingOf,
  isClearOfSakuragiRoads,
  SAKURAGI_FOOTBRIDGE_Z,
  SAKURAGI_MAIN_CANAL_X,
  SAKURAGI_PAGODA_POS,
  SAKURAGI_PALETTE as P,
  type SakuragiTreeAnchor,
} from './sakuragiCommon';

export interface CherryTreeOpts {
  height: number;
  leanX: number; // local +X leans toward the street
  spread: number;
  seed: number;
  archOverRoad?: boolean;
}

/**
 * Handcrafted mature cherry tree: visibly forked, leaning dark-bark trunk, tapering lateral boughs,
 * and overlapping irregular blossom clusters with darker undersides (`blossomUnder` -> `blossomMid` -> `blossomPale`).
 * Every overhanging limb stays >= 6.75 m high when `archOverRoad` is set so road headroom is strictly preserved.
 */
export function emitCherryTree(
  h: Harbour,
  x: number,
  z: number,
  yaw: number,
  opts: CherryTreeOpts,
  low: boolean,
): void {
  const { height, leanX, spread, seed, archOverRoad } = opts;
  const s = (k: number) => {
    const v = Math.sin(seed * 19.3 + k * 7.13) * 43758.5453;
    return v - Math.floor(v);
  };
  h.at(x, z, yaw);

  // Raised irregular stone-edged planted bed with warm garden earth, exposed surface roots & edge petals
  const bedW = 2.55 + s(71) * 0.65;
  const bedD = 2.85 + s(72) * 0.85;
  h.box(0.08, 0.22, -0.06, bedW, 0.44, bedD, P.graniteMid);
  h.box(-0.22, 0.20, 0.24, bedW * 0.78, 0.40, bedD * 0.76, P.graniteLight);
  h.box(0.02, 0.42, 0.0, bedW - 0.36, 0.22, bedD - 0.36, P.gardenSoil);
  h.box(-0.14, 0.48, 0.16, bedW * 0.56, 0.16, bedD * 0.56, P.springMoss);
  // Subtle pink fallen petal accents hugging the stone bed rim
  h.box(bedW * 0.34, 0.46, bedD * 0.24, 0.68, 0.06, 0.82, P.blossomPale);
  h.box(-bedW * 0.28, 0.46, -bedD * 0.30, 0.56, 0.06, 0.68, P.blossomMid);
  // Flared exposed surface roots & dark-bark trunk rising from the raised soil mound
  h.beam([0, 0.35, 0], [leanX * 0.45, 2.75, (s(1) - 0.5) * 0.35], 0.58, P.cherryBark, 0.54);
  h.beam([-0.52, 0.42, 0.46], [leanX * 0.14, 1.38, 0.06], 0.32, P.cherryBark, 0.28);
  h.beam([0.48, 0.42, -0.44], [leanX * 0.18, 1.25, -0.05], 0.28, P.cherryBark, 0.24);
  h.beam([-0.42, 0.40, -0.48], [leanX * 0.12, 1.15, -0.08], 0.26, P.cherryBark, 0.24);

  // Primary fork at y ~ 3.1 m into 3 tapering structural boughs
  const fx = leanX * 0.32;
  const fy = 3.1;
  const fz = (s(1) - 0.5) * 0.35;

  const roadReach = archOverRoad ? Math.max(2.6, spread * 0.92) : spread * 0.62;
  const roadLift = archOverRoad ? Math.max(7.35, height * 0.84) : Math.max(5.8, height * 0.78);

  const boughs: readonly [number, number, number, number, number][] = [
    // Primary overarching street bough: rises steeply outside the barrier to y >= 6.45 m BEFORE arching over the road!
    [fx + (archOverRoad ? 0.78 : roadReach * 0.55), archOverRoad ? Math.max(6.48, roadLift - 0.75) : fy + (roadLift - fy) * 0.58, fz + (s(2) - 0.5) * 1.1, 0.36, 0.32],
    // Secondary crown bough angling upward and slightly along the avenue
    [fx + leanX * 0.32 - 0.5, Math.max(archOverRoad ? 6.6 : 5.4, height * 0.78), fz + spread * 0.55, 0.34, 0.30],
    // Counter-balance rear/opposite bough giving asymmetric wind-shaped character
    [fx - spread * 0.48, height * 0.72, fz - spread * 0.46, 0.30, 0.28],
  ];

  const tips: [number, number, number, number][] = [];
  for (let i = 0; i < boughs.length; i++) {
    const [mx, my, mz, t1, t2] = boughs[i];
    h.beam([fx, fy, fz], [mx, my, mz], t1, P.cherryBark, t2);
    if (i === 0) {
      // Road-arch lateral limb extending horizontally high above the curb (both endpoints >= 6.45 m!)
      const tx = fx + roadReach;
      const ty = roadLift + (s(4) - 0.3) * 0.65;
      const tz = mz + (s(5) - 0.5) * 1.2;
      h.beam([mx, my, mz], [tx, ty, tz], 0.22, P.cherryBark, 0.20);
      tips.push([tx, ty + 0.35, tz, spread * 0.64]);
      if (!low) {
        const tx2 = mx + roadReach * 0.38;
        const ty2 = ty + 0.95;
        const tz2 = mz - 1.35 * (s(6) > 0.5 ? 1 : -1);
        h.beam([mx, my, mz], [tx2, ty2, tz2], 0.16, P.cherryBark, 0.15);
        tips.push([tx2, ty2 + 0.3, tz2, spread * 0.52]);
      }
    } else {
      const dirZ = i === 1 ? 1 : -1;
      const tx = mx + (i === 1 ? 0.42 : -0.75);
      const ty = Math.max(archOverRoad ? 7.25 : 5.6, my + 1.35 + s(i + 7) * 0.9);
      const tz = mz + dirZ * (0.9 + s(i + 9) * 0.7);
      h.beam([mx, my, mz], [tx, ty, tz], 0.20, P.cherryBark, 0.18);
      tips.push([tx, ty + 0.3, tz, spread * (i === 1 ? 0.58 : 0.48)]);
    }
  }
  // Upper crown leader keeping the silhouette asymmetric and ragged (never a uniform dome)
  const apexX = fx + leanX * 0.4 + (s(12) - 0.5) * 0.9;
  const apexY = Math.max(roadLift + 1.15, height);
  const apexZ = fz + (s(13) - 0.5) * 0.8;
  h.beam([boughs[1][0], boughs[1][1], boughs[1][2]], [apexX, apexY - 0.45, apexZ], 0.18, P.cherryBark, 0.16);
  tips.push([apexX, apexY, apexZ, spread * 0.54]);

  // Overlapping irregular blossom pads: darker dusty-rose underside -> mid pink -> sunlit pale crown cap
  for (let i = 0; i < tips.length; i++) {
    const [cx, cy, cz, r] = tips[i];
    const safeY = archOverRoad ? Math.max(7.25, cy) : cy;
    const wX = r * (1.28 + s(20 + i) * 0.45);
    const wZ = r * (1.12 + s(30 + i) * 0.52);
    const th = 0.72 + s(40 + i) * 0.38;
    // Darker blossom underside layer
    h.box(cx, safeY - th * 0.42, cz, wX * 0.94, th * 0.56, wZ * 0.92, P.blossomUnder);
    // Main irregular mid-pink cluster offset slightly
    h.box(cx + 0.25, safeY + th * 0.08, cz - 0.18, wX, th * 0.78, wZ, P.blossomMid);
    // Sunlit pale-blossom top pillow
    h.box(cx - 0.22, safeY + th * 0.58, cz + 0.22, wX * 0.76, th * 0.56, wZ * 0.78, P.blossomPale);
    if (!low && i < 3) {
      // Asymmetric blossom sub-lobe breaking up boxy silhouette edges
      const ox = (s(50 + i) - 0.5) * r * 1.15;
      const oz = (s(60 + i) - 0.5) * r * 1.15;
      h.box(cx + ox, safeY + 0.18, cz + oz, wX * 0.54, th * 0.62, wZ * 0.58, i % 2 === 0 ? P.blossomPale : P.blossomMid);
    }
  }
}

/** Graceful weeping willow tree leaning over the jade canal water with trailing leaf curtains. */
export function emitWillowTree(
  h: Harbour,
  x: number,
  z: number,
  yaw: number,
  leanX: number,
  height: number,
  low: boolean,
): void {
  h.at(x, z, yaw);
  h.beam([0, 0.2, 0], [leanX * 0.5, height * 0.48, 0], 0.46, P.darkTimber, 0.42);
  const bx = leanX * 0.5;
  const by = height * 0.48;
  const arms: readonly [number, number, number][] = [
    [bx + leanX * 1.15, height * 0.88, 1.1],
    [bx + leanX * 1.05, height * 0.92, -1.2],
    [bx - leanX * 0.35, height * 0.84, 0.2],
  ];
  for (let i = 0; i < arms.length; i++) {
    const [ax, ay, az] = arms[i];
    h.beam([bx, by, 0], [ax, ay, az], 0.24, P.darkTimber, 0.22);
    // Arching crown pad + hanging vertical weeping willow curtains
    h.box(ax, ay + 0.45, az, 2.8, 0.85, 2.6, P.willowLeaf);
    const strands = low ? 2 : 4;
    for (let k = 0; k < strands; k++) {
      const angle = (k / strands) * Math.PI * 2 + i;
      const sx = ax + Math.cos(angle) * 1.05;
      const sz = az + Math.sin(angle) * 1.05;
      const drop = 2.6 + (k % 2) * 0.95;
      h.box(sx, ay - drop * 0.45, sz, 0.34, drop, 0.34, k % 2 === 0 ? P.willowTip : P.willowLeaf);
    }
  }
}

/** Emits a raised irregular granite-and-moss tree bed with warm soil & fallen pink blossom accents. */
export function emitCherryTreeBed(h: Harbour, x: number, z: number, yaw: number, seed: number): void {
  const s = (k: number) => {
    const v = Math.sin(seed * 19.3 + k * 7.13) * 43758.5453;
    return v - Math.floor(v);
  };
  h.at(x, z, yaw);
  const bedW = 2.55 + s(71) * 0.65;
  const bedD = 2.85 + s(72) * 0.85;
  h.box(0.08, 0.22, -0.06, bedW, 0.44, bedD, P.graniteMid);
  h.box(-0.22, 0.20, 0.24, bedW * 0.78, 0.40, bedD * 0.76, P.graniteLight);
  h.box(0.02, 0.42, 0.0, bedW - 0.36, 0.22, bedD - 0.36, P.gardenSoil);
  h.box(-0.14, 0.48, 0.16, bedW * 0.56, 0.16, bedD * 0.56, P.springMoss);
  h.box(bedW * 0.34, 0.46, bedD * 0.24, 0.68, 0.06, 0.82, P.blossomPale);
  h.box(-bedW * 0.28, 0.46, -bedD * 0.30, 0.56, 0.06, 0.68, P.blossomMid);
}

/**
 * Scene 1a: Raised stone-and-moss tree beds & instanced overarching cherry tree anchors framing
 * `s0TramAve` (clear of catenary wires), `j1Turn`, and `s1OldTownEast` with a deliberate Pagoda gap.
 */
export function emitBlossomAvenueTrees(
  h: Harbour,
  route: NetworkRoute,
  low: boolean,
  anchors?: SakuragiTreeAnchor[],
): void {
  // 1. S0 Tram Avenue East promenade (`x = +10.2..+11.2 m`, leaning left/west over road edge)
  const eastGroups: readonly [number, number, number, number][] = low
    ? [
        [-186, 10.6, 8.8, 3.8],
        [-138, 10.4, 9.6, 4.1],
        [-92, 10.8, 8.4, 3.6],
        [-46, 10.5, 9.4, 4.0],
      ]
    : [
        [-192, 10.5, 9.2, 4.0],
        [-174, 10.9, 8.2, 3.4],
        [-144, 10.3, 9.8, 4.2],
        [-126, 10.7, 8.6, 3.7],
        [-94, 10.4, 9.5, 4.0],
        [-78, 11.0, 8.0, 3.3],
        [-48, 10.4, 9.4, 4.1],
        [-30, 10.8, 8.4, 3.5],
      ];
  eastGroups.forEach(([z, x, height], i) => {
    if (!isClearOfSakuragiRoads(route, x, 2.0, z, 1.4, 6.0)) return;
    // yaw = Math.PI -> local +X points West (-X) across S0 road!
    emitCherryTreeBed(h, x, z, Math.PI, 101 + i * 7);
    anchors?.push({ x, z, yaw: Math.PI, kind: 'sakuraArch', scale: height / 9.4, seed: 101 + i * 7, priority: true });
  });

  // 2. S0 Tram Avenue West promenade outside the tramway (`x = -17.4..-18.6 m`, framing the moving streetcar!)
  const westGroups: readonly [number, number, number, number][] = low
    ? [
        [-178, -17.8, 9.8, 4.2],
        [-124, -18.2, 10.4, 4.4],
        [-68, -17.6, 9.4, 4.0],
      ]
    : [
        [-184, -17.6, 10.2, 4.3],
        [-164, -18.3, 9.0, 3.8],
        [-130, -17.5, 10.6, 4.4],
        [-112, -18.2, 9.4, 3.9],
        [-72, -17.6, 10.0, 4.2],
        [-54, -18.4, 8.8, 3.6],
        [-22, -17.8, 9.6, 4.0],
      ];
  westGroups.forEach(([z, x, height], i) => {
    if (!isClearOfSakuragiRoads(route, x, 2.0, z, 1.4, 6.0)) return;
    // yaw = 0 -> local +X points East (+X) over the tramway & toward S0 road!
    emitCherryTreeBed(h, x, z, 0, 211 + i * 11);
    anchors?.push({ x, z, yaw: 0, kind: 'sakuraArch', scale: height / 9.4, seed: 211 + i * 11, priority: true });
  });

  // 3. `j1Turn` outer blossom frame (leaving a deliberate open sightline gap toward the Pagoda at x=58, z=-378!)
  const j1 = route.edgeById('j1Turn');
  if (j1) {
    for (const u of low ? [12, 46] : [10, 26, 48]) {
      const f = edgeFrame(j1, u, 0.56, 0.56);
      const lat = f.rightOuter + 2.6;
      const tx = f.x + f.rx * lat;
      const tz = f.z + f.rz * lat;
      if (!isClearOfSakuragiRoads(route, tx, 2.0, tz, 1.6, 6.0)) continue;
      const yaw = headingOf(f.tx, f.tz);
      emitCherryTreeBed(h, tx, tz, yaw, 301 + u);
      anchors?.push({ x: tx, z: tz, yaw, kind: 'sakuraArch', scale: 0.98, seed: 301 + u, priority: true });
    }
  }

  // 4. `s1OldTownEast` Blossom Avenue continuation (with a Pagoda viewing gap at u=34..60 on left!)
  const s1 = route.edgeById('s1OldTownEast');
  if (s1) {
    const spots: readonly [number, -1 | 1, number][] = low
      ? [
          [16, -1, 9.2],
          [72, -1, 9.5],
          [34, 1, 8.8],
          [66, 1, 9.4],
        ]
      : [
          [14, -1, 9.4],
          [28, -1, 8.5],
          [66, -1, 9.6],
          [80, -1, 8.7],
          [20, 1, 8.9],
          [44, 1, 9.5],
          [60, 1, 8.4],
          [78, 1, 9.2],
        ];
    spots.forEach(([u, side, height], i) => {
      const f = edgeFrame(s1, u, 0.56, 0.56);
      const lat = (side < 0 ? f.leftOuter : f.rightOuter) + 2.35;
      const tx = f.x + f.rx * side * lat;
      const tz = f.z + f.rz * side * lat;
      if (!isClearOfSakuragiRoads(route, tx, 2.0, tz, 1.5, 6.0)) return;
      const treeYaw = headingOf(f.tx, f.tz) + (side < 0 ? Math.PI : 0);
      emitCherryTreeBed(h, tx, tz, treeYaw, 401 + i * 13);
      anchors?.push({ x: tx, z: tz, yaw: treeYaw, kind: 'sakuraArch', scale: height / 9.4, seed: 401 + i * 13, priority: true });
    });
  }
}

/**
 * Scene 1b: Distant 5-tier vermilion Pagoda perched on a sculpted wooded rise (`SAKURAGI_PAGODA_POS`),
 * visible through the Blossom Avenue gap near `j1Turn`/`s1OldTownEast` and again from `s6CanalReturn`.
 */
export function emitPagodaOnWoodedRise(h: Harbour, batches: CityBatches, low: boolean): void {
  const [px, , pz] = SAKURAGI_PAGODA_POS;
  h.at(px, pz, 0.22);

  // Dressed granite temple terrace retaining walls seated solidly into the sculpted 3D hill (`sakuragi-terrain`)
  h.box(0, 12.6, 0, 18.8, 4.2, 18.8, P.graniteMid);
  h.box(0, 14.7, 0, 19.6, 0.45, 19.6, P.graniteLight);
  // Low stone sanctuary balustrade bordering the summit terrace
  for (const sgn of [-1, 1]) {
    h.box(sgn * 9.3, 15.25, 0, 0.38, 0.72, 18.8, P.graniteLight);
    h.box(0, 15.25, -9.3, 18.8, 0.72, 0.38, P.graniteLight);
  }
  for (const sx of [-6.4, 6.4]) h.box(sx, 15.25, 9.3, 6.2, 0.72, 0.38, P.graniteLight);

  // Intermediate stone terrace landing (`y = 6.8 m`, `z = +21`) & continuous granite stair flights from forecourt to summit
  h.box(0, 5.2, 21.5, 11.2, 3.6, 7.6, P.graniteMid);
  h.box(0, 7.05, 21.5, 11.8, 0.35, 8.2, P.graniteLight);
  // Lower stair flight (forecourt `z = 36` -> mid landing `z = 24`)
  for (let i = 0; i < 6; i++) {
    h.box(0, 0.6 + i * 1.05, 35.0 - i * 2.1, 5.0, 1.4, 2.4, i % 2 === 0 ? P.graniteLight : P.graniteMid);
  }
  // Upper stair flight (mid landing `z = 18` -> summit terrace `z = 9.5`)
  for (let i = 0; i < 5; i++) {
    h.box(0, 7.6 + i * 1.4, 17.8 - i * 1.85, 4.8, 1.6, 2.2, i % 2 === 0 ? P.graniteLight : P.graniteMid);
  }
  // Flanking granite stone lanterns (`ishidoro`) at forecourt entry & mid landing
  for (const [lx, ly, lz] of [[-4.2, 0.0, 36.2], [4.2, 0.0, 36.2], [-4.6, 7.2, 22.0], [4.6, 7.2, 22.0]] as const) {
    h.box(lx, ly + 0.9, lz, 0.65, 1.8, 0.65, P.graniteMid);
    h.box(lx, ly + 2.05, lz, 0.88, 0.65, 0.88, P.warmWindow);
    h.cone(lx, ly + 2.65, lz, 1.35, 0.72, P.graniteDark);
  }
  // Vermilion Torii gate with upturned kasagi tips framing the intermediate landing
  for (const sx of [-3.2, 3.2]) {
    h.box(sx, 7.2, 20.5, 0.95, 0.9, 0.95, P.graniteDark);
    h.cylinder(sx, 10.6, 20.5, 0.60, 7.6, P.vermilion);
  }
  h.box(0, 14.1, 20.5, 8.8, 0.68, 0.88, P.vermilion);
  h.box(0, 14.65, 20.5, 9.6, 0.34, 1.08, P.blackTile);
  h.beam([-4.6, 14.7, 20.5], [-5.6, 15.15, 20.5], 0.36, P.blackTile, 1.08);
  h.beam([4.6, 14.7, 20.5], [5.6, 15.15, 20.5], 0.36, P.blackTile, 1.08);
  h.box(0, 12.7, 20.5, 7.2, 0.42, 0.52, P.vermilion);
  h.box(0, 13.4, 20.5, 0.72, 1.15, 0.32, P.ironDark);

  // Secondary tiled temple bell pavilion (`shoro` / secondary roof) perched on the West hillside shoulder
  h.box(-17.5, 7.2, 8.5, 10.4, 6.4, 9.6, P.graniteMid);
  h.box(-17.5, 10.5, 8.5, 11.0, 0.38, 10.2, P.graniteLight);
  for (const ox of [-3.6, 3.6]) {
    for (const oz of [-3.2, 3.2]) {
      h.box(-17.5 + ox, 13.0, 8.5 + oz, 0.48, 4.8, 0.48, P.vermilion);
    }
  }
  h.box(-17.5, 12.2, 8.5, 6.8, 3.2, 5.8, P.ivoryPlaster);
  h.cylinder(-17.5, 13.8, 8.5, 1.5, 1.9, P.verdigris); // suspended bronze temple bell
  h.beam([-23.2, 15.2, 8.5], [-17.5, 17.8, 8.5], 0.38, P.blackTile, 11.2);
  h.beam([-11.8, 15.2, 8.5], [-17.5, 17.8, 8.5], 0.38, P.blackTile, 11.2);
  h.box(-17.5, 17.95, 8.5, 0.62, 0.56, 11.6, P.blackTile);
  // Temple forest (cedars, flowering sakura, maples & bamboo) is emitted organically by `sakuragiForest.ts`!

  // Monumental 5-tier Sakuragi Pagoda (`y = 14.9..54 m`) — unmistakable silhouette in daylight, dusk, night & greyscale!
  let curY = 14.9;
  for (let tier = 0; tier < 5; tier++) {
    const coreW = 10.4 - tier * 1.35;
    const tierH = 5.4 - tier * 0.35;
    const eaveW = coreW + 5.6 - tier * 0.45;
    // Ivory plaster sanctuary core with vermilion corner pillars & veranda rail
    h.box(0, curY + tierH * 0.5, 0, coreW, tierH, coreW, P.ivoryPlaster);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        h.box(sx * (coreW * 0.5 + 0.12), curY + tierH * 0.5, sz * (coreW * 0.5 + 0.12), 0.52, tierH, 0.52, P.vermilion);
      }
    }
    // Deep sweeping dark-tile pagoda roof with upturned ridge silhouette
    const roofY = curY + tierH;
    h.box(0, roofY + 0.35, 0, eaveW, 0.58, eaveW, P.vermilion); // bracket eaves soffit
    h.box(0, roofY + 0.92, 0, eaveW + 0.5, 0.65, eaveW + 0.5, P.blackTile);
    h.box(0, roofY + 1.62, 0, eaveW * 0.78, 0.78, eaveW * 0.78, P.slateRoof);
    if (!low) {
      // Corner hip ridges & upturned eaves finials
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          h.box(sx * (eaveW * 0.51), roofY + 1.35, sz * (eaveW * 0.51), 0.75, 0.55, 0.75, P.blackTile);
        }
      }
    }
    curY = roofY + 1.95;
  }
  // Towering bronze `sorin` spire crown
  h.cone(0, curY + 1.4, 0, 5.4, 2.8, P.blackTile);
  h.cylinder(0, curY + 6.4, 0, 0.48, 8.6, P.brassTrim);
  for (let r = 0; r < 4; r++) {
    h.cylinder(0, curY + 4.0 + r * 1.15, 0, 1.15 - r * 0.12, 0.24, P.brassTrim);
  }
  // Warm temple lantern accent glow along first & top tiers (subtle in daylight, glowing beacon at night)
  batches.glow.push(
    { x: px, y: 18.2, z: pz, yaw: 0.22, sx: 11.4, sy: 0.35, sz: 11.4, color: glow(P.amberLamp, RENDER.neonBrightness * 0.95) },
    { x: px, y: curY + 10.6, z: pz, yaw: 0.22, sx: 0.65, sy: 0.65, sz: 0.65, color: glow(P.amberLamp, RENDER.neonBrightness * 1.15) },
  );
}

/**
 * Scene 2a: Festival Market (`s1MarketApproach` -> `marketArcade`):
 * Lowers the apparent ceiling with dark-timber portal frames, alternating cloth awnings with sunlit gaps,
 * sagging chochin lantern strings (clear of J3/J4 signs & >= 6.35 m road headroom), distinct stall groups
 * with counters, noren curtains, trays, handwritten boards, and a bicycle delivery nook.
 */
export function emitFestivalMarketCanopyAndStalls(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  const arcade = route.edgeById('marketArcade');
  if (!arcade) return;

  const step = low ? 16 : 10;
  const awningCols = [P.awningCoral, P.awningCream, P.awningIndigo, P.awningTeal, P.vermilion] as const;
  const stallBoards = ['STALL_YAKITORI', 'STALL_DANGO', 'STALL_RAMEN', 'STALL_TAIYAKI'] as const;
  let idx = 0;

  for (let u = 16; u <= arcade.length - 16; u += step) {
    const f = edgeFrame(arcade, u, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const leftPost = f.leftOuter + 0.9;
    const rightPost = f.rightOuter + 0.9;
    const pLX = f.x - f.rx * leftPost;
    const pLZ = f.z - f.rz * leftPost;
    const pRX = f.x + f.rx * rightPost;
    const pRZ = f.z + f.rz * rightPost;
    if (
      !isClearOfSakuragiRoads(route, pLX, 2.0, pLZ, 0.6, 6.0) ||
      !isClearOfSakuragiRoads(route, pRX, 2.0, pRZ, 0.6, 6.0)
    ) {
      continue;
    }

    const span = leftPost + rightPost;
    const midX = (leftPost - rightPost) * 0.5;
    const beamY = 6.95 + (idx % 2) * 0.35; // tight, intimate overhead rhythm while strictly >= 6.4 m headroom
    h.at(f.x, f.z, yaw);

    // Dark-timber portal posts with stone plinths, vermilion tie-brackets & knee braces
    for (const px of [leftPost, -rightPost]) {
      h.box(px, 0.45, 0, 0.68, 0.9, 0.68, P.graniteMid);
      h.box(px, beamY * 0.5, 0, 0.38, beamY + 0.25, 0.38, P.darkTimber);
      h.box(px, beamY - 0.12, 0, 0.56, 0.32, 0.56, P.vermilion);
    }
    h.box(midX, beamY + 0.28, 0, span + 0.4, 0.32, 0.34, P.darkTimber);
    h.beam([leftPost, beamY - 0.95, 0], [leftPost - 1.5, beamY + 0.18, 0], 0.20, P.vermilion, 0.22);
    h.beam([-rightPost, beamY - 0.95, 0], [-rightPost + 1.5, beamY + 0.18, 0], 0.20, P.vermilion, 0.22);

    // Alternating cloth sun-awnings spanning 2 of every 3 bays -> leaves bright shafts of spring sun!
    if (idx % 3 !== 2) {
      const clothCol = awningCols[idx % awningCols.length];
      const clothCol2 = awningCols[(idx + 2) % awningCols.length];
      const clothLen = step * 0.74;
      // Gently pitched two-piece cloth sails with a narrow sunlit ridge slot
      h.beam([leftPost - 0.15, beamY + 0.35, 0], [midX + 0.55, beamY + 1.15, 0], 0.10, clothCol, clothLen);
      h.beam([-rightPost + 0.15, beamY + 0.35, 0], [midX - 0.55, beamY + 1.15, 0], 0.10, clothCol2, clothLen);
    }

    // Sagging festival chochin lantern string across the arcade (strictly >= 6.35 m at center sag!)
    const lanternCount = low ? 5 : 9;
    const catY = beamY + 0.18;
    const sagDepth = 0.52;
    for (let k = 0; k < lanternCount; k++) {
      const t = (k + 0.5) / lanternCount;
      const lx = leftPost - 0.4 - t * (span - 0.8);
      const sag = 4 * t * (1 - t) * sagDepth;
      const ly = Math.max(6.48, catY - sag - 0.24);
      const isRed = (k + idx) % 2 === 0;
      h.cylinder(lx, ly, 0.0, 0.36, 0.48, isRed ? P.lanternRed : P.lanternPaper);
      if (!low) {
        h.cylinder(lx, ly + 0.26, 0, 0.22, 0.08, P.darkTimber);
        h.cylinder(lx, ly - 0.26, 0, 0.22, 0.08, P.darkTimber);
      }
      if (!low && k % 2 === 1) {
        // Warm glow core inside every other lantern (keeps batch lean)
        batches.glow.push({
          x: f.x - f.rx * lx,
          y: ly,
          z: f.z - f.rz * lx,
          yaw,
          sx: 0.28,
          sy: 0.36,
          sz: 0.28,
          color: cityAccent(isRed ? 0xff7b48 : P.amberLamp, RENDER.neonBrightness * 0.95, f.x, f.z),
        });
      }
    }
    // Catenary support cord
    h.beam([leftPost, catY, 0], [midX, catY - sagDepth, 0], 0.04, P.ironDark, 0.04);
    h.beam([-rightPost, catY, 0], [midX, catY - sagDepth, 0], 0.04, P.ironDark, 0.04);

    // Distinct Festival Stall Groups tucked behind the right-side market frontage (`side = +1`, local -X)
    const stallX = -(rightPost + 1.85);
    const swx = f.x + f.rx * (rightPost + 1.85);
    const swz = f.z + f.rz * (rightPost + 1.85);
    if (isClearOfSakuragiRoads(route, swx, 1.5, swz, 1.6, 5.5)) {
      const stallLen = Math.min(8.4, step - 1.2);
      const boardLabel = stallBoards[idx % stallBoards.length];
      // Stone stall apron & iron drainage gutter channel hugging the stall front
      h.box(stallX + 0.0, 0.05, 0, 3.6, 0.14, stallLen + 0.8, P.cobbleWarm);
      h.box(stallX + 1.45, 0.08, 0, 0.32, 0.12, stallLen + 0.8, P.ironDark);
      // Timber market stall back-frame & sloped tiled/cloth stall canopy
      h.box(stallX - 1.2, 1.85, 0, 1.8, 3.7, stallLen, idx % 2 === 0 ? P.ivoryPlaster : P.creamPlaster);
      h.box(stallX - 0.6, 3.82, 0, 3.2, 0.24, stallLen + 0.4, awningCols[(idx + 1) % awningCols.length]);
      // Serving counter & trays of festival food
      h.box(stallX + 0.45, 0.58, 0, 0.92, 1.16, stallLen * 0.86, P.timberWarm);
      h.box(stallX + 0.48, 1.20, 0, 1.05, 0.12, stallLen * 0.88, P.ivoryPlaster);
      for (let t = -2; t <= 2; t++) {
        const tz = t * (stallLen * 0.15);
        h.box(stallX + 0.48, 1.34, tz, 0.62, 0.16, 0.72, P.darkTimber);
        h.box(stallX + 0.48, 1.48, tz, 0.48, 0.14, 0.52, [0xe64b35, 0xf2b949, 0xf4a8bc, 0x6ea64d][(idx + t + 4) % 4]);
      }
      // Split noren fabric curtains hanging across the upper stall opening
      const norenCol = awningCols[(idx + 3) % awningCols.length];
      for (let n = -1; n <= 1; n++) {
        h.box(stallX + 0.58, 2.82, n * (stallLen * 0.24), 0.10, 0.92, stallLen * 0.20, norenCol);
      }
      // Hand-lettered stall menu board mounted above the counter facing the road (+localX)
      h.box(stallX + 0.22, 4.45, 0, 0.24, 1.18, Math.min(4.6, stallLen * 0.62), P.darkTimber);
      h.panel(stallX + 0.36, 4.45, 0, Math.min(4.3, stallLen * 0.58), 1.04, boardLabel, 0xffffff, Math.PI * 0.5);

      // Bicycle delivery nook tucked in the alley gap every 3rd bay (cargo bike + wooden delivery crate)
      if (!low && idx % 3 === 1) {
        const bz = stallLen * 0.5 + 0.75;
        const bx = stallX + 0.2;
        h.box(bx, 0.52, bz - 0.55, 0.14, 0.64, 0.64, P.ironDark); // rear wheel
        h.box(bx, 0.52, bz + 0.55, 0.14, 0.64, 0.64, P.ironDark); // front wheel
        h.beam([bx, 0.55, bz - 0.55], [bx, 0.92, bz + 0.45], 0.08, P.trussTeal, 0.08);
        h.box(bx, 1.12, bz - 0.48, 0.48, 0.42, 0.52, P.timberWarm); // wooden delivery crate
        h.box(bx, 1.15, bz + 0.52, 0.52, 0.08, 0.10, P.steelLight); // handlebars
      }
    }

    // Back-row tiled machiya shopfronts behind the stalls (giving stepped rooflines & believable service backs!)
    const shopLat = rightPost + 6.8;
    const sx = f.x + f.rx * shopLat;
    const sz = f.z + f.rz * shopLat;
    if (idx % 2 === 0 && isClearOfSakuragiRoads(route, sx, 2.0, sz, 4.0, 6.0)) {
      const wShop = Math.min(18, step * 1.65);
      const hShop = 7.8 + (idx % 3) * 1.8;
      h.at(f.x, f.z, yaw);
      h.box(-shopLat, hShop * 0.5, 0, 5.8, hShop, wShop, idx % 4 === 0 ? P.ivoryPlaster : P.creamPlaster);
      // Stone delivery alley foundation & back-side timber service doors/awning/crates
      h.box(-shopLat - 3.6, 0.06, 0, 3.2, 0.14, wShop + 1.2, P.cobbleDark);
      h.box(-shopLat - 2.95, 1.35, -wShop * 0.22, 0.18, 2.4, 2.2, P.darkTimber);
      h.box(-shopLat - 3.55, 2.72, -wShop * 0.22, 1.35, 0.16, 2.8, P.slateRoof);
      if (!low) {
        h.box(-shopLat - 3.45, 0.52, wShop * 0.22, 0.95, 0.85, 1.4, P.timberWarm);
        h.box(-shopLat - 3.50, 1.15, wShop * 0.24, 0.72, 0.55, 0.9, P.awningCream);
      }
      // Stepped black-tile pitched gable roof readable from both the market and canalEmbankment!
      h.beam([-shopLat - 3.2, hShop + 0.2, 0], [-shopLat, hShop + 2.4, 0], 0.34, P.blackTile, wShop + 0.6);
      h.beam([-shopLat + 3.2, hShop + 0.2, 0], [-shopLat, hShop + 2.4, 0], 0.34, P.blackTile, wShop + 0.6);
      h.box(-shopLat, hShop + 2.55, 0, 0.48, 0.42, wShop + 0.8, P.blackTile);
    }
    idx++;
  }
}

/**
 * Scene 2b: `canalEmbankment` sunny waterside alternative — stone steps descending to the jade canal,
 * tied wooden boats with mooring pilings, waterside timber seating terraces, and stepped market roofs across the corridor.
 */
export function emitCanalEmbankmentPromenade(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
  anchors?: SakuragiTreeAnchor[],
): void {
  const emb = route.edgeById('canalEmbankment');
  if (!emb) return;

  // Stone steps, waterside timber seating & tied wooden boats descending toward the North Canal Basin (`x = 126, z = -495..-368`)
  const stepPositions = low ? [-476, -432, -388] : [-484, -456, -428, -400, -376];
  for (let i = 0; i < stepPositions.length; i++) {
    const z = stepPositions[i];
    // East bank stone steps descending from seawall (`x = 137.2`) down to canal water (`x = 133.5`)
    if (isClearOfSakuragiRoads(route, 136.0, 0.6, z, 2.5, 4.0)) {
      h.at(136.0, z, 0);
      for (let s = 0; s < 4; s++) {
        h.box(-s * 0.85, 0.85 - s * 0.22, 0, 1.0, 0.26, 7.6, s % 2 === 0 ? P.graniteLight : P.graniteMid);
      }
      // Timber waterside seating deck + bench + spring parasol on the canal edge terrace
      if (isClearOfSakuragiRoads(route, 137.0, 1.2, z + 4.8, 2.2, 4.0)) {
        h.box(1.0, 0.42, 4.8, 2.4, 0.22, 4.8, P.timberWarm);
        h.box(1.0, 0.78, 4.8, 0.65, 0.16, 3.6, P.darkTimber);
        if (!low && i % 2 === 0) {
          h.cylinder(1.1, 1.85, 4.8, 0.10, 2.8, P.darkTimber);
          h.cone(1.1, 3.25, 4.8, 2.5, 0.65, i % 4 === 0 ? P.vermilion : P.awningCream);
        }
      }
    }

    // Tied wooden canal boat (traditional flat-bottomed timber wasen skiff) bobbing beside mooring posts
    const bx = 129.8 - (i % 2) * 1.4;
    const bYaw = (i % 2 === 0 ? 0.12 : -0.14);
    h.at(bx, z + 1.5, bYaw);
    h.box(0, 0.36, 0, 2.1, 0.52, 7.8, P.woodBoat);
    h.box(0, 0.66, 0, 1.85, 0.16, 6.2, P.timberWarm);
    h.box(0, 0.82, 0, 1.5, 0.12, 0.65, P.darkTimber); // thwart seat
    if (!low) {
      h.box(0, 1.48, -0.8, 1.8, 0.12, 3.2, P.awningCream); // bamboo sun-canopy roof
      for (const sx of [-0.82, 0.82]) {
        for (const sz of [-2.1, 0.5]) h.box(sx, 1.02, sz, 0.08, 0.92, 0.08, P.darkTimber);
      }
      // Mooring rope to piling
      h.beam([1.0, 0.62, 2.8], [3.2, 0.92, 2.4], 0.05, P.awningCream, 0.05);
    }
    h.cylinder(3.2, 0.65, 2.4, 0.24, 1.8, P.darkTimber);
    h.cylinder(3.2, 0.65, -2.6, 0.24, 1.8, P.darkTimber);
  }

  // West bank of North Canal (`x = 104..113`): canal-side park benches, stone waterline masonry,
  // step-down paths, weeping willows & cherry trees framing the sunny view across the water!
  h.at(112.4, -432, 0);
  h.box(0, 0.42, 0, 1.5, 0.96, 144, P.graniteMid);
  h.box(0, 0.94, 0, 1.8, 0.20, 144, P.graniteLight);
  for (let z = -486; z <= -376; z += low ? 34 : 22) {
    if (Math.abs(z) % 44 < 22) {
      anchors?.push({ x: 111.2, z, yaw: 0, kind: 'willow', scale: 0.96, seed: 550 + Math.abs(z), priority: true });
    } else {
      anchors?.push({ x: 103.5, z, yaw: 0, kind: 'sakura', scale: 0.98, seed: 600 + Math.abs(z), priority: true });
    }
    // Park timber bench & stone garden lantern lining the step-down gravel path (`x = 108.4`)
    h.at(108.6, z + 7.5, 0);
    h.box(0, 0.48, 0, 0.72, 0.14, 2.6, P.timberWarm);
    for (const bz of [-0.95, 0.95]) h.box(0, 0.24, bz, 0.64, 0.48, 0.16, P.darkTimber);
    if (!low && Math.abs(z) % 44 < 22) {
      h.box(-1.6, 0.75, 2.2, 0.48, 1.5, 0.48, P.graniteMid);
      h.cone(-1.6, 1.72, 2.2, 0.95, 0.45, P.graniteDark);
    }
  }

  // Stepped dark-tile market backs & service eaves along the east shoulder between `canalEmbankment` and `marketArcade`
  for (let u = 28; u <= emb.length - 28; u += low ? 34 : 22) {
    const f = edgeFrame(emb, u, 0.56, 0.56);
    const lat = f.rightOuter + 6.2;
    const rx = f.x + f.rx * lat;
    const rz = f.z + f.rz * lat;
    if (!isClearOfSakuragiRoads(route, rx, 2.0, rz, 3.2, 6.0)) continue;
    const yaw = headingOf(f.tx, f.tz);
    h.at(rx, rz, yaw);
    const bh = 6.2 + (Math.floor(u / 22) % 3) * 1.4;
    h.box(0, 0.08, 0, 6.4, 0.16, 12.6, P.cobbleWarm);
    h.box(0, bh * 0.5, 0, 5.2, bh, 11.5, P.ivoryPlaster);
    // Visible market rear-side timber shutters, delivery door & low plaster garden screen facing `canalEmbankment`
    h.box(2.65, 1.35, -2.4, 0.18, 2.4, 2.2, P.darkTimber);
    h.box(2.65, bh * 0.66, 2.2, 0.18, 1.5, 3.2, P.timberWarm);
    h.box(3.15, 2.7, -2.4, 1.1, 0.16, 2.8, P.awningTeal);
    h.beam([-3.2, bh, 0], [0, bh + 2.0, 0], 0.30, P.blackTile, 12.2);
    h.beam([3.2, bh, 0], [0, bh + 2.0, 0], 0.30, P.blackTile, 12.2);
    h.box(0, bh + 2.1, 0, 0.42, 0.36, 12.4, P.blackTile);
    batches.glow.push({
      x: rx - f.rx * 2.8, y: 3.4, z: rz - f.rz * 2.8, yaw, sx: 0.32, sy: 0.42, sz: 0.32,
      color: cityAccent(P.amberLamp, RENDER.neonBrightness * 0.85, rx, rz),
    });
  }
}

/**
 * Scene 3a: Tightening white-plaster Kura storehouses, black tile ridges, deep eaves & small courtyard walls
 * along `s3WarehouseIn` and `s3WarehouseLink` (`u = 18..224 m`, bridging smoothly into the southern brick warehouses).
 */
export function emitKuraStorehouses(
  h: Harbour,
  route: NetworkRoute,
  low: boolean,
  anchors?: SakuragiTreeAnchor[],
): void {
  const s3 = route.edgeById('s3WarehouseLink');
  if (!s3) return;

  // Frame `s3WarehouseIn` & `j5Thru` entry with paired Kura corner storehouses
  const s3In = route.edgeById('s3WarehouseIn');
  if (s3In) {
    const f = edgeFrame(s3In, s3In.length * 0.5, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    for (const side of [-1, 1] as const) {
      const lat = (side < 0 ? f.leftOuter : f.rightOuter) + 6.6;
      const cx = f.x + f.rx * side * lat;
      const cz = f.z + f.rz * side * lat;
      if (!isClearOfSakuragiRoads(route, cx, 2.0, cz, 4.4, 6.0)) continue;
      h.at(cx, cz, yaw);
      emitSingleKura(h, 7.6, 13.0, 9.2, side, low, 0);
    }
  }

  // Continuous tightening Kura storehouses & small walled courtyards around the `s3WarehouseLink` loop (`u = 18..224`)
  const step = low ? 32 : 22;
  let idx = 0;
  for (let u = 18; u <= 224; u += step) {
    const f = edgeFrame(s3, u, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    for (const side of [-1, 1] as const) {
      const outer = side < 0 ? f.leftOuter : f.rightOuter;
      const depth = 8.4;
      const bodyLat = outer + 2.8 + depth * 0.5;
      const cx = f.x + f.rx * side * bodyLat;
      const cz = f.z + f.rz * side * bodyLat;
      if (!isClearOfSakuragiRoads(route, cx, 2.0, cz, depth * 0.5 + 1.5, 6.0)) continue;

      h.at(cx, cz, yaw);
      if (idx % 4 === 2) {
        // Complete walled plaster courtyard: gravel floor, 3-sided tiled walls, gate leading to lane, planted corner & small shed!
        const wallX = -side * (depth * 0.5 - 0.6);
        const yardLen = step - 2.6;
        // Raked light-gravel courtyard interior & stone lane entry step
        h.box(0, 0.06, 0, depth + 0.4, 0.14, yardLen + 0.4, P.gardenGravel);
        h.box(wallX, 0.08, 0, 1.8, 0.16, 3.6, P.cobbleWarm);
        // Front wall + rear wall + side return walls enclosing the courtyard cleanly
        h.box(wallX, 1.35, 0, 0.55, 2.7, yardLen, P.ivoryPlaster);
        h.box(wallX, 2.85, 0, 0.92, 0.36, yardLen + 0.4, P.blackTile);
        h.box(-wallX, 1.25, 0, 0.5, 2.5, yardLen, P.ivoryPlaster);
        h.box(-wallX, 2.62, 0, 0.85, 0.32, yardLen + 0.3, P.blackTile);
        for (const end of [-1, 1]) {
          h.box(0, 1.25, end * (yardLen * 0.5 - 0.25), depth, 2.5, 0.48, P.ivoryPlaster);
          h.box(0, 2.62, end * (yardLen * 0.5 - 0.25), depth + 0.3, 0.32, 0.82, P.blackTile);
        }
        // Timber courtyard roofed gate opening toward the road/lane
        h.box(wallX, 2.4, 0, 1.3, 3.6, 3.4, P.darkTimber);
        h.box(wallX, 4.35, 0, 2.2, 0.42, 4.4, P.blackTile);
        // Small timber-and-tile storehouse shed tucked in one rear corner
        h.box(-wallX * 0.45, 1.75, -yardLen * 0.26, 3.2, 3.4, 4.4, P.timberWarm);
        h.box(-wallX * 0.45, 3.65, -yardLen * 0.26, 3.8, 0.36, 5.0, P.blackTile);
        // Planted mossy garden corner + granite water basin (`tsukubai`) + sculpted courtyard tree anchor
        h.box(wallX * 0.1, 0.24, yardLen * 0.26, 3.4, 0.36, 4.2, P.springMoss);
        if (!low) {
          h.cylinder(0.2, 0.58, yardLen * 0.24, 0.62, 0.65, P.graniteMid);
          h.cylinder(0.2, 0.92, yardLen * 0.24, 0.44, 0.10, P.canalShallow);
        }
        const treeWx = cx + Math.sin(yaw) * (yardLen * 0.24);
        const treeWz = cz + Math.cos(yaw) * (yardLen * 0.24);
        anchors?.push({
          x: treeWx,
          z: treeWz,
          yaw,
          kind: idx % 8 === 2 ? 'sakura' : 'maple',
          scale: 0.84,
          seed: 700 + idx * 13,
        });
      } else {
        const w = Math.min(18.5, step - 2.8);
        const hKura = 8.4 + (idx % 3) * 1.9;
        emitSingleKura(h, depth, w, hKura, side, low, idx);
      }
      idx++;
    }
  }
}

function emitSingleKura(
  h: Harbour,
  depth: number,
  w: number,
  hKura: number,
  side: -1 | 1,
  low: boolean,
  seed: number,
): void {
  // Thick white ivory-plaster upper storehouse over dark namako-kabe lower base
  h.box(0, 1.35, 0, depth + 0.18, 2.7, w + 0.12, P.slateDeep);
  h.box(0, 2.7 + (hKura - 2.7) * 0.5, 0, depth, hKura - 2.7, w, P.ivoryPlaster);
  // Deep overhanging dark-tile gable eaves & heavy black-tile ridge beam
  h.beam([-depth * 0.62, hKura - 0.1, 0], [0, hKura + 2.7, 0], 0.38, P.blackTile, w + 1.1);
  h.beam([depth * 0.62, hKura - 0.1, 0], [0, hKura + 2.7, 0], 0.38, P.blackTile, w + 1.1);
  h.box(0, hKura + 2.85, 0, 0.62, 0.68, w + 1.3, P.blackTile);
  // Mid-level projecting tiled penthouse eave (`hisashi`) casting deep shadow
  const faceX = -side * (depth * 0.5 + 0.08);
  h.box(faceX - side * 0.55, 3.65, 0, 1.4, 0.32, w + 0.3, P.blackTile);
  // Heavy fireproof black-lacquered kura shuttered windows & timber sliding doors
  h.box(faceX, 1.65, 0, 0.24, 2.6, Math.min(4.2, w * 0.36), P.darkTimber);
  for (const wz of [-w * 0.26, w * 0.26]) {
    h.box(faceX, hKura * 0.68, wz, 0.26, 1.55, 1.35, P.blackTile);
    h.box(faceX - side * 0.08, hKura * 0.68, wz, 0.14, 1.15, 0.95, seed % 2 === 0 ? P.warmWindow : P.ironDark);
  }
  if (!low) {
    // Timber vertical latticework on lower namako-kabe dado
    for (let z = -w * 0.42; z <= w * 0.42; z += 1.8) {
      h.box(faceX - side * 0.06, 1.35, z, 0.12, 2.5, 0.14, P.ivoryPlaster);
    }
  }
}

/**
 * Scene 3b: Main Canal Basin framing (weeping willows, mooring posts, curved timber-and-vermilion
 * pedestrian bridge at `z = 122` clear of the waterbus below) + S6 Tram Depot open sheds & signal lamps.
 */
export function emitMainCanalFramingAndSignals(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
  anchors?: SakuragiTreeAnchor[],
): void {
  // 1. Weeping willows & mooring posts lining both banks of the Main Canal (`x = 38 ± 16.5`, strictly clear of S5 deck at z ~ 65!)
  const willowZs = low ? [-10, 26, 102, 138] : [-14, 10, 32, 96, 110, 136];
  for (let i = 0; i < willowZs.length; i++) {
    const z = willowZs[i];
    for (const side of [-1, 1] as const) {
      const wx = SAKURAGI_MAIN_CANAL_X + side * 16.6;
      if (!isClearOfSakuragiRoads(route, wx, 2.5, z, 3.2, 9.5)) continue;
      // local +X leans toward canal center (`x = 38`): side=-1 needs yaw=0 (+X), side=+1 needs yaw=PI (-X)
      anchors?.push({
        x: wx,
        z,
        yaw: side < 0 ? 0 : Math.PI,
        kind: 'willow',
        scale: 0.94 + (i % 2) * 0.12,
        seed: 810 + i * 19 + (side > 0 ? 7 : 0),
        priority: true,
      });
      // Timber mooring post clusters along the water edge
      h.at(SAKURAGI_MAIN_CANAL_X + side * 13.6, z + 3.5, 0);
      h.cylinder(0, 0.72, 0, 0.34, 1.9, P.darkTimber);
      h.cylinder(0, 0.58, 0.65, 0.28, 1.5, P.timberWarm);
    }
  }

  // 2. Graceful curved timber-and-vermilion pedestrian bridge farther down the Main Canal (`z = 122`)
  //    Spans x = 23.5..52.5, arch crown at y = 4.25 m (waterbus height is 2.0 m -> >= 2.1 m clearance!)
  const bz = SAKURAGI_FOOTBRIDGE_Z;
  h.at(SAKURAGI_MAIN_CANAL_X, bz, 0);
  const segs = low ? 6 : 10;
  const spanW = 29.0;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const x0 = -spanW * 0.5 + t0 * spanW;
    const x1 = -spanW * 0.5 + t1 * spanW;
    const y0 = 1.25 + Math.sin(t0 * Math.PI) * 3.1;
    const y1 = 1.25 + Math.sin(t1 * Math.PI) * 3.1;
    // Arched timber deck planks & vermilion twin railings
    h.beam([x0, y0, 0], [x1, y1, 0], 0.34, P.timberWarm, 3.2);
    for (const rz of [-1.55, 1.55]) {
      h.beam([x0, y0 + 1.05, rz], [x1, y1 + 1.05, rz], 0.16, P.vermilion, 0.16);
      h.beam([x0, y0 + 0.52, rz], [x1, y1 + 0.52, rz], 0.10, P.vermilion, 0.10);
      // Giboshi brass-capped newel posts at piers & crown
      if (i % 2 === 0) {
        h.box(x0, y0 + 0.62, rz, 0.22, 1.25, 0.22, P.vermilion);
        h.cylinder(x0, y0 + 1.32, rz, 0.24, 0.24, P.brassTrim);
      }
    }
  }
  // Stone bridge abutments & curved twin timber arch ribs below deck
  for (const side of [-1, 1]) {
    h.box(side * (spanW * 0.5 + 0.6), 0.72, 0, 2.2, 1.45, 4.2, P.graniteMid);
  }
  batches.glow.push(
    { x: SAKURAGI_MAIN_CANAL_X, y: 5.55, z: bz - 1.55, yaw: 0, sx: 0.36, sy: 0.36, sz: 0.36, color: glow(P.amberLamp, RENDER.neonBrightness * 1.1) },
    { x: SAKURAGI_MAIN_CANAL_X, y: 5.55, z: bz + 1.55, yaw: 0, sx: 0.36, sy: 0.36, sz: 0.36, color: glow(P.amberLamp, RENDER.neonBrightness * 1.1) },
  );

  // 3. S6 Depot open tram inspection sheds & railway signal lamps along `s6DepotHairpin` and `s6CanalReturn`
  const signalSpots: readonly [string, number, -1 | 1, boolean][] = [
    ['s6DepotHairpin', 24, 1, false],
    ['s6DepotHairpin', 76, 1, true],
    ['s6CanalReturn', 42, -1, true],
    ['s6CanalReturn', 112, 1, false],
    ['s6CanalReturn', 210, -1, true],
    ['s6CanalReturn', 274, 1, true],
  ];
  for (const [edgeId, u, side, isGreen] of signalSpots) {
    const e = route.edgeById(edgeId);
    if (!e) continue;
    const f = edgeFrame(e, Math.min(e.length - 8, u), 0.56, 0.56);
    if (f.y < -0.5) continue;
    const lat = (side < 0 ? f.leftOuter : f.rightOuter) + 2.2;
    const sx = f.x + f.rx * side * lat;
    const sz = f.z + f.rz * side * lat;
    if (!isClearOfSakuragiRoads(route, sx, 2.0, sz, 1.2, 6.0)) continue;
    const yaw = headingOf(f.tx, f.tz);
    h.at(sx, sz, yaw);
    // Cast-iron vintage railway signal mast with hooded dual aspect signal box & ladder
    h.box(0, 0.38, 0, 0.68, 0.76, 0.68, P.graniteMid);
    h.box(0, 2.9, 0, 0.24, 5.2, 0.24, P.ironDark);
    h.box(0, 5.1, 0, 0.56, 1.35, 0.44, P.ironDark);
    h.box(0, 4.15, 0, 1.1, 0.14, 0.14, P.brassTrim);
    batches.glow.push({
      x: sx, y: 5.35, z: sz, yaw, sx: 0.32, sy: 0.32, sz: 0.52,
      color: glow(isGreen ? P.signalGreen : P.amberLamp, RENDER.neonBrightness * 1.25),
    });
  }

  // Open timber-and-brick tram maintenance canopy tucked outside `s6DepotHairpin` (`u = 48 m`, side = +1)
  const s6h = route.edgeById('s6DepotHairpin');
  if (s6h) {
    const f = edgeFrame(s6h, 48, 0.56, 0.56);
    const lat = f.rightOuter + 8.5;
    const sx = f.x + f.rx * lat;
    const sz = f.z + f.rz * lat;
    if (isClearOfSakuragiRoads(route, sx, 2.0, sz, 5.5, 6.5)) {
      const yaw = headingOf(f.tx, f.tz);
      h.at(sx, sz, yaw);
      // Open-bay steel-and-brick tram shed sheltering a resting cream-and-sage tramcar!
      h.box(0, 0.18, 0, 9.0, 0.36, 16.5, P.graniteMid);
      for (const px of [-4.0, 4.0]) {
        for (const pz of [-7.2, 0, 7.2]) h.box(px, 3.2, pz, 0.42, 6.4, 0.42, P.redBrick);
      }
      h.beam([-4.6, 6.2, 0], [0, 7.8, 0], 0.28, P.slateRoof, 17.0);
      h.beam([4.6, 6.2, 0], [0, 7.8, 0], 0.28, P.slateRoof, 17.0);
      // Resting vintage tramcar inside the shed
      h.box(0, 1.35, 0, 2.5, 1.25, 12.0, P.tramSage);
      h.box(0, 2.42, 0, 2.48, 1.0, 11.8, P.tramCream);
      h.box(0, 2.42, 0, 2.52, 0.66, 10.0, P.warmWindow);
      h.box(0, 3.04, 0, 2.3, 0.26, 11.4, P.tramRoof);
    }
  }

  // 4. S6 Depot Hairpin Interior: composed Depot Service Garden & Yard (`x ~ -148..-118, z ~ 248..264`)
  //    Terminating siding tracks with buffer stops, timber-and-iron depot fence, switchman's hut & cherry garden edge!
  const yardCx = -142;
  const yardCz = 256;
  if (isClearOfSakuragiRoads(route, yardCx, 1.5, yardCz, 10.5, 6.5)) {
    h.at(yardCx, yardCz, 0.32);
    // Crushed ballast bed & dual steel siding tracks running 22 m and terminating at red-and-timber buffer stops!
    h.box(-1.5, 0.08, 0, 22.0, 0.18, 6.6, P.ballastGrey);
    for (const tz of [-1.8, 1.8]) {
      for (const g of [-0.68, 0.68]) h.box(-1.5, 0.20, tz + g, 21.0, 0.14, 0.14, P.railSteel);
      // Credible timber-and-red-iron railway buffer stop at the east end (`x = +9.2`)
      h.box(9.2, 0.72, tz, 0.55, 1.15, 2.1, P.redBrick);
      h.box(8.8, 1.02, tz, 0.28, 0.36, 2.25, P.vermilion);
      h.beam([9.2, 0.2, tz - 0.7], [10.4, 0.2, tz - 0.7], 0.22, P.ironDark);
      h.beam([9.2, 1.0, tz - 0.7], [10.6, 0.15, tz - 0.7], 0.20, P.ironDark);
      h.beam([9.2, 1.0, tz + 0.7], [10.6, 0.15, tz + 0.7], 0.20, P.ironDark);
    }
    if (!low) {
      for (let tx = -11.0; tx <= 8.5; tx += 2.4) {
        h.box(tx, 0.15, -1.8, 0.26, 0.08, 2.2, P.timberWarm);
        h.box(tx, 0.15, 1.8, 0.26, 0.08, 2.2, P.timberWarm);
      }
    }
    // Small red-brick & timber depot switchman's watch-hut tucked beside the tracks
    h.box(-6.8, 1.85, -5.8, 5.2, 3.6, 4.2, P.redBrick);
    h.box(-6.8, 1.9, -3.65, 2.4, 1.4, 0.16, P.warmWindow);
    h.beam([-9.8, 3.6, -5.8], [-6.8, 5.0, -5.8], 0.26, P.blackTile, 4.8);
    h.beam([-3.8, 3.6, -5.8], [-6.8, 5.0, -5.8], 0.26, P.blackTile, 4.8);
    // Slatted dark-timber & granite-post perimeter fence framing the depot garden
    for (const fz of [-8.8, 6.4]) {
      h.box(-1.0, 0.72, fz, 22.0, 1.15, 0.18, P.darkTimber);
      for (let fx = -11.5; fx <= 9.5; fx += 4.2) h.box(fx, 0.85, fz, 0.36, 1.45, 0.36, P.graniteMid);
    }
    // Landscaped low hedge border along the garden edge
    h.box(10.8, 0.55, 0.0, 2.2, 0.95, 11.5, P.foliageGreen);
  }
  // Flowering cherry tree anchoring the landscaped eastern corner of the Depot Service Garden
  if (isClearOfSakuragiRoads(route, -126, 2.0, 256, 3.5, 6.5)) {
    emitCherryTreeBed(h, -126, 256, 0.4, 991);
    anchors?.push({ x: -126, z: 256, yaw: 0.4, kind: 'sakura', scale: 1.02, seed: 991, priority: true });
  }
}
