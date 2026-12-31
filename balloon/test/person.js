// 폰으로 하는 사람의 흉내: 컴퓨터의 솜씨를 재는 데 쓴다.
//
// 본 (모두 어림잡은 것, 임시값):
// - 알아채기: 상대가 친 것을 보고 see초 (0.05초쯤 흩어진다). 내리치기 전에 장갑이 뒤로 젖혀지므로 맨 반응(0.3초쯤)보다 조금 빠르다.
// - 새 풍선은 1초쯤 보고 나서 친다.
// - 손가락 옮기기: 멀수록 오래 (피츠의 법칙꼴). 화면이 작아서 코트 끝에서 끝까지도 0.3초쯤.
// - 겨누기: 움직이는 풍선을 누르므로 풍선이 빠를수록 빗나간다. 풍선 둘레 12px(2.5cm쯤)까지는 맞은 것. 빗나가면 다시 겨눈다.
// - 고르기: 받아서 띄우고, 빛나면 smash의 비율로 세게 민다. 아니면 밀어 넘긴다. 민 쪽도 조금 흔들린다.
// - 회전에 속기: 바닥의 표시와 같은 식(foresee)으로 짐작한 곳으로 손가락을 옮긴다. 다시 보니 다른 곳이면 fix초 뒤에 고쳐 옮긴다.
// - 회전 쓰기: spin의 비율로 풍선의 옆이나 위를 노려 누른다. 가장자리를 노리므로 그만큼 헛누르기 쉽다.
//   가운데를 노렸어도 누른 자리가 흩어진 만큼은 (입력과 같은 숫자로) 돈다: 뜻하지 않은 회전도 함께 잰다.
import { readFileSync } from 'node:fs';
import { BALL, RULES, SPIN, ballAt, canHit, foresee, ready, sign, speedAt, spread, tricky } from '../src/sim/index.js';

/** 화면의 손가락이 쓰는 숫자 그대로 (src/numbers.ts의 FINGER.spin) */
const [FROM, FULL] = readFileSync(new URL('../src/numbers.ts', import.meta.url), 'utf8').match(/spin: \[([\d.]+), ([\d.]+)\]/).slice(1).map(Number);
const strength = (off) => Math.max(0, Math.min(1, (off - FROM) / (FULL - FROM)));
/** 옆이나 위를 노릴 때 누르는 자리 (반지름의 몇 배) */
const EDGE = 0.85;

export const PEOPLE = {
  처음: { see: 0.34, seeMore: 0.07, slow: 0.15, off: 0.05, blind: 0.045, smash: 0.3, set: 0.5, rush: 0.35, power: 0.55, lapse: 0.05, spin: 0, fix: 0.24 },
  보통: { see: 0.28, seeMore: 0.05, slow: 0.12, off: 0.034, blind: 0.036, smash: 0.65, set: 0.75, rush: 0.2, power: 0.7, lapse: 0.03, spin: 0.35, fix: 0.18 },
  익숙: { see: 0.24, seeMore: 0.04, slow: 0.1, off: 0.024, blind: 0.026, smash: 0.85, set: 0.85, rush: 0.1, power: 0.85, lapse: 0.01, spin: 0.6, fix: 0.14 },
};
// 회전을 얼마나 쓰는지만 다른 사람
for (const who of ['보통', '익숙']) {
  PEOPLE[who + '-곧게'] = { ...PEOPLE[who], spin: 0 };
  PEOPLE[who + '-회전만'] = { ...PEOPLE[who], spin: 1 };
  // 가까우면 거의 곧게 빠르게, 그물에서 조금 멀면 언제나 위를, 넘길 때는 가끔 옆을
  PEOPLE[who + '-때맞춰'] = { ...PEOPLE[who], spin: 0.35, wise: true };
}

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
    const [ex, ez] = [spread(rng) * sd, spread(rng) * sd];
    // 돌리려고 할 때: 내리칠 수 있는 자리면 곧은 것이 가장 빠르고, 조금 멀면 위를, 아니면 옆을
    const hard = this.want === 'smash' && ready(m);
    let [sx, sz] = [0, 0];
    const far = this.want === 'smash' && !hard && ready(m, 1);
    if (this.want !== 'tap' && (p.wise ? far || this.spin : this.spin)) {
      if (far) sz = -EDGE;
      else if (this.spin > 0.75 && hard) sz = -EDGE;
      else sx = this.spin < 0.4 ? -EDGE : EDGE;
    }
    // 헛누름에는 서두르다 놓친 것도 섞여 있다: 풍선에 맞은 자리의 흩어짐은 그 반쯤 (반지름의 1/3 남짓)
    const [px, pz] = [sx + (ex / BALL.r) * 0.5, sz + (ez / BALL.r) * 0.5];
    if (Math.hypot(ex, ez) > BALL.r + 0.025 || Math.hypot(px, pz) * BALL.r > BALL.r + 0.025 || rng() < p.lapse) {
      this.act = m.t + 0.2 + rng() * 0.1;
      return null;
    }
    this.x = v.x * s;
    this.z = v.z * s;
    this.act = Infinity;
    if (this.want === 'tap') return { kind: 'tap', dx: spread(rng) * 0.4, dz: 0, power: 0 };
    const beside = Math.sign(px) * strength(Math.abs(px));
    const top = strength(-pz);
    const smash = this.want === 'smash' && ready(m, top);
    const to = (rng() * 2 - 1) * 0.26;
    // 일부러 돌릴 때는 휠 만큼 반대쪽을 보고 민다
    const [dx, dz] = [to + (sx ? Math.sign(sx) * SPIN.bend * 0.7 : 0) - v.x * s + spread(rng) * 0.06, -(v.z * s + 0.42)];
    const len = Math.hypot(dx, dz);
    const power = Math.max(0.05, Math.min(1, smash ? p.power + spread(rng) * 0.18 : 0.45 + spread(rng) * 0.2));
    return { kind: 'push', dx: (dx / len) * s, dz: (dz / len) * s, power, side: beside, top };
  }
  /** 도는 풍선: at에 본 것으로 t에 있을 자리를 짐작해 손가락을 옮겨 두고, 어긋나면 고친다. 고친 뒤에 칠 수 있는 때 */
  chase(m, at, t) {
    const { p, v, w } = this;
    for (let i = 0; i < 4; i++) {
      const far = Math.hypot(foresee(m, at, t, w).x - ballAt(m, t, v).x, w.z - v.z);
      if (far < BALL.r * 0.6) return t;
      at = Math.max(at + p.fix, t - p.slow);
      t = Math.max(t, at + p.slow * 0.5 + 0.1 * Math.log2(1 + far / 0.1));
    }
    return t;
  }
  plan(m, see) {
    const { p, rng, side, v } = this;
    const s = sign(side);
    const used = m.touches;
    const last = used >= RULES.touches - 1;
    this.want = used > 0 && rng() < p.smash ? 'smash' : !last && rng() < (used === 0 ? p.set : p.set * 0.4) ? 'tap' : 'push';
    this.spin = p.spin && this.want !== 'tap' && rng() < p.spin ? rng() || 1 : 0;
    let t = m.t + see;
    const move = (/** @type {number} */ far) => p.slow + 0.1 * Math.log2(1 + far / 0.1);
    ballAt(m, t, v);
    t += move(Math.hypot(v.x * s - this.x, v.z * s - this.z));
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
    if (tricky(m)) t = this.chase(m, m.t + see, t);
    this.act = t;
  }
}
