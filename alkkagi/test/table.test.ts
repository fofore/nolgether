// 두 손으로 판 잡기(shared/table)의 셈: 잡은 곳이 손에 붙어 있는지, 멈추는 끝, 한 손, 톡톡, 테두리의 안과 밖.
import './three-here.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';

const { DEG, Table } = await import('../../shared/table/table.ts');
const { TwoHands } = await import('../../shared/table/two-hands.ts');
const { Rim, RimSpot } = await import('../../shared/table/rim.ts');
const { board, round } = await import('../../shared/table/shape.ts');

const near = (a: number, b: number, e = 1e-6): void => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const head = new Vector3(0, 1.15, 0);
const make = (shape = board(0.5, 0.5, 0.055)) => {
  const seen = { clapped: 0 };
  const table = new Table(shape);
  const hands = new TwoHands(table, { notch() {}, clapped: () => seen.clapped++, settled() {} });
  hands.place(head, 0, -1, { ahead: 0.52, below: 0.44, lowest: 0.25 });
  return { table, hands, seen };
};

test('판을 놓으면 가운데가 앞, 바닥이 아래', () => {
  const { table } = make();
  near(table.centre.z, -0.52);
  near(table.centre.y, 0.71);
});

test('어떤 크기와 각도에서도 방 → 판 → 방이 제자리이고, 앞자리는 그대로', () => {
  const { table } = make();
  const bar = table.bar.clone();
  for (const [size, tilt, spin] of [[0.5, 0, 0], [2.5, 45, 30], [1.3, 20, -120]] as const) {
    table.setSize(size);
    table.setTilt(tilt * DEG);
    table.setSpin(spin * DEG);
    table.update();
    const v = table.toRoom(table.toField(new Vector3(0.1, 0.9, -0.3)));
    near(v.distanceTo(new Vector3(0.1, 0.9, -0.3)), 0, 1e-9);
    assert.ok(table.bar.equals(bar));
    // 판의 어느 점도 앞자리보다 낮아지지 않는다: 책상에 파묻히지 않는다
    for (const x of [-0.25, 0.25]) for (const z of [-0.25, 0.25]) assert.ok(table.toRoom(new Vector3(x, 0, z)).y > bar.y - 1e-9);
  }
});

test('한 손은 아무리 끌어도 그대로, 두 손은 잡은 곳이 손에 붙어 있다', () => {
  const { table, hands } = make();
  const [l, r] = [table.toRoom(new Vector3(-0.25, 0.055, 0)), table.toRoom(new Vector3(0.25, 0.055, 0))];
  const v = table.version;
  hands.grab(0, 'hand', 0, l, l, true);
  hands.move(0, 1, 1, 1);
  assert.equal(table.version, v);
  hands.move(0, l.x, l.y, l.z);
  hands.grab(1, 'hand', 0.1, r, r, true);
  const [L, R] = [new Vector3(-0.4, 0.8, -0.45), new Vector3(0.38, 0.8, -0.5)];
  for (let i = 1; i <= 90; i++) {
    const k = Math.min(1, i / 60);
    const [a, b] = [l.clone().lerp(L, k), r.clone().lerp(R, k)];
    hands.move(0, a.x, a.y, a.z);
    hands.move(1, b.x, b.y, b.z);
    hands.tick(1 / 72, head);
  }
  assert.ok(table.size > 1.4 && table.size < 1.7, `${table.size}`);
  assert.ok(hands.spot(0, new Vector3()).distanceTo(L) < 0.03);
  assert.ok(hands.spot(1, new Vector3()).distanceTo(R) < 0.03);
});

test('크기는 50~250%, 기울기는 0~45도에서 멈춘다', () => {
  const { table } = make();
  for (const [v, want] of [[9, 2.5], [0.1, 0.5]] as const) {
    table.setSize(v);
    assert.equal(table.size, want);
  }
  table.setTilt(2);
  near(table.tilt / DEG, 45);
  table.setTilt(-1);
  assert.equal(table.tilt, 0);
});

test('두 손으로 함께 톡톡 해야 처음으로, 천천히 두 번은 아니다', () => {
  const { table, hands, seen } = make();
  const [l, r] = [table.toRoom(new Vector3(-0.25, 0.055, 0)), table.toRoom(new Vector3(0.25, 0.055, 0))];
  const tap = (t: number): void => {
    hands.grab(0, 'hand', t, l, l, true);
    hands.grab(1, 'hand', t + 0.02, r, r, true);
    hands.drop(0, t + 0.12, true);
    hands.drop(1, t + 0.14, true);
  };
  tap(1);
  assert.equal(seen.clapped, 0);
  tap(1.3);
  assert.equal(seen.clapped, 1);
  tap(5);
  tap(6.5);
  assert.equal(seen.clapped, 1);
});

test('테두리: 옆면도 잡히고, 안쪽 위는 판 위', () => {
  for (const [size, tilt] of [[1, 0], [0.5, 30], [2.5, 45]] as const) {
    const { table } = make();
    table.setSize(size);
    table.setTilt(tilt * DEG);
    table.update();
    const rim = new Rim();
    rim.lay(table);
    const spot = new RimSpot();
    const at = (x: number, y: number, z: number): [number, number, number] => table.toRoom(new Vector3(x, y, z)).toArray();
    near(rim.near(...at(0.25, 0.02, 0), spot), 0, 1e-6); // 옆면
    near(rim.near(...at(0.1, 0.055, 0.25), spot), 0, 1e-6);
    assert.ok(rim.over(...at(0.1, 0.06, 0.1), 0.02, -0.05, 0.15));
    assert.ok(!rim.over(...at(0.249, 0.06, 0), 0.02, -0.05, 0.15)); // 끝
    assert.ok(!rim.over(...at(0.4, 0.06, 0), 0.02, -0.05, 0.15)); // 밖
  }
});

test('바구니: 높은 둥근 테두리', () => {
  const { table } = make(round(0.25, 0.2, 0.45, 0.8));
  const rim = new Rim();
  rim.lay(table);
  const spot = new RimSpot();
  const v = table.toRoom(new Vector3(0, 0.45, 0.2));
  near(rim.near(v.x, v.y, v.z, spot), 0, 1e-3);
  const low = table.toRoom(new Vector3(0, 0.1, 0.2)); // 옆면 아래는 테두리가 아니다
  assert.ok(rim.near(low.x, low.y, low.z, spot) > 0.3);
  const mid = table.toRoom(new Vector3(0, 0.45, 0));
  assert.ok(rim.over(mid.x, mid.y, mid.z, 0.02, -0.05, 0.15));
});
