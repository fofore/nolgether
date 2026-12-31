// 컴퓨터: 떠 있는 장갑 두 짝. 사람처럼 늦게 알아채고, 장갑의 빠르기에 끝이 있다. 억지로 봐주지 않는다:
// 닿을 수 있는 때와 자리를 골라 그리로 가고, 늦거나 잘못 짚으면 놓친다.
import { ballAt, canHit, landing, sign, speedAt } from './match.js';
import { BALL, LEVELS, RULES, SHOT } from './numbers.js';
import { spread } from './rng.js';
import { canSmash } from './shot.js';

/** @typedef {keyof typeof LEVELS} Level */
/** @typedef {import('./match.js').Match} Match */
/** @typedef {import('./match.js').Side} Side */
/** @typedef {import('./shot.js').Touch} Touch */
/** @typedef {{ x: number, y: number, z: number }} Vec */
/** 칠 때, 어느 장갑으로, 장갑이 갈 곳(제 눈으로), 어떻게 @typedef {{ t: number, hand: 0 | 1, x: number, y: number, z: number, touch: Touch, hard: boolean }} Plan */

/** 장갑이 쉬는 자리: 옆으로, 위로, 그물에서 */
export const REST = { x: 0.15, y: 0.17, z: 0.33 }; // 임시값
/** 장갑의 반지름. 풍선에 이만큼 가까우면 닿은 것 */
const GLOVE = 0.04; // 임시값

const { min, max, hypot } = Math;
/** @param {number} a @param {number} lo @param {number} hi */
const clamp = (a, lo, hi) => min(hi, max(lo, a));

export class Cpu {
  /** @param {Side} side @param {Level} level @param {import('./rng.js').Rng} rng */
  constructor(side, level, rng) {
    this.side = side;
    this.level = level;
    this.rng = rng;
    /** 장갑의 자리. 제 눈으로 본 것 (제 쪽이 +z) */
    this.hands = [{ x: -REST.x, y: REST.y, z: REST.z }, { x: REST.x, y: REST.y, z: REST.z }];
    /** @type {Plan | null} */
    this.plan = null;
    this.seen = -1;
    this.wake = 0;
    /** 상대가 마지막으로 친 자리 (제 눈으로 본 x): 그 반대쪽이 비었다 */
    this.gone = 0;
    /** @type {Vec} */
    this.v = { x: 0, y: 0, z: 0 };
    /** @type {Vec} */
    this.w = { x: 0, y: 0, z: 0 };
  }

  /** 새 판 */
  reset() {
    this.plan = null;
    this.seen = -1;
    this.gone = 0;
  }

  /** 장면마다. 지금 치면 그 손짓을 돌려준다 (판의 좌표 그대로) @param {Match} m @param {number} dt @returns {Touch | null} */
  update(m, dt) {
    const { side } = this;
    const rules = LEVELS[this.level];
    if (m.flights !== this.seen) {
      const { flight: f } = m;
      const mine = f.by === side && f.kind !== 'graze';
      // 내가 띄운 것은 어디로 갈지 알고, 상대가 친 것은 보고 나서야 안다
      this.wake = m.t + (f.kind === 'serve' ? 0.5 + this.rng() * 0.5 : mine ? 0.08 : max(0.12, rules.see + spread(this.rng) * rules.seeMore) * (f.kind === 'graze' ? 0.7 : 1));
      if (f.by !== side && f.kind !== 'serve') this.gone = f.leg.x * sign(side);
      if (f.by === side || f.kind === 'serve') this.plan = null;
      this.seen = m.flights;
    }
    if (this.wake && m.t >= this.wake) {
      this.wake = 0;
      this.plan = m.phase === 'rally' && m.turn === side ? this.think(m) : null;
    }
    const { plan } = this;
    for (const i of [0, 1]) {
      const h = this.hands[i];
      const go = plan && plan.hand === i;
      // 상대 차례에는 제자리로 천천히
      this.move(h, go ? plan.x : (i ? 1 : -1) * REST.x, go ? plan.y : REST.y, go ? plan.z : REST.z, rules.speed * (go ? 1 : 0.5) * dt);
    }
    if (!plan || m.t < plan.t) return null;
    if (canHit(m, side)) {
      const p = this.own(ballAt(m, m.t, this.v));
      const h = this.hands[plan.hand];
      if (hypot(p.x - h.x, p.y - h.y, p.z - h.z) <= BALL.r + GLOVE) {
        this.plan = null;
        const { touch } = plan;
        const s = sign(side);
        return s === 1 ? touch : { ...touch, dx: -touch.dx, dz: -touch.dz };
      }
    }
    // 놓쳤다. 아직 떠 있으면 한 번 더
    if (m.t > plan.t + 0.06) {
      this.plan = null;
      if (m.phase === 'rally' && m.turn === side) this.wake = m.t + rules.see * 0.6;
    }
    return null;
  }

