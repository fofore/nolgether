// 판: 견본의 틀과 돌 칸을 그대로 쓰고, 칸마다 제 빛깔로 물들고 여러 칸이 한꺼번에 열릴 수 있게 했다.
import * as THREE from 'three';
import { frame, pad } from '../dragon/board.ts';
import { claySkin } from '../dragon/clayskin.ts';
import { BOARD, CELL, COLS, ROWS, cellX, cellZ, seeded } from '../dragon/numbers.ts';
import { strip, type Hue } from '../dragon/shine.ts';
import type { Shared } from '../dragon/skin.ts';

const N = COLS * ROWS;

export class Ground {
  readonly group = new THREE.Group();
  private readonly pads: THREE.InstancedMesh;
  /** 칸마다의 높이, 빠르기, 기울기(앞뒤, 옆) */
  private readonly y = new Float32Array(N);
  private readonly vy = new Float32Array(N);
  private readonly tilt = new Float32Array(N * 2);
  private readonly o = new THREE.Object3D();
  private readonly grain: number[];
  private still = false;
  /** 스러지는 빛 [빛깔, 세기] */
  private readonly bless = new Float32Array(N * 4);
  /** 이번 장면의 테두리 빛 (고른 칸, 알려 주는 칸, 특수 동물이 앉은 칸) */
  private readonly lip = new Float32Array(N * 4);
  private readonly aBless: THREE.InstancedBufferAttribute;
  private readonly aLip: THREE.InstancedBufferAttribute;
  /** 용이 날아갈 쪽: 1 가로, 2 세로 */
  private readonly holes = new Set<number>();
  private openWas = '';

