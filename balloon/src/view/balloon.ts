// 풍선: 반들거리고 살짝 비치는 고무. 맞으면 눌렸다 펴지며 출렁이고, 손끝이 닿은 곳은 옴폭 들어간다.
// 옅은 줄무늬 네 가닥이 꼭대기에서 매듭으로 내려온다: 어느 쪽으로 얼마나 도는지 보인다.
// 모양은 꼭짓점 셰이더가 그때그때 만든다: 아래로 갸름한 공 + 납작해짐 + 물결 + 눌린 자국. 매듭도 한 덩어리라 한 번에 그린다.
import * as THREE from 'three';
import { BALL } from '../sim/index.js';

export const CORAL = 0xff5638;
/** 줄무늬 */
const PALE = 0xffbf9c; // 임시값
/** 회전을 다 걸었을 때 도는 빠르기 (1초에 몇 라디안). 이보다 빠르면 줄무늬가 거꾸로 도는 것처럼 보인다 */
const WHIRL = 17; // 임시값

const BEND = `
	attribute float knot;
	uniform vec3 uAxis;
	uniform vec3 uPress;
	uniform float uSquash;
	uniform float uDent;
	uniform float uWave;
	uniform float uPhase;
	uniform float uSize;
	varying vec3 vRub;
	vec3 bend( vec3 n ) {
		vec3 p = n;
		float low = smoothstep( 0.25, -1.0, n.y );
		p.xz *= 1.0 - 0.20 * low * low;
		p.y -= 0.13 * low * low * low;
		p.y += 0.02;
		p += n * uWave * sin( 6.0 * acos( clamp( dot( n, uAxis ), -1.0, 1.0 ) ) - uPhase );
		// 손끝에 눌린 자국: 가운데가 들어가고 둘레가 살짝 부푼다
		float c = 1.0 - dot( n, uPress );
		p -= uPress * uDent * ( exp( - c * 11.0 ) - 0.16 * exp( - c * 2.6 ) );
		float a = dot( p, uAxis );
		p = ( p - uAxis * a ) * ( 1.0 + 0.55 * uSquash ) + uAxis * a * ( 1.0 - uSquash );
		return p;
	}`;

function geometry(): THREE.BufferGeometry {
  const ball = new THREE.SphereGeometry(1, 44, 30);
  // 매듭: 잘록한 목과 도르르 말린 끝
  const neck = new THREE.LatheGeometry([[0.0, -0.215], [0.05, -0.212], [0.085, -0.19], [0.092, -0.165], [0.07, -0.145], [0.036, -0.12], [0.032, -0.09], [0.05, -0.05], [0.11, 0.005], [0.2, 0.04]].map(([x, y]) => new THREE.Vector2(x, y)), 14); // prettier-ignore
  const parts = [ball, neck];
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal'] as const) {
    const all = parts.flatMap((p) => [...(p.getAttribute(name).array as Float32Array)]);
    g.setAttribute(name, new THREE.Float32BufferAttribute(all, 3));
  }
  const n0 = ball.getAttribute('position').count;
  const flag = new Float32Array(n0 + neck.getAttribute('position').count).fill(1, n0);
  g.setAttribute('knot', new THREE.BufferAttribute(flag, 1));
  g.setIndex([...ball.index!.array, ...[...neck.index!.array].map((i) => i + n0)]);
  return g;
}

const { exp, max, min, sin } = Math;

export class BalloonView {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  /** 칠 수 있을 때 둘레의 빛 */
  private readonly halo: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly u = {
    uAxis: { value: new THREE.Vector3(0, 1, 0) },
    uPress: { value: new THREE.Vector3(0, 1, 0) },
    uSquash: { value: 0 },
    uDent: { value: 0 },
    uWave: { value: 0 },
    uPhase: { value: 0 },
    uSize: { value: BALL.r },
    uGlow: { value: 0 },
    uHalf: { value: 0 },
    uPale: { value: new THREE.Color(PALE) },
  };
  /** 누르기와 출렁임의 용수철: 크기와 빠르기 */
  private squash = 0;
  private rate = 0;
  private wave = 0;
  private dent = 0;
  private press = 0;
  /** 방(코트)에서 본 눌린 쪽 */
  private readonly axis = new THREE.Vector3(0, 1, 0);
  private readonly poke = new THREE.Vector3(0, 0, 1);
  private readonly lean = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  /** 고무가 돌아간 모습과, 도는 축 곱하기 빠르기 (코트에서 본 것) */
  private readonly turned = new THREE.Quaternion();
  private readonly whirl = new THREE.Vector3();
  /** 회전을 걸고 날아가는 중. 받거나 떨어지면 서서히 멎고 바로 선다 */
  private whirling = false;
  private twirl = 0.35;
  private readonly up = new THREE.Vector3();
  private glow = 0;
  private time = 0;
  private size = 1;

