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
const SEG = 16;
function eye(m: Clay, x: number, y: number, z: number, r: number): void {
  m.ball([x, y, z], [r, r * 1.12, r * 0.6], INK, 0.12, 7);
  m.ball([x - r * 0.28, y + r * 0.42, z + r * 0.5], [r * 0.33, r * 0.33, r * 0.2], WHITE, 0.3, 4, 0, 0.5);
}
const cheek = (m: Clay, x: number, y: number, z: number, c: V3): void => m.ball([x, y, z], [0.062, 0.04, 0.03], c, 0.6, 4);

const frog = (m: Clay): void => {
  const [g, l] = [rgb(0x57b82c), rgb(0xd4ef9b)];
  m.ball([0, 0.35, 0], [0.43, 0.34, 0.35], body(g, 0.45), 0.28, SEG, 0, 0, undefined, undefined, { c: l, f: (n) => round(n, 0, -0.5, 0.66, 0.52) });
  both((s) => {
    m.ball([s * 0.21, 0.68, 0.05], [0.15, 0.155, 0.14], body(g, 0.7), 0.28, 8);
    m.ball([s * 0.215, 0.695, 0.105], [0.112, 0.116, 0.112], WHITE, 0.25, 7);
    eye(m, s * 0.21, 0.7, 0.19, 0.066);
    cheek(m, s * 0.29, 0.42, 0.262, rgb(0xf08d6c));
    m.ball([s * 0.27, 0.05, 0.22], [0.14, 0.06, 0.15], body(g, 0.7), 0.32, 6);
  });
  // 웃는 입
  for (let i = -3; i <= 3; i++) m.ball([i * 0.044, 0.425 + (i * i) * 0.0055, 0.338 - i * i * 0.0052], [0.03, 0.013, 0.014], rgb(0x235311), 0.5, 3);
};
const penguin = (m: Clay): void => {
  const [b, w] = [rgb(0x2a74dc), rgb(0xf3f8ff)];
  m.ball([0, 0.43, -0.01], [0.39, 0.42, 0.34], body(b, 0.42), 0.28, SEG, 0, 0, undefined, undefined, { c: w, f: (n) => Math.max(round(n, 0, -0.42, 0.64, 0.56), round(n, -0.32, 0.27, 0.4, 0.42), round(n, 0.32, 0.27, 0.4, 0.42)) });
  both((s) => {
    eye(m, s * 0.135, 0.55, 0.285, 0.056);
    m.ball([s * 0.41, 0.36, 0.0], [0.07, 0.21, 0.14], body(b, 0.5), 0.3, 7, 0, 0, [0, 0, s * 0.42]);
    m.ball([s * 0.15, 0.045, 0.2], [0.12, 0.05, 0.15], rgb(0xf39a1f), 0.36, 6);
    cheek(m, s * 0.235, 0.45, 0.275, rgb(0xf7a3a3));
  });
  m.ball([0, 0.465, 0.345], [0.075, 0.05, 0.075], rgb(0xf7a11f), 0.3, 6);
  m.ball([0, 0.88, -0.02], [0.05, 0.09, 0.04], b, 0.3, 5, 0, 0, [-0.5, 0, 0]);
};
const chick = (m: Clay): void => {
  const y = rgb(0xffc21f);
  m.ball([0, 0.4, 0], [0.415, 0.39, 0.37], body(y, 0.5), 0.32, SEG, 0, 0, undefined, undefined, { c: rgb(0xffe594), f: (n) => round(n, 0, -0.52, 0.58, 0.44) });
  both((s) => {
    eye(m, s * 0.155, 0.485, 0.315, 0.057);
    m.ball([s * 0.415, 0.37, 0.02], [0.075, 0.16, 0.15], body(rgb(0xf5a713), 0.7), 0.34, 7, 0, 0, [0, 0, s * 0.35]);
    m.ball([s * 0.14, 0.04, 0.2], [0.09, 0.045, 0.13], rgb(0xee7a1b), 0.36, 5);
    cheek(m, s * 0.265, 0.395, 0.275, rgb(0xfb8a4e));
    m.ball([s * 0.07, 0.83, -0.02], [0.04, 0.09, 0.035], y, 0.34, 5, 0, 0, [-0.2, 0, -s * 0.55]);
  });
  m.ball([0, 0.86, -0.01], [0.042, 0.12, 0.04], y, 0.34, 5);
  m.ball([0, 0.4, 0.38], [0.09, 0.058, 0.085], rgb(0xf47c1c), 0.28, 6);
};
const rabbit = (m: Clay): void => {
  const [p, l] = [rgb(0xf57fae), rgb(0xffd9e6)];
  m.ball([0, 0.33, 0], [0.41, 0.33, 0.35], body(p, 0.5), 0.3, SEG, 0, 0, undefined, undefined, { c: l, f: (n) => round(n, 0, -0.52, 0.58, 0.42) });
  both((s) => {
    m.ball([s * 0.17, 0.78, -0.06], [0.105, 0.285, 0.075], body(p, 0.8), 0.32, 9, 0, 0, [-0.12, 0, -s * 0.16]);
    m.ball([s * 0.172, 0.785, -0.016], [0.06, 0.215, 0.05], rgb(0xe2477f), 0.42, 7, 0, 0, [-0.12, 0, -s * 0.16]);
    eye(m, s * 0.165, 0.42, 0.293, 0.056);
    cheek(m, s * 0.268, 0.325, 0.255, rgb(0xf0508c));
    m.ball([s * 0.052, 0.31, 0.338], [0.062, 0.046, 0.04], l, 0.4, 5);
    m.ball([s * 0.17, 0.04, 0.23], [0.105, 0.05, 0.13], l, 0.4, 5);
  });
  m.ball([0, 0.352, 0.366], [0.04, 0.028, 0.026], rgb(0xc92f66), 0.25, 5);
};
const owl = (m: Clay): void => {
  const [v, l] = [rgb(0x7a45dd), rgb(0xd9c7ff)];
  m.ball([0, 0.41, 0], [0.4, 0.4, 0.34], body(v, 0.45), 0.3, SEG, 0, 0, undefined, undefined, { c: l, f: (n) => round(n, 0, -0.4, 0.56, 0.5) });
  both((s) => {
    m.ball([s * 0.265, 0.77, -0.01], [0.085, 0.17, 0.075], body(v, 0.8), 0.32, 7, 0, 0, [0, 0, -s * 0.5]);
    m.ball([s * 0.155, 0.53, 0.2], [0.165, 0.165, 0.13], l, 0.36, 10);
    m.ball([s * 0.155, 0.53, 0.275], [0.112, 0.112, 0.07], rgb(0xffb92a), 0.25, 7);
    eye(m, s * 0.152, 0.53, 0.325, 0.066);
    m.ball([s * 0.395, 0.34, 0.0], [0.08, 0.23, 0.17], body(rgb(0x5a2bb4), 0.6), 0.32, 7, 0, 0, [0, 0, s * 0.25]);
    m.ball([s * 0.13, 0.035, 0.22], [0.085, 0.04, 0.1], rgb(0xf39a1f), 0.36, 5);
  });
  m.ball([0, 0.435, 0.35], [0.048, 0.075, 0.055], rgb(0xf79a1c), 0.26, 6, 0, 0, [0.25, 0, 0]);
  for (const [x, y] of [[-0.09, 0.3], [0.09, 0.3], [0, 0.23]] as const) m.ball([x, y, 0.312 - Math.abs(x) * 0.2 - (0.3 - y) * 0.25], [0.04, 0.02, 0.018], rgb(0x9470dc), 0.5, 3);
};

