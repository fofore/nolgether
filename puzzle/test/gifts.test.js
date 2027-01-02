// 아이템: 무엇이 얼마나 자주 나오나, 끼워 넣은 신비한 동물이 어디에 앉나. 안 쓰면 아무것도 달라지지 않는다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ITEMS, MOST, draw, oddsOf } from '../src/gifts.js';
import { canMove, createBoard, moves, place, ready, swap, tagsOf, tap } from '../src/sim/board.js';
import { N, SPECIALS, W, beside, isSpecial, xOf } from '../src/sim/kinds.js';
import { findGroups } from '../src/sim/match.js';
import { createStage, step } from '../src/sim/stage.js';
import { STAGES } from '../src/stages.js';
import { WHO, act, think } from '../tools/stages.mjs';

/** @typedef {import('../src/sim/kinds.js').Special} Special */
/** @typedef {import('../src/sim/stage.js').Stage} Stage */

/** 쓸 수 있는 묶음 모두: 0개에서 3개까지 열다섯 @type {Special[][]} */
const SETS = Array.from({ length: 16 }, (_, n) => ITEMS.filter((_, i) => n & (1 << i))).filter((o) => o.length <= MOST);
/** @param {Stage} s @param {number} id */
const spot = (s, id) => s.board.cells.findIndex((p) => p?.id === id);

// ── 상자에서 나오는 것

test('확률: 1~5단계는 없고, 6단계부터는 합이 100', () => {
  assert.deepEqual([...ITEMS].sort(), [...SPECIALS].sort());
  for (let no = 0; no <= 5; no++) assert.equal(oddsOf(no), null);
  for (let no = 6; no <= STAGES.length; no++) {
    const odds = oddsOf(no);
    assert.ok(odds);
    assert.deepEqual(Object.keys(odds).sort(), [...ITEMS].sort());
    assert.ok(ITEMS.every((k) => Number.isInteger(odds[k]) && odds[k] >= 0));
    assert.equal(ITEMS.reduce((n, k) => n + odds[k], 0), 100, `${no}단계`);
    assert.ok(odds.tiger > 0, '언제나 백호만 나올 수도 있다');
  }
});

test('뒤로 갈수록 좋은 것이 잦아진다: 백호는 줄고, 나머지는 줄지 않는다', () => {
  for (let no = 7; no <= STAGES.length; no++) {
    const [was, now] = [oddsOf(no - 1), oddsOf(no)];
    assert.ok(was && now && now.tiger <= was.tiger);
    // 귀한 쪽부터 모아 세면 언제나 앞 단계보다 적지 않다
    for (let i = 1; i < ITEMS.length; i++) {
      const good = (/** @type {Record<Special, number>} */ o) => ITEMS.slice(i).reduce((n, k) => n + o[k], 0);
      assert.ok(good(now) >= good(was), `${no}단계 ${ITEMS[i]}부터`);
    }
  }
  assert.deepEqual([6, 11, 16, 21, 26].map((no) => oddsOf(no)?.tiger), [85, 65, 50, 35, 20]);
  assert.deepEqual([10, 15, 20, 25, 30].map((no) => oddsOf(no)?.fox), [0, 0, 5, 10, 18]);
});

test('뽑기: 고르게 만 번 뽑으면 확률과 똑같이 나오고, 0인 것은 안 나온다', () => {
  for (let no = 1; no <= STAGES.length; no++) {
    const odds = oddsOf(no);
    /** @type {Record<string, number>} */
    const got = { tiger: 0, dragon: 0, phoenix: 0, fox: 0 };
    for (let i = 0; i < 10000; i++) {
      const k = draw(no, (i + 0.5) / 10000);
      if (!odds) assert.equal(k, null);
      else if (k) got[k] = (got[k] ?? 0) + 1;
    }
    if (odds) for (const k of ITEMS) assert.equal(got[k], odds[k] * 100, `${no}단계 ${k}`);
    for (const roll of [0, 0.999999999999, 1 - Number.EPSILON / 2]) {
      const k = draw(no, roll);
      assert.ok(odds ? k && odds[k] > 0 : k === null, `${no}단계 ${roll}: ${k}`);
    }
  }
});

// ── 끼워 넣기

test('안 쓰면 예전과 똑같은 판이다', () => {
  for (let no = 1; no <= STAGES.length; no++) {
    for (const drop of [false, true]) {
      const s = createStage(no, no * 71, drop);
      assert.deepEqual(s, createStage(no, no * 71, drop, []));
      assert.deepEqual(s.items, []);
      const b = createBoard(no * 71, drop, STAGES[no - 1]);
      b.want = s.board.want;
      assert.deepEqual(s.board, b);
      assert.ok(s.board.cells.every((p) => !p || !isSpecial(p.k)));
    }
  }
});

