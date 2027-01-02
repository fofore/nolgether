// 단계 깨기의 알: 둥지에 담긴 알. 맞지도 터지지도 않고, 아래의 동물이 떠날 때마다 내려온다. 맨 아래에 닿으면 껍데기가 열리고 빛이 나온다.
import * as THREE from 'three';
import { Clay, blend, dim, rgb, type V3 } from '../dragon/clay.ts';
import { claySkin } from '../dragon/clayskin.ts';
import { BOARD, CELL } from '../dragon/numbers.ts';
import type { Hue } from '../dragon/shine.ts';
import type { Shared } from '../dragon/skin.ts';
import { N, xOf, yOf } from '../sim/kinds.js';
import type { Fx } from './fx.ts';
import { spotX, spotZ, type Ground } from './ground.ts';

const MOST = N + 8;
/** 동물과 나란히 보이게 한 칸보다 조금 크게 */
const BIG = 1.24; // 임시값
const [SHELL, WARM, SPOT, TWIG, STRAW] = [rgb(0xfff3dc), rgb(0xffd9a0), rgb(0x4fc7a6), rgb(0x8a5a2e), rgb(0xd9a457)];
const GLEAM: Hue = [1, 0.8, 0.42];
const SHARD = [[1, 0.9, 0.72], [1, 0.95, 0.86], [0.4, 0.86, 0.68]] as const;

/** 둥지와 알 (한 칸 = 1, 바닥이 0). 알은 이쪽으로 살짝 기대어 얼굴처럼 둥글게 보인다 */
function nest(): THREE.BufferGeometry {
  const m = new Clay();
  const tip = (n: V3): number => 1 - 0.13 * Math.max(0, n[1]) ** 1.5;
  const [cy, r] = [0.37, [0.285, 0.36, 0.27] as V3];
  m.ball([0, cy, 0], r, (n) => blend(WARM, SHELL, Math.min(1, Math.max(0, n[1] * 0.7 + 0.75))), 0.34, 16, 0, 0, [0, 0, 0], tip);
  // 무늬: 껍데기에 박힌 동그란 점들
  for (const [a, h, s] of [[0.35, 0.45, 0.085], [-0.75, 0.2, 0.07], [0.95, -0.05, 0.062], [-0.2, -0.12, 0.078], [-0.35, 0.72, 0.055], [1.5, 0.5, 0.07], [-1.6, 0.55, 0.075], [2.6, 0.3, 0.08], [-2.6, 0.1, 0.08]] as const) {
    const w = Math.sqrt(1 - h * h);
    const n: V3 = [Math.sin(a) * w, h, Math.cos(a) * w];
    const k = tip(n);
    const look = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(n[0] / r[0], n[1] / r[1], n[2] / r[2]).normalize()));
    m.ball([n[0] * r[0] * k, cy + n[1] * r[1] * k, n[2] * r[2] * k], [s, 0.012, s], SPOT, 0.34, 6, 0, 0, [look.x, look.y, look.z]);
  }
  // 둥지: 엇갈려 두른 나뭇가지와 짚
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + j * 0.3;
      const out = 0.33 + 0.03 * (j % 2);
      m.ball([Math.cos(a) * out, 0.045 + j * 0.062, Math.sin(a) * out], [0.04, 0.036, 0.135], (i + j) % 3 ? dim(TWIG, 0.8 + 0.12 * j) : STRAW, 0.85, 5, 0, 0, [(i % 2 ? 1 : -1) * 0.2, -a + (i % 2 ? 0.2 : -0.16), 0]);
    }
  return m.build();
}

export interface EggPose {
  x: number;
  y: number;
  z: number;
  size: number;
  squash: number;
  roll: number;
  glow: number;
}

export class Eggs {
  readonly mesh: THREE.InstancedMesh;
  /** 이번 장면에 보일 것들 */
  readonly list: EggPose[] = [];
  private going: { at: number; born: number; popped: boolean }[] = [];
  private readonly o = new THREE.Object3D();
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  private readonly tint = new THREE.Color();

