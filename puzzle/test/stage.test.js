// 단계 깨기의 규칙: 횟수, 목표, 상자, 안 날아가는 낙엽, 섞기, 서른 단계. 무슨 일이 있어도 판이 잠기지 않는다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEAF, PACE, UNIT } from '../src/numbers.js';
import { ANIMALS, H, N, SPECIALS, W, at, beside, far2, isSpecial, xOf, yOf } from '../src/sim/kinds.js';
import { canMove, createBoard, moves, place, swap, tagsOf, tap, tick } from '../src/sim/board.js';
import { findGroups, findSwaps } from '../src/sim/match.js';
import { pick } from '../src/sim/rng.js';
import { createStage, step } from '../src/sim/stage.js';
import { STAGES } from '../src/stages.js';
import { WHO, act, think } from '../tools/stages.mjs';

/** @typedef {import('../src/sim/board.js').Board} Board */
/** @typedef {import('../src/sim/board.js').Ev} Ev */
/** @typedef {import('../src/sim/kinds.js').Kind} Kind */

const NONE = '.......';
/** 맞은 곳도 바꿀 곳도 없는 바탕 */
const plain = (/** @type {number} */ c) => /** @type {Kind} */ (ANIMALS[(xOf(c) + 2 * yOf(c)) % 5]);
/** 토끼와 개구리가 없고 맞은 곳도 없는 바탕 */
const few = (/** @type {number} */ c) => /** @type {Kind} */ (['penguin', 'chick', 'owl'][(xOf(c) + yOf(c)) % 3]);
/** @type {Record<string, Kind>} */
const LETTER = { f: 'frog', p: 'penguin', c: 'chick', r: 'rabbit', o: 'owl', T: 'tiger', D: 'dragon', V: 'dragon', X: 'phoenix', F: 'fox' };

/**
 * 손으로 놓은 판. 'b'와 'B'는 상자, 'l'은 낙엽을 덮은 바탕, 나머지 글자는 동물, '.'은 바탕
 * @param {string[]} rows @param {{ goals?: Partial<Record<string, number>>, moves?: number, base?: (c: number) => Kind, seed?: number }} [o] @returns {import('../src/sim/stage.js').Stage}
 */
function put(rows, { goals = { frog: 999 }, moves: n = 9, base = plain, seed = 7 } = {}) {
  const cell = (/** @type {number} */ c) => rows[yOf(c)]?.[xOf(c)] ?? '.';
  const map = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => (/[bBl]/.test(cell(at(x, y))) ? cell(at(x, y)) : '.')).join(''));
  const board = createBoard(seed, false, { moves: n, map });
  for (let c = 0; c < N; c++) {
    const k = cell(c);
    if (board.box[c]) continue;
    const leaf = board.cells[c]?.leaf ?? 0;
    place(board, c, LETTER[k] ?? base(c), k === 'V' ? 'v' : 'h');
    /** @type {import('../src/sim/board.js').Piece} */ (board.cells[c]).leaf = leaf;
  }
  board.still = true;
  return { no: 0, board, goals: Object.entries(goals).map(([k, need]) => ({ k: /** @type {any} */ (k), need: need ?? 0, got: 0 })), over: null, items: [] };
}
/** 다 멎을 때까지 @param {import('../src/sim/stage.js').Stage} s @returns {(Ev & { tick: number })[]} */
function run(s, most = 5000) {
  const log = [];
  for (let i = 0; !s.board.still; i++) {
    assert.ok(i < most, '멈추지 않는 판');
    for (const e of step(s)) log.push({ ...e, tick: s.board.tick });
    check(s.board);
  }
  return log;
}
/** @param {any[]} log @param {number} [c] */
const knocks = (log, c) => log.filter((e) => e.e === 'box' && (c === undefined || e.at === c));
/** @param {import('../src/sim/stage.js').Stage} s @param {string} k */
const got = (s, k) => s.goals.find((g) => g.k === k)?.got;
/** @param {Board} b */
const covered = (b) => b.cells.flatMap((p, c) => (p?.leaf ? [c] : []));
/** @param {Board} b */
const closed = (b) => b.box.flatMap((n, c) => (n ? [c] : []));

