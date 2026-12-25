// 판. 1박(1/60초)씩 앞으로 간다. 씨앗과 "몇 박째에 무엇을 했나"가 같으면 어디서 돌려도 끝까지 같다: 겨루기의 서버도 이것을 그대로 쓴다.
// 칸은 언제나 "다 떨어진 뒤의 자리"로 적고, 떨어지는 중이면 off(아직 남은 높이)를 함께 적는다.
// 그래서 다른 곳이 떨어지는 동안에도 멈춰 있는 곳은 바로 바꿀 수 있다.
import { LEAF, PACE, UNIT } from '../numbers.js';
import { fire, join } from './effects.js';
import { ANIMALS, H, N, W, at, beside, isSpecial, xOf, yOf } from './kinds.js';
import { findGroups, findSwaps, matched, swapMakes } from './match.js';
import { worth } from './power.js';
import { pick } from './rng.js';

/** @typedef {import('./kinds.js').Animal} Animal */
/** @typedef {import('./kinds.js').Special} Special */
/** @typedef {import('./kinds.js').Kind} Kind */
/** @typedef {import('./kinds.js').Dir} Dir */

/**
 * @typedef {object} Hit 곧 맞을 일
 * @property {number} t 몇 박 뒤에
 * @property {number} hold 맞은 뒤 칸이 비기까지
 * @property {number} ch 몇 번째 연쇄
 * @property {Special} by 누구에게
 * @property {boolean} loose 맞기 전까지 떨어질 수 있나 (한 마리를 노린 것이면 참)
 * @property {{ k: Special, d: Dir, t: number } | null} turn 맞으면 사라지는 대신 이것이 되고, t박 뒤에 터진다
 */
/**
 * @typedef {object} Piece
 * @property {number} id
 * @property {Kind} k
 * @property {Dir} d 용이 나는 쪽
 * @property {'rest' | 'swap' | 'gone'} st 가만히(떨어지는 중도) / 자리를 바꾸는 중 / 사라지는 중
 * @property {number} t swap, gone이 끝나기까지
 * @property {number} from 자리를 바꾸기 전의 칸
 * @property {number} off 제자리까지 남은 높이 (한 칸 = 256)
 * @property {number} v 떨어지는 빠르기
 * @property {number} w 떨어지기 시작하기까지
 * @property {number} lag 자리에 닿은 지
 * @property {number} ch 몇 번째 연쇄 때문에 떨어졌나 (0 = 아님)
 * @property {number} mv 사람이 마지막으로 옮긴 때
 * @property {Hit | null} hit
 * @property {{ k: Special, d: Dir } | null} into 사라진 자리에 생길 특수 동물
 * @property {number} leaf 낙엽을 덮고 있을 박 (0 = 없음). 덮은 동물은 못 옮기지만 떨어지고 맞는 것은 그대로다 (겨루기)
 */
/** @typedef {{ a: number, b: number, t: number, how: 'swap' | 'back' | 'join' }} Swap */
/**
 * 화면에 알리는 일들. at = 칸, id = 동물 하나하나의 번호.
 * @typedef {{ e: 'swap', a: number, b: number, how: 'swap' | 'back' | 'join' }
 *   | { e: 'match', animal: Animal, ids: number[], cells: number[], ch: number, makes: Special | null, seat: number }
 *   | { e: 'born', id: number, at: number, k: Special, d: Dir, ch: number }
 *   | { e: 'hit', id: number, at: number, k: Animal, by: Special, ch: number }
 *   | { e: 'turn', id: number, at: number, k: Special, d: Dir, quiet: boolean }
 *   | { e: 'land', id: number, at: number, v: number }
 *   | { e: 'shuffle' }
 *   | { e: 'still' }
 *   | { e: 'waft', id: number, at: number, t: number }
 *   | { e: 'leaf', id: number, at: number }
 *   | { e: 'stray', id: number }
 *   | { e: 'bare', id: number, at: number, why: Bare }
 *   | import('./effects.js').FireEvent} Ev
 */
