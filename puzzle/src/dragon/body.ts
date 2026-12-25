// 용의 몸: 겹친 비늘, 배의 판, 등의 갈기, 다리 넷, 꼬리털. 모두 하나의 모양이라 한 번에 그린다.
// 색과 거칠기는 받은 머리 모델의 목에서 재어 온 값이다. 길이 1 = 머리 모델의 1.
import * as THREE from 'three';
import { Clay, blend, dim, rgb, type V3 } from './clay.ts';
import { DRAGON, clamp, mix, seeded, smooth } from './numbers.ts';

/** 머리 모델의 목이 잘린 자리 (목 뼈대를 따라 잰 길이). 등 쪽은 짧고 배 쪽은 길게 비스듬히 잘려 있다 */
export const CUT = 0.93;
export const cutAt = (theta: number): number => CUT - 0.1 * Math.cos(theta);

/** aLook의 셋째 칸: 무엇의 무늬인가 */
const KIND = { plain: 0, scale: 1 / 3, belly: 2 / 3, mane: 1 } as const;
const SCALE = { deep: rgb(0x04190f), dark: rgb(0x0a3324), mid: rgb(0x12503a) };
const BELLY = { groove: rgb(0x76532f), dark: rgb(0xa98860), mid: rgb(0xd6c6ae), light: rgb(0xefe6d8), jade: rgb(0xb4d2c0) };
const MANE = { root: rgb(0x8a3810), dark: rgb(0xa94e1b), mid: rgb(0xc8702f), light: rgb(0xe39c52), tip: rgb(0xf9cf82) };
const GOLD = { dark: rgb(0xa06a24), light: rgb(0xf0c169) };

const KEYS: readonly (readonly [number, number])[] = [[0, 0.33], [0.8, 0.35], [1.6, 0.375], [3, 0.392], [5, 0.395], [7.4, 0.335], [9.6, 0.23], [11.4, 0.125], [12.6, 0.05]];
/** 몸의 반지름 */
export function girth(d: number): number {
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1]![0] < d) i++;
  const [a, b] = [KEYS[i]!, KEYS[i + 1]!];
  const k = clamp((d - a[0]) / (b[0] - a[0]));
  return mix(a[1], b[1], mix(k, k * k * (3 - 2 * k), 0.5));
}
/** 배가 등보다 조금 납작하다. theta = 등에서 잰 각도 */
const around = (d: number, theta: number, h: number): readonly [number, number] => {
  const r = girth(d) + h;
  const y = Math.cos(theta);
  return [Math.sin(theta) * r * 1.02, y * r * (y < 0 ? 0.93 : 1)];
};
/** 배의 판이 차지하는 반각 */
const BELLY_HALF = 0.72;

function core(m: Clay): void {
  const t0 = m.triangles;
  const [N, W] = [84, 12];
  const base = m.count;
  for (let j = 0; j <= N; j++) {
    const d = mix(0.6, DRAGON.length, j / N);
    for (let i = 0; i <= W; i++) {
      const th = (i / W) * Math.PI * 2;
      const [x, y] = around(d, th, -0.028 - 0.03 * (1 - smooth(0.6, 1.2, d)));
      m.add([x, y, 0], SCALE.deep, 0.6, 0, 0, d);
      if (j && i) {
        const o = base + j * (W + 1) + i;
        m.quad(o - W - 2, o - 1, o, o - W - 1);
      }
    }
  }
  m.shade(t0, true);
}

