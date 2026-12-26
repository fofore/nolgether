// 도움말의 그림이 규칙과 같은가: 그려 둔 모양을 이으면 그 동물이 나오고, 빛나는 칸이 진짜로 데려가는 칸이다. 튜토리얼의 화면이 끝까지 가고, 본 것을 기억한다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOUR } from '../src/numbers.js';
import { N, SPECIALS, W, at } from '../src/sim/kinds.js';
import { swap, tagsOf, tap, tick } from '../src/sim/board.js';
import { findGroups } from '../src/sim/match.js';
import { DEEDS, PAIRS, SHAPES, ready, scene, taken } from '../src/help/deeds.ts';
import { LAST } from '../src/climb/climb.ts';
import { Pack, Prize } from '../src/climb/pack.ts';
import * as here from '../src/climb/saved.ts';
import { Tour } from '../src/climb/tour.ts';
import { oddsOf } from '../src/gifts.js';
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
  const none = { tiger: 0, dragon: 0, phoenix: 0, fox: 0 };
  assert.deepEqual([s.done(), s.taught(), JSON.parse(store.get('puzzle.stages') ?? '')], [0, true, { done: 0, taught: true, items: none, gifted: 0, gift: null }]);
  s.finish(3);
  assert.deepEqual(JSON.parse(store.get('puzzle.stages') ?? ''), { done: 3, taught: true, items: none, gifted: 3, gift: null });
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

const sum = (/** @type {Readonly<Record<string, number>>} */ v) => Object.values(v).reduce((a, n) => a + n, 0);
const written = () => JSON.parse(store.get('puzzle.stages') ?? 'null');

test('아이템 상자: 6단계부터 처음 깬 단계에서만, 깬 순간 적히고, 연 상자의 것이 하나 는다', async () => {
  let s = await saved('{"done":4,"taught":true}');
  s.finish(5);
  assert.deepEqual([s.gift(), sum(s.items())], [null, 0], '5단계까지는 없다');
  for (let no = 6; no <= LAST; no++) {
    s.finish(no);
    const g = s.gift();
    assert.ok(g);
    assert.deepEqual([g.no, g.in.length], [no, 3]);
    const odds = oddsOf(no);
    for (const k of g.in) assert.ok(odds && odds[k] > 0, `${no}단계에서는 ${k}이 안 나온다`);
    assert.deepEqual(written().gift, g, '깬 순간 적힌다');
    // 장면마다 불러도, 앞의 단계를 다시 깨도 상자는 그대로다
    s.finish(no);
    s.finish(no - 1);
    assert.deepEqual(s.gift(), g);
    const [i, was] = [no % 3, { ...s.items() }];
    const k = s.open(i);
    assert.equal(k, g.in[i], '고른 상자 안의 것이다');
    assert.ok(k);
    assert.deepEqual(s.items(), { ...was, [k]: was[k] + 1 });
    assert.deepEqual([s.gift(), s.open(0), written().gift, written().items], [null, null, null, { ...s.items() }], '하나만 연다');
  }
  assert.equal(sum(s.items()), LAST - 5);
  s.finish(LAST);
  assert.equal(s.gift(), null, '다시 깨면 없다');
});

test('아이템 상자: 안 고르고 닫아도 다시 오면 그대로 있고, 안 고르고 넘어가면 첫째 상자의 것을 받는다', async () => {
  let s = await saved('{"done":5,"taught":true,"gifted":5}');
  s.finish(6);
  const g = s.gift();
  assert.ok(g);
  s = await saved(store.get('puzzle.stages') ?? '');
  assert.deepEqual([s.gift(), s.done(), sum(s.items())], [g, 6, 0]);
  s.finish(7);
  assert.deepEqual([s.gift()?.no, sum(s.items()), s.items()[g.in[0] ?? 'fox']], [7, 1, 1], '못 연 것이 남은 채 다음을 깨도 안 잃는다');
  // 화면의 쪽지: 고르기 전에 넘어간다
  store.set('puzzle.stages', '{"done":9,"taught":true,"gifted":9,"items":{"tiger":0},"gift":{"no":9,"in":["dragon","tiger","tiger"]}}');
  const p = new Prize();
  p.show(here.gift());
  assert.deepEqual([p.say, p.picked], ['아이템 상자를 골라요', -1]);
  p.leave();
  assert.deepEqual([here.items().dragon, sum(here.items()), here.gift(), p.gift], [1, 1, null, null]);
  p.leave();
  assert.equal(sum(here.items()), 1);
  // 하나를 고르면 나머지는 못 연다
  store.set('puzzle.stages', '{"done":9,"taught":true,"gifted":9,"gift":{"no":9,"in":["dragon","tiger","phoenix"]}}');
  p.show(here.gift());
  assert.deepEqual([p.pick(2), p.pick(1), p.picked, p.say, here.items().phoenix, sum(here.items())], ['phoenix', null, 2, '불사조를 얻었어요!', 1, 1]);
  p.leave();
  assert.equal(sum(here.items()), 1);
});

