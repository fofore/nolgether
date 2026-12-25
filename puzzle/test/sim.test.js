// 규칙의 시험: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PACE, UNIT } from '../src/numbers.js';
import { ANIMALS, H, N, SPECIALS, W, at, canMove, createBoard, far2, findGroups, findSwaps, isSpecial, moves, pick, place, swap, tagsOf, tap, tick, usual, xOf, yOf } from '../src/sim/index.js';

/** 맞은 곳도 바꿀 곳도 없는 바탕 */
const plain = (c) => ANIMALS[(xOf(c) + 2 * yOf(c)) % 5];
/** 토끼와 개구리가 없고 맞은 곳도 없는 바탕 */
const few = (c) => ['penguin', 'chick', 'owl'][(xOf(c) + yOf(c)) % 3];
const LETTER = { f: 'frog', p: 'penguin', c: 'chick', r: 'rabbit', o: 'owl', T: 'tiger', D: 'dragon', V: 'dragon', X: 'phoenix', F: 'fox' };

/** 바탕 위에 글자로 적은 것을 놓은 판. '.'은 바탕 그대로, D = 가로 용, V = 세로 용 */
function put(rows, base = plain, seed = 7) {
  const b = createBoard(seed);
  for (let c = 0; c < N; c++) {
    const k = rows[yOf(c)]?.[xOf(c)] ?? '.';
    if (k === '.') place(b, c, base(c));
    else place(b, c, LETTER[k], k === 'V' ? 'v' : 'h');
  }
  return b;
}

/** 다 멈출 때까지. 일어난 일을 모두 [몇 박째, 일]로 돌려준다 */
function run(b, most = 4000) {
  const log = [];
  for (let i = 0; !b.still; i++) {
    assert.ok(i < most, '멈추지 않는 판');
    for (const e of tick(b)) log.push({ ...e, tick: b.tick });
  }
  return log;
}
const first = (log, e) => log.find((x) => x.e === e);
/** 이 일이 끝날 때까지 맞은 칸 (첫 발동에서 나온 것만: ch가 1) */
const struck = (log) => new Set(log.filter((e) => e.e === 'hit' && e.ch === 1).map((e) => e.at));

test('새 판에는 맞은 곳이 없고 바꿀 곳이 있다', () => {
  for (let s = 0; s < 3000; s++) {
    const b = createBoard(s);
    assert.equal(findGroups(tagsOf(b)).length, 0);
    assert.ok(findSwaps(tagsOf(b)).length > 0);
    assert.ok(b.still);
  }
});

test('떨어져 들어오는 새 판도 같은 판이 된다', () => {
  const b = createBoard(3, true);
  assert.ok(!b.still && !swap(b, 0, 1));
  const log = run(b, 200);
  assert.equal(log.filter((e) => e.e === 'land').length, N);
  assert.deepEqual(tagsOf(b), tagsOf(createBoard(3)));
});

test('맞지 않게 바꾸면 돌아온다', () => {
  const b = createBoard(5);
  const before = tagsOf(b);
  const bad = [];
  for (let c = 0; c < N; c++) if (xOf(c) < W - 1 && !moves(b).swaps.some(([x]) => x === c)) bad.push(c);
  const [c, d] = [bad[0], bad.find((q) => yOf(q) > yOf(bad[0]) + 1)];
  assert.ok(swap(b, c, c + 1));
  assert.ok(!swap(b, c, c + 1), '돌아오는 동안에는 못 만진다');
  assert.ok(swap(b, d, d + 1), '다른 곳은 만질 수 있다');
  for (let i = 0; i < PACE.back; i++) tick(b);
  assert.deepEqual(tagsOf(b), before);
});

test('이웃이 아니거나 이상한 칸은 받지 않는다', () => {
  const b = createBoard(1);
  for (const [x, y] of [[0, 2], [6, 7], [0, 8], [-1, 0], [0, -7], [55, 56], [1.5, 2.5], [NaN, 1], ['0', 1], [3, 3]]) assert.ok(!swap(b, x, y), `${x},${y}`);
  assert.ok(!tap(b, 0) && !tap(b, -1) && !tap(b, 99));
  assert.ok(b.still);
});

