// 혼합현실의 손: 판의 크기, 기울기, 돌린 각도가 어떻든 손끝과 광선이 바란 칸을 짚고, 민 쪽으로 밀리는가.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import './three-here.mjs';

const { Vector3 } = await import('three');
const { Table, board } = await import('../../shared/table/index.ts');
const { BOARD, CELL, COLS, HALF_D, HALF_W, ROWS } = await import('../src/dragon/numbers.ts');
const { Drag, REACH, pointed, under } = await import('../src/game/xr/aim.ts');
const { Hands } = await import('../src/hands.ts');
const { createBoard } = await import('../src/sim/board.js');
const { W } = await import('../src/sim/kinds.js');

const SHAPE = board(2 * (HALF_W + BOARD.rim), 2 * (HALF_D + BOARD.rim), BOARD.top);
const EYE = new Vector3(0, 1.15, 0);
/** @param {number} size @param {number} tilt @param {number} spin @param {number} yaw */
function table(size, tilt, spin, yaw) {
  const t = new Table(SHAPE);
  t.bar.set(0.05, 0.69, -0.35);
  t.size = size;
  t.tilt = (tilt * Math.PI) / 180;
  t.spin = (spin * Math.PI) / 180;
  t.yaw = (yaw * Math.PI) / 180;
  t.update();
  return t;
}
const TABLES = [0.5, 1, 2.5].flatMap((s) => [0, 20, 45].flatMap((tilt) => [0, 90, 180, -30].map((spin) => /** @type {const} */ ([s, tilt, spin, spin / 6]))));
/** 칸 (x, y)의 몸 높이에서 방의 자리로 */
const spot = (/** @type {InstanceType<typeof Table>} */ t, /** @type {number} */ x, /** @type {number} */ y, up = 0.02) => t.toRoom(new Vector3((x - (COLS - 1) / 2) * CELL, BOARD.top + up, (y - (ROWS - 1) / 2) * CELL));
/** @returns {any} */
const hand = (/** @type {InstanceType<typeof Vector3>} */ p, d = new Vector3(0, -1, 0)) => ({ kind: 'hand', tracked: true, px: p.x, py: p.y, pz: p.z, mx: p.x, my: p.y, mz: p.z, aims: true, ox: p.x, oy: p.y, oz: p.z, dx: d.x, dy: d.y, dz: d.z });

test('손끝 밑의 칸과 광선이 가리키는 칸', () => {
  for (const pose of TABLES) {
    const t = table(...pose);
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++) {
        const at = spot(t, x, y);
        const near = under(t, hand(at));
        assert.ok(near && Math.hypot(near.x - x, near.y - y) < 1e-6, `손끝 ${pose} ${x},${y}`);
        const far = pointed(t, hand(EYE, at.clone().sub(EYE).normalize()));
        // 판의 뒤에서는 가리킬 수 없다
        if (t.toField(EYE.clone()).y > BOARD.top + 0.02) assert.ok(far && Math.hypot(far.x - x, far.y - y) < 1e-6, `광선 ${pose} ${x},${y}`);
      }
  }
});

test('판의 밖과 너무 높은 손끝은 아무것도 짚지 않는다', () => {
  for (const pose of TABLES) {
    const t = table(...pose);
    assert.equal(under(t, hand(spot(t, -0.8, 3))), null);
    assert.equal(under(t, hand(spot(t, 3, ROWS - 0.2))), null);
    assert.equal(under(t, hand(spot(t, 3, 3, (REACH.high + 0.03) / t.scale))), null);
  }
});

test('보이는 만큼 밀면 어느 크기에서나 그 이웃 쪽으로', () => {
  for (const pose of TABLES) {
    const t = table(...pose);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = hand(spot(t, 3, 3));
      const from = under(t, a);
      assert.ok(from);
      const [x, y] = new Drag(t, a, from).at(hand(spot(t, 3 + dx, 3 + dy)));
      const main = dx ? (x - 3) * dx : (y - 3) * dy;
      const side = dx ? y - 3 : x - 3;
      assert.ok(main > 0.5 && Math.abs(side) < 1e-6, `${pose} (${dx},${dy}) → ${x - 3}, ${y - 3}`);
    }
  }
});

test('꼬집은 손가락이 오므라드는 동안 흐른 만큼은 밀지 않은 것', () => {
  const t = table(1, 0, 0, 0);
  const a = hand(spot(t, 3, 3));
  const from = under(t, a);
  assert.ok(from);
  const drag = new Drag(t, a, from);
  const b = hand(spot(t, 3.4, 3));
  drag.settle(b);
  assert.deepEqual(drag.at(b), [from.x, from.y]);
});

