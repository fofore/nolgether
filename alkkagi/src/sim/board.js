// 판을 데이터로 적고 읽는 곳. 새 맵(얼음판, 구멍 뚫린 판, 섬과 다리)은 maps.js에 데이터만 더하면 된다.

/**
 * 네모(가운데와 가로세로) 또는 동그라미
 * @typedef {{ kind: 'rect', x: number, z: number, w: number, d: number } | { kind: 'circle', x: number, z: number, r: number }} Shape
 */
/** @typedef {{ x: number, z: number }} Spot */
/**
 * @typedef {object} BoardMap
 * @property {string} id
 * @property {string} name 화면에 보이는 이름
 * @property {Shape[]} solids 밟을 수 있는 곳 (여럿이면 합친 것)
 * @property {Shape[]} holes 뚫린 곳
 * @property {number} drag 미끄러움: 1 = 보통 나무, 0.2 = 얼음
 * @property {{ shape: Shape, drag: number }[]} patches 미끄러움이 다른 자리
 * @property {Spot[][]} starts 사람마다 돌이 놓이는 자리. 0번 사람이 +z 쪽
 */

/** @param {Shape} s @param {number} x @param {number} z */
export function inside(s, x, z) {
  const dx = x - s.x;
  const dz = z - s.z;
  if (s.kind === 'circle') return dx * dx + dz * dz <= s.r * s.r;
  return dx <= s.w / 2 && dx >= -s.w / 2 && dz <= s.d / 2 && dz >= -s.d / 2;
}

/** 돌의 가운데가 여기 있어도 안 떨어지는지 @param {BoardMap} map @param {number} x @param {number} z */
export function isSupported(map, x, z) {
  for (const h of map.holes) if (inside(h, x, z)) return false;
  for (const s of map.solids) if (inside(s, x, z)) return true;
  return false;
}

/** @param {BoardMap} map @param {number} x @param {number} z */
export function dragAt(map, x, z) {
  for (const p of map.patches) if (inside(p.shape, x, z)) return p.drag;
  return map.drag;
}

/** 여덟 방향. 삼각함수는 기기마다 끝자리가 다를 수 있어 숫자로 적어 둔다 */
const D = 0.7071067811865476;
const AROUND = [[1, 0], [D, D], [0, 1], [-D, D], [-1, 0], [-D, -D], [0, -1], [D, -D]]; // prettier-ignore

/** 어느 쪽으로 가면 가장 빨리 떨어지는지 (길이 1, 가까이에 끝이 없으면 0) @param {BoardMap} map @param {number} x @param {number} z @param {number} reach */
export function wayOut(map, x, z, reach) {
  let ox = 0;
  let oz = 0;
  for (const [ax, az] of AROUND) {
    if (isSupported(map, x + ax * reach, z + az * reach)) continue;
    ox += ax;
    oz += az;
  }
  const len = Math.sqrt(ox * ox + oz * oz);
  return len > 1e-6 ? { x: ox / len, z: oz / len } : { x: 0, z: 0 };
}

/** 판 끝까지 남은 거리 (max까지만 잰다) @param {BoardMap} map @param {number} x @param {number} z @param {number} max */
export function room(map, x, z, max) {
  for (let k = 1; k <= 5; k++) {
    const r = (max * k) / 5;
    for (const [ax, az] of AROUND) if (!isSupported(map, x + ax * r, z + az * r)) return (max * (k - 1)) / 5;
  }
  return max;
}

/** 판을 모두 감싸는 네모 @param {BoardMap} map */
export function bounds(map) {
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const s of map.solids) {
    const w = s.kind === 'circle' ? s.r : s.w / 2;
    const d = s.kind === 'circle' ? s.r : s.d / 2;
    x0 = Math.min(x0, s.x - w);
    x1 = Math.max(x1, s.x + w);
    z0 = Math.min(z0, s.z - d);
    z1 = Math.max(z1, s.z + d);
  }
  return { x0, x1, z0, z1 };
}
