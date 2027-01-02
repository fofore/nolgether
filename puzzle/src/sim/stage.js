// 단계 깨기 한 판: 정해진 횟수 안에 목표를 채운다. 판(board.js)이 알리는 일을 듣고 목표를 센다. 화면은 모른다.
import { ITEMS, MOST } from '../gifts.js';
import { STAGES } from '../stages.js';
import { createBoard, tagsOf, tick } from './board.js';
import { beside, isAnimal } from './kinds.js';
import { findSwaps } from './match.js';
import { pick } from './rng.js';

/** @typedef {import('./kinds.js').Animal} Animal */
/** @typedef {import('./kinds.js').Special} Special */
/** @typedef {import('./board.js').Board} Board */
/** @typedef {import('./board.js').Ev} Ev */
/** k = 무엇을, need = 얼마나, got = 지금까지 (need를 넘지 않는다) @typedef {{ k: Animal | Special | 'leaf' | 'box' | 'snow' | 'egg', need: number, got: number }} Goal */
/** 끼워 넣은 신비한 동물: 무엇이, 어느 조각으로 @typedef {{ k: Special, id: number }} Item */
/** @typedef {{ no: number, board: Board, goals: Goal[], over: 'won' | 'lost' | null, items: Item[] }} Stage */

/**
 * @param {number} no 1부터 @param {number} seed 다시 할 때마다 다른 씨앗: 낙엽과 상자는 그대로, 동물은 새로 @param {boolean} [drop] 위에서 떨어져 들어온다
 * @param {readonly Special[]} [items] 처음 판에 끼워 넣을 신비한 동물. 씨앗이 같으면 끼운 칸 말고는 안 끼운 판과 똑같다 @returns {Stage}
 */
export function createStage(no, seed, drop = false, items = []) {
  const plan = STAGES[no - 1];
  if (!plan) throw new RangeError(`없는 단계: ${no}`);
  const goals = Object.entries(plan.goals).map(([k, need]) => ({ k: /** @type {Goal['k']} */ (k), need, got: 0 }));
  /** @type {Stage} */
  const s = { no, board: createBoard(seed, drop, plan), goals, over: null, items: [] };
  tuck(s, items, seed);
  wish(s);
  return s;
}

/** 아무 데나 앉아 있던 동물이 신비한 동물로 바뀐다: 낙엽을 덮은 칸과 상자는 빼고, 서로 바로 옆이 아니게, 되도록 보통으로 바꿀 곳도 남게. 새로 떨어질 동물의 차례는 그대로다 @param {Stage} s @param {readonly Special[]} items @param {number} seed */
function tuck(s, items, seed) {
  if (items.length > MOST || new Set(items).size < items.length || items.some((k) => !ITEMS.includes(k))) throw new RangeError(`못 쓰는 아이템: ${items}`);
  const cells = s.board.cells;
  const dice = { rng: (seed ^ 0x51ed270b) >>> 0 };
  /** @type {number[]} */
  const taken = [];
  /** c의 동물이 빠져도 바꿀 곳이 남나 @param {number} c */
  const spare = (c) => findSwaps(tagsOf(s.board).fill(null, c, c + 1)).some(([x, y]) => !cells[x]?.leaf && !cells[y]?.leaf);
  // 고른 차례가 달라도 같은 판
  for (const k of ITEMS.filter((o) => items.includes(o))) {
    const free = cells.flatMap((p, c) => (p && !p.leaf && p.k !== 'egg' && !taken.some((o) => o === c || beside(o, c)) ? [c] : []));
    let c = -1;
    do [c = -1] = free.splice(pick(dice, free.length), 1);
    while (free.length && !spare(c));
    const p = cells[c];
    if (!p) continue;
    p.k = k;
    p.item = true;
    if (k === 'dragon') p.d = pick(dice, 2) ? 'v' : 'h';
    taken.push(c);
    s.items.push({ k, id: p.id });
  }
}

/** 1박. 끝난 뒤에 불러도 된다: 떨어지던 것이 마저 떨어진다 @param {Stage} s @returns {Ev[]} */
export function step(s) {
  const b = s.board;
  // 무엇이던 것이 신비한 동물로 바뀌나: 일이 알려질 때는 이미 바뀐 뒤다
  const was = s.over ? new Map() : new Map(b.cells.flatMap((p) => (p?.hit?.turn ? [[p.id, p.k]] : [])));
  const ev = tick(b);
  if (s.over) return ev;
  count(s, ev, was);
  if (s.goals.every((g) => g.got === g.need)) s.over = 'won';
  // 횟수를 다 써도 떨어지고 이어 맞는 것은 끝까지 센다
  else if (b.left === 0 && b.still) s.over = 'lost';
  if (s.over) b.over = true;
  wish(s);
  return ev;
}

/** @param {Stage} s @param {Ev[]} ev @param {Map<number, import('./kinds.js').Kind>} was */
function count(s, ev, was) {
  const add = (/** @type {Goal['k'] | undefined} */ k, n = 1) => {
    const g = s.goals.find((o) => o.k === k);
    if (g) g.got = Math.min(g.need, g.got + n);
  };
  // 백호가 데려간 용과 불사조는 합칠 때 이미 셌다
  const carried = new Set(ev.flatMap((e) => (e.e === 'turn' && e.quiet ? [e.id] : [])));
  for (const e of ev) {
    if (e.e === 'match') add(e.animal, e.ids.length);
    else if (e.e === 'hit') add(e.k);
    else if (e.e === 'turn') add(was.get(e.id));
    else if (e.e === 'bare') add('leaf');
    else if (e.e === 'box' && !e.left) add('box');
    else if (e.e === 'snow' && !e.left) add('snow');
    else if (e.e === 'hatch') add('egg');
    else if (e.e === 'fire' && !carried.has(e.id)) for (const k of e.pair ?? [e.k]) add(k);
  }
}

/** 백호에게 아직 더 모을 동물을 알려 준다 @param {Stage} s */
function wish(s) {
  s.board.want = s.goals.flatMap((g) => (g.got < g.need && g.k !== 'leaf' && g.k !== 'box' && g.k !== 'snow' && isAnimal(g.k) ? [g.k] : []));
}
