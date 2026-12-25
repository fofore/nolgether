// 물방울, 비눗방울, 고리, 점수 글. 많아도 정해진 수까지만.
import { TUB } from '../numbers.js';

const { w: W, h: H } = TUB;
type C = CanvasRenderingContext2D;
interface Bit { kind: 0 | 1; x: number; y: number; vx: number; vy: number; r: number; age: number; life: number; color: string; wob: number }
interface Ring { x: number; y: number; r0: number; r1: number; age: number; life: number; color: string; w: number }
interface Say { x: number; y: number; text: string; sub: string; size: number; age: number; life: number; color: string; pic?: HTMLCanvasElement }

const MOST = 150;

export class Effects {
  private bits: Bit[] = [];
  private rings: Ring[] = [];
  private says: Say[] = [];
  /** 움직임을 줄인 기기에서는 적게 */
  less = false;

  clear(): void {
    this.bits = [];
    this.rings = [];
    this.says = [];
  }
  get count(): number {
    return this.bits.length;
  }

  private bit(b: Omit<Bit, 'age' | 'wob'>): void {
    if (this.bits.length >= MOST) this.bits.shift();
    this.bits.push({ ...b, age: 0, wob: Math.random() * 7 });
  }

  /** 물이 튄다 */
  splash(x: number, y: number, power: number, wide: number): void {
    const n = Math.round((3 + power * 11) * (this.less ? 0.35 : 1));
    for (let i = 0; i < n; i++) {
      const k = Math.random() * 2 - 1;
      this.bit({ kind: 0, x: x + k * wide, y, vx: k * (2 + power * 5.5), vy: -(4 + Math.random() * 13 * (0.35 + power)), r: 0.05 + Math.random() * 0.1 * (0.6 + power), life: 1.3, color: Math.random() < 0.4 ? '#e9fffd' : '#8fe3e6' });
    }
  }

  /** 고래가 뿜는 물줄기 */
  spout(x: number, y: number): void {
    for (let i = 0; i < (this.less ? 1 : 3); i++) {
      const k = Math.random() * 2 - 1;
      this.bit({ kind: 0, x: x + k * 0.15, y, vx: k * 5, vy: -14 - Math.random() * 9, r: 0.07 + Math.random() * 0.12, life: 1.1, color: i ? '#8fe3e6' : '#e9fffd' });
    }
  }

