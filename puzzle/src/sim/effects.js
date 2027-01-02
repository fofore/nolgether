// 특수 동물이 하는 일. 터지는 순간 "어느 칸이 몇 박 뒤에 맞는지"를 모두 정해 둔다: 그 뒤는 판(board.js)의 시계가 센다.
import { PACE, STAGE } from '../numbers.js';
import { aim, around, boxLeft, melt } from './box.js';
import { ANIMALS, H, N, SPECIALS, W, at, far2, isAnimal, isSpecial, xOf, yOf } from './kinds.js';
import { matched } from './match.js';
import { pick } from './rng.js';

/** @typedef {import('./kinds.js').Animal} Animal */
/** @typedef {import('./kinds.js').Special} Special */
/** @typedef {import('./kinds.js').Dir} Dir */
/** @typedef {import('./board.js').Board} Board */
/** @typedef {import('./board.js').Piece} Piece */

/** 용 한 마리가 지나는 길: 몇 번째 줄을, 몇 줄 두께로, 어느 끝에서 @typedef {{ dir: Dir, line: number, wide: number, back: boolean }} Flight */
/**
 * 특수 동물이 터졌다. pair = 합쳐졌을 때의 두 마리 (귀한 것이 뒤).
 * @typedef {{ e: 'fire', id: number, at: number, k: Special, ch: number, pair: [Special, Special] | null } & (
 *     { act: 'fly', flights: Flight[], lead: number, step: number }
 *   | { act: 'burst', r2: number, lead: number, spread: number }
 *   | { act: 'leap', to: { id: number, at: number, start: number, t: number }[], carry: Special | null, d: Dir }
 *   | { act: 'spirit', animal: Animal, marks: { id: number, at: number, t: number }[], start: number, flight: number, end: number, turn: Special | null }
 *   | { act: 'wipe', lead: number, spread: number }
 * )} FireEvent
 */

/** 불길이 닿는 거리의 제곱: 불사조 하나 = 5x5에서 네 귀퉁이를 뺀 21칸, 둘 = 7x7에서 네 귀퉁이를 뺀 45칸 */
export const BURST = 5;
export const BURST_PAIR = 13;
/** 백호 둘이 합치면 몇 마리가 뛰나 */
export const TIGERS = 4;

/**
 * 이 칸의 것이 t박 뒤에 맞는다. 이미 맞기로 되어 있으면 빠른 쪽을 따른다.
 * @param {Board} b @param {number} c @param {number} t @param {number} hold @param {Special} by @param {number} ch
 * @param {number} key 터진 특수 동물의 번호
 * @param {{ loose?: boolean, turn?: import('./board.js').Hit['turn'] }} [more]
 */
function doom(b, c, t, hold, by, ch, key, more = {}) {
  if (b.box[c]) return aim(b, c, t, hold, ch, key);
  const p = b.cells[c];
  // 알은 무엇이 지나가도 그대로다
  if (!p || p.k === 'egg' || p.st === 'gone' || (p.hit && p.hit.t <= t)) return;
  p.hit = { t: Math.max(1, t), hold, by, ch, loose: !!more.loose, turn: more.turn ?? null, key };
}

/** 터진 특수 동물의 자리는 hold박 동안 비지 않는다 @param {Board} b @param {number} c @param {number} hold @param {number} ch @returns {Piece} */
function spend(b, c, hold, ch) {
  const p = /** @type {Piece} */ (b.cells[c]);
  p.st = 'gone';
  p.t = hold;
  p.ch = ch;
  p.hit = null;
  p.into = null;
  melt(b, c);
  return p;
}

/** 특수 동물 하나가 터진다. animal = 함께 자리를 바꾼 동물 (구미호가 변할 모습) @param {Board} b @param {number} c @param {number} ch @param {Animal} [animal] */
export function fire(b, c, ch, animal) {
  const p = /** @type {Piece} */ (b.cells[c]);
  if (p.k === 'dragon') fly(b, c, ch, [{ dir: p.d, line: p.d === 'h' ? yOf(c) : xOf(c), wide: 1, back: p.d === 'v' || xOf(c) * 2 >= W }], null);
  else if (p.k === 'phoenix') burst(b, c, ch, BURST, PACE.phoenixWindup, null);
  else if (p.k === 'tiger') leap(b, c, ch, 1, null, null);
  else spirit(b, c, ch, animal ?? usual(b), null, null);
}

