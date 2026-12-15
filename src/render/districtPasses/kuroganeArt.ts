// Procedural 33-tile canvas atlas for Kurogane Ridge's bespoke architecture:
// crew paddock murals & timing boards, coastal touge village shop displays, corrugated shutters,
// illuminated blade signs, vending machines, boutique promenade hotel lobbies & signage,
// marina clubhouse, overlook PA, and Ridge Express station departure boards.
// Safe to import in Node tests: returns null when `document` is unavailable.
import * as THREE from 'three';

type Pen = CanvasRenderingContext2D;

function drawPaddockTile(c: Pen, label: string): boolean {
  if (label === 'APEX//01') {
    c.fillStyle = '#091524'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#00e8ff'; c.fillRect(0, 0, 512, 16); c.fillRect(0, 240, 512, 16);
    c.beginPath(); c.moveTo(32, 184); c.lineTo(74, 68); c.lineTo(116, 184);
    c.lineTo(92, 184); c.lineTo(74, 128); c.lineTo(56, 184); c.fill();
    c.fillStyle = '#eaf8ff'; c.font = 'italic 900 84px Arial';
    c.fillText('APEX//01', 132, 148, 356);
    c.fillStyle = '#6fefff'; c.font = 'bold 26px monospace';
    c.fillText('AERO PERFORMANCE  //  PIT BAY 01', 134, 198, 354);
    return true;
  }
  if (label === 'PIXEL RIOT') {
    c.fillStyle = '#15082a'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#baff19'; c.fillRect(0, 0, 512, 14);
    c.fillStyle = '#ff36c6'; c.fillRect(0, 242, 512, 14);
    for (let i = 0; i < 16; i++) {
      if (0xb7ed & (1 << i)) {
        c.fillStyle = i % 2 ? '#baff19' : '#ff36c6';
        c.fillRect(28 + (i % 4) * 20, 76 + Math.floor(i / 4) * 20, 17, 17);
      }
    }
    c.fillStyle = '#ffffff'; c.font = '900 72px monospace';
    c.fillText('PIXEL RIOT', 124, 144, 366);
    c.fillStyle = '#baff19'; c.font = 'bold 26px monospace';
    c.fillText('404 DIGITAL CUSTOMS  //  BAY 02', 126, 196, 362);
    return true;
  }
  if (label === 'REDSHIFT') {
    c.fillStyle = '#1d1016'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#f52339';
    c.beginPath(); c.moveTo(0, 256); c.lineTo(90, 0); c.lineTo(138, 0); c.lineTo(48, 256); c.fill();
    c.fillStyle = '#ff9a28';
    c.beginPath(); c.moveTo(60, 256); c.lineTo(150, 0); c.lineTo(172, 0); c.lineTo(82, 256); c.fill();
    c.fillStyle = '#ffffff'; c.font = 'italic 900 80px Arial';
    c.fillText('REDSHIFT', 152, 146, 342);
    c.fillStyle = '#ffb868'; c.font = 'bold 26px Arial';
    c.fillText('KUROGANE WORKS  //  PIT BAY 03', 154, 196, 340);
    return true;
  }
  if (label === 'APEX TELEM') {
    c.fillStyle = '#081828'; c.fillRect(0, 0, 512, 256);
    c.strokeStyle = '#12405c'; c.lineWidth = 2;
    for (let x = 24; x < 512; x += 48) { c.beginPath(); c.moveTo(x, 16); c.lineTo(x, 240); c.stroke(); }
    for (let y = 32; y < 256; y += 36) { c.beginPath(); c.moveTo(16, y); c.lineTo(496, y); c.stroke(); }
    c.strokeStyle = '#00e8ff'; c.lineWidth = 4;
    for (let i = 0; i < 5; i++) {
      c.beginPath();
      c.moveTo(20, 82 + i * 24);
      c.bezierCurveTo(170, 82 + i * 24, 280, 44 + i * 16, 492, 66 + i * 20);
      c.stroke();
    }
    c.fillStyle = '#e8fbff'; c.font = 'bold 30px monospace';
    c.fillText('APEX//01  AERO & TELEMETRY', 24, 42, 464);
    c.fillStyle = '#7bf5ff'; c.font = 'bold 22px monospace';
    c.fillText('DF -1.48   BAL 49/51   TEMP 88C', 24, 232, 464);
    return true;
  }
  if (label === 'PIXEL DYNO') {
    c.fillStyle = '#120826'; c.fillRect(0, 0, 512, 256);
    c.strokeStyle = '#472084'; c.lineWidth = 2;
    for (let x = 24; x < 512; x += 44) { c.beginPath(); c.moveTo(x, 20); c.lineTo(x, 236); c.stroke(); }
    for (let y = 40; y < 256; y += 40) { c.beginPath(); c.moveTo(20, y); c.lineTo(492, y); c.stroke(); }
    c.strokeStyle = '#baff19'; c.lineWidth = 6;
    c.beginPath(); c.moveTo(24, 206); c.lineTo(140, 168); c.lineTo(270, 96); c.lineTo(405, 58); c.lineTo(488, 50); c.stroke();
    c.strokeStyle = '#ff36c6'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(24, 178); c.lineTo(180, 122); c.lineTo(350, 118); c.lineTo(488, 134); c.stroke();
    c.fillStyle = '#ffffff'; c.font = 'bold 30px monospace';
    c.fillText('PIXEL RIOT // DYNO 404', 24, 44, 464);
    c.fillStyle = '#baff19'; c.font = 'bold 22px monospace';
    c.fillText('682 PS  @  9,100 RPM   1.72 BAR', 24, 232, 464);
    return true;
  }
  if (label === 'REDSHIFT BAY') {
    c.fillStyle = '#1f161b'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#2d232a'; c.fillRect(18, 18, 224, 220);
    // Pegboard tool silhouette & spare wheel wall
    c.fillStyle = '#f52339'; c.fillRect(28, 146, 204, 82);
    c.fillStyle = '#b8c4d0';
    for (let i = 0; i < 6; i++) c.fillRect(36 + i * 32, 42, 10, 74 - (i % 3) * 14);
    c.fillStyle = '#ff9a28'; c.fillRect(262, 18, 232, 10); c.fillRect(262, 228, 232, 10);
    c.fillStyle = '#ffffff'; c.font = 'italic 900 46px Arial';
    c.fillText('REDSHIFT', 268, 108, 220);
    c.fillStyle = '#ff8048'; c.font = 'bold 22px monospace';
    c.fillText('TOUGE SPEC // BAY 03', 268, 152, 220);
    c.fillStyle = '#d4dce6'; c.font = 'bold 20px monospace';
    c.fillText('TIRE 2.1 BAR  OIL OK', 268, 198, 220);
    return true;
  }
  if (label === 'KUROGANE GP') {
    c.fillStyle = '#0b1524'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#00e8ff'; c.fillRect(0, 0, 512, 18);
    c.fillStyle = '#ff36c6'; c.fillRect(0, 238, 512, 18);
    for (let i = 0; i < 8; i++) {
      c.fillStyle = i % 2 === 0 ? '#eef5fc' : '#1b2b42';
      c.fillRect(16 + i * 14, 34, 14, 18);
      c.fillRect(384 + i * 14, 34, 14, 18);
    }
    c.fillStyle = '#ffffff'; c.textAlign = 'center';
    c.font = 'italic 900 64px Arial';
    c.fillText('KUROGANE RIDGE', 256, 134, 476);
    c.fillStyle = '#ffb850'; c.font = 'bold 28px monospace';
    c.fillText('BAYSIDE TOUGE CIRCUIT  //  SECTOR 01', 256, 198, 476);
    c.textAlign = 'start';
    return true;
  }
  if (label === 'RACE CONTROL') {
    c.fillStyle = '#091320'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#00e8ff'; c.fillRect(12, 12, 488, 36);
    c.fillStyle = '#091320'; c.font = '900 24px monospace';
    c.fillText('KUROGANE TIMING  //  LIVE SECTOR', 24, 38, 464);
    const rows = [
      ['01', 'APEX//01', '1:14.28', '#00e8ff'],
      ['02', 'REDSHIFT', '1:14.91', '#ff5a42'],
      ['03', 'PIXEL 404', '1:15.44', '#baff19'],
      ['04', 'SHINKAI', '1:16.02', '#ffd166'],
    ] as const;
    rows.forEach(([pos, team, time, col], i) => {
      const y = 92 + i * 42;
      c.fillStyle = '#122236'; c.fillRect(14, y - 28, 484, 34);
      c.fillStyle = col; c.font = 'bold 26px monospace';
      c.fillText(pos, 26, y - 2);
      c.fillStyle = '#f0f6fc'; c.fillText(team, 86, y - 2);
      c.fillStyle = '#ffe082'; c.fillText(time, 354, y - 2);
    });
    return true;
  }
  if (label === 'SPONSOR BAND') {
    c.fillStyle = '#101a2a'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#f52339'; c.fillRect(0, 0, 170, 256);
    c.fillStyle = '#0d223b'; c.fillRect(170, 0, 172, 256);
    c.fillStyle = '#182c26'; c.fillRect(342, 0, 170, 256);
    c.fillStyle = '#ffffff'; c.textAlign = 'center';
    c.font = 'italic 900 44px Arial';
    c.fillText('KORU', 85, 134, 152);
    c.fillStyle = '#00e8ff'; c.fillText('ZANVO', 256, 134, 154);
    c.fillStyle = '#baff19'; c.fillText('NAMI', 427, 134, 152);
    c.fillStyle = '#eef4fa'; c.font = 'bold 18px monospace';
    c.fillText('TYRES', 85, 176); c.fillText('OPTICS', 256, 176); c.fillText('POWER', 427, 176);
    c.textAlign = 'start';
    return true;
  }
  return false;
}

