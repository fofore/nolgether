// 컴퓨터가 두는 법: 여러 수를 똑같은 물리로 미리 쳐 보고 가장 좋은 것을 고른 뒤, 솜씨만큼 손을 떤다.
// 한꺼번에 하지 않고 step을 부를 때마다 한 수씩만 따져 본다: 부르는 쪽이 장면마다 조금씩 나눠서 화면이 멈추지 않는다.
import { room } from './board.js';
import { LEVELS, STONE } from './numbers.js';
import { run } from './physics.js';
import { spread } from './rng.js';

/** @typedef {keyof typeof LEVELS} Level */
/** @typedef {{ stone: number, dx: number, dz: number, power: number, score: number }} Idea */

/** 판 끝이 이보다 가까우면 위태로운 돌 */
const EDGE = 0.1; // 임시값

/** 한 수의 좋고 나쁨 @param {import('./match.js').Match} m @param {import('./physics.js').Stone[]} after */
export function judge(m, after) {
  const me = m.turn;
  let score = 0;
  let mine = 0;
  let theirs = 0;
  for (let i = 0; i < after.length; i++) {
    const was = m.stones[i];
    const s = after[i];
    if (!was.on) continue;
    const own = s.owner === me;
    if (!s.on) {
      score += own ? -11 : 10;
      continue;
    }
    if (own) mine++;
    else theirs++;
    // 끝에 가까울수록 다음에 떨어지기 쉽다
    const safe = room(m.map, s.x, s.z, EDGE) / EDGE;
    score += (own ? 1 : -1) * safe * 0.8;
  }
  if (theirs === 0) score += mine > 0 ? 200 : 20;
  else if (mine === 0) score -= 200;
  return score;
}

export class Thinker {
  /** @param {import('./match.js').Match} m @param {Level} level @param {import('./rng.js').Rng} rng */
  constructor(m, level, rng) {
    this.m = m;
    this.rules = LEVELS[level];
    this.rng = rng;
    /** @type {Idea[]} */
    this.ideas = [];
    this.at = 0;
    this.checked = 0;
    this.done = false;
    this.list();
  }

  /** 겨눠 볼 수를 모두 적는다 */
  list() {
    const { m, rules } = this;
    for (const s of m.stones) {
      if (!s.on || s.owner !== m.turn) continue;
      for (const t of m.stones) {
        if (!t.on || t.owner === m.turn) continue;
        const x = t.x - s.x;
        const z = t.z - s.z;
        const len = Math.sqrt(x * x + z * z);
        if (len < 1e-6) continue;
        for (const side of rules.tries) {
          // 상대 돌의 옆구리를 노릴 때는 그만큼 비켜서 겨눈다
          const ax = x - (z / len) * side * STONE.r * 2;
          const az = z + (x / len) * side * STONE.r * 2;
          const far = Math.sqrt(ax * ax + az * az);
          for (const power of rules.powers) this.ideas.push({ stone: s.id, dx: ax / far, dz: az / far, power, score: 0 });
        }
      }
    }
  }

  /** 한 수만 따져 본다. 다 따졌으면 참 */
  step() {
    if (this.done) return true;
    const { m, rules, ideas } = this;
    if (this.at < ideas.length) {
      const it = ideas[this.at++];
      it.score = judge(m, run(m.map, m.stones, it.stone, it.dx, it.dz, it.power, null));
      if (this.at === ideas.length) ideas.sort((a, b) => b.score - a.score);
      return false;
    }
    // 좋은 수 몇 개는 살짝 빗나갔을 때도 좋은지 다시 본다
    if (this.checked < Math.min(rules.check, ideas.length)) {
      const it = ideas[this.checked++];
      let sum = it.score * 2;
      for (const off of [-1.3, -0.6, 0.6, 1.3]) {
        const a = off * rules.aim;
        sum += judge(m, run(m.map, m.stones, it.stone, it.dx - it.dz * a, it.dz + it.dx * a, it.power, null));
      }
      it.score = sum / 6;
      return false;
    }
    if (rules.check) {
      this.ideas = ideas.slice(0, rules.check).sort((a, b) => b.score - a.score);
    }
    this.done = true;
    return true;
  }

  /** 다 따져 본 뒤에: 실제로 칠 수 (손 떨림이 섞여 있다) @returns {import('./match.js').Shot} */
  choose() {
    while (!this.step());
    const { rng, rules, ideas } = this;
    const careless = rng() < rules.careless;
    const best = ideas[careless ? Math.floor(rng() * ideas.length) : 0];
    const a = spread(rng) * rules.aim;
    const x = best.dx - best.dz * a;
    const z = best.dz + best.dx * a;
    const len = Math.sqrt(x * x + z * z);
    const power = best.power + spread(rng) * rules.power;
    return { stone: best.stone, dx: x / len, dz: z / len, power: Math.min(1, Math.max(0.1, power)) };
  }
}
