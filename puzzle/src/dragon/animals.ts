// 다섯 동물: 통통한 찰흙 인형. 사람을 올려다보게 뒤로 기대앉아 있다. 용이 주인공이라 단순하게.
// 길이 1 = 한 칸. 앞이 +z, 바닥이 0.
import * as THREE from 'three';
import { Clay, blend, dim, rgb, type V3 } from './clay.ts';
import { claySkin } from './clayskin.ts';
import { BOARD, CELL } from './numbers.ts';
import type { Shared } from './skin.ts';

const INK = rgb(0x140f14);
const WHITE = rgb(0xffffff);
const both = (f: (s: 1 | -1) => void): void => {
  f(-1);
  f(1);
};
/** 아래로 갈수록 짙은 몸 */
const body = (c: V3, low: number) => (n: V3): V3 => blend(dim(c, low), c, Math.min(1, Math.max(0, n[1] * 0.75 + 0.6)));
/** 앞면의 둥근 무늬: 가운데 (x, y), 반지름 (a, b) */
const round = (n: V3, x: number, y: number, a: number, b: number): number => (n[2] > 0 ? 1 - Math.hypot((n[0] - x) / a, (n[1] - y) / b) : -1);
/** 둥근 몸의 겉에서 (x, y)의 앞쪽 깊이: 가운데 높이 c, 반지름 r */
const front = (x: number, y: number, c: number, r: V3): number => r[2] * Math.sqrt(Math.max(0, 1 - (x / r[0]) ** 2 - ((y - c) / r[1]) ** 2));
const SEG = 16;
/** 눈의 꼭짓점들 [처음, 끝, 눈의 높이]: 깜빡이고 눈길을 돌린다 */
let eyes: [number, number, number][] = [];
/** 신났을 때(j = 1) 눈이 커지고 반짝인다 */
function eye(m: Clay, x: number, y: number, z: number, r: number, j: number): void {
  eyes.push([m.count, 0, y]);
  const k = r * (1 + 0.3 * j);
  m.ball([x, y + 0.016 * j, z], [k, k * (1.12 + 0.06 * j), r * 0.6], INK, 0.12, 7);
  m.ball([x - r * 0.28, y + r * (0.42 + 0.35 * j), z + r * (0.5 + 0.03 * j)], [r * (0.33 + 0.16 * j), r * (0.33 + 0.16 * j), r * 0.2], WHITE, 0.3, 4, 0, 0.5);
  m.ball([x + r * 0.36, y - r * 0.36, z + r * 0.46], [r * 0.24 * j, r * 0.24 * j, r * 0.14 * j], WHITE, 0.3, 3, 0, 0.5);
  eyes[eyes.length - 1]![1] = m.count;
}
const cheek = (m: Clay, x: number, y: number, z: number, c: V3, j: number): void => m.ball([x, y + 0.012 * j, z + 0.006 * j], [0.062 * (1 + 0.25 * j), 0.04 * (1 + 0.3 * j), 0.03], c, 0.6, 4);
/** 활짝 웃는 입: 위는 곧고 아래로 둥글다 */
const grin = (m: Clay, y: number, z: number, w: number, h: number, j: number): void => {
  const flat = (n: V3): number => (n[1] > 0 ? 1 - 0.72 * n[1] : 1);
  m.ball([0, y, z], [w * j, h * j, 0.022 * j], rgb(0x7c1f33), 0.5, 7, 0, 0, undefined, flat);
  m.ball([0, y - h * 0.62 * j, z + 0.01 * j], [w * 0.5 * j, h * 0.27 * j, 0.0145 * j], rgb(0xe8606f), 0.4, 5);
};