/** 모양, 만들어지는 것, 옮길 두 칸 */
const SHAPES = {
  '셋이면 그냥 사라진다': [['.......', '.......', 'rr.....', '..r....'], null, [at(2, 3), at(2, 2)]],
  '네모는 백호': [['.......', '.......', 'rr.....', 'r......', '.r.....'], 'tiger', [at(1, 4), at(1, 3)]],
  '가로 넷은 가로 용': [['.......', '.......', 'rr.r...', '..r....'], 'dragon', [at(2, 3), at(2, 2)], 'h'],
  '세로 넷은 세로 용': [['..r....', '..r....', '...r...', '..r....'], 'dragon', [at(3, 2), at(2, 2)], 'v'],
  'ㄴ자는 불사조': [['r......', 'r......', '.rr....', 'r......'], 'phoenix', [at(0, 3), at(0, 2)]],
  'ㅜ자는 불사조': [['.r.....', 'r.r....', '.r.....', '.r.....'], 'phoenix', [at(1, 0), at(1, 1)]],
  '십자는 불사조': [['..r....', '..r....', 'rr.r...', '..r....', '..r....'], 'phoenix', null],
  '가로 다섯은 구미호': [['.......', 'rr.rr..', '..r....'], 'fox', [at(2, 2), at(2, 1)]],
  '세로 다섯은 구미호': [['r......', 'r......', '.r.....', 'r......', 'r......'], 'fox', [at(1, 2), at(0, 2)]],
  '다섯 줄이 ㅜ보다 먼저': [['.......', 'rr.rr..', '..r....', '..r....'], 'fox', null],
  '네 줄에 네모가 붙어도 용': [['.......', '.r.r...', 'rr.....', '..r....'], 'dragon', null],
  '셋에 네모가 붙으면 백호': [['.......', 'rr.....', 'rr.....'], 'tiger', null],
};
for (const [name, [rows, makes, move, dir]] of Object.entries(SHAPES)) {
  test(name, () => {
    if (!move) {
      // 이미 맞아 있는 모양: 무엇이 되는지만 본다
      const t = new Array(N).fill(null);
      const full = { '십자는 불사조': ['..r', '..r', 'rrrrr'.slice(0, 4), '..r'], '다섯 줄이 ㅜ보다 먼저': ['rrrrr', '..r', '..r'], '네 줄에 네모가 붙어도 용': ['.r', 'rrrr'].map((r) => r.replace('.r', 'rr')), '셋에 네모가 붙으면 백호': ['rrr', 'rr'] }[name];
      full.forEach((r, y) => [...r].forEach((k, x) => k === 'r' && (t[at(x, y)] = 'rabbit')));
      const g = findGroups(t);
      assert.equal(g.length, 1);
      assert.equal(g[0].makes, makes);
      assert.equal(g[0].cells.length, t.filter(Boolean).length, '겹친 것까지 모두 한 덩어리');
      return;
    }
    const b = put(rows, few);
    assert.equal(findGroups(tagsOf(b)).length, 0, '시험판이 잘못됨');
    assert.ok(swap(b, ...move));
    const log = run(b);
    const m = log.find((e) => e.e === 'match' && e.animal === 'rabbit');
    assert.equal(m.tick, PACE.swap, '바꾸자마자 터진다');
    assert.equal(m.makes, makes);
    assert.equal(m.ch, 1);
    if (makes) {
      const born = first(log, 'born');
      assert.equal(born.at, move[1], '끌어다 놓은 칸에 앉는다');
      assert.equal(born.k, makes);
      if (dir) assert.equal(born.d, dir);
    }
  });
}