/** 낙엽이 날아간 까닭: 맞았다, 옆에서 맞았다, 효과가 닿았다, 시간이 지났다, 바꿀 곳이 없어 큰 바람이 불었다 @typedef {'match' | 'beside' | 'touch' | 'time' | 'gust'} Bare */
/**
 * 낙엽의 일: waft = 이 동물에게 날아오기 시작 (t박 뒤에 닿는다), leaf = 덮었다, stray = 오던 낙엽이 갈 곳을 잃었다, bare = 날아갔다
 * @typedef {object} Board
 * @property {number} rng
 * @property {number} tick
 * @property {number} nextId
 * @property {(Piece | null)[]} cells
 * @property {Swap[]} swaps
 * @property {number[]} gap 줄마다, 비게 만든 것이 몇 번째 연쇄였나
 * @property {boolean} still 모두 멈춰 있나
 * @property {number} cleared 치운 동물 수
 * @property {Ev[]} ev 아직 안 알린 일들
 * @property {number} sum 겨루기: 지금까지 당긴 힘의 합
 * @property {number} sent 보낸 낙엽의 합
 * @property {number} got 상대가 보냈다고 알려 온 합 가운데 이미 받은 만큼
 * @property {number} due 곧 날아올 낙엽
 * @property {{ id: number, t: number }[]} air 날아오는 중인 낙엽: 누구에게, 몇 박 뒤에
 * @property {number} lull 다음 낙엽이 떠나기까지
 * @property {{ rng: number }} wind 낙엽의 무작위: 따로 뽑아서, 낙엽이 와도 새로 떨어질 동물의 차례는 그대로다
 * @property {boolean} over 겨루기가 끝났다: 더 세지 않는다
 */

/** @param {Board} b @param {Kind} k @param {Dir} [d] @returns {Piece} */
export function piece(b, k, d = 'h') {
  return { id: b.nextId++, k, d, st: 'rest', t: 0, from: 0, off: 0, v: 0, w: 0, lag: PACE.settle, ch: 0, mv: -999, hit: null, into: null, leaf: 0 };
}

/** 새 판. 처음부터 맞은 곳은 없고, 바꿀 곳은 적어도 하나 있다. drop이면 위에서 떨어져 들어온다 @param {number} seed @param {boolean} [drop] @returns {Board} */
export function createBoard(seed, drop = false) {
  /** @type {Board} */
  const b = { rng: seed >>> 0, tick: 0, nextId: 1, cells: new Array(N).fill(null), swaps: [], gap: new Array(W).fill(0), still: !drop, cleared: 0, ev: [], sum: 0, sent: 0, got: 0, due: 0, air: [], lull: 0, wind: { rng: (seed ^ 0x9e3779b9) >>> 0 }, over: false };
  const kinds = deal(b);
  for (let c = 0; c < N; c++) {
    const p = piece(b, kinds[c]);
    if (drop) {
      p.off = (H + 1) * UNIT;
      p.w = (H - 1 - yOf(c)) * 2 + xOf(c) * 2;
      p.v = PACE.fallStart;
      p.lag = 0;
    }
    b.cells[c] = p;
  }
  return b;
}

/** @param {Board} b @returns {Animal[]} */
function deal(b) {
  for (;;) {
    /** @type {(Animal | null)[]} */
    const t = new Array(N).fill(null);
    for (let c = 0; c < N; c++) {
      const ok = ANIMALS.filter((a) => {
        t[c] = a;
        return !matched(t, c);
      });
      t[c] = ok[pick(b, ok.length)];
    }
    if (findSwaps(t).length) return /** @type {Animal[]} */ (t);
  }
}

/** 맞출 수 있는 동물의 이름표. 이미 맞고 있거나 사라지는 것은 뺀다 @param {Board} b @returns {(Animal | null)[]} */
export const tagsOf = (b) => b.cells.map((p) => (p && p.st !== 'gone' && !p.hit && !isSpecial(p.k) ? /** @type {Animal} */ (p.k) : null));

