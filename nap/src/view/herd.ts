// 동물을 한꺼번에 그린다. 한 종류에 그리기 두 번 (몸과 털). 표정, 귀, 숨, 맞닿아 눌리는 살은 셰이더가 움직인다.
import * as THREE from 'three';
import { ANIMALS } from '../numbers.js';
import { buildToy, PARTS, type Toy } from './animals.ts';
import { COLS, EYE, LIGHT, ROWS, SHINE, type Shared } from './light.ts';

/** 한 마리의 지금 모습 */
export interface Pose {
  kind: number;
  x: number;
  y: number;
  z: number;
  r: number;
  /** 기울기 */
  turn: number;
  /** 눌림 (sleeper.ts) */
  a: number;
  b: number;
  /** 위아래로 늘어남 */
  tall: number;
  /** 몸 전체의 좌우, 앞뒤 돌림 */
  yaw: number;
  pitch: number;
  eyeL: number;
  eyeR: number;
  mouth: number;
  tongue: number;
  headPitch: number;
  headYaw: number;
  headRoll: number;
  happy: number;
  earL: number;
  earR: number;
  tail: number;
  breath: number;
  fade: number;
  warm: number;
  paws: number;
  /** 다른 것과 맞닿는 몸인가 */
  solid: boolean;
}

