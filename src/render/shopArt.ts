import { BUSINESSES, type Business } from './districts';

type Pen = CanvasRenderingContext2D;
type Shop = typeof BUSINESSES[number];
const cream = '#eef4fa';
const navy = '#101826';
const signNeon: Record<Shop['word'], string> = {
  CAFE: '#00e8ff',
  MART: '#32ff96',
  NOODLES: '#ff385c',
  BAKERY: '#ffb830',
  BLOOMS: '#ff36a8',
  BOOKS: '#5cb8ff',
  PHARMACY: '#2ef2a2',
  TECH: '#00d8ff',
  GAMES: '#b85cff',
  WEAR: '#ff4d8d',
  BIKES: '#ff7a29',
  WASH: '#38d6ff',
};
const darkBackings = ['#09111f', '#0d1729', '#121528'] as const;

function disc(g: Pen, x: number, y: number, r: number) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI*2);
  g.fill();
}

// Icons occupy a 40-unit square.
function icon(g: Pen, shape: Shop['icon'], ink: string, paper: string) {
  g.save();
  g.fillStyle = g.strokeStyle = ink;
  g.lineWidth = 3;
  const box = (x: number, y: number, w: number, h: number) => g.fillRect(x, y, w, h);
  const path = (d: string) => g.fill(new Path2D(d));
  switch (shape) {
    case 'cup':
      g.strokeRect(24, 14, 10, 9);
      path('M4 12H28V21Q16 40 4 21Z');
      box(3, 32, 30, 3);
      for (const x of [11, 19]) box(x, 3, 3, 6);
      break;
    case 'bag':
      g.strokeRect(14, 5, 12, 14);
      box(5, 12, 30, 24);
      g.fillStyle = paper;
      box(9, 21, 22, 5);
      break;
    case 'bowl':
      path('M2 16H38Q20 49 2 16M9 10L37 1V4L9 13M9 14L37 8V11Z');
      box(13, 32, 14, 3);
      break;
    case 'loaf':
      for (const x of [11, 20, 29]) disc(g, x, 19, 10);
      box(5, 20, 30, 11);
      g.fillStyle = paper;
      path('M13 10H16L13 21H10ZM23 10H26L23 21H20Z');
      break;
    case 'flower':
      for (let i = 0; i < 6; i++) disc(g, 20+11*Math.cos(i*Math.PI/3), 20+11*Math.sin(i*Math.PI/3), 8);
      g.fillStyle = paper;
      disc(g, 20, 20, 6);
      break;
    case 'book': path('M2 6L18 10V35L2 31ZM38 6L22 10V35L38 31Z'); break;
    case 'cross': box(14, 2, 12, 36); box(2, 14, 36, 12); break;
    case 'plug':
      for (const x of [12, 24]) box(x, 2, 4, 12);
      path('M7 13H33V20Q20 40 7 20Z');
      box(18, 26, 4, 12);
      break;
    case 'pad':
      path('M6 10H34Q46 46 29 28L25 24H15L11 28Q-6 46 6 10');
      g.fillStyle = paper;
      box(8, 17, 10, 3); box(11, 14, 3, 9);
      disc(g, 26, 20, 2); disc(g, 31, 16, 2);
      break;
    case 'shirt': path('M3 11L13 4Q20 13 27 4L37 11V19L30 17V36H10V17L3 19Z'); break;
    case 'bike':
      for (const x of [9, 31]) {
        g.beginPath(); g.arc(x, 25, 7, 0, 7); g.stroke();
      }
      g.stroke(new Path2D('M9 25L15 14H26L19 25H9M19 25L13 9H9M31 25L24 7H30'));
      break;
    case 'washer':
      box(5, 2, 30, 36);
      g.fillStyle = paper;
      disc(g, 20, 23, 11); box(9, 5, 10, 3);
      g.fillStyle = ink;
      disc(g, 20, 23, 7);
  }
  g.restore();
}

