// 겨루기의 규칙: 낙엽, 당기는 힘, 컴퓨터. 같은 씨앗이면 끝까지 같고, 무슨 일이 있어도 판이 잠기지 않는다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RULES } from '../../shared/room/rules.js';
import { LEAF, LEVELS, PULL } from '../src/numbers.js';
import { ANIMALS, N, SPECIALS, W, at, beside, isSpecial, xOf, yOf } from '../src/sim/kinds.js';
import { blow, canMove, createBoard, finish, moves, place, ready, swap, tagsOf, tap, tick } from '../src/sim/board.js';
import { LIMIT, LONG, createDuel, enter, knot, step } from '../src/sim/duel.js';
import { findGroups } from '../src/sim/match.js';
import { pictureOf, readPicture } from '../src/sim/picture.js';
import { worth } from '../src/sim/power.js';
import { createRival, plans, play } from '../src/sim/rival.js';
import { pick } from '../src/sim/rng.js';
import { keep, kept } from '../src/duel/saved.ts';

/** @typedef {import('../src/sim/board.js').Board} Board */
/** @typedef {import('../src/sim/board.js').Ev} Ev */

/** @param {Board} b @param {number} n */
function run(b, n) {
  /** @type {Ev[]} */
  const log = [];
  for (let i = 0; i < n; i++) log.push(...tick(b));
  return log;
}
/** @param {Board} b */
const covered = (b) => b.cells.flatMap((p, c) => (p?.leaf ? [c] : []));
/** @param {Board} b @param {number} c */
const cell = (b, c) => /** @type {import('../src/sim/board.js').Piece} */ (b.cells[c]);
/** 바꿀 곳이 하나도 없는 판 */
function calmBoard() {
  const b = createBoard(1);
  for (let c = 0; c < N; c++) place(b, c, ANIMALS[(xOf(c) + 2 * yOf(c)) % 5] ?? 'frog');
  return b;
}

test('낙엽: 덮은 동물은 못 옮기고 못 누르지만, 이웃은 그대로 옮긴다', () => {
  const b = createBoard(3);
  const [s] = moves(b).swaps;
  assert.ok(s);
  cell(b, s[0]).leaf = LEAF.stay;
  assert.equal(ready(b.cells[s[0]]), false);
  assert.equal(swap(b, s[0], s[1]), false);
  assert.equal(swap(b, s[1], s[0]), false);
  assert.ok(moves(b).swaps.every((m) => !m.includes(s[0])), '알려 주는 곳에도 안 나온다');
  const far = moves(b).swaps[0];
  assert.ok(far && swap(b, far[0], far[1]));
});

test('낙엽: 맞거나, 바로 옆에서 맞거나, 효과가 닿거나, 시간이 지나면 날아간다', () => {
  const b = calmBoard();
  // 맨 아래에 개구리 셋을 만들 자리
  for (const [x, y, k] of /** @type {const} */ ([[0, 7, 'frog'], [1, 7, 'frog'], [2, 6, 'frog'], [2, 7, 'owl']])) place(b, at(x, y), k);
  const [inside, beside1, away] = [at(0, 7), at(1, 6), at(6, 0)];
  for (const c of [inside, beside1, away]) cell(b, c).leaf = LEAF.stay;
  const ids = [inside, beside1, away].map((c) => cell(b, c).id);
  assert.ok(swap(b, at(2, 6), at(2, 7)));
  const log = run(b, 20);
  const bare = log.filter((e) => e.e === 'bare');
  assert.ok(log.some((e) => e.e === 'match' && e.ids.includes(ids[0] ?? 0)), '덮은 채로도 맞는다');
  assert.equal(bare.find((e) => e.id === ids[0])?.why, 'match');
  assert.equal(bare.find((e) => e.id === ids[1])?.why, 'beside');
  assert.ok(!bare.some((e) => e.id === ids[2]));
  const rest = run(b, LEAF.stay);
  assert.equal(rest.find((e) => e.e === 'bare' && e.id === ids[2])?.e, 'bare');
  assert.deepEqual(covered(b), []);

  const c = createBoard(9);
  place(c, at(3, 4), 'phoenix');
  for (const q of [at(3, 3), at(4, 5)]) cell(c, q).leaf = LEAF.stay;
  tap(c, at(3, 4));
  assert.equal(run(c, 200).filter((e) => e.e === 'bare' && e.why === 'touch').length, 2);
});

