// 백호: 제 칸에서 웅크렸다가 크게 뛰어올라, 한껏 뻗고, 온 무게로 내려앉는다.
// 푸른 흰빛의 물결과 나뭇잎이 퍼지고, 고개를 들어 기쁘게 포효하며 데려가는 동물과 함께 빛이 된다.
import * as THREE from 'three';
import { BOARD, clamp, mix, smooth } from '../../dragon/numbers.ts';
import type { Hue } from '../../dragon/shine.ts';
import { TICKS } from '../../numbers.js';
import { xOf, yOf, type Special } from '../../sim/kinds.js';
import type { Figure } from '../figure.ts';
import type { Soul } from '../flock.ts';
import { TINT } from '../fx.ts';
import { spotX, spotZ } from '../ground.ts';
import * as P from '../poses.ts';
import { Scene, toward, type World } from './scene.ts';

const V = THREE.Vector3;
const BLUE = TINT.tiger;
const PALE: Hue = [0.72, 0.88, 1];
const LEAF: readonly Hue[] = [[0.24, 0.46, 0.09], [0.4, 0.6, 0.13], [0.12, 0.38, 0.17], [0.55, 0.62, 0.2]];
/** 다 자란 크기 */
const SIZE = 0.074; // 임시값
/** 땅을 박차는 때 (초) */
const SPRING = 0.29; // 임시값
/** 내려앉은 뒤 빛이 되어 사라지기까지 */
const STAY = 0.86; // 임시값

export class TigerScene extends Scene {
  private readonly fig: Figure | null;
  private readonly a = new V();
  private readonly b = new V();
  private readonly at = new V();
  readonly id: number;
  private readonly cell: number;
  /** 내려앉는 때 (초, 이 백호가 나온 뒤로) */
  private readonly land: number;
  private readonly hit: number;
  private readonly yaw0: number;
  private readonly yaw1: number;
  private readonly high: number;
  private readonly carry: Special | null;
  private readonly tails = [-1, -1];
  private readonly streams = [-1, -1, -1, -1];
  private readonly side: number;
  private readonly size: number;

  /** from = 불린 박. goal.start = 그 뒤로 몇 박 뒤에 움직이나, goal.t = 언제 닿나 */
  constructor(w: World, from: number, home: number, goal: { id: number; at: number; start: number; t: number }, carry: Special | null, kin = 0) {
    super(w, from + goal.start);
    this.id = goal.id;
    this.cell = goal.at;
    this.hit = from + goal.t;
    this.land = (goal.t - goal.start) / TICKS;
    this.carry = carry;
    this.a.set(spotX(xOf(home)), BOARD.top, spotZ(yOf(home)));
    this.b.set(spotX(xOf(goal.at)), BOARD.top, spotZ(yOf(goal.at)));
    // 여럿이 함께 뛰면 저마다 조금 비켜서서, 조금 작게: 서로 겹치거나 판을 다 가리지 않는다
    this.size = SIZE * (1 - 0.06 * Math.min(kin, 4));
    if (kin) {
      const [s, c] = [Math.sin(kin * 2.1), Math.cos(kin * 2.1)];
      this.a.x += s * 0.034;
      this.a.z += c * 0.026;
    }
    this.at.copy(this.a);
    const [dx, dz] = [this.b.x - this.a.x, this.b.z - this.a.z];
    this.side = Math.abs(dx) > 0.01 ? Math.sign(dx) : w.fx.rnd() < 0.5 ? -1 : 1;
    // 얼굴이 보이게, 사람에게 등을 다 돌리지는 않는다
    const { face } = w.fx;
    const to = Math.atan2(dx || this.side * 0.02, dz) - face;
    const turn = Math.atan2(Math.sin(to), Math.cos(to));
    this.yaw0 = face + clamp(turn, -1.5, 1.5);
    this.yaw1 = face + (clamp(turn * 0.4, -0.5, 0.5) || this.side * 0.3);
    this.high = (0.13 + 0.32 * Math.hypot(dx, dz)) * w.fx.tall;
    this.fig = w.zoo.borrow('tiger');
  }

