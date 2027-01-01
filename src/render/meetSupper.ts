import { amber, ink, silver, steel, warm, type Kit } from './meetKit';

// The cart occupies the gap between the Apex car and the open-bonnet coupe.
// Keep the pot, steam and cook on a single set of world anchors.
export const cart = { x: -6.64, z: -9.24, potX: -.55, potZ: .21, rim: 1.38 } as const;

export function supper(kit: Kit) {
  const f=kit.frame(kit.root,cart.x,0,cart.z);
  const {box,rod,ring,tube,label,pool}=f;
  const oak=0xa3582e, walnut=0x552520, cloth=0x921e1a;
  // Cedar pushcart with iron-rimmed spoked wheels and a fold-out counter.
  for (const s of [-1,1]) {
    const x=s*.96;
    ring(x,.32,.03,.64,.64,.47,ink,0,0,Math.PI/2);
    for(let i=0;i<4;i++) box(x,.32,.03,.03,.54,.027,steel,0,i*Math.PI/4);
    box(x,.24,-.48,.088,.48,.088,walnut);
    box(x,1.56,-.33,.088,1.82,.088,walnut);
    rod([x,1.78,-.33],[x,2.38,.6],.07,oak,0,true);
    box(x,2.38,.03,.10,.11,1.62,walnut);
  }
  box(0,.63,0,1.84,.59,.83,walnut);
  for(let i=0;i<11;i++) box((i-5)*.16,.65,.424,.15,.5,.03,oak);
  box(0,.954,.12,2.21,.1,1.13,0xe0a56a);
  box(0,1.03,.64,2.16,.065,.05,walnut);
  // Swept eaves and a split noren, one character per panel.
  for (const s of [-1,1]) box(0,2.57,s*.43,2.36,.095,.91,ink,0,s*.32);
  box(0,2.74,0,2.44,.1,.11,walnut);
  box(0,2.37,.79,2.4,.08,.08,oak);
  box(0,2.32,.1,1.68,.06,.08,warm,2.4);
  for (let i=0;i<4;i++) {
    const x=(i-1.5)*.394;
    box(x,2.13,.785,.38,.46,.034,cloth);
    label('ラーメン'[i],x,2.13,.808,.372,.40,'#951d17','#fff2d6',0,0,'default');
  }
  // Glowing pleated lamps on the outside of the serving hatch.
  for (const s of [-1,1]) {
    const x=s*.98;
    rod([x,2.35,.78],[x,2.19,.78],.025,ink);
    f.ball(x,1.92,.78,.34,.59,.34,0xff5420,2.3);
    for(const dy of [-.266,.266]) tube(x,1.92+dy,.78,.2,.065,.2,ink);
    for(const dy of [-.12,0,.12]) tube(x,1.92+dy,.78,dy?.32:.35,.017,dy?.32:.35,cloth);
  }
  const {potX:x,potZ:z,rim}=cart;
  tube(x,1.18,z,.46,.36,.46,steel);
  tube(x,rim-.02,z,.49,.04,.49,silver);
  tube(x,rim,z,.42,.009,.42,0xe89435,1.2);
  for (const s of [-1,1]) box(x+s*.26,1.29,z,.11,.045,.07,ink);
  for (let i=0;i<3;i++) {
    const y=1.01+i*.058;
    f.taper([.24,y,.26],[.24,y+.11,.26],.076,.148,warm);
    tube(.24,y+.101,.26,.28,.016,.28,cloth);
  }
  tube(.67,1.13,.22,.18,.25,.18,walnut);
  for(let i=0;i<5;i++) rod([.67,1.14,.22],[.58+i*.04,1.43+i%2*.04,.23],.016,warm);
  pool(0,0,3.2,1.95);
  pool(0,.68,4.2,3.1,amber);
  // Two folding tables between the existing pairs of seated guests.
  for(const [tx,tz] of [[-6.76,-6.88],[6.12,-7.04]]) {
    const t=kit.frame(kit.root,tx,0,tz);
    t.box(0,.685,0,.66,.06,.88,oak);
    for(const s of [-1,1]) for(const d of [-1,1])
      t.rod([d*.23,0,s*.36],[d*.23,.66,-s*.36],.031,steel);
    t.box(0,.78,-.24,.16,.13,.14,cloth);
    t.box(0,.854,-.24,.12,.024,.078,warm);
    t.tube(.12,.807,.18,.089,.18,.089,amber);
    t.tube(.12,.9,.18,.092,.015,.092,silver);
    t.pool(0,0,1.22,1.46);
  }
}
