import { aqua, at, black, dot, fill, group, inks, ivory, label, line, printFrame, red, row, type Ink } from './printInk';
import type { LookPresetId } from '../render/lookPresets';
import { getCircuitUiMeta } from './circuitMeta';

export type LandscapeDraw = (p: Ink) => string;

// The atlas masks both sides. Keep the defining silhouette between x=610 and 1040.
export function downtown(p: Ink) {
  const tower = (x:number, y:number, w:number, sign:string, color:string) => at(x,y,
    fill(black, `M0 0h${w}v770H0Z`) +
    fill(p.mid, `M0 0l-58 53v730l58-55Z`) +
    line(color, 5, `M0 720V0h${w}`) +
    row(28,i=>line(i%5===0?ivory:color, 6, `M12 ${15+i*23}h${w-24}`, p.lit?.65:.32)) +
    fill(color,'M-28 61H34V343H-28Z') +
    row(sign.length,i=>label(sign[i],-19,104+i*45,41,black)));
  return dot('#ff4171',831,257,119) +
    row(21,i=>at(i*79,261+(i*79)%165,fill(p.far,'M0 0H76V480H0Z')+line(p.rim,4,'M15 5V450M26 5V450'))) +
    tower(676,161,95,'NOVA',aqua)+tower(539,5,117,'HOTEL','#ff4869')+tower(302,-16,192,'新海湾',ivory)+
    tower(955,217,108,'GAME','#ff4d78')+tower(1072,-25,167,'URR',aqua)+
    fill(black,'M0 639L839 547L1600 593V900H0Z')+
    fill(p.mid,'M44 900L830 547L1515 900Z')+
    fill(aqua,'M0 900L819 552L340 900ZM920 900L845 566L1065 900Z',.52)+
    fill('#ff3464','M1180 900L882 575L1399 900ZM510 900L786 597L670 900Z',.74)+
    row(32,i=>line(black,i%7+1,`M${i*89%1200} ${623+i*9}h${i*103%345}`))+
    fill(black,'M1600 34Q999 292 769 513L773 532Q989 394 1600 314Z')+
    line(aqua,7,'M1600 53Q999 306 769 516')+line('#ff3866',5,'M1600 117Q1030 326 783 516')+
    fill(black,'M968 411l37 41v269h45V434l40-57ZM863 478l19 21v104h21V494l20-41Z')+
    line(p.rim,4,'M1005 701V452l-37-41M882 600V499l-19-21')+
    group('translate(513 464) skewY(12)',fill('#ff4360','M0 0H190V72H0Z')+label('湾岸',14,55,55,ivory)+line(ivory,8,'M135 20l24 16-24 16'));
}

export function ridge(p: Ink) {
  const cliff = 'M0 327L361 277L465 366L529 339L793 497L716 530L939 674L887 727L1183 900H0Z';
  return dot(p.lit?ivory:p.horizon,810,191,p.lit?36:63)+
    fill(p.horizon,'M0 241L721 209L633 232L914 238L442 260ZM825 169L1314 108L1176 147L1533 142L1080 176Z',.65)+
    fill(p.far,'M0 460L440 139L559 243L666 193L820 324L900 295L1222 478Z')+
    fill(ivory,'M292 255L440 139L559 243L464 200L474 228L429 179L391 223L385 205Z')+
    fill(p.water,'M0 431H1600V900H0Z')+
    row(53,i=>line(p.rim,2+i%4,`M${760+i*91%750} ${438+i*8}h${24+i*47%144}`,.73))+
    fill(p.mid,'M1600 245L1394 304L1250 418L1092 463L1293 524L1600 608Z')+
    line(black,14,'M545 368L1600 587M887 437V568M1037 467V603M1195 500V638')+
    line(p.lamp,4,'M545 358L1600 577')+
    row(2,i=>at(880+i*150,432+i*31,line(black,9,'M-16 6L0-104L19 10')+row(12,j=>line(p.rim,2,`M0 -99L${j*13-72} ${(j*13-72)*.2}`))+dot(red,0,-106,5)))+
    fill(black,cliff)+fill(p.mid,'M0 400L527 339L785 501L645 515L900 677L761 706L993 900H0Z')+
    line(p.rim,66,'M115 966C1000 699 1046 740 494 577S999 573 561 381')+
    line(black,54,'M115 966C1000 699 1046 740 494 577S999 573 561 381')+
    line(ivory,3,'M115 966C1000 699 1046 740 494 577S999 573 561 381')+
    row(15,i=>at(77+i*29,656+i*17%102,fill(black,'M-45 0L-19-59H-33L-9-109H-22L0-189L22-109H9L33-59H19L45 0Z'),.68+i%4*.17));
}

