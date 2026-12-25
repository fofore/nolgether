// 낮잠 자는 인형 열 마리. 모양, 색, 얼굴의 자리는 모두 여기에 있다. 길이 1 = 반지름, 앞이 +z.
import { carve, egg, front, join, mix, rgb, Sculpt, soft, type Mesh, type Paint, type Shape, type V3 } from './sculpt.ts';

/** 따로 움직이는 부위. 셰이더(herd.ts)의 번호와 같다 */
export const PART = {
  body: 0, head: 1, earL: 2, earR: 3, tail: 4, eyeL: 5, eyeR: 6, lidL: 7, lidR: 8,
  sleepL: 9, sleepR: 10, happyL: 11, happyR: 12, shut: 13, open: 14, tongue: 15, pawL: 16, pawR: 17,
} as const;
export const PARTS = 18;

export interface Toy {
  mesh: Mesh;
  /** 부위마다 도는 자리 */
  pivots: V3[];
  /** 털 길이 */
  nap: number;
  /** 솜뭉치와 글에 쓰는 대표색 */
  color: number;
  /** 콧방울이 나오는 자리 */
  nose: V3;
  /** 고개를 얼마나 움직이나 (몸과 머리가 한 덩어리면 조금만) */
  nod: number;
  /** 입이 넓은 동물 (개구리, 고래) */
  broad: boolean;
}

const INK = rgb(0x2a1c22);
const WHITE = rgb(0xffffff);
const PINK = rgb(0xf58c98);
const MOUTH = rgb(0x7a2233);
const TONGUE = rgb(0xf47c8c);
type Side = -1 | 1;
const both = (f: (s: Side) => void): void => {
  f(-1);
  f(1);
};
const flat = (c: V3): Paint => () => ({ a: c });
/** 위는 밝게, 아래는 짙게 물든 털 */
const dye = (top: V3, low: V3): Paint => (p) => ({ a: mix(low, top, soft(-0.95, 0.5, p[1])) });
const near = (p: V3, x: number, y: number, a: number, b: number): number => 1 - Math.hypot((p[0] - x) / a, (p[1] - y) / b);
/** 볼의 발그레 */
const blush = (c: V3, p: V3, x: number, y: number, r: number, k = 0.62, tint = PINK): V3 =>
  p[2] < 0.2 ? c : mix(c, tint, k * soft(0, 0.85, near([Math.abs(p[0]), p[1], 0], x, y, r, r * 0.78)));

/** 그물의 성김: 혼합현실은 두 눈을 따로 그려서 절반쯤으로 (herd.ts) */
let rough = 1;

class Maker {
  readonly s = new Sculpt();
  readonly pivots: V3[] = Array.from({ length: PARTS }, () => [0, 0, 0.1] as V3);
  nose: V3 = [0, 0, 1];
  /** 얼굴이 털에 묻히지 않게 짧게 깎는 자리 [x, y, 가로, 세로] */
  private broad = false;
  private readonly trim: [number, number, number, number][] = [];
  constructor(fine = 1) {
    this.s.fine = fine * rough;
  }

  /** 겉면을 따라가는 실 한 가닥 */
  thread(f: Shape, pts: readonly (readonly [number, number])[], thick: number, part: number, color: V3, lift = 0.5): void {
    const line = pts.map(([x, y]) => {
      const { p, n } = front(f, x, y);
      const o = thick * lift;
      return [p[0] + n[0] * o, p[1] + n[1] * o, p[2] + n[2] * o] as V3;
    });
    this.s.tube(line, [thick * 0.62, thick, thick * 0.62], 6, part, flat(color), 0, 1, [0.1, 0.2, 1], (pts.length - 1) * 2);
  }

  /** 두 눈: 뜬 눈, 눈꺼풀, 감은 눈, 웃는 눈 */
  eyes(f: Shape, x: number, y: number, r: number, lid: V3, o: { thick?: number; wide?: number; ink?: V3; tilt?: number } = {}): void {
    const { thick = 0.036, wide = 1.22, ink = INK, tilt = 0 } = o;
    both((s) => {
      const i = s < 0 ? 0 : 1;
      this.trim.push([s * x, y, r * wide + 0.07, r * 1.1 + 0.07]);
      const { p, n } = front(f, s * x, y);
      const c: V3 = [p[0] - n[0] * r * 0.2, p[1] - n[1] * r * 0.2, p[2] - n[2] * r * 0.2];
      this.pivots[PART.eyeL + i] = c;
      this.pivots[PART.lidL + i] = c;
      this.s.cast(egg(c[0], c[1], c[2], r, r * 1.12, r * 0.62), c, 6, PART.eyeL + i, flat(rgb(0x1d1216)), 0);
      const g: V3 = [c[0] - r * 0.3, c[1] + r * 0.3, c[2] + r * 0.47];
      this.s.cast(egg(...g, r * 0.3, r * 0.32, r * 0.16), g, 2, PART.eyeL + i, flat(WHITE), 0);
      const g2: V3 = [c[0] + r * 0.3, c[1] - r * 0.44, c[2] + r * 0.45];
      this.s.cast(egg(...g2, r * 0.2, r * 0.18, r * 0.1), g2, 2, PART.eyeL + i, flat(mix(INK, WHITE, 0.8)), 0);
      this.s.dome(c, [r * 1.16, r * 1.24, r * 0.86], PART.lidL + i, lid, rgb(0x2a1c22));
      const arc = (up: number): [number, number][] =>
        Array.from({ length: 7 }, (_, k) => {
          const t = (k / 6) * 2 - 1;
          return [s * x + t * r * wide, y + up * (0.5 - t * t) * r * 0.78 + t * s * tilt * r];
        });
      this.thread(f, arc(-1), thick, PART.sleepL + i, ink);
      this.thread(f, arc(1), thick, PART.happyL + i, ink);
    });
  }

