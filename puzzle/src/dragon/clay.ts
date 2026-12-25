// 꼭짓점을 쌓아 모양 하나를 만드는 그릇. 조각마다 매끄러운 법선을 스스로 계산한다.
import * as THREE from 'three';

export type V3 = readonly [number, number, number];
/** sRGB 색 → 선형 */
export function rgb(hex: number): V3 {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}
export const blend = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const dim = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

export class Clay {
  /** 공을 얼마나 잘게 나누나 (눈앞에서 볼 것은 2) */
  private readonly fine: number;
  constructor(fine = 1) {
    this.fine = fine;
  }
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  /** [거칠기, 금속, 스스로 빛남] */
  readonly look: number[] = [];
  readonly at: number[] = [];
  /** 조각 안의 자리 [가로 -1~1, 세로 0~1]: 무늬를 셰이더가 또렷하게 그린다 */
  readonly tile: number[] = [];
  /** 덧칠 [색, 경계까지의 값]: 경계는 셰이더가 매끈하게 자른다 (배의 흰 무늬) */
  readonly over: number[] = [];
  readonly idx: number[] = [];

  get count(): number {
    return this.pos.length / 3;
  }
  get triangles(): number {
    return this.idx.length / 3;
  }

  add(p: V3, c: V3, rough: number, metal = 0, glow = 0, d = 0, lag = 0, u = 0, v = 0): number {
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(0, 0, 0);
    this.col.push(c[0], c[1], c[2]);
    this.look.push(rough, metal, glow);
    this.at.push(d, lag);
    this.tile.push(u, v);
    this.over.push(0, 0, 0, -1);
    return this.count - 1;
  }
  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }
  quad(a: number, b: number, c: number, d: number): void {
    this.idx.push(a, b, c, a, c, d);
  }
  /** from번째 세모부터 끝까지의 법선. 등뼈에 붙는 것은 z 대신 d로 잰다 */
  shade(fromTri: number, alongSpine = false): void {
    const { pos, nor, idx, at } = this;
    const z = (i: number): number => (alongSpine ? at[i * 2]! + pos[i * 3 + 2]! : pos[i * 3 + 2]!);
    const seen = new Set<number>();
    for (let t = fromTri * 3; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t]!, idx[t + 1]!, idx[t + 2]!];
      const [ax, ay, az] = [pos[a * 3]!, pos[a * 3 + 1]!, z(a)];
      const [ux, uy, uz] = [pos[b * 3]! - ax, pos[b * 3 + 1]! - ay, z(b) - az];
      const [vx, vy, vz] = [pos[c * 3]! - ax, pos[c * 3 + 1]! - ay, z(c) - az];
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      for (const i of [a, b, c]) {
        seen.add(i);
        for (let k = 0; k < 3; k++) nor[i * 3 + k]! += n[k]!;
      }
    }
    for (const i of seen) {
      const l = Math.hypot(nor[i * 3]!, nor[i * 3 + 1]!, nor[i * 3 + 2]!) || 1;
      for (let k = 0; k < 3; k++) nor[i * 3 + k]! /= l;
    }
  }

  build(spine = false): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', this.fine > 1 ? new THREE.BufferAttribute(new Int16Array(this.nor.map((v) => Math.round(v * 32767))), 3, true) : new THREE.BufferAttribute(new Int8Array(this.nor.map((v) => Math.round(v * 127))), 3, true));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.col.map((v) => Math.round(Math.sqrt(Math.min(1, Math.max(0, v))) * 255))), 3, true));
    g.setAttribute('aLook', new THREE.BufferAttribute(new Uint8Array(this.look.map((v) => Math.round(Math.min(1, v) * 255))), 3, true));
    if (this.over.some((v, i) => i % 4 === 3 && v > -1)) {
      g.setAttribute('aOver', new THREE.BufferAttribute(new Int8Array(this.over.map((v, i) => Math.round((i % 4 === 3 ? Math.max(-1, Math.min(1, v)) : Math.sqrt(v)) * 127))), 4, true));
    }
    if (spine) {
      g.setAttribute('aAt', new THREE.BufferAttribute(new Float32Array(this.at), 2));
      g.setAttribute('aTile', new THREE.BufferAttribute(new Int8Array(this.tile.map((v) => Math.round(Math.max(-1, Math.min(1, v)) * 127))), 2, true));
    }
    g.setIndex(this.count > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.idx), 1) : new THREE.BufferAttribute(new Uint16Array(this.idx), 1));
    return g;
  }

  // ── 자주 쓰는 모양 ──

  /** 찌그러진 공. 위아래로 seg칸 */
  ball(center: V3, r: V3, c: V3 | ((n: V3) => V3), rough: number, seg = 10, metal = 0, glow = 0, turn: V3 = [0, 0, 0], shape?: (n: V3) => number, over?: { c: V3; f: (n: V3) => number }): void {
    const t0 = this.triangles;
    seg = Math.round(seg * (seg > 9 ? 1 + (this.fine - 1) * 0.75 : this.fine));
    const w = Math.round(seg * 1.5);
    const e = new THREE.Euler(turn[0], turn[1], turn[2]);
    const v = new THREE.Vector3();
    const base = this.count;
    for (let j = 0; j <= seg; j++) {
      const ph = (j / seg) * Math.PI;
      for (let i = 0; i <= w; i++) {
        const th = (i / w) * Math.PI * 2;
        const n: V3 = [Math.sin(ph) * Math.sin(th), Math.cos(ph), Math.sin(ph) * Math.cos(th)];
        const k = shape ? shape(n) : 1;
        v.set(n[0] * r[0] * k, n[1] * r[1] * k, n[2] * r[2] * k).applyEuler(e);
        this.add([center[0] + v.x, center[1] + v.y, center[2] + v.z], typeof c === 'function' ? c(n) : c, rough, metal, glow);
        if (over) this.over.splice(-4, 4, ...over.c, over.f(n));
        if (j && i) {
          const o = base + j * (w + 1) + i;
          if (j > 1) this.tri(o, o - w - 1, o - w - 2);
          if (j < seg) this.tri(o, o - w - 2, o - 1);
        }
      }
    }
    this.shade(t0);
    // 이음매의 법선을 맞춘다
    for (let j = 0; j <= seg; j++) {
      const [a, b] = [base + j * (w + 1), base + j * (w + 1) + w];
      for (let k = 0; k < 3; k++) {
        const m = this.nor[a * 3 + k]! + this.nor[b * 3 + k]!;
        this.nor[a * 3 + k] = this.nor[b * 3 + k] = m;
      }
      for (const i of [a, b]) {
        const l = Math.hypot(this.nor[i * 3]!, this.nor[i * 3 + 1]!, this.nor[i * 3 + 2]!) || 1;
        for (let k = 0; k < 3; k++) this.nor[i * 3 + k]! /= l;
      }
    }
  }
}
