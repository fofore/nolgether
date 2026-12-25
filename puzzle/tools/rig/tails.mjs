// 받은 모델에 없는 것을 코드로 만든다: 백호의 고리 무늬 꼬리, 구미호의 꼬리 아홉, 불사조의 긴 꽁지깃.
// 무늬는 look으로 골라 셰이더가 그린다 (src/game/figure.ts). uv = [뿌리 0 ~ 끝 1, 둘레 0~1]
import { clamp, smooth } from './pack.mjs';

const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);

/** 관절이 있는 털 꼬리 하나. 겹겹의 털 갈래처럼 겉이 비늘 모양으로 들린다 */
function brush(out, { name, up, from, way, long, joints, radius, rings, sides, shag, rows, seed = 0, squash = 1 }) {
  const dir = unit(way);
  const side = unit(cross([0, 1, 0], dir));
  const top = cross(dir, side);
  for (let j = 0; j < joints; j++) out.bones[`${name}${j}`] = [j ? `${name}${j - 1}` : up, add(from, dir, (long * j) / joints)];
  const base = out.verts.length;
  const P = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      // 털 갈래: 끝으로 갈수록 들리고, 다음 줄에서 다시 눕는다
      const wave = (t * rows + 0.5 * Math.cos(a * 4 + seed + Math.floor(t * rows) * 0.8) * 0.5 + 9) % 1;
      const lift = shag * wave * wave * smooth(0.02, 0.15, t) * (1 - smooth(0.93, 1, t));
      const r = radius(t) * (1 + lift);
      P.push(add(add(add(from, dir, long * t), side, Math.cos(a) * r), top, Math.sin(a) * r * squash));
    }
  }
  const at = (i, k) => P[Math.min(rings, Math.max(0, i)) * (sides + 1) + ((k + sides) % sides)];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    for (let k = 0; k <= sides; k++) {
      let n = unit(cross(add(at(i, k + 1), at(i, k - 1), -1), add(at(i + 1, k), at(i - 1, k), -1)));
      const a = (k / sides) * Math.PI * 2;
      if (i === rings || !Number.isFinite(n[0])) n = dir;
      else if (n[0] * (side[0] * Math.cos(a) + top[0] * Math.sin(a)) + n[1] * (side[1] * Math.cos(a) + top[1] * Math.sin(a)) + n[2] * (side[2] * Math.cos(a) + top[2] * Math.sin(a)) < 0) n = n.map((v) => -v);
      const j = clamp(t * joints - 0.5, 0, joints - 1);
      const [lo, f] = [Math.floor(j), j - Math.floor(j)];
      const ws = f > 0.01 && lo + 1 < joints ? [[`${name}${lo}`, 1 - f], [`${name}${lo + 1}`, f]] : [[`${name}${lo}`, 1]];
      // 뿌리는 몸에 녹아든다
      const melt = 1 - smooth(0.03, 0.15, t);
      out.verts.push({ p: P[i * (sides + 1) + k], n, uv: [t, k / sides], rough: 0.72, ws: melt > 0.02 ? [...ws.map(([b, w]) => [b, w * (1 - melt)]), [up, melt]] : ws });
      if (i && k) {
        const o = base + i * (sides + 1) + k;
        const [p, q, r, s] = [o - sides - 2, o - sides - 1, o, o - 1];
        out.idx.push(p, q, r, p, r, s);
      }
    }
  }
}

export function tigerTail() {
  const out = { bones: {}, verts: [], idx: [], look: 0.25 };
  brush(out, {
    name: 'tail', up: 'hips', from: [0.002, 0.18, -0.74], way: [0, -0.02, -1], long: 1.52, joints: 10, rings: 74, sides: 20, shag: 0.13, rows: 19,
    // 뿌리는 엉덩이의 둥근 자국을 덮게 넓고, 끝은 붓처럼 도톰하다
    radius: (t) => (0.078 + 0.024 * (1 - smooth(0.06, 0.32, t)) + 0.016 * smooth(0.6, 0.86, t)) * (t > 0.88 ? Math.sqrt(Math.max(0, 1 - ((t - 0.88) / 0.12) ** 2)) : 1),
  });
  return out;
}

export function foxTails() {
  const out = { bones: {}, verts: [], idx: [], look: 0.5 };
  for (let i = 0; i < 9; i++) {
    const a = ((i - 4) / 4) * 0.5;
    brush(out, {
      name: `t${i}_`, up: 'hips', from: [Math.sin(a) * 0.05, 0.03 + Math.cos(a) * 0.03, -0.84], way: [Math.sin(a) * 0.25, 0.25, -1], long: 1.5, joints: 6, rings: 30, sides: 10, shag: 0.2, rows: 8, seed: i,
      // 가늘게 나와 통통해졌다가 뾰족하게 모인다
      radius: (t) => 0.035 + 0.135 * Math.sin(Math.PI * clamp(t) ** 0.8) ** 1.2 * (1 - 0.15 * t) - 0.034 * smooth(0.85, 1, t),
    });
  }
  return out;
}

export function plumes() {
  const out = { bones: {}, verts: [], idx: [], look: 0.75 };
  for (let i = 0; i < 7; i++) {
    const s = (i - 3) / 3;
    const long = 1.25 - Math.abs(s) * 0.4;
    brush(out, {
      name: `p${i}_`, up: 'rump', from: [s * 0.045, -0.47, -0.13], way: [s * 0.55, -1, -0.5], long, joints: 6, rings: 26, sides: 8, shag: 0.1, rows: 7, seed: i, squash: 0.16,
      // 가는 깃대 끝에 둥근 눈 무늬의 깃
      radius: (t) => 0.02 + 0.022 * smooth(0, 0.4, t) + 0.06 * Math.exp(-(((t - 0.84) / 0.1) ** 2)) - 0.04 * smooth(0.94, 1, t),
    });
  }
  return out;
}
