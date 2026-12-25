// 판과 동물의 재질. 불빛 지도를 읽고, 동물은 타면서 사라진다.
import * as THREE from 'three';
import { FIELD_GLSL } from './field.ts';
import { patch, type Shared, type Uniforms } from './skin.ts';

const LIT = `
	{
		vec3 nB = normalize( vWay );
		totalEmissiveRadiance += diffuseColor.rgb * fieldLight( vAt.xz, nB, 0.35 ) * fieldFade( vAt.y );
	}`;
const TOP = `${FIELD_GLSL}
	float fieldFade( float y ) { return clamp( 1.0 - ( y - 0.02 ) * 6.0, 0.35, 1.0 ); }
	uniform sampler3D uNoise;
	uniform float uTime;
	uniform float uHush;
	varying vec3 vLook;
	varying vec3 vAt;
	varying vec3 vWay;`;
/** 용의 그림자. uHush: 용이 나는 동안 판 전체의 빛이 낮아져 불과 용이 도드라진다 */
const SHADE = `
	{
		float sh = ( 1.0 - clamp( fieldAt( vAt.xz ).a, 0.0, 0.85 ) ) * uHush;
		reflectedLight.directDiffuse *= sh;
		reflectedLight.directSpecular *= sh;
		reflectedLight.indirectDiffuse *= sh;
		reflectedLight.indirectSpecular *= mix( 1.0, sh, 0.8 );
	}`;

/** 여럿을 한 번에 그리는 찰흙. burn이면 aBurn = [탄 정도, 씨앗, 그을음] */
export function claySkin(shared: Shared, burn: boolean): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, vertexColors: true });
  patch(mat, burn ? 'clay-burn' : 'clay', shared as unknown as Uniforms, {
    vertexTop: `
	attribute vec3 aLook;
	${burn ? 'attribute vec3 aBurn; attribute vec4 aOver; varying vec3 vBurn; varying vec3 vMe; varying vec4 vOver;' : ''}
	varying vec3 vLook;
	varying vec3 vAt;
	varying vec3 vWay;`,
    vertex: {
      begin_vertex: `@
	vLook = aLook;
	#ifdef USE_INSTANCING
		vAt = ( instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
		vWay = mat3( instanceMatrix ) * objectNormal;
	#else
		vAt = transformed;
		vWay = objectNormal;
	#endif
	${burn ? 'vBurn = aBurn; vMe = position; vOver = aOver;' : ''}`,
    },
    fragmentTop: `${TOP}
	${burn ? 'varying vec3 vBurn; varying vec3 vMe; varying vec4 vOver; float gEdge = 0.0;' : ''}`,
    fragment: {
      clipping_planes_fragment: burn
        ? `
	if ( vBurn.x > 0.0 ) {
		// 불이 닿은 아래쪽부터 위로 타 들어간다
		float n = texture( uNoise, vMe * 0.85 + vBurn.y ).r * 0.7 + texture( uNoise, vMe * 2.3 + vBurn.y ).g * 0.3;
		float at = n * 0.62 + clamp( vMe.y, 0.0, 1.2 ) * 0.42;
		float cut = vBurn.x * 1.12 - 0.04;
		if ( at < cut ) discard;
		gEdge = 1.0 - smoothstep( 0.0, 0.17, at - cut );
	}`
        : '',
      color_fragment: `diffuseColor.rgb *= vColor.rgb * vColor.rgb;${burn ? '\n	diffuseColor.rgb = mix( diffuseColor.rgb, vOver.rgb * vOver.rgb, smoothstep( -0.02, 0.02 + fwidth( vOver.a ), vOver.a ) );\n	diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.10, 0.05, 0.03 ), clamp( vBurn.z, 0.0, 1.0 ) );' : ''}`,
      roughnessmap_fragment: 'float roughnessFactor = vLook.x;',
      metalnessmap_fragment: 'float metalnessFactor = vLook.y;',
      emissivemap_fragment: `${LIT}
	totalEmissiveRadiance += diffuseColor.rgb * vLook.z;
	${
    burn
      ? `if ( gEdge > 0.0 ) {
		totalEmissiveRadiance = mix( totalEmissiveRadiance, mix( vec3( 0.55, 0.028, 0.003 ), vec3( 1.0, 0.27, 0.022 ), gEdge * gEdge ), smoothstep( 0.0, 0.5, gEdge ) );
		diffuseColor.rgb *= 1.0 - gEdge;
	}`
      : ''
  }`,
      aomap_fragment: SHADE,
    },
  });
  return mat;
}
