// 잠결의 작은 것들: 솜, 깃털, 별, z, 콧방울, 은은한 빛, 점수 글. 모두 자리와 두께가 있는 것이라 옆에서 봐도 그대로다.
import * as THREE from 'three';
import { EYE, LIGHT, SHINE, type Shared } from './light.ts';

type Kind = 'puff' | 'feather' | 'star' | 'zed' | 'bubble' | 'glow' | 'bead';
const MOST: Record<Kind, number> = { puff: 160, feather: 48, star: 64, zed: 16, bubble: 16, glow: 12, bead: 96 };

const VERT = `
	${LIGHT}
	${EYE}
	attribute vec4 aTint;
	varying vec3 vN;
	varying vec3 vP;
	varying vec3 vSee;
	varying vec4 vTint;
	varying vec2 vUv;
	varying float vSun;
	void main() {
		vTint = aTint;
		vUv = uv;
		vec4 w = instanceMatrix * vec4( position, 1.0 );
		#ifdef GLOW
			// 늘 보는 사람을 향하는 부드러운 빛
			vec4 v = modelViewMatrix * vec4( instanceMatrix[3].xyz, 1.0 );
			v.xy += position.xy * length( instanceMatrix[0].xyz ) * length( modelViewMatrix[0].xyz );
			gl_Position = projectionMatrix * v;
		#else
			vP = w.xyz;
			vN = normalize( mat3( instanceMatrix ) * normal );
			vSee = eyeAt( modelViewMatrix ) - vP;
			gl_Position = projectionMatrix * modelViewMatrix * w;
		#endif
	}`;
const FRAG = `
	${LIGHT}
	${SHINE}
	varying vec3 vN;
	varying vec3 vP;
	varying vec3 vSee;
	varying vec4 vTint;
	varying vec2 vUv;
	void main() {
		#ifdef GLOW
			float d = length( vUv - 0.5 ) * 2.0;
			float k = max( 0.0, 1.0 - d );
			gl_FragColor = vec4( vTint.rgb * vTint.a * k * k * ( 0.6 + 0.4 * k ), 0.0 );
			#include <colorspace_fragment>
			return;
		#endif
		vec3 n = normalize( vN );
		vec3 e = normalize( vSee );
		#ifdef BUBBLE
			float f = pow( 1.0 - abs( dot( n, e ) ), 2.2 );
			float s = pow( max( 0.0, dot( n, normalize( SUN + e ) ) ), 60.0 );
			vec3 c = mix( vec3( 0.75, 0.93, 1.0 ), vec3( 1.0, 0.82, 0.93 ), n.y * 0.5 + 0.5 );
			gl_FragColor = vec4( c * ( 0.55 + f ) + s * 1.5, ( 0.13 + f * 0.75 + s ) * vTint.a );
		#elif defined( BEAD )
			gl_FragColor = vec4( vTint.rgb * ( 0.8 + 0.35 * n.y ), vTint.a );
		#else
			vec3 c = vTint.rgb;
			#ifdef SELF
				vec3 lit = c * ( 0.75 + 0.55 * max( 0.0, dot( n, SUN ) ) );
			#else
				vec3 lit = cloth( c, faceforward( n, - e, n ), pane( vP ), 1.0, 0.6 ) + c * pow( 1.0 - abs( dot( n, e ) ), 2.0 ) * 0.5;
			#endif
			gl_FragColor = vec4( lit, 1.0 );
			#include <tonemapping_fragment>
		#endif
		#include <colorspace_fragment>
	}`;