  protected update(dt: number): void {
    const { t, land, at, fig: f } = this;
    const { fx } = this.w;
    if (f) f.mesh.visible = t >= 0;
    if (t < 0) return;
    const down = t - land;
    if (down > STAY) {
      this.done = true;
      return;
    }
    if (this.pass(0)) this.w.cue('tigerUp', this.a.x);
    // ── 자리: 웅크림 → 큰 호 → 쿵 → 고개를 들며 떠오른다
    const air = clamp((t - SPRING) / (land - SPRING));
    const flying = air > 0 && air < 1;
    const rise = smooth(0.26, STAY, down);
    // 솟는 것은 빠르고, 꼭대기에서 머물다가, 내리꽂힌다
    const arc = air < 0.55 ? 1 - (1 - air / 0.55) ** 2 : 1 - ((air - 0.55) / 0.45) ** 2;
    at.lerpVectors(this.a, this.b, smooth(0, 1, air) * 0.5 + air * 0.5);
    at.y = BOARD.top + (flying ? this.high * arc : 0) + rise * 0.1;
    if (this.pass(SPRING)) this.spring();
    if (this.pass(land)) this.stomp();
    if (this.pass(land + 0.24)) this.roar();
    // ── 몸
    const gone = smooth(land + 0.38, land + STAY - 0.02, t);
    const live = 1 - gone;
    if (f) {
      const grow = smooth(0, 0.2, t);
      const crouch = smooth(0.05, 0.2, t) * (1 - smooth(SPRING - 0.03, SPRING + 0.05, t)) * 1.12;
      const stretch = smooth(SPRING - 0.02, SPRING + 0.1, t) * (1 - smooth(0.5, 0.86, air));
      const reach = smooth(0.5, 0.86, air) * (1 - smooth(0, 0.06, down));
      const thud = down > 0 ? Math.exp(-down * 7) * smooth(0, 0.03, down) * 1.85 : 0;
      const proud = smooth(0.17, 0.36, down);
      const roar = smooth(0.24, 0.3, down) * (1 - smooth(0.5, 0.75, down));
      f.relax();
      f.pose(P.FACE.tiger);
      f.pose(P.GAZE, 1 - 0.55 * proud - 0.5 * Math.min(1, thud));
      f.pose(P.CROUCH, crouch + thud);
      f.pose(P.STRETCH, stretch);
      f.pose(P.REACH, reach);
      f.pose(P.PROUD, proud);
      // 책상 앞에 앉은 사람은 화면보다 낮은 데서 본다: 그만큼 고개를 덜 든다
      f.turn('neck', 0.45 * fx.rise);
      f.turn('head', 0.6 * fx.rise);
      f.bones['root']!.position.y -= P.CROUCH_DOWN * (crouch + thud);
      // 포효할 때 가슴이 부풀고 몸이 떨린다
      f.bones['chest']!.scale.setScalar(1 + 0.05 * roar);
      f.turn('head', 0, Math.sin(t * 55) * 0.02 * roar);
      // 다리가 공중에서 살짝 헤엄친다
      f.turn('armL', -0.12 * stretch * Math.sin(t * 9));
      f.turn('armR', 0.12 * stretch * Math.sin(t * 9));
      const lift = mix(mix(0.55, -0.1, stretch), 0.75, smooth(0, 0.2, down));
      const lag = -1.1 * stretch + 1.3 * reach + 0.5 * thud;
      f.pose(P.tail({}, 'tail', 10, lift + 0.25 * lag, 0.24 + 0.1 * lag, 0.16, t * 7));
      f.at.scale.setScalar(this.size * mix(0.45, 1, grow) * (1 + 0.06 * Math.sin(clamp(t / 0.2) * Math.PI)));
      // 닿는 순간 온몸이 납작하게 눌렸다가 되튄다
      const flat = down > 0 ? 0.24 * Math.exp(-down * 9) * Math.cos(down * 17) : 0;
      f.at.scale.multiply(p.set(1 + flat * 0.6, 1 - flat, 1 + flat * 0.45));
      f.at.position.copy(at);
      const yaw = mix(this.yaw0, this.yaw1, smooth(0.35, 1, air)) * smooth(0.02, 0.2, t);
      // 오를 때 코를 들고 내릴 때 숙인다. 비스듬히 내려다보는 사람에게 등만 보이지 않게 몸을 세운다
      const nose = flying ? mix(-0.55, 0.3, smooth(0.1, 0.8, air)) * (1 - smooth(0.85, 1, air)) : 0.1 * crouch;
      const show = -0.62 + 0.24 * smooth(0.6, 1, air) - 0.16 * proud;
      f.at.quaternion.setFromAxisAngle(Y, fx.face).multiply(q.setFromAxisAngle(X, show * fx.lay)).multiply(q.setFromAxisAngle(Y, yaw - fx.face)).multiply(q.setFromAxisAngle(X, nose)).multiply(q.setFromAxisAngle(Z, -this.side * 0.24 * Math.sin(air * Math.PI)));
      f.settle();
      f.u.uGone.value = gone;
      f.u.uHeat.value = 0.4 * (1 - smooth(0.05, 0.3, t)) + 0.3 * stretch + (down > 0 ? 0.12 * Math.exp(-down * 6) : 0) + 0.3 * roar + 0.8 * gone;
      if (this.carry && down < 0) {
        f.where('spine', p.set(0, 0.42, 0.1));
        this.w.zoo.minis.push({ k: this.carry, x: p.x, y: p.y, z: p.z, size: 1.1 * grow, roll: 0, pitch: nose * 0.6, yaw: yaw * 0.6, squash: 0 });
      }
      for (const n of ['chest', 'hips']) {
        f.where(n, p.set(0, 0, 0));
        fx.field.shade(p.x, p.z, 0.024, p.y - BOARD.top - 0.03, 0.55 * live);
      }
      if (flying) {
        // 뒷발이 끄는 띠
        (['toeL', 'toeR'] as const).forEach((n, i) => {
          if (this.tails[i]! < 0) this.tails[i] = fx.ribbon();
          fx.lead(this.tails[i]!, f.where(n, p.set(0, 0, 0)), 0.013, i ? PALE : BLUE, dt, 0.7);
        });
        if (fx.rnd() < dt * 60 * fx.much) fx.drip(f.where('spine', p.set(0, 0, 0)), 0.04, PALE, 0.0012, 0.5, 0.02);
        if (fx.rnd() < dt * 14 * fx.much) fx.leaves.throw(f.where('hips', p.set(0, 0, -0.3)), v.set((fx.rnd() - 0.5) * 0.2, 0.05, (fx.rnd() - 0.5) * 0.2), 0.008 + 0.005 * fx.rnd(), 0.8, LEAF[Math.floor(fx.rnd() * 4)]!, fx.rnd);
      }
      // 발끝에서 빛이 줄기줄기 위로 흐른다
      if (gone > 0 && gone < 0.95)
        PAWS.forEach((n, i) => {
          f.where(n, p.set(0, 0, 0));
          if (this.streams[i]! < 0) this.streams[i] = fx.ribbon();
          p.y += (down - 0.38) * 0.42;
          p.x += Math.sin(down * 11 + i * 1.6) * 0.008;
          fx.lead(this.streams[i]!, p, 0.011 * (1 - gone), i % 2 ? PALE : BLUE, dt);
          for (let k = dt * 160 * fx.much * fx.rnd(); k > 0; k--) fx.drip(f.where(n, q3.set(0, 0, 0)), 0.01, PALE, 0.0013, 0.7, 0.5);
        });
      if (gone > 0 && gone < 1) for (let n = fx.rnd() * dt * 260 * fx.much; n > 0; n--) fx.drip(f.where(BONES[Math.floor(fx.rnd() * BONES.length)]!, p.set(0, 0, 0)), 0.022, fx.rnd() < 0.6 ? PALE : BLUE, 0.0014, 0.8, 0.22);
    } else {
      p.set(at.x, at.y + 0.05, at.z);
      fx.halo(p, 0.05, BLUE, live);
      fx.halo(p, 0.018, PALE, live);
      if (this.tails[0]! < 0) this.tails[0] = fx.ribbon();
      fx.lead(this.tails[0]!, p, 0.024, BLUE, dt);
    }
    // ── 빛
    const burst = down > 0 ? Math.exp(-down * 5.5) : 0;
    fx.hush(0.5 * smooth(0, 0.15, t) * live);
    fx.field.shade(at.x, at.z, 0.036, at.y - BOARD.top, 0.85 * live);
    fx.light(p.set(at.x, at.y + 0.05, at.z + 0.05), PALE, 0.35 * live * smooth(0, 0.2, t) + burst * 0.25);
    fx.field.light(at.x, at.z, 0.05, (0.3 + burst * 1.5) * 0.4 * live, (0.4 + burst * 1.5) * 0.7 * live, (0.5 + burst * 1.5) * live);
    if (down > 0) {
      fx.halo(p.set(this.b.x, BOARD.top + 0.02, this.b.z), 0.1 + 0.1 * down, BLUE, 0.14 * burst);
      // 닿은 첫 순간의 번쩍임은 발밑에서만: 얼굴은 가리지 않는다
      const flash = Math.max(0, 1 - down / 0.09);
      fx.wave(this.b.x, this.b.z, 0.03 + down * 0.9, 0.024, PALE, 2.4 * flash, 0.012);
    }
  }

