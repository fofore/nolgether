// 등뼈: 몸의 모든 점은 "머리에서 얼마나 뒤(d)인가"와 그 자리의 틀 안 좌표만 가진다.
// 장면마다 등뼈의 자리와 틀을 작은 그림(텍스처)에 적으면, 머리의 목부터 꼬리털까지 한 셰이더가 함께 휘어진다.
import * as THREE from 'three';
import { DRAGON } from './numbers.ts';

export const SAMPLES = 112;
const ROWS = 5; // 자리+크기, 옆(X), 등(Y), 꼬리 쪽(T), 빠르기
const V = THREE.Vector3;

/** 날아가는 길: 자리와 그 자리에서 등이 향하는 쪽 */
export interface Knot {
  at: readonly [number, number, number];
  back: readonly [number, number, number];
}

export class Path {
  readonly length: number;
  /** 매듭마다 길의 길이 */
  readonly marks: number[] = [];
  private readonly n: number;
  private readonly p: THREE.Vector3[] = [];
  private readonly b: THREE.Vector3[] = [];
  private readonly s: number[] = [0];
  private readonly t0: THREE.Vector3;
  private readonly t1: THREE.Vector3;

  constructor(knots: readonly Knot[]) {
    const c = new THREE.CatmullRomCurve3(knots.map((k) => new V(...k.at)), false, 'centripetal');
    const back = new THREE.CatmullRomCurve3(knots.map((k) => new V(...k.back)), false, 'catmullrom', 0.5);
    const each = 28;
    this.n = (knots.length - 1) * each;
    for (let i = 0; i <= this.n; i++) {
      this.p.push(c.getPoint(i / this.n));
      this.b.push(back.getPoint(i / this.n).normalize());
      if (i) this.s.push(this.s[i - 1]! + this.p[i]!.distanceTo(this.p[i - 1]!));
      if (i % each === 0) this.marks.push(this.s[i]!);
    }
    this.length = this.s[this.n]!;
    this.t0 = this.p[1]!.clone().sub(this.p[0]!).normalize();
    this.t1 = this.p[this.n]!.clone().sub(this.p[this.n - 1]!).normalize();
  }

  private find(s: number): number {
    let [lo, hi] = [0, this.n - 1];
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (this.s[m]! <= s) lo = m;
      else hi = m - 1;
    }
    return lo;
  }
  /** 길의 s미터 자리. 끝을 넘으면 곧게 잇는다 */
  at(s: number, out: THREE.Vector3, back?: THREE.Vector3): THREE.Vector3 {
    if (s <= 0) {
      back?.copy(this.b[0]!);
      return out.copy(this.p[0]!).addScaledVector(this.t0, s);
    }
    if (s >= this.length) {
      back?.copy(this.b[this.n]!);
      return out.copy(this.p[this.n]!).addScaledVector(this.t1, s - this.length);
    }
    const i = this.find(s);
    const k = (s - this.s[i]!) / (this.s[i + 1]! - this.s[i]! || 1);
    back?.lerpVectors(this.b[i]!, this.b[i + 1]!, k).normalize();
    return out.lerpVectors(this.p[i]!, this.p[i + 1]!, k);
  }
  ahead(s: number, out: THREE.Vector3): THREE.Vector3 {
    const a = this.at(s - 0.004, tmpA);
    return this.at(s + 0.004, out).sub(a).normalize();
  }
}
const tmpA = new V();

/** 한 장면의 자세 */
export interface Pose {
  /** 몸통이 지나는 길에서 몸의 자리. d = 머리 이음매에서 뒤로 잰 길이(미터) */
  body: (d: number, out: THREE.Vector3, back: THREE.Vector3) => void;
  /** 머리가 보는 쪽과 머리 위쪽 */
  face: THREE.Vector3;
  up: THREE.Vector3;
  scale: number;
  /** 머리를 몸의 길보다 얼마나 치켜드는지 (모델 길이) */
  raise: number;
  /** 물결: 옆으로, 위아래로 (모델 길이) */
  sway: number;
  heave: number;
  /** 물결의 때 */
  beat: number;
  dt: number;
}

