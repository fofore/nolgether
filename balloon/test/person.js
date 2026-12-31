// 폰으로 하는 사람의 흉내: 컴퓨터의 솜씨를 재는 데 쓴다.
//
// 본 (모두 어림잡은 것, 임시값):
// - 알아채기: 상대가 친 것을 보고 see초 (0.05초쯤 흩어진다). 내리치기 전에 장갑이 뒤로 젖혀지므로 맨 반응(0.3초쯤)보다 조금 빠르다.
// - 새 풍선은 1초쯤 보고 나서 친다.
// - 손가락 옮기기: 멀수록 오래 (피츠의 법칙꼴). 화면이 작아서 코트 끝에서 끝까지도 0.3초쯤.
// - 겨누기: 움직이는 풍선을 누르므로 풍선이 빠를수록 빗나간다. 풍선 둘레 12px(2.5cm쯤)까지는 맞은 것. 빗나가면 다시 겨눈다.
// - 고르기: 받아서 띄우고, 빛나면 smash의 비율로 세게 민다. 아니면 밀어 넘긴다. 민 쪽도 조금 흔들린다.
import { BALL, RULES, ballAt, canHit, ready, sign, speedAt, spread } from '../src/sim/index.js';

export const PEOPLE = {
  처음: { see: 0.34, seeMore: 0.07, slow: 0.15, off: 0.05, blind: 0.045, smash: 0.3, set: 0.5, rush: 0.35, power: 0.55, lapse: 0.05 },
  보통: { see: 0.28, seeMore: 0.05, slow: 0.12, off: 0.034, blind: 0.036, smash: 0.65, set: 0.75, rush: 0.2, power: 0.7, lapse: 0.03 },
  익숙: { see: 0.24, seeMore: 0.04, slow: 0.1, off: 0.024, blind: 0.026, smash: 0.85, set: 0.85, rush: 0.1, power: 0.85, lapse: 0.01 },
};

export class Person {
  constructor(side, who, rng) {
    Object.assign(this, { side, p: PEOPLE[who], rng, seen: -1, act: Infinity, x: 0, z: 0.3, want: 'tap' });
    this.v = { x: 0, y: 0, z: 0 };
    this.w = { x: 0, y: 0, z: 0 };
  }
  /** 이번 장면에 치면 손짓 */
  update(m) {
    const { p, rng, side, v, w } = this;
    const s = sign(side);
    if (m.flights !== this.seen) {
      this.seen = m.flights;
      this.act = Infinity;
      if (m.phase === 'rally' && m.turn === side) this.plan(m, m.flight.kind === 'serve' ? 0.9 + rng() * 0.6 : m.flight.by === side ? 0.05 : p.see + spread(rng) * p.seeMore);
    }
    if (m.phase !== 'rally' || m.t < this.act) return null;
    if (!canHit(m, side)) return null;
    // 이 순간에 누른다
    ballAt(m, m.t, v);
    speedAt(m, m.t, w);
    const sd = p.off + p.blind * Math.hypot(w.x, w.y, w.z);
    if (Math.hypot(spread(rng) * sd, spread(rng) * sd) > BALL.r + 0.025 || rng() < p.lapse) {
      this.act = m.t + 0.2 + rng() * 0.1;
      return null;
    }
    this.x = v.x * s;
    this.z = v.z * s;
    this.act = Infinity;
    if (this.want === 'tap') return { kind: 'tap', dx: spread(rng) * 0.4, dz: 0, power: 0 };
    const hard = this.want === 'smash' && ready(m);
    const to = (rng() * 2 - 1) * 0.26;
    const [dx, dz] = [to - v.x * s + spread(rng) * 0.06, -(v.z * s + 0.42)];
    const len = Math.hypot(dx, dz);
    const power = Math.max(0.05, Math.min(1, hard ? p.power + spread(rng) * 0.18 : 0.45 + spread(rng) * 0.2));
    return { kind: 'push', dx: (dx / len) * s, dz: (dz / len) * s, power };
  }
  plan(m, see) {
    const { p, rng, side, v } = this;
    const s = sign(side);
    const used = m.touches;
    const last = used >= RULES.touches - 1;
    this.want = used > 0 && rng() < p.smash ? 'smash' : !last && rng() < (used === 0 ? p.set : p.set * 0.4) ? 'tap' : 'push';
    let t = m.t + see;
    ballAt(m, t, v);
    t += p.slow + 0.1 * Math.log2(1 + Math.hypot(v.x * s - this.x, v.z * s - this.z) / 0.1);
    // 급하지 않으면 알맞은 높이를 기다린다
    const end = m.flight.start + m.flight.leg.time / m.flight.pace;
    if (this.want === 'smash') {
      let [best, high] = [t, -1];
      for (let k = t; k < end - 0.1; k += 0.03) {
        ballAt(m, k, v);
        if (v.y > high && v.z * s < 0.4) [best, high] = [k, v.y];
      }
      t = best + rng() * 0.1;
    } else if (rng() > p.rush) {
      for (let k = t; k < end - 0.15; k += 0.03) {
        ballAt(m, k, v);
        t = k;
        if (v.z * s > 0.05 && v.y < 0.3) break;
      }
    }
    this.act = t;
  }
}
