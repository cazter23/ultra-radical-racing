import * as THREE from 'three';

// Dual-canvas procedural Neo-Tokyo facade painters (albedo + linear detail atlases)
// split out of buildingMaterials.ts; consumes no runtime symbols from that module.

export const WIN_CELLS = 16; // each style tile holds WIN_CELLS × WIN_CELLS window bays

// ---- Dual-canvas 1:1 pixel-registered painter (2048×1536 albedo + 2048×1536 linear detail) ------

export interface DualPainter {
  ga: CanvasRenderingContext2D; // 2048×1536 albedo (512×512 per style, 4×3 grid)
  gd: CanvasRenderingContext2D; // 2048×1536 linear detail (R=height, G=glassMask, B=metal/emissive or roomLit)
  ox: number; // tile origin X (0, 512, 1024, 1536)
  oy: number; // tile origin Y (0 or 512)
}

function detRgb(height: number, glass: number, meta: number) {
  const r = Math.max(0, Math.min(255, Math.round(height * 255)));
  const g = Math.max(0, Math.min(255, Math.round(glass * 255)));
  const b = Math.max(0, Math.min(255, Math.round(meta * 255)));
  return `rgb(${r},${g},${b})`;
}

/** Paints pixel-aligned rectangles into both the albedo atlas and linear detail atlas. */
export function rect(p: DualPainter, x: number, y: number, w: number, h: number, col: string, height: number, glass: number, meta: number) {
  p.ga.fillStyle = col;
  p.ga.fillRect(p.ox + x, p.oy + y, w, h);
  p.gd.fillStyle = detRgb(height, glass, meta);
  p.gd.fillRect(p.ox + x, p.oy + y, w, h);
}

/** Paints subtle albedo-only micro-detail (mullion highlights, subtle reflection gradients). */
function hiRect(p: DualPainter, x: number, y: number, w: number, h: number, col: string) {
  p.ga.fillStyle = col;
  p.ga.fillRect(p.ox + x, p.oy + y, w, h);
}

/** Strokes a pixel-registered diagonal structural bar into both albedo and detail atlases. */
function diagBar(
  p: DualPainter,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  col: string,
  height: number,
  glass: number,
  meta: number,
) {
  p.ga.strokeStyle = col;
  p.ga.lineWidth = width;
  p.ga.lineCap = 'square';
  p.ga.beginPath();
  p.ga.moveTo(p.ox + x0, p.oy + y0);
  p.ga.lineTo(p.ox + x1, p.oy + y1);
  p.ga.stroke();

  p.gd.strokeStyle = detRgb(height, glass, meta);
  p.gd.lineWidth = width;
  p.gd.lineCap = 'square';
  p.gd.beginPath();
  p.gd.moveTo(p.ox + x0, p.oy + y0);
  p.gd.lineTo(p.ox + x1, p.oy + y1);
  p.gd.stroke();
}

