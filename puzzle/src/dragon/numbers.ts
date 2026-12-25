// 용 견본의 숫자. 길이는 방의 미터(판 안의 자리: 가운데가 0, 책상이 0, +z가 사람 쪽), 시간은 초.
export const COLS = 7;
export const ROWS = 8;
/** 한 칸. 판은 모두 합쳐 40 x 45cm */
export const CELL = 0.05; // 임시값
export const BOARD = { top: 0.022, rim: 0.022, round: 0.02 } as const;
export const HALF_W = (COLS * CELL) / 2;
export const HALF_D = (ROWS * CELL) / 2;

export const cellX = (c: number): number => (c - (COLS - 1) / 2) * CELL;
export const cellZ = (r: number): number => (r - (ROWS - 1) / 2) * CELL;

/** 용 모델의 1 = 이만큼. 목 지름이 0.74이므로 몸통 지름은 4cm 남짓 */
export const DRAGON = { scale: 0.052, mini: 0.0165, length: 12.6 } as const; // 임시값

/** 한 번 나타나는 동안의 때 (초) */
export const BEAT = {
  /** 꿈틀대다가 이때 솟는다 */
  burst: 0.42,
  /** 고개를 돌려 사람 쪽으로 으르렁 */
  roar: 0.84,
  /** 빛이 첫 칸에 닿고, 끝 칸을 지난다 */
  shine: 0.99,
  shone: 1.48,
  /** 빛이 되어 흩어진다 */
  fade: 1.93,
  gone: 2.4,
  /** 새 동물이 떨어진다 */
  drop: 2.2,
  end: 3.3,
} as const; // 임시값

/** 동물 하나가 빛이 되어 가는 동안 (닿은 때부터, 초) */
export const SOUL = { bright: 0.13, shrink: 0.24, light: 0.52, spin: 8.5, wide: 0.052 } as const; // 임시값

export type Way = 'row' | 'col';

export const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
export const smooth = (a: number, b: number, x: number): number => {
  const k = clamp((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
/** 씨앗 있는 난수: 언제 찍어도 같은 장면 */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
