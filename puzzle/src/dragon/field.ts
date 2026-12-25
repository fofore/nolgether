// 빛과 그늘의 지도: 판을 1.25cm 칸으로 나눠 빛(색)과 용의 그림자(짙기)를 장면마다 적는다.
// 진짜 광원을 여럿 켜거나 그림자를 따로 그리지 않아도 빛 수십 개가 판과 동물을 비춘다. (안경에서도 가볍다)
import * as THREE from 'three';
import { HALF_D, HALF_W } from './numbers.ts';

const EDGE = 0.06;
const STEP = 0.0125;
const W = Math.ceil((HALF_W + EDGE) * 2 / STEP);
const H = Math.ceil((HALF_D + EDGE) * 2 / STEP);

/** 닿는 칸들 [가운데 x, z, 왼쪽, 오른쪽, 뒤, 앞] */
const area = (x: number, z: number, r: number): [number, number, number, number, number, number] => {
  const [cx, cz, n] = [(x + HALF_W + EDGE) / STEP - 0.5, (z + HALF_D + EDGE) / STEP - 0.5, r / STEP];
  return [cx, cz, Math.max(0, Math.ceil(cx - n)), Math.min(W - 1, Math.floor(cx + n)), Math.max(0, Math.ceil(cz - n)), Math.min(H - 1, Math.floor(cz + n))];
};

/** 큰 값도 담는 16비트 소수로 */
const half = THREE.DataUtils.toHalfFloat;

export class Field {
  readonly map: THREE.DataTexture;
  private readonly sum = new Float32Array(W * H * 4);
  private readonly out = new Uint16Array(W * H * 4);
  private empty = false;

  constructor() {
    this.map = new THREE.DataTexture(this.out, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
    this.map.magFilter = this.map.minFilter = THREE.LinearFilter;
    this.map.needsUpdate = true;
  }

  begin(): void {
    this.sum.fill(0);
  }
  /** 둥글게 번지는 빛. r = 반으로 줄어드는 거리쯤 */
  light(x: number, z: number, r: number, red: number, green: number, blue: number): void {
    const { sum } = this;
    const rr = (STEP * STEP) / (r * r);
    const [cx, cz, x0, x1, z0, z1] = area(x, z, r * 3);
    for (let j = z0; j <= z1; j++) {
      const dz = (j - cz) * (j - cz);
      for (let i = x0, o = (j * W + x0) * 4; i <= x1; i++, o += 4) {
        const q = 1 / (1 + ((i - cx) * (i - cx) + dz) * rr);
        const k = q * q - 0.01;
        if (k <= 0) continue;
        sum[o]! += red * k;
        sum[o + 1]! += green * k;
        sum[o + 2]! += blue * k;
      }
    }
  }
  /** 퍼져 나가는 고리 (게임). r = 지금 반지름, w = 두께 */
  ring(x: number, z: number, r: number, w: number, red: number, green: number, blue: number): void {
    const { sum } = this;
    const [cx, cz, x0, x1, z0, z1] = area(x, z, r + w * 2.6);
    for (let j = z0; j <= z1; j++) {
      const dz = (j - cz) * STEP;
      for (let i = x0, o = (j * W + x0) * 4; i <= x1; i++, o += 4) {
        const dx = (i - cx) * STEP;
        const q = (Math.sqrt(dx * dx + dz * dz) - r) / w;
        if (q > 2.6 || q < -2.6) continue;
        const k = Math.exp(-q * q);
        sum[o]! += red * k;
        sum[o + 1]! += green * k;
        sum[o + 2]! += blue * k;
      }
    }
  }
  /** 위에 뜬 둥근 것의 그늘. 높을수록 옅고 넓다 */
  shade(x: number, z: number, r: number, high: number, dark: number): void {
    const { sum } = this;
    const wide = r + high * 0.55 + 0.006;
    const deep = (dark * r * r) / (wide * wide);
    const rr = (STEP * STEP) / (wide * wide * 2.89);
    const [cx, cz, x0, x1, z0, z1] = area(x + high * 0.28, z + high * 0.2, wide * 1.7);
    for (let j = z0; j <= z1; j++) {
      const dz = (j - cz) * (j - cz);
      for (let i = x0, o = (j * W + x0) * 4 + 3; i <= x1; i++, o += 4) {
        const q = 1 - ((i - cx) * (i - cx) + dz) * rr;
        if (q <= 0) continue;
        const k = deep * q * q * q * q;
        if (k > sum[o]!) sum[o] = k;
      }
    }
  }
  end(busy: boolean): void {
    if (!busy && this.empty) return;
    const { sum, out } = this;
    for (let i = 0; i < sum.length; i++) out[i] = sum[i] ? half(Math.min(60, sum[i]!)) : 0;
    this.empty = !busy;
    this.map.needsUpdate = true;
  }
}

export const FIELD_GLSL = /* glsl */ `
	uniform sampler2D uField;
	vec4 fieldAt( vec2 xz ) {
		vec2 uv = ( xz + vec2( ${(HALF_W + EDGE).toFixed(4)}, ${(HALF_D + EDGE).toFixed(4)} ) ) / vec2( ${(W * STEP).toFixed(4)}, ${(H * STEP).toFixed(4)} );
		vec4 f = texture2D( uField, uv );
		vec2 e = smoothstep( vec2( 0.0 ), vec2( 0.06 ), uv ) * smoothstep( vec2( 0.0 ), vec2( 0.06 ), 1.0 - uv );
		return f * e.x * e.y;
	}
	/** 지도가 밝아지는 쪽 = 빛나는 것이 있는 쪽 */
	vec3 fieldLight( vec2 xz, vec3 n, float wrap ) {
		float e = 0.016;
		vec3 c = fieldAt( xz ).rgb;
		vec3 w = vec3( 0.5, 0.35, 0.15 );
		vec2 g = vec2( dot( fieldAt( xz + vec2( e, 0.0 ) ).rgb - fieldAt( xz - vec2( e, 0.0 ) ).rgb, w ), dot( fieldAt( xz + vec2( 0.0, e ) ).rgb - fieldAt( xz - vec2( 0.0, e ) ).rgb, w ) );
		float m = dot( c, w ) + 1e-4;
		vec3 l = normalize( vec3( g.x / m, 0.55, g.y / m ) );
		return c * max( 0.0, ( dot( n, l ) + wrap ) / ( 1.0 + wrap ) );
	}`;