// 모양마다 j = 신남 0~1. 0과 1을 따로 지어 그 사이를 셰이더가 잇는다 (꼭짓점 수가 같아야 한다)
const frog = (m: Clay, j: number): void => {
  const [g, l] = [rgb(0x57b82c), rgb(0xd4ef9b)];
  m.ball([0, 0.35 + 0.02 * j, 0], [0.43, 0.34 + 0.02 * j, 0.35], body(g, 0.45), 0.28, SEG, 0, 0, undefined, undefined, { c: l, f: (n) => round(n, 0, -0.5, 0.66, 0.52) });
  both((s) => {
    m.ball([s * 0.21, 0.68 + 0.05 * j, 0.05], [0.15, 0.155, 0.14], body(g, 0.7), 0.28, 8);
    m.ball([s * 0.215, 0.695 + 0.05 * j, 0.105], [0.112 + 0.012 * j, 0.116 + 0.014 * j, 0.112], WHITE, 0.25, 7);
    eye(m, s * 0.21, 0.7 + 0.045 * j, 0.19, 0.066, j);
    cheek(m, s * 0.29, 0.42, 0.262, rgb(0xf08d6c), j);
    m.ball([s * 0.27, 0.05, 0.22], [0.14, 0.06, 0.15], body(g, 0.7), 0.32, 6);
  });
  // 웃는 입
  for (let i = -3; i <= 3; i++) {
    const [x, y] = [i * (0.036 + 0.008 * j), 0.418 + 0.03 * j + i * i * (0.0052 + 0.002 * j)];
    m.ball([x, y, front(x, y, 0.35 + 0.02 * j, [0.43, 0.34 + 0.02 * j, 0.35]) + 0.001], [0.03, 0.0125, 0.012], rgb(0x235311), 0.5, 4);
  }
  grin(m, 0.435, 0.338, 0.135, 0.105, j);
};
const penguin = (m: Clay, j: number): void => {
  const [b, w] = [rgb(0x2a74dc), rgb(0xf3f8ff)];
  m.ball([0, 0.43, -0.01], [0.39, 0.42, 0.34], body(b, 0.42), 0.28, SEG, 0, 0, undefined, undefined, { c: w, f: (n) => Math.max(round(n, 0, -0.42, 0.64, 0.56), round(n, -0.32, 0.27, 0.4, 0.42), round(n, 0.32, 0.27, 0.4, 0.42)) });
  both((s) => {
    eye(m, s * 0.135, 0.55, 0.285, 0.056, j);
    // 만세
    m.ball([s * (0.41 + 0.05 * j), 0.36 + 0.24 * j, 0.03 * j], [0.07, 0.21, 0.14 - 0.03 * j], body(b, 0.5), 0.3, 7, 0, 0, [0, 0, s * (0.42 - 1.15 * j)]);
    m.ball([s * 0.15, 0.045, 0.2], [0.12, 0.05, 0.15], rgb(0xf39a1f), 0.36, 6);
    cheek(m, s * 0.235, 0.45, 0.275, rgb(0xf7a3a3), j);
  });
  m.ball([0, 0.465 + 0.018 * j, 0.345], [0.075, 0.05 - 0.012 * j, 0.075], rgb(0xf7a11f), 0.3, 6, 0, 0, [-0.25 * j, 0, 0]);
  grin(m, 0.44, 0.335, 0.066, 0.075, j);
  m.ball([0, 0.88 + 0.02 * j, -0.02], [0.05, 0.09, 0.04], b, 0.3, 5, 0, 0, [-0.5 + 0.4 * j, 0, 0]);
};
const chick = (m: Clay, j: number): void => {
  const y = rgb(0xffc21f);
  m.ball([0, 0.4, 0], [0.415, 0.39, 0.37], body(y, 0.5), 0.32, SEG, 0, 0, undefined, undefined, { c: rgb(0xffe594), f: (n) => round(n, 0, -0.52, 0.58, 0.44) });
  both((s) => {
    eye(m, s * 0.155, 0.485, 0.315, 0.057, j);
    m.ball([s * (0.415 + 0.06 * j), 0.37 + 0.17 * j, 0.02], [0.075, 0.16 + 0.02 * j, 0.15 - 0.03 * j], body(rgb(0xf5a713), 0.7), 0.34, 7, 0, 0, [0, 0, s * (0.35 - 1.25 * j)]);
    m.ball([s * 0.14, 0.04, 0.2], [0.09, 0.045, 0.13], rgb(0xee7a1b), 0.36, 5);
    cheek(m, s * 0.265, 0.395, 0.275, rgb(0xfb8a4e), j);
    m.ball([s * 0.07, 0.83 + 0.02 * j, -0.02], [0.04, 0.09 + 0.02 * j, 0.035], y, 0.34, 5, 0, 0, [-0.2, 0, -s * (0.55 + 0.2 * j)]);
  });
  m.ball([0, 0.86 + 0.03 * j, -0.01], [0.042, 0.12 + 0.02 * j, 0.04], y, 0.34, 5);
  m.ball([0, 0.4 + 0.022 * j, 0.38], [0.09, 0.058 - 0.016 * j, 0.085], rgb(0xf47c1c), 0.28, 6, 0, 0, [-0.25 * j, 0, 0]);
  grin(m, 0.372, 0.372, 0.078, 0.085, j);
};
const rabbit = (m: Clay, j: number): void => {
  const [p, l] = [rgb(0xf57fae), rgb(0xffd9e6)];
  m.ball([0, 0.33 + 0.02 * j, 0], [0.41, 0.33 + 0.02 * j, 0.35], body(p, 0.5), 0.3, SEG, 0, 0, undefined, undefined, { c: l, f: (n) => round(n, 0, -0.52, 0.58, 0.42) });
  both((s) => {
    m.ball([s * (0.17 + 0.03 * j), 0.78 + 0.05 * j, -0.06], [0.105, 0.285 + 0.02 * j, 0.075], body(p, 0.8), 0.32, 9, 0, 0, [-0.12 + 0.1 * j, 0, -s * (0.16 + 0.16 * j)]);
    m.ball([s * (0.172 + 0.03 * j), 0.785 + 0.05 * j, -0.016], [0.06, 0.215 + 0.02 * j, 0.05], rgb(0xe2477f), 0.42, 7, 0, 0, [-0.12 + 0.1 * j, 0, -s * (0.16 + 0.16 * j)]);
    eye(m, s * 0.165, 0.42 + 0.02 * j, 0.293, 0.056, j);
    cheek(m, s * 0.268, 0.325 + 0.01 * j, 0.255, rgb(0xf0508c), j);
    m.ball([s * 0.052, 0.31 + 0.018 * j, 0.338], [0.062, 0.046, 0.04], l, 0.4, 5);
    m.ball([s * 0.17, 0.04, 0.23], [0.105, 0.05, 0.13], l, 0.4, 5);
  });
  m.ball([0, 0.352 + 0.022 * j, 0.366], [0.04, 0.028, 0.026], rgb(0xc92f66), 0.25, 5);
  grin(m, 0.288, 0.348, 0.09, 0.09, j);
};
const owl = (m: Clay, j: number): void => {
  const [v, l] = [rgb(0x7a45dd), rgb(0xd9c7ff)];
  m.ball([0, 0.41, 0], [0.4, 0.4, 0.34], body(v, 0.45), 0.3, SEG, 0, 0, undefined, undefined, { c: l, f: (n) => round(n, 0, -0.4, 0.56, 0.5) });
  both((s) => {
    m.ball([s * 0.265, 0.77 + 0.03 * j, -0.01], [0.085, 0.17 + 0.02 * j, 0.075], body(v, 0.8), 0.32, 7, 0, 0, [0, 0, -s * (0.5 + 0.12 * j)]);
    m.ball([s * 0.155, 0.53, 0.2], [0.165, 0.165, 0.13], l, 0.36, 10);
    m.ball([s * 0.155, 0.53 + 0.01 * j, 0.275], [0.112 + 0.012 * j, 0.112 + 0.012 * j, 0.07], rgb(0xffb92a), 0.25, 7);
    eye(m, s * 0.152, 0.53, 0.325, 0.066, j);
    m.ball([s * (0.395 + 0.08 * j), 0.34 + 0.22 * j, 0.0], [0.08, 0.23, 0.17 - 0.04 * j], body(rgb(0x5a2bb4), 0.6), 0.32, 7, 0, 0, [0, 0, s * (0.25 - 1.15 * j)]);
    m.ball([s * 0.13, 0.035, 0.22], [0.085, 0.04, 0.1], rgb(0xf39a1f), 0.36, 5);
  });
  m.ball([0, 0.435 + 0.018 * j, 0.35], [0.048, 0.075 - 0.02 * j, 0.055], rgb(0xf79a1c), 0.26, 6, 0, 0, [0.25 - 0.3 * j, 0, 0]);
  grin(m, 0.395, 0.336, 0.07, 0.08, j);
  for (const [x, y] of [[-0.09, 0.27], [0.09, 0.27], [0, 0.2]] as const) m.ball([x, y - 0.03 * j, front(x, y - 0.03 * j, 0.41, [0.4, 0.4, 0.34])], [0.04, 0.02, 0.018], rgb(0x9470dc), 0.5, 3);
};

