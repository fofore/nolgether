// 한 마리의 잠: 졸림 → 하품 → 잠 → 뒤척임 → 깸. 표정, 숨, 귀, 말랑함을 움직인다. 규칙(sim)은 이것을 모른다.
import { FEEL } from '../numbers.js';
import type { Pose } from './herd.ts';

export type Place = 'held' | 'fall' | 'bed' | 'up';
/** 자는 모습 넷: 입을 다물고, 입을 벌리고 콧방울, 혀를 빼물고, 웃으며 */
export const STYLES = ['shut', 'bubble', 'tongue', 'smile'] as const;

export interface Around {
  place: Place;
  /** 도는 빠르기 (화면에서 왼쪽으로 도는 쪽이 +) */
  spin: number;
  vx: number;
  vy: number;
  /** 뒤척임 0~1: 테두리에 가까울수록 크다 */
  restless: number;
  /** 곁의 동물 쪽으로 기대는 기울기 */
  lean: number;
  /** 테두리를 넘은 채로 있은 정도 0~1 */
  over: number;
}

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const bump = (k: number): number => Math.sin(clamp(k, 0, 1) * Math.PI);

export class Sleeper {
  readonly pose: Pose;
  readonly style: (typeof STYLES)[number];
  /** 눌림: 대칭 행렬 [1+a, b; b, 1-a]. 어느 쪽으로든 눌리고 넓이는 거의 그대로다 */
  private va = 0;
  private vb = 0;
  /** 전체 크기의 들썩임 */
  swell = 0;
  private vs = 0;
  private age: number;
  private yawning = 0;
  private yawnFor = 1.25;
  private smiling = 0;
  private peeking = 0;
  private peekEye = 0;
  private twitch = 0;
  private twitchEar = 0;
  private next: number;
  private blink = 0;
  private bed = 0;
  private up = -1;
  /** 돌아누운 쪽 */
  side: 1 | -1;
  private eyes = 0.45;
  private ears = 0;
  private vEars = 0;
  private droop = 0;
  private readonly own: number;
  private readonly rand: () => number;

  constructor(kind: number, r: number, rand: () => number = Math.random) {
    this.rand = rand;
    this.own = rand();
    this.age = rand() * 9;
    this.side = rand() < 0.5 ? -1 : 1;
    this.next = 1 + rand() * 2;
    this.style = STYLES[Math.floor(rand() * 4)]!;
    this.pose = {
      kind, r, x: 0, y: 0, z: 0, turn: 0, a: 0, b: 0, tall: 1, yaw: 0, pitch: 0, eyeL: 0.45, eyeR: 0.45, mouth: 0, tongue: 0,
      headPitch: 0, headYaw: 0, headRoll: 0, happy: 0, earL: 0, earR: 0, tail: 0, breath: 0, fade: 1, warm: 0, paws: 0, solid: true, hug: false, close: false, near: -1,
    };
  }

  /** (nx, ny) 쪽으로 눌린다 */
  squash(nx: number, ny: number, amount: number): void {
    const k = Math.min(FEEL.squashMost, amount) * Math.sqrt(FEEL.squashSpring) * 1.5;
    this.va -= k * (nx * nx - ny * ny);
    this.vb -= k * 2 * nx * ny;
    this.vEars -= amount * 9;
  }
  /** 손에서 놓인 자리와의 차이 (바구니 칸): 떨어지며 제자리로 돌아온다. 화면에서는 늘 0 */
  offY = 0;
  offZ = 0;
  /** 태어난 지 */
  born = 9;
  /** 둘이 하나로 부풀며 태어난다 */
  grow(): void {
    this.born = 0;
    this.swell = -0.1;
    this.vs = 3.6;
  }
  yawn(wait = 0, sec = 1.25): void {
    if (this.yawning > 0) return;
    this.yawnFor = sec;
    this.yawning = sec + wait;
  }
  smile(sec: number): void {
    this.smiling = Math.max(this.smiling, sec);
    this.peeking = 0;
  }
  /** 기뻐서 폴짝 부푼다 */
  hop(): void {
    this.vs += 2.4;
    this.vEars += 3;
  }
  /** 자면서 귀만 쫑긋 */
  stir(): void {
    if (this.twitch <= 0) {
      this.twitch = 0.5;
      this.twitchEar = this.rand() < 0.5 ? 0 : 1;
    }
  }
  wake(wait: number): void {
    if (this.up < 0) this.up = -1e-3 - wait;
    this.up = Math.max(this.up, -wait - 1e-3);
    this.waking = true;
  }
  private waking = false;
  /** 자는 중인가 (콧방울과 z) */
  get asleep(): boolean {
    return this.bed > 1.9 && this.yawning <= 0 && this.smiling <= 0 && this.peeking <= 0 && !this.waking;
  }

