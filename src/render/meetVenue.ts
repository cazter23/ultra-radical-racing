import { seeded } from './city';
import { distantCar } from './meetLineup';
import { amber, ice, ink, red, silver, steel, warm, type Frame, type Kit } from './meetKit';

const roadZ=(x:number)=>-29+.003*x*x;
function expressway(kit:Kit) {
  const {box,tube,rod,label}=kit.frame();
  for(let x=-60;x<=60;x+=6) {
    const angle=-Math.atan(.006*x);
    const f=kit.frame(kit.root,x,0,roadZ(x),angle);
    f.box(0,8.68,0,6.52,.62,9.4,0x777f88);
    for(const z of [-3.7,-1.5,1.5,3.7]) {
      f.box(0,7.93,z,6.46,.93,.27,0x42566a);
      f.box(0,7.5,z,6.5,.12,.76,steel);
    }
    f.box(0,9.24,4.68,6.46,.54,.25,steel);
    f.box(0,9.54,4.68,6.46,.08,.38,silver);
    f.box(0,8.52,4.75,6.46,.095,.07,amber,1.22);
    f.box(0,8.78,4.75,.07,1.25,.06,ink);
    f.rod([-3.24,8,4.55],[3.24,8,4.55],.2,steel);
    if(!kit.low) {
      // Diagonal bracing in the outer girder and drainage scuppers at deck joints.
      for(const s of [-1,1]) f.rod([0,7.52,4],[s*2.94,8.36,4],.115,silver,0,true);
      f.box(0,8.29,4.6,.38,.28,.44,steel);
      f.tube(0,8.02,4.6,.21,.44,.21,steel);
    }
    if(x%18===0) {
      f.box(0,3.64,0,2.26,7.28,2.42,0x848482);
      f.box(0,7,0,2.5,.87,9,steel);
      for(const s of [-1,1]) f.rod([0,4.65,0],[0,7,3.57*s],.8,steel,0,true);
      f.tube(1.25,3.6,1.1,.23,7.2,.23,steel);
      f.tube(0,11.56,4.48,.119,4.46,.119,steel);
      f.rod([0,13.78,4.48],[0,14.1,3.01],.114,silver);
      f.box(0,14.1,2.99,.49,.17,1.12,amber,4);
    }
    if(Math.abs(x)>20) for(let j=0;j<3;j++){
      f.box(j*2-2,10.53,4.59,1.94,2,.1,0x344756);
      f.box(j*2-3,10.53,4.6,.092,2.14,.19,silver);
    }
  }
  for(const x of [-17,4]) tube(x,5.43,-23,.19,10.86,.19,steel);
  for(const y of [10.14,10.84]) rod([-17,y,-23],[4,y,-23],.14,steel);
  for(let j=0;j<21;j++) rod([-17+j,10.14,-23],[-16+j,10.84,-23],.072,steel);
  box(-6.5,9.17,-22.66,21.24,.17,1.22,steel);
  box(-6.5,9.22,-22.04,21.24,.058,.072,silver);
  for(let x=-17;x<=4;x+=3) rod([x,9.14,-22.12],[x,10.19,-23],.089,silver,0,true);
  for(const [x,text,sub] of [[-12,'↖  黒潮ふ頭','Kuroshio Pier   2 km'],[-4.7,'↑  新海環状線','C1   Shinkai Loop']] as const) {
    for(const dx of [-1.72,1.72]) {
      rod([x+dx,11.62,-22.94],[x+dx,11.98,-22.21],.083,steel);
      box(x+dx,11.96,-22.21,1.19,.16,.41,ink);
      box(x+dx,11.87,-22.21,1.06,.062,.27,warm,1.65);
    }
    box(x,10.51,-22.81,6.8,2.4,.22,silver);
    label(text,x,10.93,-22.68,6.62,1.4,'#006245','#ffffff',0,0,'highway');
    label(sub,x,9.78,-22.68,6.62,.9,'#006245','#ffffff',0,0,'highway');
  }
  for(let i=0;i<(kit.low?2:6);i++){
    const dir=i%2?1:-1;
    const car=kit.frame(kit.root,0,9,0,0,true);
    distantCar(car,[steel,red,silver][i%3],i%3===0,ink);
    const sweep=kit.frame(kit.root,0,8.87,0,0,true);
    sweep.box(0,0,0,3.95,.047,.08,dir>0?warm:amber,.85);
    kit.ticks.push(t=>{
      const x=dir*((t*(9+i*.54)+i*21)%126-63);
      car.node.position.set(x,9,roadZ(x)+dir*2);
      car.node.rotation.y=dir*Math.PI/2-Math.atan(.006*x);
      sweep.node.position.set(x,8.87,roadZ(x)+4.77);
      sweep.node.rotation.y=-Math.atan(.006*x);
    });
  }
}