  /** 입: 다문 선, 벌린 속, 빼문 혀 */
  mouth(f: Shape, y: number, w: number, o: { h?: number; kind?: 'w' | 'smile'; thick?: number; ink?: V3; line?: boolean; tongue?: number; grin?: number } = {}): void {
    const { h = w * 1.15, kind = 'w', thick = 0.024, ink = INK, line = true, tongue = w * 0.52, grin = kind === 'smile' ? 1 : 0.15 } = o;
    this.trim.push([0, y - 0.02, w + 0.08, w * 0.5 + 0.1]);
    this.broad = kind === 'smile';
    if (line) {
      const pts: [number, number][] = [];
      for (let k = 0; k <= 12; k++) {
        const t = (k / 12) * 2 - 1;
        pts.push([t * w, kind === 'w' ? y - Math.abs(Math.sin(t * Math.PI)) * w * 0.42 : y - (1 - t * t) * w * 0.42]);
      }
      this.thread(f, pts, thick, PART.shut, ink);
    }
    const top = y + 0.01;
    this.pivots[PART.open] = [0, top, front(f, 0, top).p[2]];
    this.s.patch(f, 0, top - h * 0.86, w * (kind === 'w' ? 0.92 + grin * 0.45 : 0.92), h * 0.86, PART.open, (_, n) => {
      const d = near([n[0], n[1], 0], 0, -0.78, 0.74, 0.7);
      return { a: mix(rgb(0x4a1220), MOUTH, soft(0.6, -0.6, n[1])), b: TONGUE, s: d * 0.3 };
    }, 0.02, 0, h * 0.95 * grin); // 벌려도 웃는 모양
    const t = front(f, 0, y - w * 0.2);
    this.pivots[PART.tongue] = t.p;
    const c: V3 = [w * 0.12, t.p[1] - tongue * 0.62, t.p[2] + 0.012];
    this.s.cast(egg(...c, tongue * 0.62, tongue * 0.95, 0.045), c, 4, PART.tongue, (p) => ({ a: TONGUE, b: mix(TONGUE, MOUTH, 0.35), s: 0.012 - Math.abs(p[0] - c[0]) }), 0);
  }

  hang(part: number, at: V3): void {
    this.pivots[part] = at;
  }

  done(color: number, nap: number, nod = 1): Toy {
    const { pos, info, mark } = this.s;
    for (let i = 0; i < this.s.count; i++) {
      if (info[i * 4 + 1] !== PART.head || pos[i * 3 + 2]! < 0.25) continue;
      for (const [x, y, a, b] of this.trim) {
        const d = Math.hypot((pos[i * 3]! - x) / a, (pos[i * 3 + 1]! - y) / b);
        mark[i * 4 + 3] = Math.min(mark[i * 4 + 3]!, 0.06 + soft(0.75, 1.7, d) * 2);
      }
    }
    this.s.bake((p) => (p >= PART.eyeL && p <= PART.tongue));
    return { mesh: this.s.build(), pivots: this.pivots, nap, color, nose: this.nose, nod, broad: this.broad };
  }
}

// ── 한 마리씩 ──

function chick(): Toy {
  const m = new Maker(0.7);
  const { s } = m;
  const [y0, y1, o, o1] = [rgb(0xffd23f), rgb(0xf5a623), rgb(0xff8a2a), rgb(0xe56a17)];
  const body = egg(0, -0.14, -0.08, 0.98, 0.84, 0.88);
  s.cast(body, [0, -0.14, -0.08], 8, PART.body, (p) => ({ a: mix(dye(y0, y1)(p, p).a, rgb(0xfff0b0), 0.75 * soft(0, 0.8, near(p, 0, -0.5, 0.6, 0.45)) * (p[2] > 0 ? 1 : 0)) }), 1);
  const head = join(0.3, egg(0, 0.18, 0.26, 0.78, 0.69, 0.66), egg(-0.4, 0, 0.42, 0.34, 0.3, 0.32), egg(0.4, 0, 0.42, 0.34, 0.3, 0.32));
  s.cast(head, [0, 0.16, 0.28], 12, PART.head, (p, n) => ({ a: blush(dye(rgb(0xffdc55), y0)(p, n).a, p, 0.52, -0.02, 0.24, 0.8, rgb(0xff8a5c)) }), 1);
  // 머리 꼭대기의 솜털
  m.hang(PART.earL, [0, 0.8, 0.26]);
  for (const [x, h, b] of [[-0.02, 0.36, 0.1], [-0.16, 0.22, -0.16], [0.13, 0.24, 0.2]] as const) {
    s.tube([[x * 0.4, 0.78, 0.26], [x * 0.9, 0.86 + h * 0.5, 0.27], [x + b, 0.84 + h, 0.3]], [0.085, 0.09, 0.035], 7, PART.earL, flat(y0), 0.5, 1, [0, 0, 1], 5);
  }
  both((k) => {
    const c: V3 = [k * 0.86, -0.26, 0.2];
    m.hang(k < 0 ? PART.pawL : PART.pawR, [k * 0.8, 0.02, 0.15]);
    s.cast(egg(...c, 0.2, 0.36, 0.38, k * 0.42), c, 6, k < 0 ? PART.pawL : PART.pawR, dye(rgb(0xffc632), rgb(0xf09a1c)), 0.9);
    const f: V3 = [k * 0.3, -0.84, 0.6];
    s.cast(join(0.06, egg(...f, 0.17, 0.085, 0.17), egg(f[0] - 0.1, f[1], f[2] + 0.12, 0.06, 0.06, 0.1), egg(f[0], f[1], f[2] + 0.15, 0.06, 0.06, 0.1), egg(f[0] + 0.1, f[1], f[2] + 0.12, 0.06, 0.06, 0.1)), f, 6, PART.body, dye(o, o1), 0);
  });
  m.eyes(head, 0.33, 0.2, 0.115, rgb(0xf9c637), { thick: 0.05, wide: 1.35 });
  // 부리: 위는 머리에, 아래는 하품할 때 벌어진다
  const z = front(head, 0, 0.04).p[2];
  const up = join(0.04, egg(0, 0.075, z, 0.17, 0.085, 0.12), egg(0, 0.055, z + 0.1, 0.09, 0.06, 0.12));
  s.cast(up, [0, 0.07, z + 0.02], 6, PART.head, dye(rgb(0xff9a3a), o), 0);
  const low: V3 = [0, -0.005, z + 0.03];
  s.cast(join(0.04, egg(...low, 0.13, 0.05, 0.1), egg(0, 0, z + 0.09, 0.07, 0.04, 0.08)), low, 4, PART.shut, flat(o1), 0);
  m.pivots[PART.open] = [0, 0.03, z];
  s.cast(egg(0, -0.09, z - 0.01, 0.13, 0.13, 0.08), [0, -0.09, z - 0.01], 4, PART.open, flat(MOUTH), 0);
  s.cast(egg(0, -0.13, z + 0.045, 0.075, 0.06, 0.05), [0, -0.13, z + 0.045], 4, PART.open, flat(TONGUE), 0);
  s.cast(join(0.04, egg(0, -0.21, z + 0.02, 0.145, 0.055, 0.11), egg(0, -0.2, z + 0.1, 0.075, 0.045, 0.09)), [0, -0.21, z + 0.03], 4, PART.open, flat(o1), 0);
  m.nose = [0.1, 0.06, z + 0.16];
  return m.done(0xffd64a, 0.085);
}

