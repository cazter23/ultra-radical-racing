// Shared Canvas 2D signage, storefront branding & circuit wayfinding typography system.
// Uses bundled Teko & Barlow Condensed plus varied system serif/script/CJK/sans stacks
// so every store category, building lobby, and circuit portal has its own visual identity.
// Node-safe: pure Canvas drawing functions invoked only when `document` is available.

export type Pen = CanvasRenderingContext2D;

export type SignFamily =
  | 'handcraftedScript'
  | 'retailBand'
  | 'traditionalCjk'
  | 'editorialSerif'
  | 'cyberArcade'
  | 'garageStencil'
  | 'minimalGallery'
  | 'pharmacyClean';

export type PortalTheme =
  | 'shutoExpress'
  | 'maritimePort'
  | 'hydroUtility'
  | 'foundryIron'
  | 'heritageBronze';

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Paints a distinctive fascia banner (216 × 48 px) for an Akiba/commercial store sign. */
export function paintStoreFascia(
  g: Pen,
  opts: {
    name: string;
    word: string;
    family: SignFamily;
    accent: string;
    slot: number;
    drawIcon: (g: Pen, ink: string, paper: string) => void;
  },
): void {
  const { name, word, family, accent, slot, drawIcon } = opts;
  const W = 216;
  const H = 48;
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  switch (family) {
    case 'handcraftedScript': {
      // Warm cream/espresso enamel sign with fine ornamental double border & cursive script
      const darkBg = slot % 2 === 0;
      const bg = darkBg ? '#2a1d17' : '#8f7d64';
      const ink = darkBg ? '#e2d2b5' : '#1f120b';
      const rule = darkBg ? '#cf9548' : '#4a2915';
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      g.strokeStyle = rule;
      g.lineWidth = 2;
      g.strokeRect(3, 3, W - 6, H - 6);
      g.lineWidth = 1;
      g.strokeRect(6.5, 6.5, W - 13, H - 13);
      g.save();
      g.translate(8, 4);
      drawIcon(g, rule, bg);
      g.restore();
      g.fillStyle = ink;
      g.font = 'italic 700 24px "Brush Script MT", "Segoe Script", Georgia, cursive';
      const cap = name[0] + name.slice(1).toLowerCase();
      g.fillText(cap, 130, 19, 146);
      g.fillStyle = rule;
      g.font = '700 11px "Barlow Condensed", "Trebuchet MS", sans-serif';
      g.fillText(word.split('').join(' '), 130, 36, 140);
      break;
    }

    case 'traditionalCjk': {
      // Deep vermilion / indigo cloth noren slats with serif kanji & red hanko seal
      const bg = slot % 2 === 0 ? '#7f1f1c' : '#182b44';
      const trim = '#f5e4be';
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(0,0,0,0.22)';
      for (let x = 44; x < W - 10; x += 44) g.fillRect(x, 0, 2, H);
      g.fillStyle = trim;
      g.fillRect(0, 0, W, 3);
      g.fillRect(0, H - 3, W, 3);
      g.save();
      g.translate(6, 4);
      drawIcon(g, trim, bg);
      g.restore();
      g.fillStyle = '#fff5dc';
      g.font = '700 22px "Yu Mincho", "Noto Serif CJK JP", Georgia, serif';
      g.fillText(name + ' ' + word, 122, 24, 126);
      // Small square red hanko stamp on right
      g.fillStyle = '#c83428';
      g.fillRect(190, 12, 18, 24);
      g.strokeStyle = '#ffdfb0';
      g.lineWidth = 1.2;
      g.strokeRect(192, 14, 14, 20);
      g.fillStyle = '#ffdfb0';
      g.font = '700 11px "Yu Mincho", Georgia, serif';
      g.fillText('味', 199, 24);
      break;
    }

    case 'editorialSerif': {
      // Deep forest/navy bookshop & boutique plaque with gold serif capitals
      const bg = slot % 2 === 0 ? '#162f2a' : '#252136';
      const gold = '#e7c372';
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      g.strokeStyle = gold;
      g.lineWidth = 2;
      g.strokeRect(4, 4, W - 8, H - 8);
      g.fillStyle = gold;
      for (const [cx, cy] of [[7, 7], [W - 7, 7], [7, H - 7], [W - 7, H - 7]]) {
        g.fillRect(cx - 2, cy - 2, 4, 4);
      }
      g.save();
      g.translate(10, 4);
      drawIcon(g, gold, bg);
      g.restore();
      g.fillStyle = '#fbf4e2';
      g.font = '700 18px Georgia, "Times New Roman", serif';
      g.fillText(name + ' ' + word, 130, 24, 144);
      break;
    }

    case 'retailBand': {
      // Crisp backlit convenience/laundry header with circular badge (toned to avoid night bloom blowout)
      const band = accent;
      g.fillStyle = '#182b3e';
      g.fillRect(0, 0, W, H);
      g.fillStyle = band;
      g.fillRect(0, 0, W, 7);
      g.fillRect(0, H - 5, W, 5);
      g.fillStyle = band;
      g.beginPath();
      g.arc(28, 25, 16, 0, Math.PI * 2);
      g.fill();
      g.save();
      g.translate(13, 10);
      g.scale(0.75, 0.75);
      drawIcon(g, '#102030', band);
      g.restore();
      g.fillStyle = '#dce8f2';
      g.font = '800 24px "Barlow Condensed", "Trebuchet MS", sans-serif';
      g.fillText(name + ' ' + word, 130, 26, 148);
      break;
    }

    case 'pharmacyClean': {
      // Clean deep-emerald & soft-mint backlit pharmacy sign (non-blooming at night)
      g.fillStyle = '#14382d';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#189e6e';
      g.fillRect(0, 0, 52, H);
      g.fillRect(52, H - 5, W - 52, 5);
      g.save();
      g.translate(6, 4);
      drawIcon(g, '#e4f7ef', '#189e6e');
      g.restore();
      g.fillStyle = '#d4f2e6';
      g.font = '700 21px "Segoe UI", "Trebuchet MS", sans-serif';
      g.fillText(name + ' ' + word, 134, 23, 152);
      break;
    }

    case 'garageStencil': {
      // Riveted metal & racing-stripe plate for bike/moto/tuning shops
      g.fillStyle = '#1d222b';
      g.fillRect(0, 0, W, H);
      g.fillStyle = accent;
      g.fillRect(0, 0, W, 6);
      // Checkered racing trim on right edge
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 2; c++) {
          g.fillStyle = (r + c) % 2 === 0 ? '#f4f6f8' : '#1d222b';
          g.fillRect(W - 16 + c * 7, 7 + r * 6.5, 7, 6.5);
        }
      }
      g.save();
      g.translate(6, 5);
      drawIcon(g, accent, '#1d222b');
      g.restore();
      g.fillStyle = '#f8f9fb';
      g.font = 'italic 800 27px "Teko", "Barlow Condensed", sans-serif';
      g.fillText(name + ' ' + word, 122, 27, 140);
      break;
    }

    case 'minimalGallery': {
      // Architectural stone/charcoal board with hairline rule & light tracked lettering
      const light = slot % 2 === 1;
      const bg = light ? '#6d6b66' : '#1b1d24';
      const ink = light ? '#f0ede6' : '#dcd8ce';
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      g.strokeStyle = light ? 'rgba(29,32,40,0.45)' : 'rgba(237,234,226,0.45)';
      g.lineWidth = 1.2;
      g.strokeRect(5, 5, W - 10, H - 10);
      g.save();
      g.translate(8, 5);
      drawIcon(g, ink, bg);
      g.restore();
      g.fillStyle = ink;
      g.font = '300 20px "Segoe UI Light", "Segoe UI", sans-serif';
      g.fillText((name + '  ' + word).split('').join(' '), 131, 25, 148);
      break;
    }

    case 'cyberArcade':
    default: {
      // High-energy Akihabara game/tech neon frame with diagonal accents & heavy Teko display
      g.fillStyle = '#0c1024';
      g.fillRect(0, 0, W, H);
      g.fillStyle = accent;
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.moveTo(W - 30 + i * 9, 0);
        g.lineTo(W - 24 + i * 9, 0);
        g.lineTo(W - 34 + i * 9, H);
        g.lineTo(W - 40 + i * 9, H);
        g.closePath();
        g.fill();
      }
      g.strokeStyle = accent;
      g.lineWidth = 2.5;
      g.strokeRect(3, 3, W - 6, H - 6);
      g.save();
      g.translate(6, 4);
      drawIcon(g, accent, '#0c1024');
      g.restore();
      g.fillStyle = accent;
      g.font = '900 29px "Teko", "Barlow Condensed", sans-serif';
      g.fillText(name + ' ' + word, 118, 27, 136);
      g.fillStyle = '#ffffff';
      g.fillText(name + ' ' + word, 116, 25, 136);
      break;
    }
  }
  g.restore();
}