function scales(m: Clay): void {
  const rnd = seeded(7);
  const span = Math.PI - BELLY_HALF + 0.1; // 등에서 한쪽으로
  let d = 0.7;
  for (let row = 0; d < DRAGON.length - 0.35; row++) {
    const R = girth(d);
    const size = R / 0.36;
    const n = d < 1.9 ? 18 : R > 0.24 ? 15 : R > 0.16 ? 12 : R > 0.1 ? 9 : 7;
    const wide = (span * 2) / n;
    const long = 0.17 * size * mix(0.8, 1, smooth(1, 2.6, d));
    const odd = row % 2;
    for (let i = 0; i < n + odd; i++) {
      const th = -span + wide * (i + (odd ? 0 : 0.5));
      if (Math.abs(th) > span + 0.02) continue;
      // 첫 줄은 머리의 목이 잘린 선을 따라, 그 위를 덮는다
      const root = row === 0 ? cutAt(th) - 0.14 : d + (cutAt(th) - CUT) * (1 - smooth(0.9, 2.4, d));
      if (row > 0 && root < cutAt(th) - 0.1) continue;
      scale(m, root, th, wide * 0.6, long * (row === 0 ? 1.12 : 1), size, 0.8 + rnd() * 0.4, rnd());
    }
    d += long * 0.56;
  }
}

function scale(m: Clay, root: number, th: number, half: number, long: number, size: number, tone: number, tilt: number): void {
  const t0 = m.triangles;
  const rows = [
    // [길이, 너비, 들림]
    [0, 0.82, -0.016],
    [0.42, 1, 0.012],
    [0.72, 0.86, 0.026],
    [0.9, 0.5, 0.034],
  ] as const;
  const base = m.count;
  rows.forEach(([v, w, h], r) => {
    for (let c = -1; c <= 1; c++) {
      const [x, y] = around(root + v * long, th + c * w * half, (h + (c ? 0 : 0.016)) * size);
      const col = dim(blend(SCALE.dark, SCALE.mid, r / 3), tone);
      m.add([x, y, 0], col, 0.38 + tilt * 0.06, 0, KIND.scale, root + v * long + (c ? 0 : 0.012 * size), 0, c, v);
    }
    if (r) {
      const o = base + r * 3;
      for (let c = 0; c < 2; c++) m.quad(o - 3 + c, o + c, o + 1 + c, o - 2 + c);
    }
  });
  const [x, y] = around(root + long, th, 0.036 * size);
  const tip = m.add([x, y, 0], dim(SCALE.mid, tone), 0.36, 0, KIND.scale, root + long, 0, 0, 1);
  m.tri(base + 9, tip, base + 10);
  m.tri(base + 10, tip, base + 11);
  m.shade(t0, true);
}

/** 배의 판: 가운데가 뒤로 처진 V 모양으로 겹친다 */
function belly(m: Clay): void {
  const rnd = seeded(21);
  let d = 0.78;
  for (let row = 0; d < DRAGON.length - 0.2; row++) {
    const size = girth(d) / 0.36;
    const long = 0.2 * size;
    const t0 = m.triangles;
    const base = m.count;
    const N = 8;
    const tone = 0.94 + rnd() * 0.12;
    const cool = rnd() < 0.16 ? 0.5 : 0;
    const rows = [[0, -0.02], [0.12, 0.004], [0.7, 0.016], [0.93, 0.02], [1.02, -0.012]] as const;
    rows.forEach(([v, h], r) => {
      for (let i = 0; i <= N; i++) {
        const u = (i / N) * 2 - 1;
        const th = Math.PI + u * BELLY_HALF * (1.04 - 0.05 * v);
        const lip = 1 - Math.abs(u) ** 6;
        const at = d + v * long + 0.12 * size * (1 - Math.abs(u)) - (row === 0 ? 0 : 0);
        const [x, y] = around(at, th, (h + 0.014 * (1 - Math.abs(u))) * size * mix(0.3, 1, lip));
        const face = blend(blend(BELLY.mid, BELLY.light, v), BELLY.jade, cool * (u > 0 ? 1 : 0.2));
        const col = r === 0 || r === 4 ? BELLY.groove : blend(face, BELLY.dark, (r === 1 ? 0.5 : 0) + 0.35 * u ** 4);
        m.add([x, y, 0], dim(col, tone), 0.44, 0, KIND.belly, at, 0, u, clamp(v));
      }
      if (r) {
        const o = base + r * (N + 1);
        for (let i = 0; i < N; i++) m.quad(o - N - 1 + i, o + i, o + 1 + i, o - N + i);
      }
    });
    m.shade(t0, true);
    d += long * 0.92;
  }
}