test('저절로 맞으면 줄의 가운데나 꺾이는 곳에 앉는다', () => {
  const seat = (rows) => {
    const t = new Array(N).fill(null);
    rows.forEach((r, y) => [...r].forEach((k, x) => k === 'r' && (t[at(x, y)] = 'rabbit')));
    return findGroups(t)[0].seat;
  };
  assert.equal(seat(['rrrrr']), at(2, 0));
  assert.equal(seat(['rrr', '..r', '..r']), at(2, 0));
  assert.ok([at(1, 0), at(2, 0)].includes(seat(['rrrr'])));
});

test('따로 떨어진 두 덩어리는 따로 센다', () => {
  const t = new Array(N).fill(null);
  for (const c of [0, 1, 2, 4, 5, 6]) t[c] = 'owl';
  for (const c of [14, 15, 16, 17]) t[c] = 'frog';
  assert.deepEqual(findGroups(t).map((g) => [g.animal, g.makes]), [['owl', null], ['owl', null], ['frog', 'dragon']]);
});

test('떨어지고 채워진다: 위의 것이 차례 그대로 내려오고 새것은 맨 위에', () => {
  const b = put(['.......', '.......', 'rr.....', '..r....']);
  const id = (c) => b.cells[c].id;
  swap(b, at(2, 3), at(2, 2));
  const above = [0, 1, 2].map((x) => [id(at(x, 0)), id(at(x, 1))]);
  let drops = 0;
  for (let i = 0; i < PACE.swap + PACE.pop + 1; i++) tick(b);
  for (let x = 0; x < 3; x++) {
    assert.deepEqual([id(at(x, 1)), id(at(x, 2))], above[x]);
    if (b.cells[at(x, 0)].id > 56) drops++;
    assert.ok(b.cells[at(x, 0)].off >= UNIT / 2, '새것은 판 위에서 들어온다');
  }
  assert.equal(drops, 3);
  assert.ok(swap(b, at(5, 5), at(5, 6)), '떨어지는 동안에도 다른 곳은 바꿀 수 있다');
});

test('연쇄: 떨어져서 맞으면 번호가 하나 늘고, 다 닿아야 터진다', () => {
  // 세로 토끼 셋이 사라지면 위의 개구리가 바닥으로 내려와 옆의 둘과 셋이 된다
  const b = put(['.......', '.......', '.......', '.......', '..f....', '...r...', '..r....', 'ffr....'], few);
  assert.ok(swap(b, at(3, 5), at(2, 5)));
  assert.equal(b.still, false);
  // 셋째 토끼는 끌어온 것
  assert.equal(findGroups(tagsOf(b)).filter((g) => g.animal === 'rabbit').length, 1);
  const log = run(b);
  const frogs = log.find((e) => e.e === 'match' && e.animal === 'frog');
  assert.equal(frogs.ch, 2);
  const id = frogs.ids.find((i) => log.some((e) => e.e === 'land' && e.id === i));
  assert.equal(frogs.tick, log.find((e) => e.e === 'land' && e.id === id).tick + PACE.settle);
});

test('연쇄 번호가 이어진다', () => {
  let deep = 0;
  for (let s = 0; s < 200; s++) {
    const b = createBoard(s);
    swap(b, ...moves(b).swaps[0]);
    const list = run(b).filter((e) => e.e === 'match');
    assert.equal(list[0].ch, 1);
    const seen = new Set([0, 1]);
    for (const m of list.slice(1)) {
      assert.ok(seen.has(m.ch - 1), '앞 번호 없이 뛰어넘지 않는다');
      seen.add(m.ch);
    }
    deep = Math.max(deep, ...seen);
  }
  assert.ok(deep >= 4);
});

const C = at(3, 3);
/** c에 특수 동물을 놓고 눌러 터뜨린다 */
function fireAt(k, c = C, d = 'h') {
  const b = put([]);
  place(b, c, k, d);
  assert.ok(tap(b, c));
  return { b, log: run(b) };
}

