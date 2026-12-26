// 도움말의 그림이 규칙과 같은가: 그려 둔 모양을 이으면 그 동물이 나오고, 빛나는 칸이 진짜로 데려가는 칸이다. 튜토리얼의 화면이 끝까지 가고, 본 것을 기억한다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOUR } from '../src/numbers.js';
import { N, SPECIALS, W, at } from '../src/sim/kinds.js';
import { swap, tagsOf, tap, tick } from '../src/sim/board.js';
import { findGroups } from '../src/sim/match.js';
import { DEEDS, PAIRS, SHAPES, ready, scene, taken } from '../src/help/deeds.ts';
import { Tour } from '../src/climb/tour.ts';
import { Hands } from '../src/hands.ts';
import { layoutClimb, layoutTour } from '../src/layout.ts';

/** @typedef {import('../src/sim/board.js').Board} Board */
/** @type {Map<string, string>} */
const store = new Map();
Object.assign(globalThis, { localStorage: { getItem: (/** @type {string} */ k) => store.get(k) ?? null, setItem: (/** @type {string} */ k, /** @type {string} */ v) => void store.set(k, v) } });
/** 새 창에서 연 것처럼 @param {string} was */
async function saved(was) {
  store.clear();
  if (was) store.set('puzzle.stages', was);
  const url = `../src/climb/saved.ts?${encodeURIComponent(was)}${Math.random()}`;
  return /** @type {typeof import('../src/climb/saved.ts')} */ (await import(url));
}

test('그려 둔 모양을 이으면 그 동물이 나온다', () => {
  assert.deepEqual(DEEDS.map((d) => d.k).sort(), [...SPECIALS].sort());
  for (const [k, list] of Object.entries(SHAPES))
    for (const s of list) {
      const tags = Array.from({ length: N }, () => /** @type {any} */ (null));
      for (const [x, y] of s) tags[at(1 + x, 2 + y)] = 'chick';
      const groups = findGroups(tags);
      assert.equal(groups.length, 1, k);
      assert.equal(groups[0]?.makes ?? 'three', k);
      assert.equal(groups[0]?.cells.length, s.length);
    }
});

test('작은 판에서 빛나는 칸이 데려가는 칸이다', () => {
  /** @type {[import('../src/sim/kinds.js').Special, import('../src/sim/kinds.js').Special | undefined, number][]} */
  const all = [['tiger', undefined, 1], ['dragon', undefined, W], ['phoenix', undefined, 21], ['dragon', 'dragon', W + 7], ['tiger', 'tiger', 4], ['fox', 'fox', N]];
  for (const [a, b, n] of all) assert.equal(scene(a, b).lit.size, n, `${a} ${b}`);
  for (const { a, b } of [...DEEDS.map((d) => ({ a: d.k, b: [undefined] })), ...PAIRS])
    for (const other of b) {
      const s = scene(a, other);
      assert.ok(s.lit.size > 0, `${a} ${other}`);
      // 끝까지 해 보면 그 칸에 있던 동물이 정말로 떠나거나 변신한다
      const { board, go } = ready(a, other);
      go();
      /** @type {Set<number>} */
      let lit = new Set();
      const got = new Set([at(3, 4), at(2, 4)]);
      for (let i = 0; i < 1500 && !board.still; i++)
        for (const e of tick(board)) {
          if (e.e === 'fire' && !lit.size) lit = new Set(taken(e));
          if (e.e === 'hit' || e.e === 'turn') got.add(e.at);
        }
      assert.ok(board.still);
      assert.deepEqual([...lit].sort(), [...s.lit].sort());
      const missed = [...lit].filter((c) => !got.has(c));
      assert.deepEqual(missed, [], `${a} ${other}: ${missed}`);
    }
});

/** 한 장면씩 끝까지 @param {(t: Tour, hands: Hands) => void} each */
function ride(each) {
  const t = new Tour();
  const hands = new Hands();
  let n = 0;
  while (!t.over) {
    assert.ok(++n < 60 * 90, `${t.no}과에서 멈췄다: ${t.say}`);
    each(t, hands);
    hands.tick(t.board, 1 / 60);
    t.beat();
    if (t.update(1 / 60)) hands.reset();
  }
  return n / 60;
}

test('튜토리얼: 진짜 손놀림으로 끝까지, 말마다 읽을 틈이 있다', () => {
  for (const back of [false, true]) {
    /** @type {{ say: string, done: boolean, n: number }[]} */
    const says = [];
    let asked = 0;
    const seconds = ride((t, hands) => {
      const last = says.at(-1);
      if (last?.say === t.say) last.n++;
      else says.push({ say: t.say, done: t.done, n: 1 });
      const w = t.want;
      if (!w) return void (asked = 0);
      // 가리킨 곳의 모양에는 시킨 칸이 들어 있다
      const s = t.shape();
      assert.equal(!!s, w.b >= 0 && t.no < 6);
      if (s) assert.ok(s.cells.includes(w.a) || s.cells.includes(w.b));
      if (++asked !== 20) return;
      // 손가락으로: 시킨 것과 거꾸로
      const [a, b] = back && w.b >= 0 ? [w.b, w.a] : [w.a, w.b];
      const id = t.board.cells[a]?.id ?? 0;
      const [x, y] = [a % W, Math.floor(a / W)];
      hands.down(1, id, x, y);
      if (b >= 0) hands.move(1, b % W, Math.floor(b / W));
      hands.up(t.board, 1);
    });
    assert.ok(seconds < 60, `${seconds}초`);
    for (const s of says) if (s.done) assert.ok(s.n / 60 >= TOUR.read - 0.05, `${s.say}: ${s.n / 60}초`);
    assert.equal(new Set(says.map((s) => s.say)).size, says.length);
  }
});