  update(dt: number, m: Around): Pose {
    const p = this.pose;
    this.age += dt;
    this.born += dt;
    const bed = m.place === 'bed';
    this.bed = bed ? this.bed + dt : 0;

    // ── 뒤척임: 테두리에 가까울수록 자주
    this.next -= dt * (0.25 + m.restless * 1.6);
    if (bed && this.next < 0 && !this.waking && this.bed > 2 && this.smiling <= 0 && this.yawning <= 0) {
      this.next = 1.1 + this.rand() * 1.6;
      const k = this.rand();
      if (m.restless < 0.15 || k < 0.25) this.stir();
      else if (k < 0.6) {
        this.side = this.side < 0 ? 1 : -1;
        this.vs += 0.9;
        this.stir();
      } else {
        this.peeking = 0.9 + this.rand() * 0.9;
        this.peekEye = this.rand() < 0.5 ? 0 : 1;
      }
    }
    this.peeking = Math.max(0, this.peeking - dt);
    this.twitch = Math.max(0, this.twitch - dt);
    this.smiling = Math.max(0, this.smiling - dt);
    if (this.yawning > 0) this.yawning = Math.max(0, this.yawning - dt);
    this.blink -= dt;
    if (this.blink < -0.16) this.blink = 1.6 + this.rand() * 2.6;

    // ── 얼굴
    let [eyeL, eyeR, mouth, tongue, happy] = [0, 0, 0, 0, 0];
    let [nod, look, tilt] = [0.06, 0, 0];
    let stretch = 0;
    const yk = this.yawning > 0 && this.yawning <= this.yawnFor ? 1 - this.yawning / this.yawnFor : -1;
    if (m.place === 'held') {
      // 꾸벅꾸벅
      const doze = Math.sin(this.age * 1.5) * 0.5 + Math.sin(this.age * 0.63) * 0.5;
      this.eyes += (0.52 + doze * 0.16 - this.eyes) * Math.min(1, dt * 5);
      eyeL = eyeR = this.blink < 0 ? 0 : this.eyes;
      nod = 0.05 + Math.max(0, -doze) * 0.24;
      tilt = Math.sin(this.age * 0.8) * 0.07;
    } else if (m.place === 'fall') {
      this.eyes = Math.max(0, this.eyes - dt * 1.6);
      eyeL = eyeR = this.eyes;
      nod = -0.04;
    } else if (bed) {
      this.eyes = Math.max(0, this.eyes - dt * 1.2);
      eyeL = eyeR = this.eyes;
      if (this.bed > 1.2) {
        if (this.style === 'bubble') mouth = 0.3 + p.breath * 0.06;
        if (this.style === 'tongue') tongue = 1;
        if (this.style === 'smile') happy = 1;
      }
      look = this.side * 0.16;
      tilt = this.side * -0.1;
      if (this.peeking > 0) {
        const k = Math.min(1, this.peeking * 6);
        const e = (this.blink < 0 ? 0 : 0.78) * k;
        if (this.peekEye) eyeR = Math.max(eyeR, e);
        else eyeL = Math.max(eyeL, e);
        mouth = tongue = 0;
        nod = -0.06;
      }
      if (m.over > 0.12) {
        // 떨어질락 말락: 두 눈이 게슴츠레
        const e = this.blink < 0 ? 0 : 0.5;
        eyeL = Math.max(eyeL, e);
        eyeR = Math.max(eyeR, e);
        mouth = tongue = 0;
      }
    }
    if (this.smiling > 0) {
      // 활짝 웃고, 다시 졸려한다
      if (this.smiling > 0.35) [happy, eyeL, eyeR, mouth] = [1, 0, 0, 0];
      else eyeL = eyeR = 0.42;
      tongue = 0;
      nod = -0.1;
      tilt = Math.sin(this.age * 7) * 0.05;
      this.eyes = 0.3;
    }
    if (this.waking) {
      this.up += dt;
      const t = this.up;
      if (t < 0) eyeL = eyeR = 0;
      else {
        this.yawning = 0;
        const open = t < 0.5 ? (Math.sin(t * 25) > 0.2 ? 0.5 : 0) : 0.62 + Math.min(1, (t - 0.5) * 3) * 0.38;
        eyeL = eyeR = this.blink < 0 ? 0 : open;
        [mouth, tongue, happy, nod, look, tilt] = [0, 0, 0, 0, 0, 0];
        // 기지개와 하품
        const k = clamp((t - 0.85) / 1.35, 0, 1);
        if (k > 0 && k < 1) {
          stretch = bump(k);
          mouth = bump(k * 1.05) * 0.95;
          if (k > 0.12 && k < 0.86) [eyeL, eyeR, happy] = [0, 0, 1];
          nod = -0.24 * stretch;
        } else if (this.smiling > 0 && k >= 1) {
          // 다 깬 다음에 기뻐할 때
          [happy, eyeL, eyeR, nod] = [1, 0, 0, -0.1];
          tilt = Math.sin(this.age * 7) * 0.05;
        }
      }
    } else if (yk >= 0) {
      const k = Math.sin(Math.min(1, yk * 1.12) * Math.PI) ** 0.8;
      mouth = Math.max(0, k);
      tongue = 0;
      nod = -0.26 * mouth;
      if (yk > 0.1 && yk < 0.86) [eyeL, eyeR, happy] = [0, 0, 1];
      stretch = mouth * 0.16;
      this.eyes = Math.min(this.eyes, 0.36);
    }

    const near = (now: number, to: number, speed: number): number => now + (to - now) * Math.min(1, dt * speed);
    p.eyeL = near(p.eyeL, eyeL, 22);
    p.eyeR = near(p.eyeR, eyeR, 22);
    if (eyeL === 0 && p.eyeL < 0.12) p.eyeL = 0;
    if (eyeR === 0 && p.eyeR < 0.12) p.eyeR = 0;
    p.mouth = near(p.mouth, mouth, 16);
    p.tongue = near(p.tongue, tongue, 9);
    p.happy = happy;
    p.headPitch = near(p.headPitch, nod, 7);
    p.headYaw = near(p.headYaw, look, 5);
    p.headRoll = near(p.headRoll, tilt + (bed && !this.waking ? m.lean * 0.55 : 0), 5);
    p.yaw = near(p.yaw, bed && !this.waking ? this.side * (0.14 + this.own * 0.16) : 0, 4);
    p.paws = near(p.paws, stretch, 14);
    p.tall = near(p.tall, 1 + stretch * 0.11, 14);
    p.warm = near(p.warm, m.over * 0.6 * (0.75 + 0.25 * Math.sin(this.age * 9)), 8);

    // ── 숨: 들이쉬고, 조금 머물고, 내쉰다. 클수록 느리다
    const beat = (this.age * 6.28) / (2.3 + p.r * 0.75);
    p.breath = near(p.breath, Math.sin(beat + Math.sin(beat) * 0.45) * (bed ? 1 : 0.6), 14);

    // ── 귀와 꼬리: 몸보다 늦게 따라온다
    const pull = clamp(-m.vx * 0.016 - m.spin * 0.05, -0.5, 0.5);
    this.vEars += (pull - this.ears) * 190 * dt - this.vEars * Math.min(1, 9 * dt);
    this.ears = clamp(this.ears + this.vEars * dt, -0.7, 0.7);
    this.droop = near(this.droop, m.place === 'fall' ? -0.28 : bed && !this.waking && this.peeking <= 0 ? 0.2 : 0, 6);
    const flick = this.twitch > 0 ? Math.sin(this.twitch * 44) * 0.32 * Math.min(1, this.twitch * 4) : 0;
    p.earL = this.ears + this.droop + (this.twitchEar ? 0 : flick) + stretch * 0.15;
    p.earR = this.ears - this.droop - (this.twitchEar ? flick : 0) - stretch * 0.15;
    p.tail = this.ears * 0.5 + Math.sin(this.age * 0.9) * 0.035 + (kindTrunk(p.kind) ? p.mouth * 0.95 : flick * 0.2);

    // ── 구를 때는 함께 돌고, 멈추면 천천히 바로 눕는다
    p.turn += m.spin * dt;
    if (p.turn > Math.PI) p.turn -= Math.PI * 2;
    if (p.turn < -Math.PI) p.turn += Math.PI * 2;
    const rest = bed && !this.waking ? m.lean + (this.own - 0.5) * 0.16 + Math.sin(this.age * 5) * 0.05 * m.over : 0;
    p.turn += (rest - p.turn) * Math.min(1, dt * FEEL.upright * Math.max(0, 1 - Math.abs(m.spin) / 5));

    // ── 말랑함: 제자리로 돌아오는 용수철
    const v = m.place === 'fall' ? Math.min(0.07, Math.hypot(m.vx, m.vy) * FEEL.stretch) : 0;
    let left = Math.min(dt, 0.05);
    while (left > 0) {
      const h = Math.min(left, 1 / 240);
      left -= h;
      const damp = Math.max(0, 1 - FEEL.squashDamp * h);
      this.va = (this.va - (p.a + v) * FEEL.squashSpring * h) * damp;
      this.vb = (this.vb - p.b * FEEL.squashSpring * h) * damp;
      this.vs = (this.vs - this.swell * 260 * h) * Math.max(0, 1 - 12 * h);
      p.a += this.va * h;
      p.b += this.vb * h;
      this.swell += this.vs * h;
    }
    const most = FEEL.squashMost;
    p.a = clamp(p.a, -most, most);
    p.b = clamp(p.b, -most, most);
    return p;
  }
}

/** 코끼리는 하품할 때 코를 치운다 */
const kindTrunk = (kind: number): boolean => kind === 8;