function hamster(): Toy {
  const m = new Maker(0.7);
  const { s } = m;
  const [c, d, w] = [rgb(0xd98a45), rgb(0xb2622b), rgb(0xfff3e0)];
  const body = join(0.2, egg(0, -0.14, -0.1, 0.99, 0.84, 0.86), egg(0, -0.4, 0.3, 0.68, 0.48, 0.48));
  s.cast(body, [0, -0.14, -0.05], 10, PART.body, (p, n) => ({ a: dye(c, d)(p, n).a, b: w, s: p[2] > 0 ? near(p, 0, -0.62, 0.66, 0.6) * 0.5 : -1 }));
  const head = join(0.34, egg(0, 0.2, 0.34, 0.74, 0.58, 0.58), egg(-0.44, -0.04, 0.44, 0.38, 0.34, 0.38), egg(0.44, -0.04, 0.44, 0.38, 0.34, 0.38), egg(0, 0.0, 0.8, 0.22, 0.17, 0.2));
  s.cast(head, [0, 0.12, 0.38], 14, PART.head, (p, n) => {
    const x = Math.abs(p[0]);
    // 이마의 하얀 줄과 하얀 볼
    const line = 0.1 + soft(0.35, -0.1, p[1]) * 0.24 - x;
    const cheek = near([x, p[1], 0], 0.42, -0.18, 0.5, 0.33) * 0.35;
    return { a: blush(dye(rgb(0xe39a54), c)(p, n).a, p, 0.56, 0.0, 0.2), b: blush(w, p, 0.54, 0.0, 0.24, 0.85), s: p[2] > 0.15 ? Math.max(line, cheek) : -1 };
  });
  both((k) => {
    const e: V3 = [k * 0.52, 0.72, 0.2];
    const part = k < 0 ? PART.earL : PART.earR;
    m.hang(part, [k * 0.42, 0.58, 0.2]);
    s.cast(carve(0.05, egg(...e, 0.23, 0.24, 0.1), egg(e[0], e[1] + 0.01, e[2] + 0.12, 0.17, 0.18, 0.1)), [e[0], e[1], e[2] - 0.03], 8, part, (p) => ({ a: d, b: rgb(0xf7a99c), s: p[2] > e[2] ? 0.17 - Math.hypot(p[0] - e[0], p[1] - e[1]) : -1 }), 0.6);
    const h: V3 = [k * 0.17, -0.36, 0.92];
    const paw = k < 0 ? PART.pawL : PART.pawR;
    m.hang(paw, [k * 0.35, -0.4, 0.6]);
    s.cast(join(0.12, egg(...h, 0.12, 0.1, 0.12), egg(k * 0.34, -0.42, 0.74, 0.16, 0.13, 0.2)), [k * 0.24, -0.39, 0.84], 6, paw, flat(rgb(0xffc6b4)), 0.35);
    const f: V3 = [k * 0.42, -0.84, 0.52];
    s.cast(egg(...f, 0.2, 0.11, 0.26), f, 6, PART.body, flat(rgb(0xffb9a8)), 0.2);
  });
  m.eyes(head, 0.32, 0.18, 0.11, c, { thick: 0.044, wide: 1.3 });
  const n = front(head, 0, 0.06).p;
  s.cast(egg(0, 0.07, n[2], 0.075, 0.055, 0.05), [0, 0.07, n[2]], 4, PART.head, flat(rgb(0xf0697c)), 0);
  m.mouth(head, -0.03, 0.12, { thick: 0.03, h: 0.2 });
  m.nose = [0.08, 0.05, n[2] + 0.04];
  return m.done(0xe8a35c, 0.075);
}

function frog(): Toy {
  const m = new Maker(0.75);
  const { s } = m;
  const [g, d, l] = [rgb(0x7cc142), rgb(0x3f8f2e), rgb(0xe9f3b4)];
  const spots = (p: V3): number => Math.max(near(p, -0.62, 0.42, 0.13, 0.1), near(p, 0.7, 0.3, 0.1, 0.12), near(p, 0.1, 0.62, 0.12, 0.07), near(p, -0.12, 0.5, 0.06, 0.05)) * 0.1;
  const body = join(0.25, egg(0, -0.18, -0.1, 0.94, 0.8, 0.84), egg(0, -0.42, 0.34, 0.66, 0.44, 0.44));
  s.cast(body, [0, -0.2, 0], 10, PART.body, (p, n) => ({ a: dye(g, d)(p, n).a, b: l, s: p[2] > 0 ? near(p, 0, -0.6, 0.62, 0.5) * 0.45 : -1 }), 0.4);
  const bump = (k: Side): Shape => egg(k * 0.43, 0.6, 0.38, 0.27, 0.27, 0.26);
  const head = join(0.16, egg(0, 0.12, 0.3, 0.88, 0.55, 0.64), bump(-1), bump(1));
  s.cast(head, [0, 0.2, 0.34], 14, PART.head, (p, n) => {
    const low = p[2] > 0 ? 0.0 - 0.1 * Math.cos(p[0] * 2.4) - p[1] - 0.02 : -1;
    const a = blush(dye(rgb(0x8fd050), g)(p, n).a, p, 0.62, 0.06, 0.2, 0.75, rgb(0xff9a7a));
    return low > spots(p) ? { a, b: l, s: low * 0.8 } : { a, b: d, s: spots(p) };
  }, 0.4);
  both((k) => {
    // 접은 뒷다리와 앞발
    const t: V3 = [k * 0.76, -0.46, 0.18];
    s.cast(join(0.12, egg(...t, 0.3, 0.38, 0.5, k * 0.25), egg(k * 0.72, -0.84, 0.5, 0.26, 0.1, 0.24)), [k * 0.75, -0.55, 0.26], 8, PART.body, dye(g, d), 0.4);
    const paw = k < 0 ? PART.pawL : PART.pawR;
    const h: V3 = [k * 0.3, -0.56, 0.84];
    m.hang(paw, [k * 0.5, -0.4, 0.6]);
    s.cast(join(0.09, egg(k * 0.44, -0.44, 0.7, 0.13, 0.13, 0.22), egg(...h, 0.12, 0.08, 0.12), egg(h[0] - k * 0.12, h[1] - 0.02, h[2] + 0.05, 0.055, 0.055, 0.06), egg(h[0] - k * 0.02, h[1] - 0.04, h[2] + 0.12, 0.055, 0.055, 0.06), egg(h[0] + k * 0.1, h[1] - 0.04, h[2] + 0.1, 0.055, 0.055, 0.06)), [k * 0.36, -0.5, 0.78], 8, paw, dye(rgb(0x86c94a), g), 0.3);
    const q = front(head, k * 0.07, 0.24);
    s.cast(egg(q.p[0], q.p[1], q.p[2], 0.022, 0.028, 0.02), q.p, 2, PART.head, flat(d), 0);
  });
  m.eyes(head, 0.43, 0.6, 0.15, rgb(0x74b83c), { thick: 0.04, wide: 1.05, ink: rgb(0x20401c) });
  m.mouth(head, 0.06, 0.4, { kind: 'smile', thick: 0.032, ink: rgb(0x2c5a22), h: 0.36, tongue: 0.15 });
  m.nose = [0.12, 0.24, front(head, 0.12, 0.24).p[2] + 0.05];
  return m.done(0x8ed256, 0.04, 0.7);
}

