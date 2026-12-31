// 손짓 하나 → 떨어질 곳과 걸리는 시간. 폰의 톡과 밀기, VR의 손, 컴퓨터의 장갑이 모두 여기를 지나므로 가장 센 힘이 누구에게나 같다.
// 셈은 모두 "내 쪽이 +z"인 눈으로 한다. 1번 편은 match.js가 반 바퀴 돌려서 넣고 돌려서 꺼낸다.
import { FALL, launch, passes, place, timeFor } from './air.js';
import { AIR, BALL, NET, SHOT, SPIN } from './numbers.js';

/**
 * 손짓. tap: 톡 띄우기. dx, dz = 어느 쪽으로 흘려 띄울지 (-1~1, 앞이 -z). push: 밀기. (dx, dz) = 민 쪽(길이 1), power 0~1
 * side = 민 쪽을 보고 풍선의 오른쪽(+)이나 왼쪽(-)을 친 정도 -1~1, top = 위쪽을 친 정도 0~1. 없으면 가운데
 * @typedef {{ kind: 'tap' | 'push', dx: number, dz: number, power: number, side?: number, top?: number }} Touch
 */
/** 'tap' 톡, 'keep' 내 쪽에서 옆이나 뒤로, 'over' 넘기기, 'smash' 내리치기 @typedef {'tap' | 'keep' | 'over' | 'smash'} Kind */
/** bend = 옆으로 휘는 길이(m), dive = 윗 회전의 세기 0~1 @typedef {{ bend: number, dive: number }} Spin */
/** @typedef {{ kind: Kind, power: number, x: number, z: number, time: number } & Spin} Aim */
/** @typedef {import('./air.js').Vec} Vec */

const { min, max, abs, hypot } = Math;
/** @param {number} v @param {number} lo @param {number} hi */
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
/** @param {number} a @param {number} b @param {number} k */
const mix = (a, b, k) => a + (b - a) * k;
const at = { x: 0, y: 0, z: 0 };
/** 안 도는 풍선 @type {Spin} */
export const STILL = { bend: 0, dive: 0 };
/** 윗 회전의 세기 → 떨어지는 빠르기 @param {number} dive */
export const heavy = (dive) => mix(FALL, SPIN.dive / AIR.k, dive);

/** 그물 위를 지날 때 풍선 가운데가 그물보다 얼마나 높은지 @param {Vec} from @param {number} x @param {number} z @param {number} time @param {number} [dive] */
function above(from, x, z, time, dive = 0) {
  const l = launch(from, x, BALL.r, z, time, 0, heavy(dive));
  const t = passes(l, 0);
  return t < 0 ? 9 : place(l, t, at).y - NET.h;
}

/** 지금 여기서 내리칠 수 있는지: 그물 너머로 빠르게 꽂힐 만큼 높고 가깝다 @param {Vec} from 내 쪽이 +z @param {number} used 벌써 친 번수 @param {number} [top] 위를 친 정도: 반만 걸려도 조금 더 멀리서 */
export function canSmash(from, used, top = 0) {
  const { back, fast, far, graze } = SHOT.smash;
  if (!(used > 0 && from.z > 0 && from.z <= mix(back, SPIN.reach, min(1, top * 2)))) return false;
  near.x = from.x;
  near.y = from.y;
  near.z = min(from.z, back); // 멀리서도 높이는 똑같이 높아야 한다
  return above(near, from.x, -far, fast) >= BALL.r * graze;
}
const near = { x: 0, y: 0, z: 0 };

/** 그물 위를 넘게 고친다: 먼저 더 높이, 그래도 안 되면 더 가까이. @param {Vec} from @param {number} x @param {number} z @param {number} time @returns {{ z: number, time: number }} */
function over(from, x, z, time) {
  const need = BALL.r + SHOT.over.air;
  // 높이 뜨지 않게, 그러나 그물이 먼저
  const most = max(time, 2.2);
  time = min(time, max(0.7, timeFor(from.y, max(SHOT.ceiling, from.y + 0.01), BALL.r)));
  if (above(from, x, z, time) >= need) return { z, time };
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
  return { z, time: hi };
}

