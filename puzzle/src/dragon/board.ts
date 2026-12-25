// 판: 둥근 틀 위에 칸마다 돌 조각 하나. 칸은 진짜로 들썩인다 (용이 솟을 때, 지나갈 때).
import * as THREE from 'three';
import { Clay, dim, rgb, type V3 } from './clay.ts';
import { claySkin } from './clayskin.ts';
import { BOARD, CELL, COLS, HALF_D, HALF_W, ROWS, cellX, cellZ, seeded } from './numbers.ts';
import type { Shared, Uniforms } from './skin.ts';

const STONE = { side: rgb(0x14191b), top: rgb(0x222a2d), lip: rgb(0x39454a), floor: rgb(0x090c0d) };
const MINT = rgb(0x7fddb6);

/** 모서리가 둥근 네모를 여러 겹 쌓은 덩어리. rings = [안쪽으로 들어온 만큼, 높이, 색, 거칠기, 금속, 빛] */
function slab(m: Clay, w: number, d: number, round: number, rings: readonly (readonly [number, number, V3, number, number, number])[], cap: boolean, corner = 6): void {
  const t0 = m.triangles;
  const n = (corner + 1) * 4;
  const base = m.count;
  const loop = (inset: number, y: number, c: V3, r: number, met: number, glow: number): void => {
    for (let q = 0; q < 4; q++) {
      const [sx, sz] = [[1, 1], [-1, 1], [-1, -1], [1, -1]][q]!;
      for (let i = 0; i <= corner; i++) {
        const a = ((q + i / corner) * Math.PI) / 2;
        const k = Math.max(0.0005, round - inset);
        m.add([sx! * (w / 2 - round) + Math.cos(a) * k, y, sz! * (d / 2 - round) + Math.sin(a) * k], c, r, met, glow);
      }
    }
  };
  rings.forEach(([inset, y, c, r, met, glow], j) => {
    loop(inset, y, c, r, met, glow);
    if (!j) return;
    const o = base + j * n;
    for (let i = 0; i < n; i++) m.quad(o - n + i, o + i, o + ((i + 1) % n), o - n + ((i + 1) % n));
  });
  if (cap) {
    const o = base + (rings.length - 1) * n;
    const last = rings[rings.length - 1]!;
    const mid = m.add([0, last[1], 0], last[2], last[3], last[4], last[5]);
    for (let i = 0; i < n; i++) m.tri(o + i, mid, o + ((i + 1) % n));
  }
  m.shade(t0);
}

function frame(): THREE.BufferGeometry {
  const m = new Clay();
  const { top, rim, round } = BOARD;
  const [w, d] = [(HALF_W + rim) * 2, (HALF_D + rim) * 2];
  slab(m, w, d, round + rim * 0.5, [
    [0.004, 0, STONE.side, 0.6, 0, 0],
    [0.0005, 0.004, STONE.side, 0.5, 0, 0],
    [0, 0.018, STONE.side, 0.42, 0, 0],
    [0.0012, 0.0235, STONE.lip, 0.34, 0, 0],
    [0.004, 0.0258, STONE.lip, 0.34, 0, 0],
    [0.0088, 0.0262, STONE.top, 0.36, 0, 0],
  ], false); // prettier-ignore
  // 민트 줄 하나: 놀게더의 색
  slab(m, w, d, round + rim * 0.5, [
    [0.0088, 0.0262, dim(MINT, 0.5), 0.3, 0, 0.5],
    [0.0094, 0.0268, MINT, 0.3, 0, 0.75],
    [0.0108, 0.0268, MINT, 0.3, 0, 0.75],
    [0.0114, 0.0262, dim(MINT, 0.5), 0.3, 0, 0.5],
  ], false); // prettier-ignore
  slab(m, w, d, round + rim * 0.5, [
    [0.0114, 0.0262, STONE.top, 0.36, 0, 0],
    [0.017, 0.0258, STONE.lip, 0.34, 0, 0],
    [0.0195, top - 0.002, STONE.floor, 0.6, 0, 0],
    [0.02, top - 0.0065, STONE.floor, 0.8, 0, 0],
  ], true); // prettier-ignore
  return m.build();
}