test('상자는 어느 크기와 기울기에서도 그 칸이 짚이고, 그쪽으로 밀어도 아무것도 안 움직이고, 횟수도 안 준다', () => {
  for (const pose of TABLES) {
    const t = table(...pose);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const b = createBoard(5);
      const at = 3 * W + 3;
      b.box[at] = 1;
      b.cells[at] = null;
      b.left = 9;
      // 상자의 옆면이나 뚜껑의 높이를 꼬집어도 그 칸
      for (const up of [0.01, 0.03]) {
        const on = under(t, hand(spot(t, 3, 3, up)));
        assert.ok(on && Math.round(on.x) === 3 && Math.round(on.y) === 3, `${pose} 높이 ${up}`);
      }
      const from = under(t, hand(spot(t, 3 - dx, 3 - dy)));
      const to = under(t, hand(spot(t, 3 - dx * 0.2, 3 - dy * 0.2)));
      assert.ok(from && to);
      const hands = new Hands();
      /** @type {number[]} */
      const box = [];
      let gone = 0;
      hands.onBox = (c) => box.push(c);
      hands.onGo = () => gone++;
      const before = JSON.stringify([b.cells, b.box, b.left]);
      hands.down(100, b.cells[(3 - dy) * W + 3 - dx]?.id ?? 0, from.x, from.y);
      hands.move(100, to.x, to.y);
      hands.up(b, 100);
      hands.tick(b, 1 / 60);
      assert.deepEqual([box, gone, hands.held], [[at], 0, null], `${pose} ${dx},${dy}`);
      // 상자를 잡고 밀어도 (잡히는 동물이 없다)
      hands.down(100, 0, 3, 3);
      hands.move(100, 3 + dx, 3 + dy);
      hands.up(b, 100);
      hands.tick(b, 1 / 60);
      assert.equal(JSON.stringify([b.cells, b.box, b.left]), before);
    }
  }
});

test('낙엽을 덮은 동물은 짚이지만 밀리지 않고, 알려 준다. 곁의 동물은 덮인 쪽으로만 못 간다', () => {
  for (const pose of TABLES) {
    const t = table(...pose);
    // (3, 3)이 덮였다. 네 이웃에서 그쪽으로, 그리고 그 자리에서 네 쪽으로
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      // 덮인 것을, 덮인 쪽으로, 덮인 것의 반대쪽으로
      for (const [x, y, free] of /** @type {const} */ ([[3, 3, false], [3 - dx, 3 - dy, false], [3 + dx, 3 + dy, true]])) {
        const b = createBoard(5);
        const covered = b.cells[3 * W + 3];
        assert.ok(covered);
        covered.leaf = 700;
        const hands = new Hands();
        /** @type {number[]} */
        const stuck = [];
        /** @type {number[]} */
        const gone = [];
        hands.onStuck = (id) => stuck.push(id);
        hands.onGo = (id) => gone.push(id);
        const from = under(t, hand(spot(t, x, y)));
        assert.ok(from);
        const c = Math.round(from.y) * W + Math.round(from.x);
        assert.equal(c, y * W + x, '덮여 있어도 그 칸이 짚인다');
        const to = under(t, hand(spot(t, x + dx * 0.8, y + dy * 0.8)));
        assert.ok(to);
        hands.down(100, b.cells[c]?.id ?? 0, from.x, from.y);
        hands.move(100, to.x, to.y);
        hands.up(b, 100);
        const before = JSON.stringify(b.cells);
        hands.tick(b, 1 / 60);
        assert.deepEqual(stuck, free ? [] : [covered.id], `${pose} ${x},${y} → ${dx},${dy}`);
        assert.equal(JSON.stringify(b.cells) === before, !free, '덮인 것이 끼면 아무것도 안 움직인다');
        assert.equal(gone.length, free ? 1 : 0);
        assert.equal(hands.held, null);
      }
    }
    // 톡 눌러도 고르지 않는다
    const b = createBoard(5);
    const p = b.cells[24];
    assert.ok(p);
    p.leaf = 700;
    const hands = new Hands();
    let n = 0;
    hands.onStuck = () => n++;
    hands.down(100, p.id, 3, 3);
    hands.up(b, 100);
    assert.deepEqual([hands.chosen, n], [0, 1]);
  }
});

/** 글과 그림이 어떻게 보이는지는 안 본다: 무엇이든 받아 주는 종이 */
const paper = () => new Proxy({ measureText: (/** @type {string} */ s) => ({ width: s.length * 20 }), createRadialGradient: () => ({ addColorStop() {} }) }, { get: (o, k) => /** @type {any} */ (o)[k] ?? (() => {}), set: () => true });
/** @returns {any} */
const icons = { version: 1, get: () => ({}), part: () => ({}) };
const TIGHT = 0.004;