test('용은 날아가는 줄을 모두 태운다', () => {
  for (const c of [C, at(0, 0), at(6, 7)]) {
    for (const d of ['h', 'v']) {
      const { log } = fireAt('dragon', c, d);
      const want = Array.from({ length: N }, (_, i) => i).filter((i) => i !== c && (d === 'h' ? yOf(i) === yOf(c) : xOf(i) === xOf(c)));
      assert.deepEqual([...struck(log)].sort((a, b) => a - b), want);
    }
  }
});

test('불사조는 둘레를 넓게 태운다', () => {
  const { log } = fireAt('phoenix');
  assert.equal(struck(log).size, 20);
  for (const c of struck(log)) assert.ok(far2(c, C) <= 5);
  assert.equal(struck(fireAt('phoenix', at(0, 0)).log).size, 7);
});

test('백호는 한 칸을 할퀴고, 새로 맞을 곳을 고른다', () => {
  let helped = 0;
  for (let s = 0; s < 60; s++) {
    const b = createBoard(s);
    place(b, C, 'tiger');
    tap(b, C);
    const log = run(b);
    const f = first(log, 'fire');
    assert.equal(f.to.length, 1);
    assert.equal(struck(log).size, 1);
    assert.equal(log.find((e) => e.e === 'hit').id, f.to[0].id, '노린 그 동물을 맞힌다');
    if (log.some((e) => e.e === 'match')) helped++;
  }
  assert.ok(helped >= 55, `${helped}/60`);
});

test('구미호는 함께 바꾼 동물을 모두 데려가고, 누르면 가장 많은 동물을 고른다', () => {
  const b = put([]);
  place(b, C, 'fox');
  const friend = b.cells[C + 1].k;
  const all = b.cells.filter((p) => p.k === friend).map((p) => p.id);
  swap(b, C, C + 1);
  const log = run(b);
  assert.equal(first(log, 'fire').animal, friend);
  assert.deepEqual(new Set(log.filter((e) => e.e === 'hit').map((e) => e.id)), new Set(all));

  const t = put(['ff.....', '.......', 'f..f...', '.......', '.....f.']);
  place(t, C, 'fox');
  assert.equal(usual(t), 'frog');
  tap(t, C);
  assert.equal(first(run(t), 'fire').animal, 'frog');
});

test('동물을 특수 동물 쪽으로 밀어도 터진다', () => {
  const b = put([]);
  place(b, C, 'dragon', 'v');
  swap(b, C + 1, C);
  const f = first(run(b), 'fire');
  assert.equal(f.at, C + 1, '자리를 바꾼 뒤의 칸에서');
  assert.equal(f.tick, PACE.swap);
});

/** 특수 동물 둘을 합친다. C로 끌어온다 */
function pairUp(p, q, c = C) {
  const b = put([]);
  place(b, c, q);
  const from = c % W ? c - 1 : c + 1;
  place(b, from, p);
  assert.ok(swap(b, from, c));
  const total = b.cells.filter((o) => !isSpecial(o.k)).length;
  const log = run(b);
  return { b, log, f: first(log, 'fire'), total };
}
/** ch 1에서 맞거나 바뀐 동물 */
const taken = (log) => log.filter((e) => (e.e === 'hit' && e.ch === 1) || e.e === 'turn').map((e) => e.at);

