// 놀이의 규칙: 한 번씩 번갈아 튕기고, 상대 돌을 모두 떨어뜨리면 이긴다.
// 상태는 그대로 주고받을 수 있는 순수한 데이터다. 온라인에서는 서버가 shoot을 부르고 "누가 어떻게 쳤는지"만 보내면 된다.
import { newRoll, run } from './physics.js';

/** 이긴 사람 번호, 'draw' = 무승부, null = 아직 @typedef {number | 'draw' | null} Winner */
/**
 * @typedef {object} Match
 * @property {import('./board.js').BoardMap} map
 * @property {number} players
 * @property {number} first 먼저 시작한 사람
 * @property {number} turn 지금 차례인 사람
 * @property {number} shots 지금까지 친 수
 * @property {import('./physics.js').Stone[]} stones
 * @property {Winner} winner
 */
/** 칠 수 없는 까닭 @typedef {'over' | 'stone' | 'gone' | 'turn' | 'aim' | 'power'} Refusal */
/** @typedef {{ stone: number, dx: number, dz: number, power: number }} Shot */

/** @param {import('./board.js').BoardMap} map @param {number} [first] @returns {Match} */
export function createMatch(map, first = 0) {
  const players = map.starts.length;
  if (!Number.isInteger(first) || first < 0 || first >= players) throw new RangeError('first');
  /** @type {import('./physics.js').Stone[]} */
  const stones = [];
  map.starts.forEach((list, owner) => {
    for (const p of list) stones.push({ id: stones.length, owner, x: p.x, z: p.z, on: true });
  });
  return { map, players, first, turn: first, shots: 0, stones, winner: null };
}

/** 남은 돌의 수 @param {Match} m @param {number} owner */
export function left(m, owner) {
  let n = 0;
  for (const s of m.stones) if (s.on && s.owner === owner) n++;
  return n;
}

/** 규칙에 맞는 수인지. 맞으면 null @param {Match} m @param {number} stoneId @param {number} dirX @param {number} dirZ @param {number} power @param {number} [by] 친 사람 (온라인에서 확인할 때) @returns {Refusal | null} */
export function refuse(m, stoneId, dirX, dirZ, power, by = m.turn) {
  if (m.winner !== null) return 'over';
  const s = Number.isInteger(stoneId) ? m.stones[stoneId] : undefined;
  if (!s) return 'stone';
  if (by !== m.turn || s.owner !== m.turn) return 'turn';
  if (!s.on) return 'gone';
  if (typeof dirX !== 'number' || typeof dirZ !== 'number') return 'aim';
  const len = Math.sqrt(dirX * dirX + dirZ * dirZ);
  if (!(len > 1e-6 && len < 1e6)) return 'aim';
  if (typeof power !== 'number' || !(power >= 0 && power <= 1)) return 'power';
  return null;
}

/** 다음 차례: 돌이 남은 다음 사람 @param {Match} m @param {import('./physics.js').Stone[]} stones @returns {{ turn: number, winner: Winner }} */
function settle(m, stones) {
  const alive = new Array(m.players).fill(false);
  for (const s of stones) if (s.on) alive[s.owner] = true;
  const rest = alive.reduce((n, a) => n + (a ? 1 : 0), 0);
  if (rest === 0) return { turn: m.turn, winner: 'draw' };
  if (rest === 1) return { turn: m.turn, winner: alive.indexOf(true) };
  let turn = m.turn;
  do turn = (turn + 1) % m.players;
  while (!alive[turn]);
  return { turn, winner: null };
}

/**
 * 한 번 튕긴다. 원래 상태는 그대로 두고 새 상태를 돌려준다.
 * @param {Match} m @param {number} stoneId @param {number} dirX @param {number} dirZ @param {number} power 0~1 @param {number} [by]
 * @returns {{ ok: false, reason: Refusal } | { ok: true, state: Match, roll: import('./physics.js').Roll }}
 */
export function shoot(m, stoneId, dirX, dirZ, power, by = m.turn) {
  const reason = refuse(m, stoneId, dirX, dirZ, power, by);
  if (reason) return { ok: false, reason };
  const len = Math.sqrt(dirX * dirX + dirZ * dirZ);
  const roll = newRoll();
  const stones = run(m.map, m.stones, stoneId, dirX / len, dirZ / len, power, roll);
  return { ok: true, state: { ...m, ...settle(m, stones), shots: m.shots + 1, stones }, roll };
}