export class Spine {
  readonly map: THREE.DataTexture;
  readonly head = new V();
  readonly face = new V();
  readonly up = new V();
  /** 자리마다의 점 (그림자, 불티가 쓴다) */
  readonly points: THREE.Vector3[] = Array.from({ length: SAMPLES }, () => new V());
  readonly backs: THREE.Vector3[] = Array.from({ length: SAMPLES }, () => new V());
  readonly speed: THREE.Vector3[] = Array.from({ length: SAMPLES }, () => new V());
  scale: number = DRAGON.scale;
  readonly step = DRAGON.length / (SAMPLES - 1);
  private readonly data = new Float32Array(SAMPLES * ROWS * 4);
  private readonly was: THREE.Vector3[] = Array.from({ length: SAMPLES }, () => new V());
  private fresh = true;
  private readonly neck: THREE.Vector3[] = Array.from({ length: 25 }, () => new V());

  constructor() {
    this.map = new THREE.DataTexture(this.data, SAMPLES, ROWS, THREE.RGBAFormat, THREE.FloatType);
    this.map.needsUpdate = true;
  }

  /** 다음 자세는 앞 자세와 이어지지 않는다 (빠르기를 0부터) */
  jump(): void {
    this.fresh = true;
  }

  set(p: Pose): void {
    const S = (this.scale = p.scale);
    const { points: P, backs: B, neck } = this;
    // ── 목: 머리 이음매에서 아래로 나와 몸의 길로 둥글게 이어진다
    const join = 1.75;
    p.body(0, a, b);
    this.face.copy(p.face).normalize();
    this.up.copy(p.up).addScaledVector(this.face, -p.up.dot(this.face)).normalize();
    this.head.copy(a).addScaledVector(b, p.raise * S);
    p.body(join * S, c, d);
    p.body((join + 0.12) * S, e, f);
    e.sub(c).normalize(); // 몸이 이어지는 쪽
    // 목이 머리에서 나오는 쪽: 아래, 조금 뒤로
    g.copy(this.up).multiplyScalar(-1).addScaledVector(this.face, -0.25).normalize();
    const span = this.head.distanceTo(c) * 1.15;
    let len = 0;
    for (let i = 0; i < neck.length; i++) {
      const t = i / (neck.length - 1);
      const [t2, t3] = [t * t, t * t * t];
      neck[i]!
        .copy(this.head)
        .multiplyScalar(2 * t3 - 3 * t2 + 1)
        .addScaledVector(g, (t3 - 2 * t2 + t) * span)
        .addScaledVector(c, -2 * t3 + 3 * t2)
        .addScaledVector(e, (t3 - t2) * span);
      if (i) len += neck[i]!.distanceTo(neck[i - 1]!);
    }
    // ── 자리
    let [k, run] = [0, 0];
    for (let i = 0; i < SAMPLES; i++) {
      const s = i * this.step * S;
      const o = P[i]!;
      if (s < len) {
        while (k < neck.length - 2 && run + neck[k]!.distanceTo(neck[k + 1]!) < s) run += neck[k]!.distanceTo(neck[++k]!);
        const seg = neck[k]!.distanceTo(neck[k + 1]!) || 1;
        o.lerpVectors(neck[k]!, neck[k + 1]!, (s - run) / seg);
        const t = s / len;
        B[i]!.copy(this.face).multiplyScalar(-(1 - t)).addScaledVector(d, t * t * 1.2 + 0.001);
      } else {
        p.body(join * S + (s - len), o, B[i]!);
      }
    }
    // ── 물결
    for (let i = 0; i < SAMPLES; i++) {
      const x = i * this.step;
      const amp = Math.min(1, Math.max(0, (x - 1.4) / 5)) * S;
      if (amp <= 0) continue;
      const o = P[i]!;
      const j = Math.min(SAMPLES - 1, i + 1);
      const h = Math.max(0, i - 1);
      a.subVectors(j === i ? o : P[j]!, P[h]!).normalize();
      b.crossVectors(B[i]!, a).normalize();
      shift[i] = p.sway * amp * Math.sin(x * 1.05 - p.beat);
      rise[i] = p.heave * amp * Math.sin(x * 0.8 - p.beat * 0.85 + 1.1);
      sides[i]!.copy(b);
    }
    for (let i = 0; i < SAMPLES; i++) {
      if (i * this.step <= 1.4) continue;
      P[i]!.addScaledVector(sides[i]!, shift[i]!).addScaledVector(B[i]!, rise[i]!);
    }
    // ── 틀
    const D = this.data;
    const R = SAMPLES * 4;
    for (let i = 0; i < SAMPLES; i++) {
      if (i === 0) a.copy(g);
      else a.subVectors(P[Math.min(SAMPLES - 1, i + 1)]!, P[i - 1]!).normalize();
      const y = B[i]!.addScaledVector(a, -B[i]!.dot(a)).normalize();
      b.crossVectors(y, a);
      const v = this.speed[i]!;
      if (this.fresh || p.dt <= 0) v.set(0, 0, 0);
      else {
        c.subVectors(P[i]!, this.was[i]!).divideScalar(p.dt);
        v.lerp(c, 1 - Math.exp(-p.dt * 14));
      }
      this.was[i]!.copy(P[i]!);
      P[i]!.toArray(D, i * 4);
      D[i * 4 + 3] = S;
      b.toArray(D, R + i * 4);
      y.toArray(D, R * 2 + i * 4);
      a.toArray(D, R * 3 + i * 4);
      v.toArray(D, R * 4 + i * 4);
    }
    this.fresh = false;
    this.map.needsUpdate = true;
  }
}
const [a, b, c, d, e, f, g] = [new V(), new V(), new V(), new V(), new V(), new V(), new V()];
const shift = new Float32Array(SAMPLES);
const rise = new Float32Array(SAMPLES);
const sides = Array.from({ length: SAMPLES }, () => new V());