function drawShopInteriorTile(c: Pen, label: string): boolean {
  if (label === 'SHOP_CAFE' || label === 'SHOP_RAMEN' || label === 'SHOP_PARTS' || label === 'SHOP_BAKERY') {
    const isParts = label === 'SHOP_PARTS';
    const isRamen = label === 'SHOP_RAMEN';
    const grad = c.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, isParts ? '#1e354a' : '#4a321e');
    grad.addColorStop(0.45, isParts ? '#162638' : '#352519');
    grad.addColorStop(1, '#121924');
    c.fillStyle = grad;
    c.fillRect(0, 0, 512, 256);

    // Warm recessed ceiling cove & hanging pendant fixtures
    c.fillStyle = isParts ? '#a8ecff' : '#ffd88a';
    c.fillRect(0, 0, 512, 28);
    for (let i = 0; i < 4; i++) {
      const px = 64 + i * 128;
      c.fillStyle = '#1b2430'; c.fillRect(px - 2, 24, 4, 28);
      c.fillStyle = isRamen ? '#ff6842' : isParts ? '#62e8ff' : '#ffe29a';
      c.beginPath(); c.arc(px, 60, isRamen ? 18 : 14, 0, Math.PI * 2); c.fill();
    }

    if (isRamen) {
      // Japanese noren fabric panels across top + counter + bowls
      for (let i = 0; i < 6; i++) {
        c.fillStyle = i % 2 === 0 ? '#a82626' : '#8a1e24';
        c.fillRect(14 + i * 82, 22, 72, 68);
        c.fillStyle = '#fff2d2';
        c.fillRect(36 + i * 82, 42, 28, 28);
      }
      c.fillStyle = '#9a6840'; c.fillRect(0, 174, 512, 22);
      c.fillStyle = '#252020'; c.fillRect(0, 196, 512, 60);
      for (let i = 0; i < 5; i++) {
        c.fillStyle = '#e8dcc8';
        c.fillRect(42 + i * 96, 154, 44, 20);
        c.fillStyle = '#d48844';
        c.fillRect(48 + i * 96, 206, 32, 42);
      }
    } else if (isParts) {
      // Illuminated alloy wheels, suspension coilovers & neon parts shelves
      for (const sy of [118, 178]) {
        c.fillStyle = '#486078'; c.fillRect(16, sy, 480, 8);
      }
      for (let i = 0; i < 5; i++) {
        const wx = 58 + i * 98;
        c.strokeStyle = '#d8e6f2'; c.lineWidth = 8;
        c.beginPath(); c.arc(wx, 94, 22, 0, Math.PI * 2); c.stroke();
        c.fillStyle = i % 2 ? '#00e8ff' : '#ff9a28';
        c.fillRect(wx - 22, 146, 44, 30);
      }
      c.fillStyle = '#182433'; c.fillRect(0, 212, 512, 44);
    } else if (label === 'SHOP_BAKERY') {
      // Warm bakery pastry display case + golden loaves + stacked shelves
      for (const sy of [112, 162, 212]) {
        c.fillStyle = '#c89b62'; c.fillRect(16, sy, 480, 9);
        for (let j = 0; j < 8; j++) {
          c.fillStyle = (j + sy) % 2 ? '#eab054' : '#d28436';
          c.beginPath(); c.arc(46 + j * 58, sy - 12, 15, Math.PI, 0); c.fill();
        }
      }
    } else {
      // Coastal espresso bar: counter, espresso machine, wooden menu board, cafe stools
      c.fillStyle = '#1b2632'; c.fillRect(156, 74, 200, 62);
      c.fillStyle = '#f2e8d4'; c.font = 'bold 20px monospace';
      c.fillText('ESPRESSO  LATTE', 170, 100);
      c.fillStyle = '#ffb85c'; c.fillText('POUR OVER  COLD', 170, 124);
      c.fillStyle = '#a47044'; c.fillRect(0, 168, 512, 22);
      c.fillStyle = '#d0dae4'; c.fillRect(44, 124, 72, 44);
      c.fillStyle = '#384654'; c.fillRect(0, 190, 512, 66);
      for (let i = 0; i < 4; i++) {
        c.fillStyle = '#c48f5a'; c.fillRect(82 + i * 108, 198, 40, 14);
        c.fillStyle = '#1c242e'; c.fillRect(98 + i * 108, 212, 8, 40);
      }
    }
    // Crisp dark architectural window mullion overlay
    c.fillStyle = '#1a222c';
    for (const mx of [0, 168, 340, 504]) c.fillRect(mx, 0, 8, 256);
    c.fillRect(0, 0, 512, 8);
    c.fillRect(0, 246, 512, 10);
    return true;
  }

  if (label === 'SHUTTER_WORK') {
    c.fillStyle = '#5c6978'; c.fillRect(0, 0, 512, 256);
    for (let y = 0; y < 256; y += 16) {
      c.fillStyle = y % 32 === 0 ? '#728090' : '#4f5c6a';
      c.fillRect(0, y, 512, 11);
      c.fillStyle = '#38424d';
      c.fillRect(0, y + 11, 512, 5);
    }
    // Yellow/black industrial bottom hazard stripe
    for (let x = -32; x < 544; x += 48) {
      c.fillStyle = '#eab22c';
      c.beginPath(); c.moveTo(x, 256); c.lineTo(x + 22, 224); c.lineTo(x + 44, 224); c.lineTo(x + 22, 256); c.fill();
    }
    c.fillStyle = '#1e2833'; c.fillRect(112, 74, 288, 92);
    c.strokeStyle = '#ff9a28'; c.lineWidth = 4; c.strokeRect(116, 78, 280, 84);
    c.fillStyle = '#eef4fa'; c.textAlign = 'center';
    c.font = '900 44px monospace'; c.fillText('TOUGE WORKS', 256, 126, 260);
    c.fillStyle = '#ffb85c'; c.font = 'bold 20px monospace'; c.fillText('SERVICE BAY  //  OPEN', 256, 154, 260);
    c.textAlign = 'start';
    return true;
  }

  if (label === 'WORKSHOP_INT') {
    c.fillStyle = '#1c2430'; c.fillRect(0, 0, 512, 256);
    // Warm shop fluorescent strips across ceiling
    c.fillStyle = '#ffe9be'; c.fillRect(44, 14, 176, 16); c.fillRect(292, 14, 176, 16);
    // Two-post hydraulic lift pillars + arms
    c.fillStyle = '#d93636'; c.fillRect(96, 48, 22, 204); c.fillRect(394, 48, 22, 204);
    c.fillStyle = '#323f4d'; c.fillRect(96, 44, 320, 12);
    // Rear workbench, red tool chest & spare wheel rack
    c.fillStyle = '#b82c2c'; c.fillRect(148, 164, 122, 86);
    c.fillStyle = '#dbe4ee'; c.fillRect(156, 178, 106, 6); c.fillRect(156, 198, 106, 6); c.fillRect(156, 218, 106, 6);
    c.fillStyle = '#2d3948'; c.fillRect(284, 120, 96, 130);
    for (let i = 0; i < 3; i++) {
      c.strokeStyle = '#c8d4e0'; c.lineWidth = 6;
      c.beginPath(); c.arc(332, 148 + i * 36, 14, 0, Math.PI * 2); c.stroke();
    }
    // Framed circuit blueprint poster on rear wall
    c.fillStyle = '#0d2238'; c.fillRect(152, 74, 114, 64);
    c.strokeStyle = '#00e8ff'; c.lineWidth = 3;
    c.strokeRect(156, 78, 106, 56);
    c.beginPath(); c.moveTo(170, 116); c.bezierCurveTo(196, 86, 226, 126, 250, 96); c.stroke();
    return true;
  }

  if (label === 'VENDING') {
    c.fillStyle = '#e8eff6'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#16283e'; c.fillRect(20, 16, 472, 138);
    // Lit rows of colorful Japanese drink cans
    const cans = ['#ff4252', '#00c8ff', '#42d878', '#ffb830', '#f4f8ff', '#5c94ff'];
    for (let r = 0; r < 3; r++) {
      const ry = 28 + r * 42;
      c.fillStyle = '#d4e8f8'; c.fillRect(28, ry + 28, 456, 6);
      for (let i = 0; i < 11; i++) {
        c.fillStyle = cans[(i + r * 2) % cans.length];
        c.fillRect(36 + i * 40, ry, 24, 26);
      }
    }
    c.fillStyle = '#253548'; c.fillRect(24, 174, 310, 62);
    c.fillStyle = '#00d4ff'; c.fillRect(354, 174, 134, 28);
    c.fillStyle = '#ff4252'; c.fillRect(354, 210, 134, 26);
    return true;
  }

  return false;
}

