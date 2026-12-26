// 보이는 판이 언제나 규칙의 판과 같은가. 그리는 장치(WebGL) 없이 화면의 셈만 끝까지 돌린다.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { SPECIALS, isSpecial } from '../src/sim/kinds.js';
import { blow, createBoard, finish, moves, place, swap, tap, tick } from '../src/sim/board.js';

// 모양과 그림 파일은 화면에서만 받는다
registerHooks({ load: (url, ctx, next) => (/\.(glb|bin|webp)(\?|$)/.test(url) ? { format: 'module', source: 'export default ""', shortCircuit: true } : next(url, ctx)) });
const { View } = await import('../src/game/view.ts');
const { Crates } = await import('../src/game/crate.ts');
const { TINT } = await import('../src/game/fx.ts');
const { Climb, LAST } = await import('../src/climb/climb.ts');
const { Tour } = await import('../src/climb/tour.ts');
const { Texture, Vector3 } = await import('three');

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

/** 단계 하나를 화면과 함께 @param {InstanceType<typeof View>} view @param {number} no @param {number} seed */
function lay(view, no, seed) {
  const c = new Climb(no, seed);
  /** 그림에 닿은 빛의 수 */
  const lights = { n: 0 };
  view.flock.goals = {
    at: new Map(c.goals.map(({ k }, i) => [k, new Vector3(0.06 * i - 0.06, 0.05, -0.26)])),
    need: (k) => c.need(k),
    got: (k) => void (c.got(k) && lights.n++),
  };
  view.reset(true);
  return { c, lights };
}
/** @param {InstanceType<typeof View>} view @param {InstanceType<typeof Climb>} c */
function climb(view, c) {
  const b = c.board;
  view.hear(b, c.beat());
  view.step(b, 0, dt);
  c.even((k) => view.flock.flying(k));
  const shown = view.flock.shown();
  assert.equal(shown.length, b.cells.filter((p) => p && p.st !== 'gone').length, '판에 있는 동물은 모두, 한 번씩만 보인다');
  assert.deepEqual(view.crates.shown().map((q) => [q.at, q.left]).sort((p, q) => (p[0] ?? 0) - (q[0] ?? 0)), b.box.flatMap((n, at) => (n ? [[at, n]] : [])), '상자는 맞은 그 박에 규칙과 같다');
  for (const s of shown) {
    assert.ok(Number.isFinite(s.x + s.y + s.up), '자리가 숫자다');
    // 상자에 묻히거나 뚫고 지나가지 않는다: 걸친 동안은 언제나 그 위에
    for (const q of view.crates.standing()) if (Math.max(Math.abs(q.x - s.x), Math.abs(q.y - s.y)) < 0.6) assert.ok(s.up > Crates.high - 0.004, `${c.no}단계 상자 ${q.at}에 ${s.k} ${s.x.toFixed(2)},${s.y.toFixed(2)} 높이 ${s.up.toFixed(4)}`);
  }
}
/** @param {InstanceType<typeof View>} view @param {InstanceType<typeof Climb>} c */
function calm(view, c) {
  let n = 0;
  while (!c.board.still || view.acts || view.flock.souls.length || view.leaves.busy) {
    climb(view, c);
    assert.ok(++n < 60 * 40, '언젠가는 멈춘다');
  }
  for (let i = 0; i < 3; i++) climb(view, c);
  assert.deepEqual(view.differs(c.board), []);
  assert.ok(c.shown, '빛이 다 닿으면 화면의 숫자가 규칙과 같다');
}

