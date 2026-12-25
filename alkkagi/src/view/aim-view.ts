// 조준 그림: 당긴 고무줄, 날아갈 쪽 화살표, 세기 고리, 집을 수 있는 돌의 빛. 모두 한 덩어리로 한 번에 그린다.
// 밝은 방에서도 나무 위에서도 보이게 짙은 테두리를 두른다.
import * as THREE from 'three';
import { stray } from '../input/needle.ts';
import { GAUGE, NEEDLE } from '../numbers.ts';
import { BOARD, STONE } from '../sim/index.js';

const MOST = 3000;
const { cos, floor, hypot, max, min, sin, PI } = Math;

const DARK = new THREE.Color(0x2b1608);
const GRAY = new THREE.Color(0xd9cfc2);
// 바늘 눈금은 화면의 글과 같은 색 (src/page.css)
const PANEL = new THREE.Color(0x161a1c);
const EDGE = new THREE.Color(0x465054);
const MINT = new THREE.Color(0x7fddb6);
const INK = new THREE.Color(0xf2f5f4);
const STEPS = [new THREE.Color(0x4fc36b), new THREE.Color(0xffc93c), new THREE.Color(0xff8a2b), new THREE.Color(0xff3d22)] as const;

/** 세기 0~1의 색: 초록 → 노랑 → 주황 → 빨강 */
export function heat(k: number, out: THREE.Color): THREE.Color {
  const x = min(2.999, max(0, k) * 3);
  const i = floor(x);
  return out.lerpColors(STEPS[i as 0 | 1 | 2]!, STEPS[(i + 1) as 1 | 2 | 3]!, x - i);
}

export class AimView {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly pos = new Float32Array(MOST * 3);
  private readonly col = new Float32Array(MOST * 4);
  private n = 0;
  private readonly c = new THREE.Color();
  private readonly y = BOARD.thick + STONE.half * 2 + 0.002;
  private readonly floor = BOARD.thick + 0.0012;
  /** 판을 줄이거나 키워도 선과 눈금이 너무 가늘거나 굵지 않게 곱하는 비율 (100%면 1) */
  private k = 1;

