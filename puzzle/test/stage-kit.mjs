// 단계 깨기 시험의 연장: 손으로 놓은 판, 끝까지 돌리며 1박마다 살피기, 아무 데나 두는 손. 시험 여럿이 함께 쓴다.
import assert from 'node:assert/strict';
import { UNIT } from '../src/numbers.js';
import { ANIMALS, H, N, W, at, beside, isSpecial, xOf, yOf } from '../src/sim/kinds.js';
import { SIGNS, canMove, createBoard, moves, place, swap, tagsOf, tap } from '../src/sim/board.js';
import { ROCK } from '../src/sim/box.js';
import { findGroups } from '../src/sim/match.js';
import { pick } from '../src/sim/rng.js';
import { createStage, step } from '../src/sim/stage.js';
import { STAGES } from '../src/stages.js';
import { WHO, act, think } from '../tools/stages.mjs';

/** @typedef {import('../src/sim/board.js').Board} Board */
/** @typedef {import('../src/sim/board.js').Ev} Ev */
/** @typedef {import('../src/sim/kinds.js').Kind} Kind */

export const NONE = '.......';
/** 맞은 곳도 바꿀 곳도 없는 바탕 */
export const plain = (/** @type {number} */ c) => /** @type {Kind} */ (ANIMALS[(xOf(c) + 2 * yOf(c)) % 5]);
/** 토끼와 개구리가 없고 맞은 곳도 없는 바탕 */
export const few = (/** @type {number} */ c) => /** @type {Kind} */ (['penguin', 'chick', 'owl'][(xOf(c) + yOf(c)) % 3]);
/** @type {Record<string, Kind>} */
export const LETTER = { f: 'frog', p: 'penguin', c: 'chick', r: 'rabbit', o: 'owl', T: 'tiger', D: 'dragon', V: 'dragon', X: 'phoenix', F: 'fox', e: 'egg' };

/**
 * 손으로 놓은 판. 'b' 'B' 'C'는 상자, '#'은 바위, 's' 'S'는 눈 위의 바탕, 'l'은 낙엽을 덮은 바탕, 'e'는 알, 나머지 글자는 동물, '.'은 바탕. snow = 눈만 따로 적은 지도 (손으로 놓은 동물 밑에)
 * @param {string[]} rows @param {{ goals?: Partial<Record<string, number>>, moves?: number, snow?: string[], base?: (c: number) => Kind, seed?: number }} [o] @returns {import('../src/sim/stage.js').Stage}
 */
