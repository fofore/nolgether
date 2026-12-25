// 바구니: 엮은 겉, 폭신한 누빔 안감, 밧줄 테두리, 걸쳐 둔 담요. 앞은 낮게 트여 있어 자는 얼굴이 다 보인다.
// 안감은 동물이 닿은 만큼 눌린다. 전부 한 번에 그린다.
import * as THREE from 'three';
import { BASKET } from '../numbers.js';
import { OUTER } from './layout.ts';
import { EYE, LIGHT, SHINE, type Shared } from './light.ts';

const { w: W, h: H, corner: C } = BASKET;
/** 앞 가장자리, 뒷벽, 뒤 모서리의 둥글기 */
const FRONT = 1.9;
const BACK = -2.8;
const ROUND = 2.2;
const ROPE = 0.37;
/** 바구니의 밑 */
const FOOT = OUTER.bottom;
/** 1 안감, 2 밧줄, 3 엮은 것, 4 담요, 5 바닥(깔개), 6 방석, 7 뒤쪽 벽에 번진 빛 */
const LINING = 1;
const TRIM = 2;
const WEAVE = 3;
const BLANKET = 4;
const RUG = 5;
const CUSHION = 6;
const WALL = 7;

/** 앞면은 가운데가 조금 불룩하다 */
const bow = (x: number): number => 0.55 * Math.max(0, 1 - ((x - 5) / 5.6) ** 2);

class Build {
  readonly pos: number[] = [];
  readonly uv: number[] = [];
  readonly kind: number[] = [];
  readonly idx: number[] = [];
  private readonly parts: [number, number][] = [];
  private readonly fine: number;
  constructor(fine: number) {
    this.fine = fine;
  }

  /** f(u, v) → [x, y, z, 무늬 u, 무늬 v]. 앞뒤는 상관없다 (양면) */
  sheet(nu: number, nv: number, kind: number, f: (u: number, v: number) => readonly [number, number, number, number, number]): void {
    if (nu > 8) nu = Math.round(nu * this.fine);
    if (nv > 8) nv = Math.round(nv * this.fine);
    const from = this.pos.length / 3;
    const i0 = this.idx.length;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const [x, y, z, a, b] = f(i / nu, j / nv);
        this.pos.push(x, y, z);
        this.uv.push(a, b);
        this.kind.push(kind);
        if (i && j) {
          const o = from + j * (nu + 1) + i;
          this.idx.push(o - nu - 2, o - nu - 1, o, o - nu - 2, o, o - 1);
        }
      }
    }
    this.parts.push([i0, this.idx.length]);
  }

  tube(pts: THREE.Vector3[], r: number, seg: number, closed: boolean, kind: number): void {
    const curve = new THREE.CatmullRomCurve3(pts, closed, 'centripetal');
    const n = pts.length * 2;
    const g = new THREE.TubeGeometry(curve, n, r, seg, closed);
    const from = this.pos.length / 3;
    const i0 = this.idx.length;
    const p = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    const long = curve.getLength();
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.uv.push(uv.getX(i) * long, uv.getY(i));
      this.kind.push(kind);
    }
    for (const i of g.index!.array) this.idx.push(from + i);
    this.parts.push([i0, this.idx.length]);
    g.dispose();
  }

  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.kind, 1));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

/** 바구니를 위에서 본 길 (왼쪽 앞 → 뒤 → 오른쪽 앞). i = 안으로 들어온 만큼 */
function ring(u: number, i: number, front = FRONT): [number, number, number] {
  const r = Math.max(0.05, ROUND - i);
  const [x0, x1, z0] = [i, W - i, BACK + i];
  const side = front - z0 - r;
  const arc = (Math.PI / 2) * r;
  const back = x1 - x0 - 2 * r;
  const all = 2 * side + 2 * arc + back;
  let d = u * all;
  if (d <= side) return [x0, front - d, d];
  d -= side;
  if (d <= arc) {
    const a = d / r;
    return [x0 + r - Math.cos(a) * r, z0 + r - Math.sin(a) * r, side + d];
  }
  d -= arc;
  if (d <= back) return [x0 + r + d, z0, side + arc + d];
  d -= back;
  if (d <= arc) {
    const a = d / r;
    return [x1 - r + Math.sin(a) * r, z0 + r - Math.cos(a) * r, side + arc + back + d];
  }
  d -= arc;
  return [x1, z0 + r + d, side + 2 * arc + back + d];
}