function rabbit(): Toy {
  const m = new Maker(0.8);
  const { s } = m;
  const [c, d, w, pink] = [rgb(0xffc4cb), rgb(0xef94a3), rgb(0xfff6f2), rgb(0xf4788e)];
  const body = join(0.2, egg(0, -0.14, -0.1, 0.98, 0.84, 0.86), egg(0, -0.4, 0.3, 0.64, 0.46, 0.46));
  s.cast(body, [0, -0.14, -0.05], 12, PART.body, (p, n) => ({ a: dye(c, d)(p, n).a, b: w, s: p[2] > 0 ? near(p, 0, -0.66, 0.6, 0.55) * 0.45 : -1 }));
  const head = join(0.3, egg(0, 0.16, 0.36, 0.73, 0.63, 0.6), egg(-0.36, -0.08, 0.5, 0.36, 0.32, 0.36), egg(0.36, -0.08, 0.5, 0.36, 0.32, 0.36), egg(-0.1, -0.06, 0.86, 0.18, 0.14, 0.18), egg(0.1, -0.06, 0.86, 0.18, 0.14, 0.18));
  s.cast(head, [0, 0.1, 0.42], 14, PART.head, (p, n) => ({ a: blush(dye(rgb(0xffd2d6), c)(p, n).a, p, 0.5, -0.02, 0.24, 0.9, pink), b: w, s: p[2] > 0.3 ? near(p, 0, -0.14, 0.33, 0.24) * 0.3 : -1 }));
  const inner: Paint = (_, n) => ({ a: mix(c, d, 0.15), b: pink, s: n[2] > 0 || n[1] < 0.12 || n[1] > 0.94 ? -0.3 : 0.58 - Math.abs(n[0]) });
  m.hang(PART.earL, [-0.28, 0.66, 0.26]);
  m.hang(PART.earR, [0.28, 0.66, 0.26]);
  // 한쪽 귀는 서 있고 한쪽은 접혀 있다
  s.tube([[-0.26, 0.6, 0.26], [-0.36, 0.95, 0.22], [-0.5, 1.28, 0.2], [-0.56, 1.52, 0.24]], [0.13, 0.2, 0.21, 0.11], 12, PART.earL, inner, 0.9, 0.42, [0, 0, -1], 14);
  s.tube([[0.26, 0.6, 0.26], [0.36, 0.92, 0.22], [0.56, 1.14, 0.28], [0.82, 1.1, 0.44], [0.96, 0.86, 0.54]], [0.13, 0.19, 0.2, 0.2, 0.11], 12, PART.earR, inner, 0.9, 0.42, [0, 0, -1], 16);
  both((k) => {
    const h: V3 = [k * 0.24, -0.54, 0.82];
    const paw = k < 0 ? PART.pawL : PART.pawR;
    m.hang(paw, [k * 0.35, -0.45, 0.5]);
    s.cast(egg(...h, 0.19, 0.15, 0.24), h, 6, paw, dye(w, rgb(0xf7d9d6)));
    const f: V3 = [k * 0.62, -0.78, 0.38];
    s.cast(egg(...f, 0.24, 0.15, 0.4, k * 0.1), f, 6, PART.body, dye(rgb(0xffd6da), c));
  });
  m.hang(PART.tail, [0.8, -0.42, -0.3]);
  s.cast(egg(0.92, -0.46, -0.2, 0.25, 0.25, 0.25), [0.92, -0.46, -0.2], 6, PART.tail, flat(w), 1.8);
  m.eyes(head, 0.32, 0.18, 0.105, rgb(0xffbcc5), { thick: 0.04, wide: 1.3 });
  const n = front(head, 0, 0.03).p;
  s.cast(egg(0, 0.04, n[2], 0.07, 0.05, 0.045), [0, 0.04, n[2]], 4, PART.head, flat(pink), 0);
  m.mouth(head, -0.05, 0.12, { thick: 0.027, h: 0.21 });
  m.nose = [0.07, 0.03, n[2] + 0.04];
  return m.done(0xffb3bf, 0.075);
}

/** 고양이와 호랑이의 세모·동그란 귀, 감은 꼬리 */
function curl(m: Maker, thick: number, paint: Paint): void {
  m.hang(PART.tail, [0.72, -0.6, -0.2]);
  m.s.tube([[0.66, -0.5, -0.45], [0.98, -0.62, -0.1], [0.96, -0.72, 0.38], [0.6, -0.78, 0.78], [0.12, -0.8, 0.94], [-0.12, -0.72, 0.98]], [thick * 0.9, thick, thick, thick, thick * 1.04, thick * 0.9], 10, PART.tail, paint, 0.9, 1, [0, 1, 0], 40);
}

