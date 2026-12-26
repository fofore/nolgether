// 단계 깨기 한 판: 정해진 횟수 안에 목표를 채운다. 판(board.js)이 알리는 일을 듣고 목표를 센다. 화면은 모른다.
import { STAGES } from '../stages.js';
import { createBoard, tick } from './board.js';
import { isSpecial } from './kinds.js';

/** @typedef {import('./kinds.js').Animal} Animal */
/** @typedef {import('./kinds.js').Special} Special */
/** @typedef {import('./board.js').Board} Board */
/** @typedef {import('./board.js').Ev} Ev */
/** k = 무엇을, need = 얼마나, got = 지금까지 (need를 넘지 않는다) @typedef {{ k: Animal | Special | 'leaf' | 'box', need: number, got: number }} Goal */
/** @typedef {{ no: number, board: Board, goals: Goal[], over: 'won' | 'lost' | null }} Stage */

/** @param {number} no 1부터 @param {number} seed 다시 할 때마다 다른 씨앗: 낙엽과 상자는 그대로, 동물은 새로 @param {boolean} [drop] 위에서 떨어져 들어온다 @returns {Stage} */
export function createStage(no, seed, drop = false) {
  const plan = STAGES[no - 1];
  if (!plan) throw new RangeError(`없는 단계: ${no}`);
  const goals = Object.entries(plan.goals).map(([k, need]) => ({ k: /** @type {Goal['k']} */ (k), need, got: 0 }));
  /** @type {Stage} */
  const s = { no, board: createBoard(seed, drop, plan), goals, over: null };
  wish(s);
  return s;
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
    else if (e.e === 'fire' && !carried.has(e.id)) for (const k of e.pair ?? [e.k]) add(k);
  }
}

/** 백호에게 아직 더 모을 동물을 알려 준다 @param {Stage} s */
function wish(s) {
  s.board.want = s.goals.flatMap((g) => (g.got < g.need && g.k !== 'leaf' && g.k !== 'box' && !isSpecial(g.k) ? [g.k] : []));
}
