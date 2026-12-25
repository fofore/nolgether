// 씨앗이 같으면 언제나 같은 차례로 나오는 무작위 수. 어디까지 뽑았는지가 판 안에 적혀 있어 판을 옮겨도 이어진다.

/** 0 이상 1 미만 @param {{ rng: number }} b */
export function rand(b) {
  b.rng = (b.rng + 0x6d2b79f5) >>> 0;
  let t = b.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** 0 이상 n 미만의 정수 @param {{ rng: number }} b @param {number} n */
export const pick = (b, n) => Math.floor(rand(b) * n);