/** 1박마다: 상자 칸은 비어 있고, 줄에서 겹치거나 앞지르지 않는다 @param {Board} b */
function check(b) {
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
function settled(b) {
  for (let c = 0; c < N; c++) assert.ok(b.box[c] ? !b.cells[c] : b.cells[c], `${c}번 칸이 비었다`);
  assert.equal(findGroups(tagsOf(b)).length, 0);
  assert.ok(b.cells.every((p) => !p || (p.off === 0 && !p.hit && p.st === 'rest' && p.ch === 0)));
  assert.deepEqual(b.knock, []);
}

// ── 서른 단계의 글

test('서른 단계: 지도의 크기, 목표의 수, 안내의 길이가 약속대로다', () => {
  assert.equal(STAGES.length, 30);
  const shapes = new Set();
  const seen = new Set();
  /** 처음 나오는 단계 @type {Map<string, number>} */
  const first = new Map();
  STAGES.forEach((s, i) => {
    const no = i + 1;
    const text = (s.map ?? []).join('');
    if (s.map) {
      assert.ok(s.map.length === H && s.map.every((r) => /^[.lbB]{7}$/.test(r)), `${no}단계 지도`);
      assert.ok(!shapes.has(text), `${no}단계는 앞과 같은 모양`);
      shapes.add(text);
    }
    const count = (/** @type {RegExp} */ r) => [...text].filter((l) => r.test(l)).length;
    const goals = Object.entries(s.goals);
    assert.ok(goals.length >= 1 && goals.length <= 3, `${no}단계 목표의 수`);
    for (const [k, n] of goals) assert.ok(([...ANIMALS, ...SPECIALS, 'leaf', 'box'].includes(k)) && Number.isInteger(n) && n > 0, `${no}단계 ${k}`);
    assert.equal(s.goals.leaf ?? 0, count(/l/), `${no}단계 낙엽`);
    assert.equal(s.goals.box ?? 0, count(/b/i), `${no}단계 상자`);
    assert.ok(Number.isInteger(s.moves) && s.moves > 0 && s.moves < 100);
    if (s.tip) assert.ok(s.tip.length <= 14 && !s.tip.includes('\n'), s.tip);
    if (no < 6) assert.equal(count(/[lb]/i), 0, '1~5단계는 동물만');
    else if (no < 13) assert.equal(count(/b/i), 0, '상자는 13단계부터');
    else assert.ok(count(/[lb]/i), `${no}단계에 낙엽도 상자도 없다`);
    for (const [k, r] of /** @type {[string, RegExp][]} */ ([['leaf', /l/], ['box', /b/i], ['band', /B/]])) if (count(r) && !first.has(k)) first.set(k, no);
    // 새것이 처음 나오는 단계에는 안내가 있다
    for (const k of [...goals.map(([g]) => g), ...(count(/B/) ? ['band'] : [])]) {
      const what = ANIMALS.includes(/** @type {any} */ (k)) ? 'animal' : k;
      if (!seen.has(what)) assert.ok(s.tip, `${no}단계에 ${what} 안내가 없다`);
      seen.add(what);
    }
  });
  assert.deepEqual([first.get('leaf'), first.get('box')], [6, 13]);
  const band = first.get('band') ?? 99;
  assert.ok(band > 13 && band < 20, `띠를 두른 상자 ${band}단계`);
});

test('처음 판: 맞은 곳은 없고 바꿀 곳은 있고, 낙엽과 상자는 씨앗이 달라도 같은 자리', () => {
  for (let no = 1; no <= 30; no++) {
    const map = (STAGES[no - 1]?.map ?? Array(8).fill(NONE)).join('');
    const boards = new Set();
    for (let s = 0; s < 150; s++) {
      const { board: b, goals, over } = createStage(no, s * 977);
      assert.ok(b.still && canMove(b) && moves(b).swaps.length > 0, `${no}단계 씨앗 ${s}`);
      settled(b);
      for (let c = 0; c < N; c++) {
        assert.equal(b.box[c], { b: 1, B: 2 }[map[c] ?? ''] ?? 0);
        assert.equal(!!b.cells[c]?.leaf, map[c] === 'l');
      }
      assert.equal(b.left, STAGES[no - 1]?.moves);
      assert.equal(over, null);
      assert.ok(goals.every((g) => g.got === 0 && g.need > 0));
      boards.add(JSON.stringify(tagsOf(b)));
    }
    assert.ok(boards.size > 140, '동물은 새로 섞인다');
    // 위에서 떨어져 들어와도 같은 판
    const d = createStage(no, 977, true);
    assert.ok(!d.board.still && !swap(d.board, 0, 1));
    run(d);
    assert.deepEqual(tagsOf(d.board), tagsOf(createStage(no, 977).board));
    assert.deepEqual([d.board.left, d.over, d.board.box], [STAGES[no - 1]?.moves, null, createStage(no, 977).board.box]);
  }
  assert.throws(() => createStage(0, 1));
  assert.throws(() => createStage(31, 1));
});

// ── 횟수

test('횟수: 자리가 바뀌는 밀기와 누르기가 한 번. 안 맞아 돌아오면 안 센다', () => {
  const s = put(['.......', '.......', 'rr.....', '..r....', NONE, 'D.TX...', '.......'], { base: few });
  const b = s.board;
  assert.ok(swap(b, at(5, 0), at(6, 0)));
  assert.equal(b.swaps[0]?.how, 'back');
  assert.equal(b.left, 9, '돌아오면 그대로');
  run(s);
  assert.ok(swap(b, at(2, 3), at(2, 2)));
  assert.equal(b.left, 8);
  const p = put(['T......', '.......', NONE, '..DX...', NONE, '...V...'], { base: few }).board;
  assert.ok(tap(p, 0));
  assert.equal(p.left, 8, '누르기');
  assert.ok(swap(p, at(2, 3), at(3, 3)));
  assert.equal(p.left, 7, '둘을 합치기');
  assert.ok(swap(p, at(3, 5), at(4, 5)));
  assert.equal(p.left, 6, '동물과 바꾸기');
  assert.ok(!tap(p, at(6, 6)) && !swap(p, 0, 2));
  assert.equal(p.left, 6, '아무 일도 아닌 것');
});

test('횟수가 0이면 아무것도 못 하고, 끝난 판도 마찬가지', () => {
  const s = put(['T..D...', NONE, 'rr.....', '..r....'], { base: few, moves: 1, goals: { rabbit: 999 } });
  const b = s.board;
  assert.ok(swap(b, at(2, 3), at(2, 2)));
  assert.equal(b.left, 0);
  const before = JSON.stringify(b);
  assert.ok(!tap(b, 0) && !tap(b, 3) && !swap(b, 0, 1) && !swap(b, at(5, 5), at(5, 6)));
  assert.equal(JSON.stringify(b), before);
  run(s);
  assert.equal(s.over, 'lost');
  assert.ok(!tap(b, 3) && !swap(b, 0, 1));

  const w = put(['T......', NONE, 'rr.....', '..r....'], { base: few, moves: 9, goals: { rabbit: 3 } });
  assert.ok(swap(w.board, at(2, 3), at(2, 2)));
  for (let i = 0; i < PACE.swap; i++) assert.equal(w.over, null, String(i)), step(w);
  assert.equal(w.over, 'won', '목표가 차는 그 박에');
  assert.ok(!w.board.still && w.board.left === 8);
  const rest = JSON.stringify([w.goals, w.board.left]);
  assert.ok(!tap(w.board, 0) && !swap(w.board, at(5, 5), at(5, 6)));
  run(w);
  settled(w.board);
  assert.equal(JSON.stringify([w.goals, w.board.left]), rest);
  assert.ok(!tap(w.board, 0), '멎은 뒤에도');
  assert.deepEqual(step(w), []);
});

test('세지 않는 판(끝없이, 대결)은 -1 그대로', () => {
  const b = createBoard(5);
  for (let i = 0; i < 40; i++) {
    const m = moves(b).swaps[0];
    if (m) swap(b, m[0], m[1]);
    for (let k = 0; k < 4000 && !b.still; k++) tick(b);
  }
  assert.equal(b.left, -1);
  assert.deepEqual([closed(b), b.knock, b.want], [[], [], []]);
});

test('지는 때는 떨어지고 이어 맞는 것이 다 멎은 뒤. 마지막 한 번의 연쇄로도 이긴다', () => {
  // 세로 토끼 셋이 사라지면 위의 개구리가 내려와 개구리 셋이 된다
  const rows = ['.......', '.......', '.......', '.......', '..f....', '...r...', '..r....', 'ffr....'];
  const s = put(rows, { base: few, moves: 1, goals: { frog: 3 } });
  assert.ok(swap(s.board, at(3, 5), at(2, 5)));
  assert.equal(s.board.left, 0);
  while (!s.over) step(s);
  assert.equal(s.over, 'won');
  assert.equal(got(s, 'frog'), 3);
  const l = put(rows, { base: few, moves: 1, goals: { frog: 99 } });
  swap(l.board, at(3, 5), at(2, 5));
  while (!l.over) {
    assert.ok(!l.board.still);
    step(l);
  }
  assert.ok(l.over === 'lost' && l.board.still);
  assert.ok((got(l, 'frog') ?? 0) >= 3, '끝까지 센다');
  settled(l.board);
});

// ── 목표

/** 아무렇게나 한 번 @param {Board} b @param {{ rng: number }} h */
function poke(b, h) {
  const { swaps, taps } = moves(b);
  const pairs = taps.flatMap((c) => [c + 1, c + W].filter((d) => taps.includes(d) && beside(c, d)).map((d) => [c, d]));
  const two = pairs[pick(h, Math.max(1, pairs.length))];
  if (two && pick(h, 2)) return swap(b, two[0] ?? 0, two[1] ?? 0);
  if (taps.length && (!swaps.length || pick(h, 4) === 0)) return tap(b, taps[pick(h, taps.length)] ?? 0);
  const s = swaps[pick(h, Math.max(1, swaps.length))];
  return !!s && swap(b, s[0], s[1]);
}

test('동물, 낙엽, 상자는 판에서 정말로 사라진 수와 같다', () => {
  const all = Object.fromEntries([...ANIMALS, 'leaf', 'box'].map((k) => [k, 1e6]));
  let gone = 0;
  for (let n = 1; n <= 40; n++) {
    const s = createStage(6 + (n % 25), n * 101);
    s.goals = Object.entries(all).map(([k, need]) => ({ k: /** @type {any} */ (k), need, got: 0 }));
    s.board.left = 25;
    if (n % 2) for (const c of [at(3, 1), at(4, 1), at(1, 4)]) if (!s.board.box[c]) place(s.board, c, SPECIALS[pick(s.board, 4)] ?? 'fox');
    const h = { rng: n };
    const start = [covered(s.board).length, closed(s.board).length];
    /** @type {Record<string, number>} */
    const real = {};
    while (!s.over) {
      if (s.board.still) poke(s.board, h);
      const was = s.board.cells.flatMap((p) => (p && p.st !== 'gone' && !isSpecial(p.k) ? [[p.id, p.k]] : []));
      step(s);
      const now = new Map(s.board.cells.flatMap((p) => (p && p.st !== 'gone' && !isSpecial(p.k) ? [[p.id, p.k]] : [])));
      for (const [id, k] of was) if (!now.has(/** @type {number} */ (id))) real[/** @type {string} */ (k)] = (real[/** @type {string} */ (k)] ?? 0) + 1;
      check(s.board);
      assert.equal(got(s, 'leaf'), (start[0] ?? 0) - covered(s.board).length);
      assert.equal(got(s, 'box'), (start[1] ?? 0) - closed(s.board).length);
    }
    for (const k of ANIMALS) assert.equal(got(s, k), real[k] ?? 0, `${k} ${n}`);
    gone += Object.values(real).reduce((x, y) => x + y, 0);
  }
  assert.ok(gone > 4000, String(gone));
});

test('신비한 동물은 나올 때 센다. 둘을 합치면 저마다 하나씩', () => {
  const goals = () => Object.fromEntries(SPECIALS.map((k) => [k, 99]));
  for (const k of SPECIALS) {
    const s = put([], { goals: goals() });
    place(s.board, at(3, 3), k);
    tap(s.board, at(3, 3));
    step(s);
    assert.deepEqual(SPECIALS.map((o) => got(s, o)), SPECIALS.map((o) => (o === k ? 1 : 0)), k);
  }
  for (const p of SPECIALS) {
    for (const q of SPECIALS) {
      const s = put([], { goals: goals() });
      place(s.board, at(2, 3), p);
      place(s.board, at(3, 3), q);
      assert.ok(swap(s.board, at(2, 3), at(3, 3)));
      const log = [];
      // 새로 떨어진 것이 저절로 만든 것은 누르기 전에는 안 나온다. 구미호와 합치면 바뀐 것이 저마다 하나씩 더 나온다
      while (!s.board.still) log.push(...step(s));
      const more = log.filter((e) => e.e === 'fire' && !e.pair);
      const carried = [p, q].includes('tiger') && ![p, q].includes('fox') && p !== q ? 1 : 0;
      for (const k of SPECIALS) {
        const own = (p === k ? 1 : 0) + (q === k ? 1 : 0);
        const rest = more.filter((e) => e.e === 'fire' && e.k === k).length - (carried && k !== 'tiger' && own ? 1 : 0);
        assert.equal(got(s, k), own + rest, `${p}+${q}: ${k}`);
      }
      if ([p, q].includes('fox') && p !== q) {
        const o = p === 'fox' ? q : p;
        assert.ok((got(s, o) ?? 0) >= 9, `한 동물이 모두 ${o}`);
      }
    }
  }
});

test('목표는 넘치지 않고, 하나라도 남으면 이기지 않는다', () => {
  const s = put(['rr.....', '..r....', NONE, NONE, NONE, 'ff.....', '..f....'], { base: few, goals: { rabbit: 2, frog: 3 } });
  swap(s.board, at(2, 1), at(2, 0));
  for (let i = 0; i < PACE.swap; i++) step(s);
  assert.equal(got(s, 'rabbit'), 2);
  assert.equal(s.over, null);
  assert.deepEqual(s.board.want, ['frog'], '백호는 남은 것만 본다');
  swap(s.board, at(2, 6), at(2, 5));
  for (let i = 0; i < PACE.swap; i++) step(s);
  assert.equal(s.over, 'won');
  assert.deepEqual(s.board.want, []);
});

// ── 상자

test('상자: 옆에서 맞으면 한 번. 한 덩어리가 두 칸으로 닿아도 한 번', () => {
  // 토끼 셋이 (0,2)(1,2)(2,2)에: 바로 밑의 상자 셋, 옆의 상자 하나. 대각선은 아니다
  const s = put(['.......', '.......', 'rr.b...', 'bBr....', NONE], { base: few, goals: { box: 3 } });
  const id = s.board.cells.map((p) => p?.id);
  assert.ok(!swap(s.board, at(3, 2), at(4, 2)) && !swap(s.board, at(4, 2), at(3, 2)), '상자는 못 옮긴다');
  assert.ok(swap(s.board, at(2, 3), at(2, 2)));
  const log = run(s);
  const first = knocks(log).filter((e) => e.tick === PACE.swap);
  assert.deepEqual(first.map((e) => [e.at, e.left]).sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0)), [[at(3, 2), 0], [at(0, 3), 0], [at(1, 3), 1]]);
  assert.equal(got(s, 'box'), 3 - closed(s.board).length);
  settled(s.board);
  assert.ok(id.length === N);

  // ㄴ자로 감싼 상자: 두 변이 닿아도 한 번
  const l = put(['r......', 'rB.....', '.rr....', 'r......'], { base: few, goals: { box: 1 } });
  swap(l.board, at(0, 3), at(0, 2));
  const hits = knocks(run(l), at(1, 1));
  assert.equal(hits.filter((e) => e.tick === PACE.swap).length, 1);
  assert.equal(hits[0].left, 1);
});