function pad(): THREE.BufferGeometry {
  const m = new Clay();
  const s = CELL - 0.0022;
  slab(m, s, s, 0.0085, [
    [0.0008, -0.0065, STONE.floor, 0.7, 0, 0],
    [0, -0.0022, STONE.side, 0.5, 0, 0],
    [0.0006, -0.0006, STONE.lip, 0.3, 0, 0],
    [0.0018, 0, STONE.lip, 0.3, 0, 0],
    [0.0046, -0.0001, STONE.top, 0.34, 0, 0],
    [0.0075, -0.0012, dim(STONE.top, 0.86), 0.42, 0, 0],
  ], true, 4); // prettier-ignore
  return m.build();
}

export class BoardView {
  readonly group = new THREE.Group();
  readonly pads: THREE.InstancedMesh;
  /** 칸마다의 높이, 빠르기, 기울기(앞뒤, 옆) */
  private readonly y = new Float32Array(COLS * ROWS);
  private readonly vy = new Float32Array(COLS * ROWS);
  private readonly tilt = new Float32Array(COLS * ROWS * 2);
  private readonly o = new THREE.Object3D();
  private readonly grain: number[];
  private still = false;
  /** 뚜껑이 열린 칸 */
  open = -1;
  readonly uniforms: { uRing: { value: THREE.Vector4 }; uHole: { value: THREE.Vector4 }; uScorch: { value: Float32Array } };