/** Paints a matching vertical blade sign (40 × 128 px) tailored to each brand family. */
export function paintStoreBlade(
  g: Pen,
  opts: {
    name: string;
    family: SignFamily;
    accent: string;
    slot: number;
    drawIcon: (g: Pen, ink: string, paper: string) => void;
  },
): void {
  const { name, family, accent, slot, drawIcon } = opts;
  const W = 40;
  const H = 128;
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  const bg =
    family === 'traditionalCjk' ? (slot % 2 === 0 ? '#7f1f1c' : '#182b44')
    : family === 'editorialSerif' ? '#162f2a'
    : family === 'pharmacyClean' ? '#14382d'
    : family === 'retailBand' ? '#182b3e'
    : family === 'minimalGallery' ? (slot % 2 === 1 ? '#5c5a55' : '#1b1d24')
    : family === 'handcraftedScript' ? (slot % 2 === 1 ? '#7d6c55' : '#2a1d17')
    : '#111728';
  const fg =
    family === 'traditionalCjk' ? '#f2e4c8'
    : family === 'editorialSerif' ? '#e0bd6c'
    : '#dce8f2';
  const frame =
    family === 'editorialSerif' ? '#e7c372'
    : family === 'traditionalCjk' ? '#f5e4be'
    : family === 'pharmacyClean' ? '#0f8c61'
    : accent;

  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = frame;
  g.lineWidth = family === 'minimalGallery' ? 1.2 : 2.4;
  g.strokeRect(3, 3, W - 6, H - 6);
  g.fillStyle = frame;
  g.fillRect(5, 42, W - 10, 2.5);
  g.save();
  g.translate(0, 2);
  drawIcon(g, frame, bg);
  g.restore();

  g.fillStyle = fg;
  g.font =
    family === 'editorialSerif' ? '700 16px Georgia, serif'
    : family === 'traditionalCjk' ? '700 17px "Yu Mincho", Georgia, serif'
    : family === 'minimalGallery' ? '300 16px "Segoe UI", sans-serif'
    : family === 'cyberArcade' || family === 'garageStencil' ? '800 22px "Teko", "Barlow Condensed", sans-serif'
    : '800 18px "Barlow Condensed", "Trebuchet MS", sans-serif';
  for (let i = 0; i < name.length; i++) {
    g.fillText(name[i], 20, 48 + ((i + 0.5) * 76) / name.length);
  }
  g.restore();
}