const VERT = `
	${LIGHT}
	${EYE}
	attribute vec4 aBase;
	attribute vec4 aMark;
	attribute vec4 aInfo;
	attribute vec2 aInst;
	uniform vec3 uPivot[ ${PARTS} ];
	uniform float uNap;
	uniform float uNod;
	uniform vec2 uWide;
	varying vec4 vBase;
	varying vec4 vMark;
	varying vec4 vInfo;
	varying vec3 vN;
	varying vec3 vP;
	varying vec3 vSee;
	varying vec2 vSun;
	varying vec3 vMood;
	vec2 spin( vec2 p, float a ) { float c = cos( a ); float s = sin( a ); return vec2( p.x * c - p.y * s, p.x * s + p.y * c ); }
	void main() {
		int id = int( aInst.x + 0.5 );
		float t = aInst.y;
		vec4 face = herd( 3, id );
		vec4 head = herd( 4, id );
		vec4 hang = herd( 5, id );
		vec4 etc = herd( 6, id );
		vec4 me = herd( 7, id );
		vec3 p = position;
		vec3 n = normal;
		int part = int( aInfo.y + 0.5 );
		vec3 o = uPivot[ part ];
		bool gone = t > 0.0 && aMark.a <= 0.0;

		// ── 부위마다
		if ( part == 5 || part == 6 ) {
			float e = part == 5 ? face.x : face.y;
			gone = gone || e < 0.05;
			p = o + ( p - o ) * vec3( 1.0, min( 1.0, 0.55 + e ), 1.0 );
		} else if ( part == 7 || part == 8 ) {
			float e = part == 7 ? face.x : face.y;
			gone = gone || e < 0.05;
			float a = mix( 0.9, -1.35, pow( clamp( e, 0.0, 1.0 ), 0.68 ) );
			p.yz = spin( p.yz - o.yz, a ) + o.yz;
			n.yz = spin( n.yz, a );
			// 졸린 눈꺼풀은 바깥쪽이 처진다
			a = ( part == 7 ? 0.24 : -0.24 ) * smoothstep( 1.0, 0.7, e );
			p.xy = spin( p.xy - o.xy, a ) + o.xy;
			n.xy = spin( n.xy, a );
		} else if ( part >= 9 && part <= 12 ) {
			float e = ( part == 9 || part == 11 ) ? face.x : face.y;
			gone = gone || e >= 0.05 || ( part <= 10 ) == ( head.w > 0.5 );
		} else if ( part == 13 ) {
			gone = gone || face.z > uWide.x;
		} else if ( part == 14 ) {
			gone = gone || face.z <= uWide.x;
			p.xy = o.xy + ( p.xy - o.xy ) * vec2( mix( uWide.y, 1.0, face.z ), face.z );
		} else if ( part == 15 ) {
			gone = gone || face.w < 0.05;
			p = o + ( p - o ) * face.w;
		} else if ( part == 2 || part == 3 ) {
			float a = part == 2 ? hang.x : hang.y;
			p.xy = spin( p.xy - o.xy, a ) + o.xy;
			n.xy = spin( n.xy, a );
		} else if ( part == 4 ) {
			p.xy = spin( p.xy - o.xy, hang.z ) + o.xy;
			n.xy = spin( n.xy, hang.z );
		} else if ( part >= 16 ) {
			float a = etc.w * ( part == 16 ? -1.5 : 1.5 );
			p.xy = spin( p.xy - o.xy, a ) + o.xy;
			n.xy = spin( n.xy, a );
		}
		// 숨: 배가 부풀고 머리가 따라 오르내린다
		if ( part == 0 || part >= 16 ) p *= 1.0 + hang.w * vec3( 0.022, 0.034, 0.03 ) * smoothstep( -1.0, 0.5, p.y );
		else {
			vec3 c = vec3( 0.0, 0.0, 0.1 );
			p -= c;
			p.yz = spin( p.yz, head.x * uNod );
			n.yz = spin( n.yz, head.x * uNod );
			p.xz = spin( p.xz, - head.y * uNod );
			n.xz = spin( n.xz, - head.y * uNod );
			p.xy = spin( p.xy, head.z * uNod );
			n.xy = spin( n.xy, head.z * uNod );
			p += c + vec3( 0.0, hang.w * 0.026, hang.w * 0.012 );
		}
		if ( gone ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }

		vec4 r0 = herd( 0, id );
		vec4 r1 = herd( 1, id );
		vec4 r2 = herd( 2, id );
		mat3 m = transpose( mat3( r0.xyz, r1.xyz, r2.xyz ) );
		vec3 at = vec3( r0.w, r1.w, r2.w );
		vec3 w = m * p + at;
		vec3 wn = normalize( m * n );
		// 털
		w += wn * uNap * aMark.a * t * me.w;
		w.y -= uNap * aMark.a * t * t * me.w * 0.35;

		// ── 곁의 동물: 맞닿은 살이 눌리고, 서로 그늘을 드리운다
		float ao = 1.0;
		float sun = 1.0;
		for ( int k = 8; k < 10; k ++ ) {
			vec4 who = herd( k, id );
			for ( int j = 0; j < 4; j ++ ) {
				int q = int( who[ j ] );
				if ( q < 0 ) continue;
				vec4 c = herd( 7, q );
				vec3 v = c.xyz - at;
				float d = length( v );
				v /= max( d, 1e-4 );
				if ( etc.z > 0.5 ) {
					float cut = d * me.w / ( me.w + c.w );
					float s = me.w * 0.15;
					// 작은 동물에게는 닿은 데만 폭 눌린다
					float on = dot( w - at, v );
					float h = on - cut + s * 0.8 - max( 0.0, length( w - at - v * on ) - c.w * 0.6 ) * 0.9;
					if ( h > 0.0 ) w -= v * ( h - s * ( 1.0 - exp( - h / s ) ) );
				}
				ao *= 1.0 - 0.72 * hide( w, wn, c.xyz, c.w );
				sun *= shade( w, c.xyz, c.w * 0.97 );
			}
		}
		// 바구니의 바닥과 벽: 폭 안긴다
		if ( etc.z > 0.5 ) {
			float s = 0.16;
			float h = s - 0.02 - w.y;
			if ( h > 0.0 ) w.y += h - s * ( 1.0 - exp( - h / s ) );
			if ( w.y < 12.3 && w.z < 2.4 ) {
				h = s - 0.04 - w.x;
				if ( h > 0.0 ) w.x += h - s * ( 1.0 - exp( - h / s ) );
				h = w.x - 10.04 + s;
				if ( h > 0.0 ) w.x -= h - s * ( 1.0 - exp( - h / s ) );
			}
			ao *= 1.0 - 0.45 * clamp( - wn.y, 0.0, 1.0 ) * exp( - max( 0.0, w.y ) * 1.4 );
			ao *= 1.0 - 0.35 * clamp( - wn.x, 0.0, 1.0 ) * exp( - max( 0.0, w.x ) * 1.6 );
			ao *= 1.0 - 0.35 * clamp( wn.x, 0.0, 1.0 ) * exp( - max( 0.0, 10.0 - w.x ) * 1.6 );
			ao *= mix( 0.84, 1.0, smoothstep( 0.0, 9.0, w.y ) );
			// 왼쪽 테두리가 드리우는 그늘
			vec3 q = w + SUN * ( w.x + 0.2 ) / 0.4243;
			sun *= mix( 1.0, 0.45, smoothstep( 1.9, 0.6, q.z ) * smoothstep( 13.0, 10.5, q.y ) );
		}

		vBase = vec4( aBase.rgb * aBase.rgb, aBase.a * ao );
		vMark = vec4( aMark.rgb * aMark.rgb, aMark.a );
		vInfo = vec4( aInfo.x, t, aInfo.zw * me.w );
		vN = wn;
		vP = w;
		vSee = eyeAt( modelViewMatrix ) - w;
		vSun = vec2( sun, part == 5 || part == 6 ? 1.0 : ( part == 14 ? 2.0 : 0.0 ) );
		vMood = vec3( etc.xy, me.w );
		gl_Position = projectionMatrix * modelViewMatrix * vec4( w, 1.0 );
	}`;