/** Style 0: Deep technical curtain-glass skyscraper with brushed titanium ribs & mechanical floors. */
export function paintTechGlass(p: DualPainter, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS; // 32 px per bay
  rect(p, 0, 0, tile, tile, '#7e8999', 0.72, 0, 0.56);

  const glassCols = ['#1b4d82', '#235e9c', '#2c6fb0', '#163f6b', '#367fc0', '#20568e'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = row * px;
    const isMechFloor = row === 5 || row === 12;

    if (isMechFloor) {
      rect(p, 0, y, tile, px, '#353d49', 0.35, 0, 0.42);
      rect(p, 0, y, tile, 3, '#a4b0c2', 0.94, 0, 0.6);
      rect(p, 0, y + px - 2, tile, 2, '#222832', 0.28, 0, 0.32);
      for (let ly = 5; ly < px - 3; ly += 4) {
        rect(p, 0, y + ly, tile, 2, '#5a6576', 0.62, 0, 0.5);
        rect(p, 0, y + ly + 2, tile, 2, '#222834', 0.22, 0, 0.25);
      }
      if (row === 5) {
        rect(p, 0, y + 3, tile, 1.5, '#2ae8ff', 0.78, 0, 0.96);
      }
      continue;
    }

    rect(p, 0, y, tile, 4, '#9aa6b8', 0.88, 0, 0.58);
    rect(p, 0, y + 4, tile, 1.5, '#3b4452', 0.32, 0, 0.35);
    const floorLight = 0.25 + rnd() * 0.55;

    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      const heavyRib = col % 4 === 0;
      const ribW = heavyRib ? 5 : 2.5;
      rect(p, x, y, ribW, px, heavyRib ? '#b6c2d2' : '#8591a3', heavyRib ? 0.96 : 0.8, 0, 0.62);
      if (heavyRib) {
        hiRect(p, x + 0.5, y, 1, px, '#d6e0ec');
        hiRect(p, x + ribW - 1, y, 1, px, '#4a5464');
      }

      const gx = x + ribW + 0.5;
      const gw = px - ribW - 1.5;
      rect(p, gx, y + 5.5, gw, px - 6.5, '#202a38', 0.25, 0, 0.3);

      const c = new THREE.Color(glassCols[Math.floor(rnd() * glassCols.length)]);
      if (rnd() < floorLight) c.lerp(new THREE.Color('#6dbef2'), 0.22 + rnd() * 0.28);
      else if (rnd() < 0.3) c.multiplyScalar(0.75);
      const roomLit = 0.22 + rnd() * 0.72;
      rect(p, gx + 1, y + 6.5, gw - 2, px - 8.5, `#${c.getHexString()}`, 0.06, 1.0, roomLit);

      hiRect(p, gx + gw * 0.5 - 0.4, y + 6.5, 0.8, px - 8.5, 'rgba(130, 152, 178, 0.55)');
      hiRect(p, gx + 1, y + 6.5, gw - 2, 2.2, 'rgba(195, 236, 255, 0.35)');
      hiRect(p, gx + 1, y + px - 4, gw - 2, 2, 'rgba(12, 24, 42, 0.42)');
    }
  }
}

/** Style 1: Layered Neo-Tokyo architectural concrete + heavy angled brise-soleil sun-louvre bays. */
export function paintConcreteLouvre(p: DualPainter, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS;
  rect(p, 0, 0, tile, tile, '#d3dce8', 0.68, 0, 0.14);

  const glassCols = ['#143c64', '#1d4d7c', '#103152', '#265c8e'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = row * px;
    rect(p, 0, y, tile, 1.5, '#8692a2', 0.38, 0, 0.12);
    rect(p, 0, y + 1.5, tile, 2, '#edf3fa', 0.84, 0, 0.14);
    rect(p, 0, y + 3.5, tile, 5.5, '#d6dfeb', 0.72, 0, 0.14);
    rect(p, 0, y + 9, tile, 2, '#5a6372', 0.34, 0, 0.22);
    rect(p, 0, y + 11, tile, px - 12, '#222b38', 0.18, 0, 0.28);

    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      hiRect(p, x, y + 1.5, 0.8, 7.5, 'rgba(82, 92, 108, 0.45)');
      hiRect(p, x + 5, y + 5, 1.2, 1.2, 'rgba(72, 82, 98, 0.42)');
      hiRect(p, x + px - 6, y + 5, 1.2, 1.2, 'rgba(72, 82, 98, 0.42)');

      const c = new THREE.Color(glassCols[Math.floor(rnd() * glassCols.length)]);
      if (rnd() < 0.35) c.lerp(new THREE.Color('#70bdf0'), 0.24);
      const roomLit = 0.2 + rnd() * 0.7;
      rect(p, x + 2, y + 12, px - 4, px - 14, `#${c.getHexString()}`, 0.05, 1.0, roomLit);

      if (col % 3 === 0) {
        rect(p, x, y + 9, 4.5, px - 9, '#b6c0ce', 0.88, 0, 0.18);
        hiRect(p, x + 0.5, y + 9, 1, px - 9, '#dce3ee');
      } else {
        rect(p, x, y + 11, 2, px - 12, '#4a5566', 0.56, 0, 0.45);
      }

      if ((col + row) % 2 === 0 || row % 3 === 1) {
        const lx = x + (col % 3 === 0 ? 4.5 : 2);
        const lw = px - (col % 3 === 0 ? 4.5 : 2);
        rect(p, lx, y + 12.5, lw, 2.2, '#9ca8ba', 0.96, 0, 0.58);
        rect(p, lx, y + 14.7, lw, 1.4, '#363f4e', 0.42, 0, 0.35);
        rect(p, lx, y + 17.5, lw, 2.0, '#929eb0', 0.92, 0, 0.56);
        rect(p, lx, y + 19.5, lw, 1.2, '#303846', 0.38, 0, 0.32);
      }
    }
  }
}