function cat(): Toy {
  const m = new Maker();
  const { s } = m;
  const [c, d, w, line] = [rgb(0xb7a6dd), rgb(0x8a74bd), rgb(0xfbf5ff), rgb(0x6c55a4)];
  // 등과 머리의 줄무늬
  const back = (p: V3): number => 0.075 - Math.abs(Math.abs(Math.atan2(p[0], p[1] + 0.2)) - 1.05) * 0.6 + (Math.abs(p[0]) > 0.6 ? 0 : -1);
  const body = join(0.2, egg(0, -0.14, -0.1, 0.98, 0.84, 0.86), egg(0, -0.4, 0.3, 0.64, 0.46, 0.46));
  s.cast(body, [0, -0.14, -0.05], 12, PART.body, (p, n) => {
    const belly = p[2] > 0 ? near(p, 0, -0.62, 0.52, 0.5) * 0.4 : -1;
    const a = dye(c, d)(p, n).a;
    return belly > -0.1 ? { a, b: w, s: belly } : { a, b: line, s: Math.max(back(p), 0.07 - Math.abs(Math.abs(Math.atan2(p[0], p[1] + 0.2)) - 1.55) * 0.5) };
  });
  const head = join(0.28, egg(0, 0.15, 0.36, 0.76, 0.6, 0.58), egg(-0.4, -0.06, 0.48, 0.34, 0.3, 0.34), egg(0.4, -0.06, 0.48, 0.34, 0.3, 0.34), egg(-0.1, -0.08, 0.86, 0.17, 0.13, 0.16), egg(0.1, -0.08, 0.86, 0.17, 0.13, 0.16));
  s.cast(head, [0, 0.1, 0.42], 16, PART.head, (p, n) => {
    const x = Math.abs(p[0]);
    const a = blush(dye(rgb(0xc6b7e8), c)(p, n).a, p, 0.52, -0.02, 0.22, 0.8);
    const muzzle = p[2] > 0.3 ? near(p, 0, -0.17, 0.34, 0.25) * 0.3 : -1;
    if (muzzle > -0.06) return { a, b: w, s: muzzle };
    const brow = Math.min(0.045 * Math.min(1, (p[1] - 0.4) * 6) - Math.abs(x - 0.2 - (p[1] - 0.6) * 0.2), 0.76 - p[1]);
    const mid = Math.min(0.05 * Math.min(1, (p[1] - 0.36) * 5) - x, 0.86 - p[1]);
    const side = Math.max(0.045 - Math.abs(p[1] - 0.2 - (x - 0.7) * 0.2), 0.045 - Math.abs(p[1] + 0.0 - (x - 0.7) * 0.1));
    return { a, b: line, s: p[2] < 0 ? -0.2 : Math.max(brow, mid, Math.min(side, x - 0.63)) };
  });
  both((k) => {
    const part = k < 0 ? PART.earL : PART.earR;
    m.hang(part, [k * 0.44, 0.56, 0.24]);
    const ear = join(0.14, egg(k * 0.44, 0.58, 0.24, 0.27, 0.2, 0.13, -k * 0.35), egg(k * 0.52, 0.78, 0.24, 0.17, 0.2, 0.1, k * 0.2), egg(k * 0.57, 0.95, 0.25, 0.07, 0.12, 0.06, k * 0.2));
    s.cast(carve(0.04, ear, egg(k * 0.5, 0.74, 0.38, 0.14, 0.2, 0.1, k * 0.2)), [k * 0.5, 0.68, 0.21], 10, part, (p) => {
      const t = soft(0.55, 1.0, p[1]);
      return { a: mix(c, d, 0.3), b: rgb(0xf7a5b5), s: p[2] > 0.26 ? 0.15 * (1 - t * 0.85) - Math.abs(p[0] - k * (0.47 + t * 0.08)) : -1 };
    }, 0.7);
    const h: V3 = [k * 0.23, -0.52, 0.84];
    const paw = k < 0 ? PART.pawL : PART.pawR;
    m.hang(paw, [k * 0.35, -0.45, 0.5]);
    s.cast(egg(...h, 0.18, 0.14, 0.24), h, 6, paw, dye(w, rgb(0xe2d8f2)));
    // 수염
    for (const [y, e] of [[-0.06, 0.06], [-0.14, -0.04]] as const) {
      const a = front(head, k * 0.3, y).p;
      s.tube([a, [k * 0.58, y + e * 0.6, a[2] + 0.02], [k * 0.86, y + e * 1.4, a[2] - 0.16]], [0.013, 0.01, 0.005], 4, PART.head, flat(rgb(0xf4ecff)), 0, 1, [0, 1, 0], 5);
    }
  });
  curl(m, 0.155, (_, n) => ({ a: mix(c, d, 0.35), b: n[1] > 0.86 ? w : line, s: n[1] > 0.86 ? n[1] - 0.88 : 0.03 - Math.abs(((n[1] * 7) % 1) - 0.5) * 0.17 }));
  m.eyes(head, 0.33, 0.17, 0.112, rgb(0xb09fd8), { thick: 0.038, wide: 1.3, tilt: 0.1 });
  const n = front(head, 0, 0.02).p;
  s.cast(egg(0, 0.03, n[2], 0.065, 0.045, 0.045), [0, 0.03, n[2]], 4, PART.head, flat(rgb(0xf27a92)), 0);
  m.mouth(head, -0.06, 0.125, { thick: 0.024, h: 0.22 });
  m.nose = [0.07, 0.02, n[2] + 0.04];
  return m.done(0xb9a8e0, 0.066);
}

function penguin(): Toy {
  const m = new Maker();
  const { s } = m;
  const [c, d, w, o] = [rgb(0x3d5a9e), rgb(0x243a72), rgb(0xfbfcff), rgb(0xffa12e)];
  const body = egg(0, -0.1, -0.06, 0.96, 0.88, 0.88);
  s.cast(body, [0, -0.1, -0.06], 14, PART.body, (p, n) => ({ a: dye(c, d)(p, n).a, b: mix(rgb(0xdfe6f5), w, soft(-0.9, -0.2, p[1])), s: p[2] > 0 ? near(p, 0, -0.4, 0.74, 0.62) * 0.6 : -1 }), 0.8);
  const head = join(0.28, egg(0, 0.22, 0.3, 0.74, 0.62, 0.6), egg(-0.34, 0.02, 0.44, 0.36, 0.3, 0.36), egg(0.34, 0.02, 0.44, 0.36, 0.3, 0.36));
  s.cast(head, [0, 0.16, 0.34], 16, PART.head, (p, n) => {
    const x = Math.abs(p[0]);
    // 하트 모양 얼굴
    const heart = Math.max(near([x, p[1], 0], 0.29, 0.2, 0.35, 0.33) * 0.34, near(p, 0, -0.08, 0.6, 0.36) * 0.4);
    return { a: dye(rgb(0x4a6ab2), c)(p, n).a, b: blush(w, p, 0.45, -0.02, 0.2, 0.95), s: p[2] > 0.2 ? heart : -1 };
  }, 0.8);
  m.hang(PART.earL, [0, 0.8, 0.26]);
  s.tube([[0, 0.76, 0.26], [0.03, 0.94, 0.26], [0.16, 1.06, 0.28]], [0.09, 0.075, 0.03], 7, PART.earL, flat(c), 0.8, 1, [0, 0, 1], 5);
  s.tube([[-0.02, 0.76, 0.26], [-0.08, 0.92, 0.26], [-0.04, 1.02, 0.28]], [0.08, 0.06, 0.025], 7, PART.earL, flat(c), 0.8, 1, [0, 0, 1], 5);
  both((k) => {
    const paw = k < 0 ? PART.pawL : PART.pawR;
    m.hang(paw, [k * 0.82, 0.08, 0.2]);
    const f = join(0.12, egg(k * 0.88, -0.14, 0.26, 0.15, 0.34, 0.3, k * 0.32), egg(k * 1.0, -0.42, 0.34, 0.1, 0.24, 0.2, k * 0.55));
    s.cast(f, [k * 0.91, -0.22, 0.28], 8, paw, dye(c, d), 0.7);
    const t: V3 = [k * 0.38, -0.86, 0.56];
    s.cast(join(0.08, egg(...t, 0.2, 0.09, 0.2), egg(t[0] - 0.12, t[1], t[2] + 0.15, 0.075, 0.065, 0.11), egg(t[0], t[1], t[2] + 0.19, 0.075, 0.065, 0.11), egg(t[0] + 0.12, t[1], t[2] + 0.15, 0.075, 0.065, 0.11)), t, 8, PART.body, dye(rgb(0xffb04a), rgb(0xf08a1c)), 0);
  });
  m.eyes(head, 0.28, 0.2, 0.108, rgb(0xe9eefb), { thick: 0.036, wide: 1.25 });
  const z = front(head, 0, 0.06).p[2];
  s.cast(join(0.04, egg(0, 0.085, z, 0.13, 0.07, 0.1), egg(0, 0.07, z + 0.09, 0.07, 0.05, 0.1)), [0, 0.08, z + 0.02], 6, PART.head, dye(rgb(0xffb347), o), 0);
  s.cast(egg(0, 0.02, z + 0.035, 0.1, 0.04, 0.09), [0, 0.02, z + 0.035], 4, PART.shut, flat(rgb(0xe07f18)), 0);
  m.pivots[PART.open] = [0, 0.05, z];
  s.cast(egg(0, -0.05, z - 0.01, 0.1, 0.11, 0.07), [0, -0.05, z - 0.01], 4, PART.open, flat(MOUTH), 0);
  s.cast(egg(0, -0.08, z + 0.04, 0.06, 0.05, 0.05), [0, -0.08, z + 0.04], 4, PART.open, flat(TONGUE), 0);
  s.cast(join(0.04, egg(0, -0.15, z + 0.02, 0.11, 0.045, 0.09), egg(0, -0.14, z + 0.08, 0.06, 0.035, 0.07)), [0, -0.15, z + 0.03], 4, PART.open, flat(rgb(0xe07f18)), 0);
  m.nose = [0.09, 0.08, z + 0.12];
  return m.done(0x5f7fc8, 0.05);
}