/** 제자리에 가만히 있나 @param {Piece | null | undefined} p @returns {p is Piece} */
const calm = (p) => !!p && p.st === 'rest' && !p.hit && p.off === 0;
/** 지금 손댈 수 있나 @param {Piece | null | undefined} p @returns {p is Piece} */
export const ready = (p) => calm(p) && !p.leaf;

/** 두 칸을 바꾼다. 못 바꾸는 때면 false (떨어지는 중, 이웃이 아님) @param {Board} b @param {number} from @param {number} to */
export function swap(b, from, to) {
  if (!beside(from, to)) return false;
  const p = b.cells[from];
  const q = b.cells[to];
  if (!ready(p) || !ready(q)) return false;
  const ps = isSpecial(p.k);
  const qs = isSpecial(q.k);
  /** @type {Swap['how']} */
  const how = ps && qs ? 'join' : ps || qs || swapMakes(tagsOf(b), from, to) ? 'swap' : 'back';
  const t = how === 'back' ? PACE.back : PACE.swap;
  p.st = q.st = 'swap';
  p.t = q.t = t;
  p.from = from;
  q.from = to;
  if (how === 'swap') {
    b.cells[from] = q;
    b.cells[to] = p;
    q.mv = b.tick - 1;
    p.mv = b.tick;
  }
  b.swaps.push({ a: from, b: to, t, how });
  b.ev.push({ e: 'swap', a: from, b: to, how });
  b.still = false;
  return true;
}

/** 특수 동물을 눌러 그 자리에서 터뜨린다 @param {Board} b @param {number} c */
export function tap(b, c) {
  const p = b.cells[c];
  if (!ready(p) || !isSpecial(p.k)) return false;
  b.still = false;
  fire(b, c, 1);
  return true;
}

/** 1박 앞으로. 그 사이의 일들을 돌려준다 @param {Board} b @returns {Ev[]} */
export function tick(b) {
  b.tick++;
  const windy = b.due > 0 || b.air.length > 0 || b.cells.some((p) => p?.leaf);
  if (b.still && !b.ev.length && !windy) return [];
  if (windy) leaves(b);
  if (!b.still) {
    timers(b);
    gravity(b);
    fall(b);
    const waiting = matches(b);
    rest(b, waiting);
  }
  const ev = b.ev;
  b.ev = [];
  if (!b.over)
    for (const e of ev) {
      const w = worth(e);
      b.sum += w.pull;
      b.sent += w.leaves;
    }
  return ev;
}

// ── 낙엽 (겨루기)

/** 상대가 이 판에서 지금까지 보낸 낙엽의 합. 새로 늘어난 만큼만 날아온다: 같은 말을 두 번 들어도, 하나를 놓쳐도 맞는다 @param {Board} b @param {number} total */
export function blow(b, total) {
  if (!(total > b.got) || b.over) return;
  b.due = Math.min(LEAF.wait, b.due + total - b.got);
  b.got = total;
}
/** 겨루기가 끝났다: 더 세지 않고, 덮였던 동물은 모두 낙엽을 턴다 @param {Board} b */
export function finish(b) {
  if (b.over) return;
  b.over = true;
  b.due = 0;
  for (const a of b.air) b.ev.push({ e: 'stray', id: a.id });
  b.air = [];
  shake(b);
}
/** 이 칸의 낙엽이 날아간다 @param {Board} b @param {number} c @param {Bare} why */
function bare(b, c, why) {
  const p = b.cells[c];
  if (!p?.leaf) return;
  p.leaf = 0;
  b.ev.push({ e: 'bare', id: p.id, at: c, why });
}
/** @param {Board} b */
function shake(b) {
  for (let c = 0; c < N; c++) bare(b, c, 'gust');
}
/** 낙엽이 내려앉을 수 있나: 신비한 동물에게는 안 앉는다 @param {Piece | null} p */
const plain = (p) => calm(p) && !p.leaf && !isSpecial(p.k);

