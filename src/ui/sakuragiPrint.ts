import type { LookPresetId } from '../render/lookPresets';
import { at, black, dot, fill, group, inks, ivory, label, line, printFrame, red, row } from './printInk';

function marketCoupe(paint:string) {
  return fill(black,'M-53 276L420 318L685 215L192 185Z')+
    fill(paint,'M0 177Q44 102 221 84L309 18Q376-8 489 1L587 65L657 89L663 170L600 230L392 292L27 270Z')+
    fill('#892242','M382 191L652 101L664 170L594 225L392 291Z')+
    fill(black,'M233 87L319 24L461 14L395 102ZM416 102L482 16L564 69ZM5 219L367 236L390 278L10 260ZM548 40L637 24L665 36L590 50Z')+
    fill('#5d94ae','M259 82L332 30L397 25L322 77ZM434 90L485 29L540 69L468 54Z')+
    fill(ivory,'M46 151L216 93L266 96L160 115ZM397 187L650 99L531 154Z')+
    line(black,5,'M41 160L211 178L376 165L440 116M409 113L518 91L536 206M37 264L383 286L644 208')+
    fill(black,'M15 166L108 182L123 211L9 192ZM243 184L364 176L341 213L212 219Z')+
    line(ivory,13,'M24 178L97 192M240 202L345 191')+
    fill(ivory,'M124 232L225 237V266L124 260Z')+label('07-77',137,257,22,black)+
    group('translate(438 133) skewY(-17)',dot(ivory,47,34,33)+label('7',35,49,42,black))+
    [421,598].map((x,i)=>group(`translate(${x} ${i?185:245}) rotate(9) scale(${i?.57:.71} ${i?.73:1})`,
      dot(black,0,0,77)+dot('#ccdcee',0,0,56)+dot('#142638',0,0,49)+
      row(5,j=>group(`rotate(${j*72})`,fill(ivory,'M-7 0L-14-46H14L7 0Z')))+dot(red,0,0,13))).join('');
}

export function sakuragiPrint(look: LookPresetId) {
  const p=inks(look);
  return printFrame(p,
    fill(p.far,'M0 384L334 190L626 358L929 227L1356 391V900H0Z')+
    fill(black,'M0 0H338L781 394L860 385L1600 0V900H0Z')+
    fill(p.mid,'M0 900L795 429L1600 669V900Z')+
    line(p.rim,9,'M0 834L810 438L1600 593')+
    row(8,i=>at(843+i*i*14,392-i*i*6,
      fill('#833241','M0 0H148V212H0Z')+
      row(8,j=>line(p.lamp,11,`M${10+j*18} 30v130`))+
      fill(black,'M-40 0L6-69L155-89L185 0ZM-17 117L0 67H158L183 117Z')+
      line(ivory,5,'M-40 0H185M-17 117H183')+
      row(5,j=>fill(j%2?red:p.water,`M${j*31} 118h29v45h-29Z`)),.24+i*i*.03))+
    group('translate(940 0) skewY(-12)',
      fill(black,'M0 0H800V151H0Z')+
      row(5,i=>at(i*132,145,fill(i%2?p.water:red,'M0 0H124V270L59 240L0 269Z')+
        line(ivory,5,'M11 0V239M112 0V239')+label('桜木商店街'[i],19,159,86,ivory))))+
    group('translate(671 205) rotate(-13)',fill(black,'M0 0H113V262H0Z')+
      label('市',12,110,90,ivory)+label('場',12,211,90,ivory))+
    row(14,i=>line(p.rim,i%5+2,`M${i*102} 900L${683+i*31} 501`,.38))+
    (p.lit ? fill(ivory,'M762 468L131 648L317 759ZM1112 512L674 900H807Z',.36) : '')+
    group('translate(724 251) rotate(4) scale(1.21)',marketCoupe(look==='night'?'#ff729a':'#ff4c58'))+
    row(25,i=>at(i*97%1600,i*181%893,fill('#ffb6bb','M0 0Q8-19 35-9Q25 12 0 0Z'),.4+i%4*.33)));
}
