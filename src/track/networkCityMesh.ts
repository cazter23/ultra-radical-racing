// Daytime street-road renderer for 3D NetworkRoute tracks with presentation: 'city'.
// Browser-only (Three.js + DOM canvas textures via streetStyle.ts). Keeps the whole street layer <= 10 draw calls.
import * as THREE from 'three';
import { RENDER } from '../render/renderConfig';
import type { NetworkRoute } from './NetworkRoute';
import {
  createSection,
  defaultBarrierThemeFor,
  defaultRoadThemeFor,
  resolvedCityDecorator,
  type BarrierTheme,
  type Lane,
} from './route';
import {
  buildStartCheckerStrip,
  buildStartGantry,
  CONCRETE_SLAB,
  createBarrierThemeMaterials,
  createStreetMaterials,
  createSurfaceOverlayMaterial,
  REFLECTOR_AMBER,
  REFLECTOR_WHITE,
  setTrackMaterialRefs,
  SOUNDWALL_THEME_SPECS,
} from './streetStyle';
import { TRACK } from './trackConfig';
import {
  buildAsphaltGeometry,
  buildEdgeSurfaceOverlays,
  buildElevatedStructuresGeometry,
  GeoBuilder,
} from './networkMeshGeo';
import {
  appendBarrierRunVisuals,
  buildPlaceholderBarricadeBlocks,
  buildSoundwallGeometries,
  getBlockedBarricadePlacements,
  splitBarrierRunByTheme,
  type DelineatorSample,
} from './networkBarrierMesh';
import {
  appendAllMarkings,
  collectCatEyes,
  oneWayPaintLanes,
} from './networkMarkingsMesh';

export { getBlockedBarricadePlacements };
export type { BlockedBarricadePlacement } from './networkBarrierMesh';

export interface NetworkCityMeshOptions {
  /**
   * When false, omits placeholder concrete barricade blocks on BlockedSideStreet arms
   * so an external city/prop pack (C1a-5) can supply authored roadworks/bollards/truck props.
   * Defaults to true.
   */
  placeholderBarricades?: boolean;
  /**
   * When false, omits simple sunlit-concrete slab/pier viaduct geometry so an external
   * city pack viaduct kit can replace it. Defaults to true.
   */
  placeholderViaducts?: boolean;
}

const DELINEATOR_THEME_SPEC: Readonly<Record<BarrierTheme, {
  hSize: readonly [number, number, number];
  rSize: readonly [number, number, number];
  leftHex: number;
  rightHex: number;
}>> = {
  cyber: { hSize: [0.055, 0.14, 0.42], rSize: [0.03, 0.075, 0.32], leftHex: REFLECTOR_AMBER, rightHex: REFLECTOR_WHITE },
  touge: { hSize: [0.06, 0.24, 0.18], rSize: [0.034, 0.16, 0.12], leftHex: 0xff3e36, rightHex: REFLECTOR_WHITE },
  harbour: { hSize: [0.08, 0.18, 0.26], rSize: [0.04, 0.11, 0.20], leftHex: 0xff8c1a, rightHex: 0xffc832 },
  dam: { hSize: [0.06, 0.16, 0.40], rSize: [0.032, 0.09, 0.30], leftHex: 0xffaa30, rightHex: 0xcceeff },
  metro: { hSize: [0.05, 0.12, 0.48], rSize: [0.028, 0.07, 0.38], leftHex: 0xf2b824, rightHex: REFLECTOR_WHITE },
  shuto: { hSize: [0.055, 0.15, 0.46], rSize: [0.03, 0.085, 0.36], leftHex: REFLECTOR_AMBER, rightHex: REFLECTOR_WHITE },
  heritage: { hSize: [0.045, 0.10, 0.22], rSize: [0.024, 0.055, 0.16], leftHex: 0xe0a64c, rightHex: 0xf0e4cc },
  industrial: { hSize: [0.08, 0.18, 0.26], rSize: [0.04, 0.11, 0.20], leftHex: 0xff741c, rightHex: 0xffc230 },
};