test('상자: 따로 맞은 두 덩어리는 두 번 친다', () => {
  // 가운데 상자의 왼쪽과 오른쪽에 세로 셋이 함께 생긴다
  const s = put(['.......', '.......', '..r.f..', '..rBf..', NONE, NONE], { base: few, goals: { box: 1 } });
  place(s.board, at(2, 4), 'chick');
  place(s.board, at(1, 4), 'rabbit');
  place(s.board, at(4, 4), 'owl');
  place(s.board, at(5, 4), 'frog');
  assert.ok(swap(s.board, at(1, 4), at(2, 4)) && swap(s.board, at(5, 4), at(4, 4)));
  const hits = knocks(run(s), at(3, 3));
  assert.deepEqual(hits.slice(0, 2).map((e) => [e.tick, e.left]), [[PACE.swap, 1], [PACE.swap, 0]]);
  assert.equal(got(s, 'box'), 1);
});

test('상자는 떨어지지 않고, 떨어지는 동물은 상자 칸을 건너뛴다. 그 높이도 off에 든다', () => {
  // 바닥의 토끼 셋이 사라지면 (0~2, 6)의 상자 위에서 한 칸을 건너 내려온다
  const s = put([NONE, NONE, NONE, NONE, NONE, 'BBB....', 'rr.....', '..r....'], { base: few, goals: { box: 9 } });
  const id = (/** @type {number} */ x, /** @type {number} */ y) => s.board.cells[at(x, y)]?.id;
  // 상자가 한 번 맞고도 그대로 있게 띠 두른 상자로
  assert.ok(swap(s.board, at(2, 7), at(2, 6)));
  const above = [0, 1, 2].map((x) => [id(x, 3), id(x, 4)]);
  const low = [0, 1].map((x) => id(x, 7));
  for (let i = 0; i < PACE.swap + PACE.pop; i++) step(s);
  for (const x of [0, 1, 2]) {
    assert.equal(s.board.box[at(x, 5)], 1);
    assert.deepEqual([id(x, 4), id(x, 6)], above[x], '차례 그대로, 상자를 사이에 두고');
    assert.ok((s.board.cells[at(x, 6)]?.off ?? 0) > UNIT, '두 칸 높이');
    assert.ok((s.board.cells[at(x, 4)]?.off ?? 0) <= UNIT);
  }
  assert.deepEqual([0, 1].map((x) => id(x, 7)), low);
  run(s);
  settled(s.board);
});

