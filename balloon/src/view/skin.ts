// 둥근 것들을 부드럽게 이어 붙인 겉모습을 삼각형으로 (surface nets). 장갑처럼 매끈한 덩어리를 그림 파일 없이 만든다.
import * as THREE from 'three';

type V3 = readonly [number, number, number];
/** 겉에서의 거리. 안쪽이면 0보다 작다 */
export type Solid = (x: number, y: number, z: number) => number;

const { abs, hypot, max, min, sqrt } = Math;

/** 끝의 굵기가 다른 둥근 막대 */
export function rod(a: V3, b: V3, r0: number, r1: number): Solid {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = dx * dx + dy * dy + dz * dz || 1;
  return (x, y, z) => {
    const k = max(0, min(1, ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / len));
    return hypot(x - a[0] - dx * k, y - a[1] - dy * k, z - a[2] - dz * k) - (r0 + (r1 - r0) * k);
  };
}
/** 모서리가 둥근 상자 */
export function box(at: V3, half: V3, round: number): Solid {
  return (x, y, z) => {
    const [a, b, c] = [abs(x - at[0]) - half[0] + round, abs(y - at[1]) - half[1] + round, abs(z - at[2]) - half[2] + round];
    return sqrt(max(a, 0) ** 2 + max(b, 0) ** 2 + max(c, 0) ** 2) + min(max(a, b, c), 0) - round;
  };
}
/** k만큼 살이 붙으며 이어진다 */
export function blend(k: number, ...list: Solid[]): Solid {
  return (x, y, z) => {
    let d = list[0]!(x, y, z);
    for (let i = 1; i < list.length; i++) {
      const e = list[i]!(x, y, z);
      const h = max(k - abs(d - e), 0) / k;
      d = min(d, e) - h * h * k * 0.25;
    }
    return d;
  };
}

/** lo에서 hi까지를 cell 크기의 칸으로 나누어 겉을 만든다 */
export function skin(f: Solid, lo: V3, hi: V3, cell: number): THREE.BufferGeometry {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i]! - lo[i]!) / cell) + 1) as [number, number, number];
  const [nx, ny, nz] = n;
  const at = (i: number, j: number, k: number): number => i + nx * (j + ny * k);
  const d = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) d[at(i, j, k)] = f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  const who = new Int32Array(d.length).fill(-1);
  const pos: number[] = [];
  const nor: number[] = [];
  const index: number[] = [];
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        // 이 칸의 모서리들이 겉과 만나는 곳의 평균이 점 하나
        let [x, y, z, c] = [0, 0, 0, 0];
        for (let e = 0; e < 12; e++) {
          const axis = e >> 2;
          const [u, v] = [e & 1, (e >> 1) & 1];
          const a = [0, 0, 0];
          a[(axis + 1) % 3] = u;
          a[(axis + 2) % 3] = v;
          const b = [...a];
          b[axis] = 1;
          const p = d[at(i + a[0]!, j + a[1]!, k + a[2]!)]!;
          const q = d[at(i + b[0]!, j + b[1]!, k + b[2]!)]!;
          if (p < 0 === q < 0) continue;
          const t = p / (p - q);
          x += a[0]! + (b[0]! - a[0]!) * t;
          y += a[1]! + (b[1]! - a[1]!) * t;
          z += a[2]! + (b[2]! - a[2]!) * t;
          c++;
        }
        if (!c) continue;
        who[at(i, j, k)] = pos.length / 3;
        const [px, py, pz] = [lo[0] + (i + x / c) * cell, lo[1] + (j + y / c) * cell, lo[2] + (k + z / c) * cell];
        pos.push(px, py, pz);
        const h = cell * 0.5;
        const g = [f(px + h, py, pz) - f(px - h, py, pz), f(px, py + h, pz) - f(px, py - h, pz), f(px, py, pz + h) - f(px, py, pz - h)];
        const len = hypot(...g) || 1;
        nor.push(g[0]! / len, g[1]! / len, g[2]! / len);
      }
    }
  }
  // 겉을 지나는 모서리마다 둘레의 네 칸을 잇는다
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const p = d[at(i, j, k)]!;
        for (let axis = 0; axis < 3; axis++) {
          const step = [0, 0, 0];
          step[axis] = 1;
          const q = d[at(i + step[0]!, j + step[1]!, k + step[2]!)]!;
          if (p < 0 === q < 0) continue;
          const u = [0, 0, 0];
          const v = [0, 0, 0];
          u[(axis + 1) % 3] = 1;
          v[(axis + 2) % 3] = 1;
          const cellAt = (a: number, b: number): number => who[at(i - u[0]! * a - v[0]! * b, j - u[1]! * a - v[1]! * b, k - u[2]! * a - v[2]! * b)]!;
          const four = [cellAt(0, 0), cellAt(1, 0), cellAt(1, 1), cellAt(0, 1)] as const;
          const [a, b, c, e] = p < 0 ? four : ([four[3], four[2], four[1], four[0]] as const);
          index.push(a, b, c, a, c, e);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(index);
  return g;
}
