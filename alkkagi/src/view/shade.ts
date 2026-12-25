// 그림자. 진짜 그림자 계산 대신 부드러운 얼룩을 깐다: 퀘스트에서 가볍고, 진짜 책상 위에도 그대로 어둡게 비친다.
import * as THREE from 'three';

const BLEND = { transparent: true, depthWrite: false } as const;

/** 돌 그림자 여럿을 한 번에 */
export class StoneShades {
  readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly look: THREE.InstancedBufferAttribute;
  private readonly m = new THREE.Matrix4();

  constructor(max: number) {
    const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('look', this.look);
    this.mesh = new THREE.InstancedMesh(
      g,
      new THREE.ShaderMaterial({
        ...BLEND,
        vertexShader: `
	attribute vec2 look;
	varying vec2 vUv2;
	varying vec2 vLook;
	void main() {
		vUv2 = position.xz;
		vLook = look;
		gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 );
	}`,
        fragmentShader: `
	varying vec2 vUv2;
	varying vec2 vLook; // 짙기, 퍼짐
	void main() {
		// 닿은 자리의 짙은 그늘 + 빛의 반대쪽으로 밀린 옅은 그늘
		float near = 1.0 - smoothstep( 0.42, 0.80, length( vUv2 + 0.03 ) );
		float wide = 1.0 - smoothstep( 0.30, 0.96, length( vUv2 - vec2( 0.13, 0.10 ) ) );
		float a = max( near * 0.62 * ( 1.0 - vLook.y ), wide * 0.46 ) * vLook.x;
		if ( a < 0.004 ) discard;
		gl_FragColor = vec4( 0.10, 0.045, 0.015, a );
		#include <colorspace_fragment>
	}`,
      }),
      max,
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    for (let i = 0; i < max; i++) this.set(i, 0, 0, 0, 0, 0, 0);
  }

  /** wide = 퍼짐 0~1 (떠 있을수록 크게) */
  set(i: number, x: number, y: number, z: number, r: number, dark: number, wide: number): void {
    this.m.makeScale(r, 1, r).setPosition(x, y, z);
    this.mesh.setMatrixAt(i, this.m);
    this.look.setXY(i, dark, wide);
    this.mesh.instanceMatrix.needsUpdate = this.look.needsUpdate = true;
  }
}

/** 네모난 것(판)이 책상에 드리우는 그늘. 짙기는 재질의 uDark */
export function boxShade(w: number, d: number, soft: number, dark: number, round = 0.01): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const [W, D] = [w / 2 + soft * 1.6, d / 2 + soft * 1.6];
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 2, D * 2).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      ...BLEND,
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
		float wide = 1.0 - smoothstep( - uSoft * 0.6, uSoft * 1.2, box( vAt - vec2( uSoft * 0.32, uSoft * 0.26 ) ) );
		float a = max( tight * 0.8, wide * wide * 0.85 ) * uDark;
		if ( a < 0.004 ) discard;
		gl_FragColor = vec4( 0.07, 0.035, 0.015, a );
		#include <colorspace_fragment>
	}`,
    }),
  );
  m.renderOrder = 1;
  return m;
}