// A stepped waterfront hotel in the gap between the cranes and sign gantry.
function hotel(kit:Kit,x:number,y:number,z:number) {
  const {box,label}=kit.frame(kit.root,x,y,z);
  const neon=0x57d4dd;
  for(let i=0;i<3;i++) {
    const w=9.1-i*1.9;
    box(0,1+i*2,0,w,2,7,0x20324b);
    box(0,1.91+i*2,0,w+.22,.13,7.19,neon,1.35);
    for(let j=0;j<4-i;j++) for(const side of [-1,1])
      box(side*(.96+j),.87+i*2,3.54,.55,.98,.09,warm,(j+i)%3?.72:.12);
  }
  box(0,3.46,3.79,1.4,7,.64,ink);
  for(const s of [-1,1]) box(s*.71,3.46,4.11,.075,7,.09,neon,1.6);
  for(let j=0;j<5;j++) label('HOTEL'[j],0,6.02-j*1.27,4.13,1.1,1.2,'#122134','#ffdb92',0,0,'serif');
}

function skyline(kit:Kit) {
  const {box,rod,tube}=kit.frame();
  const rnd=seeded(1407);
  for(let i=0;i<32;i++){
    const x=(i%16-8)*11+rnd()*4,z=-49-Math.floor(i/16)*35-rnd()*15;
    const h=9+Math.floor(rnd()*(i<16?19:38)),w=6+rnd()*5;
    const facade=i%4;
    box(x,h/2,z,w,h,9,[0x202e44,0x494144,0x152d3a,0x3a3837][facade]);
    if(facade===1 && i!==9) {
      // Stepped residential penthouses and projecting balcony slabs.
      box(x-w*.13,h+1.5,z,w*.7,3,6,0x353445);
      for(let j=2;j<h;j+=4) box(x,j,z+4.98,w+.26,.18,1.18,steel);
    } else if(facade===2) {
      for(const side of [-1,1]) {
        box(x+side*w*.48,h*.5,z+4.56,.23,h,.19,steel);
        box(x+side*w*.48,h*.84,z+4.67,.11,h*.32,.05,0x62adcf,1.15);
      }
      box(x,h+.25,z,w+.3,.55,9.1,ink);
    } else if(facade===3) {
      box(x+w*.27,h*.5+1,z+4.68,w*.22,h+2,.6,0x302e36);
      for(let j=1;j<h;j+=4) box(x+w*.27,j,z+5,w*.16,.32,.08,amber,.58);
    }
    if(i===9) hotel(kit,x,h,z);
    else box(x,h+.66,z,3,1.32,4,steel);
    for(let level=1;level<h/2;level++) {
      if(level%3===0) box(x,level*2,z+4.52,w,.18,.09,steel);
      for(let j=0;j<5;j++) if(rnd()<.48)
        box(x+(j-2)*w*.18,level*2-.8,z+4.56,w*.117,.68,.045,rnd()<.54?ice:warm,.15+rnd()*.95);
    }
    if(i%3===0) {
      tube(x,h+3,z,.16,5,.16,steel);
      const beacon=kit.frame(kit.root,x,h+5.5,z,0,true);
      beacon.ball(0,0,0,.4,.4,.4,red,5);
      kit.ticks.push(t=>{beacon.node.visible=Math.sin(t*2+i)>.2;});
    }
  }
  for(const x of [-29,17,26]){
    const z=-42;
    box(x,9,z,1.04,18,1.04,red);
    rod([x-6,15,z],[x+11,21,z],.54,red,0,true);
    rod([x-5,15.42,z],[x,23,z],.117,silver);
    rod([x,23,z],[x+11,21,z],.117,silver);
    rod([x,18,z],[x,23,z],.32,red);
    box(x+11,21,z,.29,.25,.32,red,4);
  }
  // Pair of cable-stayed bridge towers on the port side.
  for(const x of [-46,-18]){
    for(const dz of [0,-3]){
      rod([x-2,0,-64+dz],[x,25,-64+dz],.71,silver,0,true);
      rod([x+2,0,-64+dz],[x,25,-64+dz],.71,silver,0,true);
      for(let j=1;j<8;j++) for(const side of [-1,1])
        rod([x,25-j*.72,-64+dz],[x+side*j*1.86,12,-64+dz],.072,ice,.72);
    }
    box(x,25,-64,.31,.32,.31,red,3);
  }
  box(-32,11.65,-65,61,.72,6,steel);
  for(const x of [-17,11]){
    tube(x,4.15,-19,2.68,8.3,2.68,steel);
    for(let i=0;i<5;i++) tube(x,4.62+i*.87,-19,2.78,.095,2.78,silver);
  }
}

