// Artwork for a 504 × 56 visible cell of the meet sign atlas. The symbols and
// display lettering are drawn at build time, including on machines without web fonts.
import type { CrewDefinition } from '../car/crews';

export type MeetMark = CrewDefinition['id'] | 'garage';

const pixels: Record<string, number[]> = {
  P: [30,17,17,30,16,16,16], I: [31,4,4,4,4,4,31], X: [17,17,10,4,10,17,17],
  E: [31,16,16,30,16,16,31], L: [16,16,16,16,16,16,31], R: [30,17,17,30,20,18,17],
  O: [14,17,17,17,17,17,14], T: [31,4,4,4,4,4,4],
};

export function paintMeetMark(c: CanvasRenderingContext2D, id: MeetMark) {
  const fill = (color: string, x: number, y: number, w: number, h: number) => {
    c.fillStyle = color;
    c.fillRect(x,y,w,h);
  };
  const polygon = (color: string, ...points: number[]) => {
    c.beginPath();
    c.moveTo(points[0],points[1]);
    for (let i=2;i<points.length;i+=2) c.lineTo(points[i],points[i+1]);
    c.closePath();
    c.fillStyle=color;
    c.fill();
  };
  const type = (word:string, font:string, color:string, x:number, y:number, width:number) => {
    c.save();
    c.font=font;
    c.fillStyle=color;
    c.textBaseline='middle';
    c.textAlign='center';
    c.translate(x,y);
    c.scale(width / Math.max(1,c.measureText(word).width),1);
    c.fillText(word,0,0);
    c.restore();
  };
  const ivory='#fff1cf';
  switch (id) {
    case 'apex': {
      fill('#e9fbff',0,0,512,64);
      polygon('#072334',14,52,52,10,70,10,97,52,74,52,58,27,37,52);
      polygon('#00cddd',47,52,59,38,69,52);
      // Stretched technical capitals with a split crossbar and slash number.
      c.save();
      c.transform(1,0,-.22,1,9,0);
      type('APEX','900 52px sans-serif','#0b2438',213,34,203);
      fill('#e9fbff',111,33,205,3);
      for (const x of [342,362]) fill('#00acc5',x,11,11,42);
      type('01','bold 52px monospace','#0b2438',435,34,90);
      c.restore();
      break;
    }
    case 'redshift': {
      fill('#b11920',0,0,512,64);
      for (let i=0;i<3;i++) {
        const y=14+i*13;
        polygon('#ffac45',10,y,94-i*14,y,83-i*14,y+7,10,y+7);
      }
      // A connected, pinstriped shop signature with a long trailing swash.
      c.save();
      c.translate(85,3);
      c.scale(1.93,1);
      c.transform(1,0,-.23,1,9,0);
      c.lineJoin='round';
      c.lineCap='round';
      const script = () => {
        c.beginPath();
        c.moveTo(5,17); c.bezierCurveTo(13,-1,55,5,34,21);
        c.lineTo(15,26); c.lineTo(40,44);
        c.moveTo(19,11); c.lineTo(10,43);
        c.moveTo(36,35); c.bezierCurveTo(66,30,51,15,42,26);
        c.bezierCurveTo(29,46,55,47,64,29);
        c.bezierCurveTo(76,11,82,30,67,40);
        c.bezierCurveTo(52,48,57,23,76,25);
        c.lineTo(83,6); c.lineTo(74,39); c.quadraticCurveTo(78,44,89,30);
        c.lineTo(99,22); c.bezierCurveTo(86,29,112,43,86,42);
        c.moveTo(106,42); c.lineTo(116,6); c.lineTo(108,34);
        c.bezierCurveTo(128,10,129,24,121,38); c.quadraticCurveTo(121,48,136,25);
        c.quadraticCurveTo(126,56,149,32);
        c.moveTo(139,14); c.lineTo(138,16);
        c.moveTo(144,53); c.bezierCurveTo(147,37,151,3,163,7);
        c.quadraticCurveTo(172,11,149,29); c.lineTo(182,25);
        c.moveTo(179,13); c.quadraticCurveTo(158,59,192,33);
        c.moveTo(33,52); c.quadraticCurveTo(80,45,133,51);
        c.stroke();
      };
      c.strokeStyle='#600e19'; c.lineWidth=7; script();
      c.strokeStyle=ivory; c.lineWidth=4.2; script();
      c.restore();
      break;
    }
    case 'pixel': {
      fill('#211045',0,0,512,64);
      let x=25;
      for (const letter of 'PIXEL RIOT') {
        if (letter===' ') { x+=28; continue; }
        const color=x<270?'#fff4ff':'#cdff42';
        pixels[letter].forEach((row,j)=>{
          for (let k=0;k<5;k++) if (row & (16>>k)) {
            fill('#ec1eaa',x+k*8+4,14+j*6,8,6);
            fill(color,x+k*8,10+j*6,8,6);
          }
        });
        x+=49;
      }
      break;
    }
    case 'kurogane': {
      fill('#221910',0,0,512,64);
      polygon('#ffc14b',14,51,49,10,62,26,79,15,108,51);
      polygon('#221910',33,51,51,28,61,40,76,30,91,51);
      type('KUROGANE','bold 43px Georgia, serif',ivory,281,34,317);
      fill('#bd3320',453,10,42,44);
      type('峠','bold 32px serif',ivory,474,34,33);
      break;
    }
    case 'wangan': {
      fill('#071733',0,0,512,64);
      for (let i=0;i<3;i++) {
        const y=10+i*13;
        polygon('#77ccff',12,y+14,53,y,113,y+3,55,y+5);
      }
      type('W A N G A N','400 36px sans-serif','#e5f9ff',263,34,288);
      type('// X','italic bold 42px sans-serif','#60cbff',456,34,78);
      break;
    }
    case 'voltage': {
      fill('#a7e94b',0,0,512,64);
      polygon('#0a281f',47,8,90,8,60,26,84,26,30,57,44,36,20,36);
      type('VOLT','900 54px monospace','#0a281f',223,34,213);
      fill('#0a281f',344,4,165,56);
      type('//09','bold 46px monospace','#a7e94b',425,34,132);
      fill('#a7e94b',110,30,222,3);
      break;
    }
    case 'garage': {
      const bg='#14272d';
      fill(bg,0,0,512,64);
      for (const y of [9,52]) fill('#be8850',18,y,476,2);
      for (const x of [38,474]) {
        polygon('#ffd588',x-20,32,x-4,28,x,15,x+4,28,x+20,32,x+4,36,x,49,x-4,36);
      }
      type('MIDNIGHT','bold 39px Georgia, serif',ivory,167,34,198);
      type('G A R A G E','bold 29px sans-serif','#ffc16e',362,34,163);
      break;
    }
  }
}