test('상자: 맨 위에 있어도, 한 줄에 여럿이어도, 맨 아래에 있어도 빈칸이 다 찬다', () => {
  for (const rows of [
    ['BBBBBBB', NONE, NONE, NONE, NONE, NONE, NONE, NONE],
    ['B..B..B', NONE, 'B..B..B', NONE, 'B..B..B', NONE, 'B..B..B', NONE],
    [NONE, NONE, NONE, NONE, NONE, NONE, NONE, 'BBBBBBB'],
    ['B.B.B.B', 'B.B.B.B', 'B.B.B.B', NONE, NONE, 'BB...BB', 'BB...BB', NONE],
    ['.BBBBB.', NONE, '.BBBBB.', NONE, '.BBBBB.', NONE, '.BBBBB.', NONE],
  ]) {
    for (let n = 1; n <= 8; n++) {
      const board = createBoard(n, n % 2 === 0, { moves: 40, map: rows });
      const s = { no: 0, board, goals: [{ k: /** @type {const} */ ('box'), need: closed(board).length, got: 0 }], over: null };
      const h = { rng: n };
      run(s);
      while (!s.over) {
        settled(board);
        assert.ok(poke(board, h));
        run(s);
        assert.equal(got(s, 'box'), (s.goals[0]?.need ?? 0) - closed(board).length);
      }
      settled(board);
    }
  }
});