  constructor(shared: Shared) {
    this.mesh = new THREE.InstancedMesh(nest(), claySkin(shared, false), MOST);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.tint);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }
  reset(): void {
    this.list.length = 0;
    this.going = [];
  }
  get busy(): boolean {
    return this.going.length > 0;
  }
  /** 맨 아래에 닿았다 */
  hatch(at: number, clock: number): void {
    this.going.push({ at, born: clock, popped: false });
  }
  draw(fx: Fx, ground: Ground, blots: { x: number; z: number; w: number }[]): void {
    const { list, o, v, w, mesh } = this;
    this.going = this.going.filter((g) => {
      const t = fx.clock - g.born;
      const [x, z] = [spotX(xOf(g.at)), spotZ(yOf(g.at))];
      // 달그락거리다가 톡
      if (t < 0.16) {
        list.push({ x, y: BOARD.top + 0.004 * Math.sin((t / 0.16) * Math.PI), z, size: 1 + 0.5 * t, squash: 0, roll: fx.calm ? 0 : Math.sin(t * 75) * 0.16, glow: t / 0.16 });
        return true;
      }
      if (!g.popped) {
        g.popped = true;
        fx.rays.beam(x, z, fx.clock, 0.55, 0.15, 0.02, GLEAM);
        fx.ring(x, z, GLEAM, 0.9, 0.45, 0.45, 0.014);
        fx.spray(v.set(x, BOARD.top + CELL * 0.5, z), 18, GLEAM, 0.18, 0.55, 0.65, 0.0012, [0.3, 1, 0.75]);
        ground.glow(g.at, GLEAM, 1);
        ground.thump(x, z, 0.08, 0.04);
        for (let i = 0; i < 7; i++) {
          const a = fx.rnd() * 6.283;
          fx.leaves.throw(v.set(x + Math.cos(a) * 0.01, BOARD.top + CELL * 0.5, z + Math.sin(a) * 0.01), w.set(Math.cos(a) * 0.3, 0.5 + 0.35 * fx.rnd(), Math.sin(a) * 0.28), 0.012 + 0.006 * fx.rnd(), 0.9 + 0.5 * fx.rnd(), SHARD[i % SHARD.length]!, fx.rnd);
        }
      }
      const u = (t - 0.16) / 0.16;
      if (u >= 1) return false;
      list.push({ x, y: BOARD.top, z, size: 1.08 * (1 - u), squash: 0.3 * u, roll: 0, glow: 1 });
      return true;
    });
    const n = Math.min(MOST, list.length);
    mesh.count = n;
    mesh.visible = n > 0;
    for (let i = 0; i < n; i++) {
      const e = list[i]!;
      const s = CELL * e.size * BIG;
      o.position.set(e.x, e.y, e.z);
      o.rotation.set(0.16, 0, e.roll);
      o.scale.set(s * (1 + e.squash * 0.4), s * (1 - e.squash), s * (1 + e.squash * 0.4));
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      const k = 1 + 0.5 * e.glow;
      mesh.setColorAt(i, this.tint.setRGB(k, k, k));
      const up = e.y - BOARD.top;
      blots.push({ x: e.x + 0.002 + up * 0.1, z: e.z + 0.003 + up * 0.06, w: CELL * (1.5 + up * 5) * e.size });
    }
    if (n) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    list.length = 0;
  }
  /** 목표의 작은 그림을 찍을 때 */
  model(x: number, z: number, size: number): void {
    const { o } = this;
    o.position.set(x, BOARD.top, z);
    o.rotation.set(0.16, 0, 0);
    o.scale.setScalar(CELL * size);
    o.updateMatrix();
    this.mesh.setMatrixAt(0, o.matrix);
    this.mesh.setColorAt(0, this.tint.setRGB(1, 1, 1));
    this.mesh.count = 1;
    this.mesh.visible = true;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