const MAKE = [frog, penguin, chick, rabbit, owl];
export const KINDS = MAKE.length;
/** 동물마다의 빛깔: 부서진 조각이 쓴다 */
export const HUE: readonly V3[] = [0x6cc93a, 0x3a84ea, 0xffc832, 0xf88db6, 0x8a58ea].map(rgb);
const MOST = 26;

export interface Critter {
  kind: number;
  x: number;
  y: number;
  z: number;
  /** 움츠러듦 0~1, 놀란 쪽에서 달아나는 방향 */
  duck: number;
  ax: number;
  az: number;
  shake: number;
  squash: number;
  burn: number;
  char: number;
  seed: number;
}

/** 뒤로 기댄 각도: 비스듬히 내려다보는 사람과 눈이 마주친다 */
const LEAN = -0.62;

export class AnimalsView {
  readonly group = new THREE.Group();
  private readonly sets: { mesh: THREE.InstancedMesh; burn: THREE.InstancedBufferAttribute }[] = [];
  private readonly shades: THREE.InstancedMesh;
  private readonly o = new THREE.Object3D();
  private readonly q = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();
  readonly triangles: number[] = [];

  constructor(shared: Shared) {
    const skin = claySkin(shared, true);
    for (const make of MAKE) {
      const m = new Clay();
      make(m);
      const g = m.build();
      this.triangles.push(m.triangles);
      const burn = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aBurn', burn);
      const mesh = new THREE.InstancedMesh(g, skin, MOST);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.sets.push({ mesh, burn });
      this.group.add(mesh);
    }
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
      COLS_ROWS,
    );
    this.shades.frustumCulled = false;
    this.shades.renderOrder = 1;
    this.group.add(this.shades);
  }

  draw(list: readonly Critter[]): void {
    const n = [0, 0, 0, 0, 0];
    let s = 0;
    const { o } = this;
    for (const c of list) {
      if (c.burn >= 1) continue;
      const set = this.sets[c.kind]!;
      const i = n[c.kind]!++;
      const jig = c.shake * 0.0016;
      o.position.set(c.x + Math.sin(c.seed * 50 + c.shake * 90) * jig + c.ax * c.duck * 0.006, c.y, c.z + Math.cos(c.seed * 70 + c.shake * 110) * jig + c.az * c.duck * 0.006);
      o.rotation.set(LEAN, 0, 0);
      // 무서운 쪽의 반대로 몸을 젖힌다
      if (c.duck > 0.001) {
        this.axis.set(c.az, 0, -c.ax);
        o.quaternion.premultiply(this.q.setFromAxisAngle(this.axis.normalize(), c.duck * 0.42));
      }
      const k = CELL * 0.95;
      const low = 1 - c.squash - c.duck * 0.16;
      o.scale.set(k * (1 + (1 - low) * 0.5), k * low, k * (1 + (1 - low) * 0.5));
      // 뒤로 기댄 만큼 바닥에 붙인다
      o.position.y += CELL * 0.13;
      o.position.z += CELL * 0.17;
      o.updateMatrix();
      set.mesh.setMatrixAt(i, o.matrix);
      set.burn.setXYZ(i, c.burn, c.seed, c.char);
      const high = Math.max(0, c.y - BOARD.top);
      const w = CELL * (1.02 + high * 4) * (1 - c.burn);
      o.rotation.set(0, 0, 0);
      o.position.set(c.x + 0.002 + high * 0.1, BOARD.top + 0.0006, c.z + 0.002 + high * 0.06);
      o.scale.set(high > 0.16 || c.burn > 0.9 ? 0.0001 : w, 1, w);
      o.updateMatrix();
      this.shades.setMatrixAt(s++, o.matrix);
    }
    this.shades.count = s;
    this.shades.instanceMatrix.needsUpdate = true;
    this.sets.forEach(({ mesh, burn }, k) => {
      mesh.count = n[k]!;
      mesh.instanceMatrix.needsUpdate = burn.needsUpdate = true;
    });
  }
}
const COLS_ROWS = 72;