test('안경 안의 쪽지: 보이는 아이템과 상자를 광선으로도 손끝으로도 바로 고르고, 못 고르는 것은 안 짚인다', async () => {
  Object.assign(globalThis, { document: { createElement: () => ({ getContext: paper }) } });
  const { Signs } = await import('../src/game/xr/signs.ts');
  const { Prize } = await import('../src/climb/pack.ts');
  const signs = new Signs();
  /** @type {import('../src/climb/pack.ts').Chip[]} */
  const chips = [{ k: 'tiger', n: 12, on: true, off: false }, { k: 'dragon', n: 1, on: true, off: false }, { k: 'phoenix', n: 3, on: false, off: true }, { k: 'fox', n: 2, on: true, off: false }];
  const yes = { label: '시작', off: false };
  /** @type {any} */
  const goals = [{ k: 'box', left: 23, beat: 0 }, { k: 'leaf', left: 9, beat: 0 }, { k: 'dragon', left: 2, beat: 0 }];
  const prize = new Prize();
  prize.show({ no: 9, in: ['tiger', 'dragon', 'tiger'] });
  const opened = new Prize();
  Object.assign(opened, { gift: prize.gift, picked: 1, k: 'dragon', t: 0.3 });
  /** @type {[string, any, string[], string[]][]} */
  const cards = [
    ['시작', { title: '30단계', rows: [], goals, moves: 16, soft: true, pack: { say: '아이템을 쓸까요?', chips, use: true }, yes, no: '나가기' }, ['use-tiger', 'use-dragon', 'use-fox', 'again', 'quit'], ['use-phoenix']],
    ['받은 것', { title: '아이템을 받았어요!', rows: [], pack: { say: '깬 단계만큼 드려요', chips, use: false }, yes, no: '나가기' }, ['again', 'quit'], ['use-tiger', 'use-phoenix']],
    ['상자', { title: '9단계 완료!', rows: [], prize, yes, no: '나가기' }, ['box-0', 'box-1', 'box-2', 'again', 'quit'], []],
    ['연 상자', { title: '9단계 완료!', rows: [], prize: opened, yes, no: '나가기' }, ['again', 'quit'], ['box-0', 'box-1', 'box-2']],
    ['아이템이 없으면', { title: '3단계', rows: [], goals, moves: 16, soft: true, yes, no: '나가기' }, ['again', 'quit'], ['use-tiger', 'box-0']],
  ];
  const climb = /** @type {any} */ ({ no: 9 });
  for (const pose of TABLES) {
    const t = table(...pose);
    t.version = (t.version ?? 0) + Math.random();
    signs.lay(t, EYE, 'climb');
    for (const [name, card, can, not] of cards) {
      signs.update({ count: 0, again: '', help: '', sound: '', quit: '', tip: '', match: null, mini: null, climb, tour: null, helped: false, icons, card }, '');
      const seen = new Map();
      for (const id of /** @type {any[]} */ (can)) {
        const at = signs.centre(id, new Vector3(9, 9, 9));
        assert.ok(at.x < 9, `${name} ${id}`);
        assert.equal(signs.ray(EYE, at.clone().sub(EYE).normalize(), TIGHT), id, `${name} ${pose} 광선`);
        assert.equal(signs.touch(at, 0.02), id, `${name} ${pose} 손끝`);
        for (const [other, p] of seen) assert.ok(p.distanceTo(at) > 0.045, `${name}: ${id}와 ${other}가 너무 가깝다`);
        seen.set(id, at);
      }
      for (const id of /** @type {any[]} */ (not)) assert.equal(signs.centre(id, new Vector3(9, 9, 9)).x, 9, `${name} ${id}`);
    }
  }
});

test('안경 안에서 아이템과 상자는 한 번에 골라지고, 다시와 나가기만 한 번 더 묻는다', async () => {
  const { Mixed } = await import('../src/game/xr/mixed.ts');
  /** @type {string[]} */
  const did = [];
  const host = { card: null, match: null, count: 5, press: (/** @type {string} */ id) => did.push(id), use: (/** @type {string} */ k) => did.push(`쓴다 ${k}`), unbox: (/** @type {number} */ i) => did.push(`연다 ${i}`) };
  const m = /** @type {any} */ ({ host, sure: { id: '', until: 0 }, time: 1 });
  const press = (/** @type {any} */ id) => Mixed.prototype.press.call(m, id);
  press('use-fox');
  press('use-tiger');
  press('box-2');
  assert.deepEqual(did, ['쓴다 fox', '쓴다 tiger', '연다 2']);
  press('again');
  assert.equal(did.length, 3);
  press('again');
  assert.equal(did[3], 'again');
});
