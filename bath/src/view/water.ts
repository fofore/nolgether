// 물은 보기 좋으라고 있는 것: 동물의 움직임에는 아무 힘도 주지 않는다.
import { TUB } from '../numbers.js';

const N = 41;
const { w: W, h: H, corner: R } = TUB;

export class Water {
  /** 바닥에서 물 높이 */
  level = 2.6;
  private readonly y = new Float32Array(N);
  private readonly v = new Float32Array(N);
  private acc = 0;
  private time = 0;

  /** x에서 물을 친다. 아래로 누르면 양수 */
  push(x: number, wide: number, force: number): void {
    for (let i = 0; i < N; i++) {
      const d = ((i / (N - 1)) * W - x) / wide;
      if (d > -2 && d < 2) this.v[i]! += force * Math.exp(-d * d * 1.5);
    }
  }

  update(dt: number, target: number, calm: boolean): void {
    this.time += dt;
    this.level += (target - this.level) * Math.min(1, dt * 1.8);
    this.acc = Math.min(this.acc + dt, 0.05);
    for (; this.acc > 1 / 120; this.acc -= 1 / 120) {
      const { y, v } = this;
      for (let i = 0; i < N; i++) {
        const l = y[i > 0 ? i - 1 : 0]!;
        const r = y[i < N - 1 ? i + 1 : N - 1]!;
        v[i] = (v[i]! + ((l + r - 2 * y[i]!) * 900 - y[i]! * 22) / 120) * (calm ? 0.95 : 0.981);
      }
      for (let i = 0; i < N; i++) y[i] = Math.max(-1.1, Math.min(1.1, y[i]! + v[i]! / 120));
    }
  }

  /** 그 자리의 수면 (욕조 칸, 아래로 커짐) */
  surface(x: number): number {
    const f = Math.max(0, Math.min(N - 1.001, (x / W) * (N - 1)));
    const i = Math.floor(f);
    const wave = Math.sin(x * 1.3 + this.time * 1.5) * 0.045 + Math.sin(x * 2.9 - this.time * 1.1) * 0.02;
    return H - this.level + this.y[i]! * (1 - (f - i)) + this.y[i + 1]! * (f - i) + wave;
  }

  private top(c: CanvasRenderingContext2D, down: number): void {
    c.moveTo(0, this.surface(0) + down);
    for (let i = 1; i < N; i++) c.lineTo((i / (N - 1)) * W, this.surface((i / (N - 1)) * W) + down);
  }

  private body(c: CanvasRenderingContext2D): void {
    c.beginPath();
    this.top(c, 0);
    c.lineTo(W, H - R);
    c.arcTo(W, H, W - R, H, R);
    c.lineTo(R, H);
    c.arcTo(0, H, 0, H - R, R);
    c.closePath();
  }

  /** 동물 뒤의 물 */
  back(c: CanvasRenderingContext2D, paint: CanvasGradient): void {
    this.body(c);
    c.fillStyle = paint;
    c.fill();
  }

  /** 동물 앞의 엷은 물과 수면의 반짝임 */
  front(c: CanvasRenderingContext2D): void {
    this.body(c);
    c.fillStyle = 'rgba(86,205,214,0.09)';
    c.fill();
    c.beginPath();
    this.top(c, 0.05);
    c.lineWidth = 0.15;
    c.lineJoin = 'round';
    c.strokeStyle = 'rgba(160,240,238,0.4)';
    c.stroke();
    c.beginPath();
    this.top(c, 0);
    c.lineWidth = 0.055;
    c.strokeStyle = 'rgba(240,255,253,0.85)';
    c.stroke();
  }
}
