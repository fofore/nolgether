// 친 순간을 크게 보이게: 닿은 자리에서 터지는 빛살, 내리친 풍선의 꼬리.
import * as THREE from 'three';
import { BALL, ballAt, type Match } from '../sim/index.js';

const LINKS = 14;
/** 꼬리의 길이 (초) */
const LONG = 0.2; // 임시값
const { max, min } = Math;

export class Fx {
  readonly group = new THREE.Group();
  private readonly star: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private age = 9;
  private readonly tail: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly pos = new Float32Array(LINKS * 2 * 3);
  private readonly col = new Float32Array(LINKS * 2 * 4);
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();

  constructor() {
    this.star = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: false,
        uniforms: { uAge: { value: 1 }, uHard: { value: 0 }, uSize: { value: 0.1 }, uTurn: { value: 0 } },
        vertexShader: `
	uniform float uSize;
	varying vec2 vAt;
	void main() {
		vAt = position.xy;
		vec4 c = modelViewMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
		c.xy += position.xy * uSize * length( modelMatrix[0].xyz );
		gl_Position = projectionMatrix * c;
	}`,
        fragmentShader: `
	uniform float uAge;
	uniform float uHard;
	uniform float uTurn;
	varying vec2 vAt;
	void main() {
		float r = length( vAt );
		float a = atan( vAt.y, vAt.x ) + uTurn;
		float grow = 1.0 - pow( 1.0 - uAge, 3.0 );
		float fade = 1.0 - uAge;
		// 퍼지는 고리와, 세게 쳤을 때만 뻗는 빛살
		float ring = 1.0 - smoothstep( 0.0, 0.05 + 0.07 * fade, abs( r - 0.72 * grow ) );
		float n = 11.0;
		float cell = abs( fract( a / 6.2831853 * n ) - 0.5 ) * 2.0;
		float len = 0.62 + 0.38 * fract( sin( floor( a / 6.2831853 * n ) * 12.9898 ) * 437.58 );
		// 바깥으로 갈수록 가늘어지는 빛살
		float tip = len * ( 0.55 + 0.45 * grow );
		float root = 0.30 + 0.45 * grow;
		float thin = 0.60 + 0.40 * clamp( ( r - root ) / max( 0.02, tip - root ), 0.0, 1.0 );
		float ray = smoothstep( thin, thin + 0.10 / max( r, 0.2 ) * 0.4, cell ) * smoothstep( root, root + 0.03, r ) * step( r, tip );
		float v = max( ring * mix( 0.55, 0.8, uHard ), ray * uHard ) * fade;
		if ( v < 0.01 ) discard;
		gl_FragColor = vec4( mix( vec3( 1.0, 0.66, 0.20 ), vec3( 1.0, 0.96, 0.80 ), v ), min( 1.0, v * 1.5 ) );
		#include <colorspace_fragment>
	}`,
      }),
    );
    this.star.renderOrder = 8;
    this.star.visible = false;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i < LINKS - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(index);
    this.tail = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.tail.renderOrder = 5;
    this.star.frustumCulled = this.tail.frustumCulled = false;
    this.tail.visible = false;
    this.group.add(this.tail, this.star);
  }

  burst(at: THREE.Vector3, power: number, hard: boolean): void {
    this.age = 0;
    this.star.position.copy(at);
    this.star.material.uniforms['uHard']!.value = hard ? 1 : 0;
    this.star.material.uniforms['uSize']!.value = hard ? 0.23 : 0.09 + 0.05 * power;
    this.star.material.uniforms['uTurn']!.value = Math.random() * 6;
  }

  /** t = 풍선이 보이는 때, eye = 눈의 자리 (코트에서 본 것) */
  update(dt: number, m: Match, t: number, eye: THREE.Vector3): void {
    this.age += dt * (this.star.material.uniforms['uHard']!.value ? 3.4 : 4.6);
    this.star.visible = this.age < 1;
    this.star.material.uniforms['uAge']!.value = min(1, this.age);

    const f = m.flight;
    const since = t - f.start;
    const show = m.phase === 'rally' && !m.held && f.kind === 'smash' && since > 0 && since < 0.6;
    this.tail.visible = show;
    if (!show) return;
    this.eye.copy(eye);
    const fade = min(1, (0.6 - since) / 0.25);
    for (let i = 0; i < LINKS; i++) {
      const k = i / (LINKS - 1);
      const at = max(f.start, t - k * LONG);
      ballAt(m, at, this.a);
      ballAt(m, at + 0.01, this.b).sub(this.a);
      this.side.subVectors(this.eye, this.a).cross(this.b).normalize().multiplyScalar(BALL.r * 0.86 * (1 - k * 0.75));
      const o = i * 6;
      this.pos[o] = this.a.x + this.side.x;
      this.pos[o + 1] = this.a.y + this.side.y;
      this.pos[o + 2] = this.a.z + this.side.z;
      this.pos[o + 3] = this.a.x - this.side.x;
      this.pos[o + 4] = this.a.y - this.side.y;
      this.pos[o + 5] = this.a.z - this.side.z;
      for (let j = 0; j < 2; j++) {
        const c = (i * 2 + j) * 4;
        this.col[c] = 1;
        this.col[c + 1] = 0.72;
        this.col[c + 2] = 0.5;
        this.col[c + 3] = 0.75 * (1 - k) * fade;
      }
    }
    this.tail.geometry.getAttribute('position').needsUpdate = true;
    this.tail.geometry.getAttribute('color').needsUpdate = true;
  }
}