test('열린 상자의 칸은 함께 맞은 이웃과 한꺼번에 위에서 채워진다', () => {
  const s = put([NONE, NONE, NONE, 'rr.....', 'bbr....', NONE], { base: few, goals: { box: 5 } });
  assert.ok(swap(s.board, at(2, 4), at(2, 3)));
  const top = s.board.cells[at(0, 2)]?.id;
  for (let i = 0; i < PACE.swap; i++) step(s);
  assert.deepEqual([s.board.box[at(0, 4)], s.board.cells[at(0, 4)]], [0, null]);
  for (let i = 0; i < PACE.pop - 1; i++) {
    step(s);
    assert.equal(s.board.cells[at(0, 4)], null, '이웃이 비기 전에는 비어 있다');
  }
  step(s);
  assert.equal(s.board.cells[at(0, 4)]?.id, top);
  assert.ok((s.board.cells[at(0, 4)]?.off ?? 0) > UNIT);
  run(s);
  settled(s.board);
});

test('떨어지는 도중에 상자가 열려도 차례가 어긋나지 않는다', () => {
  // 아래의 토끼가 사라져 상자를 뛰어넘는 동안, 상자의 옆에서 또 맞는다
  for (let wait = 1; wait <= 70; wait++) {
    const s = put(['.......', '.......', '.......', 'b...f..', '.ff....', 'b......', 'rr.....', '..r....'], { base: few, goals: { box: 9 } });
    const b = s.board;
    place(b, at(3, 3), 'frog');
    place(b, at(3, 4), 'penguin');
    place(b, at(1, 4), 'frog');
    place(b, at(2, 4), 'frog');
    place(b, at(0, 4), 'chick');
    assert.ok(swap(b, at(2, 7), at(2, 6)));
    const order = [0, 1, 2, 4].map((y) => b.cells[at(0, y)]?.id);
    for (let i = 0; i < wait; i++) step(s), check(b);
    swap(b, at(3, 3), at(3, 4));
    run(s);
    settled(b);
    // 처음부터 있던 것들은 위아래가 바뀌지 않는다
    const now = order.map((id) => b.cells.findIndex((p) => p?.id === id)).filter((c) => c >= 0 && xOf(c) === 0);
    assert.deepEqual(now, now.slice().sort((x, y) => x - y));
  }
});

// ── 신비한 동물과 상자, 낙엽

const C = at(3, 3);
/** 신비한 동물 하나(또는 둘)를 C에서 터뜨린다. 상자와 낙엽은 rows대로 @param {string[]} rows @param {Kind} k @param {Kind | null} [q] @param {'h' | 'v'} [d] */
function blast(rows, k, q = null, d = 'h') {
  const s = put(rows, { goals: { leaf: 999, box: 999 } });
  place(s.board, C, k, d);
  if (q) {
    place(s.board, C - 1, q);
    assert.ok(swap(s.board, C - 1, C));
  } else assert.ok(tap(s.board, C));
  const box = s.board.box.slice();
  const leaf = covered(s.board);
  const log = run(s);
  settled(s.board);
  const id = log.find((e) => e.e === 'fire');
  assert.ok(id);
  return { s, box, leaf, log };
}
/** 처음 효과가 끝나기 전, 그러니까 첫 맞춤이나 다음 효과보다 먼저 맞은 상자 @param {any[]} log */
function firstKnocks(log) {
  const stop = log.findIndex((e) => e.e === 'match');
  return knocks(stop < 0 ? log : log.slice(0, stop));
}
const FULL = ['BBBBBBB', 'B.....B', 'B.....B', 'B.....B', 'B.....B', 'B.....B', 'B.....B', 'BBBBBBB'];
const LEAVES = ['lllllll', 'l.....l', 'l.....l', 'l.....l', 'l.....l', 'l.....l', 'l.....l', 'lllllll'];
const RING = ['BlBlBlB', 'l.....l', 'BlB.BlB', 'l.....l', 'BlB.BlB', 'l.....l', 'B.B.B.B', 'lBlBlBl'];