const CONCRETE_DARK = 0x596069;
const CONCRETE_TOP = 0x767d87;
const CONCRETE_COLLAR = 0x5d646d;
const TROUGH_DARK = 0x0a0e14;
const GRATE_IRON = 0x7b8897;
const CAP_CHARCOAL = 0x1f252f;

// Flush rectangular storm catch-basin: concrete collar, recessed dark trough (top y=0.008 > mirror y=0.005),
// cast-iron surround frame, recessed center spine, and metallic slats catching grazing light.
function catchBasin(
  { box }: Frame,
  x: number,
  z: number,
  openW: number,
  openD: number,
  collar: number,
  slats: number,
) {
  const outerW = openW + collar * 2;
  const rail = Math.min(0.032, openW * 0.12);
  const innerW = openW - rail * 2;
  const innerD = openD - rail * 2;
  // Concrete collar (non-overlapping mitered bands, y ∈ [0, 0.016]).
  for (const s of [-1, 1]) {
    box(x, 0.008, z + s * (openD * 0.5 + collar * 0.5), outerW, 0.016, collar, CONCRETE_COLLAR);
    box(x + s * (openW * 0.5 + collar * 0.5), 0.008, z, collar, 0.016, openD, CONCRETE_COLLAR);
  }
  // Recessed dark trough (y ∈ [0, 0.008], strictly proud of mirror at y = 0.005).
  box(x, 0.004, z, openW, 0.008, openD, TROUGH_DARK);
  // Cast-iron outer rim resting on trough (y ∈ [0.008, 0.019]).
  for (const s of [-1, 1]) {
    box(x, 0.0135, z + s * (openD * 0.5 - rail * 0.5), openW, 0.011, rail, steel);
    box(x + s * (openW * 0.5 - rail * 0.5), 0.0135, z, rail, 0.011, innerD, steel);
  }
  // Recessed longitudinal spine (y ∈ [0.008, 0.014]) beneath the cross-slats.
  box(x, 0.011, z, innerW, 0.006, Math.min(0.024, innerD * 0.14), steel);
  // Metallic cast-iron grate slats (y ∈ [0.014, 0.019]) spanning between rails.
  const slatW = Math.min(0.048, (innerW / (slats + 1)) * 0.46);
  const step = innerW / (slats + 1);
  for (let i = 1; i <= slats; i++) {
    box(x - innerW * 0.5 + i * step, 0.0165, z, slatW, 0.005, innerD - 0.004, GRATE_IRON);
  }
}

