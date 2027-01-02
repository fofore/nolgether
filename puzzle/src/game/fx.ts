// 빛의 살림: 모든 장면이 함께 쓰는 빛구름, 빛기둥, 빛띠, 반짝이, 빛무리, 나뭇잎과 깃털.
// 여러 신비한 동물이 한꺼번에 나와도 그리는 횟수가 늘지 않게, 종류마다 한 번에 그린다.
import * as THREE from 'three';
import { Field } from '../dragon/field.ts';
import { makeNoise } from '../dragon/noise.ts';
import { BOARD, clamp, seeded } from '../dragon/numbers.ts';
import { AMBER, GOLD, Motes, OVER, Puffs, Rays, Trails, instanced, strip, type Hue } from '../dragon/shine.ts';
import type { Shared } from '../dragon/skin.ts';
import type { Kind } from '../sim/kinds.js';

const V = THREE.Vector3;

/** 저마다의 빛깔 */
export const TINT: Record<Kind | 'mint' | 'snow', Hue> = {
  frog: [0.34, 1, 0.07],
  penguin: [0.07, 0.4, 1],
  chick: [1, 0.54, 0.03],
  rabbit: [1, 0.16, 0.44],
  owl: [0.4, 0.17, 1],
  tiger: [0.3, 0.64, 1],
  dragon: GOLD,
  phoenix: [1, 0.2, 0.045],
  fox: [0.66, 0.2, 1],
  egg: [1, 0.76, 0.36],
  snow: [0.5, 0.8, 1],
  mint: [0.21, 0.72, 0.47],
};
/** 빛구름의 빛깔 (용의 금빛은 따로 있다) */
export const cloud = (h: Hue): Hue => (h === GOLD ? AMBER : h);

interface Ring {
  x: number;
  z: number;
  born: number;
  speed: number;
  life: number;
  wide: number;
  power: number;
  hue: Hue;
  /** 판에 물드는 빛만이 아니라 떠 있는 고리도 보이나 */
  high: number;
}

