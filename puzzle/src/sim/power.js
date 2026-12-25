// 겨루기의 힘: 일어난 일 하나가 밧줄을 얼마나 당기고, 낙엽을 몇 장 보내나. 화면도 이것으로 빛의 크기를 정한다.
import { LEAF, PULL } from '../numbers.js';

/** @typedef {{ pull: number, leaves: number }} Worth */
const NONE = Object.freeze({ pull: 0, leaves: 0 });

/** @param {import('./board.js').Ev} e @returns {Worth} */
export function worth(e) {
  if (e.e === 'match') return { pull: e.cells.length * PULL.animal + (e.makes ? PULL.makes[e.makes] : 0) + Math.min(e.ch - 1, PULL.chainMost) * PULL.chain, leaves: 0 };
  if (e.e === 'hit' || (e.e === 'turn' && !e.quiet)) return { pull: PULL.hit, leaves: 0 };
  // 둘을 합치면 저마다의 몫에 하나를 더
  if (e.e === 'fire') return { pull: e.pair ? PULL.fire[e.pair[0]] + PULL.fire[e.pair[1]] : PULL.fire[e.k], leaves: e.pair ? LEAF.from[e.pair[0]] + LEAF.from[e.pair[1]] + LEAF.pair : LEAF.from[e.k] };
  return NONE;
}