  constructor(order = 10) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
  }

  /** size = 판의 크기 (0.5 ~ 2.5) */
  begin(size: number): void {
    this.n = 0;
    this.k = min(1.42, max(0.75, size ** -0.5)); // 임시값
  }
  /** 바늘 눈금의 바깥: 화살표는 여기에서 시작한다 */
  get clear(): number {
    return (GAUGE.r + GAUGE.w / 2 + 0.004) * this.k;
  }
  end(): void {
    const g = this.mesh.geometry;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    g.setDrawRange(0, this.n);
    g.getAttribute('position').needsUpdate = g.getAttribute('color').needsUpdate = true;
  }

  /** 집을 수 있는 돌 둘레의 빛. hot = 지금 손이 닿은 돌 */
  glow(x: number, z: number, hot: boolean, beat: number): void {
    const r = STONE.r * (hot ? 1.36 : 1.2);
    const w = (hot ? 0.0042 : 0.0024) * this.k;
    if (hot) this.hoop(x, z, r, w + 0.0032 * this.k, 0, 1, DARK, 0.55, this.floor);
    this.c.set(hot ? 0xffc23d : 0xff6b3d);
    this.hoop(x, z, r, w, 0, 1, this.c, hot ? 1 : 0.4 + 0.45 * beat, this.floor);
  }

  /** (dx, dz) = 나아갈 방향, len = 당긴 길이, power 0~1, from = 화살표가 시작하는 곳 */
  pull(x: number, z: number, dx: number, dz: number, len: number, power: number, ready: boolean, t: number, from = 0): void {
    const { k: m } = this;
    from ||= STONE.r + 0.019 * m;
    const c = ready ? heat(power, this.c) : this.c.copy(GRAY);
    const full = power >= 0.999;
    const beat = full ? 0.5 + 0.5 * sin(t * 20) : 0;
    const back = max(len, STONE.r * 0.6);
    const [bx, bz] = [x - dx * back, z - dz * back];
    const wide = (0.0021 + 0.0022 * power) * m;
    // 돌의 양옆에서 손끝까지 이어진 새총 고무줄 둘
    const side = STONE.r + 0.006 * m;
    const [ux, uz] = [-dz * side, dx * side];
    for (const k of [1, -1]) this.strip(x + ux * k, z + uz * k, bx, bz, wide * 0.8 + 0.0018 * m, wide + 0.0018 * m, DARK, 0.6);
    this.disc(bx, bz, (0.0105 + 0.002) * m, DARK, 0.7);
    for (const k of [1, -1]) this.strip(x + ux * k, z + uz * k, bx, bz, wide * 0.8, wide, c, 1);
    this.disc(bx, bz, 0.0095 * m, c, 1);
    this.disc(bx, bz, 0.0045 * m, DARK, 0.35);
    // 세기 고리
    const ring = STONE.r + 0.0095 * m;
    this.hoop(x, z, ring, 0.0095 * m, 0, 1, DARK, 0.6, this.y);
    if (!ready) return;
    this.hoop(x, z, ring, (0.0055 + 0.002 * beat) * m, 0, max(0.02, power), c, 1, this.y);
    // 화살표
    const long = 0.03 + 0.15 * power;
    const [sx, sz] = [x + dx * from, z + dz * from];
    const [ex, ez] = [sx + dx * long, sz + dz * long];
    const head = (0.012 + 0.009 * power + 0.002 * beat) * m;
    const line = (0.0032 + 0.0042 * power) * m;
    this.strip(sx - dx * 0.002, sz - dz * 0.002, ex, ez, line * 0.6 + 0.0022 * m, line + 0.0022 * m, DARK, 0.7);
    this.head(ex - dx * 0.002, ez - dz * 0.002, dx, dz, head + 0.0045 * m, head * 1.5 + 0.008 * m, DARK, 0.7);
    this.strip(sx, sz, ex, ez, line * 0.6, line, c, 1);
    this.head(ex, ez, dx, dz, head, head * 1.5, c, 1);
  }

  /** 흔들리는 바늘. at = 바늘의 자리 -1~1, gone = 놓은 뒤 멈춰 보이는 시간이 지난 비율 (당기는 중이면 0) */
  gauge(x: number, z: number, dx: number, dz: number, at: number, gone = 0): void {
    const { k: m } = this;
    const { swing } = GAUGE;
    const [r, w] = [GAUGE.r * m, GAUGE.w * m];
    const a = min(1, (1 - gone) * 4);
    const zone = NEEDLE.zone * swing;
    const exact = gone > 0 && stray(at) === 0;
    const end = swing + 0.07;
    this.arc(x, z, dx, dz, r, w + 0.005 * m, -end - 0.04, end + 0.04, EDGE, a);
    this.arc(x, z, dx, dz, r, w, -end, end, PANEL, a);
    this.arc(x, z, dx, dz, r, w, -zone, zone, MINT, a);
    if (exact) {
      // 가운데: 띠가 모두 민트로 차고, 고리가 한 번 퍼진다
      this.arc(x, z, dx, dz, r, w, -end, end, MINT, a);
      const k = min(1, gone * 2.5);
      this.hoop(x, z, r + 0.05 * m * k, (0.006 * (1 - k) + 0.001) * m, 0, 1, MINT, 1 - k, this.y);
    }
    const lean = at * swing;
    const thin = 0.0028 / GAUGE.r;
    this.arc(x, z, dx, dz, r, w + 0.0165 * m, lean - thin * 1.75, lean + thin * 1.75, PANEL, a);
    this.arc(x, z, dx, dz, r, w + 0.0125 * m, lean - thin, lean + thin, INK, a);
  }

  // ── 조각들 ──

  /** (dx, dz)에서 오른쪽으로 from~to만큼 (라디안) 돌아간 띠 */
  private arc(x: number, z: number, dx: number, dz: number, r: number, w: number, from: number, to: number, c: THREE.Color, a: number): void {
    const n = max(1, Math.ceil((to - from) * 12));
    const y = this.y;
    for (let i = 0; i < n; i++) {
      const [p, q] = [from + ((to - from) * i) / n, from + ((to - from) * (i + 1)) / n];
      const [px, pz] = [dx * cos(p) - dz * sin(p), dz * cos(p) + dx * sin(p)];
      const [qx, qz] = [dx * cos(q) - dz * sin(q), dz * cos(q) + dx * sin(q)];
      const [i0, o0] = [r - w / 2, r + w / 2];
      this.put(x + px * i0, y, z + pz * i0, c, a);
      this.put(x + px * o0, y, z + pz * o0, c, a);
      this.put(x + qx * o0, y, z + qz * o0, c, a);
      this.put(x + px * i0, y, z + pz * i0, c, a);
      this.put(x + qx * o0, y, z + qz * o0, c, a);
      this.put(x + qx * i0, y, z + qz * i0, c, a);
    }
  }

  private put(x: number, y: number, z: number, c: THREE.Color, a: number): void {
    if (this.n >= MOST) return;
    this.pos.set([x, y, z], this.n * 3);
    this.col.set([c.r, c.g, c.b, a], this.n * 4);
    this.n++;
  }
  private strip(ax: number, az: number, bx: number, bz: number, wa: number, wb: number, c: THREE.Color, a: number): void {
    const len = hypot(bx - ax, bz - az) || 1;
    const [ux, uz] = [-(bz - az) / len, (bx - ax) / len];
    const y = this.y;
    this.put(ax + ux * wa, y, az + uz * wa, c, a);
    this.put(ax - ux * wa, y, az - uz * wa, c, a);
    this.put(bx + ux * wb, y, bz + uz * wb, c, a);
    this.put(bx + ux * wb, y, bz + uz * wb, c, a);
    this.put(ax - ux * wa, y, az - uz * wa, c, a);
    this.put(bx - ux * wb, y, bz - uz * wb, c, a);
  }
  private head(x: number, z: number, dx: number, dz: number, w: number, l: number, c: THREE.Color, a: number): void {
    this.put(x - dz * w, this.y, z + dx * w, c, a);
    this.put(x + dz * w, this.y, z - dx * w, c, a);
    this.put(x + dx * l, this.y, z + dz * l, c, a);
  }
  private disc(x: number, z: number, r: number, c: THREE.Color, a: number): void {
    for (let i = 0; i < 20; i++) {
      const [p, q] = [(i / 20) * PI * 2, ((i + 1) / 20) * PI * 2];
      this.put(x, this.y, z, c, a);
      this.put(x + cos(p) * r, this.y, z + sin(p) * r, c, a);
      this.put(x + cos(q) * r, this.y, z + sin(q) * r, c, a);
    }
  }
  /** 뒤쪽(-z)에서부터 시계 방향으로 도는 고리 */
  private hoop(x: number, z: number, r: number, w: number, from: number, to: number, c: THREE.Color, a: number, y: number): void {
    const n = max(1, Math.ceil(48 * (to - from)));
    const [i0, o0] = [r - w / 2, r + w / 2];
    for (let i = 0; i < n; i++) {
      const p = (from + ((to - from) * i) / n) * PI * 2 - PI / 2;
      const q = (from + ((to - from) * (i + 1)) / n) * PI * 2 - PI / 2;
      const [cp, sp, cq, sq] = [cos(p), sin(p), cos(q), sin(q)];
      this.put(x + cp * i0, y, z + sp * i0, c, a);
      this.put(x + cp * o0, y, z + sp * o0, c, a);
      this.put(x + cq * o0, y, z + sq * o0, c, a);
      this.put(x + cp * i0, y, z + sp * i0, c, a);
      this.put(x + cq * o0, y, z + sq * o0, c, a);
      this.put(x + cq * i0, y, z + sq * i0, c, a);
    }
  }
}