/**
 * Builds the full daytime street-road presentation for a 3D `NetworkRoute` (`presentation: 'city'`).
 * Whole street layer (road + kerbs + markings + barriers + accent + reflectors + glass/posts) stays <= 10 draw calls.
 */
export function buildNetworkCityMesh(route: NetworkRoute, options?: NetworkCityMeshOptions): THREE.Group {
  const group = new THREE.Group();
  group.name = 'network-city';

  const decorator = resolvedCityDecorator(route.definition);
  const barrierTheme = route.definition.barrierTheme ?? defaultBarrierThemeFor(decorator);
  const surfaceTheme = defaultRoadThemeFor(decorator);
  const mats = createStreetMaterials(
    false,
    decorator === 'kurogane-ridge' ? 'coastal' : 'standard',
    barrierTheme,
    surfaceTheme,
  );
  const H = TRACK.wallHeight;
  const placeholderBarricades = options?.placeholderBarricades ?? true;
  const placeholderViaducts = options?.placeholderViaducts ?? true;

  // Cache per-sample lanes once per physical edge.
  const lanesByEdge = new Map<string, readonly (readonly Lane[])[]>();
  for (const edge of route.compiledEdges) {
    const arr: (readonly Lane[])[] = new Array(edge.sampleCount);
    for (let i = 0; i < edge.sampleCount; i++) {
      arr[i] = edge.profileAt(edge.sampleU[i]).lanes;
    }
    lanesByEdge.set(edge.id, arr);
  }

  // 1. Road asphalt: exact routeGround vertices + blocked stubs, world-space UVs (1 draw call)
  const roadMesh = new THREE.Mesh(buildAsphaltGeometry(route), mats.roadMat);
  roadMesh.name = 'network-road';
  roadMesh.userData.noShadowCast = true;
  group.add(roadMesh);

  // 1b. Optional per-edge visual road surface inlays & bridge expansion-joint plates
  const overlayMats: THREE.MeshStandardMaterial[] = [];
  for (const ov of buildEdgeSurfaceOverlays(route, lanesByEdge, surfaceTheme)) {
    const ovMat = createSurfaceOverlayMaterial(ov.kind);
    overlayMats.push(ovMat);
    const ovMesh = new THREE.Mesh(ov.geometry, ovMat);
    ovMesh.name = `network-surface-overlay-${ov.kind}`;
    ovMesh.userData.noShadowCast = true;
    group.add(ovMesh);
  }

  // 2–5. Themed road borders (with per-edge barrierTheme overrides), 3D trim rails/posts/bollards, kerbs, accent line, and delineators
  const kerbBuilder = new GeoBuilder(false);
  const barrierBuilders = new Map<BarrierTheme, GeoBuilder>([[barrierTheme, new GeoBuilder(false)]]);
  const trimBuilders = new Map<BarrierTheme, GeoBuilder>([[barrierTheme, new GeoBuilder(true)]]);
  const getBarrierBuilder = (th: BarrierTheme) => {
    let b = barrierBuilders.get(th);
    if (!b) barrierBuilders.set(th, (b = new GeoBuilder(false)));
    return b;
  };
  const getTrimBuilder = (th: BarrierTheme) => {
    let b = trimBuilders.get(th);
    if (!b) trimBuilders.set(th, (b = new GeoBuilder(true)));
    return b;
  };
  const accentBuilder = new GeoBuilder(true);
  const delineators: DelineatorSample[] = [];
  const crossing = route.definition.startArea?.crossing;
  const overrideEdges = route.compiledEdges
    .filter(e => e.definition.barrierTheme && e.definition.barrierTheme !== barrierTheme)
    .map(e => {
      let maxHalfW = 0;
      for (let i = 0; i < e.sampleCount; i++) {
        maxHalfW = Math.max(maxHalfW, Math.abs(e.leftRibbonOffsets[i]), Math.abs(e.rightRibbonOffsets[i]));
      }
      return { edge: e, theme: e.definition.barrierTheme!, maxHalfW };
    });

  for (const run of route.barriers) {
    const pieces = splitBarrierRunByTheme(run, overrideEdges, barrierTheme);
    for (const pc of pieces) {
      appendBarrierRunVisuals(
        pc.run,
        H,
        kerbBuilder,
        getBarrierBuilder(pc.theme),
        getTrimBuilder(pc.theme),
        accentBuilder,
        delineators,
        crossing,
        pc.theme,
        pc.capStart,
        pc.capEnd,
      );
    }
  }

  if (!kerbBuilder.empty) {
    const kerbMesh = new THREE.Mesh(kerbBuilder.build(), mats.kerbMat);
    kerbMesh.name = 'network-kerbs';
    kerbMesh.userData.noShadowCast = true;
    group.add(kerbMesh);
  } else {
    mats.kerbMat.map?.dispose();
    mats.kerbMat.dispose();
  }

  // 3. Markings: yellow left edge + double-yellow opposing dividers; white right edge + dashes + stop bars; circuit accents
  const yellowBuilder = new GeoBuilder(false);
  const whiteBuilder = new GeoBuilder(false);
  const accentMarkBuilder = new GeoBuilder(true);
  appendAllMarkings(
    route,
    yellowBuilder,
    whiteBuilder,
    accentMarkBuilder,
    route.definition.paintOneWay ? oneWayPaintLanes(lanesByEdge) : lanesByEdge,
    surfaceTheme,
  );

  if (!yellowBuilder.empty) {
    const yellowMesh = new THREE.Mesh(yellowBuilder.build(), mats.yellowMarkMat);
    yellowMesh.name = 'network-yellow-markings';
    group.add(yellowMesh);
  } else {
    mats.yellowMarkMat.dispose();
  }

  if (!whiteBuilder.empty) {
    const whiteMesh = new THREE.Mesh(whiteBuilder.build(), mats.whiteMarkMat);
    whiteMesh.name = 'network-white-markings';
    group.add(whiteMesh);
  } else {
    mats.whiteMarkMat.dispose();
  }

  let accentMarkAttached = false;
  if (!accentMarkBuilder.empty) {
    const accentMarkMesh = new THREE.Mesh(accentMarkBuilder.build(), mats.accentMarkMat);
    accentMarkMesh.name = 'network-accent-markings';
    accentMarkMesh.userData.noShadowCast = true;
    group.add(accentMarkMesh);
    accentMarkAttached = true;
  } else {
    mats.accentMarkMat.dispose();
  }

  // 3b. Recessed luminous cat's-eye road studs (1 InstancedMesh draw call on night/dusk/expressway circuits)
  const catEyeList = collectCatEyes(route, lanesByEdge, surfaceTheme);
  let catEyeAttached = false;
  if (catEyeList.length > 0) {
    const catEyes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.036, 0.24), mats.catEyeMat, catEyeList.length);
    catEyes.name = 'network-catseyes';
    catEyes.userData.noShadowCast = true;
    const cm = new THREE.Matrix4();
    const cq = new THREE.Quaternion();
    const cup = new THREE.Vector3(0, 1, 0);
    const cpos = new THREE.Vector3();
    const cscale = new THREE.Vector3(1, 1, 1);
    const ccol = new THREE.Color();
    for (let i = 0; i < catEyeList.length; i++) {
      const ce = catEyeList[i];
      cq.setFromAxisAngle(cup, ce.yaw);
      catEyes.setMatrixAt(i, cm.compose(cpos.set(ce.x, ce.y, ce.z), cq, cscale));
      catEyes.setColorAt(i, ccol.setHex(ce.hex));
    }
    catEyes.count = catEyeList.length;
    catEyes.computeBoundingSphere();
    group.add(catEyes);
    catEyeAttached = true;
  } else {
    mats.catEyeMat.dispose();
  }

  // 4. Blocked-street placeholder concrete barricades (separate named child + clean opt-out hook for C1a-5)
  const barricadeGeo = placeholderBarricades
    ? buildPlaceholderBarricadeBlocks(getBlockedBarricadePlacements(route), delineators)
    : null;

  let wallBodyAttached = false;
  const primaryBarrierBuilder = barrierBuilders.get(barrierTheme)!;
  if (!primaryBarrierBuilder.empty) {
    const barrierMesh = new THREE.Mesh(primaryBarrierBuilder.build(), mats.wallBodyMat);
    barrierMesh.name = 'network-barriers';
    group.add(barrierMesh);
    wallBodyAttached = true;
  }
  if (barricadeGeo) {
    const barricadeMesh = new THREE.Mesh(barricadeGeo, mats.wallBodyMat);
    barricadeMesh.name = 'blocked-barricades';
    group.add(barricadeMesh);
    wallBodyAttached = true;
  }
  if (!wallBodyAttached) {
    mats.wallBodyMat.map?.dispose();
    mats.wallBodyMat.dispose();
  }

  const primaryTrimBuilder = trimBuilders.get(barrierTheme)!;
  if (!primaryTrimBuilder.empty) {
    const trimMesh = new THREE.Mesh(primaryTrimBuilder.build(), mats.barrierTrimMat);
    trimMesh.name = 'network-barrier-trim';
    group.add(trimMesh);
  } else {
    mats.barrierTrimMat.dispose();
  }

  // Per-edge override barrier theme meshes (0 extra draw calls when no edge overrides exist)
  const extraWallBodies: THREE.MeshStandardMaterial[] = [];
  for (const [th, b] of barrierBuilders) {
    if (th === barrierTheme) continue;
    const tb = trimBuilders.get(th);
    if (b.empty && (!tb || tb.empty)) continue;
    const extraMats = createBarrierThemeMaterials(th);
    if (!b.empty) {
      const m = new THREE.Mesh(b.build(), extraMats.wallBodyMat);
      m.name = `network-barriers-${th}`;
      group.add(m);
      extraWallBodies.push(extraMats.wallBodyMat);
    } else {
      extraMats.wallBodyMat.map?.dispose();
      extraMats.wallBodyMat.dispose();
    }
    if (tb && !tb.empty) {
      const tm = new THREE.Mesh(tb.build(), extraMats.barrierTrimMat);
      tm.name = `network-barrier-trim-${th}`;
      group.add(tm);
    } else {
      extraMats.barrierTrimMat.dispose();
    }
  }

  if (!accentBuilder.empty) {
    const accentMesh = new THREE.Mesh(accentBuilder.build(), mats.wallAccentMat);
    accentMesh.name = 'network-wall-accent';
    group.add(accentMesh);
  } else {
    mats.wallAccentMat.dispose();
  }

  // 5. Themed reflector delineators (2 InstancedMesh draw calls)
  if (delineators.length > 0) {
    const dSpec = DELINEATOR_THEME_SPEC[barrierTheme];
    const housings = new THREE.InstancedMesh(new THREE.BoxGeometry(...dSpec.hSize), mats.housingMat, delineators.length);
    const reflectors = new THREE.InstancedMesh(new THREE.BoxGeometry(...dSpec.rSize), mats.reflectorMat, delineators.length);
    housings.name = 'network-delineator-housings';
    reflectors.name = 'network-delineator-reflectors';
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3(1, 1, 1);
    const colLeft = new THREE.Color(dSpec.leftHex);
    const colRight = new THREE.Color(dSpec.rightHex);

    for (let i = 0; i < delineators.length; i++) {
      const d = delineators[i];
      const yaw = Math.atan2(-d.nz, d.nx);
      q.setFromAxisAngle(up, yaw);
      const y = d.y + (d.mountY ?? 0.74);
      housings.setMatrixAt(i, m.compose(pos.set(d.x - d.nx * 0.026, y, d.z - d.nz * 0.026), q, scale));
      reflectors.setMatrixAt(i, m.compose(pos.set(d.x - d.nx * 0.044, y, d.z - d.nz * 0.044), q, scale));
      reflectors.setColorAt(i, d.amber ? colLeft : colRight);
    }
    housings.count = delineators.length;
    reflectors.count = delineators.length;
    housings.computeBoundingSphere();
    reflectors.computeBoundingSphere();
    group.add(housings);
    group.add(reflectors);
  } else {
    mats.housingMat.dispose();
    mats.reflectorMat.dispose();
  }

  // 6. Highway sound walls (translucent themed glass panels + steel H-posts) on edges with visualBarrierStyle: 'soundwall'
  const soundwalls = buildSoundwallGeometries(route, H, lanesByEdge);
  if (soundwalls) {
    const swSpec = SOUNDWALL_THEME_SPECS[barrierTheme];
    const glassMat = new THREE.MeshStandardMaterial({
      color: swSpec.glassHex,
      roughness: 0.14,
      metalness: 0.35,
      transparent: true,
      opacity: swSpec.glassOpacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const postMat = new THREE.MeshStandardMaterial({
      color: swSpec.postHex,
      metalness: 0.52,
      roughness: 0.36,
    });
    const postsMesh = new THREE.Mesh(soundwalls.posts, postMat);
    postsMesh.name = 'network-soundwall-posts';
    const glassMesh = new THREE.Mesh(soundwalls.glass, glassMat);
    glassMesh.name = 'network-soundwall-glass';
    group.add(postsMesh);
    group.add(glassMesh);
  }

  // 7. Sunlit concrete elevated deck slabs & piers (1 merged draw call when present)
  let viaductMat: THREE.MeshStandardMaterial | undefined;
  const elevatedGeo = placeholderViaducts ? buildElevatedStructuresGeometry(route) : null;
  if (elevatedGeo) {
    viaductMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(CONCRETE_SLAB).multiplyScalar(RENDER.barrierBrightness),
      roughness: 0.85,
      metalness: 0.04,
    });
    const viaductMesh = new THREE.Mesh(elevatedGeo, viaductMat);
    viaductMesh.name = 'elevated-structures';
    group.add(viaductMesh);
  }

  // 8. Bespoke themed Start/Finish portal & checker strip at route.startS (at road's elevation there)
  const sp = route.sampleAt(route.startS, createSection());
  const gantry = buildStartGantry(sp, surfaceTheme);
  gantry.group.name = 'start-gantry';
  group.add(gantry.group);

  const checkerMesh = buildStartCheckerStrip(sp, mats.checkerMat);
  checkerMesh.name = 'start-checker';
  group.add(checkerMesh);

  setTrackMaterialRefs({
    road: mats.roadMat,
    yellowMark: mats.yellowMarkMat,
    whiteMark: mats.whiteMarkMat,
    accentMark: accentMarkAttached ? mats.accentMarkMat : undefined,
    checker: mats.checkerMat,
    wallBody: mats.wallBodyMat,
    extraWallBodies: extraWallBodies.length > 0 ? extraWallBodies : undefined,
    kerb: mats.kerbMat,
    wallAccent: mats.wallAccentMat,
    reflectors: mats.reflectorMat,
    catEyes: catEyeAttached ? mats.catEyeMat : undefined,
    gantrySign: gantry.signMat,
    gantryRail: gantry.railMat,
    viaductConcrete: viaductMat,
    overlays: overlayMats.length > 0 ? overlayMats : undefined,
    markingPalette: mats.markingPalette,
  });

  return group;
}
