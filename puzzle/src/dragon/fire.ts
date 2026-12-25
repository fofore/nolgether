// 불. 카메라를 보는 납작한 그림이 아니라 부피 있는 덩어리들: 옆에서 봐도, 두 눈으로 봐도 자리가 있다.
//   숨결 = 뭉게뭉게 부푸는 공, 칸의 불 = 너울대는 불꽃 모양, 연기 = 어두운 공, 불티 = 날아가는 알갱이.
// 덩어리마다 "눈이 지나는 두께"만큼 짙고(가장자리는 옅다), 3차원 잡음으로 갉아먹힌다.
import * as THREE from 'three';
import { Clay, dim, rgb } from './clay.ts';
import { claySkin } from './clayskin.ts';
import { BOARD, CELL, seeded } from './numbers.ts';
import type { Shared } from './skin.ts';

/** 불의 색: 0 꺼져가는 붉은빛 ~ 1 가장 뜨거운 노랑. 흰색까지는 안 간다 */
const RAMP = /* glsl */ `
	vec3 ramp( float h ) {
		vec3 c = mix( vec3( 0.050, 0.004, 0.002 ), vec3( 0.42, 0.016, 0.003 ), smoothstep( 0.0, 0.26, h ) );
		c = mix( c, vec3( 0.95, 0.085, 0.006 ), smoothstep( 0.20, 0.46, h ) );
		c = mix( c, vec3( 1.0, 0.25, 0.016 ), smoothstep( 0.44, 0.74, h ) );
		return mix( c, vec3( 1.0, 0.56, 0.115 ), smoothstep( 0.74, 1.04, h ) );
	}`;
const OVER = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.OneFactor,
  blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  premultipliedAlpha: true,
} as const;

function strip(count: number, size: number): THREE.InstancedBufferAttribute {
  return new THREE.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage);
}
function instanced(shape: THREE.BufferGeometry, attrs: Record<string, THREE.InstancedBufferAttribute>): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setIndex(shape.index);
  g.setAttribute('position', shape.getAttribute('position'));
  for (const [k, a] of Object.entries(attrs)) g.setAttribute(k, a);
  g.instanceCount = 0;
  return g;
}
function ball(detail: number): THREE.BufferGeometry {
  // 꼭짓점을 나눠 쓰는 공 (정이십면체를 잘게)
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.getAttribute('position');
  const key = new Map<string, number>();
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)];
    const k = v.map((x) => x.toFixed(3)).join();
    if (!key.has(k)) {
      key.set(k, pos.length / 3);
      pos.push(...v);
    }
    idx.push(key.get(k)!);
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  o.setIndex(idx);
  return o;
}

// ── 숨결과 연기 ──────────────────────────────────────

interface Puff {
  on: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  age: number; life: number;
  from: number; to: number;
  seed: number;
  smoke: number;
  power: number;
  far: number;
} // prettier-ignore
const PUFFS = 96;

