// 늦은 오후의 창가: 모든 것이 같은 빛을 읽는다. 그림자 지도 없이, 둥근 동물마다 그늘을 식으로 계산한다
// (한 번에 다 그려서 전화에서도 가볍고, 옆에서 보거나 크기를 바꿔도 그대로다).
// 길이의 단위는 바구니 칸. 왼쪽 벽이 x=0, 바닥이 y=0, 테두리가 y=12, 앞이 +z.
import * as THREE from 'three';

export const ROWS = 72;
export const COLS = 10;

export interface Shared {
  [name: string]: THREE.IUniform;
  /** 동물마다 한 줄: 자리, 표정, 곁의 동물 (herd.ts) */
  uHerd: THREE.IUniform<THREE.DataTexture>;
  uCount: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
  uNoise: THREE.IUniform<THREE.DataTexture>;
  /** 빛의 세기: 끝나고 모두 깨면 조금 밝아진다 */
  uDay: THREE.IUniform<number>;
  /** 창살 무늬의 또렷함 0~1. 진짜 방에는 이 창문이 없으므로 혼합현실에서는 옅게 */
  uPane: THREE.IUniform<number>;
  /** 바로 선 바구니의 칸 → 지금 누워 있는 바구니의 칸: 책상에 남는 방석의 자리 (화면에서는 그대로) */
  uDesk: THREE.IUniform<THREE.Matrix4>;
}

/** 털 결과 천의 얼룩에 쓰는 잔무늬 */
function grain(): THREE.DataTexture {
  const n = 128;
  const d = new Uint8Array(n * n * 4);
  let s = 7;
  const r = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
  const low = Array.from({ length: 256 }, r);
  const smooth = (x: number, y: number, k: number): number => {
    const [u, v] = [(x / n) * k, (y / n) * k];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const f = (t: number): number => t * t * (3 - 2 * t);
    const at = (a: number, b: number): number => low[((a % k) + (b % k) * 17) & 255]!;
    const [p, q] = [f(u - i), f(v - j)];
    return (at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q;
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const o = (y * n + x) * 4;
      d[o] = r() * 255;
      d[o + 1] = (smooth(x, y, 8) * 0.6 + smooth(x, y, 16) * 0.4) * 255;
      d[o + 2] = r() * 255;
      d[o + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(d, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export function makeShared(): Shared {
  const herd = new THREE.DataTexture(new Float32Array(COLS * ROWS * 4), COLS, ROWS, THREE.RGBAFormat, THREE.FloatType);
  herd.needsUpdate = true;
  return { uHerd: { value: herd }, uCount: { value: 0 }, uTime: { value: 0 }, uNoise: { value: grain() }, uDay: { value: 1 }, uPane: { value: 1 }, uDesk: { value: new THREE.Matrix4() } };
}

/** 꼭짓점과 점 셰이더 모두에서 쓰는 빛 */
export const LIGHT = `
	uniform highp sampler2D uHerd;
	uniform sampler2D uNoise;
	uniform int uCount;
	uniform float uTime;
	uniform float uDay;
	uniform float uPane;
	const vec3 SUN = vec3( -0.4243, 0.6684, 0.6109 );
	vec4 herd( int col, int row ) { return texelFetch( uHerd, ivec2( col, row ), 0 ); }
	/** 동그란 것 하나가 해를 가리는 정도 (멀수록 흐리게) */
	float shade( vec3 p, vec3 c, float r ) {
		vec3 v = c - p;
		float b = dot( v, SUN );
		float s = sqrt( max( 0.0, dot( v, v ) - b * b ) );
		float w = 0.16 * r + 0.16 * max( b, 0.0 );
		return 1.0 - ( 1.0 - smoothstep( r - w, r + w * 0.7, s ) ) * smoothstep( 0.0, 0.5 * r, b );
	}
	/** 동그란 것 하나가 하늘을 가리는 정도 */
	float hide( vec3 p, vec3 n, vec3 c, float r ) {
		vec3 v = c - p;
		float l2 = max( dot( v, v ), r * r * 0.7 );
		return clamp( dot( n, v ) / sqrt( l2 ) * 0.85 + 0.15, 0.0, 1.0 ) * r * r / l2;
	}`;

export const SHINE = `
	/** 창살 사이로 들어온 햇빛 */
	float pane( vec3 p ) {
		vec3 u = vec3( 0.8214, 0.0, 0.5703 );
		vec3 v = vec3( 0.3812, 0.7438, -0.5490 );
		vec2 q = vec2( dot( p, u ), dot( p, v ) ) + vec2( sin( uTime * 0.21 ) * 0.12, 0.0 );
		vec2 g = ( q - vec2( 0.9, 0.6 ) ) / vec2( 7.2, 8.6 );
		vec2 f = abs( fract( g ) - 0.5 );
		float bar = smoothstep( 0.5, 0.455, f.x ) * smoothstep( 0.5, 0.46, f.y );
		return mix( 1.0 - 0.58 * uPane, 1.0, bar );
	}
	const vec3 KEY = vec3( 1.0, 0.85, 0.63 ) * 2.25;
	vec3 sky( vec3 n ) {
		return mix( vec3( 0.40, 0.25, 0.20 ), vec3( 0.46, 0.46, 0.62 ), n.y * 0.5 + 0.5 ) * 0.92 + vec3( 0.62, 0.50, 0.46 ) * 0.42 * max( 0.0, dot( n, vec3( 0.32, 0.10, 0.94 ) ) );
	}
	/** 보송한 천: 빛이 가장자리를 넘어 스민다 */
	vec3 cloth( vec3 c, vec3 n, float sun, float ao, float wrap ) {
		float d = dot( n, SUN );
		float w = clamp( ( d + wrap ) / ( 1.0 + wrap ), 0.0, 1.0 );
		vec3 bleed = mix( vec3( 1.0 ), 0.55 + c * 0.75, ( 1.0 - smoothstep( 0.0, 0.7, w ) ) );
		vec3 many = mix( vec3( ao ), pow( vec3( ao ), 1.4 - c * 0.9 ), 0.7 );
		return c * ( KEY * uDay * w * sun * bleed + sky( n ) * many );
	}`;

/** 눈의 자리 (바구니 칸). 머리 둘 달린 화면에서도 눈마다 맞다 */
export const EYE = `
	vec3 eyeAt( mat4 mv ) { mat3 m = mat3( mv ); return - ( transpose( m ) * mv[3].xyz ) / dot( m[0], m[0] ); }`;