  /** 사방으로 퍼지는 방울 */
  burst(x: number, y: number, r: number, n: number, color: string, speed: number): void {
    n = Math.round(n * (this.less ? 0.35 : 1));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const s = speed * (0.55 + Math.random() * 0.6);
      this.bit({ kind: 0, x: x + Math.cos(a) * r * 0.8, y: y + Math.sin(a) * r * 0.8, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 3, r: 0.07 + Math.random() * 0.1, life: 0.55, color: i % 3 ? color : '#ffffff' });
    }
  }

  /** 떠오르는 비눗방울 */
  bubbles(x: number, y: number, r: number, n: number): void {
    n = Math.round(n * (this.less ? 0.4 : 1));
    for (let i = 0; i < n; i++) {
      this.bit({ kind: 1, x: x + (Math.random() * 2 - 1) * r, y: y + (Math.random() - 0.6) * r, vx: (Math.random() - 0.5) * 2, vy: -1.5 - Math.random() * 3, r: 0.1 + Math.random() * 0.22, life: 0.7 + Math.random() * 0.9, color: '' });
    }
  }

  ring(x: number, y: number, r0: number, r1: number, color = '#ffffff', life = 0.34, w = 0.2): void {
    if (this.rings.length < 14) this.rings.push({ x, y, r0, r1, age: 0, life, color, w });
  }

  say(x: number, y: number, text: string, sub: string, size: number, color: string): void {
    // 새 글이 뜨면 곁에 있던 글은 얼른 비킨다: 연달아 합쳐질 때 글이 겹치지 않게
    for (const s of this.says) if (Math.abs(s.x - x) < 3.4 && Math.abs(s.y - y) < 3.4) s.age = Math.max(s.age, s.life * 0.86);
    if (this.says.length > 7) this.says.shift();
    this.says.push({ x: Math.max(1.2, Math.min(8.8, x)), y: Math.max(-2.4, y), text, sub, size, age: 0, life: sub ? 1.15 : 0.85, color });
  }

  update(dt: number): void {
    for (const b of this.bits) {
      b.age += dt;
      if (b.kind === 0) b.vy += 40 * dt;
      else {
        b.vx += Math.sin(b.age * 6 + b.wob) * 3 * dt;
        b.vy *= 1 - 0.6 * dt;
      }
      const inside = b.x > 0 && b.x < W;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      // 욕조 안의 방울은 벽과 바닥을 지나가지 않는다
      if (inside && b.y > 0) {
        if (b.x < 0 || b.x > W) {
          b.x = b.x < 0 ? 0.01 : W - 0.01;
          b.vx *= -0.3;
        }
        if (b.y > H - 0.1) b.age = b.life;
      }
    }
    for (const r of this.rings) r.age += dt;
    for (const s of this.says) s.age += dt;
    this.bits = this.bits.filter((b) => b.age < b.life && b.y < 14);
    this.rings = this.rings.filter((r) => r.age < r.life);
    this.says = this.says.filter((s) => s.age < s.life);
  }

  draw(c: C): void {
    for (const r of this.rings) {
      const k = r.age / r.life;
      const e = 1 - (1 - k) ** 3;
      c.globalAlpha = (1 - k) * 0.9;
      c.beginPath();
      c.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * e, 0, Math.PI * 2);
      c.lineWidth = r.w * (1 - k) + 0.02;
      c.strokeStyle = r.color;
      c.stroke();
    }
    for (const b of this.bits) {
      const k = b.age / b.life;
      c.beginPath();
      if (b.kind === 0) {
        c.globalAlpha = k > 0.6 ? (1 - k) / 0.4 : 1;
        c.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        c.fillStyle = b.color;
        c.fill();
      } else {
        const r = b.r * Math.min(1, k * 8) * (k > 0.93 ? 1.35 : 1);
        c.globalAlpha = k > 0.93 ? 0.5 : 0.85;
        c.arc(b.x, b.y, r, 0, Math.PI * 2);
        c.fillStyle = 'rgba(210,250,255,0.16)';
        c.fill();
        c.lineWidth = 0.035;
        c.strokeStyle = '#d9fbff';
        c.stroke();
        c.beginPath();
        c.arc(b.x - r * 0.35, b.y - r * 0.35, r * 0.2, 0, Math.PI * 2);
        c.fillStyle = '#fff';
        c.fill();
      }
    }
    c.globalAlpha = 1;
  }

  /** 점수 글은 맨 앞에. px = 욕조 한 칸의 화면 점 수 */
  words(c: C, px: number, dpr: number): void {
    for (const s of this.says) {
      s.pic ??= write(s, Math.max(15 * dpr, s.size * px));
      const k = s.age / s.life;
      const pop = (s.age < 0.12 ? 0.6 + (s.age / 0.12) * 0.55 : 1.15 - Math.min(0.15, (s.age - 0.12) * 1.5)) / px;
      const w = s.pic.width * pop;
      const h = s.pic.height * pop;
      c.globalAlpha = k > 0.72 ? (1 - k) / 0.28 : 1;
      c.drawImage(s.pic, s.x - w / 2, s.y - 1.1 * (1 - (1 - k) ** 2) - h / 2, w, h);
    }
    c.globalAlpha = 1;
  }
}

function write(s: Say, px: number): HTMLCanvasElement {
  const el = document.createElement('canvas');
  const c = el.getContext('2d')!;
  const small = Math.max(px * 0.62, 12);
  const font = (z: number) => `800 ${z}px 'Pretendard Variable', Pretendard, sans-serif`;
  c.font = font(px);
  let w = c.measureText(s.text).width;
  c.font = font(small);
  w = Math.max(w, c.measureText(s.sub).width);
  el.width = Math.ceil(w + px * 0.6);
  el.height = Math.ceil(px * 1.5 + (s.sub ? small * 2.4 : 0));
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  // 점수가 한가운데, 작은 글은 그 위
  const one = (t: string, y: number, z: number, color: string) => {
    c.font = font(z);
    c.lineWidth = z * 0.26;
    c.strokeStyle = 'rgba(24,14,18,0.85)';
    c.strokeText(t, el.width / 2, y);
    c.fillStyle = color;
    c.fillText(t, el.width / 2, y);
  };
  one(s.text, el.height / 2, px, s.color);
  if (s.sub) one(s.sub, el.height / 2 - px * 0.55 - small * 0.6, small, '#ffffff');
  return el;
}