  /** 제 눈으로 (그 자리에서 바꾼다) @param {Vec} p */
  own(p) {
    const s = sign(this.side);
    p.x *= s;
    p.z *= s;
    return p;
  }

  /** @param {Vec} h @param {number} x @param {number} y @param {number} z @param {number} most */
  move(h, x, y, z, most) {
    const [dx, dy, dz] = [x - h.x, y - h.y, z - h.z];
    const d = hypot(dx, dy, dz);
    const k = d <= most ? 1 : most / d;
    h.x += dx * k;
    h.y += dy * k;
    h.z += dz * k;
  }

  /** 언제 어디서 어떻게 칠지 @param {Match} m @returns {Plan | null} */
  think(m) {
    const { rng, v, w } = this;
    const rules = LEVELS[this.level];
    const used = m.touches;
    const last = used >= RULES.touches - 1;
    const smash = used > 0 && rng() < rules.smash;
    const set = !last && !smash && rng() < (used === 0 ? rules.set : rules.set * 0.5);
    const end = min(landing(m).t, m.t + 2.5) - 0.02;
    let best = null;
    let score = -Infinity;
    for (let t = m.t; t < end; t += 0.025) {
      const p = this.own(ballAt(m, t, v));
      if (p.z < 0.03 || p.y < 0.1) continue;
      const hit = smash && canSmash(p, used);
      // 손이 갈 곳: 띄울 때는 밑, 넘길 때는 뒤, 내리칠 때는 뒤 위
      const back = set ? 0.02 : 0.05;
      const up = set ? -0.055 : hit ? 0.03 : -0.02;
      const near = (/** @type {number} */ i) => hypot(this.hands[i].x - p.x, this.hands[i].y - p.y - up, this.hands[i].z - p.z - back) - GLOVE;
      const hand = near(0) < near(1) ? 0 : 1;
      if (near(hand) > rules.speed * (t - m.t)) continue;
      // 편한 높이에서. 내리칠 수 있으면 가장 높을 때
      const s = hit ? 10 + p.y - Math.abs(p.z - 0.2) * 0.3 : -Math.abs(p.y - (smash ? 0.5 : 0.27)) - (t - m.t) * 0.1;
      if (s <= score) continue;
      score = s;
      best = { t, hand: /** @type {0 | 1} */ (hand), x: p.x, y: p.y + up, z: p.z + back, hit };
    }
    if (!best) {
      // 못 닿는다: 떨어질 곳으로 몸을 던져 본다
      const t = end - 0.01;
      const p = this.own(ballAt(m, max(m.t, t), v));
      const hand = Math.abs(this.hands[0].x - p.x) < Math.abs(this.hands[1].x - p.x) ? 0 : 1;
      best = { t, hand: /** @type {0 | 1} */ (hand), x: p.x, y: p.y, z: p.z, hit: false };
    }
    // 빠른 풍선일수록 잘못 짚는다
    const q = speedAt(m, best.t, w);
    const slip = rules.miss * max(0, hypot(q.x, q.y, q.z) - 0.45);
    const p = this.own(ballAt(m, best.t, v));
    const touch = set ? this.lift(p) : this.send(p, best.hit);
    return { t: best.t, hand: best.hand, x: best.x + spread(rng) * slip, y: best.y, z: best.z + spread(rng) * slip, touch, hard: best.hit };
  }

  /** 내리치기 좋은 곳으로 띄운다: 그물 가까이, 가운데로 @param {Vec} p @returns {Touch} */
  lift(p) {
    const e = LEVELS[this.level].aim * 4;
    return { kind: 'tap', dx: clamp(-p.x * 2 + spread(this.rng) * e, -1, 1), dz: clamp((0.2 - p.z) * 4 + spread(this.rng) * e, -1, 1), power: 0 };
  }

  /** 넘긴다 @param {Vec} p @param {boolean} hard @returns {Touch} */
  send(p, hard) {
    const { rng } = this;
    const { corner, aim, power: most } = LEVELS[this.level];
    const free = this.gone > 0 ? -1 : 1;
    const x = rng() < corner ? free * SHOT.side * (0.75 + rng() * 0.25) : (rng() * 2 - 1) * 0.18;
    const power = hard ? clamp(most + spread(rng) * 0.1, SHOT.smash.from + 0.02, 1) : clamp(0.15 + rng() * most * 0.9, 0, 1);
    const deep = hard ? 0.42 : SHOT.over.near + (SHOT.over.far - SHOT.over.near) * power;
    const dx = x + spread(rng) * aim - p.x;
    const dz = -(p.z + deep);
    const len = hypot(dx, dz);
    return { kind: 'push', dx: dx / len, dz: dz / len, power };
  }
}

