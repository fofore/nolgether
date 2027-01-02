// 단계 깨기의 눈: 칸 위에 폭신하게 덮인 눈. 깊은 눈은 둘레에 눈 더미가 하나 더 있다. 그 칸에서 맞추면 한 겹이 눈가루가 되어 흩날린다.
import * as THREE from 'three';
import { Clay, blend, rgb, type V3 } from '../dragon/clay.ts';
import { claySkin } from '../dragon/clayskin.ts';
import { BOARD, CELL, clamp, smooth } from '../dragon/numbers.ts';
import type { Hue } from '../dragon/shine.ts';
import type { Shared } from '../dragon/skin.ts';
import type { Board } from '../sim/board.js';
import { N, xOf, yOf } from '../sim/kinds.js';
import type { Fx } from './fx.ts';
import { spotX, spotZ, type Ground } from './ground.ts';

const [WHITE, BLUE, SHADE] = [rgb(0xf6fbff), rgb(0xcfe6f7), rgb(0x8fb9d8)];
const FLAKE: Hue = [0.72, 0.9, 1];
/** 녹는 동안 (초) */
const MELT = 0.42; // 임시값

/** 얇은 눈: 모서리가 둥근 폭신한 이불 */
function sheet(): THREE.BufferGeometry {
  const m = new Clay();
  const n = 20;
  const t0 = m.triangles;
  const R = 0.485;
  /** 네모에 가까운 둥근 테두리 */
  const edge = (a: number): number => R / (Math.abs(Math.cos(a)) ** 5 + Math.abs(Math.sin(a)) ** 5) ** 0.2;
  const rings = [[1, -0.03], [1.005, 0.03], [0.97, 0.075], [0.86, 0.1], [0.55, 0.104], [0.25, 0.1]] as const;
  const seg = n * 2;
  for (const [k, y] of rings)
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const r = edge(a) * k * (1 + 0.018 * Math.sin(a * 7 + 1));
      m.add([Math.cos(a) * r, y + (y > 0.05 ? 0.012 * Math.sin(a * 3 + k * 9) : 0), Math.sin(a) * r], y < 0.04 ? SHADE : y < 0.09 ? BLUE : WHITE, 0.62);
    }
  for (let j = 1; j < rings.length; j++)
    for (let i = 0; i < seg; i++) {
      const [o, q] = [j * seg, (i + 1) % seg];
      m.quad(o - seg + i, o + i, o + q, o - seg + q);
    }
  const top = m.add([0, 0.1, 0], WHITE, 0.62);
  for (let i = 0; i < seg; i++) m.tri((rings.length - 1) * seg + i, top, (rings.length - 1) * seg + ((i + 1) % seg));
  m.shade(t0);
  return m.build();
}
/** 깊은 눈: 네 귀퉁이와 뒤에 소복한 더미 */
function drift(): THREE.BufferGeometry {
  const m = new Clay();
  const c = (n: V3): V3 => blend(SHADE, WHITE, clamp(n[1] * 0.8 + 0.55));
  for (const [x, z, r, h] of [[-0.34, -0.32, 0.17, 0.25], [0.35, -0.3, 0.16, 0.23], [0, -0.38, 0.2, 0.28], [-0.37, 0.02, 0.13, 0.19], [0.38, 0.04, 0.13, 0.18], [-0.33, 0.33, 0.16, 0.2], [0.33, 0.34, 0.17, 0.21], [0.02, 0.4, 0.15, 0.15]] as const) m.ball([x, 0.08, z], [r, h, r * 0.95], c, 0.62, 8, 0, 0, [0, 0, 0], (n) => 1 + 0.05 * Math.sin(n[0] * 5 + x * 9));
  return m.build();
}

/** 목표의 작은 그림: 소복한 눈 더미와 커다란 눈송이 */
function flake(): THREE.BufferGeometry {
  const m = new Clay();
  const c = (n: V3): V3 => blend(SHADE, WHITE, clamp(n[1] * 0.8 + 0.6));
  for (const [x, y, z, r, h] of [[0, 0.1, -0.05, 0.44, 0.4], [-0.3, 0.06, 0.1, 0.22, 0.2], [0.31, 0.06, 0.08, 0.21, 0.22]] as const) m.ball([x, y, z], [r, h, r * 0.9], c, 0.62, 12);
  // 이쪽(기울여 내려다보는 쪽)을 보는 눈송이
  const [deep, tilt] = [rgb(0x3f9be0), 0.75];
  const put = (u: number, v: number): V3 => [u, 0.37 + v * Math.cos(tilt), 0.3 - v * Math.sin(tilt)];
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + Math.PI / 6;
    const arm = (from: readonly [number, number], turn: number, long: number, wide: number): void => {
      const [u, v] = [from[0] + Math.cos(turn) * long, from[1] + Math.sin(turn) * long];
      const way = new THREE.Vector3(...put(u, v)).sub(new THREE.Vector3(...put(...from))).normalize();
      const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way));
      m.ball(put(u, v), [wide, long * 1.15, wide], deep, 0.3, 6, 0, 0.12, [e.x, e.y, e.z]);
    };
    arm([0, 0], a, 0.14, 0.034);
    const from = [Math.cos(a) * 0.17, Math.sin(a) * 0.17] as const;
    for (const s of [-1, 1]) arm(from, a + s * 0.95, 0.055, 0.028);
  }
  return m.build();
}

