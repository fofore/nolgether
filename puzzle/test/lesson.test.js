// 튜토리얼: 여섯 과를 시킨 대로 하면 뜻한 일이 일어나고 끝까지 간다. 시킨 것 말고는 아무것도 안 되고, 언제 해도 똑같다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LESSONS } from '../src/lessons.js';
import { ANIMALS, H, N, W, at, far2, isSpecial, xOf, yOf } from '../src/sim/kinds.js';
import { createBoard, swap, tagsOf, tap } from '../src/sim/board.js';
import { findGroups } from '../src/sim/match.js';
import { createLesson, stepLesson } from '../src/sim/lesson.js';
import { createStage } from '../src/sim/stage.js';
import { createDuel } from '../src/sim/duel.js';

/** @typedef {import('../src/sim/lesson.js').Lesson} Lesson */
const ALL = LESSONS.map((_, n) => n);
/** 과마다 나오는 신비한 동물 */
const MAKES = [null, 'tiger', 'dragon', 'phoenix', 'fox', null];

/** 시킨 것을 한다. back이면 거꾸로 민다 @param {Lesson} l */
function obey(l, back = false) {
  const w = l.want;
  assert.ok(w);
  return w.b < 0 ? tap(l.board, w.a) : back ? swap(l.board, w.b, w.a) : swap(l.board, w.a, w.b);
}
/**
 * 끝까지. 동작마다 일어난 일을 따로 모은다
 * @param {number} n @param {{ drop?: boolean, back?: boolean, each?: (l: Lesson) => void }} [o]
 */
function play(n, { drop = false, back = false, each } = {}) {
  const l = createLesson(n, drop);
  /** @type {any[][]} */
  const logs = [];
  const says = [];
  let ticks = 0;
  while (!l.over) {
    assert.ok(++ticks < 2000, `${n + 1}과가 안 끝난다`);
    each?.(l);
    if (l.want) {
      says.push(l.say);
      assert.equal(l.part, logs.length);
      logs.push([]);
      assert.ok(obey(l, back), `${n + 1}과 ${l.part}`);
    }
    const ev = stepLesson(l);
    if (logs.length) logs[logs.length - 1]?.push(...ev);
    if (!l.board.still) {
      assert.equal(l.want, null, '움직이는 동안에는 시키지 않는다');
      if (logs.length) says.at(-1) !== l.say && says.push(l.say);
    }
  }
  return { l, logs, says, ticks };
}
/** @param {any[] | undefined} log @param {string} e */
const of = (log, e) => (log ?? []).filter((x) => x.e === e);

test('여섯 과의 글: 판의 크기, 글자, 말의 길이', () => {
  assert.equal(LESSONS.length, 6);
  for (const p of LESSONS) {
    assert.ok(p.map.length === H && p.map.every((r) => /^[fpcroDX]{7}$/.test(r)));
    assert.ok(p.acts.length === 1 || p.acts.length === 2);
    for (const a of p.acts) for (const t of [a.say, a.then]) assert.ok(t.length > 0 && t.length <= 16 && !t.includes('\n'), t);
  }
  assert.throws(() => createLesson(-1));
  assert.throws(() => createLesson(6));
});

test('처음 판: 적어 둔 그대로이고, 맞은 곳이 없고, 바로 할 것을 시킨다', () => {
  for (const n of ALL) {
    const l = createLesson(n);
    assert.ok(l.board.still && l.want && !l.over && l.n === n && l.part === 0);
    assert.equal(l.say, LESSONS[n]?.acts[0]?.say);
    assert.equal(findGroups(tagsOf(l.board)).length, 0);
    assert.equal(l.board.left, -1);
    // 떨어져 들어와도 같은 판, 들어오는 동안에는 아무것도 못 한다
    const d = createLesson(n, true);
    assert.ok(!d.board.still && d.want === null && d.say === l.say);
    for (let i = 0; !d.want; i++) {
      assert.ok(i < 200 && !swap(d.board, 0, 1));
      stepLesson(d);
    }
    assert.deepEqual([d.want, d.board.only, tagsOf(d.board), d.board.rng], [l.want, l.board.only, tagsOf(l.board), l.board.rng]);
  }
});

