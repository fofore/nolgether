// 단계 깨기의 바위: 이끼가 앉은 둥근 돌. 무엇으로도 안 열린다. 모두를 한 번에 그린다. 밀어 보면 살짝 흔들리기만 한다.
import * as THREE from 'three';
import { Clay, blend, dim, rgb, type V3 } from '../dragon/clay.ts';
import { claySkin } from '../dragon/clayskin.ts';
import { BOARD, CELL } from '../dragon/numbers.ts';
import type { Shared } from '../dragon/skin.ts';
import type { Board } from '../sim/board.js';
import { ROCK } from '../sim/box.js';
import { N, xOf, yOf } from '../sim/kinds.js';
import { spotX, spotZ, type Ground } from './ground.ts';

const [STONE, PALE, DEEP, MOSS, LIME] = [rgb(0x87939a), rgb(0xb3bdc1), rgb(0x525d63), rgb(0x66803a), rgb(0xa3b558)];

/** 돌 하나 (한 칸 = 1, 바닥이 0) */
function rock(): THREE.BufferGeometry {
  const m = new Clay();
  /** 큰 결로 울퉁불퉁하게 */
  const lump = (s: number) => (n: V3): number => 1 + 0.07 * Math.sin(n[0] * 3.1 + s) * Math.cos(n[2] * 2.7 - s) + 0.05 * Math.sin(n[1] * 4.3 + n[0] * 2 + s * 2) - 0.1 * Math.max(0, n[1] - 0.72);
  const hue = (n: V3): V3 => blend(blend(DEEP, STONE, Math.min(1, Math.max(0, n[1] * 0.9 + 0.55))), PALE, Math.max(0, n[1] - 0.45) * 0.8);
  m.ball([0, 0.16, 0], [0.43, 0.38, 0.42], hue, 0.78, 14, 0, 0, [0, 0.4, 0], lump(1));
  m.ball([0.27, 0.07, 0.24], [0.19, 0.17, 0.18], hue, 0.8, 8, 0, 0, [0, 1, 0], lump(2.4));
  m.ball([-0.31, 0.05, 0.2], [0.14, 0.12, 0.14], hue, 0.8, 7, 0, 0, [0, 2, 0], lump(4));
  // 이끼: 위에 얹힌 도톰한 모자와 흘러내린 방울들
  const moss = (n: V3): V3 => blend(dim(MOSS, 0.75), LIME, Math.max(0, n[1]) * 0.75);
  m.ball([-0.06, 0.46, -0.04], [0.25, 0.09, 0.23], moss, 0.9, 10, 0, 0, [0.06, 0, 0.1], (n) => 1 + 0.16 * Math.sin(Math.atan2(n[2], n[0]) * 5 + 1));
  for (const [x, y, z, r] of [[0.16, 0.44, 0.08, 0.09], [-0.24, 0.41, 0.08, 0.085], [-0.02, 0.45, 0.17, 0.09], [0.3, 0.2, 0.27, 0.065]] as const) m.ball([x, y, z], [r, r * 0.62, r], moss, 0.9, 6);
  // 작은 흰 꽃 하나
  const [x, y, z] = [0.1, 0.565, 0.02];
  for (let i = 0; i < 5; i++) m.ball([x + Math.cos(i * 1.257) * 0.048, y, z + Math.sin(i * 1.257) * 0.048], [0.032, 0.016, 0.032], rgb(0xfff6f0), 0.6, 4);
  m.ball([x, y + 0.012, z], [0.026, 0.02, 0.026], rgb(0xffc640), 0.5, 4);
  return m.build();
}

export class Stones {
  readonly mesh: THREE.InstancedMesh;
  private list: { at: number; sway: number; speed: number }[] = [];
  private was = '';
  private readonly o = new THREE.Object3D();

  constructor(shared: Shared) {
    this.mesh = new THREE.InstancedMesh(rock(), claySkin(shared, false), N);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }
  get busy(): boolean {
    return this.list.some((s) => Math.abs(s.sway) + Math.abs(s.speed) * 0.05 > 0.002);
  }
  reset(): void {
    this.list = [];
    this.was = '';
  }
  has(at: number): boolean {
    return this.list.some((s) => s.at === at);
  }
  *standing(): Iterable<{ at: number; x: number; y: number }> {
    for (const { at } of this.list) yield { at, x: xOf(at), y: yOf(at) };
  }
  nudge(at: number): void {
    const s = this.list.find((o) => o.at === at);
    if (s) s.speed += 1.1;
  }
  update(b: Board, ground: Ground, blots: { x: number; z: number; w: number }[], dt: number): void {
    const key = b.box.map((n) => (n === ROCK ? 1 : 0)).join('');
    if (key !== this.was) {
      this.was = key;
      this.list = b.box.flatMap((n, at) => (n === ROCK ? [{ at, sway: 0, speed: 0 }] : []));
    }
    const { mesh, o, list } = this;
    mesh.count = list.length;
    mesh.visible = list.length > 0;
    if (!mesh.visible) return;
    list.forEach((s, i) => {
      const h = Math.min(dt, 0.03);
      s.speed += (-900 * s.sway - 16 * s.speed) * h;
      s.sway += s.speed * h;
      const seed = (s.at * 0.618034 + yOf(s.at) * 0.27) % 1;
      const [x, z] = [spotX(xOf(s.at)), spotZ(yOf(s.at))];
      o.position.set(x, BOARD.top + ground.lift(s.at) * 0.4, z);
      // 꽃과 이끼가 이쪽을 보는 만큼만 저마다 돌려 세운다
      o.rotation.set(0, (seed - 0.5) * 2.2, s.sway);
      o.scale.set(CELL * (1.04 + 0.08 * seed), CELL * (0.92 + 0.2 * ((seed * 7) % 1)), CELL * (1.04 + 0.08 * ((seed * 3) % 1)));
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      const k = 0.92 + 0.12 * ((seed * 5) % 1);
      mesh.setColorAt(i, tint.setRGB(k, k, k));
      blots.push({ x: x + 0.002, z: z + 0.003, w: CELL * 1.45 });
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}
const tint = new THREE.Color();