/** Style 2: Dark graphite/titanium cyber-monolith with beveled armour seams & razor-thin HDR data veins. */
export function paintGraphiteMonolith(p: DualPainter, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS;
  rect(p, 0, 0, tile, tile, '#4e5868', 0.72, 0, 0.52);

  const glassCols = ['#1b5b96', '#2672b4', '#16497a', '#3184c8'];
  const accents = ['#00ebff', '#ff36c6', '#ffa024'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = row * px;
    rect(p, 0, y, tile, 1.5, '#252c38', 0.22, 0, 0.3);
    rect(p, 0, y + 1.5, tile, 2.5, '#727e92', 0.9, 0, 0.62);
    rect(p, 0, y + 4, tile, 1.2, '#333b48', 0.35, 0, 0.36);

    const hasHorizVein = row === 3 || row === 11;
    if (hasHorizVein) {
      const acc = row === 3 ? accents[0] : accents[1];
      rect(p, 0, y + 4.5, tile, 1.4, acc, 0.82, 0, 0.96);
    }

    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      const panelTone = (row + col) % 2 === 0 ? '#556072' : '#485262';
      rect(p, x + 1, y + 5.5, px - 2, px - 6.5, panelTone, 0.74, 0, 0.52);
      rect(p, x, y + 5, 1.2, px - 5, '#252c38', 0.22, 0, 0.3);
      hiRect(p, x + 1.2, y + 5.5, 1.0, px - 6.5, '#78859a');

      if ((col + row * 3) % 5 !== 0) {
        rect(p, x + 5.5, y + 7.5, px - 11, px - 10, '#181e28', 0.22, 0, 0.28);
        const c = new THREE.Color(glassCols[Math.floor(rnd() * glassCols.length)]);
        if (rnd() < 0.42) c.lerp(new THREE.Color('#7cd2ff'), 0.28);
        const roomLit = 0.28 + rnd() * 0.72;
        rect(p, x + 6.8, y + 8.5, px - 13.6, px - 12, `#${c.getHexString()}`, 0.05, 1.0, roomLit);
        hiRect(p, x + 6.8, y + 8.5, px - 13.6, 2, 'rgba(180, 238, 255, 0.42)');
      } else {
        rect(p, x + 4.5, y + 8, px - 9, px - 11, '#2a303b', 0.36, 0, 0.44);
        for (let ly = 10; ly < px - 4; ly += 4) {
          rect(p, x + 5.5, y + ly, px - 11, 1.8, '#535d6e', 0.76, 0, 0.56);
        }
      }

      if (col === 4 && row >= 4 && row <= 10) {
        rect(p, x + 1.2, y + 5.5, 1.3, px - 6, accents[0], 0.85, 0, 0.96);
      } else if (col === 12 && row >= 7 && row <= 14) {
        rect(p, x + 1.2, y + 5.5, 1.3, px - 6, accents[2], 0.85, 0, 0.96);
      }
    }
  }
}

