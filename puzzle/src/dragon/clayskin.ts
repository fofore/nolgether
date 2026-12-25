// 판과 동물의 재질. 빛 지도를 읽고, 동물은 신나면 표정이 바뀌고 속에서부터 빛난다.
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
/** 용의 그림자. uHush: 용이 나는 동안 판 전체의 빛이 낮아져 용과 빛이 도드라진다 */
const SHADE = `
	{
		float sh = ( 1.0 - clamp( fieldAt( vAt.xz ).a, 0.0, 0.85 ) ) * uHush;
		reflectedLight.directDiffuse *= sh;
		reflectedLight.directSpecular *= sh;
		reflectedLight.indirectDiffuse *= sh;
		reflectedLight.indirectSpecular *= mix( 1.0, sh, 0.8 );
	}`;

/** 여럿을 한 번에 그리는 찰흙. alive면 aState = [신남, 빛남, 눈 감음, 눈길], aEye = [눈의 높이, 눈인가] */
export function claySkin(shared: Shared, alive: boolean): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, vertexColors: true });
  patch(mat, alive ? 'clay-alive' : 'clay', shared as unknown as Uniforms, {
    vertexTop: `
	attribute vec3 aLook;
	${alive ? 'attribute vec4 aState; attribute vec2 aEye; attribute vec3 aJoy; attribute vec4 aOver; varying float vGlow; varying vec4 vOver;' : ''}
	varying vec3 vLook;
	varying vec3 vAt;
	varying vec3 vWay;`,
    vertex: {
      begin_vertex: `@
	${alive ? 'transformed += aJoy * aState.x;\n	transformed.y = mix( transformed.y, aEye.x - 0.012, aEye.y * aState.z * 0.88 );\n	transformed.x += aEye.y * aState.w * 0.022;' : ''}
	vLook = aLook;
	#ifdef USE_INSTANCING
		vAt = ( instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
		vWay = mat3( instanceMatrix ) * objectNormal;
	#else
		vAt = transformed;
		vWay = objectNormal;
	#endif
	${alive ? 'vGlow = aState.y; vOver = aOver;' : ''}`,
    },
    fragmentTop: `${TOP}
	${alive ? 'varying float vGlow; varying vec4 vOver;' : ''}`,
    fragment: {
      color_fragment: `diffuseColor.rgb *= vColor.rgb * vColor.rgb;${alive ? '\n	diffuseColor.rgb = mix( diffuseColor.rgb, vOver.rgb * vOver.rgb, smoothstep( -0.02, 0.02 + fwidth( vOver.a ), vOver.a ) );' : ''}`,
      roughnessmap_fragment: 'float roughnessFactor = vLook.x;',
      metalnessmap_fragment: 'float metalnessFactor = vLook.y;',
      emissivemap_fragment: `${LIT}
	totalEmissiveRadiance += diffuseColor.rgb * vLook.z;
	${
    alive
      ? `if ( vGlow > 0.0 ) {
		// 제 빛깔로 속에서부터 빛나고, 둘레는 금빛으로 번진다. 눈과 입은 그대로 보여 웃는 얼굴이 남는다
		float edge = 1.0 - clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );
		vec3 lit = diffuseColor.rgb * 1.25 + vec3( 0.12, 0.08, 0.025 ) * smoothstep( 0.05, 0.3, max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) ) - 0.12 ) + vec3( 1.0, 0.74, 0.32 ) * edge * edge * 1.1;
		totalEmissiveRadiance = mix( totalEmissiveRadiance, lit, vGlow );
		diffuseColor.rgb *= 1.0 - 0.75 * vGlow;
	}`
      : ''
  }`,
      aomap_fragment: SHADE,
    },
  });
  return mat;
}
