// Node-safe sculpted organic Japanese old-town & canal foliage archetypes
// (extending `instancedFoliage.ts` for C7 Sakuragi Old Town & Canal and future urban/garden circuits).
// Pure BufferGeometry builders — zero DOM/canvas usage, disposable via `buildInstancedFoliageMesh`.
import * as THREE from 'three';
import { FoliageGeoBuilder, foliageHash } from './instancedFoliage';

// ---- Archetype A: Arching Blossom-Avenue Cherry Tree (Sakura, local +X leans toward street) ----

/**
 * Mature street-arching Japanese cherry tree (`y = 0..10.4 m`, leaning toward local `+X`).
 * Gnarled dark-bark trunk with exposed surface roots rises steeply outside the curb before
 * extending overhanging structural boughs strictly at `y >= 6.95 m` so road headroom is preserved.
 * Crown is built from 10 layered organic sculpted blossom clouds (never rectangular box slabs).
 */
export function createSakuraArchTreeGeometry(): THREE.BufferGeometry {
  const g = new FoliageGeoBuilder();
  const barkBot = 0x3b2620;
  const barkMid = 0x4b332b;
  const barkTop = 0x5c4138;
  const blBot = 0xc98799;
  const blMid = 0xf2b5c6;
  const blTop = 0xfce0e8;

  // Exposed flared surface roots gripping the stone planter soil mound
  g.limb([-0.68, 0.02, 0.56], [0.04, 1.05, 0.08], 0.24, 0.14, 5, barkBot, barkMid, false);
  g.limb([0.58, 0.02, -0.52], [0.12, 0.98, -0.06], 0.22, 0.13, 5, barkBot, barkMid, false);
  g.limb([-0.54, 0.02, -0.58], [0.02, 0.92, -0.08], 0.21, 0.12, 5, barkBot, barkMid, false);
  g.limb([0.46, 0.04, 0.62], [0.10, 0.88, 0.12], 0.19, 0.11, 5, barkBot, barkMid, false);

  // Gnarled leaning lower trunk curving gently upward to primary fork (`y = 3.25 m`)
  g.tube(
    [
      [0.0, -0.25, 0.0, 0.44],
      [0.06, 0.95, 0.04, 0.36],
      [0.24, 2.15, 0.08, 0.32],
      [0.44, 3.25, 0.04, 0.28],
    ],
    7,
    barkBot,
    barkMid,
    false,
  );

  // Steep ascending road-side main bough: rises to `y = 6.95 m` BEFORE arching out to `x = +3.65 m`!
  g.limb([0.44, 3.15, 0.04], [0.92, 6.95, 0.18], 0.25, 0.17, 6, barkMid, barkTop, true);
  g.limb([0.92, 6.90, 0.18], [3.55, 7.65, 0.42], 0.16, 0.08, 5, barkTop, barkTop, true);
  g.limb([1.65, 7.15, 0.24], [2.95, 8.35, -1.25], 0.13, 0.07, 5, barkTop, barkTop, true);

  // Upper central & rear counter-balance boughs creating an organic windswept silhouette
  g.limb([0.42, 3.15, 0.04], [-0.45, 6.85, 1.45], 0.22, 0.12, 6, barkMid, barkTop, true);
  g.limb([-0.45, 6.80, 1.45], [0.85, 8.75, 2.05], 0.12, 0.06, 5, barkTop, barkTop, true);
  g.limb([0.38, 3.10, 0.02], [-1.35, 6.35, -1.30], 0.20, 0.11, 5, barkMid, barkTop, true);
  g.limb([-1.35, 6.30, -1.30], [-1.85, 7.85, -1.85], 0.11, 0.06, 5, barkTop, barkTop, true);
  g.limb([0.75, 6.40, 0.15], [0.45, 9.20, -0.35], 0.15, 0.07, 5, barkTop, barkTop, true);

  // Overlapping sculpted irregular blossom clouds (all road-side lobes strictly >= y = 7.4 m bottom!)
  const clouds: readonly [number, number, number, number, number, number, number][] = [
    // [cx, cy, cz, rx, ry, rz, seed]
    [3.35, 8.15, 0.45, 2.05, 0.92, 1.85, 11],   // overhanging street tip cloud
    [2.20, 8.55, -0.95, 1.85, 0.88, 1.68, 23],  // forward-right street lobe
    [1.65, 8.95, 0.85, 1.95, 0.95, 1.82, 37],   // mid-arch dense canopy
    [0.65, 9.55, -0.15, 2.25, 1.05, 2.10, 51],  // sunlit main crown apex
    [-0.15, 8.85, 1.85, 1.90, 0.90, 1.75, 67],  // avenue-forward crown cloud
    [-0.85, 8.35, -1.45, 1.78, 0.86, 1.65, 79], // rear-right cloud
    [-1.75, 7.95, -1.60, 1.55, 0.78, 1.48, 93], // counter-balance rear lobe
    [-1.40, 8.50, 0.35, 1.65, 0.82, 1.60, 107], // inner canopy fill
    [2.65, 8.90, 1.35, 1.45, 0.72, 1.38, 121],  // sunlit streetward pillow
    [0.10, 10.15, 0.45, 1.48, 0.68, 1.42, 137], // ragged upper sunlit crown
  ];
  for (const [cx, cy, cz, rx, ry, rz, seed] of clouds) {
    g.foliagePad(cx, cy, cz, rx, ry, rz, blBot, blMid, blTop, seed, {
      sides: 7,
      droop: 0.22,
      flatBottom: true,
      tiltX: 0.04,
    });
  }

  return g.finish();
}

