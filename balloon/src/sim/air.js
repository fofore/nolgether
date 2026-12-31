// 풍선이 나는 길. 저항이 빠르기에 비례하므로(a = -g - k·v) 자리와 빠르기가 식으로 바로 나온다:
// 떨어질 곳과 때를 미리 알고, 처음 값만 같으면 어느 화면에서나 같은 길이다.
// 회전도 식으로 풀린다: 옆 회전은 옆으로 미는 일정한 힘(그 힘에 밀려 끝내 흐르게 되는 빠르기가 w), 윗 회전은 그 길만의 센 중력(fall).
import { AIR, BALL } from './numbers.js';

const { k, g } = AIR;
/** 가만히 떨어지는 빠르기 */
export const FALL = g / k;

/** @typedef {{ x: number, y: number, z: number }} Vec */
/** 날기 시작한 자리와 빠르기, 끝날 때까지 걸리는 시간. w = 옆으로 흐르는 빠르기, fall = 떨어지는 빠르기 (없으면 안 도는 풍선) @typedef {{ x: number, y: number, z: number, vx: number, vy: number, vz: number, time: number, w?: number, fall?: number }} Leg */

/** 1m/s로 시작한 것이 t초 동안 가는 길이 @param {number} t */
const run = (t) => (1 - Math.exp(-k * t)) / k;

/** time초 동안 옆으로 bend만큼 휘게 하는 w @param {number} bend @param {number} time */
export const drift = (bend, time) => bend / (time - run(time));

/** from에서 time초 뒤에 (x, y, z)에 닿는 길 @param {Vec} from @param {number} x @param {number} y @param {number} z @param {number} time @param {number} [w] @param {number} [fall] @returns {Leg} */
export function launch(from, x, y, z, time, w = 0, fall = FALL) {
  const s = run(time);
  return { x: from.x, y: from.y, z: from.z, vx: (x - from.x - w * time) / s + w, vy: (y - from.y + fall * time) / s - fall, vz: (z - from.z) / s, time, w, fall };
}

/** t초 뒤의 자리 @template {Vec} T @param {Leg} l @param {number} t @param {T} out @returns {T} */
export function place(l, t, out) {
  const s = run(t);
  const { w = 0, fall = FALL } = l;
  out.x = l.x + (l.vx - w) * s + w * t;
  out.y = l.y + (l.vy + fall) * s - fall * t;
  out.z = l.z + l.vz * s;
  return out;
}

/** t초 뒤의 빠르기 @template {Vec} T @param {Leg} l @param {number} t @param {T} out @returns {T} */
export function speed(l, t, out) {
  const e = Math.exp(-k * t);
  const { w = 0, fall = FALL } = l;
  out.x = (l.vx - w) * e + w;
  out.y = (l.vy + fall) * e - fall;
  out.z = l.vz * e;
  return out;
}

/** 꼭대기에 닿는 때 @param {Leg} l */
export const peak = (l) => (l.vy > 0 ? Math.log(1 + l.vy / (l.fall ?? FALL)) / k : 0);

/** 꼭대기의 높이 @param {Leg} l */
export function top(l) {
  const t = peak(l);
  const { fall = FALL } = l;
  return l.y + (l.vy + fall) * run(t) - fall * t;
}

const P = { x: 0, y: 0, z: 0 };
const Q = { x: 0, y: 0, z: 0 };
/**
 * 때 now까지만 돌고 거기서부터 회전이 없다면 때 t에 있을 자리. 사람의 눈이 짐작하는 길이다:
 * 떨어질 곳의 표시도, 컴퓨터도, 사람의 흉내도 이 식 하나로 속는다. t가 끝까지면(null) 떨어질 자리
 * @template {Vec} T @param {Leg} l @param {number} now @param {number | null} t @param {T} out @returns {T}
 */
export function guess(l, now, t, out) {
  place(l, now, P);
  speed(l, now, Q);
  let left = (t ?? l.time) - now;
  if (t === null && (l.fall ?? FALL) !== FALL) {
    // 보통으로 떨어지면 언제 닿을지: 위에서부터(또는 아래에서부터) 한쪽으로만 다가가는 뉴턴의 셈
    const a = Q.y + FALL;
    left = a > 0 ? (P.y - BALL.r + a / k) / FALL : 0;
    for (let i = 0; i < 9; i++) left = Math.max(0, left + (P.y - BALL.r + a * run(left) - FALL * left) / (FALL - a * Math.exp(-k * left) || 1));
  }
  const s = run(left);
  out.x = P.x + Q.x * s;
  out.y = t === null ? BALL.r : Math.max(BALL.r, P.y + (Q.y + FALL) * s - FALL * left);
  out.z = P.z + Q.z * s;
  return out;
}

/** 앞뒤로 z를 지나는 때. 안 지나면 -1 @param {Leg} l @param {number} z */
export function passes(l, z) {
  const s = l.vz === 0 ? -1 : (z - l.z) / l.vz;
  if (!(s >= 0 && s < 1 / k)) return -1;
  const t = -Math.log(1 - s * k) / k;
  return t <= l.time ? t : -1;
}

const ORIGIN = { x: 0, y: 0, z: 0 };
/** 높이 from에서 떠서 꼭대기 high를 찍고 높이 to에 닿기까지 걸리는 시간 @param {number} from @param {number} high @param {number} to @param {number} [fall] */
export function timeFor(from, high, to, fall = FALL) {
  let lo = 0.05;
  let hi = 6;
  ORIGIN.y = from;
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2;
    const l = launch(ORIGIN, 0, to, 0, mid, 0, fall);
    if (l.vy > 0 && top(l) > high) hi = mid;
    else lo = mid;
  }
  return lo;
}
