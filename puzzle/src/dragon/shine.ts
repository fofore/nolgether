// 빛. 카메라를 보는 납작한 그림이 아니라 부피 있는 덩어리들: 옆에서 봐도, 두 눈으로 봐도 자리가 있다.
//   빛구름 = 부드럽게 부푸는 공, 빛기둥 = 칸에서 솟는 원통, 빛띠 = 지나간 자리를 잇는 리본, 반짝이 = 날아가는 알갱이.
// 불처럼 보이지 않게: 붉은색과 연기가 없고, 가장자리가 갉아먹히지 않고 부드럽게 옅어진다.
import * as THREE from 'three';
import { Clay, dim, rgb } from './clay.ts';
import { claySkin } from './clayskin.ts';
import { BOARD, CELL, seeded } from './numbers.ts';
import type { Shared } from './skin.ts';

/** 빛의 색: 0 엷어지는 호박빛 ~ 1 가장 밝은 크림빛. 새하얗게는 안 간다 */
const RAMP = /* glsl */ `
	vec3 ramp( float h ) {
		vec3 c = mix( vec3( 0.34, 0.210, 0.045 ), vec3( 0.84, 0.520, 0.100 ), smoothstep( 0.0, 0.34, h ) );
		c = mix( c, vec3( 1.0, 0.690, 0.200 ), smoothstep( 0.30, 0.66, h ) );
		return mix( c, vec3( 1.0, 0.820, 0.390 ), smoothstep( 0.66, 1.04, h ) );
	}
	// 다른 빛깔의 빛 (게임의 백호·불사조·구미호): 어두운 제 빛깔 → 제 빛깔 → 하얗게 물든 제 빛깔. 음수면 용의 금빛
	vec3 rampOf( float h, vec3 hue ) {
		if ( hue.r < 0.0 ) return ramp( h );
		vec3 c = mix( hue * 0.42, hue, smoothstep( 0.0, 0.5, h ) );
		return mix( c, mix( hue, vec3( 1.0, 0.97, 0.93 ), 0.5 ), smoothstep( 0.55, 1.04, h ) );
	}`;
export type Hue = readonly [number, number, number];
/** 용의 금빛 (ramp를 그대로 쓰라는 표시) */
export const AMBER: Hue = [-1, 0, 0];
export const OVER = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.OneFactor,
  blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  premultipliedAlpha: true,
} as const;