/** 넘기기의 윗 회전: 걸리는 시간은 그대로 두고, 천장에 닿지 않는 만큼만 세게 떨어지게 한다. 살살 띄운 것은 이미 천장까지 가므로 거의 안 걸린다 @param {Vec} from @param {number} time @param {number} top */
function roll(from, time, top) {
  if (top <= 0) return 0;
  const high = max(mix(SHOT.ceiling, SPIN.ceiling, top), from.y + 0.01);
  const fits = (/** @type {number} */ d) => timeFor(from.y, high, BALL.r, heavy(d)) >= time;
  if (fits(top)) return top;
  let [lo, hi] = [0, top];
  for (let i = 0; i < 9; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** 옆 회전: to = 곧게 갔으면 떨어질 x. 휜 만큼 옮겨 떨어지고, 코트를 벗어나면 처음 날아가는 쪽을 틀어서라도 휘는 길이는 지킨다 @param {number} to @param {number} side */
function curve(to, side) {
  const bend = side ? -side * SPIN.bend : 0;
  const wide = side ? SPIN.wide : SHOT.side;
  return { x: clamp(clamp(to, -wide, wide) + bend, -SHOT.side, SHOT.side), bend };
}

/** 친 자리와 세기 → 걸리는 회전 @param {Touch} touch @param {number} power */
function twist(touch, power) {
  const k = clamp((power - SPIN.soft) / (SPIN.firm - SPIN.soft), 0, 1);
  const side = clamp(touch.side ?? 0, -1, 1) * k;
  const top = clamp(touch.top ?? 0, 0, 1) * k;
  const both = max(1, hypot(side, top));
  return { side: side / both, top: top / both };
}

/** 내리치기: 세게 칠수록 빠르고 깊다. 돌면 그만큼 느리고, 위를 치면 얕다. 낮으면 더 깊이, 그래도 낮으면 조금 느리게. 그물 위를 살짝 스치는 것까지는 그대로 둔다 @param {Vec} from @param {number} slope @param {number} power @param {{ side: number, top: number }} spin @param {number} kick @returns {Aim} */
function smash(from, slope, power, { side, top }, kick) {
  const { smash: s } = SHOT;
  const k = clamp((power - s.from) / (1 - s.from), 0, 1);
  const need = BALL.r + 0.004;
  let z = -mix(s.near, s.far, k) + SPIN.short * top;
  let time = mix(s.slow, s.fast, k) + SPIN.slow * abs(side) + SPIN.heavy * top;
  for (let i = 0; i < 6 && above(from, 0, z, time, top) < need && z > -s.far; i++) z = max(-s.far, z - 0.03);
  for (let i = 0; i < 6 && above(from, 0, z, time, top) < BALL.r * s.graze; i++) time += 0.05;
  const { x, bend } = curve(from.x + slope * (from.z - z) + kick, side);
  return { kind: 'smash', power, x, z, time, bend, dive: top };
}

/** 손짓이 어떤 공이 되는지 @param {Vec} from 풍선의 자리 (내 쪽이 +z) @param {number} used 내가 벌써 친 번수 @param {boolean} last 마지막 번인지 (어떻게 쳐도 넘어간다) @param {Touch} touch @param {Spin} [got] 받은 풍선이 돌고 있으면: 도는 쪽으로 조금 튄다 @returns {Aim} */
export function aim(from, used, last, touch, got = STILL) {
  const { side, near, far } = SHOT;
  const power = clamp(touch.power, 0, 1);
  const forward = -touch.dz;
  const kick = clamp(got.bend / SPIN.bend, -1, 1) * SPIN.kick;
  if (touch.kind === 'push' && (forward >= SHOT.forward || last)) {
    const slope = touch.dx / max(SHOT.forward, abs(forward));
    const spin = forward >= SHOT.forward ? twist(touch, power) : NONE;
    if (forward >= SHOT.forward && power >= SHOT.smash.from && canSmash(from, used, spin.top)) return smash(from, slope, power, spin, kick);
    const { over: o } = SHOT;
    const deep = -mix(o.near, o.far, power);
    const { x, bend } = curve(from.x + slope * (from.z - deep) + kick, spin.side);
    const { z, time } = over(from, x, deep, mix(o.slow, o.fast, power));
    return { kind: 'over', power, x, z, time, bend, dive: roll(from, time, spin.top) };
  }
  if (last) {
    const x = clamp(from.x + touch.dx * 0.2 + kick, -side, side);
    return { kind: 'over', power: 0.3, x, ...over(from, x, -0.32, 1.8), ...STILL };
  }
  if (touch.kind === 'push') {
    const { keep: o } = SHOT;
    const len = mix(o.least, o.most, power) / (hypot(touch.dx, touch.dz) || 1);
    return { kind: 'keep', power, x: clamp(from.x + touch.dx * len + kick, -side, side), z: clamp(from.z + touch.dz * len, near, far), time: rise(from.y, o.top), ...STILL };
  }
  const { tap } = SHOT;
  return { kind: 'tap', power, x: clamp(from.x + touch.dx * tap.side + kick, -side, side), z: clamp(from.z - tap.ahead + touch.dz * tap.ahead, near, far), time: rise(from.y, tap.top - SPIN.low * got.dive), ...STILL };
}
const NONE = { side: 0, top: 0 };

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