test('낙엽: 덮은 동물도 아래가 비면 덮은 채로 떨어진다', () => {
  const b = createBoard(21);
  place(b, at(3, 7), 'tiger');
  const p = cell(b, at(3, 2));
  p.leaf = LEAF.stay;
  b.cells[at(3, 7)] = null;
  b.still = false;
  run(b, 12);
  const now = b.cells.findIndex((q) => q?.id === p.id);
  assert.ok(yOf(now) > 2 || p.st === 'gone');
  if (p.st !== 'gone') assert.ok(p.leaf > 0);
});

test('낙엽: 합으로 온다. 같은 말을 또 들어도 한 번만, 늘어난 만큼만', () => {
  const b = createBoard(4);
  blow(b, 3);
  blow(b, 3);
  blow(b, 2);
  assert.equal(run(b, 200).filter((e) => e.e === 'leaf').length, 3);
  blow(b, 5);
  const log = run(b, 200);
  assert.equal(log.filter((e) => e.e === 'waft').length, 2);
  assert.equal(log.filter((e) => e.e === 'leaf').length, 2);
  assert.equal(b.got, 5);
  assert.equal(covered(b).length, 5);
  assert.ok(b.still, '낙엽이 앉아도 판은 멈춰 있다');
});

test('낙엽: 정한 수보다 많이 덮이지 않고, 신비한 동물에게는 안 앉고, 바꿀 곳은 언제나 남는다', () => {
  for (let s = 1; s <= 60; s++) {
    const b = createBoard(s * 31);
    if (s % 3 === 0) place(b, s % N, SPECIALS[s % 4] ?? 'tiger');
    for (let i = 1; i <= 40; i++) {
      blow(b, i * 4);
      for (const e of run(b, 30)) if (e.e === 'leaf') assert.ok(!isSpecial(cell(b, e.at).k));
      assert.ok(covered(b).length + b.air.length <= LEAF.most);
      assert.ok(canMove(b), `씨앗 ${s}`);
      assert.ok(moves(b).swaps.length + moves(b).taps.length > 0);
    }
  }
});

test('낙엽 때문에 바꿀 곳이 없어지면 큰 바람이 모두 데려간다. 동물은 섞이지 않는다', () => {
  const b = createBoard(6);
  const ids = b.cells.map((p) => p?.id);
  for (const p of b.cells) if (p) p.leaf = LEAF.stay;
  assert.equal(canMove(b), false);
  b.still = false;
  const log = run(b, 30);
  assert.equal(log.filter((e) => e.e === 'bare' && e.why === 'gust').length, N);
  assert.equal(log.filter((e) => e.e === 'shuffle').length, 0);
  assert.deepEqual(b.cells.map((p) => p?.id), ids);
  assert.ok(canMove(b) && b.still);
});

/** 아무렇게나 두면서 낙엽을 마구 맞는다 @param {number} seed @param {number} ticks */
function storm(seed, ticks) {
  const b = createBoard(seed, true);
  const h = { rng: seed * 7 + 1 };
  /** @type {Ev[]} */
  const log = [];
  let total = 0;
  for (let i = 0; i < ticks; i++) {
    if (pick(h, 40) === 0) blow(b, (total += 1 + pick(h, 6)));
    if (pick(h, 12) === 0) {
      const { swaps, taps } = moves(b);
      const s = swaps[pick(h, Math.max(1, swaps.length))];
      if (taps.length && pick(h, 3) === 0) tap(b, taps[pick(h, taps.length)] ?? 0);
      else if (s && pick(h, 5)) swap(b, s[0], s[1]);
      else swap(b, pick(h, N), pick(h, N));
    }
    log.push(...tick(b));
  }
  return { b, log };
}

test('낙엽이 있어도 같은 씨앗에 같은 손놀림이면 끝까지 같은 판', () => {
  for (const s of [1, 2, 3]) assert.equal(JSON.stringify(storm(s, 4000)), JSON.stringify(storm(s, 4000)));
});

test('중간에 글자로 옮겨 적었다가 이어도 같다 (새로 고침)', () => {
  for (let s = 1; s <= 20; s++) {
    const { b } = storm(s, 700 + s * 13);
    const c = JSON.parse(JSON.stringify(b));
    blow(b, b.got + 5);
    blow(c, c.got + 5);
    assert.equal(JSON.stringify(run(b, 900)), JSON.stringify(run(c, 900)));
    assert.equal(JSON.stringify(b), JSON.stringify(c));
  }
});

