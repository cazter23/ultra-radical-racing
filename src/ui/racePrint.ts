// Screen-printed panoramas. All SVG fragments below are local artwork.
const palettes = {
  night: ['#071832','#075976','#00edd6','#dbfcff'],
  goldenHour: ['#b63854','#ffb744','#fff2b8','#ff7327'],
  dusk: ['#2e1b5d','#ff5677','#ffe465','#68eeff'],
  daylight: ['#048ed4','#c4faff','#fffcee','#ff515b'],
};
type Look = keyof typeof palettes;
function skyline() {
  let city = '';
  for (let i=0;i<42;i++) {
    const x = i*40, h = 55 + (i*137%193);
    city += `<g transform="translate(${x} ${450-h})">
      <path fill="#0d2743" d="M0 0H36V${h}H0Z"/><path fill="url(#windows)" d="M0 5H29V${h}H0Z"/>
      <path stroke="#0b2032" stroke-width="3" d="M12 0v-21"/><circle cx="12" cy="-21" r="2" fill="#ff5544"/></g>`;
  }
  return city;
}

const bridge = `<g stroke="#122339" fill="none">
  <path stroke-width="15" d="M675 450V160H750V450M1350 450V56H1500V450M1350 145H1500M675 227H750"/>
  <path stroke-width="6" d="M250 412Q601 411 675 160Q950 535 1350 56Q1490 240 1700 227M750 160Q1120 539 1500 56"/>
  <path stroke-width="3" d="M810 231V420M880 286V420M960 316V420M1040 310V420M1120 280V420M1200 227V420M1280 145V420"/>
  <path stroke="#ff7449" stroke-width="6" d="M1340 53h20M1490 53h20M666 156h18"/></g>`;

const crane = `<g fill="none" stroke="#122136">
  <path stroke-width="19" d="M0 0L96-361L163 0M-206-199H280M41-164H141M28-90H148"/>
  <path stroke-width="5" d="M-206-199L96-361L280-199M-68-199L96-361L196-199M-155-199V-94H-127V-199"/>
  <path stroke="#ff7940" stroke-width="7" d="M-205-209H275M90-367h11"/></g>`;

const skyway = `<g fill="#112d46"><path d="M575 0H688L709 450H659Z M1560 0H1470L1390 450H1433Z"/>
  <path d="M0 26L1600 82V140L0 59Z"/><path fill="#01584d" stroke="#edfff7" stroke-width="4" d="M861 41H1246V175H861Z"/>
  <g font-family="Barlow Condensed, sans-serif" font-weight="600" fill="white">
  <text x="886" y="104" font-size="41">↑　首都高速</text><text x="943" y="148" font-size="33">SHUTO SKYWAY</text>
  <circle cx="1190" cy="90" r="29" fill="none" stroke="white" stroke-width="3"/>
  <text x="1173" y="102" font-size="34">C1</text></g></g>`;

function tunnel() {
  return Array.from({length:10},(_,i)=>`<g transform="translate(775 450) scale(${0.73**i})">
    <path d="M-910 0V-315L-716-535H740L945-348V0" fill="none" stroke="#122a47" stroke-width="96"/>
    <path d="M-707-476h266M426-476h266" stroke="#68ffff" stroke-width="21"/>
    <path d="M-901-130v55M920-130v55" stroke="#ff7044" stroke-width="16"/></g>`).join('');
}