test('쓰면 그 칸의 동물만 바뀐다: 낙엽과 상자는 빼고, 서로 옆이 아니게, 바꿀 곳은 그대로 있게', () => {
  const spots = new Set();
  let dirs = '';
  for (let no = 1; no <= STAGES.length; no++) {
    for (const items of SETS) {
      for (let n = 0; n < 24; n++) {
        const seed = n * 6151 + no;
        const s = createStage(no, seed, n % 2 === 0, items);
        const bare = createStage(no, seed, n % 2 === 0);
        const why = `${no}단계 씨앗 ${seed} ${items}`;
        assert.deepEqual(s.items.map((o) => o.k), items, why);
        const at = s.items.map((o) => spot(s, o.id));
        assert.equal(new Set(at).size, items.length);
        for (const [i, c] of at.entries()) {
          const p = s.board.cells[c];
          assert.ok(p && p.k === items[i] && p.item && !p.leaf && !s.board.box[c], why);
          assert.ok(!at.some((o) => beside(o, c)), `${why}: 서로 바로 옆`);
          if (p.k === 'dragon') dirs += p.d;
          if (!STAGES[no - 1]?.map) spots.add(c);
          // 바꾸고 나면 안 쓴 판과 똑같다: 번호도, 떨어져 들어오는 때도, 다음에 떨어질 동물도
          const was = bare.board.cells[c];
          assert.ok(was);
          Object.assign(p, { k: was.k, d: was.d });
          delete p.item;
        }
        assert.deepEqual(s.board, bare.board, why);
      }
    }
  }
  assert.equal(spots.size, N, '아무 데나 앉는다');
  assert.ok(dirs.includes('h') && dirs.includes('v'), '용은 가로로도 세로로도');
});

test('끼운 판에도 맞은 곳은 없고 할 것은 있다. 거의 언제나 보통으로 바꿀 곳도 남는다', () => {
  let none = 0;
  let all = 0;
  for (let no = 1; no <= STAGES.length; no++) {
    for (let n = 0; n < 60; n++) {
      const s = createStage(no, n * 331 + 5, false, ['dragon', 'phoenix', 'fox']);
      assert.ok(s.board.still && canMove(s.board));
      assert.equal(findGroups(tagsOf(s.board)).length, 0);
      assert.equal(moves(s.board).taps.length, 3, '셋 다 바로 누를 수 있다');
      all++;
      if (!moves(s.board).swaps.length) none++;
    }
  }
  assert.ok(none < all * 0.005, `${none}/${all}`);
});

test('고른 차례가 달라도 같은 판, 씨앗이 다르면 다른 자리. 글자로 옮겨 적어도 이어진다', () => {
  assert.deepEqual(createStage(20, 9, true, ['fox', 'tiger', 'dragon']), createStage(20, 9, true, ['tiger', 'dragon', 'fox']));
  const seats = new Set(Array.from({ length: 60 }, (_, n) => createStage(20, n, false, ['fox']).items[0]?.id));
  assert.ok(seats.size > 15, String(seats.size));
  const a = createStage(25, 4, true, ['dragon', 'phoenix']);
  const b = /** @type {Stage} */ (JSON.parse(JSON.stringify(a)));
  for (let i = 0; i < 400; i++) assert.deepEqual(step(b), step(a));
  assert.deepEqual(b, a);
});

test('같은 것 둘, 넷, 모르는 것은 못 쓴다', () => {
  assert.throws(() => createStage(9, 1, false, ['tiger', 'tiger']), RangeError);
  assert.throws(() => createStage(9, 1, false, [...ITEMS]), RangeError);
  assert.throws(() => createStage(9, 1, false, /** @type {any} */ (['frog'])), RangeError);
});

/** 끼운 동물 k가 앉은 칸 @param {Stage} s @param {Special} k */
const seat = (s, k) => spot(s, s.items.find((o) => o.k === k)?.id ?? 0);
/** 다 멎을 때까지 @param {Stage} s */
function rest(s) {
  for (let i = 0; !s.board.still && i < 5000; i++) step(s);
  assert.ok(s.board.still);
}

test('끼운 동물도 목표에 센다. 누르면 횟수는 안 준다', () => {
  for (const k of ITEMS) {
    for (let no = 1; no <= STAGES.length; no++) {
      const s = createStage(no, no * 7, false, [k]);
      s.goals = [{ k, need: 1, got: 0 }, { k: 'leaf', need: 999, got: 0 }];
      const left = s.board.left;
      assert.ok(tap(s.board, seat(s, k)), '누르면 나온다');
      step(s);
      assert.equal(s.goals[0]?.got, 1);
      rest(s);
      assert.equal(s.board.left, left);
      assert.ok(!s.board.cells.some((p) => p?.item), '한 번 부르면 없다');
    }
  }
  // 백호 둘이 목표인 3단계: 하나는 가져온 것으로 채운다
  const s = createStage(3, 11, false, ['tiger']);
  tap(s.board, seat(s, 'tiger'));
  step(s);
  assert.deepEqual(s.goals, [{ k: 'tiger', need: 2, got: 1 }]);
});