test('적어 둔 판: 그대로 돌려주고, 다른 판이나 옛 버전이 적어 둔 판은 버린다', () => {
  /** @type {Map<string, string>} */
  const box = new Map();
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: { getItem: (/** @type {string} */ k) => box.get(k) ?? null, setItem: (/** @type {string} */ k, /** @type {string} */ v) => box.set(k, v) },
  });
  const b = createBoard(5, true);
  run(b, 40);
  keep('ABCD.1.1', b);
  assert.deepEqual(kept('ABCD.1.1'), JSON.parse(JSON.stringify(b)));
  assert.equal(kept('ABCD.1.2'), null);
  for (const gone of /** @type {const} */ (['box', 'left', 'cells'])) {
    keep('ABCD.1.1', { ...b, [gone]: undefined });
    assert.equal(kept('ABCD.1.1'), null, `${gone}이(가) 없는 판`);
  }
  box.clear();
  assert.equal(kept('ABCD.1.1'), null);
});

test('낙엽을 마구 맞으며 오래 둬도 판이 잠기지 않는다', () => {
  let seen = 0;
  let gusts = 0;
  for (let s = 1; s <= 80; s++) {
    const { b, log } = storm(500 + s, 3000);
    seen += log.filter((e) => e.e === 'leaf').length;
    gusts += log.filter((e) => e.e === 'bare' && e.why === 'gust').length;
    // 손을 떼면 멈추고, 할 것이 남아 있다
    for (let i = 0; i < 3000 && !(b.still && !b.due && !b.air.length); i++) tick(b);
    assert.ok(b.still, '멈춘다');
    assert.ok(canMove(b));
    assert.equal(findGroups(tagsOf(b)).length, 0);
    assert.equal(b.cells.filter(Boolean).length, N);
    assert.ok(moves(b).swaps.every(([p, q]) => ready(b.cells[p]) && ready(b.cells[q])));
    run(b, LEAF.stay + 5);
    assert.deepEqual(covered(b), [], '시간이 지나면 모두 날아간다');
  }
  console.log(`  내려앉은 낙엽 ${seen}, 큰 바람에 날아간 낙엽 ${gusts}`);
  assert.ok(seen > 3000);
});

test('힘: 크게 맞을수록, 이어질수록, 드문 동물일수록 세다', () => {
  const match = (/** @type {number} */ n, /** @type {import('../src/sim/kinds.js').Special | null} */ makes, ch = 1) => worth(/** @type {any} */ ({ e: 'match', cells: Array(n).fill(0), makes, ch })).pull;
  assert.equal(match(3, null), 3 * PULL.animal);
  assert.ok(match(3, null) < match(4, 'tiger') && match(4, 'tiger') < match(4, 'dragon') && match(4, 'dragon') < match(5, 'phoenix') && match(5, 'phoenix') < match(5, 'fox'));
  assert.ok(match(3, null, 1) < match(3, null, 2) && match(3, null, 2) < match(3, null, 5));
  assert.equal(match(3, null, 99), match(3, null, PULL.chainMost + 1), '끝없이 세지지는 않는다');
  const fire = (/** @type {any} */ k, /** @type {any} */ pair = null) => worth(/** @type {any} */ ({ e: 'fire', k, pair }));
  const rare = SPECIALS.map((k) => fire(k));
  assert.ok(rare.every((w, i) => !i || (w.pull > (rare[i - 1]?.pull ?? 0) && w.leaves > (rare[i - 1]?.leaves ?? 0))));
  assert.ok(fire('dragon', ['tiger', 'dragon']).leaves > fire('tiger').leaves + fire('dragon').leaves);
  assert.deepEqual(worth(/** @type {any} */ ({ e: 'land' })), { pull: 0, leaves: 0 });
});

test('힘과 보낸 낙엽은 일어난 일의 합과 같고, 끝난 뒤에는 늘지 않는다', () => {
  for (let s = 1; s <= 10; s++) {
    const { b, log } = storm(s, 2500);
    assert.equal(b.sum, log.reduce((n, e) => n + worth(e).pull, 0));
    assert.equal(b.sent, log.reduce((n, e) => n + worth(e).leaves, 0));
    finish(b);
    const [sum, sent] = [b.sum, b.sent];
    blow(b, b.got + 9);
    const [m] = moves(b).swaps;
    if (m) swap(b, m[0], m[1]);
    run(b, 600);
    assert.deepEqual([b.sum, b.sent], [sum, sent]);
    assert.deepEqual(covered(b), []);
    assert.equal(b.air.length + b.due, 0);
  }
});