const FRAG = `
	${LIGHT}
	${SHINE}
	varying vec4 vBase;
	varying vec4 vMark;
	varying vec4 vInfo;
	varying vec3 vN;
	varying vec3 vP;
	varying vec3 vSee;
	varying vec2 vSun;
	varying vec3 vMood;
	void main() {
		float t = vInfo.y;
		vec2 at = vInfo.zw * 0.27;
		vec4 g = texture2D( uNoise, at );
		float alpha = 1.0;
		#ifdef FUR
			alpha = smoothstep( 0.0, 0.3, g.r * 1.2 - t );
			if ( alpha < 0.03 ) discard;
		#endif
		if ( vMood.x < 0.995 ) {
			float d = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
			if ( d > vMood.x ) discard;
		}
		vec3 n = normalize( vN );
		vec3 e = normalize( vSee );
		float soft = vMark.a;
		float w = max( fwidth( vInfo.x ), 0.004 ) + 0.009 / vMood.z * soft;
		vec3 c = mix( vBase.rgb, vMark.rgb, smoothstep( - w, w, vInfo.x + ( g.b - 0.5 ) * 0.03 / vMood.z * soft ) );
		float big = texture2D( uNoise, at * 0.23 ).g;
		c *= 1.0 + ( ( g.g - 0.5 ) * 0.16 + ( big - 0.5 ) * 0.14 ) * soft;
		#ifdef FUR
			c *= mix( 0.80, 1.16, t );
		#else
			c *= mix( 1.0, 0.86 + 0.22 * g.r, min( 1.0, soft * 2.0 ) );
		#endif
		float ao = vBase.a;
		float sun = vSun.x * pane( vP );
		vec3 lit = cloth( c, n, sun * mix( 1.0, ao, 0.45 ), ao, 0.38 );
		// 가장자리의 잔털이 빛을 머금는다
		float rim = pow( 1.0 - clamp( dot( n, e ), 0.0, 1.0 ), 2.6 );
		float up = clamp( n.y * 0.6 + 0.5, 0.0, 1.0 );
		lit += ( c * 0.6 + 0.10 ) * rim * min( 1.0, soft * 1.6 + 0.25 ) * ( KEY * 0.42 * up * mix( 0.45, 1.0, sun ) + vec3( 0.16, 0.24, 0.24 ) ) * ao;
		if ( vSun.y > 0.5 && vSun.y < 1.5 ) lit += pow( max( 0.0, dot( n, normalize( SUN + e ) ) ), 70.0 ) * 1.4;
		if ( vSun.y > 1.5 ) lit = c * ( 0.7 + 0.5 * sun );
		// 테두리를 넘은 동물은 따뜻하게 빛난다
		lit += vec3( 1.0, 0.62, 0.26 ) * vMood.y * ( 0.02 + 0.9 * rim );
		gl_FragColor = vec4( lit, alpha );
		#include <tonemapping_fragment>
		#include <colorspace_fragment>
	}`;