const MAKE = [frog, penguin, chick, rabbit, owl];
export const KINDS = MAKE.length;
/** 빛이 된 뒤에도 남는 저마다의 빛깔 */
export const HUE: readonly V3[] = [rgb(0x9dff4a), rgb(0x4aa8ff), rgb(0xffc21c), rgb(0xff6fb0), rgb(0xa873ff)];

export interface Critter {
  kind: number;
  x: number;
  y: number;
  z: number;
  /** 신남 0~1: 표정과 팔 */
  joy: number;
  /** 바라보는 쪽(판 위의 방향)과 그쪽으로 기우는 정도 0~1 */
  ax: number;
  az: number;
  lean: number;
  /** 제자리에서 도는 각도, 옆으로 흔들흔들 */
  spin: number;
  sway: number;
  squash: number;
  /** 크기, 속에서 나는 빛 0~1 */
  size: number;
  glow: number;
  seed: number;
  /** 눈 감음 0~1, 눈길 -1~1 (게임) */
  blink?: number;
  look?: number;
  /** 낙엽을 덮은 정도 0~1과, 그 낙엽이 들썩이는 각도 (겨루기) */
  leaf?: number;
  rustle?: number;
}

export interface Herd {
  /** 한 동물이 한꺼번에 몇 마리까지 */
  most: number;
  /** 뒤로 기댄 각도: 비스듬히 내려다보는 사람과 눈이 마주친다 */
  lean: number;
  /** 칸에 대한 크기 */
  size: number;
  /** 보는 사람이 판의 앞에서 옆으로 돌아간 각도 (혼합현실) */
  face?: number;
  /** 눈앞의 동물은 곱게 그린다 (혼합현실): 눈의 자리, 이보다 가까우면(판 기준), 많아야 몇 마리 */
  near?: { eye: THREE.Vector3; reach: number; most: number };
}