function drawSignageTile(c: Pen, label: string): boolean {
  const fascia = (bg: string, border: string, title: string, sub: string, accent: string) => {
    c.fillStyle = bg; c.fillRect(0, 0, 512, 256);
    c.strokeStyle = border; c.lineWidth = 8; c.strokeRect(10, 10, 492, 236);
    c.fillStyle = accent; c.fillRect(26, 36, 16, 184);
    c.fillStyle = '#f5f9ff'; c.font = '900 62px Arial';
    c.fillText(title, 62, 126, 424);
    c.fillStyle = border; c.font = 'bold 28px monospace';
    c.fillText(sub, 64, 192, 422);
  };

  if (label === 'SIGN_TOUGE') { fascia('#181312', '#ffb852', 'TOUGE COFFEE', 'COASTAL ROASTERS  //  OPEN', '#d97834'); return true; }
  if (label === 'SIGN_RAMEN') { fascia('#200f12', '#ff5442', 'KUROGANE RAMEN', 'SHIO & TONKOTSU  //  NOODLE BAR', '#ffb838'); return true; }
  if (label === 'SIGN_AUTO') { fascia('#0d1a2a', '#00e8ff', 'RIDGE WORKS', 'TOUGE TUNING  //  ALIGNMENT', '#ff9a28'); return true; }
  if (label === 'SIGN_MART') { fascia('#0e221e', '#38eb9a', 'SHIO BAY MART', '24H GROCERY  //  DRINKS & BAKERY', '#ffd052'); return true; }

  if (label === 'BLADE_CAFE' || label === 'BLADE_AUTO' || label === 'BLADE_RAMEN') {
    const cfg = label === 'BLADE_CAFE'
      ? { bg: '#161110', rim: '#ffb84c', word: 'CAFE', tag: 'BAY' }
      : label === 'BLADE_AUTO'
        ? { bg: '#0b1828', rim: '#00e8ff', word: 'AUTO', tag: 'GT' }
        : { bg: '#220e12', rim: '#ff4e42', word: 'NOODLE', tag: 'HOT' };
    c.fillStyle = cfg.bg; c.fillRect(0, 0, 512, 256);
    c.strokeStyle = cfg.rim; c.lineWidth = 10; c.strokeRect(10, 10, 492, 236);
    c.fillStyle = cfg.rim; c.fillRect(24, 24, 118, 208);
    c.fillStyle = cfg.bg; c.textAlign = 'center'; c.font = '900 48px monospace';
    c.fillText(cfg.tag, 83, 144, 104);
    c.fillStyle = '#ffffff'; c.font = '900 84px Arial';
    c.fillText(cfg.word, 326, 152, 320);
    c.textAlign = 'start';
    return true;
  }

  if (label === 'HOTEL_KURO') {
    c.fillStyle = '#0e1928'; c.fillRect(0, 0, 512, 256);
    c.strokeStyle = '#e0b870'; c.lineWidth = 5; c.strokeRect(14, 14, 484, 228);
    c.strokeStyle = 'rgba(224,184,112,0.45)'; c.lineWidth = 2; c.strokeRect(24, 24, 464, 208);
    c.fillStyle = '#f6ecd8'; c.textAlign = 'center';
    c.font = '700 54px Georgia, serif'; c.fillText('HOTEL KUROGANE', 256, 124, 444);
    c.fillStyle = '#e0b870'; c.font = 'bold 22px Arial';
    c.fillText('BAYSIDE SUITES  &  SPA', 256, 184, 420);
    c.textAlign = 'start';
    return true;
  }
  if (label === 'HOTEL_CAPE') {
    c.fillStyle = '#182430'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#d4a662'; c.fillRect(18, 22, 476, 6); c.fillRect(18, 228, 476, 6);
    c.fillStyle = '#ffffff'; c.textAlign = 'center';
    c.font = '700 58px Georgia, serif'; c.fillText('CAPE TERRACE', 256, 128, 452);
    c.fillStyle = '#92dce8'; c.font = 'bold 22px Arial';
    c.fillText('OCEANFRONT RESIDENCES', 256, 186, 420);
    c.textAlign = 'start';
    return true;
  }
  if (label === 'CAFE_SEAWALL') {
    fascia('#201712', '#f2b862', 'SEAWALL BISTRO', 'ESPRESSO  //  COASTAL TERRACE', '#c46c3c');
    return true;
  }
  if (label === 'CAFE_SUNSET') {
    fascia('#102630', '#58e2ec', 'SUNSET LOUNGE', 'GELATO  //  WATERFRONT BAR', '#f2a848');
    return true;
  }
  if (label === 'LOBBY_INT') {
    const grad = c.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#6e4e2c'); grad.addColorStop(0.45, '#463322'); grad.addColorStop(1, '#1d222c');
    c.fillStyle = grad; c.fillRect(0, 0, 512, 256);
    // Warm architectural wood-slat feature wall + backlit golden soffit cove
    c.fillStyle = '#ffd994'; c.fillRect(16, 10, 480, 14);
    for (let sx = 28; sx < 484; sx += 26) {
      c.fillStyle = sx % 52 === 0 ? 'rgba(220,175,115,0.22)' : 'rgba(20,14,10,0.22)';
      c.fillRect(sx, 28, 12, 138);
    }
    // Soft radial chandelier glows instead of flat hard dots
    for (let i = 0; i < 3; i++) {
      const lx = 104 + i * 152;
      const rg = c.createRadialGradient(lx, 74, 4, lx, 74, 42);
      rg.addColorStop(0, 'rgba(255,244,208,0.95)');
      rg.addColorStop(0.35, 'rgba(255,208,128,0.45)');
      rg.addColorStop(1, 'rgba(255,180,90,0)');
      c.fillStyle = rg; c.fillRect(lx - 42, 32, 84, 84);
      c.fillStyle = '#302822'; c.fillRect(lx - 2, 20, 4, 46);
    }
    // Travertine reception desk, brass trim, warm lobby floor & silhouetted lounge planters
    c.fillStyle = '#d8cbb4'; c.fillRect(142, 180, 228, 64);
    c.fillStyle = '#c89d58'; c.fillRect(142, 174, 228, 8);
    c.fillStyle = '#243c36'; c.fillRect(36, 146, 54, 96); c.fillRect(422, 146, 54, 96);
    c.fillStyle = '#8a6842'; c.fillRect(32, 206, 62, 38); c.fillRect(418, 206, 62, 38);
    // Crisp dark architectural window mullions & transom bar
    c.fillStyle = '#18222e';
    for (const mx of [0, 168, 340, 504]) c.fillRect(mx, 0, 8, 256);
    c.fillRect(0, 0, 512, 8); c.fillRect(0, 56, 512, 6); c.fillRect(0, 246, 512, 10);
    return true;
  }
  if (label === 'MARINA_CLUB') {
    c.fillStyle = '#0f2438'; c.fillRect(0, 0, 512, 256);
    c.strokeStyle = '#52e4f8'; c.lineWidth = 6; c.strokeRect(12, 12, 488, 232);
    c.fillStyle = '#f4f8fc'; c.textAlign = 'center';
    c.font = '900 50px Arial'; c.fillText('KUROGANE MARINA', 256, 120, 456);
    c.fillStyle = '#f0c472'; c.font = 'bold 26px monospace';
    c.fillText('STRAIT YACHT CLUB  //  SLIPS 01-05', 256, 184, 452);
    c.textAlign = 'start';
    return true;
  }
  if (label === 'OVERLOOK_PA') {
    c.fillStyle = '#12261e'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#f4f8f4'; c.fillRect(14, 14, 484, 10); c.fillRect(14, 232, 484, 10);
    c.fillStyle = '#ffffff'; c.textAlign = 'center';
    c.font = '900 54px Arial'; c.fillText('TOUGE OVERLOOK PA', 256, 118, 464);
    c.fillStyle = '#ffd264'; c.font = 'bold 28px monospace';
    c.fillText('ELEV 140M  //  CAFE  &  BAY VIEW', 256, 188, 464);
    c.textAlign = 'start';
    return true;
  }
  if (label === 'HAIRPIN_S4') {
    // Shown on a 13.2 x 2.06 m board (6.4:1), so draw in board proportions and squeeze into the 2:1 tile.
    c.save();
    c.scale(0.3125, 1);
    c.fillStyle = '#0b1017'; c.fillRect(0, 0, 1640, 256);
    c.strokeStyle = '#ff9a28'; c.lineWidth = 12; c.strokeRect(14, 14, 1610, 228);
    c.lineWidth = 38;
    for (let i = 0; i < 3; i++) {
      const x = 74 + i * 112;
      c.beginPath(); c.moveTo(x + 76, 54); c.lineTo(x, 128); c.lineTo(x + 76, 202); c.stroke();
    }
    c.fillStyle = '#ffffff'; c.font = '900 124px Arial';
    c.fillText('HAIRPIN AHEAD', 470, 146, 1110);
    c.fillStyle = '#ffb454'; c.font = 'bold 58px Arial';
    c.fillText('S4 SWITCHBACK', 476, 214, 700);
    c.restore();
    return true;
  }
  if (label === 'RIDGE_STN') {
    c.fillStyle = '#091c2c'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#00e8ff'; c.fillRect(0, 0, 512, 48);
    c.fillStyle = '#081826'; c.font = '900 30px monospace';
    c.fillText('KUROGANE RIDGE INTERCHANGE', 22, 34, 468);
    c.fillStyle = '#a8ffeb'; c.font = 'bold 34px monospace';
    c.fillText('P1  BAYSIDE EXP    14:02', 24, 118, 464);
    c.fillStyle = '#ffe077';
    c.fillText('P2  HARBOUR LINE   14:08', 24, 186, 464);
    c.fillStyle = '#24526e'; c.fillRect(24, 214, 464, 18);
    c.fillStyle = '#00e8ff'; c.fillRect(24, 214, 286, 18);
    return true;
  }
  return false;
}

