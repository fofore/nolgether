// 튜토리얼: 미리 짜 둔 판에서 시킨 것만 하나씩 해 본다. 판의 무늬와 할 말은 ../lessons.js. 언제 해도 똑같다.
import { LESSONS } from '../lessons.js';
import { createBoard, tick } from './board.js';
import { xOf, yOf } from './kinds.js';

export { LESSONS };

/** @typedef {import('./board.js').Board} Board */
/** @typedef {import('./board.js').Ev} Ev */
/**
 * @typedef {object} Lesson
 * @property {number} n 몇째 과 (0부터)
 * @property {Board} board
 * @property {number} part 그 과의 몇 번째 동작 (0부터)
 * @property {string} say 지금 할 말. 할 일을 하고 나면 무슨 일이 일어나는지를 말한다
 * @property {{ a: number, b: number } | null} want 지금 해야 할 것: b가 -1이면 a를 누르기, 아니면 둘을 바꾸기. 움직이는 동안은 null
 * @property {boolean} over 다 하고 판이 멎었다
 * @property {boolean} did 이번 동작을 했나
 */

/** @type {Record<string, [import('./kinds.js').Kind, import('./kinds.js').Dir]>} */
const KIND = { f: ['frog', 'h'], p: ['penguin', 'h'], c: ['chick', 'h'], r: ['rabbit', 'h'], o: ['owl', 'h'], D: ['dragon', 'h'], X: ['phoenix', 'h'] };

/** @param {number} n 0부터 @param {boolean} [drop] 위에서 떨어져 들어온다 @returns {Lesson} */
export function createLesson(n, drop = false) {
  const plan = LESSONS[n];
  if (!plan) throw new RangeError(`없는 과: ${n}`);
  const board = createBoard(plan.seed, drop);
  board.cells.forEach((p, c) => {
    if (p) [p.k, p.d] = KIND[plan.map[yOf(c)][xOf(c)]];
  });
  // 새로 떨어질 동물의 차례도 정해 둔 대로
  board.rng = plan.seed;
  board.only = [];
  /** @type {Lesson} */
  const l = { n, board, part: 0, say: plan.acts[0].say, want: null, over: false, did: false };
  if (board.still) ask(l);
  return l;
}

/** 지금 할 것을 시킨다 @param {Lesson} l */
function ask(l) {
  const { a, b, say } = LESSONS[l.n].acts[l.part];
  l.say = say;
  l.want = { a, b };
  l.did = false;
  l.board.only = b < 0 ? [a] : [a, b];
}

/** 1박. 다 끝난 뒤에 불러도 된다 @param {Lesson} l @returns {Ev[]} */
export function stepLesson(l) {
  const { board } = l;
  const { acts } = LESSONS[l.n];
  // 시킨 것만 할 수 있으므로, 움직이기 시작했으면 한 것이다
  if (l.want && !board.still) {
    l.want = null;
    l.did = true;
    l.say = acts[l.part].then;
    board.only = [];
  }
  const ev = tick(board);
  if (!board.still || l.over || l.want) return ev;
  if (!l.did) ask(l);
  else if (l.part + 1 < acts.length) {
    l.part++;
    ask(l);
  } else l.over = true;
  return ev;
}
