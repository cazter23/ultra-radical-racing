// Shared by procedural paint, the grid, and street signage. No browser dependencies.
export interface BrandDefinition {
  name: string;
  primary: number;
  accent: number;
  ink: number;
  trade: string;
}
export interface CrewDefinition extends BrandDefinition {
  numbers: readonly string[];
  sponsors: readonly string[];
  id: 'apex' | 'redshift' | 'pixel' | 'kurogane' | 'wangan' | 'voltage';
  underglow: number;
}
export const CREWS = [
  { id:'apex', numbers:['01','07'], sponsors:['VELUNE','VOLTIDE'], name:'APEX//01', primary:0xffffff, accent:0x00eaff, ink:0x091825, trade:'SHUTO   /   VELOCITY DIVISION', underglow:0x00e5ff },
  { id:'redshift', numbers:['13','86'], sponsors:['KORU','TREAD 7'], name:'REDSHIFT', primary:0xf52339, accent:0xff8d16, ink:0x221820, trade:'KUROSHIO   /   MOTOR WORKS', underglow:0xff2848 },
  { id:'pixel', numbers:['404','08'], sponsors:['NAMI'], name:'PIXEL RIOT', primary:0xff28de, accent:0xbaff19, ink:0x371467, trade:'AKIBA   /   DIGITAL CUSTOMS', underglow:0xff2488 },
  { id:'kurogane', numbers:['24','99'], sponsors:['KORU','TREAD 7'], name:'KUROGANE', primary:0xe6b422, accent:0xff6224, ink:0x161922, trade:'KUROGANE   /   TOUGE SYNDICATE', underglow:0xff9a18 },
  { id:'wangan', numbers:['300','77'], sponsors:['AORA','VELUNE'], name:'WANGAN//X', primary:0x1d68ff, accent:0x7ae8ff, ink:0x08142b, trade:'TATSUMI   /   EXPRESS CLUB', underglow:0x1c84ff },
  { id:'voltage', numbers:['09','55'], sponsors:['VOLTIDE','NAMI'], name:'VOLT//09', primary:0x52ff38, accent:0x00e5c8, ink:0x0d221c, trade:'MINATO   /   DOCK WORKS', underglow:0x38ff4a },
] as const satisfies readonly CrewDefinition[];
export const BRANDS: BrandDefinition[] = [
  {name:'TREAD 7',trade:'SLICK SERIES   /   275',primary:0xffb819,accent:0xff5125,ink:0x242737},
  {name:'KORU',trade:'FORGED PERFORMANCE',primary:0xff613c,accent:0xffcd7a,ink:0x331327},
  {name:'NAMI',trade:'OPTICAL SYSTEMS',primary:0x91fdff,accent:0xff73db,ink:0x242366},
  {name:'VOLTIDE',trade:'SOLAR   /   STORAGE',primary:0xceff44,accent:0x58fadb,ink:0x103839},
  {name:'AORA',trade:'BAY EXPRESS   /   02',primary:0xffffff,accent:0x5bf8cc,ink:0x005768},
  {name:'VELUNE',trade:'ELECTRIC GT   /   45',primary:0xffeef6,accent:0xff5151,ink:0x681232},
];
export const gridCrew = (index:number) => CREWS[[0,1,2,1,0][index%5]];

// Repeated crews on the five-car grid use a second number and crew-matched night underglow.
export function gridGraphics(index:number) {
  const crew=gridCrew(index);
  return {
    livery:crew.id,
    crewNumber:crew.numbers[index%5>=3 ? 1 : 0],
    underglowColor:crew.underglow,
    underglowBoost:3.8,
  };
}