test('용: 지나는 줄의 상자를 저마다 한 번, 지나는 때에 친다. 낙엽도 턴다', () => {
  for (const d of /** @type {const} */ (['h', 'v'])) {
    const on = (/** @type {number} */ c) => (d === 'h' ? yOf(c) === 3 : xOf(c) === 3);
    const { box, log } = blast(FULL, 'dragon', null, d);
    const want = box.flatMap((n, c) => (n && on(c) ? [c] : []));
    assert.deepEqual(firstKnocks(log).map((e) => e.at).sort((x, y) => x - y), want);
    assert.ok(firstKnocks(log).every((e) => e.left === 1));
    const l = blast(LEAVES, 'dragon', null, d);
    assert.deepEqual(new Set(l.log.filter((e) => e.e === 'bare' && e.why === 'touch').map((e) => e.at)), new Set(l.leaf.filter(on)));
  }
  // 상자로만 찬 줄
  const { log } = blast([NONE, NONE, NONE, 'BBB.BBB'], 'dragon');
  const t = firstKnocks(log);
  assert.equal(t.length, 6);
  assert.ok(new Set(t.map((e) => e.tick)).size === 6, '하나씩 차례로');
});

test('불사조: 둘레의 상자와 낙엽', () => {
  const { box, log } = blast(RING, 'phoenix');
  assert.deepEqual(firstKnocks(log).map((e) => e.at).sort((x, y) => x - y), box.flatMap((n, c) => (n && far2(c, C) <= 5 ? [c] : [])));
  const { leaf, log: l } = blast(RING, 'phoenix');
  for (const c of leaf) if (far2(c, C) <= 5) assert.ok(l.some((e) => e.e === 'bare' && e.why === 'touch' && e.at === c));
});

test('용과 불사조, 불사조 둘, 용 둘, 구미호 둘: 겹쳐 지나도 한 상자는 한 번', () => {
  const only = (/** @type {Kind} */ p, /** @type {Kind} */ q, /** @type {(c: number) => boolean} */ on) => {
    const rows = FULL.map((r, y) => (y === 2 || y === 4 ? 'B.B.B.B' : r));
    const { box, log } = blast(rows, p, q);
    const list = firstKnocks(log).map((e) => e.at);
    assert.deepEqual(list.slice().sort((x, y) => x - y), box.flatMap((n, c) => (n && on(c) ? [c] : [])), `${p}+${q}`);
  };
  only('dragon', 'phoenix', (c) => Math.abs(xOf(c) - 3) <= 1 || Math.abs(yOf(c) - 3) <= 1);
  only('dragon', 'dragon', (c) => xOf(c) === 3 || yOf(c) === 3);
  only('phoenix', 'phoenix', (c) => far2(c, C) <= 13);
  only('fox', 'fox', () => true);
  const { s } = blast(LEAVES, 'fox', 'fox');
  assert.equal(got(s, 'leaf'), LEAVES.join('').replace(/\./g, '').length, '판의 낙엽이 모두');
});

test('구미호: 데려간 동물의 낙엽을 털고, 그 바로 옆의 상자를 한 번씩만 친다', () => {
  for (const seed of [1, 2, 3, 4]) {
    const s = put(RING, { goals: { box: 99 }, seed });
    place(s.board, C, 'fox');
    const friend = s.board.cells[C + 1]?.k;
    swap(s.board, C, C + 1);
    /** @type {any[]} */
    const log = [];
    let where = /** @type {number[]} */ ([]);
    while (!log.some((e) => e.e === 'hit')) {
      where = s.board.cells.flatMap((p, c) => (p?.hit?.by === 'fox' ? [c] : []));
      log.push(...step(s));
    }
    assert.ok(where.length > 3 && friend);
    const near = new Set(where.flatMap((c) => [c - W, c + W, c - 1, c + 1].filter((q) => beside(c, q) && RING[yOf(q)]?.[xOf(q)] === 'B')));
    assert.deepEqual(knocks(log).map((e) => e.at).sort((x, y) => x - y), [...near].sort((x, y) => x - y));
    run(s);
    settled(s.board);
  }
});

test('백호: 상자의 옆이나 낙엽으로 뛰고, 내려앉으면 바로 옆의 상자를 한 번 친다', () => {
  let boxes = 0;
  let leaves = 0;
  for (let n = 1; n <= 40; n++) {
    const s = put([NONE, 'b.....b', NONE, NONE, NONE, NONE, '...b...', NONE], { goals: { box: 3 }, seed: n });
    place(s.board, C, 'tiger');
    tap(s.board, C);
    const log = run(s);
    const land = /** @type {any} */ (log.find((e) => e.e === 'hit' && e.by === 'tiger'));
    const hit = knocks(log).filter((e) => e.tick === land.tick);
    if (hit.length && hit.every((e) => beside(e.at, land.at))) boxes++;
    const l = put([NONE, 'l.....l', NONE, NONE, NONE, NONE, '...l...', NONE], { goals: { leaf: 3 }, seed: n });
    place(l.board, C, 'tiger');
    tap(l.board, C);
    if (run(l).some((e) => e.e === 'bare' && e.why === 'touch')) leaves++;
  }
  assert.deepEqual([boxes, leaves], [40, 40]);
  // 모을 동물도 고른다
  let right = 0;
  for (let n = 1; n <= 40; n++) {
    const s = createStage(1, n);
    place(s.board, C, 'tiger');
    tap(s.board, C);
    const f = /** @type {any} */ (step(s).find((e) => e.e === 'fire'));
    if (s.board.cells.find((p) => p?.id === f.to[0].id)?.k === Object.keys(STAGES[0]?.goals ?? {})[0]) right++;
  }
  assert.ok(right >= 34, `${right}/40`);
});