function panda(): Toy {
  const m = new Maker(0.9);
  const { s } = m;
  const [w, w1, k0, k1] = [rgb(0xfffaf2), rgb(0xe6d9cd), rgb(0x3b343c), rgb(0x241f27)];
  const body = join(0.2, egg(0, -0.14, -0.1, 0.98, 0.85, 0.87), egg(0, -0.36, 0.3, 0.7, 0.5, 0.48));
  s.cast(body, [0, -0.14, -0.05], 14, PART.body, (p, n) => ({ a: dye(w, w1)(p, n).a, b: dye(k0, k1)(p, n).a, s: 0.2 - Math.abs(p[1] + 0.06 - Math.abs(p[0]) * 0.12) - (Math.abs(p[0]) < 0.45 ? 1 : 0) }));
  const head = join(0.3, egg(0, 0.17, 0.34, 0.77, 0.62, 0.58), egg(-0.42, -0.04, 0.46, 0.36, 0.33, 0.36), egg(0.42, -0.04, 0.46, 0.36, 0.33, 0.36), egg(0, -0.05, 0.84, 0.25, 0.18, 0.2));
  s.cast(head, [0, 0.12, 0.4], 18, PART.head, (p, n) => {
    const x = Math.abs(p[0]);
    const [u, v] = [x - 0.34, p[1] - 0.15];
    const t = -0.55;
    const patch = 1 - Math.hypot((u * Math.cos(t) - v * Math.sin(t)) / 0.155, (u * Math.sin(t) + v * Math.cos(t)) / 0.215);
    return { a: blush(dye(w, rgb(0xf4e9de))(p, n).a, p, 0.58, -0.1, 0.18, 0.75), b: k0, s: p[2] > 0.2 ? patch * 0.18 : -1 };
  });
  both((k) => {
    const part = k < 0 ? PART.earL : PART.earR;
    const e: V3 = [k * 0.57, 0.7, 0.2];
    m.hang(part, [k * 0.46, 0.56, 0.2]);
    s.cast(carve(0.05, egg(...e, 0.25, 0.25, 0.14), egg(e[0], e[1], e[2] + 0.17, 0.15, 0.15, 0.1)), [e[0], e[1], e[2] - 0.03], 8, part, dye(rgb(0x4a424b), k1));
    // 앞발은 턱 밑에, 뒷발은 발바닥이 보이게
    const paw = k < 0 ? PART.pawL : PART.pawR;
    m.hang(paw, [k * 0.7, -0.2, 0.3]);
    const h: V3 = [k * 0.27, -0.5, 0.86];
    s.cast(join(0.2, egg(k * 0.64, -0.3, 0.44, 0.24, 0.26, 0.3), egg(k * 0.46, -0.44, 0.7, 0.2, 0.19, 0.24), egg(...h, 0.19, 0.16, 0.18)), [k * 0.46, -0.41, 0.66], 10, paw, dye(k0, k1));
    const f: V3 = [k * 0.6, -0.72, 0.5];
    const pads = (p: V3): number => {
      let q = near(p, f[0], f[1] - 0.05, 0.12, 0.09) * 0.1;
      for (const a of [-0.75, 0, 0.75]) q = Math.max(q, near(p, f[0] + Math.sin(a) * 0.16, f[1] + 0.1 + (Math.cos(a) - 1) * 0.1, 0.05, 0.05) * 0.05);
      return q;
    };
    s.cast(egg(...f, 0.27, 0.25, 0.24), f, 10, PART.body, (p, n) => ({ a: dye(k0, k1)(p, n).a, b: rgb(0xb98d92), s: p[2] > f[2] + 0.1 ? pads(p) : -1 }), 0.8);
  });
  m.eyes(head, 0.32, 0.17, 0.095, rgb(0x4d454e), { thick: 0.032, wide: 1.25, ink: rgb(0xfff4e6) });
  const n = front(head, 0, 0.04).p;
  s.cast(egg(0, 0.045, n[2], 0.095, 0.06, 0.055), [0, 0.045, n[2]], 6, PART.head, flat(k1), 0);
  m.mouth(head, -0.05, 0.12, { thick: 0.024, h: 0.22, grin: 0.95 });
  m.nose = [0.1, 0.03, n[2] + 0.05];
  return m.done(0xfff6ea, 0.072);
}

