// 보이는 판이 언제나 규칙의 판과 같은가. 그리는 장치(WebGL) 없이 화면의 셈만 끝까지 돌린다.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { SPECIALS, isSpecial } from '../src/sim/kinds.js';
import { blow, createBoard, finish, moves, place, swap, tap, tick } from '../src/sim/board.js';

// 모양과 그림 파일은 화면에서만 받는다
registerHooks({ load: (url, ctx, next) => (/\.(glb|bin|webp)(\?|$)/.test(url) ? { format: 'module', source: 'export default ""', shortCircuit: true } : next(url, ctx)) });
const { View } = await import('../src/game/view.ts');

const dt = 1 / 60;
/** @param {number} seed */
function dice(seed) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
}
/** @param {InstanceType<typeof View>} view @param {import('../src/sim/board.js').Board} b */
function step(view, b) {
  view.hear(b, tick(b));
  view.step(b, 0, dt);
  const shown = view.flock.shown();
  assert.equal(shown.length, b.cells.filter((p) => p && p.st !== 'gone').length, '판에 있는 동물은 모두, 한 번씩만 보인다');
  for (const s of shown) assert.ok(Number.isFinite(s.x + s.y), '자리가 숫자다');
}
/** 다 멈추고 장면도 끝날 때까지 @param {InstanceType<typeof View>} view @param {import('../src/sim/board.js').Board} b */
function settle(view, b) {
  let n = 0;
  while (!b.still || view.acts || view.flock.souls.length) {
    step(view, b);
    assert.ok(++n < 60 * 40, '언젠가는 멈춘다');
  }
  for (let i = 0; i < 3; i++) step(view, b);
  assert.deepEqual(view.differs(b), []);
  return n;
}

test('아무렇게나 오래 놀아도 보이는 판이 규칙의 판과 같다', () => {
  const rnd = dice(11);
  const view = new View();
  const b = createBoard(5, true);
  settle(view, b);
  for (let turn = 0; turn < 900; turn++) {
    const { swaps, taps } = moves(b);
    const special = b.cells.flatMap((p, c) => (p && isSpecial(p.k) ? [c] : []));
    const r = rnd();
    if (special.length && r < 0.3) tap(b, special[Math.floor(rnd() * special.length)] ?? 0);
    else if (swaps.length) {
      const [from, to] = swaps[Math.floor(rnd() * swaps.length)] ?? [0, 1];
      swap(b, from, to);
    } else if (taps.length) tap(b, taps[0] ?? 0);
    // 반은 다 멈추기 전에 또 만진다
    if (rnd() < 0.5) settle(view, b);
    else for (let i = Math.floor(rnd() * 40); i > 0; i--) step(view, b);
  }
  settle(view, b);
});

test('신비한 동물 하나하나와 모든 짝', () => {
  const view = new View();
  for (const a of SPECIALS)
    for (const z of [null, ...SPECIALS])
      for (const at of [0, 24, 31, 53]) {
        const b = createBoard(at + 3);
        place(b, at, a, at % 2 ? 'h' : 'v');
        if (z) place(b, at + 1, z);
        view.reset();
        step(view, b);
        if (z) swap(b, at, at + 1);
        else tap(b, at);
        const n = settle(view, b);
        assert.ok(n > 30);
      }
});

test('한창일 때 처음부터를 눌러도 앞 판의 것이 남지 않는다', () => {
  const view = new View();
  const rnd = dice(3);
  for (let i = 0; i < 40; i++) {
    const b = createBoard(i, true);
    view.reset();
    assert.equal(view.acts, 0);
    assert.equal(view.flock.souls.length, 0);
    for (let k = 0; k < 90; k++) step(view, b);
    place(b, 31, SPECIALS[i % 4] ?? 'fox');
    place(b, 32, SPECIALS[(i >> 2) % 4] ?? 'fox');
    swap(b, 31, 32);
    for (let k = Math.floor(rnd() * 90); k > 0; k--) step(view, b);
  }
});

test('상대의 낙엽이 쏟아져도 보이는 판이 규칙의 판과 같다', () => {
  const rnd = dice(29);
  const view = new View();
  view.rope.mesh.visible = true;
  const b = createBoard(8, true);
  settle(view, b);
  let sent = 0;
  let most = 0;
  for (let turn = 0; turn < 700; turn++) {
    if (rnd() < 0.35) blow(b, (sent += 1 + Math.floor(rnd() * 7)));
    const { swaps, taps } = moves(b);
    const r = rnd();
    if (taps.length && r < 0.3) tap(b, taps[Math.floor(rnd() * taps.length)] ?? 0);
    else if (swaps.length) {
      const [from, to] = swaps[Math.floor(rnd() * swaps.length)] ?? [0, 1];
      swap(b, from, to);
    }
    for (let i = Math.floor(rnd() * 50); i > 0; i--) step(view, b);
    most = Math.max(most, b.cells.filter((p) => p?.leaf).length);
    // 멈춘 순간마다 덮인 동물까지 같다
    if (b.still && !view.acts && !view.flock.souls.length) assert.deepEqual(view.differs(b), []);
    if (rnd() < 0.15) settle(view, b);
  }
  assert.ok(most >= 8, `낙엽이 많이 쌓인 적이 있다 (${most})`);
  // 끝나면 모두 날아가고, 그 뒤로는 판이 그대로다
  finish(b);
  settle(view, b);
  assert.ok(b.cells.every((p) => p && !p.leaf));
  assert.ok(view.flock.shown().every((s) => !s.leaf));
});
