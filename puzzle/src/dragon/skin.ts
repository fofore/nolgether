// 재질: 셋(three)의 물리 재질에 우리 것을 끼워 넣는다. 등뼈로 휘기, 빛 지도, 빛으로 흩어지기.
import * as THREE from 'three';
import { FIELD_GLSL } from './field.ts';
import { BOARD } from './numbers.ts';
import { SPINE_GLSL } from './spine.ts';

export interface Shared {
  uField: { value: THREE.Texture };
  uNoise: { value: THREE.Data3DTexture };
  uTime: { value: number };
  /** 판과 동물에 닿는 둘레의 빛 0~1 */
  uHush: { value: number };
}
export type Uniforms = Record<string, THREE.IUniform>;

/** 재질의 셰이더에서 #include 줄을 찾아 바꾼다 */
export function patch(mat: THREE.Material, key: string, uniforms: Uniforms, edits: { vertex: Record<string, string>; fragment: Record<string, string>; vertexTop?: string; fragmentTop?: string }): void {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    const swap = (src: string, list: Record<string, string>): string => {
      for (const [k, v] of Object.entries(list)) {
        const tag = `#include <${k}>`;
        if (!src.includes(tag)) throw new Error(`셰이더에 ${k}가 없음`);
        src = src.replace(tag, v.replace('@', tag));
      }
      return src;
    };
    s.vertexShader = `${edits.vertexTop ?? ''}\n${swap(s.vertexShader, edits.vertex)}`;
    s.fragmentShader = `precision highp sampler3D;\n${edits.fragmentTop ?? ''}\n${swap(s.fragmentShader, edits.fragment)}`;
  };
  mat.customProgramCacheKey = () => key;
}

export interface DragonUniforms extends Uniforms {
  uSpine: { value: THREE.Texture };
  uLag: { value: number };
  /** 0 = 온전함, 1 = 모두 흩어짐 */
  uGone: { value: number };
  /** 0 = 머리부터 흩어짐, 1 = 꼬리부터 */
  uTail: { value: number };
  /** 판 아래는 아직 안 보인다 */
  uClip: { value: number };
  /** 속에서 비치는 빛 (꿈틀댈 때) */
  uHeat: { value: number };
  /** 빛이 아래에서 비추는 세기 */
  uUnder: { value: number };
}

export function dragonUniforms(shared: Shared, spine: THREE.Texture): DragonUniforms {
  return {
    ...shared,
    uSpine: { value: spine },
    uLag: { value: 0.05 },
    uGone: { value: 0 },
    uTail: { value: 0 },
    uClip: { value: BOARD.top },
    uHeat: { value: 0 },
    uUnder: { value: 1 },
  };
}

/** 몸의 무늬. 머리의 그림에서 본 대로: 짙은 비늘에 가는 옥빛 테, 가운데 능선, 결이 있는 털 */
const PAINT = `
	diffuseColor.rgb *= vColor.rgb * vColor.rgb;
	{
		float grain = texture( uNoise, vRest * vec3( 1.1, 1.1, 0.7 ) ).g - 0.5;
		float kind = vLook.z * 3.0;
		float u = abs( vTile.x );
		float v = vTile.y;
		if ( kind > 0.5 && kind < 1.5 ) {
			float e = max( u, v * v * 0.55 + v * 0.45 );
			float out1 = smoothstep( 0.20, 0.42, v );
			float line = smoothstep( 0.78, 0.92, e + grain * 0.10 ) * out1;
			float soft = smoothstep( 0.30, 0.90, e ) * out1;
			diffuseColor.rgb *= mix( 0.16, 0.95, smoothstep( 0.10, 0.75, v ) );
			diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.012, 0.120, 0.074 ), soft * 0.5 );
			diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.050, 0.400, 0.275 ), line * ( 0.72 + grain * 0.5 ) );
			diffuseColor.rgb += vec3( 0.010, 0.060, 0.036 ) * ( 1.0 - smoothstep( 0.0, 0.10, u ) ) * smoothstep( 0.3, 0.8, v ) * ( 1.0 - line );
			diffuseColor.rgb *= 1.0 + grain * 0.7;
			gRough = grain * 0.22 - 0.08 - line * 0.04;
		} else if ( kind > 1.5 && kind < 2.5 ) {
			float groove = 1.0 - smoothstep( 0.0, 0.16, v ) * ( 1.0 - smoothstep( 0.90, 1.0, v ) );
			diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.62, 0.46, 0.32 ), groove * 0.8 );
			diffuseColor.rgb *= 1.0 - 0.14 * ( 1.0 - smoothstep( 0.0, 0.07, abs( u - 0.52 ) ) );
			float streak = texture( uNoise, vec3( vRest.x * 0.55, vRest.z * 2.6, 0.3 ) ).g - 0.5;
			diffuseColor.rgb *= ( 1.0 + grain * 0.36 + streak * 0.34 ) * mix( vec3( 0.80, 0.70, 0.56 ), vec3( 1.0 ), smoothstep( 0.08, 0.62, v ) );
			gRough = grain * 0.24 - 0.04;
		} else if ( kind > 2.5 ) {
			float strand = sin( vTile.x * 25.0 + grain * 3.0 + v * 2.0 );
			diffuseColor.rgb *= 0.98 + 0.30 * strand * ( 1.0 - v * 0.6 );
			diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.93, 0.62, 0.22 ), smoothstep( 0.62, 1.0, strand ) * 0.34 );
			gRough = - strand * 0.05;
		} else diffuseColor.rgb *= 1.0 + grain * 0.4;
	}`;

