// 튜토리얼의 손짓: 할 곳의 칸이 빛나고, 손가락이 밀거나 누르는 시늉을 되풀이한다. 판에 붙어 있어 혼합현실에서도 그대로다.
import * as THREE from 'three';
import { BOARD, CELL, clamp } from '../dragon/numbers.ts';
import { TIP, drawHand } from '../help/art.ts';
import { TOUR } from '../numbers.js';
import { xOf, yOf, type Animal } from '../sim/kinds.js';
import { TINT, type Fx } from './fx.ts';
import { spotX, spotZ, type Ground } from './ground.ts';

export interface Want {
  a: number;
  /** 바꿀 이웃. -1이면 a를 누른다 */
  b: number;
  /** 이렇게 하면 이어지는 칸들 */
  shape: { cells: readonly number[]; hue: Animal } | null;
}
const UP = new THREE.Vector3(0, 1, 0);
const ease = (u: number): number => u * u * (3 - 2 * u);

export class Guide {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private want: Want | null = null;
  private born = 0;
  private beat = -1;
  private readonly tip = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly m = new THREE.Matrix4();

  constructor() {
    const size = TOUR.hand * CELL;
    // 손가락 끝이 (0, 0)에 오게
    const g = new THREE.PlaneGeometry(size, size).translate((0.5 - TIP[0]) * size, (TIP[1] - 0.5) * size, 0);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.mesh.renderOrder = 14;
    this.mesh.visible = false;
  }
  /** 손 그림은 처음 가리킬 때 그린다 */
  private draw(): void {
    const { material } = this.mesh;
    if (material.map) return;
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    drawHand(c.getContext('2d')!, 0, 0, 256);
    material.map = new THREE.CanvasTexture(c);
    material.map.colorSpace = THREE.SRGBColorSpace;
    material.map.anisotropy = 4;
    material.needsUpdate = true;
  }
  get on(): boolean {
    return this.want !== null;
  }
  /** 이미 이것을 가리키고 있나 */
  at(w: { a: number; b: number } | null): boolean {
    return w?.a === this.want?.a && w?.b === this.want?.b;
  }
  point(w: Want | null): void {
    this.want = w;
    this.born = this.beat = -1;
  }

  /** 이 칸을 짚는 손가락 끝의 자리 */
  over(cell: number): [number, number, number] {
    return [spotX(xOf(cell)), BOARD.top + 0.045, spotZ(yOf(cell)) + 0.004];
  }
  /** 이 칸의 동물이 얼마나 들떠 있나 0~1 */
  eager(cell: number): number {
    const w = this.want;
    return !w ? 0 : cell === w.a || cell === w.b ? 1 : w.shape?.cells.includes(cell) ? 0.5 : 0;
  }
  /** 장면마다. held = 이미 손을 대고 있다: 시늉은 비켜 준다 */
  step(fx: Fx, ground: Ground, held: boolean): void {
    const { want: w, mesh, tip } = this;
    mesh.visible = false;
    if (!w) return;
    if (this.born < 0) this.born = fx.clock;
    const age = fx.clock - this.born;
    const pulse = 0.5 + 0.5 * Math.sin(age * 4.6);
    const swap = w.b >= 0;
    if (w.shape) for (const c of w.shape.cells) ground.edge(c, TINT[w.shape.hue], 0.5 + 0.35 * pulse);
    ground.edge(w.a, TINT.mint, 1 + 0.7 * pulse);
    if (swap) ground.edge(w.b, TINT.mint, 0.7 + 0.5 * pulse);
    if (held || age < TOUR.wait) return;
    // 내려와서, 누르고, (밀고), 뗀다
    this.draw();
    const long = swap ? TOUR.slide : TOUR.press;
    const t = age - TOUR.wait;
    const n = Math.floor(t / long);
    const u = (t % long) / long;
    const [down, go, off] = swap ? [0.2, 0.66, 0.82] : [0.36, 0.5, 0.7];
    const way = swap ? ease(clamp((u - down) / (go - down))) : 0;
    const high = 1 - ease(clamp(u / down)) + ease(clamp((u - go) / (off - go)));
    if (u >= down && this.beat !== n) {
      this.beat = n;
      fx.ring(spotX(xOf(w.a)), spotZ(yOf(w.a)), TINT.mint, swap ? 0.55 : 0.9, 0.42, 0.4, 0.012);
    }
    tip.set(...this.over(w.a));
    if (swap) tip.lerp(this.to.set(...this.over(w.b)), way);
    tip.y += 0.02 * high;
    mesh.position.copy(tip);
    // 보는 사람 쪽으로 선다
    mesh.quaternion.setFromRotationMatrix(this.m.lookAt(fx.eye, tip, UP));
    mesh.scale.setScalar(1 + 0.12 * high);
    mesh.material.opacity = Math.min(clamp(u / 0.12), clamp((1 - u) / 0.14));
    mesh.visible = mesh.material.opacity > 0.01;
  }
}