interface Patch {
  at: number;
  /** 지금 보이는 겹 */
  left: number;
  /** 얇은 눈과 더미가 줄어들기 시작한 때. 음수면 그대로 */
  thin: number;
  heap: number;
  born: number;
}

export class Snow {
  readonly group = new THREE.Group();
  private readonly flat: THREE.InstancedMesh;
  private readonly heaps: THREE.InstancedMesh;
  private readonly icon: THREE.InstancedMesh;
  private list: Patch[] = [];
  private readonly o = new THREE.Object3D();
  private readonly v = new THREE.Vector3();
  private clock = 0;

  constructor(shared: Shared) {
    const make = (shape: THREE.BufferGeometry): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(shape, claySkin(shared, false), N);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.group.add(mesh);
      return mesh;
    };
    this.flat = make(sheet());
    this.heaps = make(drift());
    this.icon = make(flake());
  }
  reset(): void {
    this.list = [];
  }
  get busy(): boolean {
    return this.list.some((p) => p.thin >= 0 || p.heap >= 0 || this.clock - p.born < 0.4);
  }
  /** 시험: 지금 쌓여 있는 것 */
  shown(): { at: number; left: number }[] {
    return this.list.filter((p) => p.left > 0).map(({ at, left }) => ({ at, left }));
  }
  /** 한 겹 녹았다 */
  melt(at: number, left: number, fx: Fx): void {
    const p = this.list.find((q) => q.at === at && q.left > 0);
    if (!p) return;
    p.left = left;
    if (left) p.heap = fx.clock;
    else p.thin = fx.clock;
    const [x, z] = [spotX(xOf(at)), spotZ(yOf(at))];
    fx.spray(this.v.set(x, BOARD.top + 0.006, z), 16, FLAKE, 0.17, 0.42, 0.75, 0.0013, [1, 1, 1]);
    fx.ring(x, z, FLAKE, 0.55, 0.4, 0.4, 0.012);
  }
  private match(b: Board, calm: boolean): void {
    this.list = this.list.filter((p) => p.left === 0 || b.snow[p.at]);
    b.snow.forEach((left, at) => {
      if (!left) return;
      const p = this.list.find((q) => q.at === at && q.left > 0);
      if (p) p.left = left;
      else this.list.push({ at, left, thin: -1, heap: -1, born: this.clock + (calm ? -1 : (xOf(at) + yOf(at)) * 0.014) });
    });
  }
  update(b: Board, fx: Fx, ground: Ground): void {
    this.clock = fx.clock;
    if (this.list.length || b.snow.some((n) => n > 0)) this.match(b, fx.calm);
    let [n, k] = [0, 0];
    const { o } = this;
    this.list = this.list.filter((p) => {
      const go = p.thin < 0 ? 0 : (fx.clock - p.thin) / MELT;
      if (go >= 1) return false;
      const grow = smooth(0, 0.3, fx.clock - p.born);
      if (grow <= 0) return true;
      const seed = (p.at * 0.618034) % 1;
      const lay = (mesh: THREE.InstancedMesh, i: number, out: number, turn: number): void => {
        const k = 1 - out * out;
        o.position.set(spotX(xOf(p.at)), BOARD.top + ground.lift(p.at), spotZ(yOf(p.at)));
        o.rotation.set(0, turn, 0);
        o.scale.set(CELL * grow * (0.4 + 0.6 * k), CELL * grow * Math.max(0.02, k), CELL * grow * (0.4 + 0.6 * k));
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      };
      lay(this.flat, n++, go, Math.floor(seed * 4) * (Math.PI / 2));
      const fall = p.heap < 0 ? 0 : clamp((fx.clock - p.heap) / MELT);
      if (fall >= 1) p.heap = -1;
      if (p.left > 1 || (fall > 0 && fall < 1)) lay(this.heaps, k++, fall, 0);
      return true;
    });
    this.send(n, k);
  }
  private send(n: number, k: number): void {
    this.icon.visible = false;
    for (const [mesh, count] of [[this.flat, n], [this.heaps, k]] as const) {
      mesh.count = count;
      mesh.visible = count > 0;
      if (count) mesh.instanceMatrix.needsUpdate = true;
    }
  }
  /** 목표의 작은 그림을 찍을 때 */
  model(x: number, z: number, size: number): void {
    const { o } = this;
    o.position.set(x, BOARD.top, z);
    o.rotation.set(0, 0, 0);
    o.scale.setScalar(CELL * size);
    o.updateMatrix();
    this.icon.setMatrixAt(0, o.matrix);
    this.icon.instanceMatrix.needsUpdate = true;
    this.icon.count = 1;
    this.icon.visible = true;
  }
}