/** Style 3: High-tech ribbed corporate megablock with proud silver exoskeleton fins & wide visor glass. */
export function paintRibbedMegablock(p: DualPainter, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS;
  rect(p, 0, 0, tile, tile, '#adb8c7', 0.76, 0, 0.52);

  const glassCols = ['#20588c', '#2b6da8', '#1a4975', '#397fc0'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = row * px;
    const isGallery = row % 4 === 0;
    rect(p, 0, y, tile, 5, isGallery ? '#737f92' : '#c2ccd9', isGallery ? 0.62 : 0.88, 0, 0.54);
    rect(p, 0, y + 5, tile, 1.6, '#394252', 0.32, 0, 0.34);

    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      rect(p, x + 2, y + 6.6, px - 4, px - 7.6, '#1c2533', 0.22, 0, 0.28);
      const c = new THREE.Color(glassCols[Math.floor(rnd() * glassCols.length)]);
      if (rnd() < 0.45) c.lerp(new THREE.Color('#88d4ff'), 0.25);
      const roomLit = 0.24 + rnd() * 0.72;
      rect(p, x + 3, y + 7.6, px - 6, px - 9.6, `#${c.getHexString()}`, 0.05, 1.0, roomLit);
      hiRect(p, x + 3, y + 7.6, px - 6, 2.2, 'rgba(205, 240, 255, 0.42)');

      const majorFin = col % 2 === 0;
      const fw = majorFin ? 4.2 : 2.2;
      rect(p, x, y, fw, px, majorFin ? '#cfd8e5' : '#8e99ab', majorFin ? 0.98 : 0.82, 0, 0.6);
      hiRect(p, x + 0.4, y, 1, px, '#eef4fb');
      hiRect(p, x + fw - 0.9, y, 0.9, px, '#525d6e');

      if (isGallery) {
        rect(p, x + fw, y + px * 0.52, px - fw, 3.2, '#434d5e', 0.72, 0, 0.5);
      }
    }
  }
}

/** Style 4: Diagrid / diamond-truss sky-glass curtain wall (breaks orthogonal rectangular grids). */
export function paintDiagridGlass(p: DualPainter, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS;
  const glassCols = ['#1f6494', '#2a7ab0', '#18527d', '#348dc4', '#226c9e'];

  // Full luminous cerulean-aqua glass curtain wall with subtle floor slabs behind the diagrid
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = row * px;
    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      const c = new THREE.Color(glassCols[Math.floor(rnd() * glassCols.length)]);
      if (rnd() < 0.45) c.lerp(new THREE.Color('#7ed4fa'), 0.22);
      const roomLit = 0.24 + rnd() * 0.72;
      rect(p, x, y, px, px, `#${c.getHexString()}`, 0.06, 1.0, roomLit);
      // Faint recessed glass seam + floor slab line inside curtain wall
      rect(p, x, y, px, 2.2, '#435870', 0.42, 0, 0.48);
      hiRect(p, x, y + 2.2, 1.2, px - 2.2, 'rgba(130, 178, 210, 0.35)');
    }
  }

  // Bold diagonal brushed-silver structural diamond exoskeleton spanning 2×2 window bays (64×64 px)
  p.ga.save();
  p.gd.save();
  p.ga.beginPath();
  p.ga.rect(p.ox, p.oy, tile, tile);
  p.ga.clip();
  p.gd.beginPath();
  p.gd.rect(p.ox, p.oy, tile, tile);
  p.gd.clip();

  const cell = px * 2; // 64 px diamond pitch
  for (let gy = -1; gy <= WIN_CELLS / 2; gy++) {
    for (let gx = -1; gx <= WIN_CELLS / 2; gx++) {
      const x0 = gx * cell;
      const y0 = gy * cell;
      const x1 = x0 + cell;
      const y1 = y0 + cell;
      // Shadow flange under each diagonal strut for crisp 3D relief
      diagBar(p, x0, y0 + 2, x1, y1 + 2, 6.4, '#364454', 0.52, 0, 0.44);
      diagBar(p, x1, y0 + 2, x0, y1 + 2, 6.4, '#364454', 0.52, 0, 0.44);
      // Bright brushed-silver structural steel diagonal X-bar
      diagBar(p, x0, y0, x1, y1, 4.4, '#cfdbe8', 0.96, 0, 0.68);
      diagBar(p, x1, y0, x0, y1, 4.4, '#cfdbe8', 0.96, 0, 0.68);
    }
  }

  // Machined structural node hubs at diamond intersections + subtle cyan node lights every 4th row
  for (let gy = 0; gy <= WIN_CELLS / 2; gy++) {
    const cy = gy * cell;
    for (let gx = 0; gx <= WIN_CELLS / 2; gx++) {
      const cx = gx * cell;
      rect(p, cx - 4.5, cy - 4.5, 9, 9, '#dce6f2', 1.0, 0, 0.7);
      if (gy % 2 === 1 && gx % 2 === 0) {
        rect(p, cx - 1.5, cy - 1.5, 3, 3, '#22ecff', 0.95, 0, 0.96);
      }
      // Mid-diamond intersection node
      const mx = cx + cell * 0.5;
      const my = cy + cell * 0.5;
      rect(p, mx - 3.5, my - 3.5, 7, 7, '#c2d0e0', 0.96, 0, 0.65);
    }
  }

  p.ga.restore();
  p.gd.restore();
}