test('백호 넷은 남은 상자를 나누어 맡고, 데려간 용과 불사조는 상자가 많은 곳에서 나온다', () => {
  const four = blast(['b.....b', NONE, NONE, NONE, NONE, NONE, NONE, 'b.....b'], 'tiger', 'tiger');
  const hits = four.log.filter((e) => e.e === 'hit' && e.by === 'tiger');
  assert.equal(hits.length, 4);
  assert.equal(got(four.s, 'box'), 4, '네 귀퉁이를 하나씩');
  const row = blast([NONE, NONE, NONE, NONE, NONE, NONE, NONE, 'bbb.bbb'], 'dragon', 'tiger');
  assert.equal(got(row.s, 'box'), 6, '상자가 늘어선 줄');
  const near = blast(['bbb....', 'b.b....', 'bbb....', NONE], 'phoenix', 'tiger');
  assert.ok((got(near.s, 'box') ?? 0) >= 6, String(got(near.s, 'box')));
});

test('구미호와 다른 신비한 동물: 바뀐 것마다 저마다의 효과로 상자를 친다. 띠도 풀린다', () => {
  for (const k of /** @type {const} */ (['tiger', 'dragon', 'phoenix'])) {
    const { s, log, box } = blast(FULL, k, 'fox');
    const fires = log.filter((e) => e.e === 'fire' && !e.pair).length;
    assert.ok(fires >= 5, `${k} ${fires}`);
    for (let c = 0; c < N; c++) {
      const list = knocks(log, c).map((e) => e.left);
      assert.deepEqual(list, [1, 0].slice(0, list.length), '띠가 풀리고 열린다');
      assert.equal(s.board.box[c], (box[c] ?? 0) - list.length);
    }
    assert.ok(knocks(log).length >= (k === 'tiger' ? 5 : 10), `${k} ${knocks(log).length}`);
  }
});

test('신비한 동물이 상자 사이에서 태어나고 떨어져도 그대로 쓸 수 있다', () => {
  for (const k of SPECIALS) {
    for (const p of SPECIALS) {
      for (const rows of [FULL, RING, LEAVES, ['bbbbbbb', NONE, 'b.b.b.b', NONE, 'b.b.b.b', NONE, 'bbbbbbb', NONE]]) blast(rows.map((r, y) => (y === 3 ? r.slice(0, 2) + '..' + r.slice(4) : r)), k, p);
    }
  }
});

// ── 낙엽과 섞기

test('낙엽은 시간이 지나도 안 날아가고, 맞거나 옆에서 맞으면 날아간다', () => {
  const s = put(['.......', NONE, 'rrl....', '.lr....', NONE, NONE, 'l.....l'], { base: few, goals: { leaf: 9 } });
  for (let i = 0; i < LEAF.stay * 3; i++) assert.deepEqual(step(s), []);
  assert.equal(covered(s.board).length, 4);
  assert.ok(!swap(s.board, at(2, 2), at(3, 2)) && !swap(s.board, at(2, 3), at(2, 2)), '덮은 것은 못 옮긴다');
  /** @type {any} */ (s.board.cells[at(2, 2)]).leaf = 0;
  assert.ok(swap(s.board, at(2, 3), at(2, 2)));
  const log = [];
  for (let i = 0; i < PACE.swap; i++) log.push(...step(s));
  assert.deepEqual(log.filter((e) => e.e === 'bare').map((e) => [e.at, e.why]), [[at(1, 3), 'beside']]);
  assert.equal(got(s, 'leaf'), 1);
  run(s);
  for (let i = 0; i < LEAF.stay * 2; i++) step(s);
  assert.equal(covered(s.board).length, 3 - (got(s, 'leaf') ?? 0), '손으로 턴 하나를 빼고 셋에서');
});

/** 바꿀 곳이 없는 바탕에 낙엽과 상자를 놓고 쉬게 한다 @param {string[]} rows @param {number} seed */
function stuck(rows, seed) {
  const s = put(rows, { goals: { leaf: 99, box: 99 }, seed });
  assert.ok(!canMove(s.board));
  s.board.still = false;
  const was = { box: s.board.box.slice(), leaf: covered(s.board), under: covered(s.board).map((c) => s.board.cells[c]?.k), ids: s.board.cells.map((p) => p?.id ?? 0).sort((x, y) => x - y) };
  return { s, was, log: run(s) };
}
test('바꿀 곳이 없으면 낙엽과 상자는 그대로 두고 안 덮인 동물만 섞는다', () => {
  for (let n = 1; n <= 30; n++) {
    const { s, was, log } = stuck(['l.l.l.l', NONE, 'b.....b', '.lllll.', NONE, 'BB...BB', NONE, 'l..l..l'], n);
    assert.equal(log.filter((e) => e.e === 'shuffle').length, 1);
    assert.equal(log.filter((e) => e.e === 'bare' || e.e === 'box' || e.e === 'turn').length, 0, '거저 차지 않는다');
    assert.deepEqual([s.board.box, covered(s.board)], [was.box, was.leaf]);
    assert.deepEqual(was.leaf.map((c) => s.board.cells[c]?.k), was.under, '덮인 동물은 제자리');
    assert.deepEqual(s.board.cells.map((p) => p?.id ?? 0).sort((x, y) => x - y), was.ids);
    assert.ok(canMove(s.board) && moves(s.board).swaps.length > 0);
    assert.equal(s.board.left, 9, '섞기는 횟수가 아니다');
    assert.ok(s.goals.every((g) => g.got === 0));
    settled(s.board);
  }
});
test('어떻게 섞어도 안 되는 판도 잠기지 않는다: 한 마리가 백호가 되고, 모두 덮였으면 한 장만 날아간다', () => {
  const dots = ['.l.l.l.', 'l.l.l.l', '.l.l.l.', 'l.l.l.l', '.l.l.l.', 'l.l.l.l', '.l.l.l.', 'l.l.l.l'];
  const holes = dots.map((r) => r.replace(/l/g, 'B'));
  for (let n = 1; n <= 12; n++) {
    for (const rows of [dots, holes]) {
      const { s, log } = stuck(rows, n);
      assert.equal(log.filter((e) => e.e === 'turn' && e.k === 'tiger').length, 1);
      assert.equal(log.filter((e) => e.e === 'bare' || e.e === 'box').length, 0);
      assert.equal(moves(s.board).taps.length, 1);
      assert.ok(canMove(s.board));
      settled(s.board);
    }
    const { s, log } = stuck(Array(8).fill('lllllll'), n);
    assert.equal(log.filter((e) => e.e === 'bare').length, 1);
    assert.equal(got(s, 'leaf'), 1);
    assert.ok(canMove(s.board));
    // 처음부터 그런 지도여도 판이 서고, 끝까지 둘 수 있다
    for (const map of [dots, holes, Array(8).fill('lllllll'), ['BBBBBBB', 'BBBBBBB', 'BBBBBBB', 'BBB.BBB', 'BBBBBBB', 'BBBBBBB', 'BBBBBBB', 'BBBBBBB']]) {
      const board = createBoard(n, n % 2 === 0, { moves: 30, map });
      const t = { no: 0, board, goals: [{ k: /** @type {const} */ ('fox'), need: 1e6, got: 0 }], over: null };
      const h = { rng: n };
      while (!t.over) {
        run(t);
        if (!t.over) assert.ok(poke(board, h), `둘 곳이 없다 ${map[0]}`);
      }
    }
  }
});
test('끝난 뒤에는 바꿀 곳이 없어도 섞지 않는다', () => {
  const s = put([], { moves: 1 });
  s.board.left = 0;
  s.board.still = false;
  assert.ok(!canMove(s.board));
  const log = run(s);
  assert.equal(log.filter((e) => e.e === 'shuffle').length, 0);
  assert.equal(s.over, 'lost');
});