/** 1박: 덮인 것은 시간을 세고, 날아오던 것은 내려앉고, 기다리던 것은 하나씩 떠나온다 @param {Board} b */
function leaves(b) {
  b.cells.forEach((p, c) => {
    if (p && p.leaf > 1) p.leaf--;
    else if (p?.leaf && p.st !== 'gone') bare(b, c, 'time');
  });
  /** @type {Board['air']} */
  const left = [];
  for (const a of b.air) {
    if (--a.t > 0) {
      left.push(a);
      continue;
    }
    const c = b.cells.findIndex((p) => p?.id === a.id);
    const p = b.cells[c] ?? null;
    if (p && !b.over && plain(p)) {
      p.leaf = LEAF.stay;
      // 마지막으로 남은 바꿀 곳은 덮지 않는다
      if (!b.still || canMove(b)) {
        b.ev.push({ e: 'leaf', id: a.id, at: c });
        continue;
      }
      p.leaf = 0;
    } else if (b.due < LEAF.wait) b.due++;
    b.ev.push({ e: 'stray', id: a.id });
  }
  b.air = left;
  if (b.lull > 0) b.lull--;
  else if (b.due > 0 && b.air.length + b.cells.filter((p) => p?.leaf).length < LEAF.most) {
    const free = b.cells.flatMap((p, c) => (p && plain(p) && !b.air.some((a) => a.id === p.id) ? [c] : []));
    if (!free.length) return;
    const c = free[pick(b.wind, free.length)];
    const { id } = /** @type {Piece} */ (b.cells[c]);
    b.due--;
    b.lull = LEAF.gap;
    b.air.push({ id, t: LEAF.fly });
    b.ev.push({ e: 'waft', id, at: c, t: LEAF.fly });
  }
}

/** @param {Board} b */
function timers(b) {
  /** @type {number[]} */
  const struck = [];
  /** @type {number[]} */
  const over = [];
  b.cells.forEach((p, c) => {
    if (!p) return;
    if (p.st !== 'rest' && --p.t <= 0) over.push(c);
    if (p.hit && --p.hit.t <= 0) struck.push(c);
  });
  for (const c of over) {
    const p = /** @type {Piece} */ (b.cells[c]);
    if (p.st === 'swap') p.st = 'rest';
    else vanish(b, c, p);
  }
  for (const s of b.swaps) if (--s.t <= 0) swapped(b, s);
  b.swaps = b.swaps.filter((s) => s.t > 0);
  for (const c of struck) strike(b, c);
}

/** @param {Board} b @param {number} c @param {Piece} p */
function vanish(b, c, p) {
  if (p.into) {
    const n = piece(b, p.into.k, p.into.d);
    // 태어난 자리에서 잠깐 뽐낸 다음 떨어진다
    n.w = PACE.bornWait;
    b.cells[c] = n;
    b.ev.push({ e: 'born', id: n.id, at: c, k: p.into.k, d: p.into.d, ch: p.ch });
  } else {
    b.cells[c] = null;
    b.gap[xOf(c)] = Math.max(b.gap[xOf(c)], p.ch);
  }
}

/** @param {Board} b @param {Swap} s */
function swapped(b, s) {
  if (s.how === 'back') return;
  const p = /** @type {Piece} */ (b.cells[s.how === 'join' ? s.a : s.b]);
  const q = /** @type {Piece} */ (b.cells[s.how === 'join' ? s.b : s.a]);
  if (s.how === 'join') {
    b.cells[s.a] = null;
    b.gap[xOf(s.a)] = Math.max(b.gap[xOf(s.a)], 1);
    join(b, s.b, p, q);
  } else if (isSpecial(p.k)) fire(b, s.b, 1, /** @type {Animal} */ (q.k));
  else if (isSpecial(q.k)) fire(b, s.a, 1, /** @type {Animal} */ (p.k));
}