/** 밧줄 테두리의 가운데 (바구니 칸): 앞의 트인 가장자리에서 뒤의 테두리까지 한 줄로 이어진다. 혼합현실에서 두 손으로 잡는 곳도 여기다 */
export function ropeLine(): THREE.Vector3[] {
  const o = ROPE * 0.9;
  const half: THREE.Vector3[] = [];
  const add = (x: number, y: number, z: number): void => {
    half.push(new THREE.Vector3(x, y, z));
  };
  for (const x of [5, 4.2, 3.4, 2.6]) add(x, -o, FRONT + bow(x));
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * (Math.PI / 2);
    const x = C - Math.sin(a) * (C + o);
    add(x, C - Math.cos(a) * (C + o), FRONT + bow(x));
  }
  for (let y = 3; y < H - 1.2; y += 1.1) add(-o, y, FRONT);
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    add(-o, H + 0.16 - 1 + Math.sin(a), FRONT - 1 + Math.cos(a));
  }
  for (let i = 1; i <= 26; i++) {
    const t = 0.13 + (i / 26) * 0.37;
    const [x, z] = ring(t, -o, FRONT);
    if (z < FRONT - 1.2) add(x, H + 0.16, z);
  }
  const loop = [...half];
  for (let i = half.length - 1; i > 0; i--) {
    const p = half[i]!;
    if (Math.abs(p.x - 5) > 0.25) loop.push(new THREE.Vector3(W - p.x, p.y, p.z));
  }
  return loop;
}

/** 엮은 겉의 둘레 (바구니 칸): 바닥, 배가 가장 나온 데, 위. 기울이면 어디로 책상에 닿는지 셈할 때 쓴다 */
export function outline(): THREE.Vector3[] {
  const all: THREE.Vector3[] = [];
  for (const v of [0, 0.3, 0.6, 1]) {
    const y = FOOT + 0.05 + v * (H - 0.05 - FOOT);
    for (let i = 0; i <= 40; i++) {
      const [x, z] = ring(i / 40, -0.62 - 0.16 * Math.sin(v * 2.6), FRONT + 0.1);
      all.push(new THREE.Vector3(x, y, z));
    }
  }
  for (let i = 0; i <= 10; i++) for (const y of [FOOT + 0.05, 0]) all.push(new THREE.Vector3(i, y, FRONT + 0.2 + bow(i)));
  return all;
}