function tiger(): Toy {
  const m = new Maker(0.92);
  const { s } = m;
  const [c, d, w, ink] = [rgb(0xf7983a), rgb(0xdd6a1c), rgb(0xfff6e8), rgb(0x3a2220)];
  /** 끝이 뾰족한 줄무늬: 가장자리에서 안쪽으로 */
  const fang = (a: number, b: number, w0: number): number => Math.min(w0 * Math.min(1, a * 2.6) - Math.abs(b), a);
  const body = join(0.2, egg(0, -0.14, -0.1, 0.98, 0.85, 0.87), egg(0, -0.4, 0.3, 0.66, 0.46, 0.46));
  s.cast(body, [0, -0.14, -0.05], 20, PART.body, (p, n) => {
    // 몸 옆에서 앞으로 뾰족해지는 줄 셋
    const a = dye(c, d)(p, n).a;
    const belly = p[2] > 0 ? near(p, 0, -0.62, 0.56, 0.5) * 0.4 : -1;
    if (belly > -0.12) return { a, b: w, s: belly };
    const x = Math.abs(p[0]);
    let q = -0.3;
    for (const y of [0.5, 0.12, -0.26]) q = Math.max(q, fang(x - 0.45, p[1] - y - (1 - x) * 0.3, 0.085));
    return { a, b: ink, s: q };
  });
  const head = join(0.28, egg(0, 0.15, 0.36, 0.77, 0.62, 0.58), egg(-0.44, -0.07, 0.46, 0.36, 0.32, 0.36), egg(0.44, -0.07, 0.46, 0.36, 0.32, 0.36), egg(-0.12, -0.09, 0.88, 0.2, 0.15, 0.17), egg(0.12, -0.09, 0.88, 0.2, 0.15, 0.17));
  s.cast(head, [0, 0.1, 0.42], 26, PART.head, (p, n) => {
    const x = Math.abs(p[0]);
    const a = blush(dye(rgb(0xffa84a), c)(p, n).a, p, 0.5, 0.0, 0.2, 0.55);
    const white = p[2] > 0.25 ? Math.max(near(p, 0, -0.2, 0.42, 0.28) * 0.34, near([x, p[1], 0], 0.31, 0.4, 0.14, 0.075) * 0.09, near([x, p[1], 0], 0.62, -0.18, 0.2, 0.16) * 0.2) : -1;
    if (white > -0.03) return { a, b: w, s: white };
    let q = -0.3;
    if (p[2] > -0.2) {
      // 이마의 줄 셋과 볼의 줄
      for (const [y, l] of [[0.69, 0.36], [0.53, 0.26]] as const) q = Math.max(q, 0.062 * (1 - (x / l) ** 2) - Math.abs(p[1] - y + x * x * 0.6));
      
      for (const [y, e] of [[0.3, 0.55], [0.06, 0.58]] as const) q = Math.max(q, fang(x - e, p[1] - y - (x - 0.7) * 0.15, 0.072));
    }
    return { a, b: ink, s: q };
  });
  both((k) => {
    const part = k < 0 ? PART.earL : PART.earR;
    const e: V3 = [k * 0.55, 0.7, 0.2];
    m.hang(part, [k * 0.44, 0.56, 0.2]);
    s.cast(carve(0.05, egg(...e, 0.25, 0.25, 0.13), egg(e[0], e[1], e[2] + 0.16, 0.18, 0.18, 0.12)), [e[0], e[1], e[2] - 0.03], 10, part, (p) => {
      const r = Math.hypot(p[0] - e[0], p[1] - e[1]);
      return p[2] > e[2] ? { a: c, b: w, s: 0.165 - r } : { a: ink, b: w, s: 0.09 - r };
    });
    const h: V3 = [k * 0.25, -0.53, 0.84];
    const paw = k < 0 ? PART.pawL : PART.pawR;
    m.hang(paw, [k * 0.35, -0.45, 0.5]);
    s.cast(join(0.05, egg(...h, 0.22, 0.16, 0.25), egg(h[0] - 0.11, h[1] - 0.03, h[2] + 0.17, 0.08, 0.09, 0.09), egg(h[0], h[1] - 0.03, h[2] + 0.2, 0.08, 0.09, 0.09), egg(h[0] + 0.11, h[1] - 0.03, h[2] + 0.17, 0.08, 0.09, 0.09)), h, 8, paw, dye(w, rgb(0xf0ddc6)));
    for (const [y, q] of [[-0.06, 0.05], [-0.15, -0.05]] as const) {
      const a = front(head, k * 0.33, y).p;
      s.tube([a, [k * 0.6, y + q * 0.6, a[2] + 0.02], [k * 0.88, y + q * 1.4, a[2] - 0.16]], [0.012, 0.009, 0.005], 4, PART.head, flat(rgb(0xfffaf0)), 0, 1, [0, 1, 0], 5);
    }
  });
  curl(m, 0.165, (_, n) => ({ a: mix(c, d, 0.3), b: ink, s: n[1] > 0.88 ? n[1] - 0.9 : 0.045 - Math.abs(((n[1] * 6.5) % 1) - 0.5) * 0.18 }));
  m.eyes(head, 0.32, 0.17, 0.1, rgb(0xf0922f), { thick: 0.032, wide: 1.28 });
  const n = front(head, 0, 0.03).p;
  s.cast(join(0.03, egg(0, 0.05, n[2], 0.095, 0.04, 0.05), egg(0, 0.02, n[2] + 0.005, 0.05, 0.05, 0.05)), [0, 0.04, n[2]], 6, PART.head, flat(rgb(0xe8667a)), 0);
  m.mouth(head, -0.07, 0.135, { thick: 0.024, h: 0.24 });
  m.nose = [0.09, 0.02, n[2] + 0.05];
  return m.done(0xffa347, 0.062);
}

