// 떠 있는 장갑 한 짝: 도톰한 손가락 넷과 엄지, 접어 올린 손목. 손바닥이 -z, 손가락이 +y를 본다.
// 상대는 이런 장갑 두 짝이고, 화면에서 하는 나는 민트 장갑 두 짝이다. VR의 컨트롤러도 이 장갑으로 보인다.
import * as THREE from 'three';
import { blend, box, rod, skin } from './skin.ts';

export const MINT = 0x5fcfa3;
export const VIOLET = 0x8593f5;
/** 장갑의 크기 */
export const GLOVE = 0.86; // 임시값

let shape: THREE.BufferGeometry | null = null;

function make(): THREE.BufferGeometry {
  // 오른손: 손등에서 보아 엄지가 왼쪽
  const fingers = [-0.0275, -0.0095, 0.0095, 0.0275].map((x, i) => {
    const long = [0.034, 0.041, 0.039, 0.03][i]!;
    const lean = x * 0.42;
    return blend(0.006, rod([x, 0.03, 0], [x + lean * 0.6, 0.03 + long * 0.62, -0.003], 0.0128, 0.0122), rod([x + lean * 0.6, 0.03 + long * 0.62, -0.003], [x + lean, 0.032 + long, -0.0125], 0.0122, 0.0112));
  });
  const palm = blend(0.012, box([0, 0.002, 0], [0.04, 0.036, 0.0175], 0.0168), rod([-0.012, -0.012, -0.008], [0.014, 0.012, -0.008], 0.013, 0.013));
  const thumb = blend(0.006, rod([-0.024, -0.016, -0.004], [-0.053, 0.008, -0.01], 0.0155, 0.0138), rod([-0.053, 0.008, -0.01], [-0.064, 0.03, -0.0145], 0.0138, 0.0122));
  const cuff = blend(0.004, box([0, -0.047, 0], [0.0355, 0.0135, 0.0235], 0.0115), rod([0, -0.03, 0], [0, -0.05, 0], 0.02, 0.02));
  const hand = blend(0.011, palm, ...fingers, thumb);
  const g = skin(blend(0.005, hand, cuff), [-0.088, -0.07, -0.038], [0.056, 0.094, 0.034], 0.0046);
  g.scale(GLOVE, GLOVE, GLOVE);
  return g;
}

/** 색을 입힌 모양. 손목은 크림색 */
function dressed(color: number): THREE.BufferGeometry {
  shape ??= make();
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal']) g.setAttribute(name, shape.getAttribute(name));
  g.setIndex(shape.index);
  const p = shape.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  const [main, cream] = [new THREE.Color(color), new THREE.Color(0xfff3e0)];
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / GLOVE;
    const cuff = 1 - THREE.MathUtils.smoothstep(y, -0.036, -0.0325);
    // 손가락 사이와 손바닥 가운데는 조금 짙게
    const dip = THREE.MathUtils.smoothstep(p.getZ(i) / GLOVE, -0.004, -0.02) * 0.1;
    c.copy(main).multiplyScalar(1 - dip).lerp(cream, cuff).toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** 손 하나가 쓰는 재질: 보송한 천 */
function cloth(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, envMapIntensity: 0.65 });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
	// 천의 잔털이 가장자리에서 빛을 받는다
	outgoingLight += diffuseColor.rgb * pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 3.0 ) * 0.55;
	#include <opaque_fragment>`,
    );
  };
  return m;
}

const { exp, max, min, sin } = Math;
const UP = new THREE.Vector3(0, 1, 0);

/** 장갑 하나의 움직임: 갈 곳을 부드럽게 따라가고, 칠 때는 휘두른다 */
export class Glove {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  /** 있어야 할 곳 */
  readonly to = new THREE.Vector3();
  /** 보는 쪽: 1이면 -z(0번 편), -1이면 +z */
  private readonly face: 1 | -1;
  private readonly at = new THREE.Vector3();
  private readonly swingDir = new THREE.Vector3();
  /** 풍선 가운데에서 손이 닿은 쪽 */
  private readonly touchDir = new THREE.Vector3();
  private press = 0;
  private readonly hitAt = new THREE.Vector3();
  private readonly reach = new THREE.Vector3();
  private swingT = 9;
  private power = 0;
  private lift = 0;
  private wave = 0;
  private clock: number;
  private readonly q = new THREE.Quaternion();
  private readonly r = new THREE.Quaternion();
  private readonly e = new THREE.Euler();