/**
 * Paints a richly varied ground-floor storefront / lobby panel (512 × 256 px) for `streetFacades.ts`,
 * replacing the single `#18283b` + `bold 34px Arial` banner across C5, C6, C7, and C8.
 */
export function paintVariedLobby(c: Pen, title: string): void {
  const h = hashStr(title);
  const style = h % 6;
  const palettes: readonly [string, string, string, string, string][] = [
    // [fasciaBg, fasciaInk, awning, wallBase, glassTint]
    ['#f4ebd9', '#2b1d15', '#a63a2b', '#c9baa6', '#4a697a'], // warm heritage cafe/bistro
    ['#142a3a', '#f2e8cf', '#187c76', '#5c6b78', '#5c8294'], // coastal bayside marine
    ['#1d2430', '#ffe08a', '#d87a24', '#4b5563', '#3e5c72'], // industrial loft / auto works
    ['#eaeef2', '#17304c', '#1c639e', '#b4bec9', '#678da8'], // clean sunlit retail arcade
    ['#2a1d24', '#f8d7a6', '#7b3248', '#8d7369', '#516a7a'], // boutique / hotel entrance
    ['#1c3228', '#e8cf86', '#2c684c', '#c6bfa9', '#4f7178'], // classic bookshop / tea house
  ];
  const [fasciaBg, fasciaInk, awning, wallBase, glassTint] = palettes[style];

  // Lower wall & stone plinth
  c.fillStyle = wallBase;
  c.fillRect(0, 0, 512, 256);
  c.fillStyle = 'rgba(18,24,34,0.28)';
  c.fillRect(0, 228, 512, 28);

  // Storefront display bays with varied doorway placement, warm backlit interiors & mullions
  const bays = style === 3 || style === 1 ? 6 : 5;
  const padX = 14;
  const bayW = (512 - padX * 2) / bays;
  const doorBay = h % bays;
  for (let i = 0; i < bays; i++) {
    const x = padX + i * bayW + 4;
    const w = bayW - 8;
    const isDoor = i === doorBay;
    // Recessed dark frame
    c.fillStyle = '#1b2430';
    c.fillRect(x - 2, 74, w + 4, isDoor ? 180 : 152);
    // Interior warm gradient / reflected sky
    const g = c.createLinearGradient(0, 78, 0, 224);
    if (isDoor) {
      g.addColorStop(0, '#2a3848');
      g.addColorStop(1, '#151f2b');
    } else {
      g.addColorStop(0, glassTint);
      g.addColorStop(0.45, (i + h) % 3 === 0 ? '#d9a966' : '#3a556a');
      g.addColorStop(1, '#1e2c3a');
    }
    c.fillStyle = g;
    c.fillRect(x, 78, w, isDoor ? 174 : 144);
    // Warm pendant glow & subtle display silhouette inside non-door windows
    if (!isDoor) {
      c.fillStyle = 'rgba(255,232,175,0.45)';
      c.fillRect(x + w * 0.28, 86, w * 0.44, 6);
      c.fillStyle = 'rgba(16,24,34,0.34)';
      c.fillRect(x + 4, 174, w - 8, 44);
      // Mullion transom bar
      c.fillStyle = '#24303e';
      c.fillRect(x, 118, w, 3);
    } else {
      // Door handle & kickplate
      c.fillStyle = '#d8b46c';
      c.fillRect(x + w * 0.72, 152, 4, 24);
      c.fillStyle = 'rgba(255,255,255,0.16)';
      c.fillRect(x + 4, 232, w - 8, 16);
    }
  }

  // Striped fabric awning / canopy shadow band
  c.fillStyle = awning;
  c.fillRect(0, 62, 512, 16);
  if (style === 0 || style === 4 || style === 5) {
    c.fillStyle = 'rgba(255,248,232,0.34)';
    for (let x = 0; x < 512; x += 28) c.fillRect(x, 62, 14, 16);
  }
  c.fillStyle = 'rgba(0,0,0,0.28)';
  c.fillRect(0, 76, 512, 6);

  // Fascia signboard with distinct typography per style
  c.fillStyle = fasciaBg;
  c.fillRect(0, 0, 512, 62);
  c.strokeStyle = awning;
  c.lineWidth = 3;
  c.strokeRect(6, 5, 500, 52);

  c.fillStyle = fasciaInk;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const fonts = [
    'italic 700 38px "Brush Script MT", Georgia, cursive',
    '800 38px "Barlow Condensed", "Trebuchet MS", sans-serif',
    '700 42px "Teko", "Barlow Condensed", sans-serif',
    '700 32px "Segoe UI", "Trebuchet MS", sans-serif',
    '700 32px Georgia, "Times New Roman", serif',
    '700 32px "Yu Mincho", Georgia, serif',
  ];
  c.font = fonts[style];
  const display = style === 0
    ? title.toLowerCase().replace(/\b\w/g, ch => ch.toUpperCase())
    : style === 4
      ? title.split('').join(' ')
      : title;
  c.fillText(display, 256, 32, 464);
  c.textAlign = 'start';
  c.textBaseline = 'alphabetic';
}