/** room = 진짜 책상 위: 깔개와 벽의 빛이 없고, 들어 올려 볼 수 있으므로 밑이 막혀 있다. 그물도 성기게 */
function shape(room: boolean): THREE.BufferGeometry {
  const b = new Build(room ? 0.62 : 1);
  const pad = 0.03;
  /** 앞 가장자리의 안감은 밧줄 밑으로 내려간다: 스치듯 만나면 이음매가 들쭉날쭉하다 */
  const sink = (x: number, z: number, edge = FRONT): number => 0.17 * Math.max(0, 1 - (edge + bow(Math.max(0, Math.min(W, x))) - z) / 0.38);
  /** 옆 안감의 앞 끝. 위에서는 밧줄을 따라 뒤로 둥글게 돌아간다 */
  const edge = (y: number): number => FRONT - 1 + Math.sqrt(Math.max(0, 1 - Math.max(0, y - (H + 0.16 - 1)) ** 2));
  // 안감: 벽 → 둥근 모서리 → 바닥
  b.sheet(84, 56, LINING, (u, v) => {
    const wall = 0.72;
    let y: number;
    let i = pad;
    let along: number;
    if (v < wall) {
      y = H + 0.1 - (v / wall) * (H + 0.1 - C);
      along = (v / wall) * (H - C);
    } else {
      const a = ((v - wall) / (1 - wall)) * (Math.PI / 2);
      y = C - Math.sin(a) * (C - pad);
      i = pad + (1 - Math.cos(a)) * (C - pad);
      along = H - C + a * C;
    }
    const [x, far, d] = ring(u, i);
    const [, , all] = ring(1, i);
    const z = Math.min(far, edge(y));
    const a = Math.max(0, (v - wall) / (1 - wall)) * (Math.PI / 2);
    const down = sink(x, z, edge(y));
    return [x + (x < W / 2 ? -down : down) * Math.cos(a), y - down * Math.sin(a), z, d - all / 2, along];
  });
  b.sheet(44, 24, LINING, (u, v) => {
    const x = C + u * (W - 2 * C);
    const z = BACK + C + v * (FRONT + bow(x) - BACK - C);
    return [x, pad - sink(x, z), z, x - 5, H - C + 2.67 + (z - BACK - C)];
  });
  // 바닥 앞쪽 모서리와 앞면 사이의 안감 (옆이 둥글게 올라가는 곳)
  for (const k of [0, 1]) {
    b.sheet(8, 10, LINING, (u, v) => {
      const a = u * (Math.PI / 2);
      const at = C - Math.sin(a) * (C - pad);
      // 옆 안감과 조금 겹친다 (살짝 밑에서): 사이에 점 같은 틈이 없게
      const z = FRONT - 0.08 + v * (bow(at) + 0.08);
      const R = C - pad + 0.012 + sink(at, z);
      const x = C - Math.sin(a) * R;
      const y = C - Math.cos(a) * R;
      return [k ? W - x : x, y, z, z * 1.3, a * C];
    });
  }

  const o = ROPE * 0.9;
  b.tube(ropeLine(), ROPE, room ? 16 : 12, true, TRIM);

  // 엮은 겉: 옆과 뒤, 그리고 앞의 낮은 띠
  b.sheet(64, 30, WEAVE, (u, v) => {
    const [x, z, d] = ring(u, -0.62 - 0.16 * Math.sin(v * 2.6), FRONT + 0.1);
    // 가까이에서 돌려 보면 앞쪽 위 모서리가 밧줄 밖으로 나와 보인다: 밧줄처럼 둥글게
    const k = room ? Math.max(0, Math.min(1, z - FRONT + 1.1)) : 0;
    const y = FOOT + 0.05 + v * (H - 0.05 - FOOT - 1.3 * (1 - Math.sqrt(1 - k * k)));
    return [x, y, z, d, y];
  });
  const front = (x: number, y: number): readonly [number, number, number, number, number] =>
    [x, y, FRONT + 0.06 + bow(x) + 0.14 * Math.sin(Math.max(0, Math.min(1, (y - FOOT) / -FOOT)) * Math.PI), x, y];
  // 양옆의 높은 데와 가운데의 낮은 띠는 따로: 한 장이면 둘을 잇는 비스듬한 조각이 밧줄 밖으로 비어져 나온다
  const EDGE = -0.05;
  b.sheet(54, 16, WEAVE, (u, v) => {
    // 둥근 모서리는 각도로 고르게 나눈다: 가파른 데서도 밧줄 속에 머문다
    const k = Math.min(u, 1 - u) * 4;
    const a = Math.min(1, k) * (Math.PI / 2);
    const R = C - EDGE;
    const s = k < 1 ? C - R * Math.cos(a) : C + (k - 1) * (W / 2 - C);
    return front(u < 0.5 ? s : W - s, FOOT + 0.05 + v * (C - R * Math.sin(a) - FOOT - 0.05));
  });
  for (const k of [0, 1]) {
    // 옆의 배부른 앞 끝에 딱 붙이고 가운데 띠와는 조금 겹친다: 아래에서 올려다봐도 틈이 없게
    b.sheet(4, 20, WEAVE, (u, v) => {
      // 아래의 배부른 데는 촘촘히
      const y = v < 0.6 ? FOOT + 0.05 + (v / 0.6) * (0.1 - FOOT) : 0.15 + ((v - 0.6) / 0.4) * (H - 0.95);
      const side = -0.62 - 0.16 * Math.sin(((y - FOOT - 0.05) / (H - 0.05 - FOOT)) * 2.6);
      const x = side + u * (0.02 - side);
      const [, , z] = front(x, y);
      const out = Math.min(1, u * 4);
      return [k ? W - x : x, y, (FRONT + 0.08) * (1 - out) + (z - 0.012) * out, k ? W - x : x, y];
    });
  }

  // 담요: 바구니 안에서 테두리를 넘어 앞으로 늘어진다
  b.sheet(40, 40, BLANKET, (u, v) => {
    const x0 = 6.05 + u * 2.5;
    const wave = Math.sin(u * 11 + 0.6) * 0.5 + Math.sin(u * 23) * 0.2;
    const zf = FRONT + bow(x0);
    const R = ROPE + 0.07;
    // 안쪽 0~0.22, 밧줄을 넘는 0.22~0.5, 늘어진 0.5~1
    if (v < 0.22) return [x0, pad + 0.05 + wave * 0.02, zf - 1.5 + (v / 0.22) * 1.28, u, v];
    if (v < 0.5) {
      const a = ((v - 0.22) / 0.28) * 2.5 - 0.35;
      return [x0 + (v - 0.22) * wave * 0.1, -o + Math.cos(a) * R + 0.02, zf + Math.sin(a) * (R + 0.03), u, v];
    }
    const t = (v - 0.5) / 0.5;
    const end = 0.95 + 0.12 * Math.sin(u * 5 + 1);
    return [x0 + t * wave * 0.09 + t * (u - 0.5) * 0.25, -o - 0.42 - t * end, zf + 0.42 + 0.05 * t + wave * 0.1 * (0.3 + t) + 0.1, u, v];
  });

  // 둥글게 엮은 깔개와 그 앞의 방석
  if (!room) b.sheet(64, 10, RUG, (u, v) => {
    const a = u * Math.PI * 2;
    const r = 0.01 + v * 10.6;
    return [5 + Math.cos(a) * r, FOOT + (v > 0.95 ? -0.1 : 0), 1.2 + Math.sin(a) * r * 0.86, a, r];
  });
  b.sheet(room ? 78 : 48, 20, CUSHION, (u, v) => {
    const a = u * Math.PI * 2;
    const e = (v - 0.5) * Math.PI;
    const k = Math.abs(Math.cos(e)) ** 0.5;
    const seam = 1 + 0.015 * Math.sin(a * 14) * k;
    const dent = Math.max(0, Math.sin(e)) * Math.exp(-((1 - Math.sin(e)) * 7));
    return [PILLOW.x + Math.cos(a) * k * PILLOW.w * seam, PILLOW.y + Math.sin(e) * (e > 0 ? 0.74 : 0.58) - dent * 0.2, PILLOW.z + Math.sin(a) * k * PILLOW.d * seam, a, v];
  });
  if (room) {
    // 밑: 옆과 뒤의 둘레에서 앞면까지. 누우면 밑이 보이므로 둘레에 딱 맞춘다
    b.sheet(64, 2, WEAVE, (u, v) => {
      const [x, back] = ring(u, -0.62, FRONT + 0.1);
      const z = back + v * Math.max(0, FRONT + 0.07 + bow(x) - back);
      return [x, FOOT + 0.052, z, x, z];
    });
  } else b.sheet(1, 1, WALL, (u, v) => [5 + (u - 0.5) * 60, 9 + (v - 0.5) * 44, -7, u, v]);
  return b.done();
}