// Segmented workshop bay trench drain (4.60 m grate opening + concrete collar + stepped bay threshold).
function workshopTrenchBay({ box }: Frame, bx: number, low: boolean) {
  const z = -14.08;
  const openW = 4.60;
  const openD = 0.34;
  const collarZ = 0.09;
  const collarX = 0.16;
  const outerW = openW + collarX * 2; // 4.92 m, aligned cleanly inside bay jambs
  const rail = 0.028;
  const innerD = openD - rail * 2; // 0.284 m

  // Concrete collar frame (y ∈ [0, 0.018], non-overlapping edges).
  for (const s of [-1, 1]) {
    box(bx, 0.009, z + s * (openD * 0.5 + collarZ * 0.5), outerW, 0.018, collarZ, CONCRETE_COLLAR);
    box(bx + s * (openW * 0.5 + collarX * 0.5), 0.009, z, collarX, 0.018, openD, CONCRETE_COLLAR);
  }
  // Recessed dark drainage trough (y ∈ [0, 0.008]).
  box(bx, 0.004, z, openW, 0.008, openD, TROUGH_DARK);
  // Cast-iron frame rails (y ∈ [0.008, 0.020]) and recessed stiffening spine (y ∈ [0.008, 0.014]).
  for (const s of [-1, 1]) {
    box(bx, 0.014, z + s * (openD * 0.5 - rail * 0.5), openW, 0.012, rail, steel);
  }
  box(bx, 0.011, z, openW, 0.006, 0.022, steel);
  // Modular grate section divider bars (4 sections across the 4.60 m span).
  for (const dx of [-1.15, 0, 1.15]) {
    box(bx + dx, 0.014, z, 0.044, 0.012, innerD, steel);
  }
  // Crisp metallic iron grate slats per bay section (y ∈ [0.014, 0.020]).
  const perSection = low ? 3 : 9;
  const sectionSpan = 1.10;
  const slatW = low ? 0.052 : 0.032;
  for (let sec = 0; sec < 4; sec++) {
    const sx0 = bx - openW * 0.5 + sec * 1.15 + 0.025;
    const step = sectionSpan / (perSection + 1);
    for (let k = 1; k <= perSection; k++) {
      box(sx0 + k * step, 0.017, z, slatW, 0.006, innerD - 0.004, GRATE_IRON);
    }
  }
  // Stepped concrete apron threshold connecting bay floor (z=-15, y=0.04) down to trench collar (z=-14.34, y=0.018).
  // Stops at z=-14.92 to stay well clear of workshop bay guest (-1.46, -15.20).
  box(bx, 0.018, -14.75, outerW, 0.036, 0.34, CONCRETE_TOP);
  box(bx, 0.0125, -14.46, outerW, 0.025, 0.24, CONCRETE_COLLAR);
}

// Japanese twin precast concrete parking wheel stops (車止め) with charcoal end caps & amber reflectors.
function wheelStop({ box }: Frame, x: number, z: number, low: boolean) {
  for (const s of [-1, 1]) {
    const bx = x + s * 0.50;
    // Beveled two-tier precast concrete body (grounded at y=0, total height 0.110 m).
    box(bx, 0.026, z, 0.62, 0.052, 0.185, CONCRETE_DARK);
    box(bx, 0.081, z, 0.56, 0.058, 0.128, CONCRETE_TOP);
    // Charcoal bumper end caps framing each block.
    box(x + s * 0.825, 0.052, z, 0.030, 0.104, 0.176, CAP_CHARCOAL);
    if (!low) {
      box(x + s * 0.178, 0.049, z, 0.024, 0.098, 0.168, CAP_CHARCOAL);
      // Inset steel anchor bolt caps on top face.
      for (const dx of [-0.18, 0.18]) box(bx + dx, 0.115, z, 0.028, 0.010, 0.028, steel);
    }
    // Subtle front amber reflector strip on the +Z crown face.
    box(bx, 0.080, z + 0.071, 0.24, 0.034, 0.014, amber, 0.78);
  }
}