/** 판 위로 퍼져 나가는 빛의 고리 여럿. 동물들 사이를 지나간다 */
class Waves {
  readonly mesh: THREE.Mesh;
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly hue: THREE.InstancedBufferAttribute;
  private readonly shape: THREE.InstancedBufferGeometry;
  private n = 0;
  constructor(shared: Shared) {
    this.at = strip(24, 4);
    this.hue = strip(24, 4);
    this.shape = instanced(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), { aPos: this.at, aHue: this.hue });
    this.mesh = new THREE.Mesh(
      this.shape,
      new THREE.ShaderMaterial({
        ...OVER,
        side: THREE.DoubleSide,
        uniforms: { uNoise: shared.uNoise, uTime: shared.uTime },
        vertexShader: `
	attribute vec4 aPos; // 가운데, 반지름
	attribute vec4 aHue; // 빛깔, 두께
	varying vec2 vP;
	varying vec4 vHue;
	varying vec3 vAt;
	void main() {
		float r = aPos.w + aHue.w * 2.5;
		vP = position.xz * r;
		vHue = vec4( aHue.rgb, aHue.w );
		vAt = vec3( vP.x, aPos.w, vP.y );
		gl_Position = projectionMatrix * modelViewMatrix * vec4( aPos.xyz + position * r, 1.0 );
	}`,
        fragmentShader: `
	precision highp sampler3D;
	uniform sampler3D uNoise;
	uniform float uTime;
	varying vec2 vP;
	varying vec4 vHue;
	varying vec3 vAt;
	void main() {
		float r = length( vP );
		vec2 w = vP / max( r, 1e-4 );
		float n = texture( uNoise, vec3( w * 0.55, vAt.y * 1.6 + uTime * 0.2 ) ).r;
		float q = ( r - vAt.y ) / vHue.w + ( n - 0.5 ) * 1.6;
		// 앞은 또렷하고 뒤로 길게 풀어진다
		float a = q > 0.0 ? exp( - q * q * 5.0 ) : exp( - q * q * 1.6 ) * ( 0.25 + 0.9 * n );
		a -= 0.01;
		if ( a <= 0.0 ) discard;
		float core = exp( - q * q * 14.0 );
		float top = max( vHue.r, max( vHue.g, vHue.b ) );
		vec3 c = vHue.rgb * a + mix( vHue.rgb, vec3( top ), 0.7 ) * core * 0.6;
		gl_FragColor = vec4( c, min( 0.7, a * top * 0.6 ) );
	}`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
  }
  begin(): void {
    this.n = 0;
  }
  put(x: number, y: number, z: number, r: number, wide: number, h: Hue, power: number): void {
    if (this.n >= 24 || power < 0.01) return;
    this.at.setXYZW(this.n, x, y, z, r);
    this.hue.setXYZW(this.n++, h[0] * power, h[1] * power, h[2] * power, wide);
  }
  end(): void {
    this.shape.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    this.at.needsUpdate = this.hue.needsUpdate = true;
  }
}

/** 은은한 빛무리 여럿 */
class Halos {
  readonly mesh: THREE.Mesh;
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly hue: THREE.InstancedBufferAttribute;
  private readonly shape: THREE.InstancedBufferGeometry;
  private readonly most: number;
  private n = 0;
  constructor(most: number) {
    this.most = most;
    this.at = strip(most, 4);
    this.hue = strip(most, 3);
    this.shape = instanced(new THREE.PlaneGeometry(2, 2), { aPos: this.at, aHue: this.hue });
    this.mesh = new THREE.Mesh(
      this.shape,
      new THREE.ShaderMaterial({
        ...OVER,
        blendDst: THREE.OneFactor,
        blendDstAlpha: THREE.OneFactor,
        vertexShader: `
	attribute vec4 aPos;
	attribute vec3 aHue;
	varying vec2 vP;
	varying vec3 vHue;
	void main() {
		vP = position.xy;
		vHue = aHue;
		vec4 c = modelViewMatrix * vec4( aPos.xyz, 1.0 );
		c.xy += position.xy * aPos.w * length( modelViewMatrix[ 0 ].xyz );
		gl_Position = projectionMatrix * c;
	}`,
        fragmentShader: `
	varying vec2 vP;
	varying vec3 vHue;
	void main() {
		float r = length( vP );
		float a = exp( - r * r * 5.0 ) - 0.0067;
		if ( a <= 0.0 ) discard;
		gl_FragColor = vec4( vHue * a, max( vHue.r, max( vHue.g, vHue.b ) ) * a * 0.6 );
	}`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
  }
  begin(): void {
    this.n = 0;
  }
  put(p: THREE.Vector3, size: number, h: Hue, power: number): void {
    if (power < 0.004 || this.n >= this.most) return;
    this.at.setXYZW(this.n, p.x, p.y, p.z, size);
    this.hue.setXYZ(this.n++, h[0] * power, h[1] * power, h[2] * power);
  }
  end(): void {
    this.shape.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    this.at.needsUpdate = this.hue.needsUpdate = true;
  }
}

interface Bit {
  p: THREE.Vector3;
  v: THREE.Vector3;
  r: THREE.Euler;
  w: THREE.Vector3;
  t: number;
  life: number;
  size: number;
}
/** 나뭇잎과 깃털: 휘어진 얇은 조각이 팔랑이며 내려온다 */
class Flutter {
  readonly mesh: THREE.InstancedMesh;
  private readonly list: Bit[];
  private readonly o = new THREE.Object3D();
  private readonly c = new THREE.Color();
  private next = 0;
  constructor(shape: THREE.BufferGeometry, shared: Shared, most: number, shine: number) {
    this.list = Array.from({ length: most }, () => ({ p: new V(), v: new V(), r: new THREE.Euler(), w: new V(), t: 9, life: 1, size: 0 }));
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { uField: shared.uField, uShine: { value: shine } },
      vertexShader: `
	varying vec3 vC;
	varying vec3 vN;
	varying vec2 vP;
	void main() {
		vC = instanceColor;
		vP = position.xz;
		vN = normalize( normalMatrix * mat3( instanceMatrix ) * normal );
		gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 );
	}`,
      fragmentShader: `
	uniform float uShine;
	varying vec3 vC;
	varying vec3 vN;
	varying vec2 vP;
	void main() {
		float l = abs( normalize( vN ).z ) * 0.55 + 0.45;
		float vein = 1.0 - 0.35 * smoothstep( 0.10, 0.0, abs( vP.x ) );
		vec3 c = vC * l * mix( vein, 1.0, uShine ) + vC * uShine * smoothstep( 0.2, 1.0, vP.y + 0.5 ) * 0.8;
		gl_FragColor = linearToOutputTexel( vec4( c, 1.0 ) );
	}`,
    });
    this.mesh = new THREE.InstancedMesh(shape, mat, most);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.c);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }
  throw(p: THREE.Vector3, v: THREE.Vector3, size: number, life: number, hue: Hue, rnd: () => number): void {
    const b = this.list[this.next]!;
    this.mesh.setColorAt(this.next, this.c.setRGB(hue[0], hue[1], hue[2]));
    this.mesh.instanceColor!.needsUpdate = true;
    this.next = (this.next + 1) % this.list.length;
    b.p.copy(p);
    b.v.copy(v);
    b.r.set(rnd() * 6, rnd() * 6, rnd() * 6);
    b.w.set((rnd() - 0.5) * 16, (rnd() - 0.5) * 16, (rnd() - 0.5) * 16);
    b.t = 0;
    b.life = life;
    b.size = size;
  }
  clear(): void {
    for (const b of this.list) b.t = 99;
    this.mesh.visible = false;
  }
  update(dt: number, clock: number): void {
    let any = false;
    const { o } = this;
    this.list.forEach((b, i) => {
      b.t += dt;
      const k = b.t / b.life;
      if (k < 1) {
        any = true;
        const drag = Math.exp(-dt * 3.4);
        b.v.multiplyScalar(drag);
        b.v.y -= 0.62 * dt;
        b.v.x += Math.sin(clock * 7 + i) * 0.5 * dt;
        b.v.z += Math.cos(clock * 6 + i * 2) * 0.4 * dt;
        b.p.addScaledVector(b.v, dt);
        const s = Math.exp(-dt * 1.2);
        b.w.multiplyScalar(s);
        b.r.set(b.r.x + b.w.x * dt, b.r.y + b.w.y * dt, b.r.z + b.w.z * dt);
        if (b.p.y < BOARD.top + 0.004) b.p.y = BOARD.top + 0.004;
      }
      o.position.copy(b.p);
      o.rotation.copy(b.r);
      o.scale.setScalar(k < 1 ? b.size * Math.min(1, k * 12) * (1 - clamp((k - 0.65) / 0.35)) : 0);
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
    });
    this.mesh.visible = any;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
/** 가운데가 접힌 잎. long = 세로, wide = 가로 */
function leaf(wide: number, cup: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const n = 6;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const w = wide * Math.sin(Math.PI * t ** 0.8) * 0.5;
    const y = Math.sin(t * Math.PI) * cup;
    pos.push(-w, y + w * 0.5, t - 0.5, 0, y, t - 0.5, w, y + w * 0.5, t - 0.5);
    if (i) {
      const o = i * 3;
      idx.push(o - 3, o, o - 2, o - 2, o, o + 1, o - 2, o + 1, o - 1, o - 1, o + 1, o + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 한꺼번에 떠 있을 수 있는 빛띠 */
const RIBBONS = 44;

export class Fx {
  readonly group = new THREE.Group();
  readonly field = new Field();
  readonly shared: Shared;
  readonly puffs: Puffs;
  readonly rays: Rays;
  readonly motes: Motes;
  readonly trails: Trails;
  readonly leaves: Flutter;
  readonly feathers: Flutter;
  private readonly halos = new Halos(64);
  private readonly waves: Waves;
  private readonly lamp = new THREE.PointLight(0xffffff, 0, 0.5, 1.6);
  private lampPower = 0;
  /** 판이 커지고 작아진 만큼 (혼합현실). 진짜 광원은 크기를 따라가지 않아 손으로 맞춘다 */
  scale = 1;
  private rings: Ring[] = [];
  /** 빌려준 띠: 띠마다 몇 번째로 빌려준 것인가(번호표), 빌린 때 */
  private readonly lent = Array.from({ length: RIBBONS }, () => ({ held: false, turn: 0, at: 0 }));
  /** 보는 사람의 눈 (판 기준) */
  readonly eye = new V(0, 1, 1);
  /** 눈이 판의 앞에서 옆으로 돌아간 각도와, 내려다보는 각도가 보통 화면의 몇 배인가 (혼합현실). 동물들이 이쪽을 올려다본다 */
  face = 0;
  lay = 1;
  /** 보통 화면보다 이만큼 몸을 일으켜야 눈이 마주친다 (라디안) */
  get rise(): number {
    return 0.95 * (1 - this.lay);
  }
  /** 얼마나 높이 날아도 되나 0~1 (혼합현실): 기울이거나 키운 판에서 얼굴 앞까지 오지 않게 */
  tall = 1;
  /** 판 둘레가 트여 있다 (혼합현실). 화면에서는 용이 화면 위로 벗어나지 않게 낮게 돈다 */
  open = false;
  clock = 0;
  /** 화면을 흔드는 세기 */
  quake = 0;
  /** 움직임을 줄인 화면 */
  calm = false;
  /** 빛의 양 0~1: 느린 기기에서 줄인다 */
  much = 1;
  private dim = 0;
  private dimmed = 0;
  readonly rnd = seeded(7);

  constructor() {
    this.shared = { uField: { value: this.field.map }, uNoise: { value: makeNoise() }, uTime: { value: 0 }, uHush: { value: 1 } };
    this.puffs = new Puffs(this.shared, 150, 2);
    this.rays = new Rays(this.shared, 120);
    this.motes = new Motes(this.shared, 1100);
    this.trails = new Trails(this.shared, RIBBONS);
    this.waves = new Waves(this.shared);
    this.leaves = new Flutter(leaf(0.52, 0.12), this.shared, 60, 0);
    this.feathers = new Flutter(leaf(0.3, 0.2), this.shared, 70, 1);
    this.lamp.visible = true;
    this.group.add(this.rays.mesh, this.puffs.mesh, this.trails.mesh, this.motes.mesh, this.halos.mesh, this.waves.mesh, this.leaves.mesh, this.feathers.mesh, this.lamp);
  }

  reset(): void {
    for (const k of [this.puffs, this.rays, this.motes, this.trails, this.leaves, this.feathers]) k.clear();
    this.rings = [];
    for (const l of this.lent) l.held = false;
    this.quake = this.dimmed = this.dim = 0;
  }

  begin(dt: number): void {
    this.clock += dt;
    this.shared.uTime.value = this.clock % 1000;
    this.field.begin();
    this.halos.begin();
    this.waves.begin();
    this.dim = 0;
    this.lampPower = 0;
  }
  end(dt: number): void {
    this.rings = this.rings.filter((r) => {
      const t = this.clock - r.born;
      const k = t / r.life;
      if (k >= 1) return false;
      if (k > 0) {
        const p = r.power * (1 - k) ** 1.4;
        const reach = t * r.speed * (1 - 0.35 * k);
        this.field.ring(r.x, r.z, reach, r.wide, r.hue[0] * p, r.hue[1] * p, r.hue[2] * p);
        if (r.high > 0) this.waves.put(r.x, BOARD.top + r.high, r.z, reach, r.wide * (1.2 + k), r.hue, (1 - k) ** 1.2 * Math.min(1, r.power * 0.5) * clamp((reach - 0.03) / 0.03));
      }
      return true;
    });
    this.puffs.update(dt, this.eye);
    this.rays.update(this.clock);
    this.trails.update(dt);
    this.motes.update(dt, this.clock);
    this.leaves.update(dt, this.clock);
    this.feathers.update(dt, this.clock);
    this.halos.end();
    this.waves.end();
    this.field.end(true);
    this.dimmed += (this.dim - this.dimmed) * (1 - Math.exp(-dt * 11));
    this.shared.uHush.value = 1 - this.dimmed;
    this.lamp.intensity = this.lampPower * 0.05 * this.scale ** 2;
    this.lamp.distance = 0.5 * this.scale;
    this.quake *= Math.exp(-dt * 7);
    this.lent.forEach((l, i) => {
      if (l.held && this.clock - l.at > 0.1 && this.trails.idle(i)) l.held = false;
    });
  }
  get busy(): boolean {
    return this.puffs.count + this.motes.count + this.rays.count > 0 || this.rings.length > 0 || this.trails.mesh.visible || this.leaves.mesh.visible || this.feathers.mesh.visible || this.dimmed > 0.01 || this.quake > 0.01;
  }

  // ── 장면이 부르는 것

  /** 빛띠 하나를 빌려 번호표를 받는다. 없으면 -1. 놓아주면(더 부르지 않으면) 스스로 스러지고, 옛 번호표는 듣지 않는다 */
  ribbon(): number {
    for (let i = 0; i < RIBBONS * (0.4 + 0.6 * this.much); i++) {
      const l = this.lent[i]!;
      if (l.held || !this.trails.idle(i)) continue;
      l.held = true;
      l.turn++;
      l.at = this.clock;
      return l.turn * RIBBONS + i;
    }
    return -1;
  }
  halt(i: number): void {
    if (i >= 0) this.trails.halt(i % RIBBONS);
  }
  lead(i: number, p: THREE.Vector3, wide: number, hue: Hue, dt: number, power = 1): void {
    const l = this.lent[i % RIBBONS];
    if (i >= 0 && l?.held && l.turn * RIBBONS + (i % RIBBONS) === i) this.trails.lead(i % RIBBONS, p, wide, hue, dt, power);
  }
  ring(x: number, z: number, hue: Hue, power: number, speed = 0.62, life = 0.5, wide = 0.02, wait = 0, high = 0): void {
    this.rings.push({ x, z, hue, power, speed, life, wide, born: this.clock + wait, high });
  }
  /** 이번 장면에 이만큼 퍼진 물결 */
  wave(x: number, z: number, r: number, wide: number, hue: Hue, power: number, high: number): void {
    this.field.ring(x, z, r, wide, hue[0] * power, hue[1] * power, hue[2] * power);
    this.waves.put(x, BOARD.top + high, z, r, wide, hue, Math.min(1.2, power * 0.65));
  }
  halo(p: THREE.Vector3, size: number, hue: Hue, power: number): void {
    this.halos.put(p, size, hue, power);
  }
  /** 가장 센 것 하나만 진짜 광원이 된다 */
  light(p: THREE.Vector3, hue: Hue, power: number): void {
    if (power <= this.lampPower) return;
    this.lampPower = power;
    this.lamp.position.copy(p);
    this.lamp.color.setRGB(hue[0] * 0.7 + 0.3, hue[1] * 0.7 + 0.3, hue[2] * 0.7 + 0.3);
  }
  /** 판을 어둡게 해 빛이 도드라지게 */
  hush(k: number): void {
    this.dim = Math.max(this.dim, k);
  }
  shake(k: number): void {
    if (!this.calm) this.quake = Math.max(this.quake, k);
  }
  /** 사방으로 튀는 반짝이 */
  spray(p: THREE.Vector3, n: number, hue: Hue, out: number, up: number, life = 0.6, size = 0.0011, alt: Hue = hue): void {
    const { rnd, motes } = this;
    for (let i = Math.ceil(n * this.much); i > 0; i--) {
      const a = rnd() * 6.283;
      const r = out * (0.25 + 0.75 * rnd());
      motes.throw(p.x + Math.cos(a) * 0.012, p.y, p.z + Math.sin(a) * 0.012, Math.cos(a) * r, up * (0.3 + rnd()), Math.sin(a) * r, life * (0.6 + rnd() * 0.7), size * (0.6 + rnd()), rnd(), i % 3 ? hue : alt);
    }
  }
  /** 자리 하나에서 흘리는 반짝이 */
  drip(p: THREE.Vector3, wide: number, hue: Hue, size = 0.0011, life = 0.6, rise = 0.12): void {
    const { rnd } = this;
    const q = (): number => (rnd() - 0.5) * 2;
    this.motes.throw(p.x + q() * wide, p.y + q() * wide, p.z + q() * wide, q() * 0.08, rise * (0.4 + rnd()), q() * 0.08, life * (0.6 + rnd() * 0.7), size * (0.6 + rnd() * 0.9), rnd(), hue);
  }
  puff(p: THREE.Vector3, v: THREE.Vector3, life: number, from: number, to: number, hue: Hue, power = 1): void {
    this.puffs.blow(p, v, life, from, to, this.rnd(), power, cloud(hue));
  }
}