export function freight(p: Ink) {
  const crane = fill(red,'M0 430L42 0H65L139 430H102L54 80L31 430ZM-183 137H225V166H-183Z')+
    line(black,5,'M-183 137L52 0L225 137M-97 166V235H-54V166M25 247H91M14 304H109')+
    fill(black,'M-146 235H-9V287H-146Z')+label('港 03',-128,273,34,ivory)+dot(ivory,53,0,6);
  return at(982,253,crane,.76)+at(705,164,crane)+
    fill(p.water,'M0 572H1600V900H0Z')+
    fill(black,'M0 769H1600V843H0Z')+line(p.rim,8,'M0 811H1600')+
    row(16,i=>at(25+i*102,808,fill(black,'M0 0H35V82H0Z')+line(ivory,4,'M4 0V54')))+
    row(4,i=>at(228+i*318,534,
      row(2,j=>at(0,j*121,fill([red,black,p.mid][(i+j)%3],'M0 0H312V120H0Z')+
        row(19,k=>line(black,5,`M${k*16+9} 5v106`,.34))+label(i%2?'MINATO':'SEA • 03',31,70,49,ivory)))))+
    fill(black,'M0 162L1600 552V600L0 352ZM487 412L554 479V900H638V504L700 459Z')+
    line(p.rim,9,'M0 168L1600 557M554 900V479L487 412')+
    fill(p.mid,'M0 162L1600 552V574L0 242Z')+
    fill(black,'M1600 0Q1066 312 712 900H951Q1133 491 1600 427ZM0 0H1600L1345 87Q775 5 0 317Z')+
    fill(p.mid,'M1600 0Q1066 312 712 900H765Q1129 324 1600 103Z')+
    line(ivory,8,'M1600 0Q1066 312 712 900')+
    row(10,i=>at(787+i*40,820-i*75+i*i*2.3,line(p.lamp,10,'M0 0l33-48')))+
    group('translate(820 562) rotate(13)',fill('#086671','M0 0H202V92H0Z')+line(ivory,3,'M4 4H198V88H4Z')+label('埠頭',14,45,35,ivory)+label('PIER 03',14,73,22,ivory)+line(ivory,7,'M150 71l32-46h-27m27 0v27'));
}

export function dam(p: Ink) {
  const face = 'M288 84Q827 419 1364 52L1330 693Q810 838 379 739Z';
  return fill(p.far,'M0 179L301 40L497 220L693 96L847 211L1069 139L1265 177L1600 0V900H0Z')+
    fill(p.mid,face)+line(ivory,13,'M288 84Q827 419 1364 52')+
    row(11,i=>{
      const x=478+i*65,y=231-(i-5)**2*2.36;
      return at(x,y,fill(black,'M-25 0V-46H25V0L17 48V523H-19L-15 44Z')+
        fill(p.far,'M-24-44H-12V36L-22 482H-31L-20 40Z')+
        line(p.lamp,6,'M-16-28H15M-16-16H15')+
        (i%3===1?fill('#65e1f1','M-12 25H16Q9 246 72 549H-91Q-12 343-12 25Z')+
        fill(ivory,'M-10 25H1Q-5 388 38 514L-4 441L-45 557L-19 338Z'):''));
    })+
    line(black,6,'M300 74Q827 379 1364 40')+
    fill(p.water,'M0 733Q819 644 1600 720V900H0Z')+
    row(43,i=>dot(i%3?ivory:aqua,430+i*23,696+i*79%59,20+i*23%51,.67))+
    row(26,i=>line(aqua,i%5+2,`M${390+i*97%690} ${772+i*5}h${34+i*43%188}`))+
    fill(black,'M0 0H337L532 307L473 440L638 844L505 900H0ZM1600 0H1242L1079 271L1153 393L999 704L1136 900H1600Z')+
    fill(p.mid,'M337 0L532 307L473 440L638 844L472 625L405 453L481 314ZM1242 0L1079 271L1153 393L999 704L1183 485L1130 277Z')+
    row(13,i=>at(332+i*29,375+i*18,line(black,4,'M0 0V36')))+
    line(black,11,'M322 372L695 601M324 406L697 615M628 568V800M508 492V643')+
    line(p.lamp,4,'M322 366L695 595');
}

