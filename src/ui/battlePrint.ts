import { getCar, type RosterCarId } from '../car/cars';

type Axle = [x:number, y:number, scale:number];
type Rim = 'sport' | 'mesh' | 'dish' | 'race' | 'aero';

// Axles anchor both the tyre and its inked wheel well. The belt and sill
// frame the shaded side plane, from the tail to the near bumper corner.
const chassis = {
  'hatch-wagon': {
    highlight:'M85 91L264 112L189 110L230 123Z',
    shadow:'M22 173L224 161L542 185L566 206L355 254Z',
    sill:'M132 162L306 190L304 207L135 178Z',
    seam:'M151 91L152 151L160 167L270 185L282 103M164 103L186 106',
    lip:'M379 198L417 210L555 180L557 193L416 226L376 214Z',
    mirror:[263,99], box:true,
  },
  'long-nose-gt': {
    highlight:'M127 99Q205 112 302 112L242 119L264 128Z',
    shadow:'M5 169L181 160L546 183L581 202L357 257Z',
    sill:'M117 163L308 194L301 207L122 175Z',
    seam:'M141 91Q135 137 151 167L239 181Q255 153 250 101M152 104L173 107',
    lip:'M380 198L416 211L556 177L547 190L415 223L382 214Z',
    mirror:[226,96], box:false,
  },
  'coupe-sedan': {
    highlight:'M99 96L268 113L195 111L236 127Z',
    shadow:'M9 178L200 162L540 184L580 208L344 257Z',
    sill:'M120 163L295 193L289 210L126 178Z',
    seam:'M141 92L144 153L154 169L256 186L277 104M154 104L177 107',
    lip:'M370 201L413 215L559 178L567 192L413 231L369 217Z',
    mirror:[249,99], box:false,
  },
  roadster: {
    highlight:'M144 123L265 135Q226 144 144 123Z',
    shadow:'M52 184L238 170L513 192L544 212L334 250Z',
    sill:'M149 173Q217 192 286 193L279 207L145 184Z',
    seam:'M170 117Q171 166 192 177L252 188Q273 164 275 122M181 130L198 133',
    lip:'M363 202Q405 220 528 180L521 193Q420 232 364 215Z',
    mirror:[261,118], box:false,
  },
  'mid-super': {
    highlight:'M141 95L284 114L236 116Z',
    shadow:'M3 177L207 164L555 190L585 214L338 262Z',
    sill:'M124 153L183 178L304 189L287 213L122 179Z',
    seam:'M183 96L223 155L271 184L293 105M201 111L222 114',
    lip:'M368 198L416 215L560 177L576 196L413 237L362 219Z',
    mirror:[267,100], box:false,
  },
};

interface Plate {
  chassis: keyof typeof chassis;
  rear: Axle;
  front: Axle;
  rim: Rim;
  tail: string;
  roof: string;
  nose: string;
  belt: string;
  rocker: string;
  glare: string;
  quarter: string;
  glass: string;
  hood: string;
  lamps: string;
  mouth: string;
  wing: string;
  spokes: number;
  seam?: string;
  detail?: string;
}