// ---- Archetype B: Upright Ornamental Cherry Tree (Courtyards, Parks & Pagoda Slopes) ----

/**
 * Sculpted asymmetric upright Japanese cherry tree (`y = 0..8.6 m`) for temple slopes,
 * canal-side spring parks, walled pocket gardens, and courtyard accents.
 */
export function createSakuraTreeGeometry(): THREE.BufferGeometry {
  const g = new FoliageGeoBuilder();
  const barkBot = 0x3b2620;
  const barkMid = 0x4d352d;
  const barkTop = 0x5d433a;
  const blBot = 0xca889a;
  const blMid = 0xf3b7c8;
  const blTop = 0xfce2ea;

  g.tube(
    [
      [0.0, -0.35, 0.0, 0.40],
      [0.08, 0.9, -0.05, 0.31],
      [0.18, 2.1, 0.06, 0.26],
      [0.12, 3.1, 0.02, 0.22],
    ],
    6,
    barkBot,
    barkMid,
    false,
  );

  // 4 organic spreading structural branches
  g.limb([0.12, 2.95, 0.02], [1.65, 5.15, 0.85], 0.18, 0.09, 5, barkMid, barkTop, true);
  g.limb([0.12, 2.95, 0.02], [-1.55, 5.35, 1.05], 0.17, 0.08, 5, barkMid, barkTop, true);
  g.limb([0.12, 2.95, 0.02], [0.75, 5.60, -1.55], 0.17, 0.08, 5, barkMid, barkTop, true);
  g.limb([0.12, 3.05, 0.02], [-1.10, 6.20, -0.85], 0.16, 0.07, 5, barkMid, barkTop, true);
  g.limb([0.12, 3.10, 0.02], [0.25, 6.95, 0.12], 0.15, 0.07, 5, barkMid, barkTop, true);

  const clouds: readonly [number, number, number, number, number, number, number][] = [
    [1.85, 5.65, 0.92, 1.95, 0.92, 1.85, 17],
    [-1.65, 5.85, 1.15, 1.85, 0.90, 1.78, 31],
    [0.85, 6.05, -1.65, 1.82, 0.88, 1.75, 47],
    [-1.25, 6.55, -0.95, 1.78, 0.88, 1.70, 61],
    [0.25, 7.25, 0.15, 2.15, 1.05, 2.05, 73],
    [1.25, 6.75, -0.35, 1.55, 0.78, 1.52, 89],
    [-0.55, 6.95, 0.95, 1.62, 0.80, 1.55, 103],
    [0.10, 7.95, -0.20, 1.42, 0.68, 1.38, 119],
  ];
  for (const [cx, cy, cz, rx, ry, rz, seed] of clouds) {
    g.foliagePad(cx, cy, cz, rx, ry, rz, blBot, blMid, blTop, seed, {
      sides: 7,
      droop: 0.26,
      flatBottom: false,
    });
  }

  return g.finish();
}

// ---- Archetype C: Graceful Canal-Side Weeping Willow (Yanagi, local +X leans toward water) ----

/**
 * Graceful weeping willow (`y = 0..8.5 m`, leaning gently toward local `+X` over jade canals).
 * Sculpted leaning trunk, overarching crown pads, and 18 slender tapered double-sided hanging
 * leaf curtains that drape softly toward the waterline without blocky slabs.
 */
