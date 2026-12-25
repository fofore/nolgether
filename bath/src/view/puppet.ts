// 한 마리의 겉모습: 표정, 눈길, 말랑함, 고개. 규칙(sim)은 이것을 모른다.
import { FEEL } from '../numbers.js';
import type { Face } from './animals.ts';

export class Puppet {
  /** 고개의 기울기 */
  turn: number;
  /** 눌림: 대칭 행렬 [1+a, b; b, 1-a]. 어느 쪽으로든 눌리고 넓이는 거의 그대로다 */
  a = 0;
  b = 0;
  /** 전체 크기의 들썩임 */
  s = 0;
  private va = 0;
  private vb = 0;
  private vs = 0;
  /** 쳐다보는 쪽 */
  lx = 0;
  ly = -0.6;
  private ouch = 0;
  private happy = 0;
  private blink: number;
  private fear = 0;
  /** 저마다 조금씩 다르게 */
  private readonly own: number;
  private readonly lean: number;

  constructor(rand: () => number = Math.random) {
    this.own = rand();
    this.lean = (rand() - 0.5) * 0.24;
    this.turn = this.lean;
    this.blink = 1 + rand() * 4;
  }

  /** (nx, ny) 쪽으로 눌린다 */
  squash(nx: number, ny: number, amount: number): void {
    const k = Math.min(FEEL.squashMost, amount) * Math.sqrt(FEEL.squashSpring) * 1.5;
    this.va -= k * (nx * nx - ny * ny);
    this.vb -= k * 2 * nx * ny;
  }
  /** 부풀며 태어난다 */
  swell(k = 1): void {
    this.s = -0.12 * k;
    this.vs = 6 * k;
  }
  hurt(): void {
    // 갓 합쳐져 웃는 동안에는 웃음이 이긴다
    if (this.happy < FEEL.happyFor * 0.55) this.ouch = FEEL.ouchFor;
  }
  cheer(sec: number): void {
    this.happy = Math.max(this.happy, sec);
    this.ouch = 0;
  }

  /**
   * @param fall 떨어지는 빠르기 (떨어지는 중이 아니면 0)
   * @param afraid 욕조가 거의 찼나. deep = 위에서 얼마나 깊이 있나 0~1: 겁은 위에서부터 번진다
   */
  update(dt: number, m: { w: number; vx: number; vy: number; fall: boolean; toX: number; toY: number; afraid: boolean; deep: number }): void {
    this.ouch = Math.max(0, this.ouch - dt);
    if (!this.ouch) this.happy = Math.max(0, this.happy - dt);
    this.blink -= dt;
    if (this.blink < -0.13) this.blink = 2.2 + this.own * 2 + Math.random() * 3.2;
    const slow = 0.12 + m.deep * 0.45 + this.own * 0.2;
    this.fear = Math.max(0, Math.min(1, this.fear + (m.afraid ? dt / slow : -dt / (slow + 0.3))));

    // 구를 때는 함께 돌고, 멈추면 고개를 바로 세운다
    this.turn += m.w * dt;
    if (this.turn > Math.PI) this.turn -= Math.PI * 2;
    if (this.turn < -Math.PI) this.turn += Math.PI * 2;
    const calm = Math.max(0, 1 - Math.abs(m.w) / 5);
    this.turn += (this.lean - this.turn) * Math.min(1, dt * FEEL.upright * calm);

    const near = Math.min(1, dt * (7 + this.own * 6));
    const d = Math.hypot(m.toX, m.toY) || 1;
    const far = Math.min(1, d / 2.5) / d;
    this.lx += (m.toX * far - this.lx) * near;
    this.ly += (m.toY * far - this.ly) * near;

    // 말랑함: 제자리로 돌아오는 용수철. 떨어지는 동안에는 길쭉한 쪽이 제자리
    const v = m.fall ? Math.min(0.16, Math.hypot(m.vx, m.vy) * FEEL.stretch) : 0;
    let left = Math.min(dt, 0.05);
    while (left > 0) {
      const h = Math.min(left, 1 / 240);
      left -= h;
      const damp = Math.max(0, 1 - FEEL.squashDamp * h);
      this.va = (this.va - (this.a + v) * FEEL.squashSpring * h) * damp;
      this.vb = (this.vb - this.b * FEEL.squashSpring * h) * damp;
      this.vs = (this.vs - this.s * 520 * h) * Math.max(0, 1 - 15 * h);
      this.a += this.va * h;
      this.b += this.vb * h;
      this.s += this.vs * h;
    }
    const most = FEEL.squashMost;
    this.a = Math.max(-most, Math.min(most, this.a));
    this.b = Math.max(-most, Math.min(most, this.b));
  }

  /** 앞의 것일수록 먼저: 질끈 > 활짝 > 떨어지는 중 > 겁 > 깜빡 > 평소 */
  face(fall: boolean): Face {
    if (this.ouch > 0) return 'ouch';
    if (this.happy > 0) return 'happy';
    if (fall) return 'fall';
    if (this.fear >= 1) return 'scared';
    return this.blink < 0 ? 'blink' : 'calm';
  }
  get scared(): boolean {
    return this.fear >= 1;
  }
}