// Stepped industrial concrete curb block (base y ∈ [0, 0.075], chamfered cap y ∈ [0.075, 0.140]).
function concreteCurb({ box }: Frame, x: number, z: number, w: number, d: number, alongZ = false) {
  box(x, 0.0375, z, w, 0.075, d, CONCRETE_DARK);
  box(x, 0.1075, z, alongZ ? w * 0.78 : w, 0.065, alongZ ? d : d * 0.78, CONCRETE_TOP);
}

function apronHardware(kit: Kit) {
  const f = kit.frame();
  const { box } = f;

  // 1. Workshop 3-bay recessed cast-iron trench drain line (z = -14.08) + concrete channel bridges between columns.
  for (const bx of [-9.0, -2.6, 3.8]) workshopTrenchBay(f, bx, kit.low);
  for (const gx of [-5.8, 0.6]) {
    for (const s of [-1, 1]) box(gx, 0.008, -14.08 + s * 0.19, 1.48, 0.016, 0.14, CONCRETE_COLLAR);
    box(gx, 0.0045, -14.08, 1.48, 0.009, 0.24, TROUGH_DARK);
  }
  // Compact splash catch-basin grates directly beneath the two workshop eaves downspouts & rain streams.
  catchBasin(f, -12.30, -14.30, 0.24, 0.16, 0.055, kit.low ? 2 : 4);
  catchBasin(f, 6.96, -14.30, 0.20, 0.15, 0.048, kit.low ? 2 : 3);

  // 2. Apron storm catch-basin grates: upgraded steam-vent basins at (-6.7, -3) & (5.9, -3)
  // plus a central expansion-seam catch basin at (-0.9, -6.8), all strictly clear of Hero, Online Battle, cars & guests.
  for (const [cx, cz] of [[-6.7, -3.0], [5.9, -3.0], [-0.9, -6.8]] as const) {
    catchBasin(f, cx, cz, 0.80, 0.48, 0.125, kit.low ? 5 : 10);
  }

  // 3. Concrete apron curbs & drainage gutter lips framing the konbini, ETC island, and lot perimeter.
  // Konbini vending alcove flush gutter (x ∈ [7.15, 10.45], z = -13.30, clear of guests & vending machines).
  for (const s of [-1, 1]) box(8.80, 0.008, -13.30 + s * 0.07, 3.30, 0.016, 0.06, CONCRETE_COLLAR);
  box(8.80, 0.004, -13.30, 3.30, 0.008, 0.08, TROUGH_DARK);
  // Konbini shopfront base plinth behind vending/trash alcove (x ∈ [7.14, 13.96], z ∈ [-14.61, -14.35]).
  box(10.55, 0.028, -14.48, 6.82, 0.056, 0.26, CONCRETE_DARK);
  // East back-wall parking curb & gutter pan (x ∈ [14.24, 20.06]) + konbini east return curb (x = 14.12).
  concreteCurb(f, 17.15, -14.20, 5.82, 0.26);
  box(17.15, 0.008, -13.84, 5.82, 0.016, 0.22, CONCRETE_COLLAR);
  box(17.15, 0.004, -14.01, 5.82, 0.008, 0.12, TROUGH_DARK);
  concreteCurb(f, 14.12, -17.365, 0.24, 6.07, true);
  // Concrete curb island grounding the yellow ETC ticket pillar (-13.30, -14.00).
  box(-13.30, 0.024, -14.04, 0.96, 0.048, 0.92, CONCRETE_DARK);
  box(-13.30, 0.066, -14.04, 0.88, 0.036, 0.84, CONCRETE_TOP);
  // Left & right side perimeter curbs and drainage gutter pans along the x = ±21 barrier walls (z ∈ [-21.0, +5.5]).
  for (const side of [-1, 1]) {
    if (kit.low) {
      concreteCurb(f, side * 20.61, -7.75, 0.24, 26.5, true);
    } else {
      for (let k = 0; k < 9; k++) {
        concreteCurb(f, side * 20.61, -19.5 + k * 2.94, 0.24, 2.90, true);
      }
    }
    box(side * 20.23, 0.008, -7.75, 0.30, 0.016, 26.5, CONCRETE_COLLAR);
    box(side * 20.435, 0.004, -7.75, 0.11, 0.008, 26.5, TROUGH_DARK);
  }

  // 4. Twin precast concrete parking wheel stops (車止め) behind rear parking bays (z = -13.46).
  // Skip bay 9 (x = 8.63), which serves as the konbini vending alcove pedestrian pad.
  for (let i = 0; i < 13; i++) {
    if (i === 9) continue;
    wheelStop(f, -19 + i * 3.07, -13.46, kit.low);
  }
}

