// Pure Node-safe elevated transit route definitions, distance-based spline sampling,
// articulated bogie-aligned carriage poses, and deterministic race-clock schedules (F5).
// Zero Three.js / DOM / WebGL runtime dependencies.

export type Vec3 = readonly [number, number, number];
export type TransitLineId = 'naru' | 'akiba' | 'shuto';
export type TransitPhase = 'hidden' | 'accel' | 'cruise' | 'braking' | 'dwell' | 'departing';
export type TransitSignal = 'idle' | 'incoming' | 'boarding' | 'closing' | 'clear';

export interface TransitLineDef {
  readonly id: TransitLineId;
  readonly name: string;
  readonly points: readonly Vec3[];
  readonly startCoverS: number;
  readonly endCoverS: number;
  readonly startClipS: number;
  readonly endClipS: number;
  readonly carriageCount: number;
  readonly carriageLength: number;
  readonly carriageGap: number;
  readonly carriageWidth: number;
  readonly carriageHeight: number;
  readonly bogieOffset: number;
  readonly phaseOffset: number;
  readonly accelDuration: number;
  readonly cruiseSpeed: number;
  readonly departSpeed?: number;
  readonly brakeDuration: number;
  readonly dwellDuration: number;
  readonly stopS?: number;
  readonly doorOpenDelay?: number;
  readonly doorTransition?: number;
  readonly doorCloseLead?: number;
  readonly recycleHold: number;
}

export interface CarriagePose {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  yaw: number;
  pitch: number;
  s: number;
  visible: boolean;
  inCover: boolean;
}

export interface TransitSample {
  phase: TransitPhase;
  signal: TransitSignal;
  centerS: number;
  speed: number;
  doorOpen: number;
  cyclePhase: number;
  period: number;
  carriages: CarriagePose[];
}

export interface CompiledTransitRoute {
  readonly def: TransitLineDef;
  readonly cumS: Float64Array;
  readonly totalLength: number;
  readonly consistLength: number;
  readonly carriagePitch: number;
  readonly startS: number;
  readonly endS: number;
  readonly period: number;
  // Precomputed leg timings for exact schedule evaluation
  readonly leg1AccelDur: number;
  readonly leg1CruiseDur: number;
  readonly leg1BrakeDur: number;
  readonly leg1EndTime: number;
  readonly dwellEndTime: number;
  readonly leg2AccelDur: number;
  readonly leg2CruiseDur: number;
  readonly leg2BrakeDur: number;
  readonly leg2EndTime: number;
  readonly leg2StartS: number;
  readonly leg2Speed: number;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smooth01 = (t: number) => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

export function compileTransitRoute(def: TransitLineDef): CompiledTransitRoute {
  const n = def.points.length;
  if (n < 2) throw new Error(`Transit line ${def.id} requires at least 2 points`);
  const cumS = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const [ax, ay, az] = def.points[i - 1];
    const [bx, by, bz] = def.points[i];
    cumS[i] = cumS[i - 1] + Math.hypot(bx - ax, by - ay, bz - az);
  }
  const totalLength = cumS[n - 1];
  const carriagePitch = def.carriageLength + def.carriageGap;
  const consistLength = def.carriageCount * def.carriageLength + (def.carriageCount - 1) * def.carriageGap;
  const halfConsist = consistLength * 0.5;

  // Park completely inside both covered throats with margin so wrap never leaks a carriage edge.
  const startS = Math.min(def.startClipS - halfConsist - 4, def.startCoverS - halfConsist - 10);
  const endS = Math.max(def.endClipS + halfConsist + 2, def.endCoverS + halfConsist + 10);
  if (startS - halfConsist < 1 || endS + halfConsist > totalLength - 1) {
    throw new Error(`Transit line ${def.id} lacks hidden end track (${startS - halfConsist}..${endS + halfConsist} in 0..${totalLength})`);
  }