/** 등뼈를 읽는 셰이더 조각. aAt = [d, 늘어짐(0 붙음 ~ 1 털끝)] */
export const SPINE_GLSL = /* glsl */ `
	uniform highp sampler2D uSpine;
	uniform float uTime;
	uniform float uLag;
	attribute vec2 aAt;
	vec4 spineRow( float u, int row ) {
		float x = clamp( u, 0.0, ${(SAMPLES - 1).toFixed(1)} );
		int i = int( x );
		int j = min( i + 1, ${SAMPLES - 1} );
		return mix( texelFetch( uSpine, ivec2( i, row ), 0 ), texelFetch( uSpine, ivec2( j, row ), 0 ), x - float( i ) );
	}
	void spineFrame( float d, out vec4 P, out mat3 F ) {
		float u = d * ${((SAMPLES - 1) / DRAGON.length).toFixed(5)};
		P = spineRow( u, 0 );
		F = mat3( normalize( spineRow( u, 1 ).xyz ), normalize( spineRow( u, 2 ).xyz ), normalize( spineRow( u, 3 ).xyz ) );
	}
	vec3 spinePoint( vec3 at, vec4 P, mat3 F ) {
		float k = aAt.y;
		vec3 q = at;
		if ( k > 0.0 ) {
			// 털: 바람에 물결치고, 움직인 쪽의 반대로 끌린다
			q.x += k * k * 0.10 * sin( uTime * 13.0 - aAt.x * 3.4 - k * 2.2 + at.x * 3.0 );
			q.y += k * k * 0.06 * sin( uTime * 17.0 - aAt.x * 4.1 - k * 2.6 );
		}
		vec3 o = P.xyz + F * q * P.w;
		if ( k > 0.0 ) {
			vec3 v = spineRow( aAt.x * ${((SAMPLES - 1) / DRAGON.length).toFixed(5)}, 4 ).xyz * uLag * k * k;
			float l = length( v );
			o -= v * min( 1.0, 0.15 * P.w / max( l, 1e-5 ) );
		}
		return o;
	}`;