export function venue(kit:Kit) {
  expressway(kit); skyline(kit);
  const {box,label,rod,tube,pool}=kit.frame();
  for(const side of [-1,1]){
    for(let i=0;i<10;i++){
      const z=-23+3*i;
      box(side*21,.39,z,.54,.78,3,steel);
      tube(side*21,1.62,z,.09,2.3,.09,silver);
      for(let j=0;j<(kit.low?3:12);j++) {
        const p=z+j*.25;
        for(const s of [-1,1]) rod([21*side,.74,p],[21*side,2.8,p+s*1.24],.016,steel);
      }
      box(side*21,2.79,z,.06,.072,3,silver);
    }
    for(const z of [-12,1]) {
      const x=side*(z===1?9:15);
      tube(x,4.48,z,.16,8.96,.16,steel);
      tube(x,.59,z,.39,1.18,.39,ink);
      rod([x,8.9,z],[x-side*1.88,9.1,z],.14,steel);
      box(x-side*1.88,9.06,z,1.24,.14,.54,steel);
      box(x-side*1.88,8.97,z,1.21,.06,.5,warm,4);
      box(x,4.6,z+.32,.31,.27,.72,silver,0,.42);
      pool(x-side*1.88,z,8,9,amber);
    }
  }
  // ETC gate, parking sensors and shielded charging posts.
  box(-15.74,2.1,-16,6.1,4.2,2,ink);
  label('ETC   /   新海 PA',-15.74,3.41,-14.94,5.91,1.25,'#33265a','#d8d2ea',0,0,'highway');
  label('P    空   04 / 80',-15.74,2,-14.94,4.62,.92,'#101824','#ffb343',0,0,'led');
  box(-13.3,.78,-14,.58,1.56,.61,amber);
  box(-13.3,1.18,-13.66,.36,.27,.09,ice,2);
  for(let i=0;i<11;i++) box(-13.4-i*.39,1.02,-13.64,.39,.15,.08,i%2?red:silver);
  for(const x of [-6.53,5.51,10.53]) {
    box(x,.95,-12.02,.48,1.9,.47,steel);
    box(x,1.52,-11.77,.38,.46,.04,ink);
    box(x,1.56,-11.74,.27,.09,.04,ice,3);
    label('VOLTIDE',x,1.1,-11.77,.44,.1,'#122134','#90f3ff',0,0,'led');
    rod([x+.23,1.42,-12],[x+.51,.27,-12],.05,ink);
    rod([x+.51,.27,-12],[x+.21,.82,-12],.05,ink);
    box(x,1.94,-12,.47,.05,.45,0x80ffad,3);
  }
  apronHardware(kit);
}