  /** which = 0 왼손, 1 오른손 */
  constructor(color: number, which: 0 | 1, face: 1 | -1) {
    this.face = face;
    this.mesh = new THREE.Mesh(dressed(color), cloth());
    // 왼손은 뒤집은 오른손. 돌아서 있으면 왼손이 저절로 오른쪽에 온다
    this.mesh.scale.x = which === 0 ? -1 : 1;
    this.clock = which * 1.7;
    this.mesh.frustumCulled = false;
  }

  /** 그 자리로 바로 */
  jump(x: number, y: number, z: number): void {
    this.to.set(x, y, z);
    this.at.copy(this.to);
    this.swingT = 9;
  }

  /** (x, y, z)에 있는 풍선을 (dx, dy, dz)로 친다. power 0~1. beside = 휘게 하려고 옆(코트의 x)을 친 정도 -1~1, above = 위를 친 정도 */
  hit(at: THREE.Vector3, dir: THREE.Vector3, power: number, beside = 0, above = 0): void {
    this.swingT = 0;
    this.power = power;
    this.swingDir.copy(dir).normalize();
    // 풍선의 뒤쪽 겉에 손바닥이 닿게. 돌릴 때는 친 옆이나 위에
    const t = this.touchDir.copy(this.swingDir).negate();
    t.x += beside * 1.1;
    t.y += above * 1.1;
    this.hitAt.copy(at).addScaledVector(t.normalize(), 0.098);
    this.press = above;
    this.lift = max(0, this.swingDir.y);
  }

  /** glad 1 = 신나서 흔든다, -1 = 축 처진다. lift 0~1 = 손바닥이 위를 보는 정도. wind 0~1 = 뒤로 젖힌 정도 */
  update(dt: number, quick: number, lift: number, wind: number, glad: number): void {
    const { at, to, mesh } = this;
    this.clock += dt;
    this.swingT += dt;
    this.wave += (glad - this.wave) * (1 - exp(-dt * 6));
    const joy = max(0, this.wave);
    const sad = max(0, -this.wave);
    const go = 1 - exp(-dt * quick);
    at.lerp(to, go);
    const s = this.swingT;
    // 치는 순간에는 풍선 뒤에 바로 가 있고, 친 쪽으로 따라 나갔다가 돌아온다
    const long = 0.11 + 0.05 * this.power;
    const k = s < long ? 1 : max(0, 1 - (s - long) / 0.2);
    const push = min(1, s / 0.07);
    const out = (0.02 + 0.05 * this.power) * push * (2 - push);
    mesh.position.copy(at);
    if (k > 0) {
      const w = k * k * (3 - 2 * k);
      mesh.position.lerp(this.reach.copy(this.hitAt).addScaledVector(this.swingDir, out), w);
    }
    this.lift += (lift - this.lift) * (1 - exp(-dt * (s < 0.2 ? 0 : 9)));
    const idle = 1 - min(1, k + wind);
    mesh.position.y += sin(this.clock * 2.1) * 0.004 * idle + joy * (0.05 + 0.02 * sin(this.clock * 13)) - sad * 0.05;
    // 손바닥: 그물 쪽 → 위. 젖히면 뒤로, 따라 나가면 앞으로
    const nod = this.lift * -1.25 + this.press * 0.7 * k + wind * 0.75 * (1 - this.lift) - (k > 0 ? out * 9 * (1 - this.lift) * k : 0) - sad * 1.1;
    const side = mesh.scale.x;
    this.e.set(nod, side * 0.12 * idle, side * (-0.12 + joy * 0.45 * sin(this.clock * 13)), 'YXZ');
    this.q.setFromEuler(this.e);
    if (k > 0) {
      // 친 쪽으로 손바닥을 돌린다
      const turn = Math.atan2(this.touchDir.x, this.touchDir.z * this.face) * this.face;
      this.r.setFromAxisAngle(UP, max(-0.9, min(0.9, turn)) * k * (1 - this.lift));
      this.q.premultiply(this.r);
    }
    if (this.face === -1) this.q.premultiply(this.r.setFromAxisAngle(UP, Math.PI));
    mesh.quaternion.copy(this.q);
  }
}
