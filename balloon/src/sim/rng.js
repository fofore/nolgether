// 씨앗이 같으면 언제나 같은 차례로 나오는 무작위 수 (0 이상 1 미만).
/** @typedef {() => number} Rng */

/** @param {number} seed @returns {Rng} */
export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 0 둘레에 모이는 수 (대략 -3~3, 퍼짐 1) @param {Rng} rng */
export function spread(rng) {
  let s = 0;
  for (let i = 0; i < 6; i++) s += rng();
  return (s - 3) * 1.4142135623730951;
}
