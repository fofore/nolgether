// 겨루기의 낙엽: 폭신하고 커다란 단풍잎. 동물의 배를 이불처럼 덮고(얼굴은 보인다), 상대 쪽에서 날아오고, 떨어져 날아간다. 모두 한 번에 그린다.
import * as THREE from 'three';
import type { Critter } from '../dragon/animals.ts';
import { Clay, blend, rgb, type V3 } from '../dragon/clay.ts';
import { claySkin } from '../dragon/clayskin.ts';
import { BOARD, CELL, clamp, mix, seeded, smooth } from '../dragon/numbers.ts';
import type { Shared } from '../dragon/skin.ts';

const V = THREE.Vector3;
/** 한 장면에 보이는 낙엽: 덮은 것과 날고 있는 것 */
const MOST = 72;
/** 동물의 빛깔과 뚜렷이 갈리는 단풍 빛깔 (개구리, 펭귄, 병아리, 토끼, 부엉이의 차례) */
const HUES = [0xe2512a, 0xf08a22, 0xb93226, 0xe8a024, 0xf0ac2c].map((h) => new THREE.Color(h)).map((c) => new THREE.Color(Math.sqrt(c.r), Math.sqrt(c.g), Math.sqrt(c.b)));
/** 이불이 놓이는 곳: 높이와 앞으로 나온 만큼 (한 칸 = 1). 입 바로 아래까지 */
const LAP = [
  [0.2, 0.31],
  [0.2, 0.33],
  [0.17, 0.33],
  [0.13, 0.31],
  [0.19, 0.31],
] as const; // 임시값

/** 폭신한 단풍잎. 너비가 1 남짓이고 앞이 +z, 가운데가 불룩하고 양옆이 뒤로 감긴다 */
function shape(): THREE.BufferGeometry {
  const m = new Clay();
  const [mid, edge, vein] = [rgb(0xffffff), rgb(0xd98a66), rgb(0xfff0c8)];
  const tips = [[Math.PI / 2, 0.17], [0.42, 0.24], [Math.PI - 0.42, 0.24], [-0.42, 0.13], [Math.PI + 0.42, 0.13]] as const;
  const turn = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
  const reach = (a: number): number => tips.reduce((r, [t, k]) => r + k * Math.exp(-((turn(a - t) / 0.27) ** 2)), 0.33);
  const [SEG, RING] = [50, 5];
  const bend = (x: number, y: number): number => -0.62 * x * x - 0.25 * y * y;
  for (const side of [1, -1]) {
    const t0 = m.triangles;
    const base = m.count;
    for (let j = 0; j <= RING; j++) {
      const r = j / RING;
      for (let i = 0; i <= SEG; i++) {
        const a = (i / SEG) * Math.PI * 2;
        const [x, y] = [Math.cos(a) * reach(a) * r * 1.02, Math.sin(a) * reach(a) * r * 0.8];
        // 잎맥: 가운데에서 저마다의 끝으로
        const line = Math.max(...tips.map(([t]) => Math.exp(-(((turn(a - t) * r) / 0.075) ** 2)))) * (1 - smooth(0.7, 0.95, r));
        const c: V3 = blend(blend(mid, edge, smooth(0.45, 1, r) * 0.75), vein, line * 0.75);
        m.add([x, y, bend(x, y) + side * (0.055 * Math.sqrt(1 - r * r * 0.98) - 0.02 * line)], c, 0.62);
        if (!i || !j) continue;
        const o = base + j * (SEG + 1) + i;
        if (side > 0) m.quad(o - SEG - 2, o - 1, o, o - SEG - 1);
        else m.quad(o - SEG - 2, o - SEG - 1, o, o - 1);
      }
    }
    m.shade(t0);
  }
  // 꼭지
  for (let i = 0; i < 4; i++) m.ball([0.02 * i, -0.25 - 0.05 * i, bend(0, 0.3) + 0.01 + 0.012 * i], [0.026, 0.04, 0.026], rgb(0xb9713f), 0.6, 4);
  return m.build();
}