function lump(): THREE.BufferGeometry {
  // 솜뭉치: 울퉁불퉁한 공
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.getAttribute('position');
  const v = new THREE.Vector3();
  const n = g.getAttribute('normal');
  const lobes = Array.from({ length: 9 }, (_, i) => new THREE.Vector3().setFromSphericalCoords(1, Math.acos(1 - (2 * (i + 0.5)) / 9), i * 2.4));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let d = 0;
    const pull = new THREE.Vector3();
    for (const l of lobes) {
      const k = Math.max(0, v.dot(l) - 0.72) / 0.28;
      if (k > d) {
        d = k;
        pull.copy(l);
      }
    }
    p.setXYZ(i, v.x * (0.78 + 0.22 * Math.sqrt(d)), v.y * (0.78 + 0.22 * Math.sqrt(d)), v.z * (0.78 + 0.22 * Math.sqrt(d)));
    v.addScaledVector(v.clone().sub(pull), 0.9 * (d > 0 ? 1 : 0)).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
function quill(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 2.4, 4, 12);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / 1.2;
    const w = Math.sqrt(Math.max(0, 1 - t * t)) * (0.75 - t * 0.2);
    const x = p.getX(i) * w;
    p.setXYZ(i, x + t * t * 0.18, p.getY(i), Math.abs(x) * -0.4 + t * t * 0.3);
  }
  g.computeVertexNormals();
  return g;
}
function star(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? 0.56 : 1;
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.16, bevelSize: 0.16, bevelSegments: 3 }).translate(0, 0, -0.1);
}
function zed(): THREE.BufferGeometry {
  const path = new THREE.CurvePath<THREE.Vector3>();
  const at = [[-0.55, 0.6], [0.5, 0.6], [-0.5, -0.6], [0.55, -0.6]].map(([x, y]) => new THREE.Vector3(x, y, 0));
  for (let i = 0; i < 3; i++) path.add(new THREE.LineCurve3(at[i]!, at[i + 1]!));
  return new THREE.TubeGeometry(path as unknown as THREE.Curve<THREE.Vector3>, 48, 0.17, 8, false);
}

/** 한 종류를 한 번에 */
class Swarm {
  readonly mesh: THREE.InstancedMesh;
  private readonly tint: THREE.InstancedBufferAttribute;
  private n = 0;
  private readonly most: number;
  constructor(g: THREE.BufferGeometry, most: number, shared: Shared, defines: Record<string, number>, o: Partial<THREE.ShaderMaterialParameters> = {}) {
    this.most = most;
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aTint', this.tint);
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ uniforms: shared, vertexShader: VERT, fragmentShader: FRAG, defines, ...o }), most);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
  }
  begin(): void {
    this.n = 0;
  }
  put(m: THREE.Matrix4, c: THREE.Color, a: number): void {
    if (this.n >= this.most) return;
    this.mesh.setMatrixAt(this.n, m);
    this.tint.setXYZW(this.n++, c.r, c.g, c.b, a);
  }
  end(): void {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n) this.mesh.instanceMatrix.needsUpdate = this.tint.needsUpdate = true;
  }
}

interface Bit {
  kind: Kind;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  size: number;
  turn: number;
  spin: number;
  age: number;
  life: number;
  color: THREE.Color;
  /** 멈추려는 힘, 떠오르는 힘 */
  drag: number;
  lift: number;
}
interface Word { sprite: THREE.Sprite; canvas: HTMLCanvasElement; age: number; life: number; x: number; y: number; size: number }

const COTTON = new THREE.Color(0xfff4e4);
const GOLD = new THREE.Color(0xffd98a);

