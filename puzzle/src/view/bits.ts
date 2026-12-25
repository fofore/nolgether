// 흩날리는 조각들. 자리는 칸 단위 (판의 왼쪽 위가 0,0), 시간은 초.
import type { PictureName } from '../art/pictures.ts';
import { FEEL } from '../numbers.js';
import type { Painter, Tint } from './gl.ts';

export interface Bit {
  pic: PictureName;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  /** 아래로 당기는 힘 (칸/초²) */
  pull?: number;
  /** 1초에 이만큼 느려진다 */
  drag?: number;
  size: number;
  /** 끝날 때의 크기 (처음의 몇 배) */
  end?: number;
  /** 세로가 가로의 몇 배 */
  tall?: number;
  turn?: number;
  spin?: number;
  /** 나아가는 쪽을 본다 */
  aim?: boolean;
  life: number;
  wait?: number;
  color?: readonly [number, number, number];
  /** 스러질 때의 색 */
  fade?: readonly [number, number, number];
  a?: number;
  add?: number;
  /** 이만큼은 천천히 나타난다 (0~1) */
  bloom?: number;
}
interface Live extends Required<Omit<Bit, 'fade'>> {
  fade: readonly [number, number, number];
  age: number;
}

const WHITE = [1, 1, 1] as const;

export class Bits {
  private readonly list: Live[] = [];
  /** 움직임 줄이기: 조각을 이만큼만 */
  share = 1;
  private owed = 0;

  /** sure = 움직임 줄이기에서도 꼭 보인다 */
  add(b: Bit, sure = false): void {
    if (this.list.length >= FEEL.mostBits) return;
    if (!sure && this.share < 1) {
      this.owed += this.share;
      if (this.owed < 1) return;
      this.owed--;
    }
    const color = b.color ?? WHITE;
    this.list.push({ vx: 0, vy: 0, pull: 0, drag: 0, end: 0, tall: 1, turn: 0, spin: 0, aim: false, wait: 0, a: 1, add: 0, bloom: 0, ...b, color, fade: b.fade ?? color, age: 0 });
  }

  get size(): number {
    return this.list.length;
  }
  clear(): void {
    this.list.length = 0;
  }

  step(dt: number): void {
    let n = 0;
    for (const b of this.list) {
      if (b.wait > 0) {
        b.wait -= dt;
        this.list[n++] = b;
        continue;
      }
      b.age += dt;
      if (b.age >= b.life) continue;
      const k = Math.exp(-b.drag * dt);
      b.vx *= k;
      b.vy = b.vy * k + b.pull * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.turn += b.spin * dt;
      this.list[n++] = b;
    }
    this.list.length = n;
  }

  draw(g: Painter, x0: number, y0: number, cell: number): void {
    const t: Tint = {};
    for (const b of this.list) {
      if (b.wait > 0) continue;
      const u = b.age / b.life;
      const s = b.size * cell * (1 + (b.end - 1) * u);
      const f = b.fade;
      t.r = b.color[0] + (f[0] - b.color[0]) * u;
      t.g = b.color[1] + (f[1] - b.color[1]) * u;
      t.b = b.color[2] + (f[2] - b.color[2]) * u;
      t.a = b.a * (u < b.bloom ? u / b.bloom : Math.min(1, (1 - u) * 2.2));
      t.add = b.add;
      g.put(b.pic, x0 + b.x * cell, y0 + b.y * cell, s, s * b.tall, b.aim ? Math.atan2(b.vy, b.vx) : b.turn, t);
    }
  }
}

export const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** 둘레로 고르게 흩어지는 방향들 */
export function* round(n: number, jitter = 0.5): Generator<number> {
  const a0 = Math.random() * 6.283;
  for (let i = 0; i < n; i++) yield a0 + ((i + rnd(-jitter, jitter)) / n) * 6.283;
}
