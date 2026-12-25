// 손이 어디에 있는지를 바구니 칸으로 바꾸고, 무엇을 집을 수 있는지와 어느 칸에 놓을지를 고른다. three를 모르는 셈만 있어서 따로 시험한다.
import { BASKET, RULES } from '../numbers.js';
import { OUTER } from '../view/layout.ts';
import { CARRY, CELL, STEADY, type InputKind } from './feel.ts';
import { OneEuro3 } from './one-euro.ts';

export interface Spot {
  x: number;
  y: number;
  z: number;
}

const { abs, exp, hypot } = Math;
const { w: W, h: H } = BASKET;
/** 바구니의 밑: 책상에 닿는 높이 */
export const FOOT = OUTER.bottom;
/** 기다리는 동물의 자리 */
export const HOME = { y: H + RULES.dropFrom, z: 0.5 };

/** 바구니의 자리(place.ts, 미터) → 바구니 칸 */
export const toCell = (v: Spot, out: Spot = { x: 0, y: 0, z: 0 }): Spot => {
  out.x = v.x / CELL + W / 2;
  out.y = v.y / CELL + FOOT;
  out.z = v.z / CELL;
  return out;
};

/** 바구니를 줄여도 손은 그대로다: 손끝 둘레의 넉넉함은 방의 길이로 센다 (줄이면 칸으로는 넓어진다) */
const wide = (size: number): number => 1 / Math.min(1, size);
/** 바구니 위의 허공: 여기서 꼬집으면 기다리던 동물이 손으로 온다 */
export function above(c: Spot, size = 1): boolean {
  const k = wide(size);
  return abs(c.x - W / 2) < W / 2 + 1.3 * k && c.y > H + 0.85 && c.y < H + 1.6 + 4 * k && c.z > 0.5 - 3.3 * k && c.z < 0.5 + 3.3 * k;
}
/** 손끝이 기다리는 동물에 닿았는가. r = 동물의 반지름 */
export const touches = (c: Spot, x: number, r: number, size = 1): boolean => hypot(c.x - x, c.y - HOME.y, c.z - HOME.z) < r + wide(size);

/**
 * 광선이 바구니의 가운데 면(기다리는 동물부터 바닥까지)에 닿는 곳. off = 그 면에서 벗어난 길이 (칸).
 * 옆에서 보아 면을 가로지르면 바로 그 점이고, 비켜 가면 가장 가까운 끝에서의 점이다: 바구니를 기울이거나 위에서 가리켜도 언제나 고를 수 있다
 */
export function beam(o: Spot, d: Spot): (Spot & { off: number }) | null {
  const [low, high] = [0, HOME.y + 1.5];
  const flat = d.y * d.y + d.z * d.z;
  if (flat < 0.02 * (flat + d.x * d.x)) return null; // 옆으로 나란한 광선은 조금만 흔들려도 멀리 튄다
  const at = (k: number, off: number): Spot & { off: number } => ({ x: o.x + d.x * k, y: o.y + d.y * k, z: o.z + d.z * k, off });
  const cross = (HOME.z - o.z) / d.z;
  const y = o.y + d.y * cross;
  if (cross > 0 && y >= low && y <= high) return at(cross, 0);
  let best: (Spot & { off: number }) | null = null;
  for (const end of [low, high]) {
    const k = ((end - o.y) * d.y + (HOME.z - o.z) * d.z) / flat;
    if (k <= 0) continue;
    const off = hypot(o.y + d.y * k - end, o.z + d.z * k - HOME.z);
    if (!best || off < best.off) best = at(k, off);
  }
  return best;
}
/** 그 광선이 바구니나 기다리는 동물을 가리키는가 */
export const onBasket = (p: Spot & { off: number }): boolean => abs(p.x - W / 2) < W / 2 + 1.6 && p.off < 2.6;

/** 들고 옮기는 동안: 손의 가로 자리 → 놓을 칸 */
export class Carry {
  /** 멀리서 광선으로 집었는가 */
  readonly far: boolean;
  /** 지금 고른 칸 */
  x: number;
  private readonly kind: InputKind;
  private off: number;
  private readonly glide: boolean;
  private readonly filter = new OneEuro3(STEADY);
  private readonly past: { t: number; x: number }[] = [];
  private t: number;

  /** hand = 손의 칸, home = 동물의 칸, on = 동물을 바로 집었는가 (아니면 동물이 손으로 다가온다) */
  constructor(kind: InputKind, t: number, hand: number, home: number, on: boolean, far: boolean) {
    this.kind = kind;
    this.t = t;
    this.far = far;
    this.off = home - hand;
    this.glide = !on;
    this.x = home;
    this.move(t, hand);
  }

  move(t: number, hand: number): number {
    if (this.glide) this.off *= exp(-(t - this.t) * CARRY.glide);
    this.t = t;
    this.filter.push(t, hand, 0, 0);
    this.x = this.filter.x + this.off;
    this.past.push({ t, x: this.x });
    while (this.past.length > 2 && this.past[1]!.t < t - 0.2) this.past.shift();
    return this.x;
  }

  /** 놓는다: 손가락이 펴지기 직전에 눈으로 보던 자리 */
  release(t: number): number {
    const want = t - CARRY.lookback[this.kind];
    let x = this.past[0]!.x;
    for (const p of this.past) if (p.t <= want + 1e-6) x = p.x;
    return x;
  }
}
