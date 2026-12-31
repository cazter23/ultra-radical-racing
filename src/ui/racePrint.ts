import type { LookPresetId } from '../render/lookPresets';
import { at, black, dot, fill, group, inks, ivory, label, line, printFrame, row } from './printInk';

// Bumper height. The near car crops out of the right edge.
function tail(paint: string) {
  const corner = `
    ${fill(black,'M220 236H396L384 359Q301 370 238 355Z')}
    ${line('#263045',6,'M252 325v30m29-32v34m32-37v39m32-45v44')}
    ${fill(paint,'M-1 6H200L304 99L399 116L427 191L409 301L253 322H0Z')}
    ${fill(black,'M-1 15H191L273 99H0Z')}
    ${fill('#346282','M12 22H181L212 54L148 34H12ZM221 67L245 93H71Z')}
    ${fill(ivory,'M0 98L304 94L399 114L175 107H0Z',.84)}
    ${fill('#132840','M-1 124L402 117L425 199L186 216H0ZM0 246L225 235L417 214L408 297L245 324H0Z')}
    ${fill(black,'M-1 248L192 242L251 310L396 291L244 339H0Z')}
    ${line(paint,6,'M56 326L44 277M145 327L116 274M217 325L171 268')}
    ${[252,344].map(x=>dot('#fd163c',x,165,43,.32)+dot('#ff2445',x,165,35)+
      dot('#fff5af',x,165,28)+dot('#ff302a',x,165,21)+dot('#601b37',x,165,13)).join('')}
    ${dot('#b2c6ce',308,266,36)}${dot(black,308,266,30)}${dot('#eb4a2f',308,266,20)}
    ${fill('#ffae4f','M285 260L308 248L329 265L370 387L318 343L309 402Z')}
    ${fill(ivory,'M292 260L316 254L338 337Z')}
    ${fill(black,'M168 99L193-21H224L204 99ZM0-32L448-53L450 18L423 20L409-4L0 6Z')}
    ${line(paint,4,'M0-32L448-53L450 18')}
  `;
  return group('translate(2 0) scale(-1 1)',corner)+corner+
    fill(ivory,'M-96 158H96V238H-96Z')+label('07-45',-78,219,50,black)+line('#ff3647',9,'M-75 85H75');
}

export function racePrint(look: LookPresetId) {
  const p = inks(look);
  const paint = {daylight:'#ff5246',goldenHour:'#ff961e',dusk:'#67efff',night:'#f6faf7'}[look];
  return printFrame(p, `
    ${dot(p.lamp,800,329,184)}
    ${row(40,i=>at(i*41,440,fill(p.mid,`M0 0V-${44+i*47%163}H39V0Z`)+
      row(6,j=>line(p.lamp,3,`M5 -${10+j*13}h${10+j*7%24}`,.6))))}
    ${line(black,22,'M525 455V76H1055V455M525 150H1055M146 510V0M1470 510V0')}
    ${line(black,7,'M-50-100Q350 566 525 76Q797 617 1055 76Q1230 566 1650-100')}
    ${row(15,i=>line(black,4,`M${525+530*i/14} ${76+1082*i*(14-i)/196}V450`))}
    ${fill('#182c48','M0 303L803 431L1600 285V900H0Z')}
    ${fill(p.water,'M0 552L803 431L1600 552V900H0Z')}
    ${fill(ivory,'M0 345L803 431L0 379ZM0 571L803 431L0 612ZM38 900L803 431L198 900ZM720 900L803 431L812 900Z')}
    ${row(18,i=>fill(i%3?p.rim:ivory,`M805 430L${i*107-160} 900h${2+i%6*3}Z`,.32))}
    ${at(626,410,tail('#ff492f'),.22)}
    <ellipse cx="1190" cy="680" rx="534" ry="59" fill="${black}"/>
    ${at(1195,285,tail(paint),1.12)}
  `);
}
