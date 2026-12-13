// Fixed-width cut numerals, 36 x 60. Counters use even-odd fill.
const DIGITS = [
  'M8 0H36V52L28 60H0V8ZM12 12V49H22L24 47V11H14Z',
  'M5 9L19 0H28V49H36V60H2V49H15V14L5 20Z',
  'M0 8L8 0H36V28L28 36H12V49H36V60H0V33L8 25H24V11H12V17H0Z',
  'M0 0H36V23L30 29L36 34V52L28 60H0V49H24V35H8V24H24V11H0Z',
  'M5 0H17L12 33H21V13H33V33H36V44H33V60H21V44H0V34Z',
  'M0 0H36V11H12V23H29L36 30V52L28 60H0V49H24V34H0Z',
  'M9 0H36V11H12V23H36V52L28 60H0V9ZM12 34V49H24V34Z',
  'M0 0H36V12L17 60H4L24 11H0Z',
  'M7 0H36V23L30 29L36 35V53L29 60H0V35L6 29L0 23V7ZM12 11V24H24V11ZM12 35V49H24V35Z',
  'M8 0H36V52L28 60H0V49H24V37H0V8ZM12 11V26H24V11Z',
];

export function speedDigits(speed: number) {
  return String(Number.isFinite(speed) ? Math.min(999, Math.round(Math.abs(speed))) : 0).padStart(3);
}

export function cellFill(step: number, index: number) {
  return Math.min(1, Math.max(0, step * 8 / 100 - index));
}

const fills = Array.from({ length: 101 }, (_, step) =>
  Array.from({ length: 8 }, (_, i) => `scaleX(${cellFill(step, i)})`));

function scale() {
  let marks = '';
  for (let i = 0; i < 24; i++) {
    const x = 15 + i * 12.6;
    const y = 14 + Math.max(0, 8 - i) ** 1.55 * 2.45;
    const label = [3, 10, 16, 23].indexOf(i);
    const zone = i >= 19 ? 'red' : i >= 15 ? 'warn' : '';
    marks += `<g transform="translate(${x} ${y})">
      <path class="rh-tseg ${zone}" d="M4 0H14L10 18H0Z"/>
      <path stroke="#b3b5b6" d="M5 21v${label < 0 ? 3 : 6}"/>
      ${label < 0 ? '' : `<text x="5" y="39" text-anchor="middle" fill="${i === 23 ? '#ff5722' : '#eee'}">${2 + label * 2}</text>`}
    </g>`;
  }
  return marks;
}

export function instruments(cluster: HTMLElement) {
  cluster.innerHTML = `
    <svg viewBox="0 0 336 176" class="rh-face" fill="currentColor">
      <path fill="#111318" fill-opacity=".95" d="M0 176V76L75 0H336V153L313 176Z"/>
      <path fill="var(--trim)" d="M0 76L75 0H175L170 5H77L0 83Z"/>
      <path fill="#52555b" d="M178 0H336V5H173Z"/>
      ${scale()}
      <path class="rh-shift-pip" d="M323 14h6v18h-6z"/>
      <g transform="translate(16 107) skewX(-12)">
        <path fill="var(--trim)" d="M0 0H7L13 11L19 0H26L15 18H10Z M29 0H36L25 18H18Z"/>
        <text x="0" y="30" font-size="14" letter-spacing=".5">VOLTIDE</text>
        <text x="38" y="13" fill="#c4c7cc" font-size="12">R-SPEC</text>
      </g>
      <text x="162" y="52" font-size="10" fill="#c7cbd0">RPM ×1000</text>
      <g id="rh-speed" fill-rule="evenodd" transform="translate(92 62) skewX(-5) scale(1.18)">
        <path/><path transform="translate(40)"/><path transform="translate(80)"/>
      </g>
      <text x="227" y="133" font-size="15">KM/H</text>
      <path class="rh-gear-plate" d="M274 60H324V123L312 135H263Z"/>
      <g id="rh-gear-badge" fill="#111318" text-anchor="middle">
        <text x="297" y="75" font-size="13" letter-spacing="1">GEAR</text>
        <text x="294" y="128" id="rh-gear" font-size="66">1</text>
      </g>
      <path stroke="#535760" d="M10 143H319"/>
    </svg>
    <div id="rh-nitro" aria-label="Nitro"><b>N₂O</b>
      ${fills[0].map((_, i) => `<span style="--delay:${i * 24}ms"><i></i></span>`).join('')}
    </div>`;
  const digits = cluster.querySelectorAll<SVGPathElement>('#rh-speed path');
  const cells = cluster.querySelectorAll<HTMLElement>('#rh-nitro i');
  const segments = cluster.querySelectorAll('.rh-tseg');
  let lit = 0;
  return {
    updateSpeed(speed: number) {
      const text = speedDigits(speed);
      digits.forEach((d, i) => d.setAttribute('d', text[i] === ' ' ? '' : DIGITS[Number(text[i])]));
      digits[0].parentElement!.setAttribute('aria-label', text.trim() + ' km/h');
    },
    updateNitro(step: number) {
      cells.forEach((cell, i) => cell.style.transform = fills[step][i]);
    },
    setLit(count: number) {
      while (lit < count) segments[lit++].classList.add('rh-lit');
      while (lit > count) segments[--lit].classList.remove('rh-lit');
    },
  };
}
