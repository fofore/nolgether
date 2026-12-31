// 풍선이 나는 길. 저항이 빠르기에 비례하므로(a = -g - k·v) 자리와 빠르기가 식으로 바로 나온다:
// 떨어질 곳과 때를 미리 알고, 처음 값만 같으면 어느 화면에서나 같은 길이다.
import { AIR } from './numbers.js';

const { k, g } = AIR;
/** 가만히 떨어지는 빠르기 */
export const FALL = g / k;

/** @typedef {{ x: number, y: number, z: number }} Vec */
/** 날기 시작한 자리와 빠르기, 끝날 때까지 걸리는 시간 @typedef {{ x: number, y: number, z: number, vx: number, vy: number, vz: number, time: number }} Leg */

/** 1m/s로 시작한 것이 t초 동안 가는 길이 @param {number} t */
const run = (t) => (1 - Math.exp(-k * t)) / k;

/** from에서 time초 뒤에 (x, y, z)에 닿는 길 @param {Vec} from @param {number} x @param {number} y @param {number} z @param {number} time @returns {Leg} */
export function launch(from, x, y, z, time) {
  const s = run(time);
  return { x: from.x, y: from.y, z: from.z, vx: (x - from.x) / s, vy: (y - from.y + FALL * time) / s - FALL, vz: (z - from.z) / s, time };
}

/** t초 뒤의 자리 @template {Vec} T @param {Leg} l @param {number} t @param {T} out @returns {T} */
export function place(l, t, out) {
  const s = run(t);
  out.x = l.x + l.vx * s;
  out.y = l.y + (l.vy + FALL) * s - FALL * t;
  out.z = l.z + l.vz * s;
  return out;
}

/** t초 뒤의 빠르기 @template {Vec} T @param {Leg} l @param {number} t @param {T} out @returns {T} */
export function speed(l, t, out) {
  const e = Math.exp(-k * t);
  out.x = l.vx * e;
  out.y = (l.vy + FALL) * e - FALL;
  out.z = l.vz * e;
  return out;
}

/** 꼭대기에 닿는 때 @param {Leg} l */
export const peak = (l) => (l.vy > 0 ? Math.log(1 + l.vy / FALL) / k : 0);

/** 꼭대기의 높이 @param {Leg} l */
export function top(l) {
  const t = peak(l);
  return l.y + (l.vy + FALL) * run(t) - FALL * t;
}

/** 앞뒤로 z를 지나는 때. 안 지나면 -1 @param {Leg} l @param {number} z */
export function passes(l, z) {
  const s = l.vz === 0 ? -1 : (z - l.z) / l.vz;
  if (!(s >= 0 && s < 1 / k)) return -1;
  const t = -Math.log(1 - s * k) / k;
  return t <= l.time ? t : -1;
}

const ORIGIN = { x: 0, y: 0, z: 0 };
/** 높이 from에서 떠서 꼭대기 high를 찍고 높이 to에 닿기까지 걸리는 시간 @param {number} from @param {number} high @param {number} to */
export function timeFor(from, high, to) {
  let lo = 0.05;
  let hi = 6;
  ORIGIN.y = from;
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2;
    const l = launch(ORIGIN, 0, to, 0, mid);
    if (l.vy > 0 && top(l) > high) hi = mid;
    else lo = mid;
  }
  return lo;
}