function drawKuroganeTile(c: Pen, label: string): void {
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, 512, 256);
  if (!label) return;
  if (drawPaddockTile(c, label)) return;
  if (drawShopInteriorTile(c, label)) return;
  if (drawSignageTile(c, label)) return;
}

interface CachedAtlas {
  map: THREE.CanvasTexture;
  users: number;
}
const atlasCache = new Map<string, CachedAtlas>();

/** Atlas rows for a tile list. `Harbour` writes V for 8 rows; beyond that the caller rescales V by `8 / rows`. */
export function kuroganeAtlasRows(tileCount: number): number {
  return Math.max(8, Math.ceil(tileCount / 4));
}

/**
 * Builds or shares a reference-counted 2048 px wide, 4-column CanvasTexture (256 px per row).
 * Returns `null` in headless Node environments so tests stay DOM-free.
 */
export function acquireKuroganeAtlas(tiles: readonly string[]): { map: THREE.CanvasTexture; release: () => void } | null {
  if (typeof document === 'undefined') return null;
  if (tiles.length > 36) {
    throw new Error(`Kurogane art atlas exceeded 36 tiles (${tiles.length})`);
  }
  const key = tiles.join('\u0001');
  const existing = atlasCache.get(key);
  if (existing) {
    existing.users++;
    return { map: existing.map, release: makeRelease(key) };
  }

  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = kuroganeAtlasRows(tiles.length) * 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  tiles.forEach((label, i) => {
    ctx.setTransform(1, 0, 0, 1, (i % 4) * 512, Math.floor(i / 4) * 256);
    drawKuroganeTile(ctx, label);
  });

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  atlasCache.set(key, { map, users: 1 });
  return { map, release: makeRelease(key) };
}

function makeRelease(key: string): () => void {
  let done = false;
  return () => {
    if (done) return;
    done = true;
    const entry = atlasCache.get(key);
    if (!entry) return;
    if (--entry.users > 0) return;
    entry.map.dispose();
    atlasCache.delete(key);
  };
}