interface Kind { toy: Toy; full: THREE.Mesh; fur: THREE.Mesh; ids: THREE.InstancedBufferAttribute; hairs: THREE.InstancedBufferAttribute }

const MOST_LAYERS = 6;

export class Herd {
  readonly group = new THREE.Group();
  /** 털 겹 수: 0이면 털 없이 천만 */
  layers = 5;
  count = 0;
  private readonly shared: Shared;
  private readonly kinds: (Kind | null)[] = ANIMALS.map(() => null);
  private readonly list: Pose[] = [];
  private readonly data: Float32Array;

  constructor(shared: Shared) {
    this.shared = shared;
    this.data = shared.uHerd.value.image.data as unknown as Float32Array;
  }

  /** 일꾼에게 맡겨 둔다. 일꾼을 못 쓰면 쓸 때마다 그 자리에서 빚는다 */
  hire(): void {
    try {
      const w = new Worker(new URL('./toy-worker.ts', import.meta.url), { type: 'module' });
      this.working = true;
      w.onmessage = (e: MessageEvent<{ kind: number; toy: Toy }>) => {
        this.made.set(e.data.kind, e.data.toy);
        if (this.made.size === ANIMALS.length) w.terminate();
      };
      w.onerror = () => (this.working = false);
      setTimeout(() => (this.working = false), 6000); // 소식이 없으면 기다리지 않는다
    } catch {
      this.working = false;
    }
  }
  /** 이 동물들이 다 빚어졌나 */
  ready(kinds: readonly number[]): boolean {
    return !this.working || kinds.every((k) => this.kinds[k] || this.made.has(k));
  }
  private working = false;
  private readonly made = new Map<number, Toy>();

  toy(kind: number): Toy {
    return this.kind(kind).toy;
  }