/** Style 5: Sunlit pearl-white / warm-champagne high-tech ceramic cladding + sleek bronze-tinted ribbon glass. */
export function paintPearlChampagne(p: DualPainter, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS;
  // Warm sunlit Japanese ceramic/alucobond ivory-champagne base (crisp warm contrast against blue/graphite towers)
  rect(p, 0, 0, tile, tile, '#e4dfd6', 0.78, 0, 0.24);

  const glassCols = ['#244459', '#2f536b', '#1b374a', '#3b647d'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = row * px;
    const isFeatureBand = row % 4 === 2;

    // Warm chamfered ceramic spandrel courses
    rect(p, 0, y, tile, 1.4, '#9e978c', 0.34, 0, 0.18);
    rect(p, 0, y + 1.4, tile, 2.2, '#f5f2eb', 0.92, 0, 0.28);
    rect(p, 0, y + 3.6, tile, isFeatureBand ? 11.4 : 8.4, isFeatureBand ? '#d6cfc2' : '#e6e1d7', 0.8, 0, 0.24);
    // Warm anodized bronze drip lip above ribbon glazing
    const glassTop = y + (isFeatureBand ? 15 : 12);
    rect(p, 0, glassTop - 1.8, tile, 1.8, '#5a534c', 0.44, 0, 0.52);

    const glassH = px - (glassTop - y) - 2.2;
    rect(p, 0, glassTop, tile, glassH + 1.2, '#222830', 0.18, 0, 0.34);

    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      // Subtle ceramic tile vertical joints & slight warm albedo shift per panel
      const panelCol = (col + row) % 3 === 0 ? '#ebe7df' : '#ded8cd';
      hiRect(p, x + 1, y + 3.6, px - 2, isFeatureBand ? 10 : 7, panelCol);
      hiRect(p, x, y + 1.4, 1, isFeatureBand ? 12 : 9, 'rgba(122, 114, 102, 0.45)');

      // Continuous recessed bronze-teal smoked ribbon window
      const c = new THREE.Color(glassCols[Math.floor(rnd() * glassCols.length)]);
      if (rnd() < 0.35) c.lerp(new THREE.Color('#8ecae8'), 0.24);
      const roomLit = 0.24 + rnd() * 0.72;
      rect(p, x + 1.4, glassTop + 0.8, px - 2.8, glassH - 0.8, `#${c.getHexString()}`, 0.05, 1.0, roomLit);
      hiRect(p, x + 1.4, glassTop + 0.8, px - 2.8, 1.8, 'rgba(255, 240, 212, 0.32)');

      // Slim dark-bronze mullion divider; wider ceramic pilaster every 4 bays
      if (col % 4 === 0) {
        rect(p, x, y + 3.6, 5, px - 3.6, '#d9d2c5', 0.94, 0, 0.26);
        hiRect(p, x + 0.6, y + 3.6, 1.2, px - 3.6, '#f6f3ec');
        hiRect(p, x + 4, y + 3.6, 1, px - 3.6, '#8c8478');
      } else {
        rect(p, x, glassTop, 1.6, glassH + 1, '#4c4640', 0.56, 0, 0.54);
      }
    }
  }
}