test('끼운 동물이 낀 밀기는 어느 쪽에서 밀어도 안 센다: 동물과 바꿔도, 신비한 동물과 합쳐도', () => {
  const room = (/** @type {Stage} */ s, /** @type {number} */ c) => [c - 1, c + 1, c - W, c + W].find((o) => beside(c, o) && ready(s.board.cells[o])) ?? -1;
  for (const k of ITEMS) {
    for (const mate of [null, ...ITEMS]) {
      for (const both of [false, true]) {
        for (const turn of [false, true]) {
          const s = createStage(2, 31, false, [k]);
          s.goals = [{ k: 'leaf', need: 999, got: 0 }];
          const a = seat(s, k);
          const b = room(s, a);
          if (mate) place(s.board, b, mate);
          const other = s.board.cells[b];
          assert.ok(other);
          if (mate && both) other.item = true;
          const left = s.board.left;
          assert.ok(turn ? swap(s.board, b, a) : swap(s.board, a, b));
          rest(s);
          assert.equal(s.board.left, left, `${k}+${mate}`);
        }
      }
    }
  }
});

test('놀이 중에 생긴 신비한 동물과 보통의 밀기는 아이템이 있어도 그대로 한 번이다', () => {
  for (const k of ITEMS) {
    const s = createStage(2, 31, false, ['tiger']);
    s.goals = [{ k: 'leaf', need: 999, got: 0 }];
    const far = s.board.cells.findIndex((p, c) => p && !p.item && !beside(c, seat(s, 'tiger')) && xOf(c) < W - 1 && !s.board.cells[c + 1]?.item);
    const left = s.board.left;
    place(s.board, far, k);
    assert.ok(tap(s.board, far));
    assert.equal(s.board.left, left - 1);
    rest(s);
    place(s.board, far, k);
    assert.ok(swap(s.board, far, far + 1));
    assert.equal(s.board.left, left - 2);
    rest(s);
    const m = moves(s.board).swaps[0];
    assert.ok(m && swap(s.board, ...m));
    assert.equal(s.board.left, left - 3);
  }
  // 안 맞아 돌아오는 밀기는 언제나처럼 안 센다
  const s = createStage(2, 31, false, ['tiger']);
  const back = Array.from({ length: N - W }, (_, c) => c).find((c) => !s.board.cells[c]?.item && !s.board.cells[c + W]?.item && !moves(s.board).swaps.some(([x, y]) => x === c && y === c + W));
  assert.ok(back !== undefined && swap(s.board, back, back + W));
  assert.equal(s.board.left, STAGES[1]?.moves);
});

test('구미호가 용으로 바꾼 동물이나 백호가 데려간 자리는 아이템이 아니다', () => {
  for (const mate of /** @type {Special[]} */ (['tiger', 'dragon', 'phoenix'])) {
    const s = createStage(2, 31, false, ['fox']);
    const a = seat(s, 'fox');
    const b = xOf(a) < W - 1 ? a + 1 : a - 1;
    place(s.board, b, mate);
    swap(s.board, a, b);
    for (let i = 0; !s.board.still && i < 5000; i++) {
      step(s);
      assert.ok(s.board.cells.filter((p) => p?.item).length <= 1);
    }
    assert.ok(!s.board.cells.some((p) => p?.item));
  }
});

test('횟수가 0이면 아이템이 남아 있어도 끝난다. 1이 남았으면 아이템부터 쓰고도 한 번 더 둔다', () => {
  const s = createStage(20, 9, false, ['dragon', 'phoenix']);
  s.board.left = 1;
  assert.ok(tap(s.board, seat(s, 'dragon')));
  rest(s);
  assert.deepEqual([s.over, s.board.left], [null, 1]);
  const m = moves(s.board).swaps.find((o) => !o.some((c) => s.board.cells[c]?.item));
  assert.ok(m && swap(s.board, ...m));
  assert.equal(s.board.left, 0);
  assert.ok(!tap(s.board, seat(s, 'phoenix')), '횟수가 없으면 아이템도 못 부른다');
  rest(s);
  assert.equal(s.over, 'lost');
  assert.equal(s.board.cells[seat(s, 'phoenix')]?.k, 'phoenix', '남은 채로 끝난다');
  assert.ok(!tap(s.board, seat(s, 'phoenix')));
});

test('아이템을 쓴 모든 단계도 끝까지 둘 수 있고, 쓴 쪽이 더 많이 깬다', () => {
  const won = [0, 0];
  for (let no = 6; no <= STAGES.length; no++) {
    for (let n = 1; n <= 12; n++) {
      for (const [i, items] of /** @type {Special[][]} */ ([[], ['dragon', 'phoenix', 'fox']]).entries()) {
        const s = createStage(no, n * 53, n % 2 === 0, items);
        const h = { rng: n * 5 };
        for (let t = 0; !s.over; t++) {
          assert.ok(t < 60000, `${no}단계 씨앗 ${n * 53}: 안 끝난다`);
          if (s.board.still) {
            const m = think(s, WHO.느긋, h);
            assert.ok(m && act(s.board, m), '고른 것은 언제나 둘 수 있다');
          }
          step(s);
        }
        if (s.over === 'won') won[i]++;
      }
    }
  }
  console.log(`  사람 흉내 ${(STAGES.length - 5) * 12}판씩: 아이템 없이 ${won[0]}판, 셋을 쓰고 ${won[1]}판을 깼다`);
  assert.ok((won[1] ?? 0) > (won[0] ?? 0) + 20, String(won));
});