  const v1 = def.cruiseSpeed;
  const leg1AccelDur = def.accelDuration;
  const leg1BrakeDur = def.stopS !== undefined ? def.brakeDuration : def.brakeDuration;
  const target1 = def.stopS ?? endS;
  const dist1 = target1 - startS;
  const accelDist1 = 0.5 * v1 * leg1AccelDur;
  const brakeDist1 = 0.5 * v1 * leg1BrakeDur;
  if (accelDist1 + brakeDist1 > dist1 + 1e-6) {
    throw new Error(`Transit line ${def.id} leg 1 distance ${dist1} too short for accel+brake`);
  }
  const leg1CruiseDur = (dist1 - accelDist1 - brakeDist1) / v1;
  const leg1EndTime = leg1AccelDur + leg1CruiseDur + leg1BrakeDur;
  const dwellEndTime = leg1EndTime + def.dwellDuration;

  let leg2AccelDur = 0;
  let leg2CruiseDur = 0;
  let leg2BrakeDur = 0;
  let leg2EndTime = dwellEndTime;
  const leg2StartS = target1;
  const leg2Speed = def.departSpeed ?? v1;
  if (def.stopS !== undefined) {
    leg2AccelDur = def.accelDuration;
    leg2BrakeDur = 1.5;
    const dist2 = endS - def.stopS;
    const accelDist2 = 0.5 * leg2Speed * leg2AccelDur;
    const brakeDist2 = 0.5 * leg2Speed * leg2BrakeDur;
    if (accelDist2 + brakeDist2 > dist2 + 1e-6) {
      throw new Error(`Transit line ${def.id} leg 2 distance ${dist2} too short for accel+brake`);
    }
    leg2CruiseDur = (dist2 - accelDist2 - brakeDist2) / leg2Speed;
    leg2EndTime = dwellEndTime + leg2AccelDur + leg2CruiseDur + leg2BrakeDur;
  }
  const period = leg2EndTime + def.recycleHold;

  return {
    def,
    cumS,
    totalLength,
    consistLength,
    carriagePitch,
    startS,
    endS,
    period,
    leg1AccelDur,
    leg1CruiseDur,
    leg1BrakeDur,
    leg1EndTime,
    dwellEndTime,
    leg2AccelDur,
    leg2CruiseDur,
    leg2BrakeDur,
    leg2EndTime,
    leg2StartS,
    leg2Speed,
  };
}

export function samplePathPoint(route: CompiledTransitRoute, s: number, out: [number, number, number]): void {
  const { cumS, totalLength, def: { points } } = route;
  const clamped = clamp(s, 0, totalLength);
  let lo = 0;
  let hi = points.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cumS[mid] <= clamped) lo = mid;
    else hi = mid;
  }
  const segLen = cumS[hi] - cumS[lo];
  const f = segLen > 1e-9 ? (clamped - cumS[lo]) / segLen : 0;
  const a = points[lo];
  const b = points[hi];
  out[0] = a[0] + (b[0] - a[0]) * f;
  out[1] = a[1] + (b[1] - a[1]) * f;
  out[2] = a[2] + (b[2] - a[2]) * f;
}

const frontPt: [number, number, number] = [0, 0, 0];
const rearPt: [number, number, number] = [0, 0, 0];