test('용 둘: 가로와 세로 한 줄씩', () => {
  const { log, f } = pairUp('dragon', 'dragon');
  assert.equal(f.at, C);
  assert.equal(struck(log).size, W + H - 2 - 1, '두 용이 있던 칸은 뺀다');
  for (const c of struck(log)) assert.ok(xOf(c) === 3 || yOf(c) === 3);
});
test('용과 불사조: 세 줄씩, 끝에서도 세 줄', () => {
  for (const c of [C, at(6, 7), at(0, 0)]) {
    for (const [p, q] of [['dragon', 'phoenix'], ['phoenix', 'dragon']]) {
      const { log } = pairUp(p, q, c);
      assert.equal(struck(log).size, 3 * W + 3 * H - 9 - 2);
    }
  }
});
test('불사조 둘: 훨씬 넓게', () => {
  const { log } = pairUp('phoenix', 'phoenix');
  assert.equal(struck(log).size, 45 - 2);
});
test('백호 둘: 네 마리가 서로 다른 곳으로', () => {
  const { log, f } = pairUp('tiger', 'tiger');
  assert.equal(new Set(f.to.map((t) => t.id)).size, 4);
  assert.equal(log.filter((e) => e.e === 'hit' && e.by === 'tiger').length, 4);
});
test('백호와 용, 백호와 불사조: 데려가서 터뜨린다', () => {
  for (const [k, n] of [['dragon', W], ['phoenix', 12]]) {
    const { log, f } = pairUp('tiger', k);
    assert.equal(f.carry, k);
    const two = log.filter((e) => e.e === 'fire')[1];
    assert.equal(two.k, k);
    assert.equal(two.tick, f.tick + PACE.tigerLeap);
    assert.equal(two.at, log.find((e) => e.e === 'turn').at);
    assert.ok(struck(log).size >= n - 1, `${k} ${struck(log).size}`);
  }
});
test('구미호와 다른 특수 동물: 한 동물이 모두 그것이 되어 터진다', () => {
  for (const k of ['tiger', 'dragon', 'phoenix']) {
    for (const [p, q] of [[k, 'fox'], ['fox', k]]) {
      const { log, f } = pairUp(p, q);
      assert.equal(f.turn, k);
      const turned = log.filter((e) => e.e === 'turn' && !e.quiet);
      assert.equal(turned.length, f.marks.length);
      assert.ok(turned.length >= 9);
      const fired = new Set(log.filter((e) => e.e === 'fire').map((e) => e.id));
      for (const t of turned) assert.ok(fired.has(t.id), '바뀐 것은 빠짐없이 터진다');
    }
  }
});
test('구미호 둘: 판을 모두 비운다', () => {
  const { log, total } = pairUp('fox', 'fox');
  assert.equal(taken(log).length, total);
});

test('특수 동물이 맞으면 그것도 터진다', () => {
  const b = put([]);
  place(b, C, 'dragon', 'h');
  place(b, at(6, 3), 'dragon', 'v');
  place(b, at(6, 0), 'phoenix');
  place(b, at(4, 0), 'fox');
  tap(b, C);
  const log = run(b);
  const fires = log.filter((e) => e.e === 'fire');
  assert.deepEqual(fires.slice(0, 4).map((e) => [e.k, e.ch]), [['dragon', 1], ['dragon', 2], ['phoenix', 3], ['fox', 4]]);
});