/** 특수 동물 둘이 c에서 합쳐진다. q가 있던 자리로 p가 왔다 @param {Board} b @param {number} c @param {Piece} p @param {Piece} q */
export function join(b, c, p, q) {
  const [lo, hi] = [/** @type {Special} */ (p.k), /** @type {Special} */ (q.k)].sort((i, j) => SPECIALS.indexOf(i) - SPECIALS.indexOf(j));
  /** @type {[Special, Special]} */
  const pair = [lo, hi];
  if (hi === 'fox') {
    if (lo === 'fox') wipe(b, c, pair);
    else spirit(b, c, 1, usual(b), lo, pair);
  } else if (lo === 'tiger') {
    if (hi === 'tiger') leap(b, c, 1, TIGERS, null, pair);
    else leap(b, c, 1, 1, hi, pair);
  } else if (lo === 'phoenix') burst(b, c, 1, BURST_PAIR, PACE.phoenixPairWindup, pair);
  else {
    // 용 + 용 = 가로 한 줄과 세로 한 줄, 용 + 불사조 = 가로 세 줄과 세로 세 줄 (판의 끝이어도 세 줄이 되게 안쪽으로 당긴다)
    const wide = hi === 'phoenix' ? 3 : 1;
    const keep = (/** @type {number} */ i, /** @type {number} */ n) => (wide === 3 ? Math.max(1, Math.min(n - 2, i)) : i);
    fly(b, c, 1, [
      { dir: 'h', line: keep(yOf(c), H), wide, back: xOf(c) * 2 >= W },
      { dir: 'v', line: keep(xOf(c), W), wide, back: true },
    ], pair);
  }
}

/** 용이 지나는 칸을 지나는 차례대로 (두꺼우면 한 번에 여러 칸) @param {Flight} f @returns {number[][]} */
export function pathOf(f) {
  const n = f.dir === 'h' ? W : H;
  const most = f.dir === 'h' ? H : W;
  const side = (f.wide - 1) / 2;
  return Array.from({ length: n }, (_, i) => {
    const along = f.back ? n - 1 - i : i;
    const row = [];
    for (let j = Math.max(0, f.line - side); j <= Math.min(most - 1, f.line + side); j++) row.push(f.dir === 'h' ? at(along, j) : at(j, along));
    return row;
  });
}

/** 줄을 태운다. 지나간 칸은 다 지날 때까지 비어 있다가 함께 무너진다
 * @param {Board} b @param {number} c @param {number} ch @param {Flight[]} flights @param {[Special, Special] | null} pair */
function fly(b, c, ch, flights, pair) {
  const lead = PACE.dragonLead;
  const step = PACE.dragonStep;
  const end = lead + (Math.max(...flights.map((f) => (f.dir === 'h' ? W : H))) - 1) * step + PACE.dragonLinger;
  const p = spend(b, c, end, ch);
  for (const f of flights) pathOf(f).forEach((row, i) => row.forEach((q) => doom(b, q, lead + i * step, end - lead - i * step, 'dragon', ch, p.id)));
  b.ev.push({ e: 'fire', act: 'fly', id: p.id, at: c, k: pair ? pair[1] : 'dragon', ch, pair, flights, lead, step });
}

/** 둘레를 태운다 @param {Board} b @param {number} c @param {number} ch @param {number} r2 @param {number} lead @param {[Special, Special] | null} pair */
function burst(b, c, ch, r2, lead, pair) {
  const spread = PACE.phoenixSpread;
  const when = (/** @type {number} */ d2) => lead + Math.round(Math.sqrt(d2) * spread);
  const end = when(r2) + PACE.phoenixLinger;
  const p = spend(b, c, end, ch);
  for (let q = 0; q < N; q++) if (far2(q, c) <= r2) doom(b, q, when(far2(q, c)), end - when(far2(q, c)), 'phoenix', ch, p.id);
  b.ev.push({ e: 'fire', act: 'burst', id: p.id, at: c, k: 'phoenix', ch, pair, r2, lead, spread });
}