  private spring(): void {
    const { fx, ground } = this.w;
    const { x, z } = this.a;
    ground.thump(x, z, 0.24, 0.05);
    fx.ring(x, z, BLUE, 0.9, 0.4, 0.36, 0.012);
    for (let i = 0; i < 10; i++) {
      const a = fx.rnd() * 6.283;
      fx.puff(p.set(x + Math.cos(a) * 0.016, BOARD.top + 0.005, z + Math.sin(a) * 0.016), v.set(Math.cos(a) * 0.2, 0.05 + fx.rnd() * 0.08, Math.sin(a) * 0.2), 0.3 + fx.rnd() * 0.15, 0.006, 0.017, PALE, 0.45);
    }
    fx.spray(p.set(x, BOARD.top + 0.006, z), 16, PALE, 0.22, 0.4, 0.5, 0.001, BLUE);
    this.w.cue('tigerJump', x);
  }
  /** 온 무게로 */
  private stomp(): void {
    const { fx, ground, flock } = this.w;
    const { x, z } = this.b;
    fx.shake(0.75);
    ground.thump(x, z, 0.62, 0.1);
    ground.glow(this.cell, PALE, 1);
    fx.ring(x, z, BLUE, 3, 0.8, 0.5, 0.013, 0, 0.03);
    fx.ring(x, z, BLUE, 1.8, 0.56, 0.6, 0.02, 0.05, 0.018);
    fx.ring(x, z, BLUE, 0.9, 0.5, 0.6, 0.014, 0.17);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * 6.283 + fx.rnd() * 0.3;
      const out = 0.3 + fx.rnd() * 0.16;
      fx.puff(p.set(x + Math.cos(a) * 0.03, BOARD.top + 0.006, z + Math.sin(a) * 0.03), v.set(Math.cos(a) * out, 0.05 + fx.rnd() * 0.1, Math.sin(a) * out), 0.34 + fx.rnd() * 0.2, 0.008, 0.02 + fx.rnd() * 0.006, i % 3 ? PALE : BLUE, 0.5);
    }
    for (let i = 0; i < 22 * fx.much; i++) {
      const a = fx.rnd() * 6.283;
      const out = 0.35 + fx.rnd() * 0.6;
      fx.leaves.throw(p.set(x + Math.cos(a) * 0.03, BOARD.top + 0.01, z + Math.sin(a) * 0.03), v.set(Math.cos(a) * out, 0.35 + fx.rnd() * 0.45, Math.sin(a) * out), 0.013 + 0.008 * fx.rnd(), 0.9 + fx.rnd() * 0.5, LEAF[i % 4]!, fx.rnd);
    }
    fx.spray(p.set(x, BOARD.top + 0.008, z), 46, PALE, 0.55, 0.6, 0.7, 0.0013, BLUE);
    flock.shove(xOf(this.cell), yOf(this.cell), 7, 2.6, 0.7);
    flock.ripple(x, z, 0.72, 0.26, 0.42);
    this.w.cue('tigerLand', x);
  }
  private roar(): void {
    const { fx } = this.w;
    this.w.cue('tigerRoar', this.b.x);
    fx.shake(0.22);
    for (let i = 0; i < 3; i++) fx.ring(this.b.x, this.b.z, i ? BLUE : PALE, 0.8, 0.7, 0.5, 0.012, i * 0.07);
  }

  claims(id: number): number {
    return id === this.id ? this.hit : -1;
  }
  cheer(x: number, z: number, out: THREE.Vector2): number {
    if (this.t < 0.05 || this.t > this.land + 0.75) return 0;
    return smooth(0.17, 0.04, toward(x, z, this.at.x, this.at.z, out)) * 0.9;
  }
  guide(o: Soul, a: number, out: THREE.Vector3): boolean {
    // 얼굴 곁에, 백호와 떨어져 나란히 떠오른다
    // 바라보는 쪽에 자리가 없으면 등 위로 떠오른다
    const room = Math.abs(this.b.x + this.side * 0.1) < 0.17;
    out.set(this.at.x + this.side * (room ? 0.1 : -0.075), this.at.y + (room ? 0.06 : 0.125) + 0.01 * Math.sin(a * 9 + o.i), this.at.z - 0.012);
    return !this.done;
  }
  end(): void {
    if (this.fig) this.w.zoo.back(this.fig, 'tiger');
  }
}
const p = new V();
const v = new V();
const q3 = new V();
const PAWS = ['pawL', 'pawR', 'toeL', 'toeR'];
const q = new THREE.Quaternion();
const X = new V(1, 0, 0);
const Y = new V(0, 1, 0);
const Z = new V(0, 0, 1);
const BONES = ['head', 'chest', 'spine', 'hips', 'tail3', 'tail7', 'armL', 'armR', 'legL', 'legR'];
