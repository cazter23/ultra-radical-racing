import { paintVariedLobby } from '../signTypography';
import { getBrandById, getBrandByName, type DistrictBrand } from './brandRoster';

type Pen = CanvasRenderingContext2D;

/** Returns true if a Harbour atlas tile label is handled by the shared street/facade renderer. */
export function isStreetTile(label: string): boolean {
  return (
    label.startsWith('FACADE_')
    || label.startsWith('LOBBY_')
    || label.startsWith('ALLEY_')
    || label.startsWith('SHOP_')
  );
}

function hashLabel(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Textured multi-storey facade panels with cladding relief, recessed window reveals, varied
// interior lighting temperatures, blinds/silhouettes, specular glass streaks, and rain weathering.
function paintFacade(c: Pen, label: string) {
  const [, style, size] = label.split('_');
  const office = style === 'office' || style === 'curtain';
  const brick = style === 'brick';
  const garage = style === 'garage';
  const tower = style === 'tower';
  const hotel = style === 'hotel';
  const store = style === 'store';
  const tile = style === 'tile';
  const plaster = style === 'plaster';
  const corrugated = style === 'corrugated';
  const rows = tower ? 12 : 3;
  const cols = tower ? (size === 'slate' ? 8 : 12) : size === 'small' ? 3 : 6;
  const wall =
    size === 'slate' ? '#3a4858'
    : size === 'bronze' ? '#7d5f51'
    : size === 'sea' ? '#496672'
    : brick ? '#9b503b'
    : office ? '#2d3f4f'
    : garage ? '#727c87'
    : hotel ? '#d1ba90'
    : tile ? '#c5bcb0'
    : plaster ? '#dcd0b8'
    : corrugated ? '#5d6875'
    : store ? '#5f6f82'
    : '#d4c8b2';

  c.fillStyle = wall;
  c.fillRect(0, 0, 512, 256);

  // District architectural cladding beneath the window bays
  if (brick) {
    const bh = 16;
    const bw = 32;
    for (let r = 0; r < 256 / bh; r++) {
      const y = r * bh;
      const off = (r % 2) * (bw / 2);
      for (let k = -1; k <= 512 / bw; k++) {
        const shade = ((r * 13 + k * 7 + r * k) % 5) - 2;
        c.fillStyle = shade > 0 ? `rgba(255,215,190,${shade * 0.04})` : `rgba(36,14,10,${-shade * 0.055})`;
        c.fillRect(k * bw + off + 1, y + 1, bw - 2, bh - 2);
      }
      c.fillStyle = 'rgba(225,210,196,0.20)';
      c.fillRect(0, y, 512, 1.5);
    }
  } else if (tile) {
    // Japanese mosaic exterior tiles with subtle tonal variation
    const tw = 24;
    const th = 12;
    for (let y = 0; y < 256; y += th) {
      for (let x = 0; x < 512; x += tw) {
        const n = ((x * 7 + y * 13) % 7) - 3;
        c.fillStyle = n > 0 ? `rgba(255,250,240,${n * 0.025})` : `rgba(30,28,24,${-n * 0.03})`;
        c.fillRect(x + 1, y + 1, tw - 2, th - 2);
      }
      c.fillStyle = 'rgba(24,28,34,0.16)';
      c.fillRect(0, y, 512, 1);
    }
  } else if (corrugated) {
    for (let x = 0; x < 512; x += 12) {
      c.fillStyle = 'rgba(255,255,255,0.06)';
      c.fillRect(x, 0, 4, 256);
      c.fillStyle = 'rgba(12,18,26,0.16)';
      c.fillRect(x + 6, 0, 4, 256);
    }
  } else if (office || tower) {
    for (let i = 0; i < cols; i++) {
      c.fillStyle = 'rgba(255,255,255,0.08)';
      c.fillRect(6 + (i * 500) / cols, 0, 3, 256);
      c.fillStyle = 'rgba(10,16,24,0.22)';
      c.fillRect(9 + (i * 500) / cols, 0, 2, 256);
    }
  } else {
    c.fillStyle = 'rgba(24,30,42,0.13)';
    for (let y = 0; y < 256; y += 42) c.fillRect(0, y, 512, 1.5);
    for (let x = 0; x < 512; x += 64) c.fillRect(x, 0, 1.5, 256);
    if (plaster) {
      // Exposed timber corner posts & horizontal beam bands
      c.fillStyle = '#4c3226';
      for (let x = 0; x < 512; x += 128) c.fillRect(x, 0, 6, 256);
    }
  }

  const w = 500 / cols;
  const h = 246 / rows;
  for (let j = 0; j < rows; j++) {
    const y = 5 + j * h;
    // Floor slab shadow cornice & top bevel highlight
    c.fillStyle = 'rgba(16,22,34,0.48)';
    c.fillRect(0, y, 512, Math.max(2, h * 0.11));
    c.fillStyle = 'rgba(255,248,236,0.14)';
    c.fillRect(0, y + h * 0.11, 512, Math.max(1.5, h * 0.03));

    for (let i = 0; i < cols; i++) {
      const inset = brick || hotel || plaster ? 0.18 : office ? 0.04 : 0.09;
      const x = 6 + (i + inset) * w;
      const span = w * (1 - 2 * inset);
      const cellHash = (i * 17 + j * 31 + i * j * 7 + (size?.charCodeAt(0) ?? 0)) % 23;
      const lit = cellHash < 6;
      const warmLit = cellHash === 0 || cellHash === 2 || cellHash === 5;
      const dimWarm = cellHash === 4;

      // Deep recessed window reveal
      c.fillStyle = '#14202e';
      c.fillRect(x, y + h * 0.13, span, h * 0.74);

      const gx = x + 2.5;
      const gy = y + h * 0.18;
      const gw = Math.max(2, span - 5);
      const gh = Math.max(2, h * 0.62);

      if (garage) {
        c.fillStyle = '#222e3d';
        c.fillRect(gx, gy, gw, gh);
        if (i % 3 === 1) {
          // Subtle fluorescent ceiling strip inside parking deck
          c.fillStyle = 'rgba(218,240,255,0.45)';
          c.fillRect(gx + gw * 0.15, gy + 3, gw * 0.7, 3);
        }
      } else if (lit) {
        const lg = c.createLinearGradient(0, gy, 0, gy + gh);
        if (warmLit) {
          lg.addColorStop(0, '#fae0a2');
          lg.addColorStop(0.55, '#d69c54');
          lg.addColorStop(1, '#7a502c');
        } else if (dimWarm) {
          lg.addColorStop(0, '#c8a678');
          lg.addColorStop(1, '#4c3c2e');
        } else {
          lg.addColorStop(0, '#d2f0ff');
          lg.addColorStop(0.5, '#7cb2cc');
          lg.addColorStop(1, '#34556a');
        }
        c.fillStyle = lg;
        c.fillRect(gx, gy, gw, gh);
        // Interior room silhouette (bookshelf / desk / hanging fixture) on larger low-rise windows
        if (rows <= 3) {
          c.fillStyle = 'rgba(24,20,18,0.28)';
          if (cellHash % 2 === 0) c.fillRect(gx + gw * 0.08, gy + gh * 0.62, gw * 0.36, gh * 0.38);
          else c.fillRect(gx + gw * 0.56, gy + gh * 0.56, gw * 0.34, gh * 0.44);
          // Warm interior ceiling strip
          c.fillStyle = 'rgba(255,248,224,0.42)';
          c.fillRect(gx + gw * 0.22, gy + 2, gw * 0.56, 3);
        }
      } else {
        const dg = c.createLinearGradient(0, gy, 0, gy + gh);
        dg.addColorStop(0, (i + j) % 3 === 0 ? '#89aec4' : '#57778f');
        dg.addColorStop(0.55, '#30495e');
        dg.addColorStop(1, '#1a2b3c');
        c.fillStyle = dg;
        c.fillRect(gx, gy, gw, gh);
        // Angled specular glass reflection streak
        if (rows <= 3 && (i + j) % 2 === 0) {
          c.fillStyle = 'rgba(225,244,255,0.12)';
          c.beginPath();
          c.moveTo(gx + gw * 0.15, gy);
          c.lineTo(gx + gw * 0.46, gy);
          c.lineTo(gx + gw * 0.22, gy + gh);
          c.lineTo(gx, gy + gh);
          c.closePath();
          c.fill();
        }
      }

      // Staggered venetian blinds or side curtains
      const blindFrac = 0.12 + 0.18 * (cellHash % 4);
      c.fillStyle = 'rgba(18,28,44,0.42)';
      c.fillRect(gx, gy, gw, gh * blindFrac);
      if (rows <= 3 && !office && !garage && cellHash % 5 === 1) {
        c.fillStyle = 'rgba(236,226,208,0.28)';
        c.fillRect(gx, gy, gw * 0.18, gh);
        c.fillRect(gx + gw * 0.82, gy, gw * 0.18, gh);
      }

      if (rows > 3) continue;
      // Window mullions, stone lintel & weathered sill drip shadow
      c.fillStyle = garage ? '#c3b9a9' : brick || plaster ? '#382a24' : '#253445';
      c.fillRect(x + span * 0.48, y + h * 0.14, 3, h * 0.72);
      c.fillRect(x, y + h * (garage ? 0.64 : 0.36), span, 3);
      c.fillStyle = brick ? '#dec2a6' : hotel || plaster ? '#efe2cb' : '#a8b2ba';
      c.fillRect(x - 3, y + h * 0.85, span + 6, 4.5);
      // Rain weathering drip shadow beneath each sill corner
      c.fillStyle = 'rgba(18,22,28,0.18)';
      c.fillRect(x - 2, y + h * 0.89, 5, Math.min(12, h * 0.11));
      c.fillRect(x + span - 3, y + h * 0.89, 5, Math.min(12, h * 0.11));
      if (garage && i % 2 === 0) {
        c.fillStyle = '#edb449';
        c.fillRect(x - 4, y + h * 0.48, 8, 22);
      }
    }
  }
}

/**
 * Paints realistic Japanese urban back-alley / party walls (`ALLEY_concrete`, `ALLEY_brick`,
 * `ALLEY_metal`, `ALLEY_plaster`, `ALLEY_mural`) so side & rear faces never repeat front doors.
 */
function paintAlleyTile(c: Pen, label: string): void {
  const kind = label.slice(6);
  const bg =
    kind === 'brick' ? '#7d4435'
    : kind === 'metal' ? '#58626e'
    : kind === 'plaster' ? '#c2b69e'
    : kind === 'mural' ? '#2c3848'
    : '#7f848a';
  c.fillStyle = bg;
  c.fillRect(0, 0, 512, 256);

  if (kind === 'brick') {
    for (let y = 0; y < 256; y += 16) {
      const off = ((y / 16) % 2) * 16;
      for (let x = -16; x < 512; x += 32) {
        const s = ((x * 7 + y * 13) % 5) - 2;
        c.fillStyle = s > 0 ? 'rgba(255,215,190,0.06)' : 'rgba(24,10,8,0.09)';
        c.fillRect(x + off + 1, y + 1, 30, 14);
      }
      c.fillStyle = 'rgba(210,196,184,0.15)';
      c.fillRect(0, y, 512, 1.5);
    }
  } else if (kind === 'metal') {
    for (let x = 0; x < 512; x += 14) {
      c.fillStyle = 'rgba(255,255,255,0.06)';
      c.fillRect(x, 0, 5, 256);
      c.fillStyle = 'rgba(12,18,26,0.16)';
      c.fillRect(x + 7, 0, 5, 256);
    }
  } else {
    // Cast-in-place concrete tie-rod holes & horizontal pour seams
    c.fillStyle = 'rgba(20,24,30,0.18)';
    for (let y = 32; y < 256; y += 64) c.fillRect(0, y, 512, 2);
    for (let x = 64; x < 512; x += 128) c.fillRect(x, 0, 1.5, 256);
    c.fillStyle = 'rgba(24,28,34,0.28)';
    for (let y = 16; y < 256; y += 64) {
      for (let x = 32; x < 512; x += 64) {
        c.beginPath();
        c.arc(x, y, 2.5, 0, Math.PI * 2);
        c.fill();
      }
    }
  }

  // Subtle top rain-streak weathering and damp ground-level splash band
  const topGrad = c.createLinearGradient(0, 0, 0, 48);
  topGrad.addColorStop(0, 'rgba(18,22,28,0.34)');
  topGrad.addColorStop(1, 'rgba(18,22,28,0)');
  c.fillStyle = topGrad;
  c.fillRect(0, 0, 512, 48);
  const botGrad = c.createLinearGradient(0, 210, 0, 256);
  botGrad.addColorStop(0, 'rgba(16,20,24,0)');
  botGrad.addColorStop(1, 'rgba(16,20,24,0.36)');
  c.fillStyle = botGrad;
  c.fillRect(0, 210, 512, 46);

  if (kind === 'mural') {
    // Bold geometric Tokyo graphic mural panel for feature party walls
    c.fillStyle = '#e05a38';
    c.beginPath();
    c.moveTo(40, 224);
    c.lineTo(190, 32);
    c.lineTo(280, 32);
    c.lineTo(130, 224);
    c.fill();
    c.fillStyle = '#28c8c8';
    c.beginPath();
    c.arc(348, 128, 74, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#f5e4be';
    c.fillRect(62, 168, 388, 14);
    c.fillStyle = '#182430';
    c.font = '900 44px "Barlow Condensed", "Trebuchet MS", sans-serif';
    c.fillText('TOKYO BAY STREET', 74, 152, 360);
    return;
  }

  // Small frosted stairwell vents, galvanized service louver & rolled metal service door
  for (const x of [96, 368]) {
    c.fillStyle = '#222b36';
    c.fillRect(x, 42, 44, 28);
    c.fillStyle = '#738b9c';
    c.fillRect(x + 4, 46, 36, 20);
    c.fillStyle = '#222b36';
    c.fillRect(x + 21, 46, 2, 20);
  }
  // Louvered exhaust grille
  c.fillStyle = '#38424d';
  c.fillRect(228, 88, 56, 40);
  c.fillStyle = '#1a2028';
  for (let ly = 94; ly < 124; ly += 6) c.fillRect(234, ly, 44, 3);

  // Utility conduit shadow line & ground-level steel service door (not a shopfront)
  c.fillStyle = 'rgba(16,20,26,0.32)';
  c.fillRect(184, 0, 6, 256);
  c.fillStyle = '#485462';
  c.fillRect(42, 164, 58, 92);
  c.strokeStyle = '#26303c';
  c.lineWidth = 3;
  c.strokeRect(42, 164, 58, 92);
  c.fillStyle = '#a4aeb8';
  c.fillRect(88, 208, 6, 14);
}

/** Paints a bespoke 512×256 storefront fascia + interior glazing panel for a curated `DistrictBrand`. */
function paintCuratedShop(c: Pen, brand: DistrictBrand): void {
  const h = hashLabel(brand.id);
  const darkTheme =
    brand.family === 'cyberArcade'
    || brand.family === 'garageStencil'
    || brand.family === 'traditionalCjk'
    || brand.family === 'editorialSerif';

  const fasciaBg =
    brand.family === 'traditionalCjk' ? (h % 2 === 0 ? '#6e1d1c' : '#1b2c44')
    : brand.family === 'cyberArcade' ? '#101628'
    : brand.family === 'garageStencil' ? '#1c222b'
    : brand.family === 'editorialSerif' ? (h % 2 === 0 ? '#182f2a' : '#282032')
    : brand.family === 'pharmacyClean' ? '#143c2e'
    : brand.family === 'minimalGallery' ? '#eef0f2'
    : brand.family === 'handcraftedScript' ? (h % 2 === 0 ? '#2b1c15' : '#f2e6cf')
    : '#162c42';

  const fasciaInk =
    brand.family === 'minimalGallery' ? '#182430'
    : brand.family === 'handcraftedScript' && h % 2 !== 0 ? '#2b1c15'
    : '#f7f1e1';

  const wallBase =
    brand.frontage === 'brickArchShop' ? '#8c4938'
    : brand.frontage === 'norenTimber' ? '#5c3c2e'
    : brand.frontage === 'industrialLoadingBay' ? '#525c68'
    : darkTheme ? '#3a4452' : '#d2c8b6';

  c.fillStyle = wallBase;
  c.fillRect(0, 0, 512, 256);
  c.fillStyle = 'rgba(14,18,26,0.34)';
  c.fillRect(0, 228, 512, 28);

  // Ground-floor window & door composition driven by category & frontage archetype
  const isShutter = brand.frontage === 'halfOpenShutter' || brand.frontage === 'industrialLoadingBay';
  const warm = brand.category === 'cafe' || brand.category === 'dining' || brand.category === 'bakery'
    || brand.category === 'books' || brand.category === 'craft' || brand.category === 'hotel';
  const bays = isShutter ? 3 : 4;
  const padX = 14;
  const bayW = (512 - padX * 2) / bays;
  const doorBay = h % bays;

  for (let i = 0; i < bays; i++) {
    const x = padX + i * bayW + 4;
    const w = bayW - 8;
    const isDoor = i === doorBay;
    c.fillStyle = '#19202a';
    c.fillRect(x - 2, 74, w + 4, isDoor ? 180 : 154);

    if (isShutter && !isDoor && i === (doorBay + 1) % bays) {
      // Half-rolled corrugated shutter over an illuminated workshop/shop opening
      c.fillStyle = '#6c7682';
      c.fillRect(x, 78, w, 84);
      for (let sy = 84; sy < 160; sy += 10) {
        c.fillStyle = '#4a5460';
        c.fillRect(x, sy, w, 3);
      }
      c.fillStyle = warm ? '#d8a664' : '#64a2be';
      c.fillRect(x, 162, w, 62);
      continue;
    }

    const g = c.createLinearGradient(0, 78, 0, 224);
    if (isDoor) {
      g.addColorStop(0, '#2a3748');
      g.addColorStop(1, '#141d28');
    } else if (warm) {
      g.addColorStop(0, '#f3ca82');
      g.addColorStop(0.55, '#a8703c');
      g.addColorStop(1, '#2c201a');
    } else {
      g.addColorStop(0, '#8ec6dc');
      g.addColorStop(0.5, '#3b647d');
      g.addColorStop(1, '#162534');
    }
    c.fillStyle = g;
    c.fillRect(x, 78, w, isDoor ? 174 : 146);

    if (!isDoor) {
      // Category-specific interior silhouettes behind glazing
      c.fillStyle = 'rgba(255,244,210,0.48)';
      c.fillRect(x + w * 0.22, 84, w * 0.56, 5);
      c.fillStyle = 'rgba(18,22,30,0.38)';
      if (brand.category === 'books' || brand.category === 'records') {
        for (const sy of [126, 162, 198]) c.fillRect(x + 6, sy, w - 12, 6);
      } else if (brand.category === 'arcade' || brand.category === 'tech') {
        for (let k = 0; k < 3; k++) {
          c.fillRect(x + 8 + k * (w / 3.2), 140, w * 0.24, 78);
          c.fillStyle = brand.accent;
          c.fillRect(x + 11 + k * (w / 3.2), 148, w * 0.18, 22);
          c.fillStyle = 'rgba(18,22,30,0.38)';
        }
      } else if (brand.category === 'cafe' || brand.category === 'dining') {
        c.fillRect(x + 8, 176, w - 16, 10);
        c.fillRect(x + w * 0.45, 186, 8, 36);
      } else {
        c.fillRect(x + 6, 170, w - 12, 48);
      }
      // Subtle angled window reflection
      c.fillStyle = 'rgba(255,255,255,0.09)';
      c.beginPath();
      c.moveTo(x + 10, 78);
      c.lineTo(x + 36, 78);
      c.lineTo(x + 16, 224);
      c.lineTo(x, 224);
      c.closePath();
      c.fill();
    } else {
      c.fillStyle = '#dfbe74';
      c.fillRect(x + w * 0.72, 152, 4, 24);
    }
  }

  // Awning / noren valance strip beneath the fascia
  c.fillStyle = brand.accent;
  c.fillRect(0, 62, 512, 16);
  if (brand.frontage === 'stripedAwningCafe' || brand.frontage === 'norenTimber') {
    c.fillStyle = brand.frontage === 'norenTimber' ? 'rgba(16,12,10,0.32)' : 'rgba(255,248,232,0.38)';
    for (let x = 0; x < 512; x += 32) c.fillRect(x, 62, brand.frontage === 'norenTimber' ? 4 : 16, 16);
  }
  c.fillStyle = 'rgba(0,0,0,0.28)';
  c.fillRect(0, 76, 512, 5);

  // Fascia header with authentic dual-language EN + JP typography
  c.fillStyle = fasciaBg;
  c.fillRect(0, 0, 512, 62);
  c.strokeStyle = brand.accent;
  c.lineWidth = brand.family === 'minimalGallery' ? 2 : 3.5;
  c.strokeRect(5, 5, 502, 52);

  c.textBaseline = 'middle';
  c.fillStyle = fasciaInk;
  const fontByFamily: Record<DistrictBrand['family'], string> = {
    handcraftedScript: 'italic 700 34px "Brush Script MT", Georgia, cursive',
    traditionalCjk: '700 32px "Yu Mincho", Georgia, serif',
    editorialSerif: '700 30px Georgia, "Times New Roman", serif',
    retailBand: '800 34px "Barlow Condensed", "Trebuchet MS", sans-serif',
    cyberArcade: '800 38px "Teko", "Barlow Condensed", sans-serif',
    garageStencil: '800 36px "Teko", "Barlow Condensed", sans-serif',
    minimalGallery: '300 28px "Segoe UI", "Trebuchet MS", sans-serif',
    pharmacyClean: '700 30px "Segoe UI", "Trebuchet MS", sans-serif',
  };
  c.font = fontByFamily[brand.family];
  c.textAlign = 'left';
  c.fillText(brand.name, 22, 32, 316);

  // Japanese brand subtitle badge on the right
  c.fillStyle = brand.accent;
  c.fillRect(350, 12, 146, 38);
  c.fillStyle = brand.family === 'minimalGallery' ? '#ffffff' : '#101824';
  c.textAlign = 'center';
  c.font = '700 22px "Yu Gothic", "Yu Mincho", sans-serif';
  c.fillText(brand.jp, 423, 32, 134);
  c.textAlign = 'start';
  c.textBaseline = 'alphabetic';
}

export function paintStreetTile(c: Pen, label: string): void {
  if (label.startsWith('FACADE_')) return paintFacade(c, label);
  if (label.startsWith('ALLEY_')) return paintAlleyTile(c, label);
  if (label.startsWith('SHOP_')) {
    const brand = getBrandById(label.slice(5));
    if (brand) return paintCuratedShop(c, brand);
    return paintVariedLobby(c, label.slice(5));
  }
  if (label.startsWith('LOBBY_')) {
    const title = label.slice(6);
    const brand = getBrandByName(title);
    if (brand) return paintCuratedShop(c, brand);
    paintVariedLobby(c, title);
    return;
  }
}