// Low rear three-quarter coupe, with twin projector tails and a wide time-attack wing.
const coupe = `<g stroke-linejoin="round">
  <ellipse cx="350" cy="269" rx="370" ry="31" fill="#030c16"/>
  <path fill="currentColor" stroke="#071426" stroke-width="6" d="M5 203L23 131L148 99L276 23Q324 9 484 23L608 80L678 94L692 154L680 239L276 275L5 238Z"/>
  <path fill="#06172b" d="M177 102L279 33L327 32L255 104ZM303 103L345 32L477 33L582 85Z"/>
  <path fill="#237194" d="M205 95L284 39H307L270 49ZM336 85L353 41H472L500 56L374 49Z"/>
  <path fill="#fff" opacity=".73" d="M27 135L301 91L663 86L292 112Z"/>
  <path fill="#10253b" d="M9 191L274 123L679 103L689 161L310 186L291 265L15 234Z"/>
  <path fill="currentColor" d="M5 192L260 143L251 166L38 213ZM304 199L685 168L677 205L311 245Z"/>
  <path fill="#05101d" d="M302 255L374 222L638 195L677 205L677 238L307 275ZM353 97L340 32H361L380 96ZM593 88L603 26H622L611 88Z"/>
  <path fill="#071423" stroke="#74e4fa" stroke-width="2" d="M242 17L683 7L684 31L272 44L246 58Z"/>
  <path stroke="#ff1944" stroke-width="6" d="M306 165L683 131"/>
  <path fill="#f4efdc" d="M455 166L532 160V190L455 198Z"/>
  <text x="461" y="188" font-size="22" font-weight="bold" fill="#102639" transform="rotate(-5 461 188)">07-45</text>
  ${[337,390,609,651].map((x,i)=>`<circle cx="${x}" cy="${i<2?150:127}" r="17" fill="#ff173c" stroke="#ff6e60" stroke-width="5"/><circle cx="${x}" cy="${i<2?150:127}" r="8" fill="#fff6bd"/>`).join('')}
  ${[80,242].map((x,i)=>`<g transform="translate(${x} ${i?220:202}) scale(${i?1:.74})"><ellipse rx="39" ry="64" fill="#040d1b"/><ellipse rx="26" ry="49" stroke="#99c4d5" stroke-width="5" fill="#102538"/><path stroke="#6087a2" stroke-width="6" d="M0-45V45M-20-23L20 23M-20 23L20-23"/></g>`).join('')}
  <path stroke="#fcf3dd" stroke-width="4" d="M115 233L192 242M318 249L382 220M655 193L676 190"/>
  <path fill="none" stroke="#274764" stroke-width="4" d="M135 119L114 170L117 216L192 225L221 134M172 154L195 159M365 208L411 206M573 194L616 192"/>
  <path fill="#080f21" d="M363 248L406 211L631 194L654 221Z"/>
  <path stroke="#568499" stroke-width="5" d="M417 219l-12 25M463 216l-12 24M511 211l-10 23M564 206l-9 24"/>
  <path stroke="#ff324a" stroke-width="3" d="M341 150L1022 99M613 129L1130 97"/>
</g>`;

export function racePrint(look: Look) {
  const [sky,haze,sun,paint] = palettes[look];
  const backdrop = look === 'night' ? tunnel() : skyline() + (look === 'dusk'
    ? `<g transform="translate(1340 446)">${crane}</g><g transform="translate(835 449) scale(.7)">${crane}</g>` : look === 'daylight' ? skyway : bridge);
  return `<svg class="race-print" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="sky" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset=".52" stop-color="${haze}"/></linearGradient>
      <pattern id="windows" width="14" height="23" patternUnits="userSpaceOnUse"><path fill="${haze}" d="M0 0H10V3H0ZM0 8H8V10H0Z"/></pattern>
      <pattern id="tone" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill="#07101d" opacity=".4"/></pattern>
    </defs>
    <path fill="url(#sky)" d="M0 0H1600V900H0Z"/>
    <circle cx="${look==='daylight'?1270:1050}" cy="228" r="158" fill="${sun}"/>
    ${backdrop}
    <path fill="#091725" d="M0 306L770 450L1600 320V900H0Z"/>
    <path fill="#214060" d="M0 489L770 450L1600 495V900H0Z"/>
    <path fill="#a0dded" d="M0 471L770 450L0 500ZM1600 475L770 450L1600 490ZM770 450L1280 900H1190ZM770 450L320 900H220Z"/>
    <path fill="${sun}" d="M0 370L770 450L0 387ZM1600 385L770 450L1600 367Z"/>
    ${look==='night' ? `<path fill="#4ae9e4" opacity=".27" d="M0 818L751 454L0 742ZM1600 771L816 461L1600 859Z"/>
      <path fill="#ff4861" opacity=".45" d="M590 900L712 475L526 900ZM928 900L1101 552L1203 900Z"/>
      <path stroke="#e0ffff" stroke-width="6" d="M0 111L630 390M1600 96L907 386"/>` : ''}
    <g transform="translate(558 388) scale(.42)" color="#ff4b35">${coupe}</g>
    <g transform="${look==='daylight'?'translate(945 335) scale(.84)':'translate(846 301) rotate(-4)'}" color="${paint}">${coupe}</g>
    <path fill="url(#tone)" d="M0 0H1600V900H0Z"/>
  </svg>`;
}