/** 조각한 듯한 털 한 갈래. 몸에서 나와 뒤로 눕고 끝이 다시 들린다 */
export function lock(m: Clay, o: { d: number; th: number; long: number; wide: number; lift: number; flick: number; side: number; drop?: number; tone?: number; lag?: number; base?: V3; gold?: number }): void {
  const t0 = m.triangles;
  const base = m.count;
  const N = 6;
  const W = 8;
  const { d, th, long, wide } = o;
  const [sx, sy] = around(d, th, -0.05 - (o.drop ?? 0));
  const out: V3 = [Math.sin(th), Math.cos(th), 0]; // 몸 밖으로
  const tan: V3 = [Math.cos(th), -Math.sin(th), 0]; // 옆으로
  const spine = (t: number): V3 => {
    const back = long * (t - 0.12 * Math.sin(t * Math.PI));
    const up = o.lift * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62) + o.flick * t ** 3;
    const s = o.side * (t * t) + o.side * 0.5 * Math.sin(t * Math.PI * 1.5) * 0.4;
    return [sx + out[0] * up + tan[0] * s, sy + out[1] * up + tan[1] * s, back];
  };
  const tone = o.tone ?? 1;
  for (let j = 0; j <= N; j++) {
    const t = j / N;
    const p = spine(t);
    const w = wide * [0.62, 1, 1.02, 0.86, 0.6, 0.3, 0][j]!;
    const thick = w * 0.5;
    // 갈래가 뻗는 쪽에 수직으로 눕힌 단면
    const q = spine(Math.min(1, t + 0.05));
    const r = spine(Math.max(0, t - 0.05));
    const rise = (q[0] - r[0]) * out[0] + (q[1] - r[1]) * out[1];
    const run = q[2] - r[2];
    const l = Math.hypot(rise, run) || 1;
    for (let i = 0; i < W; i++) {
      const a = (i / W) * Math.PI * 2;
      const crease = i % 2 ? 0.78 : 1.06; // 결: 골과 마루
      const u = Math.cos(a) * w * crease;
      const v = Math.sin(a) * thick * crease;
      const [no, nz] = [(run / l) * v, (-rise / l) * v];
      const k = clamp(t * 0.75 + (i % 2 ? -0.22 : 0.14));
      const col = k < 0.35 ? blend(o.base ?? MANE.dark, MANE.mid, k / 0.35) : k < 0.7 ? blend(MANE.mid, MANE.light, (k - 0.35) / 0.35) : blend(MANE.light, MANE.tip, (k - 0.7) / 0.3);
      const under = Math.sin(a) < -0.3 ? 0.62 : 1;
      m.add([p[0] + tan[0] * u + out[0] * no, p[1] + tan[1] * u + out[1] * no, p[2] + nz], dim(j === 0 ? MANE.root : col, tone * under), mix(0.48, 0.38, k), 0, KIND.mane, d, (o.lag ?? 1) * t, (i / W) * 2 - 1, t);
      if (j) {
        const n = (i + 1) % W;
        const c = base + j * W;
        if (j < N) m.quad(c - W + i, c - W + n, c + n, c + i);
        else m.tri(c - W + i, c - W + n, c + i);
      }
    }
  }
  m.shade(t0);
}

function mane(m: Clay): void {
  const rnd = seeded(5);
  for (let d = 0.42; d < DRAGON.length - 0.7; ) {
    const R = girth(d);
    // 목덜미에서 크고, 등에서 낮아졌다가, 꼬리로 갈수록 몸에 비해 다시 길어진다
    const big = 1 + 0.42 * (1 - smooth(0.7, 2.2, d)) + 0.35 * smooth(8, 11.5, d);
    const long = (0.95 * R + 0.24) * big * (0.88 + rnd() * 0.24);
    const near = 1 - smooth(0.5, 1.5, d);
    lock(m, { d, th: 0, long, wide: 0.42 * R * (1 + big * 0.16), lift: 0.6 * R * big + 0.06, flick: (0.3 + rnd() * 0.25) * R * big, side: (rnd() - 0.5) * 0.24, tone: 0.95 + rnd() * 0.12, drop: near * 0.02 });
    for (const s of [-1, 1]) {
      lock(m, { d: d + long * 0.22, th: s * (0.34 + rnd() * 0.12), long: long * 0.86, wide: 0.37 * R * (1 + big * 0.12), lift: 0.33 * R * big + 0.03, flick: (0.2 + rnd() * 0.25) * R * big, side: s * (0.08 + rnd() * 0.16), tone: 0.82 + rnd() * 0.12 });
    }
    d += 0.4 * long + 0.05;
  }
}

