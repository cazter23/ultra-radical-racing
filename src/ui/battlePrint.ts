// Three-quarter drawings share the wheel perspective and rocker line. The roof,
// glass, fascia and aero are separate plates for each car. Paint is a CSS ink.
const plates = {
  'shinkai-rs': {
    roof:'L71 78L146 37Q196 21 284 37L387 92',
    quarter:'M91 78L158 43L208 42L276 97Z',
    glass:'M217 43L281 42L373 91L290 97Z',
    hood:'M350 109L382 122L431 116L395 106Z',
    lamps:'M372 144L370 124L424 128L431 151ZM504 131L499 114L535 115L545 128Z',
    mouth:'M399 189L435 176L540 155L551 165L543 183L414 210Z',
    wing:'M28 84L22 57L73 53L83 59L44 65L50 81Z', spokes:5,
  },
  'kanjo-r': {
    roof:'L39 24L83 15L262 23L378 91',
    quarter:'M48 76L55 30L128 31L123 82ZM137 83L145 31L194 34L273 97Z',
    glass:'M204 33L258 31L367 91L288 96Z',
    hood:'M340 102L410 100L452 110L407 111Z',
    lamps:'M370 140L436 144L436 164L380 161ZM503 136L545 127L550 142L507 151Z',
    mouth:'M435 142L506 134L510 153L436 165ZM419 182L543 155L542 177L415 206Z',
    wing:'M16 34L16 12L89 11L104 21L45 26L42 42Z', spokes:5,
  },
  'breaker-gt': {
    roof:'L77 77L144 36L248 34L360 89',
    quarter:'M88 78L154 42H179L171 85ZM186 88L191 42L215 43L266 96Z',
    glass:'M221 43L246 42L351 91L283 96Z',
    hood:'M348 103L404 96L450 108L446 121L388 128Z',
    lamps:'M376 144L421 148L425 168L383 163ZM508 134L545 129L546 148L511 152Z',
    mouth:'M371 136L425 142L548 120L554 152L424 177L378 168ZM400 188L548 161L537 186L411 209Z',
    wing:'M12 90V67L78 63L108 69L47 77L52 86Z', spokes:8,
  },
  'vector-s': {
    roof:'L103 72L184 52L276 53L412 96',
    quarter:'M112 77L185 58L233 59L290 97Z',
    glass:'M242 59L274 59L398 95L305 97Z',
    hood:'M141 104L258 127L162 157ZM337 112L449 106L415 117Z',
    lamps:'M362 139L437 149L461 142L418 160ZM492 134L550 122L534 137Z',
    mouth:'M386 164L433 173L546 149L514 187L416 209Z',
    wing:'M37 87L36 55L14 54L9 35L138 41L157 48L65 54L67 83Z', spokes:15,
  },
  'strada-evo': {
    roof:'L84 74L134 21L273 26L384 91',
    quarter:'M89 77L143 31L167 32L160 86ZM174 88L181 32L203 33L275 98Z',
    glass:'M214 33L271 33L370 92L292 96Z',
    hood:'M352 108L383 99L437 106L444 117L380 124ZM165 87L163 169L169 169L170 87Z',
    lamps:'M365 137L439 145L450 159L386 155ZM505 134L543 121L551 133L508 149Z',
    mouth:'M441 144L506 134L498 157L450 164ZM392 179L552 152L549 181L410 210Z',
    wing:'M20 93V23L132 31L139 45L41 39L46 83Z', spokes:10,
  },
  'solstice-lm': {
    roof:'L100 80Q177 11 313 59L408 95',
    quarter:'M123 80Q169 47 222 52L285 97Z',
    glass:'M234 52Q308 55 396 93L300 97Z',
    hood:'M124 108L243 126L163 142L146 169ZM351 102L427 109L394 114Z',
    lamps:'M365 129L400 129L436 160L391 148ZM487 110L519 112L547 129L514 127Z',
    mouth:'M379 159L421 176L464 161L543 142L557 157L533 186L414 211Z',
    wing:'M15 86L37 55L12 54L7 26L164 33L178 49L64 49L52 85Z', spokes:7,
  },
};

function wheel(x:number, y:number, scale:number, count:number) {
  const spokes = Array.from({length:count},(_,i)=>
    `<path transform="rotate(${i*360/count})" d="M-4 2L-6 -35L4 -37L2 -11L6 4Z" fill="#8897ae" stroke="#080f20" stroke-width="1.2"/>`).join('');
  return `<g transform="translate(${x} ${y}) scale(${scale*.76} ${scale}) skewY(6)">
    <circle cx="14" r="54" fill="#050918"/><circle r="53" fill="#101322" stroke="#070818" stroke-width="5"/>
    <path d="M-46 -13A48 48 0 0 1 41 -26" fill="none" stroke="#788595" stroke-width="3"/>
    <circle r="38" fill="#070e1e" stroke="#dee4e7" stroke-width="3"/>
    <circle r="28" fill="#343744" stroke="#686679" stroke-dasharray="2 4" stroke-width="5"/>
    <path fill="#ff4924" d="M-28 -15H-14V17H-28Z"/>${spokes}
    <circle r="10" fill="#122039" stroke="#e2c998" stroke-width="2"/><circle r="4" fill="#ffb04b"/>
    <path d="M-31 23Q-6 47 26 29" stroke="white" stroke-width="2" fill="none"/>
  </g>`;
}