/** 끝날 때 동물이 굴러 내려앉는 방석 */
export const PILLOW = { x: 3.1, y: OUTER.bottom + 0.62, z: 6.5, w: 2.7, d: 2.1, top: OUTER.bottom + 1.12 };

const VERT = `
	${LIGHT}
	${EYE}
	uniform mat4 uDesk;
	attribute float aKind;
	varying float vKind;
	varying vec2 vUv;
	varying vec3 vN;
	varying vec3 vP;
	varying vec3 vSee;
	varying vec2 vLit;
	void main() {
		vec3 p = position;
		vec3 n = normal;
		// 바구니가 누워도 방석은 책상에 남는다
		if ( aKind > 5.5 && aKind < 6.5 ) { p = ( uDesk * vec4( p, 1.0 ) ).xyz; n = mat3( uDesk ) * n; }
		vec3 eye = eyeAt( modelViewMatrix );
		// 두께가 없는 것은 바구니 안쪽을 앞으로
		if ( aKind < 1.5 || ( aKind > 3.5 && aKind < 4.5 ) || aKind > 4.5 ) { if ( dot( n, eye - p ) < 0.0 ) n = - n; }
		else if ( aKind > 2.5 && dot( n, p - vec3( 5.0, p.y, 0.0 ) ) < 0.0 ) n = - n;
		float ao = 1.0;
		float sun = 1.0;
		bool soft = aKind < 1.5 || aKind > 3.5;
		for ( int i = 0; i < uCount; i ++ ) {
			vec4 c = herd( 7, i );
			vec3 v = p - c.xyz;
			float d = length( v );
			if ( d > c.w * 5.0 + 3.0 ) continue;
			if ( soft && d < c.w + 0.03 ) { p = c.xyz + v / max( d, 1e-3 ) * ( c.w + 0.03 ); }
			ao *= 1.0 - 0.8 * hide( p, n, c.xyz, c.w );
			sun *= shade( p, c.xyz, c.w );
		}
		if ( aKind < 1.5 ) {
			// 안쪽은 깊을수록 그윽하다
			ao *= mix( 0.62, 1.0, smoothstep( -0.5, 11.0, p.y ) );
			ao *= mix( 0.7, 1.0, smoothstep( 0.0, 1.8, length( vec2( min( p.x, 10.0 - p.x ), p.z + 2.8 ) ) ) );
			vec3 q = p + SUN * ( p.x + 0.2 ) / 0.4243;
			sun *= mix( 1.0, 0.3, smoothstep( 1.9, 1.1, q.z ) * smoothstep( 12.6, 11.6, q.y ) );
		}
		if ( aKind > 4.5 ) {
			// 바구니가 깔개에 드리우는 그늘
			vec2 b = abs( p.xz - vec2( 5.0, - 0.3 ) ) - vec2( 5.2, 2.6 );
			float d = length( max( b, 0.0 ) ) + min( max( b.x, b.y ), 0.0 );
			ao *= mix( 0.22, 1.0, smoothstep( -0.4, 2.6, d ) );
			vec2 s = abs( p.xz + SUN.xz / SUN.y * 3.0 - vec2( 5.0, - 0.3 ) ) - vec2( 5.4, 2.6 );
			d = length( max( s, 0.0 ) ) + min( max( s.x, s.y ), 0.0 );
			sun *= smoothstep( -0.8, 1.6, d );
			if ( aKind < 5.5 ) {
				vec2 c = ( p.xz - vec2( ${PILLOW.x.toFixed(2)}, ${PILLOW.z.toFixed(2)} ) ) / vec2( ${PILLOW.w.toFixed(2)}, ${PILLOW.d.toFixed(2)} );
				ao *= mix( 0.3, 1.0, smoothstep( 0.8, 1.45, length( c ) ) );
				sun *= smoothstep( 0.85, 1.25, length( c + vec2( -0.12, 0.1 ) ) );
			} else ao *= mix( 0.35, 1.0, smoothstep( ${FOOT.toFixed(2)}, ${(FOOT + 1).toFixed(2)}, p.y ) );
		}
		vKind = aKind;
		vUv = uv;
		vN = n;
		vP = p;
		vSee = eye - p;
		vLit = vec2( sun, ao );
		gl_Position = projectionMatrix * modelViewMatrix * vec4( p, 1.0 );
	}`;