// 8 columns of 256 × 128. Left 216 × 48 for the fascia, right 40 × 128 for the blade.
export function paintSigns(shops: Business[]) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 2048;
  const g = canvas.getContext('2d')!;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const { type, name, slot } of shops) {
    const shop = BUSINESSES[type];
    const neon = signNeon[shop.word];
    const backing = darkBackings[(slot + type) % darkBackings.length];
    g.save();
    g.translate(slot%8*256, Math.floor(slot/8)*128);
    g.fillStyle = backing;
    g.fillRect(0, 0, 256, 128);

    // Subtle dark-navy header stripe or neon base band per shop layout, framed by crisp neon border tubes.
    if (shop.layout === 'band') {
      g.fillStyle = neon;
      g.fillRect(4, 39, 208, 5);
    } else if (shop.layout === 'solid') {
      g.fillStyle = 'rgba(255, 255, 255, 0.08)';
      g.fillRect(6, 5, 204, 36);
      g.fillStyle = neon;
      g.fillRect(6, 5, 6, 36);
    }
    g.strokeStyle = neon;
    g.lineWidth = 2.5;
    g.strokeRect(4.5, 3.5, 207, 41);
    g.strokeStyle = 'rgba(238, 244, 250, 0.45)';
    g.lineWidth = 1;
    g.strokeRect(7.5, 6.5, 201, 35);

    g.translate(6, 4);
    icon(g, shop.icon, neon, backing);
    g.translate(-6, -4);
    g.fillStyle = '#f2f8ff';
    g.font = 'italic 900 26px sans-serif';
    g.fillText(name + ' ' + shop.word, 129, shop.layout === 'band' ? 22 : 25, 152);

    // Vertical neon-bordered blade sign on the right 40 × 128 strip.
    g.translate(216, 0);
    g.fillStyle = backing;
    g.fillRect(0, 0, 40, 128);
    g.strokeStyle = neon;
    g.lineWidth = 2.5;
    g.strokeRect(3.5, 3.5, 33, 121);
    g.fillStyle = neon;
    g.fillRect(5, 42, 30, 3);
    icon(g, shop.icon, neon, backing);
    g.fillStyle = '#f2f8ff';
    g.font = '900 19px sans-serif';
    for (let i = 0; i < name.length; i++) g.fillText(name[i], 20, 48 + (i+0.5)*76/name.length);
    g.restore();
  }
  return canvas;
}

// Twelve 170 × 128 displays packed into the original shopfront tile.
export function paintDisplays(g: Pen) {
  BUSINESSES.forEach(({ display }, i) => {
    g.save();
    g.translate(i%3*170, Math.floor(i/3)*128);
    const box = (x: number, y: number, w: number, h: number, c: string) => {
      g.fillStyle = c;
      g.fillRect(x, y, w, h);
    };
    const colors = ['#ff9e38', '#ff3b6b', '#2ce8e0', '#eef4fa'];
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#3a2b1c');
    grad.addColorStop(0.32, '#2b241d');
    grad.addColorStop(1, '#161f2b');
    g.fillStyle = grad;
    g.fillRect(0, 0, 170, 128);
    box(0, 0, 170, 26, '#ffd482');
    box(0, 26, 170, 6, '#ff9f40');
    box(0, 31, 170, 5, navy);
    box(0, 110, 170, 18, navy);
    for (let j = 0; j < 4; j++) {
      const x = 5 + j*40;
      switch (display) {
        case 'tables': case 'counter':
          box(x+16, 36, 2, 13, navy);
          box(x+9, 48, 17, 6, '#ffd482');
          box(x, 75, 36, 6, '#c8d2de'); box(x+15, 80, 6, 30, navy);
          box(x+8, 63, 12, 12, colors[j]);
          box(x, 91, 12, 19, colors[j]);
          if (display === 'counter') box(x, 36, 39, 20, '#ff483b');
          break;
        case 'flowers':
          box(x+6, 81, 29, 29, '#c8d2de');
          box(x+9, 57, 24, 24, '#258a56');
          for (let k = 0; k < 3; k++) {
            g.fillStyle = colors[j]; disc(g, x+10+k*10, 59-13*(k%2), 9);
          }
          break;
        case 'racks': case 'bikes': case 'washers':
          box(x, 49, 40, 4, '#c8d2de');
          g.save();
          g.translate(x, display === 'washers' ? 70 : 51);
          icon(g, display === 'racks' ? 'shirt' : display === 'bikes' ? 'bike' : 'washer',
            display === 'washers' ? cream : colors[j], navy);
          g.restore();
          break;
        case 'games': case 'screens':
          box(x, 46, 38, display === 'games' ? 64 : 33, navy);
          box(x+4, 50, 30, 22, colors[j]);
          box(x+8, 80, 22, 6, colors[j]);
          break;
        default:
          for (const y of [59, 84, 109]) {
            box(x, y, 40, 4, '#b8c4d2');
            if (display === 'bread') {
              for (const dx of [10, 29]) {
                g.fillStyle = (j+y)%2 ? '#f9aa45' : '#d58632';
                disc(g, x+dx, y-9, 9);
                box(x+dx-4, y-14, 2, 6, '#ffe4b5');
                box(x+dx+1, y-14, 2, 6, '#ffe4b5');
              }
            } else for (let k = 0; k < 4; k++) {
              const h = display === 'books' ? 21-k%3*3 : 12+k*2;
              box(x+k*10, y-h, display === 'books' ? 9 : 7, h,
                display === 'medicine' ? (k%2 ? '#eef4fa' : '#32e8a0') : colors[(j+k+y)%4]);
            }
          }
      }
    }
    for (const x of [0, 55, 111, 166]) box(x, 0, 4, 128, '#1e2736');
    g.restore();
  });
}
