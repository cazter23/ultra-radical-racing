import type { LookPresetId } from '../render/lookPresets';
import { at, black, dot, fill, group, inks, ivory, line, printFrame, row } from './printInk';

function slider(paint: string) {
  return `
    ${fill(black,'M-63-30H51L66-20V26L53 34H-62Z')}
    ${fill(paint,'M-59-26L48-29L60-19V19L48 29L-59 26Z')}
    ${fill(black,'M-42-18L7-23L34-19V19L7 23L-42 18ZM-61-34H-53V34H-61Z')}
    ${fill(paint,'M-21-16H10V16H-21Z')}
    ${fill('#73bace','M16-18L31-15V13L25-11Z')}
    ${line(ivory,5,'M48-24l8 10M48 24l8-10')}
    ${line('#ff302b',6,'M-51-25v16M-51 25V9')}
    ${fill('#fff4b9','M57-19L225-55L212 0L225 55L57 19Z',.21)}
  `;
}

export function kuroganePrint(look: LookPresetId) {
  const p = inks(look);
  const bend = 'M-320 95L1030 180A258 258 0 1 1 1030 696L-300 800';
  const trees = row(370,i=>{
    const x = i*373%1840-100, y = i*i*23%1073-80;
    return at(x,y,fill(black,'M-16-14L103 45L6 24Z',.56)+
      fill(black,'M0-36L9-19L27-23L23-6L39 5L19 12L21 29L3 22L-11 38L-15 18L-36 15L-24-4L-28-22L-9-18Z')+
      fill(i%3?p.mid:p.water,'M0-32L6-8L21-18L7 1L22 11L1 6L-12 24L-9 5L-30 10L-17-4L-20-17L-6-11Z')+
      fill(p.rim,'M-20-13L-5-7L0-25L-1 0L-16 2Z',.58),.51+i%9*.11);
  });
  return printFrame(p, `
    ${fill(p.far,'M0 0H1600V900H0Z')}
    ${row(12,i=>line(p.mid,14,`M${1170+i*27} -20q550 450 20 950`,.43))}
    ${line(p.mid,42,'M1360-30Q1720 305 1523 589T1530 940')}
    ${line(p.horizon,2,'M1360-30Q1720 305 1523 589T1530 940')}
    <g transform="rotate(-12 1030 438)">
      ${line(black,332,bend,.52)}
      ${fill(p.mid,'M-250-250H1090Q1760 339 1190 952H-250Z')}
      <clipPath id="ridge-forest"><path d="M-250-250H1090Q1760 339 1190 952H-250Z"/></clipPath>
      <g clip-path="url(#ridge-forest)">${trees}</g>
      ${line(black,232,bend)}
      ${line(p.rim,215,bend)}
      ${line(ivory,204,bend)}
      <path d="${bend}" fill="none" stroke="#f24b39" stroke-width="204" stroke-dasharray="26 26"/>
      ${line('#27354b',180,bend)}
      ${line('#435369',158,bend)}
      <path d="${bend}" fill="none" stroke="${ivory}" stroke-width="4" stroke-dasharray="32 31"/>
      ${[241,272,286,310].map(r=>line(black,7,`M390 ${438-r-46}L1030 ${438-r}A${r} ${r} 0 0 1 1030 ${438+r}L876 ${438+r+9}`,.57)).join('')}
      ${row(2,j=>group(j?'translate(1232 598) rotate(110)':'translate(1148 190) rotate(17)',
        row(19,i=>dot('#dbfaff',-51-i*13,Math.sin(i*4)*22,16+i*1.9,.64-i*.03))))}
      ${group('translate(1148 190) rotate(47)',slider('#ff5732'))}
      ${group('translate(1232 598) rotate(153)',slider('#45efff'))}
    </g>
  `);
}