function elephant(): Toy {
  const m = new Maker();
  const { s } = m;
  const [c, d, l, pink] = [rgb(0x7f97b4), rgb(0x566f92), rgb(0x92a9c4), rgb(0xf09aa8)];
  const body = join(0.2, egg(0, -0.12, -0.1, 0.98, 0.87, 0.88), egg(0, -0.4, 0.3, 0.7, 0.48, 0.48));
  s.cast(body, [0, -0.12, -0.05], 14, PART.body, (p, n) => ({ a: dye(c, d)(p, n).a }), 0.55);
  const head = join(0.3, egg(0, 0.2, 0.36, 0.66, 0.6, 0.58), egg(-0.34, -0.06, 0.48, 0.34, 0.32, 0.36), egg(0.34, -0.06, 0.48, 0.34, 0.32, 0.36), egg(0, 0.02, 0.84, 0.24, 0.22, 0.2));
  s.cast(head, [0, 0.12, 0.42], 18, PART.head, (p, n) => ({ a: blush(dye(l, c)(p, n).a, p, 0.45, -0.06, 0.22, 0.8, pink) }), 0.55);
  both((k) => {
    // 커다란 귀: 앞이 오목하고 가장자리가 말린다
    const part = k < 0 ? PART.earL : PART.earR;
    m.hang(part, [k * 0.56, 0.26, 0.26]);
    const e: V3 = [k * 0.9, 0.22, 0.22];
    const ear = join(0.25, egg(...e, 0.44, 0.5, 0.1), egg(k * 0.84, -0.12, 0.26, 0.28, 0.32, 0.1));
    s.cast(carve(0.06, ear, egg(k * 0.88, 0.16, 0.38, 0.32, 0.42, 0.11)), [k * 0.88, 0.14, 0.18], 14, part, (p) => ({ a: mix(c, d, 0.25), b: pink, s: p[2] > 0.2 ? Math.max(near(p, k * 0.88, 0.2, 0.33, 0.37), near(p, k * 0.83, -0.1, 0.19, 0.24)) * 0.3 : -1 }), 0.5);
    const h: V3 = [k * 0.42, -0.62, 0.74];
    const paw = k < 0 ? PART.pawL : PART.pawR;
    m.hang(paw, [k * 0.45, -0.5, 0.4]);
    s.cast(egg(...h, 0.25, 0.2, 0.3), h, 10, paw, (p, n) => {
      let q = -1;
      for (const x of [-0.13, 0, 0.13]) q = Math.max(q, near(p, h[0] + x, h[1] - 0.09, 0.058, 0.06) * 0.06);
      return { a: dye(c, d)(p, n).a, b: rgb(0xfff1df), s: p[2] > h[2] + 0.1 ? q : -1 };
    }, 0.5);
    // 엄니
    const t = front(head, k * 0.2, -0.12).p;
    s.tube([[t[0], t[1], t[2] - 0.05], [k * 0.23, -0.2, t[2] + 0.07], [k * 0.22, -0.25, t[2] + 0.17]], [0.055, 0.05, 0.025], 8, PART.head, flat(rgb(0xfff6e4)), 0, 1, [1, 0, 0], 6);
  });
  // 코: 앞으로 내려와 앞발 위에 말아 얹는다. 앞쪽에만 얕은 주름 다섯 (주름 하나에 마디 아홉)
  m.hang(PART.tail, [0, 0.06, 0.9]);
  s.tube([[0, 0.1, 0.86], [0, -0.02, 1.04], [0.01, -0.22, 1.13], [0.04, -0.42, 1.15], [0.14, -0.57, 1.14], [0.3, -0.58, 1.12], [0.36, -0.46, 1.12]], [0.2, 0.185, 0.155, 0.135, 0.12, 0.11, 0.1], 14, PART.tail, (_, n) => ({ a: mix(l, c, n[1] * 0.8), b: mix(c, d, 0.6), s: Math.min(0.012 - Math.abs(((n[1] * 6) % 1) - 0.5) * 0.09, (n[1] - 0.12) * 0.3, (0.88 - n[1]) * 0.3, (n[0] - 0.1) * 0.05) }), 0.4, 1, [1, 0, 0], 54);
  m.eyes(head, 0.33, 0.19, 0.09, rgb(0x93abc1), { thick: 0.03, wide: 1.35 });
  m.mouth(head, -0.13, 0.17, { line: false, h: 0.24, tongue: 0.12 });
  m.nose = [0.38, -0.4, 1.2];
  return m.done(0xaec4d8, 0.03);
}

function whale(): Toy {
  const m = new Maker();
  const { s } = m;
  const [c, d, w] = [rgb(0x4f93dc), rgb(0x2c62ad), rgb(0xf3f9ff)];
  // 몸과 머리가 한 덩어리
  const all = join(0.3, egg(0, 0.0, 0, 1.0, 0.86, 0.94), egg(0, -0.2, 0.28, 0.86, 0.6, 0.66));
  s.cast(all, [0, -0.04, 0.05], 24, PART.head, (p, n) => {
    const x = Math.abs(p[0]);
    const line = -0.2 + x * x * 0.24 - p[1];
    const groove = Math.min(0.011 - Math.abs((((p[0] + 5) * 6.2) % 1) - 0.5) / 6.2, line - 0.13, 0.72 - x);
    const spot = Math.max(near(p, -0.42, 0.62, 0.1, 0.06), near(p, 0.32, 0.7, 0.07, 0.045), near(p, 0.56, 0.5, 0.06, 0.05), near(p, -0.6, 0.42, 0.05, 0.05)) * 0.06;
    const a = blush(dye(rgb(0x63a8ec), c)(p, n).a, p, 0.66, -0.1, 0.2, 0.7, rgb(0xff9fb0));
    if (p[2] < -0.25) return { a, b: w, s: -0.3 };
    if (groove > -0.02) return { a: mix(rgb(0xd2e2f4), w, soft(-0.95, -0.35, p[1])), b: rgb(0x9fbfe2), s: groove };
    if (line > 0.03) return { a: mix(rgb(0xd2e2f4), w, soft(-0.95, -0.35, p[1])), b: w, s: -0.1 };
    return line > spot ? { a, b: w, s: line } : { a, b: rgb(0x8ec2f5), s: spot };
  }, 0.5);
  both((k) => {
    const paw = k < 0 ? PART.pawL : PART.pawR;
    m.hang(paw, [k * 0.8, -0.34, 0.4]);
    const f = join(0.16, egg(k * 0.86, -0.46, 0.44, 0.24, 0.14, 0.24, -k * 0.5), egg(k * 1.0, -0.64, 0.5, 0.22, 0.09, 0.17, -k * 0.75));
    s.cast(f, [k * 0.92, -0.54, 0.47], 10, paw, (p, n) => ({ a: dye(c, d)(p, n).a, b: w, s: n[1] < -0.3 ? 0.05 : -0.05 }), 0.4);
  });
  // 등 뒤로 올라온 꼬리
  m.hang(PART.tail, [0.6, 0.55, -0.35]);
  s.tube([[0.5, 0.4, -0.45], [0.74, 0.74, -0.4], [0.84, 1.0, -0.26]], [0.26, 0.15, 0.1], 12, PART.tail, dye(c, d), 0.5, 1, [0, 0, 1], 8);
  const flukes = join(0.1, egg(0.6, 1.16, -0.2, 0.28, 0.13, 0.1, -0.35), egg(1.08, 1.08, -0.2, 0.28, 0.13, 0.1, 0.05 + 0.55), egg(0.84, 1.04, -0.24, 0.12, 0.12, 0.09));
  s.cast(flukes, [0.84, 1.07, -0.22], 12, PART.tail, dye(rgb(0x5fa3e8), c), 0.5);
  m.eyes(all, 0.52, 0.06, 0.082, rgb(0x4888d0), { thick: 0.028, wide: 1.4 });
  m.mouth(all, -0.14, 0.34, { kind: 'smile', thick: 0.024, ink: rgb(0x1d3f74), h: 0.34, tongue: 0.12 });
  const b = front(all, 0.1, 0.55).p;
  m.nose = [0, 0.86, b[2] - 0.2];
  return m.done(0x66aef2, 0.028, 0.35);
}

const MAKERS = [chick, hamster, frog, rabbit, cat, penguin, panda, tiger, elephant, whale];
/** 한 마리 빚기. rough가 1보다 작으면 그만큼 성기게 */
export function buildToy(kind: number, how = 1): Toy {
  rough = how;
  return MAKERS[kind]!();
}
export const COLORS = [0xffd64a, 0xe8a35c, 0x8ed256, 0xffb3bf, 0xb9a8e0, 0x5f7fc8, 0xfff6ea, 0xffa347, 0xaec4d8, 0x66aef2];