const FRAG = `
	${LIGHT}
	${SHINE}
	varying float vKind;
	varying vec2 vUv;
	varying vec3 vN;
	varying vec3 vP;
	varying vec3 vSee;
	varying vec2 vLit;
	/** 무늬마다의 높낮이 */
	float quilt( vec2 u ) {
		vec2 f = abs( fract( vec2( u.x + u.y, u.x - u.y ) / 2.3 ) - 0.5 );
		return 1.0 - exp( - min( 0.5 - f.x, 0.5 - f.y ) * 9.0 );
	}
	float rope( vec2 u ) {
		float a = fract( u.x * 2.1 + u.y * 2.0 ) * 2.0 - 1.0;
		return sqrt( max( 0.0, 1.0 - a * a ) );
	}
	float wicker( vec2 u ) {
		vec2 q = u / vec2( 0.72, 0.34 );
		float fy = fract( q.y ) * 2.0 - 1.0;
		return sqrt( max( 0.0, 1.0 - fy * fy ) ) * ( 0.55 + 0.45 * cos( ( q.x + mod( floor( q.y ), 2.0 ) ) * 3.14159 ) );
	}
	float braid( vec2 u ) {
		float f = fract( u.y / 0.52 ) * 2.0 - 1.0;
		return sqrt( max( 0.0, 1.0 - f * f ) );
	}
	float high( vec2 u ) { return vKind < 1.5 ? quilt( u ) : ( vKind < 2.5 ? rope( u ) : ( vKind < 3.5 ? wicker( u ) : braid( u ) ) ); }
	/** 높낮이만큼 겉면을 기울인다 */
	vec3 dent( vec3 n, float deep, float gap ) {
		vec3 px = dFdx( vP );
		vec3 py = dFdy( vP );
		vec2 ux = dFdx( vUv );
		vec2 uy = dFdy( vUv );
		float det = ux.x * uy.y - uy.x * ux.y;
		if ( abs( det ) < 1e-9 ) return n;
		vec3 t = ( px * uy.y - py * ux.y ) / det;
		vec3 b = ( py * ux.x - px * uy.x ) / det;
		float h = high( vUv );
		float hx = ( high( vUv + vec2( gap, 0.0 ) ) - h ) / gap;
		float hy = ( high( vUv + vec2( 0.0, gap ) ) - h ) / gap;
		return normalize( n - deep * ( hx * t / max( dot( t, t ), 1e-3 ) + hy * b / max( dot( b, b ), 1e-3 ) ) );
	}
	void main() {
		vec3 n = normalize( vN );
		vec3 e = normalize( vSee );
		vec3 c = vec3( 0.5 );
		float ao = vLit.y;
		float wrap = 0.3;
		float fuzz = 0.5;
		vec4 g = texture2D( uNoise, vUv * 0.35 );
		float alpha = 1.0;
		if ( vKind < 1.5 ) {
			// 마름모 누빔에 단추
			vec2 q = vec2( vUv.x + vUv.y, vUv.x - vUv.y ) / 2.3;
			vec2 f = abs( fract( q ) - 0.5 );
			// 바닥은 누빔 없이 폭신하기만
			float on = smoothstep( 0.15, 1.1, vP.y );
			float h = mix( 1.0, quilt( vUv ), on );
			float knot = length( 0.5 - f ) + ( 1.0 - on );
			n = dent( n, 0.17 * on, 0.02 );
			ao *= mix( 0.62, 1.0, h );
			c = mix( vec3( 0.120, 0.205, 0.225 ), vec3( 0.165, 0.262, 0.280 ), h );
			// 작은 별무늬 대신 점무늬
			vec2 s = fract( q * 3.0 ) - 0.5;
			c = mix( c, vec3( 0.42, 0.52, 0.48 ), smoothstep( 0.115, 0.085, length( s ) ) * 0.42 );
			c = mix( c, vec3( 0.66, 0.46, 0.22 ), smoothstep( 0.085, 0.06, knot ) );
			c *= 0.94 + 0.12 * g.r;
		} else if ( vKind < 2.5 ) {
			// 솜 밧줄: 비스듬히 감긴 가닥
			float h = rope( vUv );
			n = dent( n, 0.10, 0.03 );
			ao *= mix( 0.42, 1.0, smoothstep( 0.0, 0.7, h ) );
			c = mix( vec3( 0.50, 0.33, 0.18 ), vec3( 0.68, 0.51, 0.32 ), h ) * ( 0.88 + 0.2 * texture2D( uNoise, vUv * vec2( 2.0, 0.6 ) ).r );
		} else if ( vKind < 3.5 ) {
			// 엮은 버들
			vec2 q = vec2( vUv.x / 0.72, vUv.y / 0.34 );
			float row = floor( q.y );
			float h = wicker( vUv );
			n = dent( n, 0.15, 0.03 );
			ao *= mix( 0.18, 1.0, smoothstep( 0.02, 0.75, h ) );
			float tone = texture2D( uNoise, vec2( vUv.x * 0.02, row * 0.137 ) ).r;
			c = mix( vec3( 0.31, 0.155, 0.065 ), vec3( 0.52, 0.30, 0.135 ), tone * 0.75 + 0.25 * texture2D( uNoise, vUv * vec2( 0.3, 3.0 ) ).r );
			fuzz = 0.15;
			wrap = 0.15;
		} else if ( vKind < 4.5 ) {
			// 담요: 크림색에 줄 둘, 끝에는 술
			c = vec3( 0.52, 0.385, 0.26 );
			float s = vUv.y;
			c = mix( c, vec3( 0.62, 0.22, 0.15 ), smoothstep( 0.012, 0.0, abs( s - 0.80 ) - 0.035 ) );
			c = mix( c, vec3( 0.14, 0.36, 0.30 ), smoothstep( 0.012, 0.0, abs( s - 0.70 ) - 0.018 ) );
			c = mix( c, vec3( 0.14, 0.36, 0.30 ), smoothstep( 0.012, 0.0, abs( s - 0.30 ) - 0.02 ) );
			float k = texture2D( uNoise, vUv * vec2( 3.0, 1.2 ) ).r;
			float knit = abs( sin( vUv.x * 95.0 ) ) * 0.5 + abs( sin( vUv.y * 150.0 ) ) * 0.5;
			c *= 0.86 + 0.16 * knit;
			if ( s > 0.9 ) {
				float f = abs( fract( vUv.x * 17.0 ) - 0.5 ) * 2.0;
				if ( f > 0.62 ) discard;
				c = vec3( 0.56, 0.42, 0.29 ) * ( 1.05 - f * 0.6 );
			}
			fuzz = 1.0;
		} else if ( vKind < 5.5 ) {
			// 둥근 깔개: 동그랗게 이어 꿰맨 줄. 멀어질수록 어둠에 잠긴다
			float r = vUv.y / 0.52;
			float ringNo = floor( r );
			float f = fract( r ) * 2.0 - 1.0;
			float strand = abs( fract( vUv.x * vUv.y * 0.9 + f * 0.35 ) - 0.5 ) * 2.0;
			float h = braid( vUv );
			n = normalize( n + vec3( ( vP.xz - vec2( 5.0, 1.2 ) ) / max( vUv.y, 0.1 ) * f * 0.7, 0.0 ).xzy );
			ao *= mix( 0.45, 1.0, h );
			float tone = mod( ringNo, 5.0 );
			c = tone < 1.0 ? vec3( 0.26, 0.085, 0.055 ) : ( tone < 3.0 ? vec3( 0.30, 0.185, 0.105 ) : ( tone < 4.0 ? vec3( 0.065, 0.135, 0.13 ) : vec3( 0.34, 0.235, 0.145 ) ) );
			c *= 0.75 + 0.35 * strand;
			float d = length( ( vP.xz - vec2( 5.0, 2.6 ) ) / vec2( 9.6, 7.6 ) );
			alpha = 1.0 - smoothstep( 0.45, 1.05, d );
		} else if ( vKind > 6.5 ) {
			// 벽에 어른거리는 오후의 빛
			vec2 d = ( vP.xy - vec2( 6.4, 9.6 ) ) / vec2( 11.5, 10.5 );
			float k = exp( - dot( d, d ) * 2.4 );
			float s = texture2D( uNoise, gl_FragCoord.xy / 128.0 ).r / 255.0;
			gl_FragColor = vec4( vec3( 0.0510, 0.0627, 0.0667 ) + vec3( 0.150, 0.092, 0.050 ) * k * ( pane( vP ) * 1.25 - 0.25 ) * uDay + s, 1.0 );
			return;
		} else {
			// 방석
			float s = abs( vUv.y - 0.5 );
			c = mix( vec3( 0.38, 0.115, 0.09 ), vec3( 0.45, 0.155, 0.12 ), g.r );
			vec2 q = fract( vP.xz * vec2( 1.5, 1.5 ) ) - 0.5;
			c = mix( c, vec3( 0.76, 0.54, 0.38 ), smoothstep( 0.12, 0.09, length( q ) ) * 0.75 );
			c = mix( c, vec3( 0.74, 0.58, 0.40 ), smoothstep( 0.035, 0.02, s ) );
			fuzz = 0.8;
		}
		float sun = vLit.x * pane( vP );
		vec3 lit = cloth( c, n, sun * mix( 1.0, ao, 0.4 ), ao, wrap );
		float rim = pow( 1.0 - abs( dot( n, e ) ), 3.0 );
		lit += c * rim * fuzz * 0.5 * ( KEY * 0.4 * sun + 0.3 ) * ao;
		if ( vKind > 4.5 && vKind < 5.5 ) lit *= 0.8;
		gl_FragColor = vec4( lit, 1.0 );
		#include <tonemapping_fragment>
		#include <colorspace_fragment>
		// 바탕 #0D1011로 녹아든다. 진짜 책상 위에서는 깔개를 치운다
		gl_FragColor.rgb = mix( vec3( 0.0510, 0.0627, 0.0667 ), gl_FragColor.rgb, alpha );
	}`;

export function makeBasket(shared: Shared, room = false): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({ uniforms: { ...shared }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(shape(room), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}