test('단계 깨기: 상자와 낙엽과 목표의 숫자까지, 보이는 판이 규칙의 판과 같다', () => {
  const rnd = dice(17);
  const view = new View();
  const over = { won: 0, lost: 0 };
  let [lights, opened, bared] = [0, 0, 0];
  for (let no = 1; no <= LAST; no++) {
    const { c, lights: l } = lay(view, no, no * 31);
    const b = c.board;
    assert.deepEqual(c.goals.map((g) => g.left > 0), c.goals.map(() => true));
    const [boxes, leaves] = [b.box.filter(Boolean).length, b.cells.filter((p) => p?.leaf).length];
    // 둘에 하나는 횟수를 넉넉히: 끝까지 깨 보게
    if (no % 2) b.left = 60;
    for (let i = Math.floor(rnd() * 90); i > 0; i--) climb(view, c);
    let n = 0;
    while (!c.over && n++ < 400) {
      const { swaps, taps } = moves(b);
      if (c.open && taps.length && rnd() < 0.5) tap(b, taps[Math.floor(rnd() * taps.length)] ?? 0);
      else if (c.open && swaps.length) {
        const [from, to] = swaps[Math.floor(rnd() * swaps.length)] ?? [0, 1];
        swap(b, from, to);
      }
      if (rnd() < 0.4) calm(view, c);
      else for (let i = Math.floor(rnd() * 40); i > 0; i--) climb(view, c);
    }
    assert.ok(c.over, `${no}단계가 끝났다`);
    if (c.over === 'lost') view.flock.wonder();
    calm(view, c);
    over[c.over]++;
    lights += l.n;
    opened += boxes - b.box.filter(Boolean).length;
    bared += leaves - b.cells.filter((p) => p?.leaf).length;
    if (c.over === 'won') assert.ok(c.goals.every((g) => g.left === 0));
  }
  assert.ok(over.won >= 8 && over.lost >= 4, `이긴 판 ${over.won}, 진 판 ${over.lost}`);
  assert.ok(lights > 400 && opened > 40 && bared > 80, `닿은 빛 ${lights}, 열린 상자 ${opened}, 날아간 낙엽 ${bared}`);
});

test('아이템을 끼우면 보이던 판은 그대로이고 그 칸만 바뀌어, 규칙의 판과 같다', () => {
  const view = new View();
  // 다 내려앉은 다음에 누르기도, 떨어지는 도중에 누르기도 한다
  for (let no = 6; no <= LAST; no++)
    for (const [i, wait] of [0, 7, 40, 600].entries()) {
      const { c } = lay(view, no, no * 31 + wait);
      for (let i = 0; i < wait; i++) climb(view, c);
      const used = SPECIALS.filter((_, i) => i !== no % 4);
      const d = c.join(used);
      assert.equal(d.board.tick, c.board.tick);
      const put = new Map(d.guests.map((g) => [g.at, g.k]));
      assert.deepEqual(new Set(put.values()), new Set(used), `${no}단계 ${wait}박`);
      d.board.cells.forEach((p, at) => {
        const q = c.board.cells[at];
        assert.equal(p?.id, q?.id);
        assert.equal(p?.k, put.get(at) ?? q?.k, `${no}단계 ${at}번 칸`);
      });
      assert.deepEqual([d.board.box, d.left, d.goals], [c.board.box, c.left, c.goals]);
      if (i !== no % 4) continue; // 끝까지 놀아 보는 것은 단계마다 하나씩
      view.hear(d.board, d.guests.map(({ k, id, at }) => ({ e: 'born', id, at, k, d: d.board.cells[at]?.d ?? 'h', ch: 1 })));
      for (let i = 0; i < 30; i++) climb(view, d);
      calm(view, d);
      // 끼운 것을 톡-톡으로 써 본다
      const at = d.guests[0]?.at ?? -1;
      if (d.board.cells[at] && tap(d.board, at)) calm(view, d);
    }
});

