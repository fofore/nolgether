// 손짓 하나 → 떨어질 곳과 걸리는 시간. 폰의 톡과 밀기, VR의 손, 컴퓨터의 장갑이 모두 여기를 지나므로 가장 센 힘이 누구에게나 같다.
// 셈은 모두 "내 쪽이 +z"인 눈으로 한다. 1번 편은 match.js가 반 바퀴 돌려서 넣고 돌려서 꺼낸다.
import { launch, passes, place, timeFor } from './air.js';
import { BALL, NET, SHOT } from './numbers.js';

/**
 * 손짓. tap: 톡 띄우기. dx, dz = 어느 쪽으로 흘려 띄울지 (-1~1, 앞이 -z). push: 밀기. (dx, dz) = 민 쪽(길이 1), power 0~1
 * @typedef {{ kind: 'tap' | 'push', dx: number, dz: number, power: number }} Touch
 */
/** 'tap' 톡, 'keep' 내 쪽에서 옆이나 뒤로, 'over' 넘기기, 'smash' 내리치기 @typedef {'tap' | 'keep' | 'over' | 'smash'} Kind */
/** @typedef {{ kind: Kind, power: number, x: number, z: number, time: number }} Aim */
/** @typedef {import('./air.js').Vec} Vec */

const { min, max, abs, hypot } = Math;
/** @param {number} v @param {number} lo @param {number} hi */
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
/** @param {number} a @param {number} b @param {number} k */
const mix = (a, b, k) => a + (b - a) * k;
const at = { x: 0, y: 0, z: 0 };

/** 그물 위를 지날 때 풍선 가운데가 그물보다 얼마나 높은지 @param {Vec} from @param {number} x @param {number} z @param {number} time */
function above(from, x, z, time) {
  const l = launch(from, x, BALL.r, z, time);
  const t = passes(l, 0);
  return t < 0 ? 9 : place(l, t, at).y - NET.h;
}

/** 지금 여기서 내리칠 수 있는지: 그물 너머로 빠르게 꽂힐 만큼 높고 가깝다 @param {Vec} from 내 쪽이 +z @param {number} used 벌써 친 번수 */
export function canSmash(from, used) {
  const { back, fast, far, graze } = SHOT.smash;
  return used > 0 && from.z <= back && from.z > 0 && above(from, from.x, -far, fast) >= BALL.r * graze;
}

/** 그물 위를 넘게 고친다: 먼저 더 높이, 그래도 안 되면 더 가까이. @param {Vec} from @param {number} x @param {number} z @param {number} time @param {Kind} kind @param {number} power @returns {Aim} */
function over(from, x, z, time, kind, power) {
  const need = BALL.r + SHOT.over.air;
  // 높이 뜨지 않게, 그러나 그물이 먼저
  const most = max(time, 2.2);
  time = min(time, max(0.7, timeFor(from.y, max(SHOT.ceiling, from.y + 0.01), BALL.r)));
  if (above(from, x, z, time) >= need) return { kind, power, x, z, time };
  if (above(from, x, z, most) < need) {
    let [lo, hi] = [z, -SHOT.near];
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      if (above(from, x, mid, most) < need) lo = mid;
      else hi = mid;
    }
    z = hi;
  }
  let [lo, hi] = [time, most];
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (above(from, x, z, mid) < need) lo = mid;
    else hi = mid;
  }
  return { kind, power, x, z, time: hi };
}