/** Style 6: Terraced ribbon-window concrete + recessed emerald urban sky-planter greenery bands. */
export function paintTerracedPlanter(p: DualPainter, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS;
  rect(p, 0, 0, tile, tile, '#cfd7e3', 0.72, 0, 0.14);

  const glassCols = ['#194e78', '#226192', '#144166', '#2d74a8'];
  const leafCols = ['#2f7356', '#3b8766', '#489b76', '#255c44', '#55aa84'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = row * px;
    const isPlanterFloor = row % 3 === 1;

    // Thick projecting sunlit concrete balcony / terrace slab
    rect(p, 0, y, tile, 2, '#eef4fb', 0.94, 0, 0.14);
    rect(p, 0, y + 2, tile, 6.5, '#d4dce7', 0.82, 0, 0.14);
    rect(p, 0, y + 8.5, tile, 2.2, '#626d7e', 0.34, 0, 0.2);

    // Wide continuous recessed ribbon glazing
    const winY = y + 10.7;
    const winH = isPlanterFloor ? px - 18.5 : px - 11.7;
    rect(p, 0, winY, tile, winH, '#1b2430', 0.16, 0, 0.28);

    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      const c = new THREE.Color(glassCols[Math.floor(rnd() * glassCols.length)]);
      if (rnd() < 0.4) c.lerp(new THREE.Color('#7ecaf4'), 0.24);
      const roomLit = 0.24 + rnd() * 0.72;
      rect(p, x + 1.2, winY + 0.8, px - 2.4, winH - 1.6, `#${c.getHexString()}`, 0.05, 1.0, roomLit);
      rect(p, x, winY, 1.4, winH, '#4b5768', 0.52, 0, 0.44);

      if (isPlanterFloor) {
        // Concrete planter trough rim along lower terrace edge + lush dappled greenery clusters (matte, zero bloom)
        const py = y + px - 7.8;
        rect(p, x, py + 4.4, px, 3.4, '#bfc9d6', 0.88, 0, 0.12);
        rect(p, x, py + 3.6, px, 1.2, '#6c7686', 0.45, 0, 0.15);
        for (let k = 0; k < 6; k++) {
          const lx = x + k * 5.2 + rnd() * 1.4;
          const lh = 4.2 + rnd() * 3.2;
          const lc = leafCols[Math.floor(rnd() * leafCols.length)];
          rect(p, lx, py + 4.6 - lh, 4.8, lh, lc, 0.7 + rnd() * 0.22, 0, 0.06);
        }
      }
    }
  }
}

/** Style 7: Windowless cyber-industrial / data-centre ribbed titanium & precast vault with cooling louvers. */
export function paintIndustrialVault(p: DualPainter, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS;
  // Heavy architectural precast slate-titanium shell (largely windowless for visual rest & urban variety)
  rect(p, 0, 0, tile, tile, '#687384', 0.74, 0, 0.46);

  for (let row = 0; row < WIN_CELLS; row++) {
    const y = row * px;
    const isVentBand = row % 4 === 1 || row % 4 === 2;

    // Deep horizontal precast panel joint + top catch-light
    rect(p, 0, y, tile, 2, '#343c48', 0.22, 0, 0.3);
    rect(p, 0, y + 2, tile, 2.2, '#9aa6b8', 0.9, 0, 0.56);

    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      // Alternating corrugated titanium vs matte precast concrete vault plates
      const plateCol = (row + col) % 2 === 0 ? '#748092' : '#636e80';
      rect(p, x + 2.4, y + 4.2, px - 3.6, px - 5.4, plateCol, 0.74, 0, 0.44);

      // Heavy vertical structural ribs every 2 bays
      const heavy = col % 2 === 0;
      const rw = heavy ? 4.4 : 2.0;
      rect(p, x, y + 2, rw, px - 2, heavy ? '#8f9cae' : '#4a5362', heavy ? 0.96 : 0.62, 0, 0.58);
      if (heavy) {
        hiRect(p, x + 0.5, y + 2, 1.1, px - 2, '#c2cede');
      }

      if (isVentBand && col % 3 !== 0) {
        // Oversized recessed dark cooling-intake louver bank
        const vx = x + rw + 2;
        const vw = px - rw - 4;
        rect(p, vx, y + 6.5, vw, px - 9.5, '#262d38', 0.24, 0, 0.36);
        for (let ly = 8; ly < px - 4; ly += 3.6) {
          rect(p, vx + 1, y + ly, vw - 2, 1.7, '#7c889a', 0.84, 0, 0.58);
          rect(p, vx + 1, y + ly + 1.7, vw - 2, 1.3, '#1e242e', 0.22, 0, 0.3);
        }
      } else if (row % 4 === 0 && col % 4 === 2) {
        // Sparse armoured control-room slit window
        rect(p, x + 5, y + 10, px - 8, 9, '#192230', 0.22, 0, 0.3);
        rect(p, x + 6, y + 11, px - 10, 7, '#1d5688', 0.06, 1.0, 0.45 + rnd() * 0.45);
      } else {
        // Corrugated vertical stiffening ribs on solid vault plating
        for (let rx = x + rw + 3.5; rx < x + px - 2.5; rx += 5) {
          rect(p, rx, y + 5.5, 1.6, px - 8, '#8793a6', 0.86, 0, 0.52);
          hiRect(p, rx + 1.6, y + 5.5, 1, px - 8, 'rgba(34, 42, 54, 0.45)');
        }
      }

      // Sparse industrial amber / cyan server-status slit (HDR accent seam)
      if (row === 4 && col % 4 === 1) {
        rect(p, x + rw + 3, y + 5.5, px - rw - 6, 2.0, '#ff9e24', 0.84, 0, 0.96);
      } else if (row === 12 && col % 4 === 3) {
        rect(p, x + rw + 3, y + 5.5, px - rw - 6, 2.0, '#00e8ff', 0.84, 0, 0.96);
      }
    }
  }
}