function tail(m: Clay): void {
  const rnd = seeded(11);
  const end = DRAGON.length;
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4;
    const r = i / 15;
    const long = mix(1.75, 0.8, r) * (0.9 + rnd() * 0.2);
    lock(m, { d: end - 0.1 - r * 0.75, th: i === 0 ? 0 : a, long, wide: mix(0.11, 0.09, r), lift: mix(0.02, 0.2, r), flick: mix(0.08, 0.3, r), side: (rnd() - 0.5) * 0.3, tone: 0.9 + rnd() * 0.18, lag: 1.25, drop: -0.02 });
  }
}

/** 다리: 짧고 통통한 허벅지, 팔뚝, 금빛 발톱 넷. 날 때는 뒤로 접혀 흔들린다 */
function leg(m: Clay, d: number, side: number, size: number): void {
  const R = girth(d);
  const joints: readonly (readonly [number, number, number, number])[] = [
    // [옆, 위, 뒤, 굵기]
    [0.55 * R, -0.35 * R, 0, 0.6],
    [1.02 * R, -0.78 * R, 0.1, 0.56],
    [1.2 * R, -1.18 * R, 0.3, 0.4],
    [1.18 * R, -1.42 * R, 0.52, 0.28],
    [1.12 * R, -1.72 * R, 0.52, 0.27],
    [1.1 * R, -1.94 * R, 0.4, 0.34],
    [1.1 * R, -2.02 * R, 0.26, 0.2],
  ].map(([x, y, z, r]) => [x! * side * size, y! * size, z! * size, r! * 0.34 * size] as const);
  const curve = new THREE.CatmullRomCurve3(joints.map((j) => new THREE.Vector3(j[0], j[1], j[2])));
  const [N, W] = [15, 9];
  const t0 = m.triangles;
  const base = m.count;
  const [p, t, x, y] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const ring = (k: number): number => {
    const f = k * (joints.length - 1);
    const i = Math.min(joints.length - 2, Math.floor(f));
    return mix(joints[i]![3], joints[i + 1]![3], f - i);
  };
  const frame = (k: number): void => {
    curve.getPoint(k, p);
    curve.getTangent(k, t);
    x.set(side, 0, 0).addScaledVector(t, -side * t.x).normalize();
    y.crossVectors(t, x);
  };
  const lagOf = (k: number): number => 0.42 * k * k;
  for (let j = 0; j <= N; j++) {
    const k = j / N;
    frame(k);
    const r = ring(k) * 0.94;
    for (let i = 0; i <= W; i++) {
      const a = (i / W) * Math.PI * 2;
      const [cx, cy] = [Math.cos(a), Math.sin(a)];
      const q = p.clone().addScaledVector(x, cx * r).addScaledVector(y, cy * r);
      m.add([q.x, q.y, q.z], blend(SCALE.dark, SCALE.deep, 0.5), 0.5, 0, 0, d, lagOf(k));
      if (j && i) {
        const o = base + j * (W + 1) + i;
        m.quad(o - W - 2, o - W - 1, o, o - 1);
      }
    }
  }
  m.shade(t0);
  // 다리의 비늘
  for (let j = 0; j < 12; j++) {
    const n = 7;
    for (let i = 0; i < n; i++) {
      const a = ((i + (j % 2) * 0.5) / n) * Math.PI * 2;
      const t1 = m.triangles;
      const s = m.count;
      const place = (k: number, da: number, h: number): V3 => {
        frame(clamp(k));
        const r = ring(clamp(k)) + h * size;
        p.addScaledVector(x, Math.cos(a + da) * r).addScaledVector(y, Math.sin(a + da) * r);
        return [p.x, p.y, p.z];
      };
      const k0 = 0.05 + j * 0.068;
      const w = 0.54;
      const tone = 0.85 + ((i * 7 + j * 3) % 5) * 0.07;
      const put = (k: number, da: number, h: number, u: number, v: number): void => void m.add(place(k, da, h), dim(blend(SCALE.dark, SCALE.mid, v), tone), 0.38, 0, KIND.scale, d, lagOf(k), u, v);
      put(k0, -w, -0.012, -1, 0);
      put(k0, 0, 0, 0, 0);
      put(k0, w, -0.012, 1, 0);
      put(k0 + 0.06, -w * 0.9, 0.012, -1, 0.55);
      put(k0 + 0.065, 0, 0.024, 0, 0.55);
      put(k0 + 0.06, w * 0.9, 0.012, 1, 0.55);
      put(k0 + 0.115, 0, 0.028, 0, 1);
      m.tri(s, s + 1, s + 4); m.tri(s, s + 4, s + 3); m.tri(s + 1, s + 2, s + 5); m.tri(s + 1, s + 5, s + 4); m.tri(s + 3, s + 4, s + 6); m.tri(s + 4, s + 5, s + 6); // prettier-ignore
      m.shade(t1);
    }
  }
  // 발톱
  frame(0.93);
  const foot = p.clone();
  for (let i = 0; i < 4; i++) {
    const spread = i < 3 ? (i - 1) * 0.55 : Math.PI * 0.94;
    const t2 = m.triangles;
    const s = m.count;
    const [L, r0] = [0.24 * size, 0.052 * size];
    const dir = new THREE.Vector3(Math.sin(spread) * 0.8, -0.35, -Math.cos(spread)).normalize();
    const sideways = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
    const upward = dir.clone().cross(sideways);
    for (let j = 0; j <= 4; j++) {
      const u = j / 4;
      const c = foot.clone().addScaledVector(dir, 0.05 * size + L * u).addScaledVector(upward, 0.07 * size * Math.sin(u * Math.PI * 0.8) - 0.1 * size * u * u);
      const r = r0 * [1, 1.12, 0.86, 0.5, 0.02][j]!;
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const q = c.clone().addScaledVector(sideways, Math.cos(a) * r).addScaledVector(upward, Math.sin(a) * r);
        m.add([q.x, q.y, q.z], j < 2 ? blend(SCALE.mid, GOLD.dark, j) : blend(GOLD.dark, GOLD.light, u), 0.3, j < 2 ? 0 : 0.5, 0, d, 0.42);
        if (j) {
          const n = (k + 1) % 6;
          const o = s + j * 6;
          m.quad(o - 6 + k, o - 6 + n, o + n, o + k);
        }
      }
    }
    m.shade(t2);
  }
  // 팔꿈치 털
  for (let i = 0; i < 3; i++) {
    const before = m.count;
    lock(m, { d, th: 0, long: (0.62 - i * 0.12) * size, wide: 0.08 * size, lift: (0.05 + i * 0.1) * size, flick: 0.12 * size, side: side * (i - 1) * 0.1 * size, tone: 0.95, lag: 0.7 });
    const [ox, oy] = around(d, 0, -0.05);
    for (let v = before; v < m.count; v++) {
      m.pos[v * 3]! += joints[2]![0] * 0.98 - ox;
      m.pos[v * 3 + 1]! += joints[2]![1] + 0.05 * size - oy;
      m.pos[v * 3 + 2]! += joints[2]![2];
      m.at[v * 2 + 1]! = 0.18 + m.at[v * 2 + 1]! * 0.8;
    }
  }
}

export function buildBody(): THREE.BufferGeometry {
  const m = new Clay();
  core(m);
  scales(m);
  belly(m);
  mane(m);
  tail(m);
  for (const side of [-1, 1]) {
    leg(m, 2.9, side, 1);
    leg(m, 6.7, side, 0.92);
  }
  return m.build(true);
}