export function strip(count: number, size: number): THREE.InstancedBufferAttribute {
  return new THREE.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage);
}
export function instanced(shape: THREE.BufferGeometry, attrs: Record<string, THREE.InstancedBufferAttribute>): THREE.InstancedBufferGeometry {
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

// ── 빛구름 ──────────────────────────────────────

interface Puff {
  on: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  age: number; life: number;
  from: number; to: number;
  seed: number;
  power: number;
  far: number;
  hue: Hue;
} // prettier-ignore

export class Puffs {
  readonly mesh: THREE.Mesh;
  private readonly list: Puff[];
  private readonly order: Puff[];
  private next = 0;
  private readonly shape: THREE.InstancedBufferGeometry;
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly how: THREE.InstancedBufferAttribute;
  private readonly way: THREE.InstancedBufferAttribute;
  private readonly hue: THREE.InstancedBufferAttribute;
  count = 0;

  constructor(shared: Shared, most = 96, detail = 3) {
    this.list = Array.from({ length: most }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, from: 0, to: 0, seed: 0, power: 1, far: 0, hue: AMBER }));
    this.order = [...this.list];
    this.at = strip(most, 4);
    this.how = strip(most, 4);
    this.way = strip(most, 4);
    this.hue = strip(most, 3);
    this.shape = instanced(ball(detail), { aPos: this.at, aHow: this.how, aWay: this.way, aHue: this.hue });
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
	attribute vec4 aHow; // 나이 0~1, 씨앗, -, 세기
	attribute vec4 aWay; // 나아가는 쪽, 늘어남
	attribute vec3 aHue;
	varying vec3 vHue;
	varying vec4 vHow;
	varying vec3 vP;
	varying vec3 vN;
	varying vec3 vE;
	void main() {
		vec3 p = position;
		float n = textureLod( uNoise, p * 0.20 + aHow.y + vec3( 0.0, - uTime * 0.35, 0.0 ), 0.0 ).r - 0.5;
		float r = 1.0 + n * 0.3;
		p *= r;
		p += aWay.xyz * dot( p, aWay.xyz ) * aWay.w;
		vec4 mv = modelViewMatrix * vec4( aPos.xyz + p * aPos.w, 1.0 );
		vHow = aHow;
		vHue = aHue;
		vP = position;
		vN = normalMatrix * normalize( position - aWay.xyz * dot( position, aWay.xyz ) * aWay.w * 0.35 );
		vE = - mv.xyz;
		gl_Position = projectionMatrix * mv;
	}`,
        fragmentShader: `
	precision highp sampler3D;
	uniform sampler3D uNoise;
	uniform float uTime;
	varying vec3 vHue;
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
		// 덩어리가 아니라 빛나는 안개: 가운데가 진하고 둘레는 티 없이 스러진다. 여럿이 겹쳐야 비로소 환해진다
		float a = thick * thick * ( 0.72 + 0.7 * ( n - 0.35 ) );
		a *= smoothstep( 0.0, 0.16, age ) * ( 1.0 - smoothstep( 0.3, 1.0, age ) ) * vHow.w;
		if ( a < 0.003 ) discard;
		float heat = clamp( thick * 0.62 + ( m - 0.5 ) * 0.4 + 0.12 - age * 0.2, 0.0, 1.0 );
		heat = 0.36 + 0.6 * heat;
		gl_FragColor = linearToOutputTexel( vec4( rampOf( heat, vHue ), 1.0 ) );
		gl_FragColor = vec4( gl_FragColor.rgb * a * 0.43, a * 0.22 );
	}`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
  }

  blow(p: THREE.Vector3, v: THREE.Vector3, life: number, from: number, to: number, seed: number, power = 1, hue: Hue = AMBER): void {
    const o = this.list[this.next]!;
    this.next = (this.next + 1) % this.list.length;
    Object.assign(o, { on: true, x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, age: 0, life, from, to, seed, power, hue });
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
      const drag = Math.exp(-dt * 3);
      o.vx *= drag;
      o.vz *= drag;
      o.vy = o.vy * drag + 0.2 * dt;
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
      this.how.setXYZW(n, o.age, o.seed, 0, o.power);
      this.hue.setXYZ(n, o.hue[0], o.hue[1], o.hue[2]);
      const v = Math.hypot(o.vx, o.vy, o.vz) || 1;
      this.way.setXYZW(n, o.vx / v, o.vy / v, o.vz / v, Math.min(0.9, v * 1.1));
      n++;
    }
    this.count = this.shape.instanceCount = n;
    this.mesh.visible = n > 0;
    this.at.needsUpdate = this.how.needsUpdate = this.way.needsUpdate = this.hue.needsUpdate = true;
  }
}

// ── 칸에서 솟는 빛기둥 ──────────────────────────────────────

interface Ray {
  hue: Hue;
  x: number;
  z: number;
  born: number;
  life: number;
  tall: number;
  wide: number;
  seed: number;
}
const SHAFT_VERT = (head: string, place: string, pass: string): string => `
	${head}
	varying vec3 vP;
	varying vec3 vN;
	varying vec3 vE;
	void main() {
		vP = position;
		${pass}
		vec4 mv = modelViewMatrix * vec4( ${place}, 1.0 );
		vN = normalMatrix * vec3( position.x, 0.0, position.z );
		vE = - mv.xyz;
		gl_Position = projectionMatrix * mv;
	}`;
const SHAFT = (): THREE.CylinderGeometry => new THREE.CylinderGeometry(1, 0.62, 1, 20, 1, true).translate(0, 0.5, 0);

export class Rays {
  readonly mesh: THREE.Mesh;
  private readonly shape: THREE.InstancedBufferGeometry;
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly how: THREE.InstancedBufferAttribute;
  private readonly hue: THREE.InstancedBufferAttribute;
  private readonly list: Ray[] = [];
  private readonly most: number;
  count = 0;

  constructor(shared: Shared, most = 44) {
    this.most = most;
    this.at = strip(most, 4);
    this.how = strip(most, 4);
    this.hue = strip(most, 3);
    this.shape = instanced(SHAFT(), { aPos: this.at, aHow: this.how, aHue: this.hue });
    this.mesh = new THREE.Mesh(
      this.shape,
      new THREE.ShaderMaterial({
        ...OVER,
        side: THREE.DoubleSide,
        uniforms: { uNoise: shared.uNoise, uTime: shared.uTime },
        vertexShader: SHAFT_VERT(
          `attribute vec4 aPos; // 자리(x, z), 높이, 너비
	attribute vec4 aHow; // 세기, 씨앗
	attribute vec3 aHue;
	varying vec3 vHue;
	varying vec2 vHow;`,
          `vec3( aPos.x + position.x * aPos.w, ${(BOARD.top - 0.001).toFixed(4)} + position.y * aPos.z, aPos.y + position.z * aPos.w )`,
          'vHow = aHow.xy; vHue = aHue;',
        ),
        fragmentShader: `
	precision highp sampler3D;
	uniform sampler3D uNoise;
	uniform float uTime;
	varying vec3 vP;
	varying vec3 vN;
	varying vec3 vE;
	varying vec2 vHow;
	varying vec3 vHue;
	${RAMP}
	void main() {
		float f = abs( dot( normalize( vN ), normalize( vE ) ) );
		vec2 a = normalize( vP.xz );
		float n = texture( uNoise, vec3( a.x * 0.5 + vHow.y, vP.y * 0.10 - uTime * 0.4, a.y * 0.5 + vHow.y * 3.0 ) ).r;
		float k = f * f * pow( max( 0.0, 1.0 - vP.y ), 1.5 ) * ( 0.45 + 0.9 * smoothstep( 0.35, 0.7, n ) ) * vHow.x;
		vec4 c = linearToOutputTexel( vec4( rampOf( 0.45 + ( 1.0 - vP.y ) * 0.5 * f, vHue ), 1.0 ) );
		k = min( k, 0.85 );
		gl_FragColor = vec4( c.rgb * k, k * 0.5 );
	}`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 11;
  }

  /** 칸 하나에서 빛이 솟는다 */
  rise(x: number, z: number, t: number, seed: number, life: number, hue: Hue = AMBER, many = 4): void {
    const rnd = seeded(Math.floor(seed * 1e6));
    for (let i = 0; i < many; i++) {
      const a = rnd() * Math.PI * 2;
      const r = i === 0 ? 0 : CELL * (0.14 + rnd() * 0.2);
      this.list.push({ x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, born: t + i * 0.03, life: life * (i ? 0.7 + rnd() * 0.5 : 1), tall: i ? 0.1 + rnd() * 0.12 : 0.19, wide: i ? 0.003 + rnd() * 0.004 : 0.02, seed: rnd(), hue });
    }
    while (this.list.length > this.most) this.list.shift();
  }
  /** 굵은 빛기둥 하나 */
  beam(x: number, z: number, t: number, life: number, tall: number, wide: number, hue: Hue = AMBER): void {
    this.list.push({ x, z, born: t, life, tall, wide, seed: (x * 91 + z * 57 + t) % 1, hue });
    while (this.list.length > this.most) this.list.shift();
  }
  clear(): void {
    this.list.length = 0;
  }
  update(t: number): void {
    let n = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i]!;
      const k = (t - f.born) / f.life;
      if (k >= 1) {
        this.list.splice(i, 1);
        continue;
      }
      if (k <= 0) continue;
      const grow = 1 - (1 - Math.min(1, k / 0.3)) ** 3;
      this.at.setXYZW(n, f.x, f.z, f.tall * grow * (1 + k * 0.4), f.wide * (0.7 + 0.5 * k));
      this.how.setXYZW(n, grow * (1 - k) ** 1.3, f.seed, 0, 0);
      this.hue.setXYZ(n, f.hue[0], f.hue[1], f.hue[2]);
      n++;
    }
    this.count = this.shape.instanceCount = n;
    this.mesh.visible = n > 0;
    this.at.needsUpdate = this.how.needsUpdate = this.hue.needsUpdate = true;
  }
}

// ── 빛띠: 날아간 자리를 잇는 리본 ──────────────────────────────────────

/** 적어 두는 자취(1/60초마다), 그리는 마디. 점 사이마다 둥근 가운데 점을 넣어 모나지 않게 */
const LONG = 30;
const DRAW = LONG * 2 - 1;
const pace = new THREE.Vector3();

/** 언제나 보는 쪽으로 너비를 펴는 띠. 자리는 진짜 3차원이라 두 눈으로 봐도 용을 감고 돈다 */
export class Trails {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly count: number;
  private readonly past: Float32Array;
  private readonly pos: THREE.BufferAttribute;
  private readonly way: THREE.BufferAttribute;
  private readonly hue: THREE.BufferAttribute;
  /** 띠마다: 켜졌나, 너비, 세기, 다음 점까지 남은 시간 */
  private readonly live: { on: boolean; wide: number; power: number; wait: number; fresh: boolean; hue: readonly [number, number, number]; at: THREE.Vector3; go: THREE.Vector3 }[];

  constructor(shared: Shared, count: number) {
    this.count = count;
    this.live = Array.from({ length: count }, () => ({ on: false, wide: 0, power: 0, wait: 0, fresh: true, hue: GOLD, at: new THREE.Vector3(), go: new THREE.Vector3() }));
    this.past = new Float32Array(count * LONG * 3);
    const n = count * DRAW * 2;
    const g = new THREE.BufferGeometry();
    const make = (size: number): THREE.BufferAttribute => new THREE.BufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', (this.pos = make(3)));
    g.setAttribute('aWay', (this.way = make(4)));
    g.setAttribute('aHue', (this.hue = make(4)));
    const side = new Float32Array(n * 2);
    const idx: number[] = [];
    for (let c = 0; c < count; c++)
      for (let i = 0; i < DRAW; i++) {
        const o = (c * DRAW + i) * 2;
        side.set([-1, i / (DRAW - 1), 1, i / (DRAW - 1)], o * 2);
        if (i) idx.push(o - 2, o - 1, o, o, o - 1, o + 1);
      }
    g.setAttribute('aSide', new THREE.BufferAttribute(side, 2));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        ...OVER,
        side: THREE.DoubleSide,
        uniforms: { uNoise: shared.uNoise, uTime: shared.uTime },
        vertexShader: `
	attribute vec4 aWay; // 나아가는 쪽, 너비
	attribute vec4 aHue; // 빛깔, 세기
	attribute vec2 aSide;
	varying vec2 vSide;
	varying vec4 vHue;
	void main() {
		vec4 mv = modelViewMatrix * vec4( position, 1.0 );
		vec3 w = mat3( modelViewMatrix ) * aWay.xyz;
		vec3 s = cross( w, normalize( mv.xyz ) );
		float l = length( s );
		s *= smoothstep( 0.05, 0.45, l ) / max( l, 1e-5 ); // 보는 쪽으로 곧장 오는 마디는 가늘게
		float t = aSide.y;
		mv.xyz += s * aSide.x * aWay.w * length( modelViewMatrix[ 0 ].xyz ) * smoothstep( 0.0, 0.16, t ) * ( 1.0 - t );
		vSide = aSide;
		vHue = aHue;
		gl_Position = projectionMatrix * mv;
	}`,
        fragmentShader: `
	precision highp sampler3D;
	uniform sampler3D uNoise;
	uniform float uTime;
	varying vec2 vSide;
	varying vec4 vHue;
	void main() {
		float u = vSide.x;
		float t = clamp( vSide.y, 0.0, 1.0 );
		float f = max( 0.0, 1.0 - u * u );
		float n = texture( uNoise, vec3( u * 0.22, t * 1.1 + uTime * 0.6, vHue.r ) ).r;
		float a = f * f * pow( 1.0 - t, 0.7 ) * ( 0.6 + 0.7 * smoothstep( 0.32, 0.68, n ) );
		a = min( a, 0.85 ) * vHue.a;
		// 가운데는 크림빛 심, 둘레는 제 빛깔
		vec3 c = mix( vHue.rgb, mix( vec3( 1.0, 0.86, 0.50 ), vHue.rgb * 0.35 + 0.65, smoothstep( 0.5, 0.9, vHue.b ) ), smoothstep( 0.66, 1.0, f ) * max( 0.0, 0.7 - 1.9 * t ) );
		c = linearToOutputTexel( vec4( c, 1.0 ) ).rgb;
		gl_FragColor = vec4( c * a * 1.15, a * 0.4 );
	}`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
    this.mesh.visible = false;
  }

  /** 다 스러져 다시 쓸 수 있나 */
  idle(i: number): boolean {
    return !this.live[i]!.on && this.live[i]!.power <= 0;
  }
  clear(): void {
    for (const l of this.live) Object.assign(l, { on: false, power: 0, fresh: true });
    this.mesh.visible = false;
  }
  /** 띠의 앞머리를 옮긴다. 그 뒤로 1/60초마다 자취가 남는다 */
  lead(i: number, p: THREE.Vector3, wide: number, c: readonly [number, number, number], dt: number, power = 1): void {
    const l = this.live[i]!;
    if (l.fresh) {
      for (let k = 0; k < LONG; k++) p.toArray(this.past, (i * LONG + k) * 3);
      l.go.set(0, 0, 0);
      l.at.copy(p);
      l.hue = c;
      l.wait = 0;
      l.fresh = false;
    }
    if (dt > 0) l.go.lerp(pace.subVectors(p, l.at).divideScalar(dt), 0.35);
    l.at.copy(p);
    l.on = true;
    l.wide = wide;
    l.power = power;
    this.push(i, dt, p);
  }
  /** 앞머리를 그 자리에 세운다: 놓아주어도 지나치지 않는다 */
  halt(i: number): void {
    this.live[i]!.go.set(0, 0, 0);
  }
  private push(i: number, dt: number, p: THREE.Vector3): void {
    const l = this.live[i]!;
    const o = i * LONG * 3;
    l.wait += dt;
    while (l.wait >= 1 / 60) {
      l.wait -= 1 / 60;
      this.past.copyWithin(o + 3, o, o + (LONG - 1) * 3);
    }
    p.toArray(this.past, o);
  }
  update(dt: number): void {
    const a = this.pos.array as Float32Array;
    const w = this.way.array as Float32Array;
    const h = this.hue.array as Float32Array;
    let any = false;
    for (let i = 0; i < this.count; i++) {
      const l = this.live[i]!;
      if (!l.on && l.power > 0) {
        // 놓아주면 가던 쪽으로 흘러 오르며 스러진다
        l.go.multiplyScalar(Math.exp(-dt * 3));
        l.go.y += 0.5 * dt;
        this.push(i, dt, l.at.addScaledVector(l.go, dt));
        l.power = Math.max(0, l.power - dt / 0.38);
        if (l.power === 0) l.fresh = true;
      }
      l.on = false;
      if (l.power > 0) any = true;
      if (l.power <= 0) {
        // 꺼진 띠는 한 점으로 모아 둔다
        for (let k = 0; k < DRAW * 2; k++) h[(i * DRAW * 2 + k) * 4 + 3] = 0;
        continue;
      }
      // 장면마다 천 번 넘게 도는 곳이라 배열을 새로 만들지 않는다
      const q = this.past;
      const base = i * LONG * 3;
      const top = base + (LONG - 1) * 3;
      const [r, g, b] = l.hue;
      const thin = Math.sqrt(l.power);
      for (let k = 0; k < DRAW; k++) {
        const p1 = base + (k >> 1) * 3;
        const p0 = Math.max(base, p1 - 3);
        const p2 = Math.min(top, p1 + 3);
        const o = (i * DRAW + k) * 6;
        const e = (i * DRAW + k) * 8;
        const mid = (k & 1) === 1;
        const from = mid ? p1 : p0;
        const x = q[from]! - q[p2]!;
        const y = q[from + 1]! - q[p2 + 1]!;
        const z = q[from + 2]! - q[p2 + 2]!;
        if (mid) {
          const p3 = Math.min(top, p1 + 6);
          for (let c = 0; c < 3; c++) a[o + c] = a[o + 3 + c] = (9 * (q[p1 + c]! + q[p2 + c]!) - q[p0 + c]! - q[p3 + c]!) / 16;
        } else for (let c = 0; c < 3; c++) a[o + c] = a[o + 3 + c] = q[p1 + c]!;
        const n = Math.sqrt(x * x + y * y + z * z) || 1;
        w[e] = w[e + 4] = x / n;
        w[e + 1] = w[e + 5] = y / n;
        w[e + 2] = w[e + 6] = z / n;
        w[e + 3] = w[e + 7] = Math.min(l.wide, n * (mid ? 1.6 : 0.8)) * thin;
        h[e] = h[e + 4] = r;
        h[e + 1] = h[e + 5] = g;
        h[e + 2] = h[e + 6] = b;
        h[e + 3] = h[e + 7] = l.power;
      }
    }
    this.mesh.visible = any;
    this.pos.needsUpdate = this.way.needsUpdate = this.hue.needsUpdate = true;
  }
}

// ── 반짝이 ──────────────────────────────────────

/** 금빛 */
export const GOLD = [1, 0.5, 0.07] as const;

export class Motes {
  readonly mesh: THREE.Mesh;
  private readonly shape: THREE.InstancedBufferGeometry;
  private readonly most: number;
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly way: THREE.InstancedBufferAttribute;
  private readonly hue: THREE.InstancedBufferAttribute;
  private readonly c: Float32Array;
  private readonly p: Float32Array;
  private readonly v: Float32Array;
  /** 나이, 수명, 크기, 씨앗 */
  private readonly k: Float32Array;
  private next = 0;
  count = 0;

  constructor(shared: Shared, most = 620) {
    this.most = most;
    this.at = strip(most, 4);
    this.way = strip(most, 4);
    this.hue = strip(most, 3);
    this.c = new Float32Array(most * 3);
    this.p = new Float32Array(most * 3);
    this.v = new Float32Array(most * 3);
    this.k = new Float32Array(most * 4);
    const g = ball(0);
    this.shape = instanced(g, { aPos: this.at, aWay: this.way, aHue: this.hue });
    this.mesh = new THREE.Mesh(
      this.shape,
      new THREE.ShaderMaterial({
        ...OVER,
        uniforms: { uTime: shared.uTime },
        vertexShader: `
	attribute vec4 aPos; // 자리, 크기
	attribute vec4 aWay; // 빠르기, 나이
	attribute vec3 aHue;
	varying float vAge;
	varying vec3 vHue;
	varying vec3 vN;
	varying vec3 vE;
	void main() {
		float s = length( aWay.xyz );
		vec3 d = aWay.xyz / max( s, 1e-4 );
		vec3 p = position + d * dot( position, d ) * min( 1.8, s * 4.0 );
		vHue = aHue;
		vAge = aWay.w;
		vec4 mv = modelViewMatrix * vec4( aPos.xyz + p * aPos.w, 1.0 );
		vN = normalMatrix * ( position - d * dot( position, d ) * min( 0.8, s * 3.0 ) );
		vE = - mv.xyz;
		gl_Position = projectionMatrix * mv;
	}`,
        fragmentShader: `
	varying float vAge;
	varying vec3 vHue;
	varying vec3 vN;
	varying vec3 vE;
	void main() {
		float f = clamp( dot( normalize( vN ), normalize( vE ) ), 0.0, 1.0 );
		float a = ( 1.0 - smoothstep( 0.5, 1.0, vAge ) ) * smoothstep( 0.05, 0.85, f );
		vec3 c = mix( vHue, mix( vec3( 1.0, 0.88, 0.56 ), vHue * 0.35 + 0.65, smoothstep( 0.5, 0.9, vHue.b ) ), smoothstep( 0.55, 1.0, f ) * 0.8 );
		c = linearToOutputTexel( vec4( c, 1.0 ) ).rgb;
		gl_FragColor = vec4( c * a, a * 0.5 );
	}`,
      }),
    );
    this.k.fill(9);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 13;
  }
  throw(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, seed: number, hue: readonly [number, number, number] = GOLD): void {
    const i = this.next;
    this.next = (i + 1) % this.most;
    const { c, p, v, k } = this;
    const [j, o] = [i * 3, i * 4];
    c[j] = hue[0];
    c[j + 1] = hue[1];
    c[j + 2] = hue[2];
    p[j] = x;
    p[j + 1] = y;
    p[j + 2] = z;
    v[j] = vx;
    v[j + 1] = vy;
    v[j + 2] = vz;
    k[o] = 0;
    k[o + 1] = life;
    k[o + 2] = size;
    k[o + 3] = seed;
  }
  clear(): void {
    this.k.fill(9);
  }
  update(dt: number, t: number): void {
    const { p, v, k } = this;
    let n = 0;
    for (let i = 0; i < this.most; i++) {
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
      this.at.setXYZW(n, p[j]!, p[j + 1]!, p[j + 2]!, k[o + 2]! * (1 - age * 0.5) * (0.72 + 0.42 * Math.sin(t * 21 + s * 3)));
      this.hue.setXYZ(n, this.c[j]!, this.c[j + 1]!, this.c[j + 2]!);
      this.way.setXYZW(n, v[j]!, v[j + 1]!, v[j + 2]!, age);
      n++;
    }
    this.count = this.shape.instanceCount = n;
    this.mesh.visible = n > 0;
    this.at.needsUpdate = this.way.needsUpdate = this.hue.needsUpdate = true;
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
      // 앞줄 동물의 얼굴 앞을 지나지 않게, 사람 쪽으로는 거의 안 튄다
      const side = Math.sin(a);
      c.v.set(Math.cos(a) * out, 1.05 + rnd() * 0.75, side * out * (side > 0 ? 0.15 : 1));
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
      const live = c.t < 0.46;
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
      this.o.scale.setScalar(live ? c.size * (1 - Math.max(0, (c.t - 0.2) / 0.26)) : 0);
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
		gl_FragColor = vec4( vec3( 1.0, 0.72, 0.30 ) * k * 0.5, k * 0.3 );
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