export class Puffs {
  readonly mesh: THREE.Mesh;
  private readonly list: Puff[] = Array.from({ length: PUFFS }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, from: 0, to: 0, seed: 0, smoke: 0, power: 1, far: 0 }));
  private readonly order: Puff[] = [...this.list];
  private next = 0;
  private readonly shape: THREE.InstancedBufferGeometry;
  private readonly at = strip(PUFFS, 4);
  private readonly how = strip(PUFFS, 4);
  private readonly way = strip(PUFFS, 4);
  count = 0;

  constructor(shared: Shared) {
    this.shape = instanced(ball(3), { aPos: this.at, aHow: this.how, aWay: this.way });
    this.mesh = new THREE.Mesh(
      this.shape,
      new THREE.ShaderMaterial({
        ...OVER,
        uniforms: { uNoise: shared.uNoise, uTime: shared.uTime },
        vertexShader: `
	precision highp sampler3D;
	uniform sampler3D uNoise;
	uniform float uTime;
	attribute vec4 aPos; // 자리, 크기
	attribute vec4 aHow; // 나이 0~1, 씨앗, 연기, 세기
	attribute vec4 aWay; // 나아가는 쪽, 늘어남
	varying vec4 vHow;
	varying vec3 vP;
	varying vec3 vN;
	varying vec3 vE;
	void main() {
		vec3 p = position;
		float n = textureLod( uNoise, p * 0.20 + aHow.y + vec3( 0.0, - uTime * 0.35, 0.0 ), 0.0 ).r - 0.5;
		float r = 1.0 + n * 1.05;
		p *= r;
		p += aWay.xyz * dot( p, aWay.xyz ) * aWay.w;
		vec4 mv = modelViewMatrix * vec4( aPos.xyz + p * aPos.w, 1.0 );
		vHow = aHow;
		vP = position;
		vN = normalMatrix * normalize( position - aWay.xyz * dot( position, aWay.xyz ) * aWay.w * 0.35 );
		vE = - mv.xyz;
		gl_Position = projectionMatrix * mv;
	}`,
        fragmentShader: `
	precision highp sampler3D;
	uniform sampler3D uNoise;
	uniform float uTime;
	varying vec4 vHow;
	varying vec3 vP;
	varying vec3 vN;
	varying vec3 vE;
	${RAMP}
	void main() {
		float f = clamp( dot( normalize( vN ), normalize( vE ) ), 0.0, 1.0 );
		vec3 q = vP * 0.30 + vHow.y * vec3( 1.0, 1.7, 2.3 );
		float n = texture( uNoise, q + vec3( 0.0, - uTime * 0.55, 0.0 ) ).r;
		float m = texture( uNoise, q * 2.1 + vec3( 0.0, - uTime * 0.8, 0.0 ) ).g;
		float age = vHow.x;
		float thick = f * f * ( 3.0 - 2.0 * f );
		// 나이를 먹을수록 성긴 곳부터 사라진다
		float body = thick * 0.95 + ( n - 0.5 ) * 1.15 + ( m - 0.5 ) * 0.45;
		float a = smoothstep( 0.18 + age * 0.55, mix( 0.62, 1.25, vHow.z ) + age * 0.55, body );
		a *= smoothstep( 0.0, 0.06, age ) * ( 1.0 - smoothstep( 0.72, 1.0, age ) ) * vHow.w;
		if ( a < 0.004 ) discard;
		float heat = clamp( thick * 0.62 + ( n - 0.45 ) * 1.25 + ( m - 0.5 ) * 0.4 + 0.32 - age * 1.05, 0.0, 1.0 );
		vec3 fire = ramp( heat );
		vec3 soot = mix( vec3( 0.020, 0.020, 0.022 ), vec3( 0.10, 0.085, 0.08 ), n * thick ) + vec3( 0.50, 0.12, 0.02 ) * max( 0.0, 0.42 - age ) * n;
		vec3 c = mix( fire, soot, vHow.z );
		float cover = mix( 0.72 + 0.2 * age, 0.85, vHow.z );
		a *= mix( 0.86, 0.34, vHow.z );
		gl_FragColor = linearToOutputTexel( vec4( c, 1.0 ) );
		gl_FragColor = vec4( gl_FragColor.rgb * a, a * cover );
	}`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
  }

  blow(p: THREE.Vector3, v: THREE.Vector3, life: number, from: number, to: number, seed: number, smoke = 0, power = 1): void {
    const o = this.list[this.next]!;
    this.next = (this.next + 1) % PUFFS;
    Object.assign(o, { on: true, x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, age: 0, life, from, to, seed, smoke, power });
  }
  clear(): void {
    for (const o of this.list) o.on = false;
  }
  update(dt: number, eye: THREE.Vector3): void {
    for (const o of this.list) {
      if (!o.on) continue;
      o.age += dt / o.life;
      if (o.age >= 1) {
        o.on = false;
        continue;
      }
      const drag = Math.exp(-dt * (o.smoke ? 2.2 : 3.4));
      o.vx *= drag;
      o.vz *= drag;
      o.vy = o.vy * drag + (o.smoke ? 0.16 : 0.42) * dt;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.z += o.vz * dt;
      // 판에 부딪히면 옆으로 퍼진다
      const low = BOARD.top + 0.006;
      if (o.y < low) {
        o.y = low;
        if (o.vy < 0) {
          const hit = -o.vy;
          o.vx = o.vx * 0.55 + Math.sin(o.seed * 40) * hit * 0.2;
          o.vz = o.vz * 0.55 + Math.cos(o.seed * 40) * hit * 0.2;
          o.vy = hit * 0.12;
        }
      }
      o.far = (o.x - eye.x) ** 2 + (o.y - eye.y) ** 2 + (o.z - eye.z) ** 2;
    }
    // 먼 것부터
    this.order.sort((a, b) => b.far - a.far);
    let n = 0;
    for (const o of this.order) {
      if (!o.on) continue;
      const k = 1 - (1 - o.age) ** 2.2;
      this.at.setXYZW(n, o.x, o.y, o.z, o.from + (o.to - o.from) * k);
      this.how.setXYZW(n, o.age, o.seed, o.smoke, o.power);
      const v = Math.hypot(o.vx, o.vy, o.vz) || 1;
      this.way.setXYZW(n, o.vx / v, o.vy / v, o.vz / v, Math.min(0.9, v * 1.1));
      n++;
    }
    this.count = this.shape.instanceCount = n;
    this.mesh.visible = n > 0;
    this.at.needsUpdate = this.how.needsUpdate = this.way.needsUpdate = true;
  }
}

// ── 칸의 불꽃 ──────────────────────────────────────

const FLAMES = 48;
interface Flame {
  x: number;
  z: number;
  born: number;
  life: number;
  tall: number;
  wide: number;
  seed: number;
}

export class Flames {
  readonly mesh: THREE.Mesh;
  private readonly shape: THREE.InstancedBufferGeometry;
  private readonly at = strip(FLAMES, 4);
  private readonly how = strip(FLAMES, 4);
  private readonly list: Flame[] = [];
  count = 0;

  constructor(shared: Shared) {
    // 불꽃 하나: 통통한 밑동에서 뾰족하게
    const [N, W] = [12, 11];
    const pos: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= N; j++) {
      const t = j / N;
      const r = Math.sin(Math.PI * t ** 0.52) ** 0.8 * (1 - t) ** 0.35;
      for (let i = 0; i <= W; i++) {
        const a = (i / W) * Math.PI * 2;
        pos.push(Math.sin(a) * r, t, Math.cos(a) * r);
        if (j && i) {
          const o = j * (W + 1) + i;
          idx.push(o - W - 2, o - W - 1, o, o - W - 2, o, o - 1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    this.shape = instanced(g, { aPos: this.at, aHow: this.how });
    this.mesh = new THREE.Mesh(
      this.shape,
      new THREE.ShaderMaterial({
        ...OVER,
        uniforms: { uNoise: shared.uNoise, uTime: shared.uTime },
        vertexShader: `
	precision highp sampler3D;
	uniform sampler3D uNoise;
	uniform float uTime;
	attribute vec4 aPos; // 자리(x, z), 높이, 너비
	attribute vec4 aHow; // 세기 0~1, 씨앗, 옆으로 쏠림(x, z)
	varying vec3 vP;
	varying vec3 vN;
	varying vec3 vE;
	varying vec2 vHow;
	void main() {
		float t = position.y;
		vec3 s = aHow.y * vec3( 1.0, 2.1, 3.3 );
		vec2 w = vec2(
			textureLod( uNoise, vec3( s.x, t * 0.35 - uTime * 1.15, s.y ), 0.0 ).r,
			textureLod( uNoise, vec3( s.z, t * 0.35 - uTime * 1.05 + 0.5, s.x ), 0.0 ).r ) - 0.5;
		float lick = textureLod( uNoise, position * vec3( 0.22, 0.4, 0.22 ) + s - vec3( 0.0, uTime * 1.35, 0.0 ), 0.0 ).r - 0.5;
		vec3 p = position;
		p.xz *= 1.0 + lick * 1.1 * smoothstep( 0.0, 0.4, t );
		vec3 o = vec3( p.x * aPos.w, p.y * aPos.z * ( 1.0 + lick * 0.35 ), p.z * aPos.w );
		o.xz += ( w * 1.5 * aPos.w * 1.6 + aHow.zw * aPos.z ) * t * t;
		o += vec3( aPos.x, ${(BOARD.top - 0.004).toFixed(4)}, aPos.y );
		vec4 mv = modelViewMatrix * vec4( o, 1.0 );
		vP = vec3( position.x, t, position.z );
		vN = normalMatrix * normalize( vec3( position.x, 0.12 + 0.3 * t, position.z ) + 1e-4 );
		vE = - mv.xyz;
		vHow = aHow.xy;
		gl_Position = projectionMatrix * mv;
	}`,
        fragmentShader: `
	precision highp sampler3D;
	uniform sampler3D uNoise;
	uniform float uTime;
	varying vec3 vP;
	varying vec3 vN;
	varying vec3 vE;
	varying vec2 vHow;
	${RAMP}
	void main() {
		float f = clamp( dot( normalize( vN ), normalize( vE ) ), 0.0, 1.0 );
		vec3 q = vP * vec3( 0.26, 0.42, 0.26 ) + vHow.y * vec3( 1.0, 1.7, 2.3 ) - vec3( 0.0, uTime * 1.3, 0.0 );
		float n = texture( uNoise, q ).r;
		float m = texture( uNoise, q * 2.2 ).g;
		float t = vP.y;
		float body = f * 0.85 + ( n - 0.5 ) * 1.0 + ( m - 0.5 ) * 0.35 - t * 0.30 + 0.12;
		float a = smoothstep( 0.10, 0.52, body ) * smoothstep( 0.0, 0.10, t ) * ( 1.0 - smoothstep( 0.86, 1.0, t ) );
		a *= smoothstep( 0.0, 0.4, vHow.x );
		if ( a < 0.004 ) discard;
		float heat = clamp( body * 0.86 + 0.22 - t * 0.42 - ( 1.0 - vHow.x ) * 0.45, 0.0, 1.0 );
		vec4 c = linearToOutputTexel( vec4( ramp( heat ), 1.0 ) );
		a *= 0.88;
		gl_FragColor = vec4( c.rgb * a, a * 0.72 );
	}`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 11;
  }

  /** 칸 하나에 불을 붙인다 */
  light(x: number, z: number, t: number, seed: number, life: number): void {
    const rnd = seeded(Math.floor(seed * 1e6));
    const n = 5;
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const r = i === 0 ? 0 : CELL * (0.2 + rnd() * 0.16);
      this.list.push({ x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, born: t + i * 0.018, life: life * (i ? 0.7 + rnd() * 0.45 : 1), tall: i ? 0.05 + rnd() * 0.045 : 0.115, wide: i ? 0.0105 + rnd() * 0.006 : 0.019, seed: rnd() });
    }
    while (this.list.length > FLAMES) this.list.shift();
  }
  clear(): void {
    this.list.length = 0;
  }
  update(t: number, windX: number, windZ: number): void {
    let n = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i]!;
      const k = (t - f.born) / f.life;
      if (k >= 1) {
        this.list.splice(i, 1);
        continue;
      }
      if (k <= 0) continue;
      const grow = Math.min(1, k / 0.16);
      const fall = k < 0.3 ? 1 : 1 - ((k - 0.3) / 0.7) ** 1.4;
      const power = Math.min(grow, fall);
      this.at.setXYZW(n, f.x, f.z, f.tall * (0.35 + 0.65 * grow) * (0.25 + 0.75 * fall), f.wide * (0.6 + 0.4 * fall));
      this.how.setXYZW(n, power, f.seed, windX, windZ);
      n++;
    }
    this.count = this.shape.instanceCount = n;
    this.mesh.visible = n > 0;
    this.at.needsUpdate = this.how.needsUpdate = true;
  }
}

// ── 불티 ──────────────────────────────────────

const EMBERS = 420;

export class Embers {
  readonly mesh: THREE.Mesh;
  private readonly shape: THREE.InstancedBufferGeometry;
  private readonly at = strip(EMBERS, 4);
  private readonly way = strip(EMBERS, 4);
  private readonly p = new Float32Array(EMBERS * 3);
  private readonly v = new Float32Array(EMBERS * 3);
  /** 나이, 수명, 크기, 씨앗 */
  private readonly k = new Float32Array(EMBERS * 4);
  private next = 0;
  count = 0;

  constructor(shared: Shared) {
    const g = ball(0);
    this.shape = instanced(g, { aPos: this.at, aWay: this.way });
    this.mesh = new THREE.Mesh(
      this.shape,
      new THREE.ShaderMaterial({
        ...OVER,
        uniforms: { uTime: shared.uTime },
        vertexShader: `
	attribute vec4 aPos; // 자리, 크기
	attribute vec4 aWay; // 빠르기, 나이
	varying float vAge;
	varying vec3 vN;
	varying vec3 vE;
	void main() {
		float s = length( aWay.xyz );
		vec3 d = aWay.xyz / max( s, 1e-4 );
		vec3 p = position + d * dot( position, d ) * min( 3.5, s * 7.0 );
		vAge = aWay.w;
		vec4 mv = modelViewMatrix * vec4( aPos.xyz + p * aPos.w, 1.0 );
		vN = normalMatrix * ( position - d * dot( position, d ) * min( 0.8, s * 3.0 ) );
		vE = - mv.xyz;
		gl_Position = projectionMatrix * mv;
	}`,
        fragmentShader: `
	varying float vAge;
	varying vec3 vN;
	varying vec3 vE;
	${RAMP}
	void main() {
		float f = clamp( dot( normalize( vN ), normalize( vE ) ), 0.0, 1.0 );
		float a = ( 1.0 - smoothstep( 0.55, 1.0, vAge ) ) * smoothstep( 0.1, 0.75, f );
		vec4 c = linearToOutputTexel( vec4( ramp( 0.72 + f * 0.4 - vAge * 0.85 ), 1.0 ) );
		gl_FragColor = vec4( c.rgb * a, a * 0.6 );
	}`,
      }),
    );
    this.k.fill(9);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 13;
  }
  throw(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, seed: number): void {
    const i = this.next;
    this.next = (i + 1) % EMBERS;
    this.p.set([x, y, z], i * 3);
    this.v.set([vx, vy, vz], i * 3);
    this.k.set([0, life, size, seed], i * 4);
  }
  clear(): void {
    this.k.fill(9);
  }
  update(dt: number, t: number): void {
    const { p, v, k } = this;
    let n = 0;
    for (let i = 0; i < EMBERS; i++) {
      const o = i * 4;
      if (k[o]! >= k[o + 1]!) continue;
      k[o]! += dt;
      if (k[o]! >= k[o + 1]!) continue;
      const j = i * 3;
      const drag = Math.exp(-dt * 2.6);
      const s = k[o + 3]! * 60;
      v[j] = v[j]! * drag + Math.sin(t * 9 + s) * 0.55 * dt;
      v[j + 1] = v[j + 1]! * drag + 0.12 * dt;
      v[j + 2] = v[j + 2]! * drag + Math.cos(t * 8 + s * 1.7) * 0.55 * dt;
      for (let c = 0; c < 3; c++) p[j + c]! += v[j + c]! * dt;
      if (p[j + 1]! < BOARD.top + 0.002) {
        p[j + 1] = BOARD.top + 0.002;
        v[j + 1] = Math.abs(v[j + 1]!) * 0.4;
      }
      const age = k[o]! / k[o + 1]!;
      this.at.setXYZW(n, p[j]!, p[j + 1]!, p[j + 2]!, k[o + 2]! * (1 - age * 0.65));
      this.way.setXYZW(n, v[j]!, v[j + 1]!, v[j + 2]!, age);
      n++;
    }
    this.count = this.shape.instanceCount = n;
    this.mesh.visible = n > 0;
    this.at.needsUpdate = this.way.needsUpdate = true;
  }
}

// ── 튀어 오르는 돌 조각 ──────────────────────────────────────

const CHIPS = 30;

export class Chips {
  readonly mesh: THREE.InstancedMesh;
  private readonly s = Array.from({ length: CHIPS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), w: new THREE.Vector3(), size: 0, t: 9 }));
  private readonly o = new THREE.Object3D();

  constructor(shared: Shared) {
    const m = new Clay();
    const [a, b] = [rgb(0x7d8c91), rgb(0x3d4a4e)];
    const pts = [[0, 1, 0], [0.9, 0.1, 0.3], [-0.2, 0, 0.95], [-0.95, 0.2, -0.2], [0.25, -0.1, -0.9], [0.1, -0.8, 0.1]] as const;
    for (const [i, j, k] of [[0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 1, 4], [5, 1, 2], [5, 2, 3], [5, 3, 4], [5, 4, 1]] as const) {
      const t = m.triangles;
      const c = dim(i === 0 ? a : b, 0.8 + (j % 3) * 0.2);
      m.tri(m.add(pts[i]!, c, 0.5), m.add(pts[j]!, c, 0.5), m.add(pts[k]!, c, 0.5));
      m.shade(t);
    }
    this.mesh = new THREE.InstancedMesh(m.build(), claySkin(shared, false), CHIPS);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.visible = false;
  }
  burst(x: number, z: number, rnd: () => number): void {
    for (const c of this.s) {
      const a = rnd() * Math.PI * 2;
      const out = 0.1 + rnd() * 0.42;
      c.p.set(x + Math.cos(a) * 0.016, BOARD.top + 0.004, z + Math.sin(a) * 0.016);
      c.v.set(Math.cos(a) * out, 0.75 + rnd() * 0.95, Math.sin(a) * out);
      c.r.set(rnd() * 6, rnd() * 6, rnd() * 6);
      c.w.set((rnd() - 0.5) * 34, (rnd() - 0.5) * 34, (rnd() - 0.5) * 34);
      c.size = 0.0018 + rnd() ** 2 * 0.0045;
      c.t = 0;
    }
  }
  clear(): void {
    for (const c of this.s) c.t = 9;
    this.mesh.visible = false;
  }
  update(dt: number): void {
    let any = false;
    this.s.forEach((c, i) => {
      c.t += dt;
      const live = c.t < 1.15;
      any ||= live;
      if (live) {
        c.v.y -= 4.6 * dt; // 작은 물건이라 천천히 떨어져 보이게
        c.p.addScaledVector(c.v, dt);
        c.r.addScaledVector(c.w, dt);
        if (c.p.y < BOARD.top + c.size && c.v.y < 0) {
          c.p.y = BOARD.top + c.size;
          c.v.set(c.v.x * 0.5, -c.v.y * 0.35, c.v.z * 0.5);
          c.w.multiplyScalar(0.5);
        }
      }
      this.o.position.copy(c.p);
      this.o.rotation.set(c.r.x, c.r.y, c.r.z);
      this.o.scale.setScalar(live ? c.size * (1 - Math.max(0, (c.t - 0.75) / 0.4)) : 0);
      this.o.updateMatrix();
      this.mesh.setMatrixAt(i, this.o.matrix);
    });
    this.mesh.visible = any;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ── 은은한 빛무리와 솟는 빛기둥 ──────────────────────────────────────

/** 가장자리가 없는 빛. 모양은 위의 덩어리들이 맡고, 이것은 둘레의 공기만 물들인다 */
export class Glow {
  readonly group = new THREE.Group();
  private readonly spots: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  private readonly shaft: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;

  constructor(shared: Shared, count: number) {
    const add = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, premultipliedAlpha: true } as const;
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.ShaderMaterial({
          ...add,
          uniforms: { uColor: { value: new THREE.Color() }, uSize: { value: 0.1 } },
          vertexShader: `
	uniform float uSize;
	varying vec2 vP;
	void main() {
		vP = position.xy;
		vec4 c = modelViewMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
		c.xy += position.xy * uSize;
		gl_Position = projectionMatrix * c;
	}`,
          fragmentShader: `
	uniform vec3 uColor;
	varying vec2 vP;
	void main() {
		float r = length( vP );
		float a = exp( - r * r * 5.0 ) - 0.0067;
		if ( a <= 0.0 ) discard;
		gl_FragColor = vec4( uColor * a, uColor.r * a * 0.6 );
	}`,
        }),
      );
      m.frustumCulled = false;
      m.renderOrder = 9;
      m.visible = false;
      this.spots.push(m);
      this.group.add(m);
    }
    const g = new THREE.CylinderGeometry(1, 0.52, 1, 28, 6, true).translate(0, 0.5, 0);
    this.shaft = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        ...add,
        side: THREE.DoubleSide,
        uniforms: { uPower: { value: 0 }, uNoise: shared.uNoise, uTime: shared.uTime },
        vertexShader: `
	varying vec3 vP;
	varying vec3 vN;
	varying vec3 vE;
	void main() {
		vP = position;
		vec4 mv = modelViewMatrix * vec4( position, 1.0 );
		vN = normalMatrix * vec3( position.x, 0.0, position.z );
		vE = - mv.xyz;
		gl_Position = projectionMatrix * mv;
	}`,
        fragmentShader: `
	precision highp sampler3D;
	uniform sampler3D uNoise;
	uniform float uPower;
	uniform float uTime;
	varying vec3 vP;
	varying vec3 vN;
	varying vec3 vE;
	void main() {
		float f = abs( dot( normalize( vN ), normalize( vE ) ) );
		float a = atan( vP.x, vP.z );
		float n = texture( uNoise, vec3( cos( a ) * 0.55, vP.y * 0.12 - uTime * 0.5, sin( a ) * 0.55 ) ).r;
		float k = f * f * pow( 1.0 - vP.y, 1.7 ) * ( 0.25 + 1.1 * smoothstep( 0.35, 0.75, n ) ) * uPower;
		gl_FragColor = vec4( vec3( 1.0, 0.60, 0.20 ) * k * 0.5, k * 0.3 );
	}`,
      }),
    );
    this.shaft.frustumCulled = false;
    this.shaft.renderOrder = 10;
    this.shaft.visible = false;
    this.group.add(this.shaft);
  }
  spot(i: number, p: THREE.Vector3, size: number, r: number, g: number, b: number): void {
    const m = this.spots[i]!;
    m.visible = r + g + b > 0.004;
    m.position.copy(p);
    m.material.uniforms['uSize']!.value = size;
    (m.material.uniforms['uColor']!.value as THREE.Color).setRGB(r, g, b);
  }
  pillar(x: number, z: number, wide: number, tall: number, power: number): void {
    this.shaft.visible = power > 0.01;
    this.shaft.position.set(x, BOARD.top - 0.002, z);
    this.shaft.scale.set(wide, tall, wide);
    this.shaft.material.uniforms['uPower']!.value = power;
  }
}