// ── 옮겨 적기, 같은 씨앗, 많이 두기

test('중간에 글자로 옮겨 적었다가 이어도 같고, 같은 씨앗에 같은 손놀림이면 끝까지 같다', () => {
  for (let no = 1; no <= 30; no++) {
    const a = createStage(no, no * 17, true);
    const twin = createStage(no, no * 17, true);
    const h = { rng: no };
    let b = /** @type {typeof a} */ (JSON.parse(JSON.stringify(a)));
    for (let i = 0; i < 2500; i++) {
      if (i % 7 === 3 && pick(h, 3) === 0) {
        const r = h.rng;
        for (const s of [a, b, twin]) {
          h.rng = r;
          poke(s.board, h);
        }
      }
      const ev = JSON.stringify(step(a));
      assert.equal(JSON.stringify(step(b)), ev);
      assert.equal(JSON.stringify(step(twin)), ev);
      if (i % 90 === 50) b = JSON.parse(JSON.stringify(b));
    }
    assert.equal(JSON.stringify(b), JSON.stringify(a));
    assert.equal(JSON.stringify(twin), JSON.stringify(a));
  }
});

/** 한 판을 끝까지 두며 1박마다 살핀다 @param {number} no @param {number} seed @param {(s: import('../src/sim/stage.js').Stage, h: { rng: number }) => void} hand */
function whole(no, seed, hand) {
  const s = createStage(no, seed, seed % 2 === 0);
  const h = { rng: seed * 3 + 1 };
  const [leaf, box] = [covered(s.board).length, closed(s.board).length];
  for (let i = 0; !s.over; i++) {
    assert.ok(i < 60000, `${no}단계 씨앗 ${seed}: 안 끝난다`);
    hand(s, h);
    const { left } = s.board;
    step(s);
    check(s.board);
    assert.equal(s.board.left, left);
    assert.ok(s.goals.every((g) => g.got <= g.need));
    if (leaf) assert.equal(got(s, 'leaf'), leaf - covered(s.board).length, '낙엽의 수');
    if (box) assert.equal(got(s, 'box'), box - closed(s.board).length, '상자의 수');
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
test('서른 단계 모두: 아무렇게나 둬도, 떨어지는 중에 마구 만져도, 사람처럼 둬도 잠기거나 어긋나지 않는다', () => {
  let wins = 0;
  for (let no = 1; no <= 30; no++) {
    for (let n = 1; n <= 8; n++) {
      whole(no, n * 41, (s, h) => void (s.board.still && poke(s.board, h)));
      whole(no, n * 43, (s, h) => void (pick(h, 9) === 0 && (pick(h, 5) ? poke(s.board, h) : swap(s.board, pick(h, N), pick(h, N)))));
    }
    for (const who of Object.values(WHO)) {
      for (let n = 1; n <= 4; n++) {
        const won = whole(no, n * 47, (s, h) => {
          if (!s.board.still) return;
          const m = think(s, who, h);
          assert.ok(m && act(s.board, m), '고른 것은 언제나 둘 수 있다');
        });
        if (won) wins++;
      }
    }
  }
  console.log(`  사람 흉내 360판에서 ${wins}판을 깼다`);
  assert.ok(wins > 180 && wins < 355, String(wins));
});

test('처음 판의 바꿀 곳은 낙엽과 상자에 막히지 않은 것으로 센다', () => {
  for (let no = 6; no <= 30; no++) {
    for (let n = 0; n < 40; n++) {
      const { board: b } = createStage(no, n * 13);
      const open = findSwaps(tagsOf(b)).filter(([x, y]) => !b.cells[x]?.leaf && !b.cells[y]?.leaf);
      assert.deepEqual(moves(b).swaps, open);
      assert.ok(open.length > 0);
    }
  }
});