test('시킨 대로 하면 뜻한 신비한 동물이 뜻한 칸에 나오고, 끝까지 간다', () => {
  for (const n of ALL) {
    for (const drop of [false, true]) {
      for (const back of [false, true]) {
        const { l, logs } = play(n, { drop, back });
        const plan = LESSONS[n];
        assert.equal(logs.length, plan?.acts.length);
        assert.ok(l.over && l.board.still && l.want === null);
        assert.equal(l.board.cells.filter(Boolean).length, N);
        const k = MAKES[n];
        assert.deepEqual(logs.flatMap((g) => of(g, 'born')).map((e) => e.k), k ? [k] : [], `${n + 1}과`);
        if (k) {
          assert.equal(of(logs[0], 'match')[0]?.makes, k);
          const [one] = of(logs[1], 'fire');
          assert.equal(one?.k, k);
          assert.equal(one?.id, of(logs[0], 'born')[0]?.id, '방금 나온 그 동물');
        }
        assert.equal(logs.flatMap((g) => of(g, 'shuffle')).length, 0);
      }
    }
  }
});

test('저절로 이어 맞는 것이 거의 없다', () => {
  for (const n of ALL) {
    const { logs, ticks } = play(n, { drop: true });
    const count = logs.map((g) => of(g, 'match').length);
    // 백호가 뛰어간 곳에서만 하나가 맞는다: 쓸모 있는 곳이라는 뜻이다
    assert.deepEqual(count, [[1], [1, 1], [1, 0], [1, 0], [1, 0], [0]][n], `${n + 1}과`);
    assert.equal(logs.flatMap((g) => of(g, 'fire')).length, n === 0 ? 0 : 1, '신비한 동물은 하나만 (둘을 합치면 그 한 번만)');
    assert.ok(ticks < 60 * 7, `${n + 1}과 ${ticks}박`);
    // 거꾸로 밀어도 조용하다
    const back = play(n, { back: true }).logs.map((g) => of(g, 'match').length);
    assert.ok(back.every((m, i) => m <= (count[i] ?? 0) + (n === 5 ? 2 : 0)), `${n + 1}과 거꾸로 ${back}`);
  }
  const all = ALL.reduce((s, n) => s + play(n, { drop: true }).ticks, 0) / 60;
  console.log(`  손을 바로 대면 여섯 과가 ${all.toFixed(0)}초`);
  assert.ok(all < 40, '생각하는 시간을 더해도 1분쯤');
});

test('효과가 데려간 칸이 가르치려는 것과 같다', () => {
  const [, tiger, dragon, phoenix, fox, pair] = ALL.map((n) => play(n).logs.at(-1) ?? []);
  const cells = (/** @type {any[] | undefined} */ log) => of(log, 'hit').map((e) => e.at).sort((x, y) => x - y);
  const every = (/** @type {(c: number) => boolean} */ f) => Array.from({ length: N }, (_, c) => c).filter(f);

  // 백호: 떨어진 한 칸으로 뛰어, 치운 자리에서 새로 셋이 맞는다
  const leap = of(tiger, 'fire')[0];
  assert.equal(leap.to.length, 1);
  assert.deepEqual(cells(tiger), [leap.to[0].at]);
  assert.ok(far2(leap.at, leap.to[0].at) >= 5, '뛰는 것이 보일 만큼 멀다');

  const d = of(dragon, 'fire')[0];
  assert.deepEqual(cells(dragon), every((c) => yOf(c) === yOf(d.at) && c !== d.at));
  assert.equal(cells(dragon).length, W - 1);

  const x = of(phoenix, 'fire')[0];
  assert.deepEqual(cells(phoenix), every((c) => far2(c, x.at) <= 5 && c !== x.at));
  assert.equal(cells(phoenix).length, 20, '판의 끝에 잘리지 않는다');

  const f = of(fox, 'fire')[0];
  assert.equal(f.animal, 'rabbit');
  assert.ok(of(fox, 'hit').every((e) => e.k === 'rabbit'));
  assert.ok(cells(fox).length >= 10, '그 동물이 여럿이라 눈에 보인다');

  const both = of(pair, 'fire')[0];
  assert.deepEqual(both.pair, ['dragon', 'phoenix']);
  const three = every((c) => Math.abs(xOf(c) - xOf(both.at)) <= 1 || Math.abs(yOf(c) - yOf(both.at)) <= 1);
  assert.deepEqual(cells(pair), three.filter((c) => c !== both.at && c !== LESSONS[5]?.acts[0]?.a));
});