/** 맞을 때가 되었다 @param {Board} b @param {number} c */
function strike(b, c) {
  const p = b.cells[c];
  if (!p || !p.hit || p.st === 'gone') return;
  const h = p.hit;
  bare(b, c, 'touch');
  // 자리를 바꾸는 중이면 다 바꾼 다음에
  if (p.st === 'swap') {
    h.t = 1;
    return;
  }
  if (h.turn) {
    if (!isSpecial(p.k)) b.cleared++;
    p.k = h.turn.k;
    p.d = h.turn.d;
    b.ev.push({ e: 'turn', id: p.id, at: c, k: p.k, d: p.d, quiet: h.turn.t <= 0 });
    if (h.turn.t > 0) p.hit = { ...h, t: h.turn.t, turn: null };
    else fire(b, c, h.ch);
  } else if (isSpecial(p.k)) fire(b, c, h.ch + 1);
  else {
    p.st = 'gone';
    p.t = Math.max(1, h.hold);
    p.ch = h.ch;
    p.hit = null;
    b.cleared++;
    b.ev.push({ e: 'hit', id: p.id, at: c, k: /** @type {Animal} */ (p.k), by: h.by, ch: h.ch });
  }
}

/** 빈칸으로 위의 것을 내려 보내고, 맨 위는 새로 채운다 @param {Board} b */
function gravity(b) {
  for (let x = 0; x < W; x++) {
    let rank = 0;
    let full = true;
    for (let y = H - 1; y >= 0; y--) {
      if (b.cells[at(x, y)]) continue;
      let up = y - 1;
      while (up >= 0 && !b.cells[at(x, up)]) up--;
      /** @type {Piece} */
      let p;
      if (up >= 0) {
        p = /** @type {Piece} */ (b.cells[at(x, up)]);
        // 붙들린 것은 못 떨어진다: 그 아래는 비어 있는 채로 기다린다
        if (p.st !== 'rest' || (p.hit && !p.hit.loose)) {
          full = false;
          y = up;
          continue;
        }
        b.cells[at(x, up)] = null;
        if (p.off === 0) {
          p.w = Math.max(p.w, rank * PACE.stagger);
          p.v = PACE.fallStart;
        }
        p.off += (y - up) * UNIT;
      } else {
        p = piece(b, ANIMALS[pick(b, ANIMALS.length)]);
        const below = y + 1 < H ? b.cells[at(x, y + 1)] : null;
        const high = below ? (H - 2 - y) * UNIT + below.off + UNIT : 0;
        p.off = Math.max(H * UNIT, high) - (H - 1 - y) * UNIT;
        p.v = below && below.off ? below.v : PACE.fallStart;
        p.w = below && below.off ? 0 : rank * PACE.stagger;
      }
      p.lag = 0;
      p.ch = Math.max(p.ch, b.gap[x]);
      b.cells[at(x, y)] = p;
      rank++;
    }
    if (full) b.gap[x] = 0;
  }
}

/** @param {Board} b */
function fall(b) {
  for (let x = 0; x < W; x++) {
    let floor = 0;
    let slow = 0;
    for (let y = H - 1; y >= 0; y--) {
      const p = b.cells[at(x, y)];
      if (!p) continue;
      const base = (H - 1 - y) * UNIT;
      if (p.off === 0) {
        p.lag = Math.min(p.lag + 1, 99);
        p.w = 0;
      }
      else if (p.w > 0) p.w--;
      else {
        p.v = Math.min(PACE.fallMost, p.v + PACE.gravity);
        p.off -= p.v;
        // 아래 것을 앞지르지 않는다
        if (base + p.off < floor) {
          p.off = floor - base;
          p.v = slow;
        }
        if (p.off <= 0) {
          p.off = 0;
          b.ev.push({ e: 'land', id: p.id, at: at(x, y), v: p.v || PACE.fallStart });
          p.v = 0;
          p.lag = 0;
        }
      }
      floor = base + p.off + UNIT;
      slow = p.v;
    }
  }
}