const plates: Record<RosterCarId, Plate> = {
  'kanjo-r': {
    chassis:'hatch-wagon', rear:[105,154,.79], front:[338,189,.98], rim:'sport', spokes:5,
    tail:'M53 157L46 93L59 77',
    roof:'L65 25L109 16L257 23L378 91',
    nose:'L492 107L548 126L551 181L536 193L416 219Z',
    belt:'M50 86L291 102L415 140', rocker:'L416 219L53 157Z',
    quarter:'M68 77L74 32L126 32L120 82ZM135 83L142 32L192 34L273 97Z',
    glass:'M204 33L258 31L367 91L288 96Z',
    glare:'M237 46L273 48L329 83L286 70L305 85Z',
    hood:'M340 102L410 100L452 110L407 111Z',
    lamps:'M370 140L436 144L436 164L380 161ZM503 136L545 127L550 142L507 151Z',
    mouth:'M435 142L506 134L510 153L436 165ZM419 182L543 155L542 177L415 206Z',
    wing:'M46 37L43 15L124 11L139 20L72 28L69 39Z',
    detail:'M49 93L71 96L69 116L51 113Z',
  },
  'kurogane-tourer': {
    chassis:'hatch-wagon', rear:[96,149,.85], front:[345,190,1.04], rim:'sport', spokes:8,
    tail:'M19 153L12 92L24 73',
    roof:'L37 25L75 19L280 24L382 90',
    nose:'L517 104L553 123L559 170L547 187L420 219Z',
    belt:'M17 81L290 102L416 137', rocker:'L420 219L19 153Z',
    quarter:'M34 73L46 32L100 32L95 79ZM107 80L113 32L160 33L154 85ZM168 87L173 33L205 34L278 96Z',
    glass:'M212 34L274 33L369 90L290 96Z',
    glare:'M242 43L273 46L342 84L292 70L306 85Z',
    seam:'M102 81L109 105L147 163L266 183L284 103M161 88V166M122 96L143 99M176 103L197 106',
    hood:'M342 103L420 100L464 112L396 116Z',
    lamps:'M370 139L430 143L432 159L378 155ZM502 130L546 122L549 136L505 144Z',
    mouth:'M434 139L508 129L511 153L436 164ZM404 182L548 153L544 181L414 209Z',
    wing:'M51 24L64 10L204 13L220 24L207 24L198 19L69 16L62 24Z',
    detail:'M17 80L36 82L32 126L19 121Z',
  },
  'bayside-280': {
    chassis:'long-nose-gt', rear:[76,146,.84], front:[328,187,.97], rim:'dish', spokes:4,
    tail:'M21 151L16 99L29 85',
    roof:'L82 81L146 42L228 40L320 88',
    nose:'Q453 91 531 114L553 137L547 177L526 190L413 217Z',
    belt:'M21 94Q136 88 248 100L408 138', rocker:'L413 217L21 151Z',
    quarter:'M94 79L154 47L196 47L238 92Z',
    glass:'M204 47L228 46L314 89L248 93Z',
    glare:'M227 54L244 58L290 84L261 77Z',
    hood:'M288 104Q387 97 476 119L374 114Z',
    lamps:'M378 143A14 14 0 1 0 406 147A14 14 0 1 0 378 143ZM512 132A12 12 0 1 0 536 136A12 12 0 1 0 512 132Z',
    mouth:'M408 136L508 123L513 153L413 172ZM412 190L541 163L531 181L416 205Z',
    wing:'',
    detail:'M373 166L411 173L551 145L553 155L411 184L373 176Z',
  },
  'breaker-gt': {
    chassis:'long-nose-gt', rear:[85,146,.96], front:[334,187,1.06], rim:'dish', spokes:8,
    tail:'M17 156L10 86L26 71',
    roof:'L70 70L135 28L246 30L360 89',
    nose:'L505 93L556 113L562 163L544 186L410 218Z',
    belt:'M14 80L139 87L269 103L424 132', rocker:'L410 218L17 156Z',
    quarter:'M88 78L154 42H179L171 85ZM186 88L191 42L215 43L266 96Z',
    glass:'M221 43L246 42L351 91L283 96Z',
    glare:'M242 51L260 55L321 84L287 77Z',
    seam:'M153 89L156 163L252 180L267 102M169 103L190 106',
    hood:'M303 100L364 86L447 99L467 118L389 125ZM26 106L54 87L111 90L158 139L106 107Z',
    lamps:'M376 144L421 148L425 168L383 163ZM508 134L545 129L546 148L511 152Z',
    mouth:'M371 136L425 142L548 120L554 152L424 177L378 168ZM400 188L548 161L537 186L411 209Z',
    wing:'M12 90V67L78 63L108 69L47 77L52 86Z',
    detail:'M382 114L446 104L456 114L389 121Z',
  },
  'sirocco': {
    chassis:'long-nose-gt', rear:[81,149,.95], front:[323,191,1.05], rim:'sport', spokes:5,
    tail:'M27 150Q-2 99 33 84',
    roof:'L92 84L154 48Q198 38 248 48L334 91',
    nose:'Q501 92 549 119Q580 152 539 185L417 221Q170 190 27 150Z',
    belt:'M21 94Q86 75 156 101T266 104L415 137', rocker:'L417 221L27 150Z',
    quarter:'M102 82L158 53L196 52L252 94Z',
    glass:'M205 52L244 53L326 91L264 95Z',
    glare:'M230 60L252 61L300 85L269 78Z',
    hood:'M318 100Q405 96 480 124L376 110ZM145 166Q228 164 270 117Q248 177 216 178Z',
    lamps:'M368 134L426 144L448 154L384 148ZM496 124L546 116L550 128L508 135Z',
    mouth:'M388 168Q468 169 550 140L548 168Q512 192 416 209Z',
    wing:'',
  },
  'shinkai-rs': {
    chassis:'coupe-sedan', rear:[86,149,.86], front:[329,190,1.08], rim:'sport', spokes:5,
    tail:'M29 158L17 95L38 81',
    roof:'L71 78L146 37Q196 21 284 37L387 92',
    nose:'L505 106L551 127L558 177L546 192L410 225Z',
    belt:'M21 89L285 103L410 147', rocker:'L410 225L29 158Z',
    quarter:'M91 78L158 43L208 42L276 97Z',
    glass:'M217 43L281 42L373 91L290 97Z',
    glare:'M249 54L281 56L340 85L295 74L312 88Z',
    hood:'M350 109L382 122L431 116L395 106Z',
    lamps:'M372 144L370 124L424 128L431 151ZM504 131L499 114L535 115L545 128Z',
    mouth:'M399 189L435 176L540 155L551 165L543 183L414 210Z',
    wing:'M28 84L22 57L73 53L83 59L44 65L50 81Z',
  },
  'kitsune': {
    chassis:'coupe-sedan', rear:[82,153,.84], front:[318,194,1], rim:'sport', spokes:5,
    tail:'M25 158L14 103L26 88',
    roof:'L86 76L165 44Q216 34 294 44L394 94',
    nose:'L511 110L556 135L552 176L529 194L409 222Z',
    belt:'M19 97L292 103L410 147', rocker:'L409 222L25 158Z',
    quarter:'M96 77L170 49L215 49L279 97Z',
    glass:'M224 49L289 48L382 93L295 97Z',
    glare:'M253 58L285 59L350 87L300 74L315 87Z',
    hood:'M370 117L419 123L443 141L388 137ZM469 108L508 112L531 124L489 121Z',
    lamps:'M376 149L426 150L431 162L381 159ZM505 135L544 129L547 139L508 144Z',
    mouth:'M402 184L448 171L543 152L550 172L420 207Z',
    wing:'M18 85L26 69L78 66L86 73L42 78L44 88Z',
  },
  'ronin-rx': {
    chassis:'coupe-sedan', rear:[89,151,.91], front:[326,191,1.04], rim:'sport', spokes:6,
    tail:'M31 159Q-2 102 31 82',
    roof:'L88 78L150 40Q206 24 290 42L390 92',
    nose:'Q528 97 553 124Q577 171 538 191Q458 218 411 223Z',
    belt:'M23 93Q89 78 144 99T285 102Q354 98 414 139', rocker:'L411 223L31 159Z',
    quarter:'M98 78L159 45L209 44L276 96Z',
    glass:'M218 44L284 44L377 91L290 97Z',
    glare:'M250 54L285 57L346 85L289 71L304 86Z',
    seam:'M143 97Q149 159 165 171L228 181L256 106M159 111L180 114',
    hood:'M350 107Q414 105 458 130L393 119ZM248 118L281 121Q258 136 246 167Z',
    lamps:'M372 139L428 140L438 152L382 152ZM502 129L546 121L551 131L506 139Z',
    mouth:'M398 173Q485 175 548 144Q521 202 423 205Z',
    wing:'M18 85L26 52L96 44L118 52L50 61L52 82Z',
  },
  'strada-evo': {
    chassis:'coupe-sedan', rear:[86,151,.86], front:[335,189,1.02], rim:'mesh', spokes:10,
    tail:'M20 160L13 91L31 77',
    roof:'L84 74L134 21L273 26L384 91',
    nose:'L499 101L554 119L561 177L551 190L410 224Z',
    belt:'M17 86L286 104L409 137', rocker:'L410 224L20 160Z',
    quarter:'M89 77L143 31L167 32L160 86ZM174 88L181 32L203 33L275 98Z',
    glass:'M214 33L271 33L370 92L292 96Z',
    glare:'M242 42L273 44L342 86L299 73L316 88Z',
    seam:'M167 87L168 169L259 184L279 104M136 99L156 102M180 105L204 108',
    hood:'M322 105L377 91L431 99L453 119L377 128ZM456 106L485 110L493 117L464 114Z',
    lamps:'M365 137L439 145L450 159L386 155ZM505 134L543 121L551 133L508 149Z',
    mouth:'M441 144L506 134L498 157L450 164ZM392 179L552 152L549 181L410 210Z',
    wing:'M20 93V23L132 31L139 45L41 39L46 83Z',
    detail:'M368 114L430 106L440 115L379 123Z',
  },
  'koru-spec-v': {
    chassis:'coupe-sedan', rear:[91,147,.88], front:[330,187,1.05], rim:'mesh', spokes:12,
    tail:'M16 154L10 100L19 76',
    roof:'L80 76L136 28L268 30L380 90',
    nose:'L515 98L550 116L559 164L547 188L416 221Z',
    belt:'M16 87L284 102L414 137', rocker:'L416 221L16 154Z',
    quarter:'M89 77L145 36L166 36L159 85ZM174 87L181 36H194L272 96Z',
    glass:'M204 36L265 36L368 90L286 96Z',
    glare:'M231 45L265 48L335 84L291 73L304 86Z',
    seam:'M166 88L161 167L264 184L277 102M135 98L154 101M179 105L202 108',
    hood:'M333 103L374 94L418 100L443 120L370 126ZM435 104L470 108L479 114L445 112ZM450 116L485 119L494 125L461 123Z',
    lamps:'M368 138L438 143L442 158L378 154ZM504 130L546 120L551 133L507 144Z',
    mouth:'M438 141L506 131L504 152L441 160ZM392 178L550 150L546 183L412 210Z',
    wing:'M14 91V32L126 36L136 52L46 48L50 86Z',
    detail:'M363 112L414 105L429 116L374 121Z',
  },
  'sora-spyder': {
    chassis:'roadster', rear:[117,167,.79], front:[321,194,.94], rim:'sport', spokes:6,
    tail:'M63 171Q36 121 74 105',
    roof:'Q109 91 167 109L283 117L371 110',
    nose:'Q486 117 519 141Q542 159 521 187L399 220Z',
    belt:'M61 116Q111 98 172 119L278 126Q348 116 399 153', rocker:'L399 220L63 171Z',
    quarter:'',
    glass:'M219 72L287 70L370 111L283 118Z',
    glare:'M251 81L282 80L338 108L294 100L310 111Z',
    hood:'M358 131Q424 119 459 137L400 134Z',
    lamps:'M366 148Q395 129 426 161Q384 169 366 148ZM469 133Q499 122 515 143L488 145Z',
    mouth:'M389 184Q456 183 510 158Q508 194 407 206Z',
    wing:'',
  },
  'vector-s': {
    chassis:'mid-super', rear:[83,148,1.06], front:[326,195,1.01], rim:'race', spokes:6,
    tail:'M21 158L10 87L37 74',
    roof:'L103 72L184 52L276 53L412 96',
    nose:'L516 117L566 145L560 182L413 227Z',
    belt:'M14 84L301 104L417 153', rocker:'L413 227L21 158Z',
    quarter:'M112 77L185 58L233 59L290 97Z',
    glass:'M242 59L274 59L398 95L305 97Z',
    glare:'M274 67L301 69L365 90L316 82L335 92Z',
    hood:'M138 99L264 124L168 168ZM335 113L443 111L414 122Z',
    lamps:'M370 143L436 153L465 147L419 166ZM493 138L550 131L531 145Z',
    mouth:'M386 164L433 173L546 149L514 187L416 209Z',
    wing:'M35 81L30 40L10 38L6 16L145 26L163 40L59 41L68 80Z',
  },
  'solstice-lm': {
    chassis:'mid-super', rear:[82,151,1.04], front:[327,193,1], rim:'race', spokes:7,
    tail:'M17 163Q0 92 47 77',
    roof:'L100 80Q177 11 313 59L408 95',
    nose:'Q498 91 543 120Q575 147 546 184L418 225Z',
    belt:'M17 97Q80 69 142 94L305 105L413 153', rocker:'L418 225L17 163Z',
    quarter:'M123 80Q169 47 222 52L285 97Z',
    glass:'M234 52Q308 55 396 93L300 97Z',
    glare:'M257 60Q305 65 360 88L307 78L325 90Z',
    hood:'M143 98Q180 125 243 126Q166 138 156 169ZM351 102L427 109L394 114Z',
    lamps:'M365 126Q411 118 435 159Q384 158 365 126ZM481 106Q529 104 541 133Q505 129 481 106Z',
    mouth:'M379 159L421 176L464 161L543 142L557 157L533 186L414 211Z',
    wing:'M15 86L37 55L12 54L7 26L164 33L178 49L64 49L52 85Z',
    detail:'M168 49Q206 17 263 32L277 45L238 42Z',
  },
  'velune-45': {
    chassis:'mid-super', rear:[86,151,.97], front:[333,193,1.06], rim:'aero', spokes:3,
    tail:'M18 155L12 84L52 81',
    roof:'L104 78Q196 20 326 56L412 94',
    nose:'Q539 102 553 122L565 163Q553 194 413 224Z',
    belt:'M15 89Q127 83 189 101L310 101L417 132', rocker:'L413 224L18 155Z',
    quarter:'M118 78Q184 40 242 46L294 96Z',
    glass:'M250 47Q322 50 400 92L308 96Z',
    glare:'M276 57Q319 62 369 87L319 77L336 88Z',
    seam:'M160 99Q178 153 245 176Q279 149 293 103',
    hood:'M362 110L457 108L476 115L394 117Z',
    lamps:'M366 135L548 119L550 128L369 145Z',
    mouth:'M394 184Q487 173 550 145L543 165Q501 186 415 204Z',
    wing:'',
  },
  'helios-9': {
    chassis:'mid-super', rear:[82,147,1.1], front:[321,193,1.03], rim:'race', spokes:9,
    tail:'M15 161L8 102L32 76',
    roof:'L106 84L142 54Q198 16 290 50L396 93',
    nose:'Q478 112 492 99L531 110L562 152L557 177L416 229Z',
    belt:'M14 96L118 87L294 103L418 154', rocker:'L416 229L15 161Z',
    quarter:'M120 82Q172 48 216 52L278 96Z',
    glass:'M224 52Q282 52 384 91L294 96Z',
    glare:'M250 60Q303 66 354 86L303 78L318 89Z',
    hood:'M137 90Q195 133 271 116L179 171ZM204 175L270 133L250 178ZM344 108L439 115L414 132Z',
    lamps:'M376 122L394 121L414 156L396 158ZM508 112L524 114L536 138L520 137Z',
    mouth:'M384 166L432 178L548 148L556 168L528 188L416 212Z',
    wing:'M26 86L47 41L13 45L6 15L177 10L194 30L84 38Q44 40 60 86Z',
    detail:'M142 55L193 19L249 19L267 43L213 36Z',
  },
};