/** n마리가 저마다 쓸모 있는 곳으로 뛰어가 할퀸다. carry가 있으면 닿은 자리에서 그것이 터진다
 * @param {Board} b @param {number} c @param {number} ch @param {number} n @param {Special | null} carry @param {[Special, Special] | null} pair */
function leap(b, c, ch, n, carry, pair) {
  const p = spend(b, c, 4 + (n - 1) * PACE.tigerGap, ch);
  /** @type {{ id: number, at: number, start: number, t: number }[]} */
  const to = [];
  /** @type {Dir} */
  let d = 'h';
  for (let i = 0; i < n; i++) {
    const goal = carry ? bestSpot(b, c, carry) : useful(b, c);
    if (!goal) break;
    d = goal.d;
    const t = i * PACE.tigerGap + PACE.tigerLeap;
    doom(b, goal.at, t, PACE.tigerLinger, 'tiger', ch, 0, { loose: true, turn: carry ? { k: carry, d, t: 0 } : null });
    to.push({ id: /** @type {Piece} */ (b.cells[goal.at]).id, at: goal.at, start: i * PACE.tigerGap, t });
  }
  b.ev.push({ e: 'fire', act: 'leap', id: p.id, at: c, k: 'tiger', ch, pair, to, carry, d });
}

/** 한 동물로 변해 그 동물을 모두 데려간다. turn이 있으면 사라지는 대신 모두 그것이 되어 차례로 터진다
 * @param {Board} b @param {number} c @param {number} ch @param {Animal} animal @param {Special | null} turn @param {[Special, Special] | null} pair */
function spirit(b, c, ch, animal, turn, pair) {
  const goals = [];
  for (let q = 0; q < N; q++) {
    const o = b.cells[q];
    if (o && o.k === animal && o.st !== 'gone' && !o.hit) goals.push(q);
  }
  goals.sort((i, j) => far2(i, c) - far2(j, c) || i - j);
  const start = PACE.foxWindup;
  const first = start + PACE.foxFlight;
  const end = first + Math.max(0, goals.length - 1) * PACE.foxGap + PACE.foxHold;
  const p = spend(b, c, end, ch);
  const marks = goals.map((q, i) => {
    const t = first + i * PACE.foxGap;
    if (turn) doom(b, q, t, 1, 'fox', ch, p.id, { loose: true, turn: { k: turn, d: pick(b, 2) ? 'h' : 'v', t: end - t + i * PACE.foxTurnGap } });
    else doom(b, q, end, PACE.foxLinger, 'fox', ch, p.id, { loose: true });
    return { id: /** @type {Piece} */ (b.cells[q]).id, at: q, t };
  });
  b.ev.push({ e: 'fire', act: 'spirit', id: p.id, at: c, k: 'fox', ch, pair, animal, marks, start, flight: PACE.foxFlight, end, turn });
}

/** 판 전체 @param {Board} b @param {number} c @param {[Special, Special]} pair */
function wipe(b, c, pair) {
  const lead = PACE.foxPairWindup;
  const spread = PACE.foxPairSpread;
  const when = (/** @type {number} */ q) => lead + Math.round(Math.sqrt(far2(q, c)) * spread);
  let end = 0;
  for (let q = 0; q < N; q++) end = Math.max(end, when(q));
  end += PACE.foxPairLinger;
  const p = spend(b, c, end, 1);
  for (let q = 0; q < N; q++) doom(b, q, when(q), end - when(q), 'fox', 1, p.id);
  b.ev.push({ e: 'fire', act: 'wipe', id: p.id, at: c, k: 'fox', ch: 1, pair, lead, spread });
}

/** 지금 가장 많은 동물 @param {Board} b @returns {Animal} */
export function usual(b) {
  const count = ANIMALS.map((a) => b.cells.filter((p) => p && p.k === a && p.st !== 'gone' && !p.hit).length);
  return ANIMALS[count.indexOf(Math.max(...count))];
}

/** 노릴 수 있는 동물 @param {Board} b */
const preyOf = (b) => b.cells.flatMap((p, c) => (p && p.st === 'rest' && !p.hit && isAnimal(p.k) ? [c] : []));