  constructor(shared: Shared) {
    this.group.add(new THREE.Mesh(frame(), claySkin(shared, false)));
    const base = claySkin(shared, false);
    const old = base.onBeforeCompile;
    base.onBeforeCompile = (s, r) => {
      old.call(base, s, r);
      s.vertexShader = `attribute vec4 aBless;\nattribute vec4 aLip;\nvarying vec4 vBless;\nvarying vec4 vLip;\nvarying vec2 vCell;\n${s.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n	vBless = aBless;\n	vLip = aLip;\n	vCell = position.xz;')}`;
      s.fragmentShader = s.fragmentShader.replace('uniform sampler3D uNoise;', 'uniform sampler3D uNoise;\n	varying vec4 vBless;\n	varying vec4 vLip;\n	varying vec2 vCell;').replace(
        'totalEmissiveRadiance += diffuseColor.rgb * vLook.z;',
        `
	{
		float n = texture( uNoise, vec3( vAt.x * 13.0, uTime * 0.35, vAt.z * 13.0 ) ).r;
		float lip = smoothstep( -0.0045, -0.0002, vAt.y - ${BOARD.top.toFixed(4)} );
		totalEmissiveRadiance += vBless.rgb * vBless.a * vBless.a * ( 0.16 + 0.55 * smoothstep( 0.42, 0.66, n ) + 0.5 * lip * vLook.x );
		// 테두리 빛
		vec2 q = abs( vCell );
		float edge = max( q.x, q.y );
		float line = smoothstep( 0.0165, 0.0205, edge );
		totalEmissiveRadiance += vLip.rgb * vLip.a * ( line * 0.9 + 0.12 );
	}`,
      );
    };
    base.customProgramCacheKey = () => 'clay-ground';
    const g = pad();
    g.setAttribute('aBless', (this.aBless = strip(N, 4)));
    g.setAttribute('aLip', (this.aLip = strip(N, 4)));
    this.pads = new THREE.InstancedMesh(g, base, N);
    this.pads.frustumCulled = false;
    this.pads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.pads);
    const rnd = seeded(3);
    this.grain = Array.from({ length: N }, () => rnd());
    for (let i = 0; i < N; i++) {
      const k = ((i % COLS) + Math.floor(i / COLS)) % 2 ? 0.86 : 1.16;
      this.pads.setColorAt(i, new THREE.Color(Math.sqrt(k * 0.7), Math.sqrt(k * 0.7), Math.sqrt(k * 0.7)));
    }
    this.lay();
  }

  /** (x, z)에서 판이 울린다 */
  thump(x: number, z: number, force: number, reach: number): void {
    for (let i = 0; i < N; i++) {
      const [dx, dz] = [cellX(i % COLS) - x, cellZ((i / COLS) | 0) - z];
      const r = Math.hypot(dx, dz);
      const k = force * Math.exp(-(r * r) / (reach * reach));
      if (k < 0.002) continue;
      this.vy[i]! += k * (0.8 + this.grain[i]! * 0.4);
      if (r > 0.01) {
        this.tilt[i * 2]! += (dz / r) * k * 0.9;
        this.tilt[i * 2 + 1]! -= (dx / r) * k * 0.9;
      }
    }
    this.still = false;
  }
  reset(): void {
    for (const a of [this.y, this.vy, this.tilt, this.bless]) a.fill(0);
    this.still = false;
  }
  lift(cell: number): number {
    return this.y[cell]!;
  }
  /** 칸이 제 빛깔로 물들었다가 천천히 스러진다 */
  glow(cell: number, hue: Hue, power = 1): void {
    if (this.bless[cell * 4 + 3]! > power) return;
    this.bless.set([hue[0], hue[1], hue[2], power], cell * 4);
  }
  begin(): void {
    this.lip.fill(0);
    this.holes.clear();
  }
  edge(cell: number, hue: Hue, power: number): void {
    if (this.lip[cell * 4 + 3]! < power) this.lip.set([hue[0], hue[1], hue[2], power], cell * 4);
  }
  open(cell: number): void {
    this.holes.add(cell);
  }

  update(dt: number): void {
    for (let i = 3; i < N * 4; i += 4) this.bless[i] = Math.max(0, this.bless[i]! - dt * 1.5);
    this.aBless.array.set(this.bless);
    this.aLip.array.set(this.lip);
    this.aBless.needsUpdate = this.aLip.needsUpdate = true;
    const open = [...this.holes].join();
    if (open !== this.openWas) this.still = false;
    this.openWas = open;
    if (this.still || dt <= 0) return;
    let moving = 0;
    const steps = Math.max(1, Math.ceil(dt / 0.006));
    const h = dt / steps;
    const k = Math.exp(-dt * 9);
    for (let i = 0; i < N; i++) {
      for (let s = 0; s < steps; s++) {
        this.vy[i]! += (-900 * this.y[i]! - 22 * this.vy[i]!) * h;
        this.y[i]! += this.vy[i]! * h;
        if (this.y[i]! < -0.0008) {
          this.y[i] = -0.0008;
          this.vy[i]! *= -0.3;
        }
      }
      this.tilt[i * 2]! *= k;
      this.tilt[i * 2 + 1]! *= k;
      moving += Math.abs(this.y[i]!) + Math.abs(this.vy[i]!) * 0.02 + Math.abs(this.tilt[i * 2]!) * 0.01;
    }
    this.still = moving < 1e-4;
    this.lay();
  }

  private lay(): void {
    const { o } = this;
    for (let i = 0; i < N; i++) {
      o.position.set(cellX(i % COLS), BOARD.top + this.y[i]!, cellZ((i / COLS) | 0));
      o.rotation.set(this.tilt[i * 2]! * 0.5, 0, this.tilt[i * 2 + 1]! * 0.5);
      o.scale.setScalar(this.holes.has(i) ? 0.0001 : 1);
      o.updateMatrix();
      this.pads.setMatrixAt(i, o.matrix);
    }
    this.pads.instanceMatrix.needsUpdate = true;
  }
}
/** 칸 하나의 크기 (칸 단위 → 미터) */
export const spotX = (u: number): number => (u - (COLS - 1) / 2) * CELL;
export const spotZ = (v: number): number => (v - (ROWS - 1) / 2) * CELL;
