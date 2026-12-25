// 인형 빚기: 둥근 덩어리를 매끄럽게 이어 붙인 모양(거리 함수)에서 겉면을 뜬다. 길이 1 = 동물의 반지름, 앞이 +z, 위가 +y.
import * as THREE from 'three';

export type V3 = readonly [number, number, number];
export type Shape = (x: number, y: number, z: number) => number;
/** 겉면의 색: 바탕색, 무늬색, 무늬 경계까지의 길이(안쪽이 +) */
export type Paint = (p: V3, n: V3) => { a: V3; b?: V3; s?: number };

export function rgb(hex: number): V3 {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}
export const mix = (a: V3, b: V3, k: number): V3 => {
  const t = Math.min(1, Math.max(0, k));
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
};
export const soft = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ── 모양 ──

/** 찌그러진 공. turn = z축으로 돌림 */
export function egg(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, turn = 0): Shape {
  const co = Math.cos(turn);
  const si = Math.sin(turn);
  return (x, y, z) => {
    const u = x - cx;
    const v = y - cy;
    const a = (u * co + v * si) / rx;
    const b = (-u * si + v * co) / ry;
    const c = (z - cz) / rz;
    const k0 = Math.sqrt(a * a + b * b + c * c);
    if (k0 < 1e-5) return -Math.min(rx, ry, rz);
    const k1 = Math.sqrt((a * a) / (rx * rx) + (b * b) / (ry * ry) + (c * c) / (rz * rz));
    return (k0 * (k0 - 1)) / k1;
  };
}
/** 매끄럽게 붙이기 */
export function join(k: number, ...list: Shape[]): Shape {
  return (x, y, z) => {
    let d = list[0]!(x, y, z);
    for (let i = 1; i < list.length; i++) {
      const e = list[i]!(x, y, z);
      const h = Math.max(0, k - Math.abs(d - e)) / k;
      d = Math.min(d, e) - h * h * h * k * (1 / 6);
    }
    return d;
  };
}
/** 매끄럽게 파내기 */
export function carve(k: number, from: Shape, by: Shape): Shape {
  return (x, y, z) => {
    const d = from(x, y, z);
    const e = -by(x, y, z);
    const h = Math.max(0, k - Math.abs(d - e)) / k;
    return Math.max(d, e) + h * h * h * k * (1 / 6);
  };
}

function slope(f: Shape, x: number, y: number, z: number): V3 {
  const h = 0.006;
  const a = f(x + h, y, z) - f(x - h, y, z);
  const b = f(x, y + h, z) - f(x, y - h, z);
  const c = f(x, y, z + h) - f(x, y, z - h);
  const l = Math.hypot(a, b, c) || 1;
  return [a / l, b / l, c / l];
}

/** 앞에서 본 (x, y) 자리의 겉면 */
export function front(f: Shape, x: number, y: number): { p: V3; n: V3 } {
  let z = 2;
  for (let i = 0; i < 80; i++) {
    const d = f(x, y, z);
    if (d < 0.0015) break;
    z -= Math.max(0.003, d * 0.8);
    if (z < -1) break;
  }
  return { p: [x, y, z], n: slope(f, x, y, z) };
}

/** 다 빚은 겉면. 일꾼(toy-worker.ts)이 만들어 넘겨줄 수 있게 숫자 묶음만 */
export interface Mesh {
  pos: Float32Array;
  nor: Int8Array;
  base: Uint8Array;
  mark: Uint8Array;
  info: Float32Array;
  /** 몸과, 털에 쓰는 성긴 그물 */
  idx: Uint16Array;
  thin: Uint16Array;
}

// ── 겉면을 모으는 그릇 ──