/**
 * Paints a themed 512 × 256 circuit wayfinding/portal header board, giving each circuit
 * a real-world graphic language instead of the identical dark-navy + 18 px stripe + Arial template.
 */
export function paintCircuitPortal(
  c: Pen,
  opts: {
    theme: PortalTheme;
    title: string;
    subtitle: string;
    badge?: string;
    accent?: string;
  },
): void {
  const { theme, title, subtitle, badge, accent } = opts;
  c.save();
  c.textAlign = 'center';
  c.textBaseline = 'middle';

  switch (theme) {
    case 'shutoExpress': {
      // Authentic Tokyo Metropolitan Expressway (Shuto) green reflective gantry board
      const bg = accent ?? '#0c5e40';
      c.fillStyle = bg;
      c.fillRect(0, 0, 512, 256);
      c.strokeStyle = '#f2f7f4';
      c.lineWidth = 6;
      c.strokeRect(12, 12, 488, 232);
      if (badge) {
        c.fillStyle = '#f5c23b';
        c.beginPath();
        c.arc(68, 114, 38, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#12241b';
        c.font = '800 38px "Barlow Condensed", sans-serif';
        c.fillText(badge, 68, 116, 64);
      }
      const tx = badge ? 286 : 256;
      const maxW = badge ? 360 : 452;
      c.fillStyle = '#ffffff';
      c.font = '800 58px "Barlow Condensed", "Trebuchet MS", sans-serif';
      c.fillText(title, tx, 108, maxW);
      c.fillStyle = '#d4f5e4';
      c.font = '600 28px "Yu Gothic", "Segoe UI", sans-serif';
      c.fillText(subtitle, tx, 184, maxW);
      break;
    }

    case 'maritimePort': {
      // High-visibility international freight terminal placard (crisp ivory + deep navy + signal stripe)
      const stripe = accent ?? '#e05a28';
      c.fillStyle = '#eef2f6';
      c.fillRect(0, 0, 512, 256);
      c.fillStyle = '#142b44';
      c.fillRect(0, 0, 512, 168);
      c.fillStyle = stripe;
      c.fillRect(0, 168, 512, 14);
      if (badge) {
        c.fillStyle = stripe;
        c.fillRect(18, 24, 96, 120);
        c.fillStyle = '#ffffff';
        c.font = '700 66px "Teko", "Barlow Condensed", sans-serif';
        c.fillText(badge, 66, 88, 86);
      }
      const tx = badge ? 304 : 256;
      const maxW = badge ? 360 : 464;
      c.fillStyle = '#ffffff';
      c.font = '700 66px "Teko", "Barlow Condensed", sans-serif';
      c.fillText(title, tx, 90, maxW);
      c.fillStyle = '#142b44';
      c.font = '700 30px "Barlow Condensed", "Trebuchet MS", sans-serif';
      c.fillText(subtitle, 256, 218, 464);
      break;
    }

    case 'hydroUtility': {
      // Brushed slate hydroelectric engineering plaque with angled yellow/black hazard flanks
      const bar = accent ?? '#f2b830';
      c.fillStyle = '#242d38';
      c.fillRect(0, 0, 512, 256);
      // Hazard stripes on left & right edges
      for (const sx of [0, 480]) {
        c.fillStyle = bar;
        c.fillRect(sx, 0, 32, 256);
        c.fillStyle = '#181e26';
        for (let y = -32; y < 288; y += 36) {
          c.beginPath();
          c.moveTo(sx, y);
          c.lineTo(sx + 32, y + 18);
          c.lineTo(sx + 32, y + 34);
          c.lineTo(sx, y + 16);
          c.closePath();
          c.fill();
        }
      }
      c.strokeStyle = 'rgba(215,226,238,0.45)';
      c.lineWidth = 3;
      c.strokeRect(42, 16, 428, 224);
      c.fillStyle = '#f2f6fa';
      c.font = '700 56px "Barlow Condensed", "Trebuchet MS", sans-serif';
      c.fillText(title, 256, 108, 404);
      c.fillStyle = bar;
      c.font = '600 26px "Segoe UI", sans-serif';
      c.fillText(subtitle, 256, 182, 404);
      break;
    }

    case 'foundryIron': {
      // Weathered dark iron riveted steelworks board with molten-amber stencil type
      const bar = accent ?? '#ff7b24';
      c.fillStyle = '#1c1d22';
      c.fillRect(0, 0, 512, 256);
      c.strokeStyle = '#575d68';
      c.lineWidth = 5;
      c.strokeRect(10, 10, 492, 236);
      // Corner rivets
      c.fillStyle = '#8b93a0';
      for (const [rx, ry] of [[24, 24], [488, 24], [24, 232], [488, 232]]) {
        c.beginPath();
        c.arc(rx, ry, 6, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = bar;
      c.fillRect(36, 152, 440, 6);
      c.fillStyle = '#f5f2eb';
      c.font = '700 74px "Teko", "Barlow Condensed", sans-serif';
      c.fillText(title, 256, 98, 444);
      c.fillStyle = bar;
      c.font = '700 28px "Barlow Condensed", sans-serif';
      c.fillText(subtitle, 256, 198, 444);
      break;
    }

    case 'heritageBronze': {
      // Patinated dark bronze & warm ivory Meiji-era enameled civic sign
      const trim = accent ?? '#d9b468';
      c.fillStyle = '#25211e';
      c.fillRect(0, 0, 512, 256);
      c.strokeStyle = trim;
      c.lineWidth = 5;
      c.strokeRect(12, 12, 488, 232);
      c.lineWidth = 1.5;
      c.strokeRect(20, 20, 472, 216);
      c.fillStyle = '#fbf3e0';
      c.font = '700 46px Georgia, "Yu Mincho", serif';
      c.fillText(title, 256, 108, 444);
      c.fillStyle = trim;
      c.font = '600 25px "Yu Mincho", Georgia, serif';
      c.fillText(subtitle, 256, 182, 444);
      break;
    }
  }
  c.restore();
}