  private kind(i: number): Kind {
    const had = this.kinds[i];
    if (had) return had;
    const toy = this.made.get(i) ?? buildToy(i);
    const { mesh: raw } = toy;
    const attrs = {
      position: new THREE.BufferAttribute(raw.pos, 3),
      normal: new THREE.BufferAttribute(raw.nor, 3, true),
      aBase: new THREE.BufferAttribute(raw.base, 4, true),
      aMark: new THREE.BufferAttribute(raw.mark, 4, true),
      aInfo: new THREE.BufferAttribute(raw.info, 4),
    };
    const shape = (index: Uint16Array): THREE.InstancedBufferGeometry => {
      const g = new THREE.InstancedBufferGeometry();
      for (const [name, a] of Object.entries(attrs)) g.setAttribute(name, a);
      return g.setIndex(new THREE.BufferAttribute(index, 1));
    };
    const uniforms = { ...this.shared, uPivot: { value: toy.pivots.map((p) => new THREE.Vector3(...p)) }, uNap: { value: toy.nap }, uNod: { value: toy.nod }, uWide: { value: toy.broad ? new THREE.Vector2(0.42, 0.8) : new THREE.Vector2(0.12, 0.45) } };
    const make = (g: THREE.InstancedBufferGeometry, most: number, fur: boolean): [THREE.Mesh, THREE.InstancedBufferAttribute] => {
      const at = new THREE.InstancedBufferAttribute(new Float32Array(most * 2), 2).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aInst', at);
      g.instanceCount = 0;
      const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, defines: fur ? { FUR: 1 } : {}, alphaToCoverage: fur, side: THREE.FrontSide });
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = fur ? 2 : 0;
      this.group.add(mesh);
      return [mesh, at];
    };
    const [full, ids] = make(shape(raw.idx), ROWS, false);
    const [fur, hairs] = make(shape(raw.thin), ROWS * MOST_LAYERS, true);
    return (this.kinds[i] = { toy, full, fur, ids, hairs });
  }

  begin(): void {
    this.list.length = 0;
  }
  put(p: Pose): void {
    if (this.list.length < ROWS) this.list.push(p);
  }

  end(): void {
    const { list, data } = this;
    list.sort((a, b) => a.kind - b.kind);
    const n = (this.count = list.length);
    this.shared.uCount.value = n;
    for (let i = 0; i < n; i++) {
      const p = list[i]!;
      const o = i * COLS * 4;
      // 눌림(화면 쪽) × 늘어남 × 기울기 × 몸 돌림
      const [c, s] = [Math.cos(p.turn), Math.sin(p.turn)];
      const [cy, sy] = [Math.cos(p.yaw), Math.sin(p.yaw)];
      const [cx, sx] = [Math.cos(p.pitch), Math.sin(p.pitch)];
      // R = Rz * Ry * Rx
      const m = [
        [c * cy, c * sy * sx - s * cx, c * sy * cx + s * sx],
        [s * cy, s * sy * sx + c * cx, s * sy * cx - c * sx],
        [-sy, cy * sx, cy * cx],
      ] as const;
      const wide = 1 / Math.sqrt(p.tall);
      const sq = [[(1 + p.a) * wide, p.b * wide, 0], [p.b * p.tall, (1 - p.a) * p.tall, 0], [0, 0, wide]] as const;
      for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) data[o + r * 4 + k] = p.r * (sq[r]![0]! * m[0][k]! + sq[r]![1]! * m[1][k]! + sq[r]![2]! * m[2][k]!);
      data[o + 3] = p.x;
      data[o + 7] = p.y;
      data[o + 11] = p.z;
      data.set([p.eyeL, p.eyeR, p.mouth, p.tongue, p.headPitch, p.headYaw, p.headRoll, p.happy, p.earL, p.earR, p.tail, p.breath, p.fade, p.warm, p.solid ? 1 : 0, p.paws, p.x, p.y, p.z, p.r], o + 12);
      // 가까운 여덟
      const by: [number, number][] = [];
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const q = list[j]!;
        if (q.fade < 0.6 || (p.solid && !q.solid && q.y < p.y)) continue;
        const gap = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) - p.r - q.r;
        if (gap < 1.6) by.push([gap - q.r * 0.1, j]);
      }
      by.sort((a, b) => a[0] - b[0]);
      for (let k = 0; k < 8; k++) data[o + 32 + k] = by[k]?.[1] ?? -1;
    }
    this.shared.uHerd.value.needsUpdate = true;

    let from = 0;
    for (let k = 0; k < this.kinds.length; k++) {
      let to = from;
      while (to < n && list[to]!.kind === k) to++;
      const num = to - from;
      if (num || this.kinds[k]) {
        const g = this.kind(k);
        g.full.visible = num > 0;
        g.fur.visible = num > 0 && this.layers > 0;
        for (let i = 0; i < num; i++) {
          g.ids.setXY(i, from + i, 0);
          for (let l = 0; l < this.layers; l++) g.hairs.setXY(l * num + i, from + i, (l + 1) / this.layers);
        }
        (g.full.geometry as THREE.InstancedBufferGeometry).instanceCount = num;
        (g.fur.geometry as THREE.InstancedBufferGeometry).instanceCount = num * this.layers;
        if (num) g.ids.needsUpdate = g.hairs.needsUpdate = true;
      }
      from = to;
    }
  }
}
