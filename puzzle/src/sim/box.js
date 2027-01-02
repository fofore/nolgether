// 나무 상자 (단계 깨기). 칸 하나를 차지하고 떨어지지 않는다. 옆에서 맞거나 효과가 닿으면 한 번 맞고, 다 맞으면 열려서 그 칸이 위에서 채워진다.
// 바위도 상자와 같은 자리를 차지하지만 무엇에 맞아도 그대로다: 판의 모양을 바꾼다. 눈은 칸에 쌓여 있다: 그 칸의 동물이 떠날 때마다 한 겹 녹는다.
import { PACE } from '../numbers.js';
import { W, beside, xOf } from './kinds.js';

/** @typedef {import('./board.js').Board} Board */
/**
 * @typedef {object} Knock 상자가 맞을 일, 그리고 맞은 뒤의 얼마 동안
 * @property {number} at
 * @property {number} key 누가 (효과의 번호, 0 = 묻지 않는다). 한 효과는 같은 상자를 두 번 치지 않는다
 * @property {number} t 몇 박 뒤에 맞나. 0보다 작으면 맞은 지
 * @property {number} hold 열린 칸이 비어 있는 박: 함께 비는 이웃과 한꺼번에 무너지게
 * @property {number} ch 몇 번째 연쇄
 */

/** box가 이것이면 바위 */
export const ROCK = 9;

/** 같은 효과가 또 치지 않게 기억해 두는 박 (자리를 바꾸던 동물은 이만큼까지 늦게 맞는다) */
const RECALL = PACE.back + 1;

/** 위, 아래, 왼쪽, 오른쪽 칸 @param {number} c */
export const around = (c) => [c - W, c + W, c - 1, c + 1].filter((q) => beside(c, q));

/** 이 칸의 상자가 t박 뒤에 맞는다. 한 효과가 두 번 지나면 빠른 쪽만 @param {Board} b @param {number} at @param {number} t @param {number} hold @param {number} ch @param {number} key */
export function aim(b, at, t, hold, ch, key) {
  if (b.box[at] === ROCK) return;
  const same = b.knock.find((k) => k.at === at && k.key === key);
  if (!same) b.knock.push({ at, key, t: Math.max(1, t), hold, ch });
  else if (t < same.t) [same.t, same.hold] = [Math.max(1, t), hold];
}

/** 이 칸의 상자가 지금 맞는다 @param {Board} b @param {number} at @param {number} hold @param {number} ch @param {number} [key] */
export function knock(b, at, hold, ch, key = 0) {
  if (!b.box[at] || b.box[at] === ROCK || (key && b.knock.some((k) => k.at === at && k.key === key))) return;
  b.knock.push({ at, key, t: 0, hold, ch });
  open(b, at);
}

/** @param {Board} b @param {number} at */
function open(b, at) {
  if (!b.box[at]) return;
  b.box[at]--;
  b.ev.push({ e: 'box', at, left: b.box[at] });
}

/** 1박 @param {Board} b */
export function knocks(b) {
  if (!b.knock.length) return;
  for (const k of b.knock) {
    k.t--;
    if (k.t === 0) open(b, k.at);
    // 비워 둘 만큼 비워 두었다: 이제 위에서 채워진다
    if (k.t === -k.hold && !b.box[k.at]) b.gap[xOf(k.at)] = Math.max(b.gap[xOf(k.at)], k.ch);
  }
  b.knock = b.knock.filter((k) => k.t > -Math.max(k.hold, RECALL));
}

/** 상자가 열렸지만 아직 채워지지 않는 칸인가 @param {Board} b @param {number} c */
export const shut = (b, c) => b.knock.length > 0 && !b.box[c] && b.knock.some((k) => k.at === c && k.t > -k.hold);

/** 이 칸의 동물이 떠났다: 눈이 한 겹 녹는다 @param {Board} b @param {number} at */
export function melt(b, at) {
  if (!b.snow[at]) return;
  b.snow[at]--;
  b.ev.push({ e: 'snow', at, left: b.snow[at] });
}

/** 이 상자를 치러 오는 중인 것을 빼고 앞으로 몇 번 더 맞아야 하나 @param {Board} b @param {number} c */
export const boxLeft = (b, c) => b.box[c] === ROCK ? 0 : b.box[c] - b.knock.filter((k) => k.at === c && k.t > 0).length - around(c).filter((q) => b.cells[q]?.hit?.by === 'tiger' && !b.cells[q]?.hit?.turn).length;