const ink = '#070b1b';
const paint = 'var(--paint)';
const metal = '#e2edf4';
const path = (d:string, fill=ink, stroke='none', width=0) =>
  d ? `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>` : '';

const blades = {
  sport:'M-4 2L-7 -36L5 -37L2 -11L6 4Z',
  mesh:'M-3 3L-2 -14L-10 -36L-5 -37L0 -22L5 -37L10 -36L2 -14L3 3Z',
  dish:'M-6 3L-10 -29L10 -29L6 3Z',
  aero:'M-6 5Q-33 -12 -31 -26Q-18 -39 9 -39Q-6 -24 7 -3Z',
  race:'M-4 1L-6 -29L-13 -39L-6 -40L0 -33L5 -40L10 -39L1 -28L4 1Z',
};

function wheel([x,y,s]:Axle, {rim,spokes}:Plate, brake:string) {
  const alloy = {sport:'#99adc6',mesh:'#efb55e',dish:metal,aero:'#bfdce8',race:'#7786a0'}[rim];
  const rays = Array.from({length:spokes},(_,i)=>
    `<g transform="rotate(${i*360/spokes})">${path(blades[rim],alloy,ink,1.4)}</g>`).join('');
  return `<g transform="translate(${x} ${y}) scale(${s*.76} ${s}) skewY(6)">
    <circle cx="13" r="54"/><circle r="53" fill="#101322" stroke="${ink}" stroke-width="5"/>
    ${path('M-46 -13A48 48 0 0 1 41 -26','none','#788595',3)}
    <circle r="${rim==='race'?41:38}" stroke="${alloy}" stroke-width="${rim==='dish'?9:3}"/>
    <circle r="28" fill="#343744" stroke="#686679" stroke-dasharray="2 4" stroke-width="5"/>
    ${path('M-29 -15H-14V17H-29Z',brake)}${rays}
    <circle r="10" stroke="${rim==='race'?brake:metal}" stroke-width="3"/>
    <circle r="4" fill="${rim==='race'?metal:alloy}"/>
    ${path('M-31 23Q-6 47 26 29','none','white',2)}
  </g>`;
}

