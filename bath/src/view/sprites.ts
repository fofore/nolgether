// 그림을 크기마다 한 번만 그려 두고 찍어 낸다: 욕조가 가득해도 한 마리에 네 번 찍는 것이 전부라 전화에서도 가볍다.
import { ANIMALS } from '../numbers.js';
import { ART, FACES, PUPIL, SPAN, type Face } from './animals.ts';

/** 눈동자 (동그라미 + 반짝임), 반지름 1 */
function pupil(c: CanvasRenderingContext2D): void {
  c.beginPath();
  c.arc(0, 0, 1, 0, Math.PI * 2);
  c.fillStyle = '#241f2b';
  c.fill();
  c.beginPath();
  c.arc(-0.3, -0.36, 0.34, 0, Math.PI * 2);
  c.arc(0.34, 0.32, 0.16, 0, Math.PI * 2);
  c.fillStyle = '#fff';
  c.fill();
}

function bake(half: number, unit: number, draw: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const el = document.createElement('canvas');
  el.width = el.height = Math.max(2, Math.ceil(half * unit * 2));
  const c = el.getContext('2d')!;
  c.translate(el.width / 2, el.height / 2);
  c.scale(unit, unit);
  draw(c);
  return el;
}

const HEAD = 1.04;

export class Sprites {
  private readonly made = new Map<string, HTMLCanvasElement>();
  private unit = 0;

  /** 욕조 한 칸이 화면에서 몇 점인가. 달라지면 다시 그린다 */
  size(unit: number): void {
    if (Math.abs(unit - this.unit) < 0.01) return;
    this.unit = unit;
    this.made.clear();
  }

  /** 노는 도중에 처음 그리느라 멈칫하지 않게 미리 그린다. 한 번에 한 마리씩, 다 했으면 false */
  warm(): boolean {
    for (let k = 0; k < ANIMALS.length; k++) {
      if (this.made.has(`${k}fall`)) continue;
      this.back(k);
      this.head(k);
      this.pupil(k);
      for (const f of FACES) this.face(k, f);
      return true;
    }
    return false;
  }

  private get(key: string, kind: number, half: number, draw: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement {
    let el = this.made.get(key);
    if (!el) this.made.set(key, (el = bake(half, ANIMALS[kind]!.r * this.unit, draw)));
    return el;
  }

  private back(k: number) { return this.get(`${k}back`, k, SPAN, (c) => ART[k]!.back(c)); }
  private head(k: number) { return this.get(`${k}head`, k, HEAD, (c) => ART[k]!.head(c)); }
  private face(k: number, f: Face) { return this.get(`${k}${f}`, k, HEAD, (c) => ART[k]!.face(c, f)); }
  private pupil(k: number) { return this.get(`${k}pupil`, k, ART[k]!.eyes[0]!.r, (c) => { const { r } = ART[k]!.eyes[0]!; c.scale(r, r); pupil(c); }); }

  /** 여기부터는 반지름이 1이 되게 맞춰 둔 화면에 찍는다 */
  drawBack(c: CanvasRenderingContext2D, k: number): void {
    c.drawImage(this.back(k), -SPAN, -SPAN, SPAN * 2, SPAN * 2);
  }

  /** lx, ly = 쳐다보는 쪽 (길이 0~1) */
  drawHead(c: CanvasRenderingContext2D, k: number, f: Face, lx: number, ly: number): void {
    c.drawImage(this.head(k), -HEAD, -HEAD, HEAD * 2, HEAD * 2);
    const x = lx * 0.075;
    const y = ly * 0.06;
    c.drawImage(this.face(k, f), x - HEAD, y - HEAD, HEAD * 2, HEAD * 2);
    const size = PUPIL[f];
    if (!size) return;
    const dot = this.pupil(k);
    for (const e of ART[k]!.eyes) {
      const r = e.r * size;
      const room = e.r - r * 0.86;
      c.drawImage(dot, x + e.x + lx * room - r, y + e.y + ly * room - r, r * 2, r * 2);
    }
  }
}
