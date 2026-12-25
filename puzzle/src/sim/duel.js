// 컴퓨터와의 한 판: 두 판이 같은 시계로 나란히 간다. 밧줄과 낙엽은 친구와 할 때와 같은 규칙이다.
import { RULES } from '../../../shared/room/rules.js';
import { TICKS } from '../numbers.js';
import { blow, createBoard, finish, tick } from './board.js';
import { createRival, play } from './rival.js';

/** @typedef {import('./board.js').Board} Board */
/** @typedef {import('./board.js').Ev} Ev */
/** @typedef {'me' | 'foe' | 'even'} Winner */
/**
 * @typedef {object} Duel
 * @property {Board} me
 * @property {Board} foe
 * @property {import('./rival.js').Rival} rival
 * @property {number} left 남은 박
 * @property {Winner | null} winner
 * @property {'time' | 'pull' | null} how
 */
export const LIMIT = RULES.puzzle.limit;
export const LONG = RULES.puzzle.seconds * TICKS;

/** @param {number} seed @param {import('./rival.js').Level} level @param {boolean} [drop] @returns {Duel} */
export function createDuel(seed, level, drop = false) {
  return { me: createBoard(seed, drop), foe: createBoard(seed, drop), rival: createRival(seed, level), left: LONG, winner: null, how: null };
}

/** 매듭의 자리: 1 = 내 쪽 끝, -1 = 상대 쪽 끝 @param {number} mine @param {number} theirs */
export const knot = (mine, theirs) => Math.max(-1, Math.min(1, (mine - theirs) / LIMIT));

/** 세기 전: 동물들이 떨어져 들어온다 @param {Duel} d @returns {{ me: Ev[], foe: Ev[] }} */
export const enter = (d) => ({ me: tick(d.me), foe: tick(d.foe) });

/** 1박. 끝난 뒤에는 떨어지던 것만 마저 내려앉는다 @param {Duel} d @returns {{ me: Ev[], foe: Ev[] }} */
export function step(d) {
  if (!d.winner) {
    blow(d.me, d.foe.sent);
    blow(d.foe, d.me.sent);
    play(d.rival, d.foe);
  }
  const ev = enter(d);
  if (d.winner) return ev;
  d.left--;
  const gap = d.me.sum - d.foe.sum;
  if (Math.abs(gap) >= LIMIT) d.how = 'pull';
  else if (d.left <= 0) d.how = 'time';
  if (d.how) {
    d.winner = gap > 0 ? 'me' : gap < 0 ? 'foe' : 'even';
    finish(d.me);
    finish(d.foe);
  }
  return ev;
}
