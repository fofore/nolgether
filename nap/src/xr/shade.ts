// 책상에 닿은 그늘. 진짜 책상 위에 옅게 어두워지는 얼룩을 깐다 (알까기의 shade.ts와 같은 방식).
import * as THREE from 'three';

/** 네모난 것이 드리우는 그늘. 길이는 미터, round = 모서리의 둥글기. 누우면 lean으로 */
export function shade(w: number, d: number, soft: number, dark: number, round: number): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uHalf: { value: new THREE.Vector2(w / 2, d / 2) }, uSoft: { value: soft }, uDark: { value: dark }, uRound: { value: round }, uLean: { value: new THREE.Vector4(0, 1, 0, 0) } },
      vertexShader: `
	uniform vec2 uHalf;
	uniform float uSoft;
	varying vec2 vAt;
	void main() {
		vAt = position.xz * ( uHalf + uSoft * 1.6 );
		gl_Position = projectionMatrix * modelViewMatrix * vec4( vAt.x, 0.0, vAt.y, 1.0 );
	}`,
      fragmentShader: `
	uniform vec2 uHalf;
	uniform float uSoft;
	uniform float uDark;
	uniform float uRound;
	/** 바닥이 들린 쪽, 책상에 닿은 데까지, 들린 만큼 (탄젠트) */
	uniform vec4 uLean;
	varying vec2 vAt;
	float box( vec2 p ) {
		vec2 q = abs( p ) - uHalf + uRound;
		return length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - uRound;
	}
	void main() {
		// 이 자리의 책상에서 바구니까지의 높이: 닿은 데는 또렷하고, 들린 데와 뒤로 넘어간 데는 옅고 흐리다
		float s = dot( vAt, uLean.xy ) - uLean.z;
		float high = uLean.w > 0.0 ? ( s > 0.0 ? s * uLean.w : - s / uLean.w ) : 0.0;
		float blur = min( uSoft * 0.95, high * 0.5 );
		float tight = 1.0 - smoothstep( -0.004 - blur * 1.5, uSoft * 0.35 + blur, box( vAt ) );
		float wide = 1.0 - smoothstep( - uSoft * 0.6 - blur, uSoft * 1.2 + blur * 0.3, box( vAt - vec2( uSoft * 0.30, - uSoft * 0.20 ) ) );
		float a = max( tight * 0.8, wide * wide * 0.8 ) * uDark * ( 0.15 + 0.85 * exp( - high * 11.0 ) );
		if ( a < 0.004 ) discard;
		gl_FragColor = vec4( 0.07, 0.035, 0.015, a );
		#include <colorspace_fragment>
	}`,
    }),
  );
  m.renderOrder = 1;
  return m;
}
