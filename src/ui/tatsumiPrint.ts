import type { LookPresetId } from '../render/lookPresets';
import { at, black, dot, fill, group, inks, ivory, label, line, printFrame, red, row } from './printInk';

// A long-lens view down the cable stays. The leader's flank is cropped by the right edge.
function pursuit(paint: string, wide: boolean) {
  return fill(black,'M-15 196L414 160L620 229L133 262Z')+
    fill(black,'M20 142H90V217H20ZM192 151H267V246H192ZM483 144H550V222H483Z')+
    fill(paint,wide?'M0 163L35 94L102 77L229 8H416L504 87L566 110V193L535 211L195 232L10 184Z':
      'M0 154L42 103L121 78L239 26H389L501 84L557 101L574 193L513 208L187 226L15 196Z')+
    fill(black,'M56 102L130 84L225 34L185 96ZM200 98L247 34H398L488 97Z')+
    fill('#377195','M235 91L268 41H384L420 76L340 61ZM114 92L198 47L147 93Z')+
    line(ivory,5,'M13 142L175 105L539 111M226 185L543 174')+
    fill(black,'M180 121L552 115L561 164L191 179ZM201 198L543 183L521 218L232 237Z')+
    fill('#344059','M242 202L495 193L448 216L282 222Z')+
    row(5,i=>line(black,7,`M${280+i*39} 197l-6 28`))+
    (wide ? line(black,14,'M230 114V72M494 112V72M144 72H580')+line(paint,5,'M144 64H580')+
      line(red,17,'M205 138H305L280 158H210M525 134H430L458 151H535') :
      [224,271,467,512].map(x=>dot(red,x,143,18)+dot(ivory,x,143,10)).join(''))+
    fill(ivory,'M329 148H405V183H329Z')+label(wide?'06-01':'06-02',335,174,22,black)+
    group('translate(142 192) skewY(13) scale(.5 1)',dot(black,0,0,56)+dot('#8195ac',0,0,41)+dot(black,0,0,31)+row(6,i=>group(`rotate(${i*60})`,line(ivory,4,'M0 0V34'))))+
    line(red,4,'M208 142L813 164M483 139L890 138',.84);
}

export function tatsumiPrint(look: LookPresetId) {
  const p=inks(look);
  return printFrame(p,
    dot(p.horizon,705,306,87)+
    row(29,i=>at(i*57,316+i*67%96,fill(p.far,'M0 0H52V127H0Z')+line(p.lamp,4,'M5 8H45M5 21H45M5 36H45')))+
    row(16,i=>line(i%3?ivory:p.mid,5,`M${1100+i*31} 0L${720+i*60} 423`))+
    row(9,i=>line(p.mid,6,`M${430-i*53} 0L${620-i*76} 432`))+
    fill(black,'M0 0H318L561 449H467ZM1600 0H1327L1026 450H1130ZM294 53H1320L1280 107H312Z')+
    line(p.rim,11,'M327 0L570 449M1318 0L1019 445')+
    fill(black,'M0 372L712 416L1600 343V900H0Z')+
    fill(p.mid,'M0 551L712 416L1600 481V900H0Z')+
    fill(ivory,'M0 727L702 416L0 782ZM752 417L1373 900H1251ZM791 423L1600 555V587Z')+
    line(p.lamp,9,'M0 391L712 416L1600 353')+
    row(11,i=>line(ivory,i%6+2,`M${52*i} ${564+i*34}l-519 117`,.53))+
    (p.lit ? fill(red,'M659 442L290 813L451 763ZM916 464L677 831L787 868ZM1190 550L1271 900H1449Z',.4) : '')+
    at(585,383,pursuit(red,false),.34)+at(762,361,pursuit('#ffc426',true),.73)+
    group('translate(1053 359) rotate(-6) scale(1.32)',pursuit('#e6f8ff',false)));
}