type Set = { mesh: THREE.InstancedMesh; state: THREE.InstancedBufferAttribute };
export class AnimalsView {
  readonly group = new THREE.Group();
  private readonly sets: Set[] = [];
  /** 눈앞에서 볼 고운 것 (refine 뒤에) */
  private readonly fine: Set[] = [];
  private readonly shared: Shared;
  private readonly far = new Float32Array(128);
  private readonly shades: THREE.InstancedMesh;
  private readonly o = new THREE.Object3D();
  private readonly q = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();
  readonly triangles: number[] = [];
  readonly herd: Herd;
  /** 낙엽을 덮은 동물의 몸이 놓인 자리를 알린다 (겨루기) */
  wear: ((c: Critter, body: THREE.Matrix4) => void) | null = null;
  /** 동물이 아닌 것의 그늘: 자리, 너비 (단계 깨기의 상자) */
  readonly blots: { x: number; z: number; w: number }[] = [];

  constructor(shared: Shared, herd: Herd = { most: 26, lean: -0.62, size: 0.95 }) {
    this.herd = herd;
    this.shared = shared;
    this.build(this.sets, herd.most, 1);
    // 발밑의 그늘
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.shades = new THREE.InstancedMesh(
      flat,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader: `
	varying vec2 vP;
	void main() { vP = position.xz * 2.0; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); }`,
        fragmentShader: `
	varying vec2 vP;
	void main() {
		float a = 0.78 * ( 1.0 - smoothstep( 0.35, 1.0, length( vP ) ) );
		gl_FragColor = vec4( 0.0, 0.0, 0.0, a );
	}`,
      }),
      SHADES,
    );
    this.shades.frustumCulled = false;
    this.shades.renderOrder = 1;
    this.group.add(this.shades);
  }

  private build(sets: Set[], most: number, fine: number): void {
    const skin = (this.skin ??= claySkin(this.shared, true));
    for (const make of MAKE) {
      const m = new Clay(fine);
      const glad = new Clay(fine);
      eyes = [];
      make(m, 0);
      const lids = new Float32Array(m.count * 2);
      for (const [from, to, y] of eyes) for (let i = from; i < to; i++) lids.set([y, 1], i * 2);
      make(glad, 1);
      // 평소에는 크기가 0인 것(벌린 입)은 신났을 때의 법선을 쓴다
      for (let i = 0; i < m.nor.length; i += 3) if (Math.hypot(m.nor[i]!, m.nor[i + 1]!, m.nor[i + 2]!) < 0.5) for (let k = i; k < i + 3; k++) m.nor[k] = glad.nor[k]!;
      const g = m.build();
      g.setAttribute('aJoy', new THREE.BufferAttribute(new Float32Array(glad.pos.map((v, i) => v - m.pos[i]!)), 3));
      g.setAttribute('aEye', new THREE.BufferAttribute(lids, 2));
      this.triangles.push(m.triangles);
      const state = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aState', state);
      const mesh = new THREE.InstancedMesh(g, skin, most);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      sets.push({ mesh, state });
      this.group.add(mesh);
    }
  }
  private skin: ReturnType<typeof claySkin> | null = null;
  /** 눈앞에서 볼 고운 모양을 지어 둔다 */
  refine(most: number): void {
    if (!this.fine.length) this.build(this.fine, most, 2);
  }
  /** 고운 것으로 그릴 거리의 제곱: 가까운 순으로 정한 수까지만 */
  private cut(list: readonly Critter[]): number {
    const { near } = this.herd;
    if (!near || !this.fine.length) return -1;
    let n = 0;
    for (const c of list) if (c.size > 0.01 && n < this.far.length) this.far[n++] = near.eye.distanceToSquared(this.axis.set(c.x, c.y, c.z));
    const most = near.reach * near.reach;
    return n > near.most ? Math.min(most, this.far.subarray(0, n).sort()[near.most - 1]!) : most;
  }

  /** shade = 발밑의 그늘도 */
  draw(list: readonly Critter[], shade = true): void {
    const cut = this.cut(list);
    const n = [0, 0, 0, 0, 0];
    const m = [0, 0, 0, 0, 0];
    let s = 0;
    const { o, herd } = this;
    const face = herd.face ?? 0;
    const [fx, fz] = [Math.sin(face), Math.cos(face)];
    for (const c of list) {
      if (c.size <= 0.01) continue;
      const fine = cut > 0 && m[c.kind]! < herd.near!.most && herd.near!.eye.distanceToSquared(this.axis.set(c.x, c.y, c.z)) <= cut;
      const set = (fine ? this.fine : this.sets)[c.kind]!;
      const used = fine ? m : n;
      const i = used[c.kind]!;
      if (i >= herd.most) continue;
      used[c.kind] = i + 1;
      const low = 1 - c.squash;
      const k = CELL * herd.size * c.size;
      // 뒤로 기댄 만큼 바닥에 붙인다. 날 때는 몸의 가운데를 잡고 돈다
      const fly = c.glow;
      o.rotation.set(herd.lean * (1 + 0.25 * c.lean), 0, 0);
      if (face) o.quaternion.premultiply(this.q.setFromAxisAngle(UP, face));
      if (c.lean > 0.001) {
        // 용이 있는 쪽으로 몸을 내밀고 고개를 돌린다
        this.axis.set(c.az, 0, -c.ax);
        o.quaternion.premultiply(this.q.setFromAxisAngle(this.axis.normalize(), c.lean * 0.2));
        o.quaternion.multiply(this.q.setFromAxisAngle(UP, Math.max(-0.75, Math.min(0.75, Math.atan2(c.ax * fz - c.az * fx, Math.max(0.15, c.ax * fx + c.az * fz + 0.35)))) * c.lean));
      }
      if (c.sway) o.quaternion.multiply(this.q.setFromAxisAngle(FRONT, c.sway));
      if (c.spin) o.quaternion.multiply(this.q.setFromAxisAngle(UP, c.spin));
      o.scale.set(k * (1 + (1 - low) * 0.5), k * low, k * (1 + (1 - low) * 0.5));
      this.axis.set(0, 0.42 * k * low, 0).applyQuaternion(o.quaternion);
      const out = CELL * 0.17 * (1 - fly);
      o.position.set(c.x + fx * out - this.axis.x * fly, c.y + CELL * 0.13 * (1 - fly) + (CELL * 0.4 - this.axis.y) * fly, c.z + fz * out - this.axis.z * fly);
      o.updateMatrix();
      set.mesh.setMatrixAt(i, o.matrix);
      set.state.setXYZW(i, c.joy, c.glow, c.blink ?? 0, c.look ?? 0);
      if (c.leaf) this.wear?.(c, o.matrix);
      const high = Math.max(0, c.y - BOARD.top);
      const w = CELL * (1.02 + high * 4) * (1 - c.glow);
      o.rotation.set(0, 0, 0);
      o.position.set(c.x + 0.002 + high * 0.1, BOARD.top + 0.0006, c.z + 0.002 + high * 0.06);
      o.scale.set(high > 0.16 || c.glow > 0.9 ? 0.0001 : w, 1, w);
      o.updateMatrix();
      if (s < SHADES) this.shades.setMatrixAt(s++, o.matrix);
    }
    for (const { x, z, w } of this.blots) {
      if (s >= SHADES) break;
      o.rotation.set(0, 0, 0);
      o.position.set(x, BOARD.top + 0.0006, z);
      o.scale.set(w, 1, w);
      o.updateMatrix();
      this.shades.setMatrixAt(s++, o.matrix);
    }
    this.shades.count = shade ? s : 0;
    this.shades.instanceMatrix.needsUpdate = true;
    const send = (sets: Set[], used: number[]): void =>
      sets.forEach(({ mesh, state }, k) => {
        mesh.visible = used[k]! > 0;
        mesh.count = used[k]!;
        mesh.instanceMatrix.needsUpdate = state.needsUpdate = true;
      });
    send(this.sets, n);
    send(this.fine, m);
  }
}
const SHADES = 90;
const UP = new THREE.Vector3(0, 1, 0);
const FRONT = new THREE.Vector3(0, 0, 1);