export function battleCar(id:string) {
  const p = plates[id as keyof typeof plates] ?? plates['shinkai-rs'];
  const body = `M24 142L17 95L38 81${p.roof}L505 106L551 127L558 177L546 192L410 225L35 162Z`;
  return `<svg viewBox="0 0 590 268" aria-hidden="true" fill="#070b1b" stroke-linejoin="round">
    <path d="M0 180L186 168L548 189L584 208L354 260Z"/>
    <ellipse cx="508" cy="170" rx="32" ry="41"/>
    <g stroke="#070b1b" stroke-width="6" fill="var(--paint)">
      <path d="${p.wing}"/><path d="${body}"/>
    </g>
    <path d="${body}" fill="none" stroke="#faf4d1" opacity=".66" stroke-width="2"/>
    <path d="M18 96L284 100L405 151L411 222L27 157Z" opacity=".35"/>
    <path d="M28 125L369 180L405 216L27 159Z" opacity=".6"/>
    <path d="M30 98L268 126L144 120L208 135L46 107ZM122 170L297 191L303 199L130 177Z" fill="var(--paint)"/>
    <path d="${p.quarter}${p.glass}" fill="#0a162b" stroke="#070b1b" stroke-width="5"/>
    <path d="${p.glass}" fill="#40566d"/>
    <path d="M269 70L310 67L292 71L336 78L305 87Z" fill="#acdce8" opacity=".7"/>
    <path d="M157 62L186 50L218 81L177 65L188 75Z" fill="#518399"/>
    <path d="M24 84L140 92L289 100L382 95L486 107L347 109L401 138L287 108L163 99L83 92Z" fill="#fffbdd" opacity=".65"/>
    <path d="M140 93L142 154L155 171L257 186L280 109M155 103L181 107" fill="none" stroke="#0a1022" stroke-width="2.5"/>
    <path d="M147 116L252 153L248 167L157 147Z" opacity=".32"/>
    <path d="M18 94L55 98L48 111L22 108Z" fill="#ff2046"/>
    <path d="M235 99L222 85L245 81L263 93L260 104Z" fill="var(--paint)" stroke="#101123" stroke-width="4"/>
    <path d="M220 88L244 85L254 96L225 95Z"/>
    <path d="M40 151Q49 87 96 105Q136 118 140 176L122 169L48 160ZM277 199Q283 121 334 134Q390 147 388 220Z" stroke="#080919" stroke-width="9"/>
    <path fill="none" stroke="var(--paint)" stroke-width="5" d="M41 141Q59 78 114 117M278 183Q301 94 371 155"/>
    <path d="${p.hood}" opacity=".86"/>
    <path d="M399 155L548 127L557 174L409 212Z" opacity=".28"/>
    <path d="${p.mouth}"/>
    <path d="M423 191L529 169M424 196L527 174M425 201L526 179" stroke="#52647a" stroke-width="2"/>
    <path d="${p.lamps}" fill="#aafaff" stroke="#060c1c" stroke-width="5"/>
    <path d="${p.lamps}" fill="none" stroke="#fffedd" stroke-width="3"/>
    <path d="M377 202L415 215L563 181L567 193L414 231L362 219ZM131 167L313 194L299 211L116 180Z"/>
    <path d="M139 175L289 200M410 221L551 190" stroke="var(--paint)" stroke-width="3"/>
    ${wheel(86,149,.86,p.spokes)}${wheel(329,190,1.08,p.spokes)}
  </svg>`;
}

export function versusInk() {
  return `<svg viewBox="0 0 180 145" aria-hidden="true">
    <path fill="#080b16" d="M2 58L47 48L8 37L161 7L153 30L178 27L146 61L168 96L23 137L37 112L5 120L35 83Z"/>
    <path fill="#f73053" d="M0 74L97 27L60 52L180 14L140 51L177 43L14 130L49 93L3 110L70 65Z"/>
    <path fill="#fff4d6" d="M23 40L48 30L49 79L97 11L76 54L88 41L45 114L49 98L38 111ZM80 76Q79 33 158 18L148 39L113 55Q184 55 104 106L68 120L82 97L123 76L90 81Z"/>
  </svg>`;
}