test('아이템이 생기기 전에 깬 사람은 6단계부터의 몫을 한 번만 받는다', async () => {
  for (const [done, share] of [[0, 0], [5, 0], [6, 1], [12, 7], [30, 25]]) {
    let s = await saved(`{"done":${done},"taught":true}`);
    assert.equal(s.done(), done);
    assert.equal(sum(s.items()), share, `${done}단계`);
    assert.equal(sum(s.caught() ?? {}), share, '알려 줄 것');
    if (!share) continue;
    assert.deepEqual([written().gifted, sum(written().items)], [done, share], '받자마자 적힌다');
    s.told();
    assert.equal(s.caught(), null);
    s = await saved(store.get('puzzle.stages') ?? '');
    assert.deepEqual([sum(s.items()), s.caught(), s.gift()], [share, null, null], '두 번 받지 않는다');
  }
});

test('아이템의 이상한 값은 버리고, 저장이 막혀도 창을 닫을 때까지는 기억한다', async () => {
  for (const [items, gift] of [['"x"', '7'], ['[1,2]', '{"no":0,"in":["tiger","tiger","tiger"]}'], ['{"tiger":-1,"dragon":2.5,"phoenix":"3","fox":1000,"cat":4}', '{"no":7,"in":["tiger","cat","fox"]}'], ['null', '{"no":7,"in":["tiger"]}']]) {
    const s = await saved(`{"done":8,"taught":true,"gifted":8,"items":${items},"gift":${gift}}`);
    assert.deepEqual([s.done(), s.items(), s.gift()], [8, { tiger: 0, dragon: 0, phoenix: 0, fox: 0 }, null], `${items} ${gift}`);
  }
  const s = await saved('');
  const { setItem } = localStorage;
  localStorage.setItem = () => {
    throw new Error('막힘');
  };
  try {
    s.finish(6);
    const k = s.open(1);
    assert.ok(k);
    assert.deepEqual([s.done(), s.items()[k], sum(s.items()), s.spend([k]), sum(s.items())], [6, 1, 1, [k], 0]);
  } finally {
    localStorage.setItem = setItem;
  }
});

test('아이템 고르기: 종류마다 하나, 많아야 셋, 쓰는 순간 줄고 적힌다', () => {
  store.set('puzzle.stages', '{"done":20,"taught":true,"gifted":20,"items":{"tiger":3,"dragon":1,"phoenix":2,"fox":1}}');
  const p = new Pack();
  const look = () => p.chips.map((c) => `${c.k}${c.n}${c.on ? '+' : ''}${c.off ? '-' : ''}`).join(' ');
  assert.equal(look(), 'tiger3 dragon1 phoenix2 fox1', '처음에는 아무것도 안 골라져 있다');
  assert.ok(p.toggle('tiger') && p.toggle('fox') && p.toggle('phoenix'));
  assert.equal(look(), 'tiger3+ dragon1- phoenix2+ fox1+');
  assert.equal(p.toggle('dragon'), false);
  assert.ok(p.toggle('fox'));
  assert.equal(look(), 'tiger3+ dragon1 phoenix2+ fox1');
  assert.equal(sum(written().items), 7, '고르기만 해서는 안 준다');
  assert.ok(p.toggle('dragon'));
  assert.deepEqual(new Set(p.use()), new Set(['tiger', 'phoenix', 'dragon']));
  assert.deepEqual(written().items, { tiger: 2, dragon: 0, phoenix: 1, fox: 1 });
  assert.equal(look(), 'tiger2 phoenix1 fox1', '다 쓴 것은 안 보인다');
  assert.deepEqual(p.use(), []);
  assert.equal(p.toggle('dragon'), false);
  // 딴 창에서 써 버렸다: 없는 것은 못 쓴다
  assert.ok(p.toggle('fox'));
  store.set('puzzle.stages', '{"done":20,"taught":true,"gifted":20,"items":{"tiger":1}}');
  assert.deepEqual([p.use(), p.any], [[], true]);
  store.set('puzzle.stages', '{"done":20,"taught":true,"gifted":20}');
  assert.deepEqual([p.any, p.chips], [false, []]);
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
