// 컴퓨터: 제 판을 사람처럼 하나씩 둔다. 규칙은 똑같다. 무작위도 씨앗에서 나오므로 같은 씨앗이면 끝까지 같다.
import { LEVELS, PULL } from '../numbers.js';
import { moves, ready, swap, tagsOf, tap } from './board.js';
import { BURST, usual } from './effects.js';
import { H, N, W, beside, far2, isSpecial, xOf, yOf } from './kinds.js';
import { findGroups } from './match.js';
import { pick } from './rng.js';

/** @typedef {import('./board.js').Board} Board */
/** @typedef {import('./kinds.js').Special} Special */
/** @typedef {keyof typeof LEVELS} Level */
/** 다음에 두기까지 남은 박 @typedef {{ rng: number, level: Level, wait: number }} Rival */
/** 두려는 것: 두 칸 바꾸기 또는 하나 누르기(b가 -1) @typedef {{ a: number, b: number, worth: number }} Plan */

/** @param {number} seed @param {Level} level @returns {Rival} */
export function createRival(seed, level) {
  const r = { rng: (seed ^ 0x51ab37c5) >>> 0, level, wait: 0 };
  r.wait = LEVELS[level].first + pick(r, 30);
  return r;
}

/** 지금 이 특수 동물을 누르면 몇 마리쯤 떠나나 @param {Board} b @param {number} c */
function reach(b, c) {
  const p = b.cells[c];
  if (p?.k === 'dragon') return p.d === 'h' ? W : H;
  if (p?.k === 'fox') return b.cells.filter((q) => q?.k === usual(b)).length;
  if (p?.k === 'phoenix') return b.cells.filter((_, q) => far2(q, c) <= BURST).length;
  return 5;
}

/** 할 수 있는 일을 모두, 저마다의 값과 함께 @param {Board} b @returns {Plan[]} */
export function plans(b) {
  const { swaps, taps } = moves(b);
  const tags = tagsOf(b);
  /** @type {Plan[]} */
  const list = swaps.map(([a, c]) => {
    const t = tags.slice();
    [t[a], t[c]] = [t[c] ?? null, t[a] ?? null];
    let n = 0;
    for (const g of findGroups(t)) if (g.cells.includes(a) || g.cells.includes(c)) n += g.cells.length * PULL.animal + (g.makes ? PULL.makes[g.makes] + PULL.fire[g.makes] : 0);
    // 아래에서 맞을수록 위가 많이 움직여 이어서 맞기 쉽다
    return { a, b: c, worth: n * 4 + Math.max(yOf(a), yOf(c)) };
  });
  for (const c of taps) {
    const k = /** @type {Special} */ (b.cells[c]?.k);
    list.push({ a: c, b: -1, worth: (reach(b, c) * PULL.hit + PULL.fire[k]) * 4 });
    for (const q of [c + 1, c + W]) {
      if (!beside(c, q) || !ready(b.cells[q]) || !isSpecial(b.cells[q].k)) continue;
      const o = /** @type {Special} */ (b.cells[q].k);
      list.push({ a: c, b: q, worth: (reach(b, c) + reach(b, q) + 12) * PULL.hit * 4 + (PULL.fire[k] + PULL.fire[o]) * 4 });
    }
  }
  return list;
}

/** 1박마다: 때가 되면 하나를 둔다 @param {Rival} r @param {Board} b */
export function play(r, b) {
  if (r.wait > 0) {
    r.wait--;
    return;
  }
  const l = LEVELS[r.level];
  const all = plans(b);
  if (!all.length) {
    r.wait = 6;
    return;
  }
  r.wait = l.pace + pick(r, l.spread);
  if (l.slip && pick(r, 100) < l.slip) {
    // 헛손질: 맞지 않는 곳을 밀었다가 돌아온다
    const c = pick(r, N);
    swap(b, c, xOf(c) + 1 < W ? c + 1 : c - 1);
    return;
  }
  // 솜씨만큼만 살펴보고, 그 가운데 가장 나은 것
  /** @type {Plan | null} */
  let best = null;
  for (let i = 0; i < l.look && all.length; i++) {
    const [p] = all.splice(pick(r, all.length), 1);
    if (p && (!best || p.worth > best.worth)) best = p;
  }
  if (!best) return;
  if (best.b < 0) tap(b, best.a);
  else swap(b, best.a, best.b);
}