test('상대에게 보이는 판: 칸 56개, 낙엽과 신비한 동물까지 그대로 읽힌다', () => {
  for (let s = 1; s <= 20; s++) {
    const { b } = storm(s, 600 + s * 41);
    const text = pictureOf(b);
    assert.match(text, /^[ -~]{56}$/);
    for (let c = 0; c < N; c++) {
      const [p, r] = [b.cells[c], readPicture(text, c)];
      if (!p || p.st === 'gone') assert.equal(r, null);
      else assert.deepEqual([r?.k, r?.leaf], [p.k, p.leaf > 0 && !isSpecial(p.k)]);
    }
  }
  assert.equal(readPicture('', 3), null);
  assert.equal(readPicture('?'.repeat(N), 3), null);
});

test('컴퓨터: 할 수 있는 것만 하고, 솜씨가 좋을수록 잘 당긴다', () => {
  /** @param {import('../src/sim/rival.js').Level} level */
  const strength = (level) => {
    let sum = 0;
    for (let s = 1; s <= 12; s++) {
      const b = createBoard(s * 5);
      const r = createRival(s, level);
      for (let i = 0; i < 3600; i++) {
        play(r, b);
        tick(b);
      }
      sum += b.sum;
    }
    return sum / 12;
  };
  const got = /** @type {import('../src/sim/rival.js').Level[]} */ (Object.keys(LEVELS)).map(strength);
  console.log(`  1분에 당긴 힘: ${got.map((n) => n.toFixed(0)).join(' < ')}`);
  assert.ok((got[1] ?? 0) > (got[0] ?? 0) * 1.25 && (got[2] ?? 0) > (got[1] ?? 0) * 1.15);
  // 낙엽이 덮은 것은 건드리지 않는다
  const { b } = storm(8, 900);
  for (const p of plans(b)) {
    assert.ok(ready(b.cells[p.a]) && (p.b < 0 || (ready(b.cells[p.b]) && beside(p.a, p.b))));
  }
});

/** 한 판을 끝까지. 나도 컴퓨터처럼 둔다 @param {number} seed @param {import('../src/sim/rival.js').Level} level @param {import('../src/sim/rival.js').Level | null} mine */
function whole(seed, level, mine) {
  const d = createDuel(seed, level, true);
  const me = mine && createRival(seed + 77, mine);
  while (!d.me.still || !d.foe.still) enter(d);
  let n = 0;
  while (!d.winner) {
    if (me) play(me, d.me);
    step(d);
    assert.ok(++n <= LONG);
  }
  return { d, n };
}

test('컴퓨터와의 한 판: 같은 씨앗이면 같고, 끝까지 당기거나 시간이 다 되면 끝난다', () => {
  assert.equal(JSON.stringify(whole(5, 'normal', 'normal')), JSON.stringify(whole(5, 'normal', 'normal')));
  assert.equal(LIMIT, RULES.puzzle.limit);
  let time = 0;
  for (let s = 1; s <= 24; s++) {
    const { d, n } = whole(s * 11, s % 2 ? 'easy' : 'hard', 'normal');
    const gap = d.me.sum - d.foe.sum;
    if (d.how === 'pull') assert.ok(Math.abs(gap) >= LIMIT);
    else assert.ok(n === LONG && Math.abs(gap) < LIMIT && ++time);
    assert.equal(d.winner, gap > 0 ? 'me' : gap < 0 ? 'foe' : 'even');
    assert.equal(Math.abs(knot(d.me.sum, d.foe.sum)) === 1, d.how === 'pull');
    const was = [d.me.sum, d.foe.sum];
    for (let i = 0; i < 1200; i++) step(d);
    assert.ok(d.me.still && d.foe.still, '떨어지던 것은 마저 내려앉는다');
    assert.deepEqual([d.me.sum, d.foe.sum], was);
  }
  assert.ok(time > 0);
  const { d } = whole(3, 'easy', null);
  assert.equal(d.winner, 'foe', '가만히 있으면 진다');
});

test('둘은 같은 판에서 시작한다', () => {
  const d = createDuel(99, 'easy');
  assert.equal(pictureOf(d.me), pictureOf(d.foe));
  assert.equal(pictureOf(d.me).length, W * 8);
});