/** One 3.3 m floor per cell. Shop glass reaches the pavement, flats have paired sashes. */
export function paintResidential(p: DualPainter, tile: number) {
  const size = tile / WIN_CELLS;
  rect(p, 0, 0, tile, tile, '#d4dae2', 0.82, 0, 0.05);
  for (let y = 0; y < tile; y += size) {
    for (let x = 0; x < tile; x += size) {
      rect(p, x, y, size, 1, '#8b95a4', 0.5, 0, 0.1);
      rect(p, x, y, 1, size, '#b4beca', 0.5, 0, 0.1);
      rect(p, x + 4, y + 6, 24, 18, '#243448', 0.35, 0, 0.2);
      rect(p, x + 5, y + 7, 22, 16, '#28506e', 0.2, 1, 0.1);
      rect(p, x + size/2, y + 7, 1.5, 16, '#d4dae2', 0.7, 0, 0.2);
      rect(p, x + 5, y + 11, 22, 1, '#3b4a5c', 0.6, 0, 0.15);
      rect(p, x + 3, y + 24, 26, 2, '#eef2f6', 1, 0, 0.1);
    }
  }
}

export function paintFascias(p: DualPainter, tile: number, names: string[]) {
  rect(p, 0, 0, tile, tile, '#000', 0.6, 0, 0);
  const g = p.ga;
  g.save();
  g.translate(p.ox, p.oy);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'italic 900 164px sans-serif';
  names.forEach((name, i) => {
    const y = (i + 0.5)*tile/names.length;
    if (names.length === 3 && i > 0) {
      // Drag a dry brush under the crew wordmarks, keeping the civic lettering clean.
      g.save();
      g.translate(tile/2,y);
      g.rotate(i===1 ? -0.035 : 0.035);
      g.font = 'italic 900 130px sans-serif';
      g.fillText(name,0,-3,tile-50);
      for (let j=0;j<7;j++) g.fillRect(-210+9*j,50+j*1.6,420-17*j,1.3);
      g.restore();
    } else g.fillText(name, tile/2, y + 4, tile - 60);
  });
  g.restore();
}