  constructor(shared: Shared) {
    const skin = claySkin(shared, false);
    this.group.add(new THREE.Mesh(frame(), skin));
    // 칸은 그을음과 번지는 빛이 더 있다
    this.uniforms = { uRing: { value: new THREE.Vector4(0, 0, -1, 0) }, uHole: { value: new THREE.Vector4(0, 0, 0, 0) }, uScorch: { value: new Float32Array(COLS * ROWS) } };
    const base = claySkin(shared, false);
    const old = base.onBeforeCompile;
    base.onBeforeCompile = (s, r) => {
      old.call(base, s, r);
      Object.assign(s.uniforms, this.uniforms as unknown as Uniforms);
      s.vertexShader = `uniform float uScorch[ ${COLS * ROWS} ];\nvarying float vScorch;\n${s.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n	vScorch = uScorch[ gl_InstanceID ];')}`;
      s.fragmentShader = s.fragmentShader
        .replace('uniform sampler3D uNoise;', 'uniform sampler3D uNoise;\n	uniform vec4 uRing; // 가운데, 지금 반지름, 세기\n	uniform vec4 uHole; // 가운데, 세기\n	varying float vScorch;')
        .replace(
          'totalEmissiveRadiance += diffuseColor.rgb * vLook.z;',
          `
	{
		float n = texture( uNoise, vAt * vec3( 17.0, 9.0, 17.0 ) ).r;
		float n2 = texture( uNoise, vAt * vec3( 40.0, 9.0, 40.0 ) + 0.3 ).g;
		// 그을은 자리: 어둡고, 금이 간 틈으로 불씨가 남는다
		float hot = vScorch;
		diffuseColor.rgb *= mix( 1.0, 0.35, smoothstep( 0.0, 0.5, hot ) );
		float crack = 1.0 - smoothstep( 0.0, 0.085, abs( n - 0.5 ) );
		totalEmissiveRadiance += ( vec3( 1.5, 0.30, 0.03 ) * crack * ( 0.35 + n2 ) + vec3( 0.5, 0.07, 0.0 ) * smoothstep( 0.45, 0.8, n2 ) ) * hot * hot;
		// 솟는 순간 퍼지는 고리
		float r = length( vAt.xz - uRing.xy );
		float band = exp( - pow( ( r - uRing.z ) / 0.02, 2.0 ) ) * uRing.w;
		totalEmissiveRadiance += vec3( 0.75, 0.17, 0.02 ) * band;
		// 뚜껑 틈으로 새는 빛
		vec2 q = abs( vAt.xz - uHole.xy );
		float gap = max( q.x, q.y );
		totalEmissiveRadiance += vec3( 1.0, 0.33, 0.04 ) * uHole.z * exp( - abs( gap - 0.0245 ) * 240.0 );
	}`,
        );
    };
    base.customProgramCacheKey = () => 'clay-pad';
    this.pads = new THREE.InstancedMesh(pad(), base, COLS * ROWS);
    this.pads.frustumCulled = false;
    this.pads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.pads);
    const rnd = seeded(3);
    this.grain = Array.from({ length: COLS * ROWS }, () => rnd());
    for (let i = 0; i < COLS * ROWS; i++) {
      // 바둑무늬로 조금씩 밝기를 달리한다
      const k = ((i % COLS) + Math.floor(i / COLS)) % 2 ? 0.86 : 1.16;
      this.pads.setColorAt(i, new THREE.Color(Math.sqrt(k * 0.7), Math.sqrt(k * 0.7), Math.sqrt(k * 0.7)));
    }
    this.lay();
  }

  /** (x, z)에서 판이 세게 울린다 */
  thump(x: number, z: number, force: number, reach: number): void {
    for (let i = 0; i < this.y.length; i++) {
      const [dx, dz] = [cellX(i % COLS) - x, cellZ(Math.floor(i / COLS)) - z];
      const r = Math.hypot(dx, dz);
      const k = force * Math.exp(-(r * r) / (reach * reach));
      this.vy[i]! += k * (0.8 + this.grain[i]! * 0.4);
      if (r > 0.01) {
        this.tilt[i * 2]! += (dz / r) * k * 0.9;
        this.tilt[i * 2 + 1]! -= (dx / r) * k * 0.9;
      }
    }
    this.still = false;
  }

  reset(): void {
    this.y.fill(0);
    this.vy.fill(0);
    this.tilt.fill(0);
    this.uniforms.uScorch.value.fill(0);
    this.uniforms.uRing.value.w = this.uniforms.uHole.value.z = 0;
    this.open = -1;
    this.still = false;
  }

  /** 칸이 지금 얼마나 떠 있나 */
  lift(cell: number): number {
    return this.y[cell]!;
  }

  update(dt: number): void {
    if (this.still || dt <= 0) return;
    let moving = 0;
    const steps = Math.max(1, Math.ceil(dt / 0.006));
    const h = dt / steps;
    for (let i = 0; i < this.y.length; i++) {
      for (let s = 0; s < steps; s++) {
        this.vy[i]! += (-900 * this.y[i]! - 22 * this.vy[i]!) * h;
        this.y[i]! += this.vy[i]! * h;
        if (this.y[i]! < -0.0008) {
          this.y[i] = -0.0008;
          this.vy[i]! *= -0.3;
        }
      }
      const k = Math.exp(-dt * 9);
      this.tilt[i * 2]! *= k;
      this.tilt[i * 2 + 1]! *= k;
      moving += Math.abs(this.y[i]!) + Math.abs(this.vy[i]!) * 0.02 + Math.abs(this.tilt[i * 2]!) * 0.01;
    }
    this.still = moving < 1e-4 && this.open < 0;
    this.lay();
  }

  private lay(): void {
    const { o } = this;
    for (let i = 0; i < this.y.length; i++) {
      o.position.set(cellX(i % COLS), BOARD.top + this.y[i]!, cellZ(Math.floor(i / COLS)));
      o.rotation.set(this.tilt[i * 2]! * 0.5, 0, this.tilt[i * 2 + 1]! * 0.5);
      o.scale.setScalar(i === this.open ? 0.0001 : 1);
      o.updateMatrix();
      this.pads.setMatrixAt(i, o.matrix);
    }
    this.pads.instanceMatrix.needsUpdate = true;
  }
}
