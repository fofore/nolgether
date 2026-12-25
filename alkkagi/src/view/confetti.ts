// 이겼을 때 판 위로 흩날리는 색종이.
import * as THREE from 'three';
import { BOARD } from '../sim/index.js';

const N = 70;

export class Confetti {
  readonly mesh: THREE.InstancedMesh;
  private readonly bits = Array.from({ length: N }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, a: 0, s: 0 }));
  private t = 9;
  private readonly o = new THREE.Object3D();

  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.009, 0.013), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), N);
    const colors = [0xff6b3d, 0xffc93c, 0x2f80ed, 0x4fc36b, 0xf06292, 0xffffff].map((c) => new THREE.Color(c));
    for (let i = 0; i < N; i++) this.mesh.setColorAt(i, colors[i % colors.length]!);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** 판을 키워도 머리 위로 날아가 버리지 않고 줄여도 잘 보이게, 판보다 덜 커지고 덜 작아진다. size = 판의 크기 */
  fit(size: number): void {
    this.mesh.scale.setScalar(size ** -0.5);
  }

  /** lifted = 기울인 판의 가운데가 책상에서 올라온 높이 */
  burst(lifted: number): void {
    this.t = 0;
    const up = (lifted + BOARD.thick) / this.mesh.scale.y;
    for (const b of this.bits) {
      const [a, r] = [Math.random() * Math.PI * 2, 0.1 + Math.random() * 0.4];
      Object.assign(b, { x: Math.cos(a) * 0.05, y: up + 0.05, z: Math.sin(a) * 0.05, vx: Math.cos(a) * r, vy: 0.75 + Math.random() * 0.65, vz: Math.sin(a) * r, a: Math.random() * 6, s: 4 + Math.random() * 7 });
    }
  }
  stop(): void {
    this.t = 9;
    this.mesh.visible = false;
  }

  update(dt: number): void {
    this.mesh.visible = this.t < 3.2;
    if (!this.mesh.visible) return;
    this.t += dt;
    const { o } = this;
    this.bits.forEach((b, i) => {
      const slow = Math.exp(-dt * 1.6);
      b.vx *= slow;
      b.vz *= slow;
      b.vy = Math.max(-0.22, b.vy - 1.7 * dt);
      b.x += (b.vx + Math.sin(this.t * b.s * 0.7) * 0.05) * dt;
      b.y = Math.max(0.004, b.y + b.vy * dt);
      b.z += b.vz * dt;
      o.position.set(b.x, b.y, b.z);
      const spin = b.y > 0.005 ? b.a + this.t * b.s : b.a;
      o.rotation.set(b.y > 0.005 ? spin : -Math.PI / 2, spin * 0.7, 0);
      o.scale.setScalar(Math.min(1, (3.2 - this.t) * 2));
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