function arch([x,y,s]:Axle, box:boolean, flare:boolean) {
  const curve = box ? 'M-52 8L-46 -38L-28 -58L29 -54L51 -30L58 23'
    : 'M-50 8C-46 -91 52 -76 57 22';
  return `<g transform="translate(${x} ${y}) scale(${s})">
    ${flare ? path(curve,'none',ink,19)+path(curve,'none',paint,13) : ''}
    ${path(curve,ink,ink,7)}
    ${path(curve,'none',paint,3)}
  </g>`;
}

function mirror(x:number,y:number) {
  return `<g transform="translate(${x} ${y})">
    ${path('M4 4L-22 0L-31 -13L-7 -18L9 -7Z',paint,ink,4)}
    ${path('M-27 -10L-10 -14L0 -4L-23 -5Z')}
  </g>`;
}

function cockpit() {
  const seat = `${path('M0 0V-30C0 -60 44 -60 44 -30V0','none',ink,12)}
    ${path('M0 0V-30C0 -60 44 -60 44 -30V0','none',metal,5)}
    ${path('M4 0L9 -30Q22 -39 35 -30L40 0Z','#36435b',ink,5)}`;
  return `${path('M133 108L195 87L306 97L284 122Z')}
    <g transform="translate(204 102)">${seat}</g>
    <g transform="translate(145 111)">${seat}</g>`;
}