export function createWeepingWillowGeometry(): THREE.BufferGeometry {
  const g = new FoliageGeoBuilder();
  const barkBot = 0x3a2c22;
  const barkMid = 0x4e3c2e;
  const leafDark = 0x456e39;
  const leafMid = 0x628f4a;
  const leafTip = 0x8cb363;

  // Leaning gnarled willow trunk
  g.tube(
    [
      [0.0, -0.35, 0.0, 0.42],
      [0.24, 1.15, 0.05, 0.34],
      [0.58, 2.45, -0.04, 0.28],
      [0.92, 3.65, 0.02, 0.23],
    ],
    6,
    barkBot,
    barkMid,
    false,
  );

  // Overarching willow boughs leaning out over the canal (`+X`)
  const boughs: readonly [number, number, number, number][] = [
    [2.35, 6.35, 1.15, 1.75],
    [2.45, 6.55, -1.10, 1.70],
    [0.65, 6.85, 0.15, 1.95],
    [-0.55, 5.95, 0.95, 1.55],
    [-0.45, 5.85, -1.05, 1.50],
  ];
  for (let i = 0; i < boughs.length; i++) {
    const [bx, by, bz, r] = boughs[i];
    g.limb([0.92, 3.55, 0.02], [bx, by - 0.35, bz], 0.18, 0.08, 5, barkMid, barkMid, true);
    g.foliagePad(bx, by + 0.35, bz, r, 0.78, r * 0.94, leafDark, leafMid, leafTip, 200 + i * 19, {
      sides: 7,
      droop: 0.38,
      flatBottom: false,
    });

    // Hanging slender tapered weeping leaf curtains draping from the bough perimeter
    const strands = i < 3 ? 5 : 3;
    for (let k = 0; k < strands; k++) {
      const a = (k / strands) * Math.PI * 2 + i * 0.72 + foliageHash(i, k, 7) * 0.4;
      const rad = r * (0.58 + foliageHash(i, k, 13) * 0.38);
      const sx = bx + Math.cos(a) * rad;
      const sz = bz + Math.sin(a) * rad;
      const topY = by + 0.15;
      const drop = 2.65 + foliageHash(i, k, 21) * 1.85;
      const swayX = 0.24 + foliageHash(i, k, 29) * 0.28; // gentle breeze sway toward canal
      const swayZ = (foliageHash(i, k, 37) - 0.5) * 0.32;
      const wTop = 0.32 + foliageHash(i, k, 43) * 0.14;
      const wMid = wTop * 0.68;
      // Crossed double-sided drooping ribbon (visible from every camera angle)
      for (const rot of [0, Math.PI * 0.5]) {
        const px = Math.cos(rot);
        const pz = Math.sin(rot);
        const midY = topY - drop * 0.52;
        const botY = topY - drop;
        const mx = sx + swayX * 0.45;
        const mz = sz + swayZ * 0.45;
        const ex = sx + swayX;
        const ez = sz + swayZ;
        // Upper taper quad
        g.triDouble(
          sx - px * wTop, topY, sz - pz * wTop,
          sx + px * wTop, topY, sz + pz * wTop,
          mx + px * wMid, midY, mz + pz * wMid,
          leafDark, leafDark, leafMid,
        );
        g.triDouble(
          sx - px * wTop, topY, sz - pz * wTop,
          mx + px * wMid, midY, mz + pz * wMid,
          mx - px * wMid, midY, mz - pz * wMid,
          leafDark, leafMid, leafMid,
        );
        // Lower pointed willow tip
        g.triDouble(
          mx - px * wMid, midY, mz - pz * wMid,
          mx + px * wMid, midY, mz + pz * wMid,
          ex, botY, ez,
          leafMid, leafMid, leafTip,
        );
      }
    }
  }
  // Soft crown top pad uniting the arching silhouette
  g.foliagePad(1.15, 7.55, 0.05, 1.85, 0.72, 1.75, leafDark, leafMid, leafTip, 299, {
    sides: 7,
    droop: 0.30,
  });

  return g.finish();
}

// ---- Archetype D: Ornamental Japanese Maple (Iroha-Momiji) ----

/**
 * Multi-stemmed sculpted Japanese maple (`y = 0..6.4 m`) with layered horizontal foliage tiers.
 * Uses neutral-warm bright spring foliage vertex colors so per-instance tinting spans lush
 * chartreuse-emerald spring maples, olive garden greens, and bronze-crimson temple accents.
 */