export function sampleCarriagePoseInto(route: CompiledTransitRoute, s: number, out: CarriagePose): void {
  const { bogieOffset, carriageLength, startClipS, endClipS, startCoverS, endCoverS } = route.def;
  samplePathPoint(route, s + bogieOffset, frontPt);
  samplePathPoint(route, s - bogieOffset, rearPt);
  const dx = frontPt[0] - rearPt[0];
  const dy = frontPt[1] - rearPt[1];
  const dz = frontPt[2] - rearPt[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  const tx = dx / len;
  const ty = dy / len;
  const tz = dz / len;
  const halfLen = carriageLength * 0.5;
  out.x = (frontPt[0] + rearPt[0]) * 0.5;
  out.y = (frontPt[1] + rearPt[1]) * 0.5;
  out.z = (frontPt[2] + rearPt[2]) * 0.5;
  out.tx = tx;
  out.ty = ty;
  out.tz = tz;
  out.yaw = Math.atan2(tx, tz);
  out.pitch = -Math.asin(clamp(ty, -1, 1));
  out.s = s;
  out.visible = s + halfLen > startClipS && s - halfLen < endClipS;
  out.inCover = s + halfLen <= startCoverS || s - halfLen >= endCoverS;
}

function evalLeg(
  t: number,
  s0: number,
  speed: number,
  accelDur: number,
  cruiseDur: number,
  brakeDur: number,
  departing: boolean,
): { s: number; speed: number; phase: TransitPhase } {
  if (t < accelDur) {
    const a = speed / accelDur;
    return {
      s: s0 + 0.5 * a * t * t,
      speed: a * t,
      phase: departing ? 'departing' : 'accel',
    };
  }
  const sAfterAccel = s0 + 0.5 * speed * accelDur;
  const tCruise = t - accelDur;
  if (tCruise < cruiseDur) {
    return {
      s: sAfterAccel + speed * tCruise,
      speed,
      phase: departing ? 'departing' : 'cruise',
    };
  }
  const sBeforeBrake = sAfterAccel + speed * cruiseDur;
  const tBrake = tCruise - cruiseDur;
  const decel = brakeDur > 0 ? speed / brakeDur : 0;
  const rem = Math.max(0, brakeDur - tBrake);
  return {
    s: sBeforeBrake + speed * tBrake - 0.5 * decel * tBrake * tBrake,
    speed: decel * rem,
    phase: departing ? 'departing' : 'braking',
  };
}

export function createTransitSample(route: CompiledTransitRoute): TransitSample {
  return {
    phase: 'hidden',
    signal: 'idle',
    centerS: route.startS,
    speed: 0,
    doorOpen: 0,
    cyclePhase: 0,
    period: route.period,
    carriages: Array.from({ length: route.def.carriageCount }, () => ({
      x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 1, yaw: 0, pitch: 0, s: 0, visible: false, inCover: true,
    })),
  };
}

export function sampleTransitInto(route: CompiledTransitRoute, time: number, out: TransitSample): TransitSample {
  const { def, period, startS, endS, leg1EndTime, dwellEndTime, leg2EndTime, carriagePitch } = route;
  const u = (((time + def.phaseOffset) % period) + period) % period;
  let centerS = endS;
  let speed = 0;
  let phase: TransitPhase = 'hidden';
  let signal: TransitSignal = 'idle';
  let doorOpen = 0;

  if (u < leg1EndTime) {
    const res = evalLeg(u, startS, def.cruiseSpeed, route.leg1AccelDur, route.leg1CruiseDur, route.leg1BrakeDur, false);
    centerS = res.s;
    speed = res.speed;
    phase = res.phase;
    signal = def.stopS !== undefined ? 'incoming' : 'idle';
  } else if (u < dwellEndTime) {
    centerS = def.stopS ?? endS;
    speed = 0;
    phase = 'dwell';
    const dtDwell = u - leg1EndTime;
    const openDelay = def.doorOpenDelay ?? 0.6;
    const trans = def.doorTransition ?? 1.1;
    const closeLead = def.doorCloseLead ?? 0.8;
    const closeStart = def.dwellDuration - closeLead - trans;
    if (dtDwell <= openDelay || dtDwell >= def.dwellDuration - closeLead) {
      doorOpen = 0;
    } else if (dtDwell < openDelay + trans) {
      doorOpen = smooth01((dtDwell - openDelay) / trans);
    } else if (dtDwell >= closeStart) {
      doorOpen = smooth01((def.dwellDuration - closeLead - dtDwell) / trans);
    } else {
      doorOpen = 1;
    }
    signal = dtDwell < closeStart - 0.6 ? 'boarding' : 'closing';
  } else if (u < leg2EndTime) {
    const res = evalLeg(
      u - dwellEndTime,
      route.leg2StartS,
      route.leg2Speed,
      route.leg2AccelDur,
      route.leg2CruiseDur,
      route.leg2BrakeDur,
      true,
    );
    centerS = res.s;
    speed = res.speed;
    phase = res.phase;
    signal = 'clear';
  } else {
    centerS = endS;
    speed = 0;
    phase = 'hidden';
    signal = 'idle';
  }

  const halfCount = (def.carriageCount - 1) * 0.5;
  let anyVisible = false;
  for (let i = 0; i < def.carriageCount; i++) {
    // Carriage 0 is the leading (front) car at highest s; last carriage trails behind.
    const carS = centerS + (halfCount - i) * carriagePitch;
    sampleCarriagePoseInto(route, carS, out.carriages[i]);
    if (out.carriages[i].visible) anyVisible = true;
  }
  if (!anyVisible) phase = 'hidden';

  out.phase = phase;
  out.signal = signal;
  out.centerS = centerS;
  out.speed = speed;
  out.doorOpen = speed > 1e-4 ? 0 : doorOpen;
  out.cyclePhase = u;
  out.period = period;
  return out;
}

export function sampleTransit(route: CompiledTransitRoute, time: number): TransitSample {
  return sampleTransitInto(route, time, createTransitSample(route));
}

// ---- Authored Shinkai Bay Transit Lines -----------------------------------------------------------------

function buildShutoPoints(): Vec3[] {
  const y = 11.55;
  const pts: Vec3[] = [];
  // East hidden block -> east portal mouth at (40, -61.5)
  for (let x = 145; x >= 40; x -= 5) pts.push([x, y, -61.5 + ((x - 40) / 105) * -0.5]);
  // Smooth cosine S-curve (40, -61.5) -> (0, -49.3)
  for (let i = 1; i <= 10; i++) {
    const t = i / 10;
    const x = 40 * (1 - t);
    const z = -61.5 + 12.2 * 0.5 * (1 - Math.cos(Math.PI * t));
    pts.push([x, y, z]);
  }
  // Parallel straight beside shinkaiOverpass (-49.3, clearing soundwall at -47.27 and wings at -51.2)
  for (let x = -6; x >= -132; x -= 6) pts.push([x, y, -49.3]);
  // Parallel 65° arc outside skywaySweeper around [-132, 60] at R = 109.3 m
  const deg2rad = Math.PI / 180;
  for (let deg = -92.5; deg >= -155; deg -= 2.5) {
    const a = deg * deg2rad;
    pts.push([-132 + 109.3 * Math.cos(a), y, 60 + 109.3 * Math.sin(a)]);
  }
  // Smooth 40° outward bend (R = 55 m around (-280.91, -9.43)) clearing harbourJump (x = -232)
  for (let deg = 27.5; deg <= 65; deg += 2.5) {
    const a = deg * deg2rad;
    pts.push([-280.91 + 55 * Math.cos(a), y, -9.43 + 55 * Math.sin(a)]);
  }
  // West straight into west portal & enclosed west gallery (angle +65° -> tangent (-sin 65, cos 65))
  const tx = -Math.sin(65 * deg2rad);
  const tz = Math.cos(65 * deg2rad);
  const bx = -280.91 + 55 * Math.cos(65 * deg2rad);
  const bz = -9.43 + 55 * Math.sin(65 * deg2rad);
  for (let d = 5; d <= 140; d += 5) {
    pts.push([bx + tx * d, y, bz + tz * d]);
  }
  return pts;
}

const NARU_DEF: TransitLineDef = {
  id: 'naru',
  name: 'Naru Central Express',
  points: [
    [400, 7.83, -435],
    [400, 7.83, -353],
    [400, 7.83, -336],
    [400, 7.83, -246],
    [400, 7.83, -102],
    [400, 7.83, -84],
    [400, 7.83, -3],
  ],
  startCoverS: 99,
  startClipS: 89,
  stopS: 189,
  endCoverS: 333,
  endClipS: 351,
  carriageCount: 4,
  carriageLength: 17.6,
  carriageGap: 0.9,
  carriageWidth: 3.16,
  carriageHeight: 3.55,
  bogieOffset: 5.8,
  phaseOffset: 18.0,
  accelDuration: 3.5,
  cruiseSpeed: 18,
  departSpeed: 22,
  brakeDuration: 5.0,
  dwellDuration: 9.0,
  doorOpenDelay: 0.7,
  doorTransition: 1.2,
  doorCloseLead: 0.9,
  recycleHold: 34.0 - 33.03282828282828,
};

const AKIBA_DEF: TransitLineDef = {
  id: 'akiba',
  name: 'Akiba Commuter Line',
  points: [
    [112, 14.02, -255],
    [112, 14.02, -191],
    [112, 14.02, -188],
    [112, 14.02, -146],
    [112, 14.02, -123],
    [112, 14.02, -110],
    [112, 14.02, -55],
  ],
  startCoverS: 67,
  startClipS: 64,
  endCoverS: 132,
  endClipS: 145,
  carriageCount: 4,
  carriageLength: 12.0,
  carriageGap: 0.7,
  carriageWidth: 2.98,
  carriageHeight: 3.35,
  bogieOffset: 4.0,
  phaseOffset: 10.6,
  accelDuration: 1.5,
  cruiseSpeed: 15,
  brakeDuration: 1.5,
  dwellDuration: 0,
  recycleHold: 16.0 - (1.5 + (172.05 - 31.95 - 22.5) / 15 + 1.5),
};

const SHUTO_POINTS = buildShutoPoints();

// Compute exact s at west portal mouth (-262, 41.4) dynamically so curve length changes stay consistent.
function measurePointsLength(pts: readonly Vec3[], upToIdx: number): number {
  let s = 0;
  for (let i = 1; i <= upToIdx && i < pts.length; i++) {
    s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
  }
  return s;
}

// Portal mouth is 10 m after the end of the 40° curve; clip is 22 m further inside the west gallery.
const shutoCurveEndIdx = SHUTO_POINTS.length - 29; // 28 points of 5 m straight = 140 m
const shutoCurveEndS = measurePointsLength(SHUTO_POINTS, shutoCurveEndIdx);
const shutoEndCoverS = shutoCurveEndS + 10;
const shutoEndClipS = shutoEndCoverS + 22;
const shutoHalfConsist = (5 * 16.5 + 4 * 0.6) * 0.5;
const shutoStartS = Math.min(102 - shutoHalfConsist - 4, 105 - shutoHalfConsist - 10);
const shutoEndS = Math.max(shutoEndClipS + shutoHalfConsist + 2, shutoEndCoverS + shutoHalfConsist + 10);
const shutoDist = shutoEndS - shutoStartS;
const shutoMotionDur = 2.0 + (shutoDist - 84) / 42 + 2.0;

const SHUTO_DEF: TransitLineDef = {
  id: 'shuto',
  name: 'Shuto Airport Express',
  points: SHUTO_POINTS,
  startCoverS: 105,
  startClipS: 102,
  endCoverS: shutoEndCoverS,
  endClipS: shutoEndClipS,
  carriageCount: 5,
  carriageLength: 16.5,
  carriageGap: 0.6,
  carriageWidth: 2.90,
  carriageHeight: 3.25,
  bogieOffset: 5.5,
  // Period = 15.0 s so competitive ~44 s laps (crossing Skyway at t = 23-28 s) reliably catch Shuto Express.
  phaseOffset: 9.5,
  accelDuration: 2.0,
  cruiseSpeed: 42,
  brakeDuration: 2.0,
  dwellDuration: 0,
  recycleHold: 15.0 - shutoMotionDur,
};

// World-space routes for the Shinkai city decorator.
export const SHINKAI_TRANSIT = {
  naru: compileTransitRoute(NARU_DEF),
  akiba: compileTransitRoute(AKIBA_DEF),
  shuto: compileTransitRoute(SHUTO_DEF),
} as const;
