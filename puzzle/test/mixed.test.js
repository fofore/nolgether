// 혼합현실의 손: 판의 크기, 기울기, 돌린 각도가 어떻든 손끝과 광선이 바란 칸을 짚고, 민 쪽으로 밀리는가.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import './three-here.mjs';

const { Vector3 } = await import('three');
const { Table, board } = await import('../../shared/table/index.ts');
const { BOARD, CELL, COLS, HALF_D, HALF_W, ROWS } = await import('../src/dragon/numbers.ts');
const { Drag, REACH, pointed, under } = await import('../src/game/xr/aim.ts');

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
