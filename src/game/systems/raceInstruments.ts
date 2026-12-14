// Round tach/speed gauge: a 270° rev dial with a short glowing needle, digital speed and gear in
// the middle, and nitro as an eight-cell arc across the open bottom of the dial.
const CX = 120;
const CY = 116;
const R = 96;
const START = -135;
const SWEEP = 270;
/** Needle and lit-arc resolution: steps across the full dial. */
export const RPM_STEPS = 240;
const NITRO_R = R + 27;
const NITRO_FROM = 216;
const NITRO_TO = 282;
const NITRO_CELLS = 8;

export function speedDigits(speed: number) {
  return String(Number.isFinite(speed) ? Math.min(999, Math.round(Math.abs(speed))) : 0).padStart(3);
}

export function cellFill(step: number, index: number) {
  return Math.min(1, Math.max(0, step * NITRO_CELLS / 100 - index));
}

/** Dial angle (degrees clockwise from straight up) for a 0..1 needle position. */
export function dialAngle(norm: number) {
  return START + SWEEP * (norm > 0 ? Math.min(1, norm) : 0);
}

const r1 = (v: number) => Math.round(v * 10) / 10;
function point(r: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  return [r1(CX + r * Math.sin(a)), r1(CY - r * Math.cos(a))] as const;
}
const polar = (r: number, deg: number) => point(r, deg).join(' ');
/** Arc from angle a to b; clockwise when b > a. */
function arc(r: number, a: number, b: number) {
  const large = Math.abs(b - a) > 180 ? 1 : 0;
  return `M${polar(r, a)}A${r} ${r} 0 ${large} ${b > a ? 1 : 0} ${polar(r, b)}`;
}

const dashOffsets = Array.from({ length: RPM_STEPS + 1 }, (_, i) => String(1 - i / RPM_STEPS));
const nitroOffsets = Array.from({ length: 101 }, (_, step) =>
  Array.from({ length: NITRO_CELLS }, (_, i) => String(1 - cellFill(step, i))));

function dial(maxK: number, redFrom: number) {
  let marks = '';
  for (let k = 0; k <= maxK * 2; k++) {
    const v = k / 2 / maxK;
    const a = dialAngle(v);
    const major = k % 2 === 0;
    const red = v >= redFrom - 1e-6 ? ' rh-red' : '';
    marks += `<path class="rh-tick${major ? ' rh-major' : ''}${red}" d="M${polar(major ? 82 : 88, a)}L${polar(94, a)}"/>`;
    const [x, y] = point(70, a);
    if (major) marks += `<text class="rh-dial-num${red}" x="${x}" y="${r1(y + 4.5)}">${k / 2}</text>`;
  }
  return marks;
}

function nitroCells() {
  const span = (NITRO_TO - NITRO_FROM) / NITRO_CELLS;
  let cells = `<path class="rh-nitro-wing-bg" d="${arc(NITRO_R, NITRO_FROM - 2, NITRO_TO + 2)}"/>`;
  for (let i = 0; i < NITRO_CELLS; i++) {
    const a = NITRO_FROM + i * span + 0.9;
    const b = NITRO_FROM + (i + 1) * span - 0.9;
    const d = arc(NITRO_R, a, b);
    cells += `<path class="rh-ncell-base" d="${d}"/><path class="rh-ncell" d="${d}" pathLength="1" style="--delay:${i * 24}ms"/>`;
  }
  return cells;
}

/**
 * Build the gauge into `cluster`. `maxK` is the dial's top mark in thousands of rpm; `redFrom` is
 * where the red zone starts as a fraction of the dial.
 */
export function instruments(cluster: HTMLElement, maxK: number, redFrom: number) {
  const [nx, ny] = point(NITRO_R, NITRO_FROM - 11);
  cluster.innerHTML = `
    <svg viewBox="-26 0 266 236" class="rh-face" aria-hidden="true">
      <circle class="rh-dial-bg" cx="${CX}" cy="${CY}" r="${R + 14}"/>
      <path class="rh-dial-track" d="${arc(R + 6, START, START + SWEEP)}"/>
      <path class="rh-dial-red" d="${arc(R + 6, dialAngle(redFrom), START + SWEEP)}"/>
      <path class="rh-dial-lit" id="rh-rev-arc" d="${arc(R + 6, START, START + SWEEP)}" pathLength="1"/>
      ${dial(maxK, redFrom)}
      <text class="rh-dial-unit" x="${CX}" y="${CY - 44}">RPM ×1000</text>
      <path class="rh-needle" id="rh-needle" d="M${CX} ${CY - 60}V${CY - R - 4}"/>
      <text class="rh-speed" id="rh-speed" x="${CX}" y="${CY + 18}">0</text>
      <text class="rh-dial-unit" id="rh-speed-unit" x="${CX}" y="${CY + 36}">KM/H</text>
      <g id="rh-gear-badge">
        <rect class="rh-gear-plate" x="${CX - 14}" y="${CY + 46}" width="28" height="28" rx="6"/>
        <text id="rh-gear" x="${CX}" y="${CY + 67}">1</text>
      </g>
      <g id="rh-nitro" aria-label="Nitro">${nitroCells()}
        <text class="rh-dial-unit rh-nitro-label" x="${nx}" y="${r1(ny + 4)}">N₂O</text>
      </g>
    </svg>`;
  const svg = cluster.querySelector('svg')!;
  const speedEl = cluster.querySelector<SVGTextElement>('#rh-speed')!;
  const unitEl = cluster.querySelector<SVGTextElement>('#rh-speed-unit')!;
  const revArc = cluster.querySelector<SVGPathElement>('#rh-rev-arc')!;
  const needle = cluster.querySelector<SVGPathElement>('#rh-needle')!;
  const cells = cluster.querySelectorAll<SVGPathElement>('.rh-ncell');
  const turn = svg.createSVGTransform();
  needle.transform.baseVal.appendItem(turn);
  let rpmStep = -1;
  return {
    updateSpeed(speed: number) {
      speedEl.textContent = speedDigits(speed).trim();
    },
    setUnit(label: string) {
      unitEl.textContent = label;
    },
    updateNitro(step: number) {
      cells.forEach((cell, i) => cell.style.strokeDashoffset = nitroOffsets[step][i]);
    },
    /** `step` of RPM_STEPS across the dial (0 = 0 rpm, RPM_STEPS = the top mark). */
    setRpm(step: number) {
      if (step === rpmStep) return;
      rpmStep = step;
      revArc.style.strokeDashoffset = dashOffsets[step];
      turn.setRotate(dialAngle(step / RPM_STEPS), CX, CY);
    },
  };
}