/** 내리치기: 세게 칠수록 빠르고 깊다. 낮으면 더 깊이, 그래도 낮으면 조금 느리게. 그물 위를 살짝 스치는 것까지는 그대로 둔다 @param {Vec} from @param {number} slope @param {number} power @returns {Aim} */
function smash(from, slope, power) {
  const { smash: s, side } = SHOT;
  const k = clamp((power - s.from) / (1 - s.from), 0, 1);
  const need = BALL.r + 0.004;
  let z = -mix(s.near, s.far, k);
  let time = mix(s.slow, s.fast, k);
  const x = (/** @type {number} */ to) => clamp(from.x + slope * (from.z - to), -side, side);
  for (let i = 0; i < 6 && above(from, x(z), z, time) < need && z > -s.far; i++) z = max(-s.far, z - 0.03);
  for (let i = 0; i < 6 && above(from, x(z), z, time) < BALL.r * s.graze; i++) time += 0.05;
  return { kind: 'smash', power, x: x(z), z, time };
}

/** 손짓이 어떤 공이 되는지 @param {Vec} from 풍선의 자리 (내 쪽이 +z) @param {number} used 내가 벌써 친 번수 @param {boolean} last 마지막 번인지 (어떻게 쳐도 넘어간다) @param {Touch} touch @returns {Aim} */
export function aim(from, used, last, touch) {
  const { side, near, far } = SHOT;
  const power = clamp(touch.power, 0, 1);
  const forward = -touch.dz;
  if (touch.kind === 'push' && (forward >= SHOT.forward || last)) {
    const slope = touch.dx / max(SHOT.forward, abs(forward));
    if (forward >= SHOT.forward && power >= SHOT.smash.from && canSmash(from, used)) return smash(from, slope, power);
    const { over: o } = SHOT;
    const z = -mix(o.near, o.far, power);
    return over(from, clamp(from.x + slope * (from.z - z), -side, side), z, mix(o.slow, o.fast, power), 'over', power);
  }
  if (last) return over(from, clamp(from.x + touch.dx * 0.2, -side, side), -0.32, 1.8, 'over', 0.3);
  if (touch.kind === 'push') {
    const { keep: o } = SHOT;
    const len = mix(o.least, o.most, power) / (hypot(touch.dx, touch.dz) || 1);
    return { kind: 'keep', power, x: clamp(from.x + touch.dx * len, -side, side), z: clamp(from.z + touch.dz * len, near, far), time: rise(from.y, o.top) };
  }
  const { tap } = SHOT;
  return { kind: 'tap', power, x: clamp(from.x + touch.dx * tap.side, -side, side), z: clamp(from.z - tap.ahead + touch.dz * tap.ahead, near, far), time: rise(from.y, tap.top) };
}

/** @param {number} y @param {number} high */
const rise = (y, high) => timeFor(y, min(SHOT.ceiling, max(high, y + SHOT.tap.rise)), BALL.r);

/** 이 길이 그물 위를 스치는 때와, 스친 뒤의 길. 안 닿으면 null. 그물 밑으로는 아무도 못 치므로(over, smash) 언제나 넘어가서 바로 너머에 떨어진다 @param {import('./air.js').Leg} l @returns {{ at: number, next: import('./air.js').Leg } | null} */
export function brush(l) {
  const cross = passes(l, 0);
  if (cross < 0) return null;
  const y = place(l, cross, at).y - NET.h;
  if (y >= BALL.r) return null;
  const from = l.vz > 0 ? -1 : 1;
  // 풍선의 겉이 그물(위 끝 또는 그 아래의 면)에 처음 닿는 때
  const gap = (/** @type {number} */ t) => {
    place(l, t, at);
    return at.y > NET.h ? hypot(at.z, at.y - NET.h) - BALL.r : abs(at.z) - BALL.r;
  };
  let [lo, hi] = [0, cross];
  if (gap(0) <= 0) hi = 0;
  for (let i = 0; i < 20 && hi > 0; i++) {
    const mid = (lo + hi) / 2;
    if (gap(mid) > 0) lo = mid;
    else hi = mid;
  }
  const { z, time } = SHOT.graze;
  const start = place(l, hi, { x: 0, y: 0, z: 0 });
  const x = clamp(start.x + l.vx * 0.05, -SHOT.side, SHOT.side);
  return { at: hi, next: launch(start, x, BALL.r, -from * z, time) };
}