export function createJapaneseMapleGeometry(): THREE.BufferGeometry {
  const g = new FoliageGeoBuilder();
  const barkBot = 0x45352c;
  const barkTop = 0x5c483d;
  const leafBot = 0x628044;
  const leafMid = 0x89ab5a;
  const leafTop = 0xb5cf76;

  // Slender sculpted twin-fork trunk
  g.tube(
    [
      [0.0, -0.3, 0.0, 0.28],
      [0.06, 0.85, 0.04, 0.22],
      [0.14, 1.85, -0.02, 0.17],
    ],
    6,
    barkBot,
    barkTop,
    false,
  );
  g.limb([0.10, 1.70, 0.0], [1.25, 3.65, 0.65], 0.14, 0.06, 5, barkTop, barkTop, true);
  g.limb([0.10, 1.70, 0.0], [-1.15, 3.95, 0.55], 0.13, 0.06, 5, barkTop, barkTop, true);
  g.limb([0.12, 1.75, 0.0], [0.25, 4.30, -1.15], 0.13, 0.06, 5, barkTop, barkTop, true);
  g.limb([0.12, 1.80, 0.0], [-0.30, 5.15, 0.10], 0.12, 0.05, 5, barkTop, barkTop, true);

  // Horizontal spreading maple leaf tiers (flattened underside, feathery stepped silhouette)
  const tiers: readonly [number, number, number, number, number, number, number][] = [
    [1.45, 3.85, 0.72, 1.65, 0.52, 1.48, 311],
    [-1.30, 4.15, 0.62, 1.55, 0.50, 1.45, 323],
    [0.32, 4.48, -1.25, 1.58, 0.52, 1.45, 337],
    [0.85, 4.95, -0.15, 1.42, 0.48, 1.35, 353],
    [-0.55, 5.35, 0.25, 1.68, 0.56, 1.55, 367],
    [0.10, 5.95, -0.10, 1.25, 0.46, 1.18, 383],
  ];
  for (const [cx, cy, cz, rx, ry, rz, seed] of tiers) {
    g.foliagePad(cx, cy, cz, rx, ry, rz, leafBot, leafMid, leafTop, seed, {
      sides: 7,
      droop: 0.14,
      flatBottom: true,
    });
  }

  return g.finish();
}

// ---- Archetype E: Japanese Garden Shrub, Azalea (Tsutsuji) & Clipped Hedge Cluster ----

/**
 * Low organic Japanese garden shrub mound cluster (`y = 0..1.55 m`) with clipped emerald/moss
 * base cushions, arching fern-like shoots, and delicate spring azalea/hydrangea blossom tufts.
 */
export function createGardenShrubClusterGeometry(): THREE.BufferGeometry {
  const g = new FoliageGeoBuilder();
  const baseDark = 0x2d4e2e;
  const midLeaf = 0x48763e;
  const hiLeaf = 0x6a9a50;
  const bloomBot = 0xd685a2;
  const bloomTop = 0xf7c2d4;

  // 3 overlapping clipped karikomi (Japanese garden cushion) shrub mounds
  g.foliagePad(0.0, 0.48, 0.0, 1.35, 0.68, 1.22, baseDark, midLeaf, hiLeaf, 401, { sides: 7, droop: 0.35 });
  g.foliagePad(0.95, 0.38, 0.48, 0.92, 0.52, 0.88, baseDark, midLeaf, hiLeaf, 419, { sides: 6, droop: 0.35 });
  g.foliagePad(-0.88, 0.42, -0.45, 0.98, 0.56, 0.92, baseDark, midLeaf, hiLeaf, 433, { sides: 6, droop: 0.35 });

  // Scattered spring azalea / blossom domes nested on the sunlit shoulders
  const blooms: readonly [number, number, number, number][] = [
    [0.28, 0.96, 0.35, 0.36],
    [-0.45, 0.88, 0.42, 0.32],
    [0.98, 0.76, 0.52, 0.30],
    [-0.82, 0.82, -0.35, 0.32],
    [0.12, 1.04, -0.48, 0.28],
  ];
  blooms.forEach(([bx, by, bz, r], i) => {
    g.foliagePad(bx, by, bz, r * 1.15, r * 0.72, r * 1.1, bloomBot, bloomTop, 0xfff0f5, 460 + i * 17, {
      sides: 5,
      droop: 0.15,
    });
  });

  // Soft ornamental grass / iris blades peeking from the base collar
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.25;
    const rad = 0.85 + foliageHash(i, 9, 3) * 0.35;
    g.archingFrond(
      Math.cos(a) * rad,
      0.04,
      Math.sin(a) * rad,
      a,
      0.85 + foliageHash(i, 11, 5) * 0.45,
      0.16,
      0.55 + foliageHash(i, 17, 7) * 0.25,
      0.28,
      baseDark,
      hiLeaf,
    );
  }

  return g.finish();
}