export function hasBattleCarPlate(id: string): boolean {
  return Object.hasOwn(plates, id);
}

export function battleCar(id:string) {
  const key = hasBattleCarPlate(id) ? id as RosterCarId : 'shinkai-rs';
  const p = plates[key];
  const frame = chassis[p.chassis];
  const brake = {street:'#e34c41',tuner:'#ff7026',super:'#ffe041'}[getCar(key).class];
  const rally = p.rim==='mesh';
  const spyder = p.chassis==='roadster';
  const classic = key==='bayside-280';
  const body = p.tail+p.roof+p.nose;
  const [mx,my] = frame.mirror;
  return `<svg viewBox="0 0 590 268" aria-hidden="true" fill="${ink}" stroke-linejoin="round">
    ${path(frame.shadow)}
    <ellipse cx="${spyder?477:508}" cy="170" rx="32" ry="41"/>
    ${path(p.wing,paint,ink,6)}
    ${spyder?cockpit():''}
    <path data-body="${p.chassis}" d="${body}" fill="${paint}" stroke="${ink}" stroke-width="6"/>
    ${path(body,'none','#fff6d5',1.5)}
    <g opacity=".31">${path(p.belt+p.rocker)}</g>
    <g opacity=".72">${path(p.belt,'none','#fffbdc',5)}</g>
    <g opacity=".42">${path(frame.highlight,'white')}</g>
    ${path(p.quarter,'#0a162b',ink,5)}
    ${path(p.glass,'#374e69',ink,5)}
    ${path(p.glare,'#95c8da')}
    ${path(p.seam??frame.seam,'none',ink,2.7)}
    ${path(frame.sill)}${path(frame.lip)}
    ${path(frame.sill,'none',paint,2)}
    ${path(p.hood,key==='kitsune'?paint:ink,ink,3)}
    ${path(p.mouth)}
    ${path(p.lamps,'#aafaff',ink,7)}
    ${path(p.lamps,'none','#fffedd',2.5)}
    ${path(p.detail??'',frame.box?'#ff2046':classic?metal:paint,ink,3)}
    ${classic ? path('M310 114L297 86M433 102L424 78','none',ink,6)+mirror(301,87)+mirror(428,79) : mirror(mx,my)}
    ${arch(p.rear,frame.box||rally,rally)}${arch(p.front,frame.box||rally,rally)}
    ${wheel(p.rear,p,brake)}${wheel(p.front,p,brake)}
  </svg>`;
}

export function versusInk() {
  return `<svg viewBox="0 0 180 145" aria-hidden="true">
    <path fill="#080b16" d="M2 58L47 48L8 37L161 7L153 30L178 27L146 61L168 96L23 137L37 112L5 120L35 83Z"/>
    <path fill="#f73053" d="M0 74L97 27L60 52L180 14L140 51L177 43L14 130L49 93L3 110L70 65Z"/>
    <path fill="#fff4d6" d="M23 40L48 30L49 79L97 11L76 54L88 41L45 114L49 98L38 111ZM80 76Q79 33 158 18L148 39L113 55Q184 55 104 106L68 120L82 97L123 76L90 81Z"/>
  </svg>`;
}