  constructor() {
    const m = new THREE.MeshPhysicalMaterial({ color: CORAL, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.75, transparent: true });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\n${BEND}`)
        .replace(
          '#include <beginnormal_vertex>',
          `
	vec3 bent;
	vec3 objectNormal;
	vRub = position;
	if ( knot > 0.5 ) {
		vRub = vec3( 0.0, -1.0, 0.0 );
		bent = bend( vec3( 0.0, -1.0, 0.0 ) ) + position;
		objectNormal = normal;
	} else {
		// 모양이 바뀐 겉의 방향은 바로 곁의 두 점으로
		vec3 n = normalize( position );
		vec3 t = normalize( abs( n.y ) < 0.9 ? cross( n, vec3( 0.0, 1.0, 0.0 ) ) : cross( n, vec3( 1.0, 0.0, 0.0 ) ) );
		vec3 b = cross( n, t );
		bent = bend( n );
		objectNormal = normalize( cross( bend( normalize( n + t * 0.03 ) ) - bent, bend( normalize( n + b * 0.03 ) ) - bent ) );
		if ( dot( objectNormal, n ) < 0.0 ) objectNormal = - objectNormal;
	}`,
        )
        .replace('#include <begin_vertex>', 'vec3 transformed = bent * uSize;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uGlow;\nuniform float uHalf;\nuniform vec3 uPale;\nvarying vec3 vRub;')
        .replace(
          '#include <color_fragment>',
          `
	{
		// 줄무늬: 배에서 넓고 꼭대기와 매듭으로 가며 모인다
		vec3 n = normalize( vRub );
		float wide = max( 0.0001, 1.0 - n.y * n.y );
		float cc = n.x * n.x / wide;
		float four = 8.0 * cc * cc - 8.0 * cc + 1.0;
		float soft = clamp( fwidth( four ), 0.03, 0.5 );
		float line = smoothstep( 0.55 - soft, 0.55 + soft, four );
		line *= smoothstep( 0.012, 0.05, wide );
		diffuseColor.rgb = mix( diffuseColor.rgb, uPale, line * 0.72 );
	}`,
        )
        .replace(
          '#include <opaque_fragment>',
          `
	{
		// 얇은 고무: 가운데는 빛이 비쳐 밝고, 비스듬히 보는 가장자리는 겹쳐 짙다
		vec3 v = normalize( vViewPosition );
		float face = saturate( dot( normal, v ) );
		float edge = 1.0 - face;
		vec3 up = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
		vec3 sun = normalize( ( viewMatrix * vec4( -0.55, 1.15, -0.5, 0.0 ) ).xyz );
		float shade = dot( normal, sun );
		outgoingLight = mix( outgoingLight, outgoingLight * vec3( 0.80, 0.46, 0.44 ), smoothstep( 0.30, 1.0, edge ) );
		outgoingLight *= mix( vec3( 0.80, 0.62, 0.62 ), vec3( 1.0 ), smoothstep( -0.75, 0.35, dot( normal, up ) ) );
		// 해를 등진 쪽으로 새어 나오는 빛
		outgoingLight += vec3( 1.0, 0.24, 0.12 ) * ( 0.10 + 0.34 * smoothstep( 0.25, -0.9, shade ) ) * ( 0.35 + 0.65 * face );
		// 겉에 비친 창: 네 칸짜리, 모서리가 둥글다
		vec3 r = reflect( - v, normal );
		vec3 side = normalize( cross( up, sun ) );
		vec3 high = cross( sun, side );
		float ahead = dot( r, sun );
		vec2 q = vec2( dot( r, side ), dot( r, high ) ) / max( ahead, 0.05 );
		vec2 w = abs( q ) - vec2( 0.34, 0.44 );
		float pane = 1.0 - smoothstep( -0.05, 0.05, length( max( w + 0.12, 0.0 ) ) + min( max( w.x, w.y ) + 0.12, 0.0 ) - 0.12 );
		pane *= smoothstep( 0.012, 0.05, abs( q.x ) ) * smoothstep( 0.012, 0.05, abs( q.y + 0.04 ) ) * step( 0.05, ahead );
		outgoingLight += vec3( 1.0, 0.95, 0.88 ) * pane * 0.82;
		// 반대쪽에는 책상에서 올라온 옅은 빛
		outgoingLight += vec3( 1.0, 0.62, 0.42 ) * smoothstep( 0.72, 0.95, edge ) * smoothstep( 0.0, -0.8, shade ) * 0.28;
		outgoingLight += vec3( 1.0, 0.72, 0.30 ) * uGlow * ( 0.16 + 0.75 * pow( edge, 2.2 ) ) * mix( 1.0, smoothstep( 0.1, 0.75, dot( normal, up ) ), uHalf );
		diffuseColor.a = mix( 0.94, 0.99, smoothstep( 0.2, 0.9, edge ) );
	}
	#include <opaque_fragment>`,
        );
    };
    this.mesh = new THREE.Mesh(geometry(), m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;

    this.halo = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uGlow: { value: 0 }, uHalf: { value: 0 }, uTime: { value: 0 }, uR: { value: BALL.r } },
        vertexShader: `
	uniform float uR;
	varying vec2 vAt;
	void main() {
		vAt = position.xy;
		// 언제나 눈을 보고, 풍선에 가리지 않을 만큼 뒤에
		vec4 c = modelViewMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
		float s = length( modelMatrix[0].xyz ) * uR * 1.62;
		c.xyz += normalize( c.xyz ) * s * 0.4;
		c.xy += position.xy * s * 1.06;
		gl_Position = projectionMatrix * c;
	}`,
        fragmentShader: `
	uniform float uGlow;
	uniform float uHalf;
	uniform float uTime;
	varying vec2 vAt;
	void main() {
		float r = length( vAt );
		float a = smoothstep( 1.0, 0.56, r );
		float ray = 0.82 + 0.18 * sin( atan( vAt.y, vAt.x ) * 12.0 + uTime * 2.4 );
		a = a * a * uGlow * mix( ray, 1.0, smoothstep( 0.9, 0.6, r ) );
		a *= mix( 1.0, smoothstep( 0.05, 0.6, vAt.y ), uHalf );
		if ( a < 0.004 ) discard;
		gl_FragColor = vec4( mix( vec3( 1.0, 0.55, 0.12 ), vec3( 1.0, 0.92, 0.62 ), a ), a * 0.95 );
		#include <colorspace_fragment>
	}`,
      }),
    );
    this.halo.frustumCulled = false;
    this.halo.renderOrder = 5;
    this.group.add(this.halo, this.mesh);
  }

  /** 새 풍선 */
  fresh(): void {
    this.squash = this.rate = this.wave = this.dent = this.press = this.glow = 0;
    this.size = 0;
    this.whirling = false;
    this.whirl.set(0, 0, 0);
    this.turned.setFromAxisAngle(Y, Math.random() * 6);
    this.group.visible = true;
  }

  /** 손이 닿아 있는 동안: at = 풍선 가운데에서 닿은 곳 쪽 (길이 1), k = 눌린 정도 0~1. 0이면 뗌 */
  touch(at: THREE.Vector3 | null, k = 1): void {
    if (at) {
      this.poke.copy(at);
      // 바로 이 장면부터 보인다
      this.dent = max(this.dent, 0.36 * k);
      if (!this.press) {
        this.axis.copy(at);
        this.squash = max(this.squash, 0.13 * k);
        this.wave = max(this.wave, 0.02 * k);
        this.u.uPhase.value = 0;
      }
    }
    this.press = at ? k : 0;
  }

  /** (vx, vz) 쪽으로 날아가며 돈다. bend = 휘는 쪽과 정도 -1~1 (코트의 x), dive = 윗 회전 0~1: 앞으로 구른다 */
  roll(vx: number, vz: number, bend: number, dive: number): void {
    const v = Math.hypot(vx, vz) || 1;
    if (Math.abs(bend) + dive < 0.02) return;
    this.whirling = true;
    this.whirl.set((vz / v) * dive, bend * (vz < 0 ? -1 : 1), (-vx / v) * dive).multiplyScalar(WHIRL);
  }
  /** 도는 정도 0~1 */
  get turns(): number {
    return min(1, this.whirl.length() / WHIRL);
  }

  /** (x, y, z) 쪽으로 세게 k만큼 맞았다 */
  hit(dir: THREE.Vector3, k: number): void {
    this.axis.copy(dir).normalize();
    this.squash = max(this.squash, 0.16 + 0.26 * k);
    this.rate = 0;
    this.wave = 0.018 + 0.05 * k;
    this.u.uPhase.value = 0;
    this.whirling = false;
    this.twirl = dir.x >= 0 ? 0.35 : -0.35;
  }

  /** 바닥에 떨어졌다 */
  land(k: number): void {
    this.axis.set(0, 1, 0);
    this.squash = 0.2 + 0.22 * k;
    this.rate = 0;
    this.wave = 0.02 + 0.03 * k;
    this.whirling = false;
  }

  /** 팽팽하게 눌린 채 멈춰 있는 동안의 모습은 그대로 두려고 dt를 줄여 부른다. glow = 내리칠 수 있으면 1, half = 위를 쳐야만 내리칠 수 있으면 (위쪽만 빛난다), v = 풍선의 빠르기 */
  update(dt: number, glow: number, half: boolean, v: THREE.Vector3): void {
    this.time += dt;
    const { u } = this;
    // 고무의 용수철: 한 번 납작해졌다가 길쭉해지며 잦아든다
    const n = 4;
    for (let i = 0; i < n; i++) {
      const d = dt / n;
      this.rate += (-620 * this.squash - 13 * this.rate) * d;
      this.squash += this.rate * d;
    }
    this.wave *= exp(-dt * 5);
    u.uPhase.value += dt * 26;
    this.dent += (0.36 * this.press - this.dent) * (1 - exp(-dt * (this.press ? 40 : 16)));
    this.glow += (glow - this.glow) * (1 - exp(-dt * 14));
    this.size = min(1, this.size + dt * 4);
    if (glow) u.uHalf.value += ((half ? 1 : 0) - u.uHalf.value) * (this.glow < 0.05 ? 1 : 1 - exp(-dt * 14));
    this.turn(dt);
    // 매듭이 움직임에 끌려온다: 날아가는 쪽으로 머리가 기운다
    this.lean.lerp(v, 1 - exp(-dt * 7));
    this.e.set(max(-0.7, min(0.7, this.lean.z * 0.34)), 0, max(-0.7, min(0.7, -this.lean.x * 0.34)));
    this.q.setFromEuler(this.e);
    this.mesh.quaternion.copy(this.q).multiply(this.turned);
    this.q.copy(this.mesh.quaternion).invert();
    u.uAxis.value.copy(this.axis).applyQuaternion(this.q);
    u.uPress.value.copy(this.poke).applyQuaternion(this.q);
    u.uSquash.value = max(-0.28, min(0.46, this.squash));
    u.uDent.value = this.dent;
    u.uWave.value = this.wave;
    const beat = 0.8 + 0.2 * sin(this.time * 9);
    u.uGlow.value = this.glow * beat;
    this.halo.visible = this.glow > 0.02;
    this.halo.material.uniforms['uGlow']!.value = this.glow * beat;
    this.halo.material.uniforms['uHalf']!.value = u.uHalf.value;
    this.halo.material.uniforms['uTime']!.value = this.time;
    const s = this.size;
    this.group.scale.setScalar(s < 1 ? s * (2 - s) * (1 + 0.12 * sin(s * Math.PI)) : 1);
  }

  private turn(dt: number): void {
    const { turned, whirl, up } = this;
    whirl.multiplyScalar(exp(-dt * (this.whirling ? 0.15 : 4)));
    const fast = whirl.length();
    if (fast > 0.01) turned.premultiply(STEP.setFromAxisAngle(AXIS.copy(whirl).divideScalar(fast), fast * dt));
    turned.premultiply(STEP.setFromAxisAngle(Y, this.twirl * dt));
    // 매듭이 무거워서 바로 선다. 구르는 동안에는 빼고
    up.copy(Y).applyQuaternion(turned);
    const tilt = Math.acos(max(-1, min(1, up.y)));
    if (tilt > 0.001 && Math.hypot(whirl.x, whirl.z) < 5) {
      AXIS.crossVectors(up, Y);
      if (AXIS.lengthSq() < 1e-6) AXIS.set(1, 0, 0);
      turned.premultiply(STEP.setFromAxisAngle(AXIS.normalize(), tilt * (1 - exp(-dt * 3.5))));
    }
    turned.normalize();
  }

  /** 납작해진 만큼 가운데가 바닥으로 내려온다 */
  get sink(): number {
    return max(0, this.squash) * this.axis.y * this.axis.y * BALL.r;
  }

  /** 시험할 때: 지금 얼마나 눌려 있는지 */
  get state(): { squash: number; dent: number; glow: number } {
    return { squash: this.squash, dent: this.dent, glow: this.glow };
  }
}
const STEP = new THREE.Quaternion();
const AXIS = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);
