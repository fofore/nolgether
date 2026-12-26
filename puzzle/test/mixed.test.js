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