// Sixteen bays per four-storey repeat, followed by three one-off mural panels.
export function downtownAtlas() {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 1024;
  const g = c.getContext('2d')!;
  function fill(x: number,y: number,w: number,h: number,color: string) {
    g.fillStyle=color; g.fillRect(x,y,w,h);
  }
  for (let tile=0;tile<8;tile++) {
    g.save();
    g.translate(tile%4*512,Math.floor(tile/4)*512);
    g.beginPath(); g.rect(0,0,512,512); g.clip();
    if (tile<5) {
      // Four by four bays. Keep a wide masonry pier between openings so that
      // the downsampled tower still reads as stone from the opposite shore.
      const wall = ['#c8cfd8','#5e6978','#b8c1cc','#4c6d86','#c9c3b8'][tile];
      const shadow = ['#7a8492','#38414e','#76808c','#2c4152','#827c72'][tile];
      fill(0,0,512,512,wall);
      for (let j=0;j<4;j++) for (let i=0;i<4;i++) {
        const x=i*128, y=j*128;
        const pane = ['#223b4e','#1a2f40','#2b4a60','#1e3547'][(i+3*j+i*j+tile)%4];
        if (tile===3) {
          fill(x,y,128,128,j%2 ? '#3e5c72' : '#47687f');
          fill(x,y,128,21,'#405868');
          fill(x,y+2,128,14,'#7392a5');
          for (let u=0;u<128;u+=32) {
            fill(x+u,y,7,128,'#324a56');
            fill(x+u+1,y,3,128,'#9ec2d8');
            fill(x+u+7,y+21,3,107,'#58788a');
          }
          continue;
        }
        if (tile===2) {
          // Broad paired ribbon windows behind heavy precast floor slabs.
          fill(x,y,128,9,'#d6d9d7');
          fill(x,y+9,128,3,'#e4eaf2');
          fill(x,y+37,128,62,'#384b54');
          fill(x,y+47,128,49,pane);
          fill(x+62,y+38,5,61,'#a8aca8');
          fill(x,y+98,128,6,'#a0a5a2');
          if (i%2===0) {
            fill(x,y,30,128,'#d4dbe4');
            fill(x+28,y+32,6,72,'#b4b7b1');
          }
          continue;
        }
        const pad = [30,25,18,0,14][tile];
        const left = x+pad, lintel = y+(tile===2 ? 24 : 31);
        const width = 128-2*pad, height = y+110-lintel;
        // Spandrel with metal drip edge and ashlar joints at the corners.
        fill(x,y,128,3,shadow);
        fill(x,y+3,128,3,'#dfe5ec');
        fill(x,y+15,128,2,shadow);
        fill(x,y,2,128,shadow);
        for (let k=0;k<3;k++) {
          fill(x,y+40+k*30,pad,1,shadow);
          fill(x+128-pad,y+40+k*30,pad,1,shadow);
        }
        // Bevelled reveals, deep header shadow and bright sill.
        fill(left-4,lintel-4,width+8,height+9,shadow);
        fill(left,lintel,width,height,'#243642');
        fill(left+6,lintel+10,width-9,height-13,pane);
        fill(left+7,lintel+12,width-12,4,'#93a1a2');
        fill(x+62,lintel,5,height,'#263c47');
        fill(x+63,lintel,2,height,'#b6b3a4');
        fill(left-5,y+110,width+10,5,'#dfe5ec');
        fill(left-5,y+115,width+10,3,shadow);
        if (tile===4) {
          fill(left+8,lintel+12,12,52,'#5c6f7e');
          fill(x,y+78,128,38,'#81999b');
          for (let u=0;u<128;u+=16) fill(x+u,y+78,3,38,'#495860');
          fill(x,y+77,128,5,'#513f37');
          fill(x,y+115,128,11,'#dfe5ec');
        }
      }
    } else {
      g.scale(2,2);
      const colors = ['#122046','#00d5ec','#ff2769','#ffdc38','#fff3d5'];
      fill(0,0,256,256,colors[tile-5]);
      g.fillStyle=colors[8-tile];
      g.beginPath();g.arc(55+(tile-5)*70,93,64,0,Math.PI*2);g.fill();
      for (let k=0;k<6;k++) {
        g.strokeStyle=colors[(k+tile)%5];g.lineWidth=21-k;
        g.beginPath();g.moveTo(-10,143+k*18);
        g.bezierCurveTo(72,20+k*18,151,293+k*12,267,65+k*17);g.stroke();
      }
    }
    g.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