test('아이템으로 끼운 동물의 자리만 민트빛이고, 부르면 사라지고, 횟수는 안 준다', () => {
  const view = new View();
  /** 테두리가 민트빛인 칸들 */
  const mint = () => {
    const lip = /** @type {any} */ (view.ground).lip;
    return Array.from({ length: 56 }, (_, c) => c).filter((c) => lip[c * 4 + 3] > 0.1 && TINT.mint.every((v, i) => Math.abs(v - lip[c * 4 + i]) < 1e-4));
  };
  const { c } = lay(view, 1, 77);
  calm(view, c);
  const d = c.join(['tiger', 'dragon', 'fox']);
  // 놀이 중에 생긴 것은 제 빛깔의 자리에
  const own = d.board.cells.findIndex((p) => p && !isSpecial(p.k));
  place(d.board, own, 'phoenix');
  view.step(d.board, 0, dt);
  assert.deepEqual(mint(), d.guests.map((g) => g.at).sort((a, b) => a - b));
  const [left, at] = [d.left, d.guests.find((g) => g.k === 'tiger')?.at ?? -1];
  const { id } = d.board.cells[at] ?? {};
  assert.ok(tap(d.board, at));
  assert.equal(d.left, left);
  calm(view, d);
  assert.ok(!d.board.cells.some((p) => p?.id === id));
  assert.deepEqual(mint(), d.board.cells.flatMap((p, i) => (p?.item ? [i] : [])));
});

test('단계 깨기: 한창일 때 다음 단계로 넘어가도 앞 판의 상자와 빛이 남지 않는다', () => {
  const view = new View();
  const rnd = dice(41);
  for (let i = 0; i < 24; i++) {
    const { c } = lay(view, 21 + (i % 10), i);
    assert.deepEqual([view.acts, view.flock.souls.length], [0, 0]);
    for (let k = 0; k < 80; k++) climb(view, c);
    const at = c.board.cells.findIndex((p, q) => p && !p.leaf && c.board.cells[q + 1] && !c.board.cells[q + 1]?.leaf && q % 7 < 6);
    place(c.board, at, SPECIALS[i % 4] ?? 'fox');
    place(c.board, at + 1, SPECIALS[(i >> 2) % 4] ?? 'fox');
    swap(c.board, at, at + 1);
    for (let k = Math.floor(rnd() * 110); k > 0; k--) climb(view, c);
  }
  // 끝없이로 돌아오면 상자도 목표도 없다
  view.flock.goals = null;
  view.reset();
  const b = createBoard(4, true);
  settle(view, b);
  assert.equal(view.crates.any, false);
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

test('튜토리얼: 과가 바뀌어도 보이는 판이 규칙의 판과 같고, 손가락은 시킨 칸 위에 있다', () => {
  const view = new View();
  view.guide.mesh.material.map = new Texture(); // 손 그림은 화면에서만 그린다
  const t = new Tour();
  view.reset();
  let [n, asked, seen] = [0, 0, 0];
  while (!t.over) {
    assert.ok(++n < 60 * 90);
    view.hear(t.board, t.beat());
    if (t.update(dt)) view.reset(true);
    const w = t.want;
    if (!view.guide.at(w)) view.guide.point(w && { ...w, shape: t.shape() });
    view.step(t.board, 0, dt);
    assert.deepEqual(view.differs(t.board).length && t.board.still && !view.acts && !view.flock.souls.length ? view.differs(t.board) : [], []);
    assert.equal(view.guide.on, !!w);
    const { mesh } = view.guide;
    if (mesh.visible) {
      seen++;
      assert.ok(w);
      const at = [w.a, w.b < 0 ? w.a : w.b].map((c) => new Vector3(...view.guide.over(c)));
      const near = Math.min(...at.map((v) => Math.hypot(v.x - mesh.position.x, v.z - mesh.position.z)));
      assert.ok(near <= at[0].distanceTo(at[1]) / 2 + 0.006, `손가락이 ${near}만큼 벗어났다`);
    }
    if (!w) asked = 0;
    else if (++asked === 200) w.b < 0 ? tap(t.board, w.a) : swap(t.board, w.a, w.b);
  }
  assert.ok(seen > 600);
});
