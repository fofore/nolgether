// 한 판이 끝나면: 풍선이 펑 터지며 고무 조각이 튀고 색종이가 흩날린다.
import * as THREE from 'three';

const PAPER = 84;
const SHREDS = 16;
const N = PAPER + SHREDS;

export class Confetti {
  readonly mesh: THREE.InstancedMesh;
  private readonly bits = Array.from({ length: N }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, a: 0, s: 0 }));
  private t = 9;
  private readonly o = new THREE.Object3D();

  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.011, 0.016), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), N);
    const colors = [0xff6b5a, 0xffc93c, 0x7fddb6, 0x8c9bff, 0xf78fb3, 0xffffff].map((c) => new THREE.Color(c));
    const rubber = new THREE.Color(0xf2503f);
    for (let i = 0; i < N; i++) this.mesh.setColorAt(i, i < PAPER ? colors[i % colors.length]! : rubber);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** 코트의 at에서. many = 거짓이면 고무 조각만 */
  burst(at: THREE.Vector3, many: boolean): void {
    this.t = 0;
    this.bits.forEach((b, i) => {
      const paper = i < PAPER;
      const [a, up] = [Math.random() * Math.PI * 2, Math.random() * 2 - 0.6];
      const r = paper ? 0.15 + Math.random() * 0.55 : 0.7 + Math.random() * 0.8;
      const off = paper && !many;
      Object.assign(b, { x: at.x + Math.cos(a) * 0.05, y: off ? -9 : at.y, z: at.z + Math.sin(a) * 0.05, vx: Math.cos(a) * r, vy: paper ? 0.85 + Math.random() * 0.75 : up * 0.7, vz: Math.sin(a) * r, a: Math.random() * 6, s: 4 + Math.random() * 7 });
    });
  }
  stop(): void {
    this.t = 9;
    this.mesh.visible = false;
  }

  update(dt: number): void {
    this.mesh.visible = this.t < 4;
    if (!this.mesh.visible) return;
    this.t += dt;
    const { o } = this;
    for (let i = 0; i < N; i++) {
      const b = this.bits[i]!;
      const slow = Math.exp(-dt * 1.6);
      b.vx *= slow;
      b.vz *= slow;
      b.vy = Math.max(-0.24, b.vy - 1.7 * dt);
      b.x += (b.vx + Math.sin(this.t * b.s * 0.7) * 0.05) * dt;
      if (b.y > -1) b.y = Math.max(0.004, b.y + b.vy * dt);
      b.z += b.vz * dt;
      o.position.set(b.x, b.y, b.z);
      const fly = b.y > 0.005;
      const spin = fly ? b.a + this.t * b.s : b.a;
      o.rotation.set(fly ? spin : -Math.PI / 2, spin * 0.7, 0);
      o.scale.setScalar(b.y < -1 ? 0 : Math.min(1, (4 - this.t) * 2) * (i < PAPER ? 1 : 1.35));
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