export class Sculpt {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  /** 바탕색 + 틈의 그늘 */
  readonly base: number[] = [];
  /** 무늬색 + 털 길이 */
  readonly mark: number[] = [];
  /** 무늬까지의 길이, 부위, 털 결의 자리 */
  readonly info: number[] = [];
  readonly idx: number[] = [];
  /** 털에 쓰는 성긴 그물 */
  readonly thin: number[] = [];
  /** 그물의 촘촘함: 작은 동물은 화면에서도 작으니 성기게 */
  fine = 1;
  /** 그늘을 잴 때 쓰는 온몸 */
  readonly solid: Shape[] = [];

  get count(): number {
    return this.pos.length / 3;
  }

  private add(p: V3, n: V3, part: number, paint: ReturnType<Paint>, fur: number, u: number, v: number): void {
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.base.push(...paint.a, 1);
    this.mark.push(...(paint.b ?? paint.a), fur);
    this.info.push(paint.s ?? -1, part, u, v);
  }

  /** 가운데에서 사방으로 쏘아 겉면을 뜬다. n = 한 면을 나누는 칸 (짝수) */
  cast(f: Shape, c: V3, n: number, part: number, paint: Paint, fur = 1): void {
    n = Math.max(2, Math.round((n * this.fine) / 2) * 2);
    for (let face = 0; face < 6; face++) {
      const start = this.count;
      for (let j = 0; j <= n; j++) {
        for (let i = 0; i <= n; i++) {
          const a = Math.tan(((i / n) * 2 - 1) * (Math.PI / 4));
          const b = Math.tan(((j / n) * 2 - 1) * (Math.PI / 4));
          let d: [number, number, number];
          if (face === 0) d = [a, b, 1];
          else if (face === 1) d = [-a, b, -1];
          else if (face === 2) d = [1, b, -a];
          else if (face === 3) d = [-1, b, a];
          else if (face === 4) d = [a, 1, -b];
          else d = [a, -1, b];
          const l = Math.hypot(...d);
          d = [d[0] / l, d[1] / l, d[2] / l];
          let t = 0.03;
          let before = 0;
          for (let s = 0; s < 60; s++) {
            const e = f(c[0] + d[0] * t, c[1] + d[1] * t, c[2] + d[2] * t);
            if (e > -0.0006) break;
            before = t;
            t += Math.max(0.002, -e * 0.85);
          }
          for (let s = 0; s < 7; s++) {
            const m = (before + t) / 2;
            if (f(c[0] + d[0] * m, c[1] + d[1] * m, c[2] + d[2] * m) > 0) t = m;
            else before = m;
          }
          const p: V3 = [c[0] + d[0] * t, c[1] + d[1] * t, c[2] + d[2] * t];
          const nn = slope(f, ...p);
          this.add(p, nn, part, paint(p, nn), fur, (i / n) * t * 1.57 + face * 0.37, (j / n) * t * 1.57 + face * 0.61);
        }
      }
      const w = n + 1;
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const o = start + j * w + i;
          this.idx.push(o, o + 1, o + w + 1, o, o + w + 1, o + w);
        }
      }
      if (fur > 0) {
        const k = n >= 4 ? 2 : 1;
        for (let j = 0; j < n; j += k) {
          for (let i = 0; i < n; i += k) {
            const o = start + j * w + i;
            this.thin.push(o, o + k, o + k * w + k, o, o + k * w + k, o + k * w);
          }
        }
      }
    }
    this.solid.push(f);
  }

  /**
   * 굽은 대롱. 굵기는 점마다. flat < 1이면 up 쪽으로 납작하다. paint의 n.x에는 옆 자리(-1~1), p는 겉면 자리
   */
  tube(line: V3[], thick: number[], seg: number, part: number, paint: Paint, fur = 0, flat = 1, up: V3 = [0, 0, 1], steps = 0): void {
    const curve = line.length > 2 ? new THREE.CatmullRomCurve3(line.map((p) => new THREE.Vector3(...p)), false, 'centripetal') : new THREE.LineCurve3(new THREE.Vector3(...line[0]!), new THREE.Vector3(...line[1]!));
    const n = Math.max(4, Math.round((steps || (line.length - 1) * 4) * this.fine));
    seg = Math.max(5, Math.round(seg * this.fine));
    const start = this.count;
    const U = new THREE.Vector3(...up);
    const at = (k: number): number => {
      const f = Math.min(0.9999, Math.max(0, k)) * (thick.length - 1);
      const i = Math.floor(f);
      const t = f - i;
      const e = t * t * (3 - 2 * t);
      return thick[i]! + (thick[i + 1]! - thick[i]!) * e;
    };
    const cap = 2;
    const long = curve.getLength();
    for (let j = -cap; j <= n + cap; j++) {
      const k = Math.min(1, Math.max(0, j / n));
      const p = curve.getPointAt(k);
      const t = curve.getTangentAt(k);
      const side = new THREE.Vector3().crossVectors(t, U).normalize();
      const top = new THREE.Vector3().crossVectors(side, t).normalize();
      const over = j < 0 ? -j / cap : j > n ? (j - n) / cap : 0;
      const r = at(k);
      const ring = r * Math.cos((over * Math.PI) / 2);
      p.addScaledVector(t, Math.sin((over * Math.PI) / 2) * r * (j < 0 ? -1 : 1) * (flat < 1 ? 0.8 : 1));
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const [ca, sa] = [Math.cos(a), Math.sin(a)];
        const q: V3 = [p.x + (side.x * ca + top.x * sa * flat) * ring, p.y + (side.y * ca + top.y * sa * flat) * ring, p.z + (side.z * ca + top.z * sa * flat) * ring];
        const nn = new THREE.Vector3().addScaledVector(side, ca * flat).addScaledVector(top, sa).normalize().multiplyScalar(Math.max(0.05, 1 - over)).addScaledVector(t, over * (j < 0 ? -1 : 1)).normalize();
        const nv: V3 = [nn.x, nn.y, nn.z];
        this.add(q, nv, part, paint(q, [ca, k, sa]), fur, k * long, (i / seg) * r * 6.28);
      }
    }
    const w = seg + 1;
    const push = (list: number[], dj: number, di: number): void => {
      const rows = n + cap * 2;
      for (let j = 0; j < rows; j += dj) {
        for (let i = 0; i < seg; i += di) {
          const o = start + j * w + i;
          const up1 = Math.min(dj, rows - j) * w;
          const ri = Math.min(di, seg - i);
          list.push(o, o + up1 + ri, o + ri, o, o + up1, o + up1 + ri);
        }
      }
    };
    push(this.idx, 1, 1);
    if (fur > 0) push(this.thin, n > 30 ? 1 : 2, n > 30 ? 2 : 1);
  }

  /** 겉면에 딱 붙는 얇은 동그라미 (벌린 입, 코) */
  patch(f: Shape, cx: number, cy: number, w: number, h: number, part: number, paint: Paint, lift = 0.012, bulge = 0, bow = 0): void {
    const start = this.count;
    const [R, S] = this.fine < 0.6 ? [3, 12] : [5, 16];
    for (let j = 0; j <= R; j++) {
      for (let i = 0; i <= S; i++) {
        const a = (i / S) * Math.PI * 2;
        const k = j / R;
        const [x, y] = [cx + Math.cos(a) * k * w, cy + Math.sin(a) * k * h + bow * (Math.cos(a) * k) ** 2];
        const { p, n } = front(f, x, y);
        const out = lift + bulge * Math.sqrt(1 - k * k) - (j === R ? lift * 2 : 0);
        const q: V3 = [p[0] + n[0] * out, p[1] + n[1] * out, p[2] + n[2] * out];
        const m = new THREE.Vector3(n[0] + Math.cos(a) * k * (bulge ? 1 : 0), n[1] + Math.sin(a) * k * (bulge ? 1 : 0), n[2]).normalize();
        this.add(q, [m.x, m.y, m.z], part, paint(q, [Math.cos(a) * k, Math.sin(a) * k, 1]), 0, x, y);
      }
    }
    const l = S + 1;
    for (let j = 0; j < R; j++) for (let i = 0; i < S; i++) {
      const o = start + j * l + i;
      this.idx.push(o, o + l, o + l + 1, o, o + l + 1, o + 1);
    }
  }

  /** 눈꺼풀: 공의 위 절반, 끝에 속눈썹 선 */
  dome(c: V3, r: V3, part: number, color: V3, lash: V3): void {
    const start = this.count;
    const [R, S] = this.fine < 0.6 ? [5, 10] : [5, 14];
    for (let j = 0; j <= R; j++) {
      for (let i = 0; i <= S; i++) {
        const [a, e] = [(i / S) * Math.PI * 2, (j / R) * Math.PI * 0.5];
        const d: V3 = [Math.sin(e) * Math.cos(a), Math.cos(e), Math.sin(e) * Math.sin(a)];
        // 앞쪽 끝은 둥글게 들려 있다: 멍한 눈이 아니라 졸린 눈이 되게
        const lift = d[2] > 0 ? 0.34 * d[2] * d[2] * (j / R) ** 2 : 0;
        this.add([c[0] + d[0] * r[0], c[1] + (d[1] + lift) * r[1], c[2] + d[2] * r[2] * (1 - lift * 0.25)], d, part, { a: color, b: lash, s: (j / R - 0.89) * 0.5 }, 0, d[0], d[2]);
      }
    }
    const l = S + 1;
    for (let j = 0; j < R; j++) for (let i = 0; i < S; i++) {
      const o = start + j * l + i;
      this.idx.push(o, o + l, o + l + 1, o, o + l + 1, o + 1);
    }
  }

  /** 틈마다 그늘을 굽는다 */
  bake(skip: (part: number) => boolean): void {
    const { pos, nor, info, base, solid } = this;
    for (let i = 0; i < this.count; i++) {
      if (skip(info[i * 4 + 1]!)) continue;
      let dark = 0;
      for (const [h, w] of [[0.07, 1.2], [0.16, 0.9], [0.32, 0.5]] as const) {
        let d = 9;
        const [x, y, z] = [pos[i * 3]! + nor[i * 3]! * h, pos[i * 3 + 1]! + nor[i * 3 + 1]! * h, pos[i * 3 + 2]! + nor[i * 3 + 2]! * h];
        for (const f of solid) d = Math.min(d, f(x, y, z));
        dark += Math.max(0, (h - d) / h) * w;
      }
      base[i * 4 + 3] = Math.max(0.12, Math.exp(-dark * 0.55));
    }
  }

  build(): Mesh {
    // 바깥으로 도는 쪽이 앞면이 되게 하나씩 살핀다
    for (const list of [this.idx, this.thin]) {
      for (let t = 0; t < list.length; t += 3) {
        const [a, b, c] = [list[t]! * 3, list[t + 1]! * 3, list[t + 2]! * 3];
        const p = this.pos;
        const n = this.nor;
        const [ux, uy, uz] = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
        const [vx, vy, vz] = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
        const s = (uy * vz - uz * vy) * (n[a]! + n[b]! + n[c]!) + (uz * vx - ux * vz) * (n[a + 1]! + n[b + 1]! + n[c + 1]!) + (ux * vy - uy * vx) * (n[a + 2]! + n[b + 2]! + n[c + 2]!);
        if (s < 0) [list[t + 1], list[t + 2]] = [list[t + 2]!, list[t + 1]!];
      }
    }
    const byte = (l: number[]): Uint8Array => Uint8Array.from(l, (v, i) => Math.round((i % 4 === 3 ? Math.min(1, v) : Math.sqrt(Math.min(1, Math.max(0, v)))) * 255));
    return {
      pos: new Float32Array(this.pos),
      nor: Int8Array.from(this.nor, (v) => Math.round(v * 127)),
      base: byte(this.base),
      mark: byte(this.mark),
      info: new Float32Array(this.info),
      idx: new Uint16Array(this.idx),
      thin: new Uint16Array(this.thin),
    };
  }
}