/** 이 칸이 비면 알이 몇 개나 내려오나 @param {Board} b @param {number} c */
function eggs(b, c) {
  let n = 0;
  for (let q = c - W; q >= 0; q -= W) if (b.cells[q]?.k === 'egg') n++;
  return n;
}
/** 단계 깨기: 백호가 여기에 내려앉으면 남은 목표에 얼마나 도움이 되나 @param {Board} b @param {number} c */
function help(b, c) {
  const p = b.cells[c];
  if (b.left < 0 || !p) return 0;
  return (p.leaf ? STAGE.help.leaf : 0) + (b.snow[c] ? STAGE.help.snow : 0) + eggs(b, c) * STAGE.help.egg + (b.want.includes(p.k) ? STAGE.help.animal : 0) + around(c).filter((q) => boxLeft(b, q) > 0).length * STAGE.help.box;
}

/**
 * 백호가 고르는 쓸모 있는 곳: 치우면 위의 것이 내려와 새로 맞는 곳. 많이 맞을수록 좋고, 같으면 아무 데나.
 * 단계 깨기에서는 남은 목표에 도움이 되는 곳(낙엽, 상자의 옆, 모을 동물)이 먼저다.
 * @param {Board} b @param {number} from @returns {{ at: number, d: Dir } | null}
 */
function useful(b, from) {
  const prey = preyOf(b);
  if (!prey.length) return null;
  const tags = b.cells.map((p) => (p && p.st !== 'gone' && !p.hit && isAnimal(p.k) ? p.k : null));
  const drop = (/** @type {(Animal | null)[]} */ t, /** @type {number} */ c) => {
    let to = c;
    for (let q = c - W; q >= 0; q -= W) {
      if (b.box[q]) continue;
      t[to] = t[q];
      to = q;
    }
    t[to] = null;
  };
  let most = -1;
  /** @type {number[]} */
  let best = [];
  for (const c of prey) {
    // 이미 맞아서 곧 터질 것은 건드리지 않는다
    if (matched(tags, c)) continue;
    const t = tags.slice();
    drop(t, c);
    if (xOf(from) !== xOf(c)) drop(t, from);
    let n = help(b, c);
    for (let y = 0; y <= yOf(c); y++) if (matched(t, at(xOf(c), y))) n++;
    if (n > most) [most, best] = [n, [c]];
    else if (n === most) best.push(c);
  }
  if (!best.length) best = prey;
  return { at: best[pick(b, best.length)], d: 'h' };
}

/** 무엇을 데리고 뛸 때: 가장 많이 치우는 곳. 다른 특수 동물이 함께 터지면 더 좋다 @param {Board} b @param {number} from @param {Special} carry @returns {{ at: number, d: Dir } | null} */
function bestSpot(b, from, carry) {
  let most = -1;
  /** @type {{ at: number, d: Dir }[]} */
  let best = [];
  const worth = b.cells.map((p, c) => {
    if (b.box[c]) return boxLeft(b, c) > 0 ? STAGE.help.box : 0;
    if (!p || p.k === 'egg' || p.st === 'gone' || p.hit) return 0;
    const more = b.left < 0 ? 0 : (b.snow[c] ? STAGE.help.snow : 0) + eggs(b, c) * STAGE.help.egg;
    return more + (isSpecial(p.k) ? 3 : 1 + (b.left < 0 ? 0 : p.leaf ? STAGE.help.leaf : b.want.includes(p.k) ? STAGE.help.animal : 0));
  });
  for (const c of preyOf(b)) {
    for (const d of /** @type {Dir[]} */ (carry === 'dragon' ? ['h', 'v'] : ['h'])) {
      let n = 0;
      for (let q = 0; q < N; q++) {
        if (carry === 'dragon' ? (d === 'h' ? yOf(q) === yOf(c) : xOf(q) === xOf(c)) : far2(q, c) <= BURST) n += worth[q];
      }
      // 떠난 자리의 바로 옆보다는 먼 곳으로 뛴다
      if (far2(c, from) <= 2) n -= 1;
      if (n > most) [most, best] = [n, [{ at: c, d }]];
      else if (n === most) best.push({ at: c, d });
    }
  }
  return best.length ? best[pick(b, best.length)] : null;
}