/** 맞은 덩어리를 터뜨린다. 아직 떨어지는 것이 끼어 있으면 닿을 때까지 기다린다 @param {Board} b @returns {boolean} 기다리는 덩어리가 있나 */
function matches(b) {
  let waiting = false;
  const inGroup = new Set();
  for (const g of findGroups(tagsOf(b))) {
    const list = g.cells.map((c) => /** @type {Piece} */ (b.cells[c]));
    if (list.some((p) => p.st !== 'rest' || p.off > 0 || p.lag < PACE.settle)) {
      waiting = true;
      g.cells.forEach((c) => inGroup.add(c));
      continue;
    }
    const ch = 1 + Math.max(...list.map((p) => p.ch));
    let seat = g.seat;
    let last = b.tick - 40;
    g.cells.forEach((c, i) => {
      if (list[i].mv > last) [seat, last] = [c, list[i].mv];
    });
    g.cells.forEach((c, i) => {
      const p = list[i];
      p.st = 'gone';
      p.t = g.makes ? PACE.merge : PACE.pop;
      p.ch = ch;
      if (g.makes && c === seat) p.into = { k: g.makes, d: g.dir };
    });
    // 맞은 것과 그 바로 옆의 것은 낙엽을 턴다
    for (const c of g.cells) {
      bare(b, c, 'match');
      for (const q of [c - W, c + W, c - 1, c + 1]) if (beside(c, q)) bare(b, q, 'beside');
    }
    b.cleared += list.length;
    b.ev.push({ e: 'match', animal: g.animal, ids: list.map((p) => p.id), cells: g.cells, ch, makes: g.makes, seat });
  }
  b.cells.forEach((p, c) => {
    if (p && p.ch && p.st === 'rest' && !p.hit && p.off === 0 && p.lag >= PACE.settle && !inGroup.has(c)) p.ch = 0;
  });
  return waiting;
}

/** @param {Board} b @param {boolean} waiting */
function rest(b, waiting) {
  if (b.still) return;
  if (waiting || b.swaps.length || b.cells.some((p) => !calm(p) || p.lag < PACE.settle)) return;
  // 낙엽 때문에 바꿀 곳이 없으면 큰 바람이 낙엽을 모두 데려간다. 그래도 없으면 섞는다
  if (!canMove(b)) shake(b);
  if (!canMove(b)) return shuffle(b);
  b.still = true;
  b.ev.push({ e: 'still' });
}

/** 바꿀 곳이나 누를 것이 남아 있나. 낙엽을 덮은 것은 못 옮긴다 @param {Board} b */
export const canMove = (b) => b.cells.some((p) => p && isSpecial(p.k) && !p.leaf) || findSwaps(tagsOf(b)).some(([a, c]) => !b.cells[a]?.leaf && !b.cells[c]?.leaf);

/** 더는 바꿀 곳이 없을 때 자리만 섞는다 @param {Board} b */
function shuffle(b) {
  const old = /** @type {Piece[]} */ (b.cells.slice());
  for (let n = 0; ; n++) {
    for (let i = N - 1; i > 0; i--) {
      const j = pick(b, i + 1);
      const t = b.cells[i];
      b.cells[i] = b.cells[j];
      b.cells[j] = t;
    }
    const tags = tagsOf(b);
    if (!findGroups(tags).length && canMove(b)) break;
    // 어떻게 섞어도 안 되는 짝이면 동물을 새로 나눠 준다
    if (n >= 200) {
      const kinds = deal(b);
      b.cells.forEach((p, c) => p && (p.k = kinds[c]));
      break;
    }
  }
  old.forEach((p, c) => {
    p.from = c;
    p.st = 'swap';
    p.t = PACE.shuffle;
  });
  b.ev.push({ e: 'shuffle' });
}

/** 시험용: 이 칸에 이것을 놓는다 @param {Board} b @param {number} c @param {Kind} k @param {Dir} [d] */
export function place(b, c, k, d = 'h') {
  b.cells[c] = piece(b, k, d);
}

/** 바꾸거나 누를 수 있는 곳 @param {Board} b @returns {{ swaps: [number, number][], taps: number[] }} */
export function moves(b) {
  const tags = tagsOf(b);
  return {
    swaps: findSwaps(tags).filter(([a, c]) => ready(b.cells[a]) && ready(b.cells[c])),
    taps: b.cells.flatMap((p, c) => (ready(p) && isSpecial(p.k) ? [c] : [])),
  };
}