export function metro(p: Ink) {
  const shop = (name:string, color:string, i:number) =>
    at(i*221,0,fill(black,'M0 0H218V433H0Z')+
      fill(p.mid,'M7 6H208V112H7Z')+row(4,j=>line(p.lamp,28,`M${25+j*51} 22v59`,.8))+
      fill(color,'M0 120H215V189H0Z')+label(name,14,171,45,black)+
      row(7,j=>fill(j%2?ivory:color,`M${j*31} 189h32l-6 41h-32Z`))+
      row(5,j=>line(j===3?p.mid:p.lamp,32,`M${19+j*42} 240v136`,.86))+
      line(black,11,'M0 286H217M0 331H217')+
      fill(color,'M19 309h50v86H19Z')+label('¥',27,349,31,black));
  return row(17,i=>at(i*103,85+i*131%189,fill(p.far,'M0 0H101V564H0Z')+row(18,j=>line(p.rim,5,`M12 ${j*23+12}h81`))))+
    at(780,28,fill(black,'M0 339V102L60 0L120 102V339Z')+dot(ivory,60,131,42)+line(black,7,'M60 98V131L85 146')+line(p.rim,7,'M9 202H112M9 227H112'))+
    fill(black,'M0 607H1600V900H0Z')+
    group('translate(67 290) skewY(4)',[shop('WAVE',aqua,0),shop('純喫茶',ivory,1),shop('BONUS','#ff5974',2),shop('電器','#ffba38',3),shop('花屋',aqua,4),shop('TURBO',ivory,5)].join(''))+
    group('translate(0 338) skewY(-8)',
      fill(black,'M0 0H1600V108H0Z')+line(p.rim,9,'M0 7H1600M0 98H1600')+
      row(18,i=>line(p.mid,10,`M${i*96} 14l93 77v-77l-93 77`))+
      row(3,i=>at(i*354,-120,fill(ivory,'M0 110V4H320L349 58V110Z')+line('#098898',20,'M0 88H349')+
        row(7,j=>fill(p.lit?p.lamp: black,`M${10+j*43} 15h36v50h-36Z`))+fill(black,'M310 16h13l20 46h-33Z')+dot(red,338,89,7))))+
    fill(black,'M346 369L416 407V900H470V400L508 342ZM990 279L1037 305V900H1095V295L1158 253Z')+
    line(ivory,8,'M465 900V401L506 349M1092 900V295L1153 258')+
    fill(p.mid,'M0 799L1600 854V900H0Z')+line(red,10,'M0 782L1600 843')+
    group('translate(915 461) rotate(5)',fill(red,'M0 0H72V236H0Z')+row(3,i=>label('ゲーム'[i],7,67+i*70,58,ivory)));
}

export function bay(p: Ink) {
  const bridge = 'M0 791Q543 368 1000 416T1600 441';
  return dot(p.look==='night'?ivory:p.horizon,685,358,103)+
    row(41,i=>at(i*41,395+i*79%89,fill(p.far,'M0 0H38V128H0Z')+line(p.lamp,3,'M5 8h27M5 19h27M5 30h27')))+
    fill(p.water,'M0 499H1600V900H0Z')+
    row(75,i=>line(i%4?p.rim:ivory,i%5+1,`M${i*197%1550} ${505+i*131%390}h${i*47%160}`,.69))+
    at(950,651,fill(black,'M-90-55H253L203 0H-41ZM156-55V-128H209V-55Z')+
      line(ivory,7,'M160-109H207M161-99H205M185-127v-26')+
      row(5,i=>fill(i%2?red:p.mid,`M${i*45-79} -88h42v31h-42Z`))+line(red,7,'M-53-9H209'))+
    line(black,18,'M286 598V871M538 470V690M893 413V621M1217 432V548')+
    row(21,i=>line(p.lamp,3,`M${630+i*12} ${523+i*12}h${46+i*19%89}`,p.lit?.3:.8))+
    at(885,400,fill(black,'M-42 23L-14-292H14L53 23H28L0-185L-19 23Z')+
      line(p.rim,5,'M-42 23L-14-292H14L53 23')+dot(red,0,-295,7))+
    row(27,i=>line(i%2?ivory:black,3,`M885 ${121+Math.abs(i-13)*7}L${545+i*27} ${411+Math.pow(i-14,2)*.27+i*.39}`))+
    line(black,44,bridge)+line(p.lamp,6,bridge)+
    fill(black,'M0 900Q964 729 1600 830V900Z')+line(ivory,5,'M0 866Q964 715 1600 802');
}