test('튜토리얼: 시킨 일이 아니면 흔들리기만, 톡-톡으로도 된다', () => {
  let bars = 0;
  let asked = 0;
  ride((t, hands) => {
    hands.onBar = () => bars++;
    const w = t.want;
    if (!w) return void (asked = 0);
    asked++;
    /** @param {number} c */
    const touch = (c) => {
      hands.down(1, t.board.cells[c]?.id ?? 0, c % W, Math.floor(c / W));
      hands.up(t.board, 1);
    };
    if (asked === 5) {
      const was = bars;
      const away = w.a === 0 || w.b === 0 ? N - 1 : 0;
      touch(away);
      assert.equal(bars, was + 1);
      // 딴 곳을 밀고, 시킨 동물을 딴 쪽으로 민다
      hands.down(2, t.board.cells[away]?.id ?? 0, away % W, Math.floor(away / W));
      hands.move(2, (away % W) + (away ? -1 : 1), Math.floor(away / W));
      hands.up(t.board, 2);
      const d = w.b === w.a + W ? -1 : 1;
      hands.down(3, t.board.cells[w.a]?.id ?? 0, w.a % W, Math.floor(w.a / W));
      hands.move(3, w.a % W, Math.floor(w.a / W) + d);
      hands.up(t.board, 3);
      hands.tick(t.board, 1 / 60);
      assert.equal(bars, was + 3);
      assert.ok(t.board.still, '판은 그대로다');
      assert.equal(hands.held, null);
    }
    if (asked === 12) touch(w.a);
    if (asked === 18 && w.b >= 0) touch(w.b);
  });
  assert.equal(bars, 30);
});

test('튜토리얼을 본 것과 깬 단계를 함께 기억한다', async () => {
  let s = await saved('');
  assert.deepEqual([s.done(), s.taught()], [0, false]);
  s.teach();
  assert.deepEqual([s.done(), s.taught(), JSON.parse(store.get('puzzle.stages') ?? '')], [0, true, { done: 0, taught: true }]);
  s.finish(3);
  assert.deepEqual(JSON.parse(store.get('puzzle.stages') ?? ''), { done: 3, taught: true });
  s = await saved('{"done":0,"taught":true}');
  assert.deepEqual([s.done(), s.taught()], [0, true]);
  // 튜토리얼이 없던 때의 값
  s = await saved('{"done":4}');
  assert.deepEqual([s.done(), s.taught()], [4, true]);
  s = await saved('{"done":0}');
  assert.deepEqual([s.done(), s.taught()], [0, false]);
  for (const bad of ['', 'null', '[]', '{"done":-3,"taught":"x"}', '{']) {
    s = await saved(bad);
    assert.deepEqual([s.done(), s.taught()], [0, false], bad);
  }
});

test('튜토리얼의 글은 어느 크기에서도 판과 겹치지 않고, 전화를 세로로 들면 판이 단계 깨기와 같은 자리다', () => {
  // 화면에서 잰 판의 테두리 (stage.ts)
  const s = { left: -0.1309, right: 0.1309, top: -0.1252, bottom: 0.1378, back: -0.1491, side: -0.1657 };
  const safe = { top: 0, bottom: 0, left: 0, right: 0 };
  for (const [w, h] of [[320, 568], [360, 640], [375, 667], [375, 812], [430, 932], [560, 760], [667, 375], [768, 1024], [812, 375], [932, 430], [1280, 800], [1920, 1080]]) {
    const at = layoutTour(w, h, safe, s);
    const tour = at.tour;
    assert.ok(tour);
    const { say, form } = tour;
    const [left, up, down] = [at.cx + s.left * at.f, at.cy + s.top * at.f, at.cy + s.bottom * at.f];
    const size = `${w}x${h} ${form}`;
    assert.ok(left >= 0 && down <= h, size);
    assert.ok(say.x >= 0 && say.x + say.w <= w && say.y + say.h <= h, size);
    if (form === 'side') assert.ok(say.y >= down && tour.x + tour.w <= left && tour.w >= 120, size);
    else assert.ok(tour.y >= 58 && say.y + say.h <= up, size);
    if (form === 'rows') assert.ok(say.y >= tour.y + 44, size);
    if (w <= 430) {
      const climb = layoutClimb(w, h, safe, s);
      assert.deepEqual([at.f, at.cx, at.cy], [climb.f, climb.cx, climb.cy], size);
    }
  }
});