/** 머리와 몸이 함께 쓰는 재질. head면 받은 그림을, 아니면 꼭짓점 색을 쓴다 */
export function dragonSkin(u: DragonUniforms, maps: { map: THREE.Texture | null; normalMap: THREE.Texture | null; roughnessMap: THREE.Texture | null } | null): THREE.MeshStandardMaterial {
  const head = maps !== null;
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: head ? 0 : 1, vertexColors: !head, ...(maps ?? {}) });
  patch(mat, head ? 'dragon-head' : 'dragon-body', u, {
    vertexTop: `${SPINE_GLSL}
	attribute vec3 aLook;
	attribute vec2 aTile;
	varying vec2 vTile;
	varying vec3 vLook;
	varying vec3 vRest;
	varying vec3 vAt;
	varying vec3 vWay;
	varying float vBig;`,
    vertex: {
      beginnormal_vertex: `
	vec4 spP; mat3 spF;
	spineFrame( aAt.x, spP, spF );
	vec3 objectNormal = spF * normal;
	vLook = aLook;
	vTile = aTile;
	vBig = spP.w;
	vRest = vec3( position.xy, position.z + aAt.x );`,
      begin_vertex: `
	vec3 transformed = spinePoint( position, spP, spF );
	#ifdef USE_INSTANCING
		vAt = ( instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
		vWay = mat3( instanceMatrix ) * objectNormal;
	#else
		vAt = transformed;
		vWay = objectNormal;
	#endif`,
    },
    fragmentTop: `${FIELD_GLSL}
	uniform sampler3D uNoise;
	uniform float uGone;
	uniform float uTail;
	uniform float uClip;
	uniform float uHeat;
	uniform float uUnder;
	varying vec2 vTile;
	varying vec3 vLook;
	varying vec3 vRest;
	varying vec3 vAt;
	varying vec3 vWay;
	varying float vBig;
	float gEdge = 0.0;
	float gRough = 0.0;`,
    fragment: {
      clipping_planes_fragment: `
	if ( vAt.y < uClip ) discard;
	if ( uGone > 0.0 ) {
		// 머리부터 꼬리로, 빛이 되어 흩어진다
		float n = texture( uNoise, vRest * 0.62 ).r * 0.5 + texture( uNoise, vRest * 2.3 ).g * 0.5;
		if ( uTail > 0.5 ) {
			// 게임: 꼬리부터 머리로, 모양은 그대로 둔 채 속에서 빛이 차오르며 비치듯 옅어진다. 부서지는 조각은 없다
			float at = ( 11.5 - clamp( vRest.z, -1.5, 13.0 ) ) * 0.075 + n * 0.12;
			float left = smoothstep( 0.0, 0.5, at - uGone * 1.72 + 0.5 );
			float grain = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
			if ( left <= grain * 0.98 ) discard;
			gEdge = 0.85 * ( 1.0 - left );
		} else {
			float at = n + clamp( vRest.z, -1.5, 13.0 ) * 0.055;
			float cut = uGone * 1.95 - 0.12;
			if ( at < cut ) discard;
			gEdge = 1.0 - smoothstep( 0.0, 0.24, at - cut );
		}
	}`,
      color_fragment: head ? '' : PAINT,
      normal_fragment_maps: head
        ? '@'
        : `
	{
		// 비늘은 볼록하게 솟고 테가 도드라진다. 배의 판은 가장자리가 말리고 세로 골이 있다
		float kind = vLook.z * 3.0;
		float u = abs( vTile.x );
		float v = vTile.y;
		float h = 0.0;
		if ( kind > 0.5 && kind < 1.5 ) {
			float e = max( u, v * v * 0.55 + v * 0.45 );
			h = 0.040 * ( 1.0 - u * u * u ) * ( 0.5 + 0.5 * v ) - 0.022 * v * v * v + 0.007 * smoothstep( 0.60, 0.88, e ) * smoothstep( 0.15, 0.5, v );
		} else if ( kind > 1.5 && kind < 2.5 ) h = 0.028 * sqrt( clamp( v * ( 1.02 - v ) * 4.0, 0.0, 1.0 ) ) - 0.004 * ( 1.0 - smoothstep( 0.0, 0.12, abs( u - 0.52 ) ) ) - 0.02 * u * u * u * u;
		else if ( kind > 2.5 ) h = 0.007 * sin( vTile.x * 25.0 + v * 2.0 );
		// 멀리서 한 비늘이 몇 점밖에 안 되면 자글거리므로 눕힌다
		h *= vBig * ( 1.0 - smoothstep( 0.05, 0.22, max( fwidth( vTile.x ), fwidth( vTile.y ) ) ) );
		vec3 sx = dFdx( - vViewPosition );
		vec3 sy = dFdy( - vViewPosition );
		vec3 r1 = cross( sy, normal );
		vec3 r2 = cross( normal, sx );
		float det = dot( sx, r1 ) * faceDirection;
		vec3 grad = sign( det ) * ( dFdx( h ) * r1 + dFdy( h ) * r2 );
		normal = normalize( abs( det ) * normal - grad );
	}`,
      roughnessmap_fragment: head
        ? `@
	roughnessFactor = roughnessFactor * 0.86;
	roughnessFactor = mix( roughnessFactor, 0.24, vLook.y );
	diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 1.55, 1.22, 0.62 ), vLook.y );`
        : 'float roughnessFactor = clamp( vLook.x + gRough, 0.05, 1.0 );',
      metalnessmap_fragment: `float metalnessFactor = vLook.y${head ? ' * 0.92' : ''};`,
      emissivemap_fragment: `
	{
		vec3 nB = normalize( vWay );
		vec3 eye = normalize( vViewPosition );
		float rim = pow( 1.0 - clamp( dot( normal, eye ), 0.0, 1.0 ), 3.0 );
		// 초록 비늘에만 도는 옥빛 테
		float jade = smoothstep( 0.0, 0.10, diffuseColor.g - max( diffuseColor.r, diffuseColor.b * 0.8 ) );
		totalEmissiveRadiance += vec3( 0.03, 0.34, 0.24 ) * rim * jade * 0.8;
		// 아래에서 올라오는 빛
		float high = clamp( ( vAt.y - uClip ) / 0.16, 0.0, 1.0 );
		vec3 glow = fieldAt( vAt.xz ).rgb * uUnder * ( 1.0 - high ) * ( 0.25 + 0.75 * clamp( 0.45 - nB.y, 0.0, 1.0 ) );
		totalEmissiveRadiance += glow * diffuseColor.rgb * 0.55;
		// 꿈틀댈 때 속에서 비치는 빛
		totalEmissiveRadiance += uHeat * vec3( 1.0, 0.60, 0.16 ) * ( rim * 1.1 + 0.07 );
		float e = gEdge;
		totalEmissiveRadiance = mix( totalEmissiveRadiance, mix( vec3( 0.90, 0.38, 0.03 ), vec3( 1.05, 0.62, 0.13 ), e * e ), smoothstep( 0.0, 0.55, e ) );
		diffuseColor.rgb *= 1.0 - 0.9 * smoothstep( 0.0, 0.5, e );
	}`,
    },
  });
  return mat;
}