interface Flying {
  /** 이 동물에게 가는 중 (0 = 떠나는 중) */
  id: number;
  /** home = 목표의 그림으로 (단계 깨기) */
  how: 'in' | 'out' | 'off' | 'home';
  from: THREE.Vector3;
  to: THREE.Vector3;
  at: THREE.Vector3;
  turn: THREE.Euler;
  t: number;
  long: number;
  hue: number;
  seed: number;
  size: number;
}

export class Leaves {
  readonly mesh: THREE.InstancedMesh;
  /** 상대가 있는 쪽 (판 기준): 낙엽이 여기에서 오고, 내가 보낸 것이 여기로 간다 */
  readonly gate = new V(0.16, 0.06, -0.3);
  private flying: Flying[] = [];
  private n = 0;
  private readonly rnd = seeded(11);
  private readonly o = new THREE.Object3D();
  private readonly m = new THREE.Matrix4();
  private readonly v = new V();
  /** 동물이 지금 서 있는 곳을 묻는다 */
  find: (id: number) => { x: number; y: number; z: number; kind: number } | null = () => null;

  constructor(shared: Shared) {
    this.mesh = new THREE.InstancedMesh(shape(), claySkin(shared, false), MOST);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, HUES[0]!);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }
  reset(): void {
    this.flying = [];
  }
  get busy(): boolean {
    return this.flying.length > 0;
  }

  // ── 규칙이 알리는 일

  /** 상대 쪽에서 이 동물에게 날아온다. long = 닿기까지 (초) */
  send(id: number, long: number): void {
    const to = this.find(id);
    if (to) this.add('in', id, this.gate, this.gate, long, to.kind, 0.8);
  }
  /** 닿았다. 날아오던 것이 있었으면 참 */
  land(id: number): boolean {
    const had = this.flying.some((f) => f.how === 'in' && f.id === id);
    this.flying = this.flying.filter((f) => f.how !== 'in' || f.id !== id);
    return had;
  }
  /** 갈 곳을 잃었다: 가던 자리에서 흩어진다 */
  stray(id: number): void {
    const f = this.flying.find((q) => q.how === 'in' && q.id === id);
    if (f) this.away(f);
  }
  /** 덮고 있던 것이 날아간다 */
  off(x: number, y: number, z: number, kind: number): void {
    this.away(this.add('off', 0, this.v.set(x, y + 0.018, z), this.v, 1, kind, 1));
  }
  /** 내가 보낸다: (x, z)에서 상대 쪽으로 n장 */
  throw(x: number, z: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const f = this.add('out', 0, this.v.set(x + (this.rnd() - 0.5) * 0.05, BOARD.top + 0.03, z + (this.rnd() - 0.5) * 0.05), this.gate, 0.62 + 0.09 * i, Math.floor(this.rnd() * 5), 0.72);
      f.t = -0.07 * i;
    }
  }
  /** 단계 깨기: 덮고 있던 것이 떠올랐다가 목표의 그림으로 날아간다. to는 움직이는 대로 따라간다 */
  homeward(x: number, y: number, z: number, kind: number, to: THREE.Vector3): void {
    const f = this.add('home', 0, this.v.set(x, y + 0.018, z), to, 0.78 + 0.14 * this.rnd(), kind, 1);
    f.to = to;
  }
  get homing(): number {
    return this.flying.reduce((n, f) => n + (f.how === 'home' ? 1 : 0), 0);
  }
  onHome: () => void = () => {};
  private away(f: Flying): void {
    f.how = 'off';
    f.id = 0;
    f.from.copy(f.at);
    const a = this.rnd() * 6.283;
    f.to.set(f.at.x + Math.cos(a) * 0.07, f.at.y + 0.11 + 0.05 * this.rnd(), f.at.z + Math.sin(a) * 0.05 - 0.03);
    f.t = 0;
    f.long = 0.7 + 0.25 * this.rnd();
  }
  private add(how: Flying['how'], id: number, from: THREE.Vector3, to: THREE.Vector3, long: number, hue: number, size: number): Flying {
    if (this.flying.length >= MOST - 16) this.flying.shift();
    const f: Flying = { id, how, from: from.clone(), to: to.clone(), at: from.clone(), turn: new THREE.Euler(-0.9, 0, 0), t: 0, long, hue, seed: this.rnd(), size };
    this.flying.push(f);
    return f;
  }

  // ── 장면마다: begin → wear(동물마다) → end

  begin(): void {
    this.n = 0;
  }
  private put(m: THREE.Matrix4, hue: number): void {
    if (this.n >= MOST) return;
    this.mesh.setMatrixAt(this.n, m);
    this.mesh.setColorAt(this.n++, HUES[hue]!);
  }
  /** 동물의 몸에 붙는다: 몸이 뛰고 눌리면 함께 */
  readonly wear = (c: Critter, body: THREE.Matrix4): void => {
    const { o } = this;
    const k = c.leaf!;
    const [y, z] = LAP[c.kind]!;
    o.position.set(0.02 * Math.sin(c.seed * 50), y + 0.3 * (1 - Math.min(1, k)), z);
    o.rotation.set(-0.2, 0, (c.seed - 0.5) * 0.5 + (c.rustle ?? 0));
    o.scale.setScalar(k);
    o.updateMatrix();
    this.put(this.m.multiplyMatrices(body, o.matrix), c.kind);
  };
  /** 목표의 작은 그림을 찍을 때: 낙엽 한 장을 세운다 */
  model(x: number, z: number, size: number): void {
    const { o } = this;
    this.begin();
    o.position.set(x, BOARD.top + 0.02, z);
    o.rotation.set(-0.9, 0, 0.22);
    o.scale.setScalar(CELL * size);
    o.updateMatrix();
    this.put(o.matrix, 0);
    this.end(0);
  }
  end(dt: number): void {
    const { o } = this;
    let left = 0;
    for (const f of this.flying) {
      f.t += dt;
      const u = clamp(f.t / f.long);
      if (u >= 1 && f.how === 'home') this.onHome();
      if (u >= 1 && f.how !== 'in') continue;
      this.flying[left++] = f;
      if (f.t < 0) continue;
      let size = f.size;
      const to = f.how === 'in' ? this.find(f.id) : null;
      if (to) f.to.set(to.x, to.y + LAP[to.kind]![0] * CELL + 0.004, to.z + (LAP[to.kind]![1] + 0.05) * CELL);
      const s = f.seed * 40;
      if (f.how === 'off') {
        // 떠올랐다가 팔랑이며 스러진다
        const e = 1 - (1 - u) ** 2;
        f.at.lerpVectors(f.from, f.to, e);
        f.at.x += Math.sin(u * 7 + s) * 0.012 * u;
        size *= 1 - smooth(0.55, 1, u);
      } else if (f.how === 'home') {
        // 털려 떠올랐다가, 바람에 실려 목표로
        const [a, e] = [smooth(0, 0.3, u), clamp((u - 0.22) / 0.78) ** 2];
        f.at.lerpVectors(f.from, f.to, e);
        f.at.y += 0.045 * a * (1 - e);
        f.at.x += Math.sin(u * 8 + s) * 0.016 * Math.sin(u * Math.PI);
        size *= mix(1, 0.5, e);
      } else {
        // 바람을 타고: 크게 휘어 돌며 온다
        const e = f.how === 'in' ? 1 - (1 - u) ** 1.7 : u * u * (2 - u);
        const bow = Math.sin(e * Math.PI);
        f.at.lerpVectors(f.from, f.to, e);
        f.at.x += Math.sin(u * 9 + s) * 0.022 * bow;
        f.at.y += bow * (0.07 + 0.03 * f.seed);
        size *= f.how === 'in' ? mix(0.45, 1.12, smooth(0, 0.7, u)) : mix(1, 0.5, u);
      }
      const spin = f.how === 'in' ? 1 - smooth(0.6, 1, u) : 1;
      // 내려앉을 때는 이불처럼 선다
      f.turn.set(mix(-0.35, -1, spin) + Math.sin(f.t * 8 + s) * 0.8 * spin, Math.cos(f.t * 6.5 + s) * 0.9 * spin, Math.sin(f.t * 4 + s) * 1.1 * spin);
      o.position.copy(f.at);
      o.rotation.copy(f.turn);
      o.scale.setScalar(CELL * size);
      o.updateMatrix();
      this.put(o.matrix, f.hue);
    }
    this.flying.length = left;
    const { mesh } = this;
    mesh.count = this.n;
    mesh.visible = this.n > 0;
    if (!this.n) return;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  }
}
