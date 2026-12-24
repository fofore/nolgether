// 돌 하나를 튕긴 뒤 모두 멈출 때까지의 계산. 같은 것을 넣으면 언제나 같은 답이 나온다.
// 더하기, 빼기, 곱하기, 나누기, 제곱근만 쓴다: 어느 기기에서나 끝자리까지 같다 (hypot, sin 같은 것은 기기마다 다를 수 있다).
import { dragAt, isSupported } from './board.js';
import { PHYS, STONE } from './numbers.js';

/** @typedef {{ id: number, owner: number, x: number, z: number, on: boolean }} Stone 돌 하나. on = 판 위에 있음 */
/** 부딪힘. speed = 맞부딪힌 빠르기, graze = 스치며 돌아간 정도(부호는 방향) @typedef {{ type: 'hit', t: number, a: number, b: number, speed: number, graze: number, x: number, z: number }} HitEvent */
/** 떨어짐 @typedef {{ type: 'fall', t: number, id: number, x: number, z: number, vx: number, vz: number }} FallEvent */
/** @typedef {HitEvent | FallEvent} RollEvent */
/**
 * 화면이 그대로 다시 보여 줄 기록. frames[n]은 [x0, z0, x1, z1, …] (돌 번호 차례)
 * @typedef {{ hz: number, frames: number[][], events: RollEvent[], time: number }} Roll
 */

const N = 64;
const X = new Float64Array(N);
const Z = new Float64Array(N);
const VX = new Float64Array(N);
const VZ = new Float64Array(N);
const ON = new Uint8Array(N);

/** 세기 0~1 → 처음 빠르기 @param {number} power */
export const speedOf = (power) => PHYS.slowest + (PHYS.fastest - PHYS.slowest) * power;

/**
 * @param {import('./board.js').BoardMap} map
 * @param {readonly Stone[]} stones
 * @param {number} shooter 튕길 돌이 stones의 몇 번째인지
 * @param {number} dx 방향 (길이 1)
 * @param {number} dz
 * @param {number} power 0~1
 * @param {Roll | null} roll 기록을 담을 곳. 없으면 계산만 한다 (컴퓨터가 여러 수를 따져 볼 때)
 * @returns {Stone[]} 모두 멈춘 뒤의 돌들
 */
export function run(map, stones, shooter, dx, dz, power, roll) {
  const n = stones.length;
  for (let i = 0; i < n; i++) {
    const s = stones[i];
    X[i] = s.x;
    Z[i] = s.z;
    VX[i] = VZ[i] = 0;
    ON[i] = s.on ? 1 : 0;
  }
  const v = speedOf(power);
  VX[shooter] = dx * v;
  VZ[shooter] = dz * v;

  const dt = 1 / PHYS.hz;
  const wide = STONE.r * 2;
  const wide2 = wide * wide;
  const most = PHYS.longest * PHYS.hz;
  const snap = () => {
    if (!roll) return;
    const f = new Array(n * 2);
    for (let i = 0; i < n; i++) {
      f[i * 2] = X[i];
      f[i * 2 + 1] = Z[i];
    }
    roll.frames.push(f);
  };
  snap();

  let step = 0;
  for (let moving = true; moving && step < most; ) {
    step++;
    moving = false;
    // 미끄러지기
    for (let i = 0; i < n; i++) {
      if (!ON[i] || (VX[i] === 0 && VZ[i] === 0)) continue;
      const fast = Math.sqrt(VX[i] * VX[i] + VZ[i] * VZ[i]);
      const less = PHYS.drag * dragAt(map, X[i], Z[i]) * dt;
      if (fast <= less) {
        VX[i] = VZ[i] = 0;
        continue;
      }
      const k = (fast - less) / fast;
      VX[i] *= k;
      VZ[i] *= k;
      X[i] += VX[i] * dt;
      Z[i] += VZ[i] * dt;
      moving = true;
    }
    if (!moving) break;

    // 부딪히기: 겹친 만큼 시간을 되감아 꼭 닿은 순간에 튕기고, 남은 시간을 새 방향으로 마저 간다
    for (let pass = 0; pass < 4; pass++) {
      let touched = false;
      for (let i = 0; i < n; i++) {
        if (!ON[i]) continue;
        for (let j = i + 1; j < n; j++) {
          if (!ON[j]) continue;
          let px = X[j] - X[i];
          let pz = Z[j] - Z[i];
          const pp = px * px + pz * pz;
          if (pp >= wide2) continue;
          const rx = VX[j] - VX[i];
          const rz = VZ[j] - VZ[i];
          const pv = px * rx + pz * rz;
          if (pv >= 0) {
            // 이미 멀어지는 중이면 살짝 떼어 놓기만
            const len = Math.sqrt(pp);
            if (wide - len < 1e-9) continue;
            const push = (wide - len) / 2 + 1e-10;
            const ux = len > 1e-9 ? px / len : 1;
            const uz = len > 1e-9 ? pz / len : 0;
            X[i] -= ux * push;
            Z[i] -= uz * push;
            X[j] += ux * push;
            Z[j] += uz * push;
            touched = true;
            continue;
          }
          const vv = rx * rx + rz * rz;
          let back = (pv + Math.sqrt(pv * pv - vv * (pp - wide2))) / vv;
          if (back > dt) back = dt;
          X[i] -= VX[i] * back;
          Z[i] -= VZ[i] * back;
          X[j] -= VX[j] * back;
          Z[j] -= VZ[j] * back;
          px = X[j] - X[i];
          pz = Z[j] - Z[i];
          const len = Math.sqrt(px * px + pz * pz);
          const ux = px / len;
          const uz = pz / len;
          const hit = -(rx * ux + rz * uz);
          const j2 = ((1 + PHYS.bounce) / 2) * hit;
          VX[i] -= ux * j2;
          VZ[i] -= uz * j2;
          VX[j] += ux * j2;
          VZ[j] += uz * j2;
          X[i] += VX[i] * back;
          Z[i] += VZ[i] * back;
          X[j] += VX[j] * back;
          Z[j] += VZ[j] * back;
          touched = true;
          if (roll && hit > 0.01) {
            roll.events.push({ type: 'hit', t: step * dt - back, a: stones[i].id, b: stones[j].id, speed: hit, graze: rx * -uz + rz * ux, x: X[i] + (px / 2), z: Z[i] + (pz / 2) });
          }
        }
      }
      if (!touched) break;
    }

    // 떨어지기: 돌의 가운데가 판을 벗어나면
    for (let i = 0; i < n; i++) {
      if (!ON[i] || isSupported(map, X[i], Z[i])) continue;
      ON[i] = 0;
      if (roll) roll.events.push({ type: 'fall', t: step * dt, id: stones[i].id, x: X[i], z: Z[i], vx: VX[i], vz: VZ[i] });
      VX[i] = VZ[i] = 0;
    }
    if (step % PHYS.every === 0) snap();
  }
  snap();
  if (roll) {
    roll.time = (roll.frames.length - 1) / roll.hz;
    roll.events.sort((a, b) => a.t - b.t);
  }
  return stones.map((s, i) => ({ id: s.id, owner: s.owner, x: X[i], z: Z[i], on: ON[i] === 1 }));
}

/** @returns {Roll} */
export const newRoll = () => ({ hz: PHYS.hz / PHYS.every, frames: [], events: [], time: 0 });
