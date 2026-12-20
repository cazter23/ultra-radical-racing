import type { LookPresetId } from '../render/lookPresets';
import { at, black, dot, fill, group, inks, ivory, label, line, printFrame, red, row } from './printInk';

function muscle(paint: string) {
  return fill(black,'M-58 223L225 267L770 235L597 195Z')+
    fill(paint,'M0 152L20 98L239 74L337 9H501L614 79L707 87L719 165L668 213L317 234L17 205Z')+
    fill('#76202e','M300 156L709 113L718 166L668 214L315 234Z')+
    fill(black,'M248 77L344 18H420L369 81ZM392 79L443 18H493L584 71ZM0 124L317 137L301 193L4 173ZM7 193L313 213L309 234L11 206Z')+
    fill('#3b4961','M279 72L350 26H395L370 50ZM431 69L462 25L549 65Z')+
    fill(ivory,'M88 98L256 74L310 76L137 109ZM319 134L707 97L689 111L341 154Z')+
    line(black,8,'M25 99L315 119L388 79L599 71M453 93V198L544 190L561 92M632 79V49H724')+
    fill(black,'M111 94L143 69H229L241 96Z')+line(red,7,'M132 87H219')+
    row(4,i=>line('#576075',4,`M91 ${139+i*9}l120 6`))+
    [25,65,235,277].map(x=>dot('#ff6431',x,146+x*.07,21)+dot(ivory,x,146+x*.07,15)).join('')+
    label('08',463,181,45,ivory)+
    [387,630].map((x,i)=>group(`translate(${x} ${i?174:198}) skewX(-9) scale(.88 1)`,
      dot(black,0,0,66)+dot('#ffe0ac',0,0,49)+dot('#28314c',0,0,42)+
      row(8,j=>group(`rotate(${j*45})`,fill('#ff9b36','M-6 0L-4-43H8L2 0Z')))+dot(black,0,0,13))).join('');
}

export function kazanPrint(look: LookPresetId) {
  const p=inks(look);
  return printFrame(p,
    fill(p.mid,'M0 355L323 299L445 97L798 267L1202 76L1600 122V900H0Z')+
    row(12,i=>at(65+i*137,224+i*17%103,fill(black,'M0 160V24L60 0V160Z')+
      line(p.lamp,6,'M6 55H54M6 72H54M6 89H54')))+
    fill(red,'M692 0H1256L1551 591H602Z')+
    fill('#ffb332','M824 0H1201L1447 584L758 536Z')+
    row(10,i=>line(ivory,i%3+4,`M${905+i*32} 0l43 441`))+
    fill(black,'M0 0H1600V136L1335 175L1446 548L1241 500L1143 183L886 220L845 447L713 428L737 240L0 342Z')+
    row(12,i=>at(i*139,235-i*17,line(p.rim,7,'M0 0v-91L127 0v-91Z')))+
    line('#ff7721',13,'M0 266L1600 68M754 244L717 452M1156 193L1241 499')+
    fill(black,'M0 368Q914 344 1600 535V900H0Z')+
    line(p.far,84,'M-80 424Q978 384 1648 792')+
    line('#ffac29',12,'M-80 452Q978 412 1648 820')+
    (p.lit ? fill('#ff8c36','M816 490L398 739L571 732L1080 529Z',.37) : '')+
    row(25,i=>dot(i%3? p.mid:p.far,1325+i*27%336,469+i*57%117,27+i*17%89,.83))+
    group('translate(794 312) rotate(6)',muscle(look==='night'?ivory:'#ff6f19'))+
    row(80,i=>line(i%3?'#ff8023':ivory,2+i%5,`M${1294+i*67%311} ${513+i*79%225}l${i%4*25+8} -${6+i*13%46}`))+
    line(ivory,8,'M0 745L890 578M0 832L718 644',.53));
}
