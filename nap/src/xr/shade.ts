// 책상에 닿은 그늘. 진짜 책상 위에 옅게 어두워지는 얼룩을 깐다 (알까기의 shade.ts와 같은 방식).
import * as THREE from 'three';

/** 네모난 것이 드리우는 그늘. 길이는 미터, round = 모서리의 둥글기 */
export function shade(w: number, d: number, soft: number, dark: number, round: number): THREE.Mesh {
  const [W, D] = [w / 2 + soft * 1.6, d / 2 + soft * 1.6];
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 2, D * 2).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uHalf: { value: new THREE.Vector2(w / 2, d / 2) }, uSoft: { value: soft }, uDark: { value: dark }, uRound: { value: round } },
      vertexShader: `
	varying vec2 vAt;
	void main() {
		vAt = position.xz;
		gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
	}`,
      fragmentShader: `
	uniform vec2 uHalf;
	uniform float uSoft;
	uniform float uDark;
	uniform float uRound;
	varying vec2 vAt;
	float box( vec2 p ) {
		vec2 q = abs( p ) - uHalf + uRound;
		return length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - uRound;
	}
	void main() {
		float tight = 1.0 - smoothstep( -0.004, uSoft * 0.35, box( vAt ) );
		float wide = 1.0 - smoothstep( - uSoft * 0.6, uSoft * 1.2, box( vAt - vec2( uSoft * 0.30, - uSoft * 0.20 ) ) );
		float a = max( tight * 0.8, wide * wide * 0.8 ) * uDark;
		if ( a < 0.004 ) discard;
		gl_FragColor = vec4( 0.07, 0.035, 0.015, a );
		#include <colorspace_fragment>
	}`,
    }),
  );
  m.renderOrder = 1;
  return m;
}