export class Effects {
  readonly group = new THREE.Group();
  less = false;
  private readonly swarms: Record<Kind, Swarm>;
  private bits: Bit[] = [];
  private readonly words: Word[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly e = new THREE.Euler();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor(shared: Shared) {
    const cut = { transparent: true, depthWrite: false } as const;
    this.swarms = {
      puff: new Swarm(lump(), MOST.puff, shared, {}),
      feather: new Swarm(quill(), MOST.feather, shared, {}, { side: THREE.DoubleSide }),
      star: new Swarm(star(), MOST.star, shared, { SELF: 1 }),
      zed: new Swarm(zed(), MOST.zed, shared, { SELF: 1 }),
      bubble: new Swarm(new THREE.SphereGeometry(1, 20, 14), MOST.bubble, shared, { BUBBLE: 1 }, cut),
      glow: new Swarm(new THREE.PlaneGeometry(2, 2), MOST.glow, shared, { GLOW: 1 }, { ...cut, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }),
      bead: new Swarm(new THREE.SphereGeometry(1, 8, 6), MOST.bead, shared, { BEAD: 1 }, { ...cut, depthTest: false }),
    };
    const order: Record<Kind, number> = { puff: 0, feather: 0, star: 0, zed: 0, glow: 5, bubble: 6, bead: 7 };
    for (const [k, s] of Object.entries(this.swarms)) {
      s.mesh.renderOrder = order[k as Kind];
      this.group.add(s.mesh);
    }
    for (let i = 0; i < 6; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 224;
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
      sprite.visible = false;
      sprite.renderOrder = 9;
      this.words.push({ sprite, canvas, age: 1, life: 0, x: 0, y: 0, size: 1 });
      this.group.add(sprite);
    }
  }

  /** 두 눈으로 볼 때: 뒤에 있는 점이 앞의 것에 덧그려지면 눈이 어긋난다 */
  solid(on: boolean): void {
    (this.swarms.bead.mesh.material as THREE.Material).depthTest = on;
  }

  clear(): void {
    this.bits = [];
    for (const w of this.words) w.age = w.life = 0;
  }
  begin(): void {
    for (const s of Object.values(this.swarms)) s.begin();
  }
  /** 이번 장면에만 하나 그린다 */
  put(kind: Kind, x: number, y: number, z: number, sx: number, sy = sx, sz = sx, color = COTTON, a = 1, turn = 0, tip = 0): void {
    this.e.set(tip, 0, turn);
    this.swarms[kind].put(this.m.compose(this.v.set(x, y, z), this.q.setFromEuler(this.e), this.s.set(sx, sy, sz)), color, a);
  }

  private add(b: Partial<Bit> & Pick<Bit, 'kind' | 'x' | 'y' | 'z' | 'size' | 'life'>): void {
    if (this.bits.length < 260) this.bits.push({ vx: 0, vy: 0, vz: 0, turn: Math.random() * 6.28, spin: 0, age: 0, color: COTTON, drag: 3, lift: 0, ...b });
  }

  /** 솜과 깃털이 폭 */
  fluff(x: number, y: number, z: number, r: number, n: number, color: number, power = 1): void {
    const tint = new THREE.Color(color).lerp(COTTON, 0.55);
    if (this.less) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + Math.random() * 0.6;
      const front = Math.random() * 0.45;
      const v = (2.4 + Math.random() * 2.2) * power;
      this.add({
        kind: 'puff', x: x + Math.cos(a) * r * 0.9, y: y + Math.sin(a) * r * 0.9, z: z + r * front, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 0.6, vz: front * v * 0.5,
        size: r * (0.13 + Math.random() * 0.13) + 0.05, life: 0.55 + Math.random() * 0.4, color: i % 3 ? COTTON : tint, drag: 4.5, lift: 0.8, spin: Math.random() * 2 - 1,
      });
    }
  }
  feathers(x: number, y: number, z: number, r: number, n: number): void {
    if (this.less) n = Math.min(1, n);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 3.14;
      const v = 3 + Math.random() * 3;
      this.add({ kind: 'feather', x: x + Math.cos(a) * r * 0.6, y: y + Math.sin(a) * r * 0.6, z: z + r * 0.9, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 2, vz: 1.2, size: 0.13 + Math.random() * 0.09, life: 1.6 + Math.random() * 0.8, drag: 2.6, lift: -2.6, spin: Math.random() * 3 - 1.5 });
    }
  }
  stars(x: number, y: number, z: number, r: number, n: number, color = GOLD): void {
    if (this.less) n = Math.ceil(n / 2);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28;
      const v = 2.5 + Math.random() * 3;
      this.add({ kind: 'star', x: x + Math.cos(a) * r * 0.8, y: y + Math.sin(a) * r * 0.8, z: z + r * 0.8, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 1, vz: 1, size: 0.09 + Math.random() * 0.1, life: 0.8 + Math.random() * 0.6, color, drag: 3.2, lift: 0.9, spin: Math.random() * 5 - 2.5 });
    }
  }
  glow(x: number, y: number, z: number, r: number, life: number, color = GOLD): void {
    this.add({ kind: 'glow', x, y, z, size: r, life, color, turn: 0 });
  }
  /** z가 하나 떠오른다 */
  snore(x: number, y: number, z: number, size: number): void {
    if (this.bits.filter((b) => b.kind === 'zed').length < (this.less ? 2 : 6)) {
      this.add({ kind: 'zed', x, y, z, vx: 0.35, vy: 0.9, size, life: 2.2, turn: -0.1, drag: 0, color: new THREE.Color(0xdff5ec) });
    }
  }

  /** 점수와 "연달아" */
  say(x: number, y: number, big: string, small: string, size: number, color: string): void {
    // 곁에 떠 있던 앞의 글은 비켜 준다: 연달아 합쳐져도 겹치지 않게
    for (const o of this.words) if (o.age < o.life && Math.hypot(o.x - x, o.y - y) < 3.4) o.life = Math.min(o.life, o.age + 0.1);
    const w = this.words.reduce((a, b) => (b.life - b.age < a.life - a.age ? b : a));
    const c = w.canvas.getContext('2d')!;
    c.clearRect(0, 0, 512, 224);
    c.textAlign = 'center';
    c.lineJoin = 'round';
    const text = (s: string, px: number, at: number, fill: string): void => {
      c.font = `800 ${px}px 'Pretendard Variable', Pretendard, 'Malgun Gothic', sans-serif`;
      c.lineWidth = px * 0.24;
      c.strokeStyle = 'rgba(38,24,20,0.82)';
      c.strokeText(s, 256, at);
      c.fillStyle = fill;
      c.fillText(s, 256, at);
    };
    if (small) text(small, 56, 66, '#fff4e4');
    text(big, 104, 176, color);
    w.sprite.material.map!.needsUpdate = true;
    Object.assign(w, { age: 0, life: 1.15, x, y, size });
  }

  update(dt: number): void {
    for (const b of this.bits) {
      b.age += dt;
      const k = Math.exp(-b.drag * dt);
      b.vx *= k;
      b.vy = b.vy * k + b.lift * dt;
      b.vz *= k;
      const sway = b.kind === 'feather' ? Math.sin(b.age * 5 + b.size * 90) * 1.1 : b.kind === 'zed' ? Math.sin(b.age * 2.6 + b.size * 40) * 0.35 : 0;
      b.x += (b.vx + sway) * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.turn += b.spin * dt;
      const t = b.age / b.life;
      if (t >= 1) continue;
      if (b.kind === 'glow') {
        this.put('glow', b.x, b.y, b.z, b.size * (0.8 + 0.4 * t), undefined, undefined, b.color, Math.sin(Math.sqrt(t) * Math.PI) * 0.42);
        continue;
      }
      // 부풀었다가 작아지며 사라진다
      const size = b.size * Math.min(1, t * 7 + 0.35) * (t > 0.55 ? 1 - ((t - 0.55) / 0.45) ** 2 : 1) * (b.kind === 'zed' ? 0.7 + t * 0.6 : 1);
      this.put(b.kind, b.x, b.y, b.z, size, size, size, b.color, 1, b.kind === 'zed' ? b.turn + sway * 0.4 : b.turn, b.kind === 'feather' ? 0.9 + Math.sin(b.age * 4 + b.size * 50) * 0.6 : 0);
    }
    this.bits = this.bits.filter((b) => b.age < b.life);
    for (const w of this.words) {
      w.age += dt;
      const t = w.life ? w.age / w.life : 1;
      w.sprite.visible = t < 1;
      if (t >= 1) continue;
      const pop = this.less ? 1 : t < 0.16 ? 0.6 + 0.48 * Math.sin((t / 0.16) * 1.75) : 1 + Math.max(0, 0.07 - (t - 0.16) * 0.4);
      w.sprite.scale.set(w.size * 5.12 * pop, w.size * 2.24 * pop, 1);
      w.sprite.position.set(w.x, w.y + (this.less ? 0.4 : t * 1.1), 3.6);
      w.sprite.material.opacity = Math.min(1, (w.life - w.age) * 4);
    }
  }
  end(): void {
    for (const s of Object.values(this.swarms)) s.end();
  }
}