test('바꿀 곳이 없으면 섞는다. 동물은 그대로', () => {
  const b = put([]);
  assert.ok(!canMove(b));
  const before = b.cells.map((p) => p.id).sort((x, y) => x - y);
  b.still = false;
  const log = run(b);
  assert.equal(log.filter((e) => e.e === 'shuffle').length, 1);
  assert.deepEqual(b.cells.map((p) => p.id).sort((x, y) => x - y), before);
  assert.ok(canMove(b) && !findGroups(tagsOf(b)).length);
});
/** 아무 때나 아무 데나 만지기 */
function mash(seed, ticks, busy) {
  const b = createBoard(seed, true);
  const hand = { rng: seed ^ 0x5bd1e995 };
  const inputs = [];
  const log = [];
  for (let i = 0; i < ticks; i++) {
    if (pick(hand, busy) === 0) {
      const c = pick(hand, N);
      if (pick(hand, 6) === 0) tap(b, c) && inputs.push([b.tick, c]);
      else {
        const good = moves(b).swaps;
        const [x, y] = good.length && pick(hand, 4) ? good[pick(hand, good.length)] : [c, c + (pick(hand, 2) ? 1 : W)];
        if (swap(b, x, y)) inputs.push([b.tick, x, y]);
      }
    }
    log.push(...tick(b));
    check(b);
  }
  return { b, inputs, log };
}
function check(b) {
  const ids = new Set();
  for (let x = 0; x < W; x++) {
    let floor = -1;
    for (let y = H - 1; y >= 0; y--) {
      const p = b.cells[at(x, y)];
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

test('같은 씨앗에 같은 손놀림이면 끝까지 같은 판', () => {
  for (let s = 1; s <= 12; s++) {
    const one = mash(s, 1500, 12);
    const b = createBoard(s, true);
    const log = [];
    let i = 0;
    while (b.tick < 1500) {
      for (; i < one.inputs.length && one.inputs[i][0] === b.tick; i++) {
        const [, x, y] = one.inputs[i];
        assert.ok(y === undefined ? tap(b, x) : swap(b, x, y));
      }
      log.push(...tick(b));
    }
    assert.equal(JSON.stringify(b), JSON.stringify(one.b));
    assert.equal(JSON.stringify(log), JSON.stringify(one.log));
  }
});

test('중간에 글자로 옮겨 적었다가 이어도 같다 (서버에서 다시 들어올 때)', () => {
  const { b } = mash(77, 700, 6);
  const copy = JSON.parse(JSON.stringify(b));
  for (let i = 0; i < 600; i++) assert.equal(JSON.stringify(tick(b)), JSON.stringify(tick(copy)));
  assert.equal(JSON.stringify(b), JSON.stringify(copy));
});

test('마구 만져도 이상한 판이 되지 않고, 손을 떼면 멈춘다', () => {
  let swaps = 0;
  for (let s = 1; s <= 60; s++) {
    const { b, inputs, log } = mash(1000 + s, 1800, 1 + (s % 9));
    swaps += inputs.length;
    log.push(...run(b, 3000));
    assert.equal(b.cells.filter(Boolean).length, N);
    assert.equal(findGroups(tagsOf(b)).length, 0);
    assert.ok(canMove(b));
    assert.ok(b.cells.every((p) => p.off === 0 && !p.hit && p.st === 'rest' && p.ch === 0));
    const gone = log.reduce((n, e) => n + (e.e === 'match' ? e.ids.length : e.e === 'hit' || e.e === 'turn' ? 1 : 0), 0);
    assert.equal(b.cleared, gone, '치운 수가 일어난 일과 같다');
  }
  assert.ok(swaps > 5000, `${swaps}`);
});

test('하나씩 만 번 두어도 끝없는 연쇄가 없다', () => {
  let most = 0;
  let long = 0;
  const seen = {};
  for (let s = 1; s <= 100; s++) {
    const b = createBoard(s);
    for (let i = 0; i < 100; i++) {
      const { swaps, taps } = moves(b);
      assert.ok(swaps.length + taps.length > 0);
      const beside = taps.flatMap((c) => [c + 1, c + W].filter((d) => taps.includes(d)).map((d) => [c, d]));
      if (beside.length && pick(b, 2)) swap(b, ...beside[0]);
      else if (taps.length && (!swaps.length || pick(b, 4) === 0)) tap(b, taps[pick(b, taps.length)]);
      else swap(b, ...swaps[pick(b, swaps.length)]);
      const t = b.tick;
      for (const e of run(b, 4000)) {
        if (e.e === 'match') most = Math.max(most, e.ch);
        if (e.e === 'fire') seen[e.pair ? e.pair.join('+') : e.k] = (seen[e.pair ? e.pair.join('+') : e.k] ?? 0) + 1;
        if (e.e === 'shuffle') seen.shuffle = (seen.shuffle ?? 0) + 1;
      }
      long = Math.max(long, b.tick - t);
    }
  }
  console.log(`  10000번: 가장 긴 연쇄 ${most}, 가장 오래 걸린 한 번 ${(long / 60).toFixed(1)}초`, seen);
  for (const k of SPECIALS) assert.ok(seen[k] > 10, k);
  assert.ok(most < 40 && long < 60 * 30);
});