export function canal(p: Ink) {
  const house = (i:number) => at(i*180,0,
    fill(i%2?p.mid:'#873533','M0 0H177V273H0Z')+
    fill(black,'M-34 15L25-57H151L205 15ZM-13 167L17 119H169L192 167Z')+
    line(p.rim,5,'M-34 15H205M-13 167H192')+
    row(8,j=>line(p.lit?p.lamp:ivory,13,`M${17+j*20} 39v56M${17+j*20} 181v87`,.84))+
    line(black,6,'M0 72H177M0 218H177')+
    fill(i%2?red:p.water,'M13 167H88V235H13Z')+label(i%2?'茶':'魚',26,219,48,ivory));
  const bank = group('translate(39 126) skewY(12)',row(8,house));
  return fill(p.far,'M0 208L240 126L520 243L842 120L1251 363L1600 255V610H0Z')+
    at(872,118,fill(black,'M-5 50L0-91L5 50Z')+
      row(3,i=>at(0,i*58,fill('#a43230','M-54 0H54V78H-54Z')+fill(black,'M-114 24Q-52 23 0-26Q52 23 114 24L72 42H-72Z')+line(ivory,4,'M-72 42H72'),.72+i*.24)))+
    bank+fill(p.water,'M0 402L1600 738V900H0Z')+
    row(90,i=>line([p.lamp,black,red][i%3],4+i%6,`M${i*163%1090} ${426+(i*163%1090)*.21+i*77%223}h${i*21%119}`,.55))+
    line(black,48,'M592 664Q979 399 1382 805')+line(red,12,'M592 592Q979 327 1382 733')+
    row(17,i=>line(red,7,`M${592+i*48} ${592-33*i+2.62*i*i}v64`))+
    fill(black,'M0 459L736 900H0ZM1600 376L1110 663L970 900H1600Z')+
    line(black,6,'M146 0Q710 343 1459 0')+
    row(10,i=>at(271+i*114,73+i*36-i*i*4.7,line(black,5,'M0-15V22M-19 105H19')+fill(red,'M-18 20Q-56 62-18 103H18Q56 62 18 20Z')+line(ivory,6,'M-17 34Q-31 61-17 85')+label('祭',-11,76,31,black),.72+Math.abs(i-5)*.13));
}

export function steel(p: Ink) {
  const chimney = (x:number,y:number,s:number)=>at(x,y,
    row(9,i=>dot(p.mid,i*34,-i*17,21+i*6,.83))+
    fill(black,'M-24 0H24L46 432H-43Z')+row(3,i=>line(red,17,`M-26 ${i*40+13}h52`))+
    line(p.rim,4,'M-24 0L-43 432')+dot(ivory,24,0,5),s);
  return row(6,i=>fill(i%2?p.mid:p.far,`M0 ${571-i*65}H${357-i*43}l90 63H${730-i*48}L1600 ${129+i*20}V900H0Z`))+
    chimney(556,207,.9)+chimney(634,144,1)+chimney(1021,176,.83)+
    at(823,120,fill(black,'M-51 0H51V88L115 212L84 332L134 472H-134L-84 332L-115 212L-51 88Z')+
      line('#ff732c',8,'M-51 0V88L-115 212L-84 332M-85 329H85M-112 212H111')+
      line(black,28,'M-160 475V157Q-160 100-60 124M161 475V133Q161 64 51 82')+
      row(4,i=>line(p.rim,5,`M-129 ${145+i*47}h257`))+
      fill(red,'M-65 440V370H65V440Z')+fill('#ffe256','M-52 440V382H52V440Z'))+
    fill(black,'M0 410L675 535H1192L1600 426V900H0Z')+
    row(4,i=>at(464+i*192,500,fill(p.mid,'M0 0L88-50V0L176-50V64H0Z')+
      row(8,j=>line(i%2?p.lamp:red,12,`M${j*22+8} 11v28`))))+
    row(5,i=>line(i%2?red:p.mid,15+i*3,`M0 ${530+i*65}L${530+i*86} ${595+i*68}L1600 ${499+i*67}`))+
    group('translate(0 733) rotate(-23)',fill(black,'M0 0H1750V89H0Z')+row(20,i=>line(p.far,6,`M${90*i} 77l43-67 43 67Z`))+line('#ffac32',9,'M0 2H1750'))+
    row(50,i=>line('#ffaf37',3,`M${695+i*53%245} ${511+i*73%130}l9 -13`));
}

/** Renders one circuit landscape draw function for a look preset. */
export function renderLandscape(draw: LandscapeDraw, look: LookPresetId): string {
  const p = inks(look);
  return printFrame(p, draw(p), true);
}

export function landscape(id: string, look: LookPresetId) {
  return getCircuitUiMeta(id)?.landscapeSvg(look) ?? '';
}