export function put(rows, { goals = { frog: 999 }, moves: n = 9, snow = [], base = plain, seed = 7 } = {}) {
  const cell = (/** @type {number} */ c) => rows[yOf(c)]?.[xOf(c)] ?? '.';
  const map = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => (/[bBClsS#e]/.test(cell(at(x, y))) ? cell(at(x, y)) : '.')).join(''));
  const board = createBoard(seed, false, { moves: n, map });
  for (let c = 0; c < N; c++) {
    const k = cell(c);
    if (board.box[c]) continue;
    const leaf = board.cells[c]?.leaf ?? 0;
    board.snow[c] ||= SIGNS.snow[snow[yOf(c)]?.[xOf(c)] ?? '.'] ?? 0;
    place(board, c, LETTER[k] ?? base(c), k === 'V' ? 'v' : 'h');
    /** @type {import('../src/sim/board.js').Piece} */ (board.cells[c]).leaf = leaf;
  }
  board.still = true;
  return { no: 0, board, goals: Object.entries(goals).map(([k, need]) => ({ k: /** @type {any} */ (k), need: need ?? 0, got: 0 })), over: null, items: [] };
}
/** 다 멎을 때까지 @param {import('../src/sim/stage.js').Stage} s @returns {(Ev & { tick: number })[]} */
export function run(s, most = 5000) {
  const log = [];
  for (let i = 0; !s.board.still; i++) {
    assert.ok(i < most, '멈추지 않는 판');
    for (const e of step(s)) log.push({ ...e, tick: s.board.tick });
    check(s.board);
  }
  return log;
}
/** @param {any[]} log @param {number} [c] */
export const knocks = (log, c) => log.filter((e) => e.e === 'box' && (c === undefined || e.at === c));
/** @param {import('../src/sim/stage.js').Stage} s @param {string} k */
export const got = (s, k) => s.goals.find((g) => g.k === k)?.got;
/** @param {Board} b */
export const covered = (b) => b.cells.flatMap((p, c) => (p?.leaf ? [c] : []));
/** @param {Board} b */
export const rocks = (/** @type {Board} */ b) => b.box.flatMap((n, c) => (n === ROCK ? [c] : []));
/** @param {Board} b */
export const eggs = (b) => b.cells.flatMap((p, c) => (p?.k === 'egg' && p.st !== 'gone' ? [c] : []));
/** @param {Board} b */
export const snowy = (b) => b.snow.flatMap((n, c) => (n ? [c] : []));
/** 상자 (바위는 빼고) @param {Board} b */
export const closed = (b) => b.box.flatMap((n, c) => (n && n !== ROCK ? [c] : []));

/** 1박마다: 상자 칸은 비어 있고, 줄에서 겹치거나 앞지르지 않는다 @param {Board} b */
export function check(b) {
  const ids = new Set();
  for (let x = 0; x < W; x++) {
    let floor = -1;
    for (let y = H - 1; y >= 0; y--) {
      const c = at(x, y);
      const p = b.cells[c];
      if (b.box[c]) assert.equal(p, null, '상자 칸에 동물이 있다');
      if (!p) continue;
      assert.ok(!ids.has(p.id));
      ids.add(p.id);
      const high = (H - 1 - y) * UNIT + p.off;
      assert.ok(Number.isInteger(p.off) && p.off >= 0 && high > floor && (floor < 0 || high - floor >= UNIT), '겹치거나 뚫고 내려감');
      assert.ok(p.st === 'rest' || p.t > 0, '끝나지 않은 채 멈춤');
      assert.ok(!p.hit || p.hit.t > 0);
      floor = high;
    }
  }
}
/** 멎은 판: 칸마다 동물이거나 상자, 맞은 곳 없음 @param {Board} b */
export function settled(b) {
  for (let c = 0; c < N; c++) assert.ok(b.box[c] ? !b.cells[c] : b.cells[c], `${c}번 칸이 비었다`);
  assert.equal(findGroups(tagsOf(b)).length, 0);
  assert.ok(b.cells.every((p) => !p || (p.off === 0 && !p.hit && p.st === 'rest' && p.ch === 0)));
  assert.ok(eggs(b).every((c) => yOf(c) < H - 1), '맨 아래에 남은 알이 없다');
  assert.deepEqual(b.knock, []);
}

/** 아무렇게나 한 번 @param {Board} b @param {{ rng: number }} h */
export function poke(b, h) {
  const { swaps, taps } = moves(b);
  const pairs = taps.flatMap((c) => [c + 1, c + W].filter((d) => taps.includes(d) && beside(c, d)).map((d) => [c, d]));
  const two = pairs[pick(h, Math.max(1, pairs.length))];
  if (two && pick(h, 2)) return swap(b, two[0] ?? 0, two[1] ?? 0);
  if (taps.length && (!swaps.length || pick(h, 4) === 0)) return tap(b, taps[pick(h, taps.length)] ?? 0);
  const s = swaps[pick(h, Math.max(1, swaps.length))];
  return !!s && swap(b, s[0], s[1]);
}

/** 한 판을 끝까지 두며 1박마다 살핀다 @param {number} no @param {number} seed @param {(s: import('../src/sim/stage.js').Stage, h: { rng: number }) => void} hand */
export function whole(no, seed, hand) {
  const s = createStage(no, seed, seed % 2 === 0);
  const h = { rng: seed * 3 + 1 };
  const [leaf, box, snow, egg] = [covered, closed, snowy, eggs].map((f) => f(s.board).length);
  const stone = rocks(s.board).join();
  for (let i = 0; !s.over; i++) {
    assert.ok(i < 60000, `${no}단계 씨앗 ${seed}: 안 끝난다`);
    hand(s, h);
    const { left } = s.board;
    step(s);
    check(s.board);
    assert.equal(s.board.left, left);
    assert.ok(s.goals.every((g) => g.got <= g.need));
    if (leaf) assert.equal(got(s, 'leaf'), (leaf ?? 0) - covered(s.board).length, '낙엽의 수');
    if (box) assert.equal(got(s, 'box'), (box ?? 0) - closed(s.board).length, '상자의 수');
    if (snow) assert.equal(got(s, 'snow'), (snow ?? 0) - snowy(s.board).length, '눈의 수');
    if (egg) assert.equal(got(s, 'egg'), (egg ?? 0) - eggs(s.board).length, '알의 수');
    assert.equal(rocks(s.board).join(), stone, '바위는 그대로');
    if (s.board.still && !s.over) {
      settled(s.board);
      assert.ok(canMove(s.board) && s.board.left > 0);
    }
  }
  assert.equal(s.over === 'won', s.goals.every((g) => g.got === g.need));
  if (s.over === 'lost') assert.ok(s.board.left === 0 && s.board.still);
  run(s);
  settled(s.board);
  return s.over === 'won';
}

/** from단계부터 to단계까지 모두: 아무렇게나 둬도, 떨어지는 중에 마구 만져도, 사람처럼 둬도 잠기거나 어긋나지 않는다. 사람 흉내가 깬 비율을 돌려준다 @param {number} from @param {number} to */
export function every(from, to) {
  let [wins, games] = [0, 0];
  for (let no = from; no <= Math.min(to, STAGES.length); no++) {
    for (let n = 1; n <= 8; n++) {
      whole(no, n * 41, (s, h) => void (s.board.still && poke(s.board, h)));
      whole(no, n * 43, (s, h) => void (pick(h, 9) === 0 && (pick(h, 5) ? poke(s.board, h) : swap(s.board, pick(h, N), pick(h, N)))));
    }
    for (const who of Object.values(WHO)) {
      for (let n = 1; n <= 4; n++) {
        games++;
        const won = whole(no, n * 47, (s, h) => {
          if (!s.board.still) return;
          const m = think(s, who, h);
          assert.ok(m && act(s.board, m), '고른 것은 언제나 둘 수 있다');
        });
        if (won) wins++;
      }
    }
  }
  console.log(`  ${from}~${to}단계: 사람 흉내 ${games}판에서 ${wins}판을 깼다`);
  return wins / games;
}
