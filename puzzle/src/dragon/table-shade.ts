// 판 밑의 책상. 보통 화면에서는 어두운 책상에 은은한 빛, 혼합현실에서는 진짜 책상 위의 그늘만.
import * as THREE from 'three';
import { BOARD, HALF_D, HALF_W } from './numbers.ts';

export class TableShade {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor() {
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 3.4).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uHalf: { value: new THREE.Vector2(HALF_W + BOARD.rim, HALF_D + BOARD.rim) }, uReal: { value: 0 }, uDark: { value: 1 } },
        vertexShader: `
	varying vec2 vAt;
	void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
        fragmentShader: `
	uniform vec2 uHalf;
	uniform float uReal;
	uniform float uDark;
	varying vec2 vAt;
	float box( vec2 p ) { vec2 q = abs( p ) - uHalf + 0.03; return length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - 0.03; }
	void main() {
		float tight = 1.0 - smoothstep( -0.004, 0.02, box( vAt ) );
		float wide = 1.0 - smoothstep( -0.03, 0.075, box( vAt - vec2( 0.018, 0.014 ) ) );
		float a = max( tight * 0.8, wide * wide * 0.85 ) * 0.85;
		// 어두운 책상: 판 둘레로만 빛이 고인다
		float pool = exp( - dot( vAt, vAt ) * 5.0 ) - 0.0001;
		vec3 table = vec3( 0.0510, 0.0627, 0.0667 ) + vec3( 0.030, 0.043, 0.042 ) * pool;
		float g = fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5;
		vec3 c = mix( table, vec3( 0.012, 0.015, 0.016 ), a ) + g / 255.0;
		gl_FragColor = mix( vec4( c, 1.0 ), vec4( 0.0, 0.0, 0.0, a * uDark ), uReal );
		if ( gl_FragColor.a < 0.004 ) discard;
	}`,
      }),
    );
    this.mesh.position.y = 0.0006;
    this.mesh.renderOrder = -1;
  }
  /** 진짜 책상 위 그늘의 짙기 0~1 */
  dark(k: number): void {
    this.mesh.material.uniforms['uDark']!.value = k;
  }
  real(on: boolean): void {
    this.mesh.material.uniforms['uReal']!.value = on ? 1 : 0;
  }
}