test('5과: 구미호의 옆은 말한 그 토끼이고, 바꾼 뒤 판에 처음부터 있던 토끼는 남지 않는다', () => {
  /** @type {number[]} */
  let rabbits = [];
  const { l } = play(4, {
    each: (z) => {
      if (z.part !== 1 || !z.want) return;
      assert.equal(z.board.cells[z.want.a]?.k, 'fox');
      assert.equal(z.board.cells[z.want.b]?.k, 'rabbit');
      rabbits = z.board.cells.flatMap((p) => (p?.k === 'rabbit' ? [p.id] : []));
    },
  });
  assert.ok(rabbits.length >= 10);
  assert.ok(l.board.cells.every((p) => !p || !rabbits.includes(p.id)));
});

test('다른 곳은 안 움직인다: 바꿀 차례에는 그 둘만, 누를 차례에는 그 하나만', () => {
  for (const n of ALL) {
    play(n, {
      each: (l) => {
        const b = l.board;
        const before = JSON.stringify(b);
        const w = l.want;
        for (let c = 0; c < N; c++) {
          if (!w || w.b >= 0 || c !== w.a) assert.equal(tap(b, c), false, `${n + 1}과 누르기 ${c}`);
          for (const q of [c + 1, c + W, c - 1, c - W]) {
            if (w && w.b >= 0 && [w.a, w.b].includes(c) && [w.a, w.b].includes(q)) continue;
            assert.equal(swap(b, c, q), false, `${n + 1}과 ${c}-${q}`);
          }
        }
        assert.equal(JSON.stringify(b), before);
      },
    });
    // 끝난 뒤에도
    const { l } = play(n);
    for (let c = 0; c < N; c++) assert.ok(!tap(l.board, c) && !swap(l.board, c, c + 1) && !swap(l.board, c, c + W));
    assert.deepEqual(stepLesson(l), []);
    assert.ok(l.over);
  }
});

test('할 말: 할 일 → 일어나는 일 → 다음 할 일. 가만히 두면 기다린다', () => {
  for (const n of ALL) {
    const { says } = play(n);
    assert.deepEqual(says, LESSONS[n]?.acts.flatMap((a) => [a.say, a.then]));
    const l = createLesson(n);
    const was = JSON.stringify([l.want, l.say, l.part, tagsOf(l.board)]);
    for (let i = 0; i < 3000; i++) assert.deepEqual(stepLesson(l), []);
    assert.equal(JSON.stringify([l.want, l.say, l.part, tagsOf(l.board)]), was);
  }
});

test('언제 해도 똑같고, 글자로 옮겨 적었다가 이어도 같다', () => {
  for (const n of ALL) {
    for (const drop of [false, true]) {
      const [a, b] = [play(n, { drop }), play(n, { drop })];
      assert.equal(JSON.stringify(a), JSON.stringify(b));
      let l = createLesson(n, drop);
      for (let i = 1; !l.over; i++) {
        if (l.want) obey(l);
        stepLesson(l);
        if (i % 11 === 0) l = JSON.parse(JSON.stringify(l));
      }
      assert.equal(JSON.stringify(l), JSON.stringify(a.l));
    }
    // 늦게 하든 바로 하든 같은 판
    const slow = createLesson(n);
    while (!slow.over) {
      if (slow.want) {
        for (let i = 0; i < 77; i++) stepLesson(slow);
        obey(slow);
      }
      stepLesson(slow);
    }
    assert.deepEqual(slow.board.cells.map((p) => [p?.id, p?.k]), play(n).l.board.cells.map((p) => [p?.id, p?.k]));
  }
});

test('단계 깨기, 대결, 끝없이에는 막는 칸이 없다', () => {
  assert.equal(createBoard(3).only, null);
  assert.equal(createStage(7, 3).board.only, null);
  const d = createDuel(3, 'easy');
  assert.deepEqual([d.me.only, d.foe.only], [null, null]);
  // 한 칸만 남아도, 신비한 동물이 판에 있어도 남의 칸은 못 만진다
  const b = createLesson(5).board;
  const dragon = b.cells.findIndex((p) => p && isSpecial(p.k));
  assert.ok(!tap(b, dragon), '합칠 차례에 눌러 버리지 못한다');
  assert.ok(ANIMALS.every((a) => b.cells.some((p) => p?.k === a)));
  assert.equal(b.cells[at(3, 4)]?.k, 'phoenix');
});
