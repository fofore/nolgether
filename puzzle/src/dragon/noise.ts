// 3차원 잡음 한 덩이. 불, 재, 흩어지는 비늘이 모두 이것을 읽는다. 어느 쪽에서 봐도 같은 자리에 같은 무늬가 있다.
import * as THREE from 'three';
import { seeded } from './numbers.ts';

const N = 32;

function lattice(period: number, rnd: () => number): (x: number, y: number, z: number) => number {
  const v = Float32Array.from({ length: period ** 3 }, rnd);
  const at = (x: number, y: number, z: number): number => v[(((z % period) * period + (y % period)) * period + (x % period))]!;
  const f = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y, z) => {
    const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const [u, w, q] = [f(x - i), f(y - j), f(z - k)];
    const l = (a: number, b: number, t: number): number => a + (b - a) * t;
    return l(
      l(l(at(i, j, k), at(i + 1, j, k), u), l(at(i, j + 1, k), at(i + 1, j + 1, k), u), w),
      l(l(at(i, j, k + 1), at(i + 1, j, k + 1), u), l(at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1), u), w),
      q,
    );
  };
}

/** R = 뭉게뭉게(세 겹), G = 잘게 */
export function makeNoise(): THREE.Data3DTexture {
  const rnd = seeded(99);
  const [a, b, c] = [lattice(4, rnd), lattice(8, rnd), lattice(16, rnd)];
  const d = new Uint8Array(N ** 3 * 2);
  let o = 0;
  for (let z = 0; z < N; z++) {
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const [p, q, r] = [x / N, y / N, z / N];
        const n1 = a(p * 4, q * 4, r * 4);
        const n2 = b(p * 8, q * 8, r * 8);
        const n3 = c(p * 16, q * 16, r * 16);
        const m = (n1 * 0.55 + n2 * 0.3 + n3 * 0.15 - 0.5) * 1.75 + 0.5;
        d[o++] = Math.max(0, Math.min(255, m * 255));
        d[o++] = Math.max(0, Math.min(255, ((n2 * 0.45 + n3 * 0.55 - 0.5) * 1.6 + 0.5) * 255));
      }
    }
  }
  const t = new THREE.Data3DTexture(d, N, N, N);
  t.format = THREE.RGFormat;
  t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
