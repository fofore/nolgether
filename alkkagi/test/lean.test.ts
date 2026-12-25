// 뒤로 눕는 것(shared/table의 tilt: [-45, 0]): 앞이 트이고 서 있는 바구니. 판의 [0, 45]는 그대로인지도 함께.
import './three-here.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';

const { DEG, Table } = await import('../../shared/table/table.ts');
const { TwoHands } = await import('../../shared/table/two-hands.ts');
const { board, loop } = await import('../../shared/table/shape.ts');

type P = [number, number, number];
const near = (a: number, b: number, e = 1e-6): void => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const head = new Vector3(0, 1.15, 0);

/** 동물 낮잠의 바구니처럼: 밧줄이 트인 앞을 아래에서 옆으로 타고 올라가 위의 뒤쪽을 돈다 (미터). 가운데의 바닥이 0 */
const half: P[] = [[0.17, 0.1, 0.06], [0.17, 0.2, 0.06], [0.17, 0.33, 0.06], [0.16, 0.38, 0.03], [0.16, 0.38, -0.04], [0.1, 0.38, -0.09]];
const rope: P[] = [[0, 0.02, 0.073], [0.12, 0.03, 0.065], ...half, [0, 0.38, -0.09], ...half.toReversed().map(([x, y, z]): P => [-x, y, z]), [-0.12, 0.03, 0.065]];
const foot: P[] = [[-0.17, 0, 0.07], [0.17, 0, 0.07], [0.17, 0, -0.1], [-0.17, 0, -0.1]];
/** 엮은 겉의 배가 바닥보다 조금 나와 있다 */
const belly: P[] = [[-0.19, 0.15, 0], [0.19, 0.15, 0], [0, 0.15, -0.115]];
const basket = { rim: loop(rope), drop: 0, body: new Float32Array([...rope, ...foot, ...belly].flat()) };

const make = (shape = basket, range: readonly [number, number] = [-45, 0]) => {
  const seen = { notch: 0, clapped: 0 };
  const table = new Table(shape, 1, range);
  const hands = new TwoHands(table, { notch: () => seen.notch++, clapped: () => seen.clapped++, settled() {} });
  hands.place(head, 0, -1, { ahead: 0.56, below: 0.46, lowest: 0.25 });
  /** 두 손으로 잡고(놀이의 자리) 방에서 옮긴다. go(k)는 두 손이 움직인 길이 */
  const drag = (l: P, r: P, go: (k: number) => readonly [P, P], kind: 'hand' | 'controller' = 'hand'): number => {
    const from = [l, r].map((p) => table.toRoom(new Vector3(...p)));
    const at = from.map((p) => p.clone());
    from.forEach((p, i) => hands.grab(i, kind, 0, p, p, true));
    for (let i = 1; i <= 150; i++) {
      const by = go(Math.min(1, i / 60));
      by.forEach((d, h) => {
        at[h]!.copy(from[h]!).add(new Vector3(...d));
        hands.move(h, at[h]!.x, at[h]!.y, at[h]!.z);
      });
      hands.tick(1 / 72, head);
    }
    const off = Math.max(...[0, 1].map((h) => hands.spot(h, new Vector3()).distanceTo(at[h]!)));
    for (const h of [0, 1]) hands.drop(h, 3, true);
    return off;
  };
  return { table, hands, seen, drag };
};
const L: P = [-0.17, 0.2, 0.06];
const R: P = [0.17, 0.2, 0.06];

test('폭: 안 적으면 0~45도, 바구니는 -45~0도. 벗어난 값은 가까운 끝으로', () => {
  for (const [range, low, high, way] of [[undefined, 0, 45, 1], [[-45, 0], -45, 0, -1], [[-20, 45], -20, 45, 1]] as const) {
    const table = new Table(board(0.5, 0.5, 0.055), 1, range);
    table.setTilt(9);
    near(table.tilt / DEG, high);
    table.setTilt(-9);
    near(table.tilt / DEG, low);
    assert.equal(table.way, way);
  }
});

test('뒤로 누우면 앞이 위를 보고, 바닥의 뒤 끝은 그 자리에, 아무것도 책상에 안 파묻힌다', () => {
  for (const size of [0.5, 1, 2.5])
    for (const spin of [0, 30, -100]) {
      const { table } = make();
      table.setSize(size);
      table.setSpin(spin * DEG);
      table.update();
      const { bar } = table;
      const corners = foot.map((p) => table.toRoom(new Vector3(...p)));
      const back = Math.min(...corners.map((p) => p.z));
      const flat = table.centre.clone();
      table.setTilt(-1e-7);
      table.update();
      near(table.centre.distanceTo(flat), 0, 1e-6); // 0도에서 툭 튀지 않는다
      for (const tilt of [-10, -25, -45]) {
        table.setTilt(tilt * DEG);
        table.update();
        const all: Vector3[] = [];
        for (let i = 0; i < basket.body.length; i += 3) all.push(table.toRoom(new Vector3().fromArray(basket.body, i)));
        const low = Math.min(...all.map((p) => p.y));
        near(low, bar.y, 1e-6);
        const heel = foot.map((p) => table.toRoom(new Vector3(...p))).reduce((a, b) => (b.y < a.y ? b : a));
        near(heel.z, back, 1e-6);
        assert.ok(heel.y < bar.y + 0.012 * size);
        // 눈을 보던 쪽(앞자리가 보는 쪽)이 위를 본다
        assert.ok(new Vector3(0, 0, 1).applyAxisAngle(new Vector3(0, 1, 0), -table.spin).applyQuaternion(table.turn).y > 0.15);
      }
    }
});

test('둘레에 놓은 글은 누운 바구니와 함께 눕는다', () => {
  const { table } = make();
  table.setSize(1.5);
  table.setTilt(-30 * DEG);
  table.update();
  // 앞 끝(0.073)에서 뒤로 0.1, 위로 0.2
  near(table.around(new Vector3(), 0.05, 0.2, 0.1).distanceTo(table.toRoom(new Vector3(0.05 / 1.5, 0.2 / 1.5, basket.body[2]! - 0.1 / 1.5))), 0, 1e-6);
});

test('옆을 잡고 어느 손을 들어도 뒤로 눕고, 다시 내리면 선다. 판은 먼 쪽이 올라온다', () => {
  for (const hand of [0, 1]) {
    const up = (y: number): readonly [P, P] => (hand ? [[0, 0, 0], [0, y, 0]] : [[0, y, 0], [0, 0, 0]]);
    const a = make();
    a.drag(L, R, (k) => up(0.14 * k));
    assert.ok(a.table.tilt / DEG < -15 && a.table.tilt / DEG > -35, `${a.table.tilt / DEG}`);
    near(a.table.spin, 0, 1e-6); // 눕히기만 하고 돌아가지는 않는다
    const b = make();
    b.drag(L, R, (k) => up(0.14 * Math.sin(k * Math.PI)));
    near(b.table.tilt, 0, 0.06);
    const c = make();
    c.drag(L, R, (k) => up(0.5 * k));
    near(c.table.tilt / DEG, -45);
    near(c.table.spin, 0, 1e-6);
    // 두 손의 높이가 처음부터 달라도
    const e = make();
    e.drag([-0.17, 0.1, 0.06], [0.17, 0.33, 0.06], (k) => up(0.14 * k));
    near(e.table.tilt, a.table.tilt, 0.02);
    near(e.table.spin, 0, 1e-6);
    // 벌써 누운 것을 다시 잡아도 툭 돌지 않고, 더 눕기만 한다
    const g = make();
    g.table.setTilt(-20 * DEG);
    g.table.update();
    g.drag([-0.17, 0.1, 0.06], [0.17, 0.33, 0.06], (k) => up(0.08 * k));
    assert.ok(g.table.tilt / DEG < -28, `${g.table.tilt / DEG}`);
    near(g.table.spin, 0, 1e-6);
    // 처음 잡은 손이 다른 손을 기다리는 동안 조금 움직였어도
    const w = make();
    const [p, q] = [L, R].map((x) => w.table.toRoom(new Vector3(...x))) as [Vector3, Vector3];
    w.hands.grab(0, 'hand', 0, p, p, true);
    p.add(new Vector3(0, 0.02, 0.01));
    w.hands.move(0, p.x, p.y, p.z);
    w.hands.grab(1, 'hand', 0, q, q, true);
    for (let i = 1; i <= 150; i++) {
      const y = 0.14 * Math.min(1, i / 60);
      w.hands.move(0, p.x, p.y + (hand ? 0 : y), p.z);
      w.hands.move(1, q.x, q.y + (hand ? y : 0), q.z);
      w.hands.tick(1 / 72, head);
    }
    near(w.table.tilt, a.table.tilt, 0.02);
    const d = make(board(0.5, 0.5, 0.055), [0, 45]);
    d.drag([-0.25, 0.055, 0], [0.25, 0.055, 0], (k) => up(0.14 * k));
    near(d.table.tilt, -a.table.tilt, 1e-6);
  }
});

test('앞뒤나 위아래로 떨어진 두 곳을 잡으면 밧줄이 손을 따라온다', () => {
  // 왼손은 앞의 옆, 오른손은 위의 뒤쪽
  for (const [l, r] of [[[-0.17, 0.1, 0.06], [0.1, 0.38, -0.09]], [[-0.17, 0.33, 0.06], [0.16, 0.38, -0.07]]] as const) {
    const want = make();
    want.table.setTilt(-30 * DEG);
    want.table.update();
    const { table, drag } = make();
    const [a, b] = [l, r].map((p) => [table.toRoom(new Vector3(...p)), want.table.toRoom(new Vector3(...p))]) as [Vector3[], Vector3[]];
    // 30도 누웠을 때 두 곳이 있을 자리로 손을 옮긴다
    const off = drag([...l], [...r], (k) => [a[1]!.clone().sub(a[0]!).multiplyScalar(k).toArray(), b[1]!.clone().sub(b[0]!).multiplyScalar(k).toArray()], 'controller');
    near(table.tilt / DEG, -30, 2.5);
    near(table.size, 1, 0.03);
    assert.ok(off < 0.012, `${off}`);
  }
});

test('한쪽 옆의 위와 아래를 포개어 잡으면: 벌리면 커지기만, 위의 손을 뒤로 밀면 눕는다', () => {
  const [low, top]: [P, P] = [[0.17, 0.1, 0.06], [0.16, 0.38, 0.03]];
  const a = make();
  a.drag(low, top, (k) => [[0, 0, 0], [0, 0.1 * k, 0]]);
  assert.ok(a.table.size > 1.2);
  near(a.table.tilt, 0, 0.02);
  near(a.table.heading, 0, 0.02); // 앞자리가 플레이어를 바라보느라 도는 만큼은 거꾸로 돌아 있다
  for (const turned of [false, true]) {
    const b = make();
    const push = (k: number): readonly [P, P] => (turned ? [[0, 0, -0.14 * k], [0, 0, 0]] : [[0, 0, 0], [0, 0, -0.14 * k]]);
    b.drag(turned ? top : low, turned ? low : top, push);
    assert.ok(b.table.tilt / DEG < -20 && b.table.tilt / DEG > -35, `${b.table.tilt / DEG}`);
    near(b.table.heading, 0, 0.05);
  }
});

test('높이가 다른 두 곳을 잡고 돌리기만 하면 안 눕는다', () => {
  const { table, drag } = make();
  const [l, r]: [P, P] = [[-0.17, 0.1, 0.06], [0.17, 0.33, 0.06]];
  const arm = 0.17;
  const off = drag(l, r, (k) => {
    const a = 35 * DEG * k;
    const [x, z] = [arm - arm * Math.cos(a), arm * Math.sin(a)];
    return [[x, 0, z], [-x, 0, -z]];
  });
  near(table.tilt, 0, 1e-9);
  near(table.heading / DEG, 35, 5);
  assert.ok(off < 0.02, `${off}`);
});

test('스틱: 위로 밀면 뒤로 눕고, 아래로 밀면 0도에서 멈춘다. 양쪽으로 기울면 0도에서 쉰다', () => {
  const { table, hands, seen } = make();
  for (let i = 0; i < 150; i++) assert.equal(hands.stick(0, 0, 1, 1 / 72), 'tilt');
  near(table.tilt / DEG, -45);
  for (let i = 0; i < 150; i++) hands.stick(0, 0, -1, 1 / 72);
  assert.equal(Math.abs(table.tilt), 0);
  assert.equal(seen.notch, 1);
  const both = make(board(0.5, 0.5, 0.055), [-20, 45]);
  both.table.setTilt(5 * DEG);
  let still = 0;
  for (let i = 0; i < 150; i++) {
    both.hands.stick(0, 0, -1, 1 / 72);
    if (both.table.tilt === 0) still++;
  }
  assert.ok(still > 8);
  near(both.table.tilt / DEG, -20);
});

test('두 손으로 톡톡 하면 다시 선다. 저장한 값이 폭을 벗어나면 끝에서 멈추고, 글은 언제나 양수', async () => {
  // 글판을 그리는 척만 한다
  const g = new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : () => {}), set: () => true });
  Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => g }) } });
  const { TableGrip } = await import('../../shared/table/grip.ts');
  const grip = new TableGrip({ shape: basket, tilt: [-45, 0] });
  grip.place(head, 0, -1);
  for (const [saved, want] of [[-24, -24], [24, 0], [-80, -45], ['x', 0]] as const) {
    grip.restore({ size: 1, tilt: saved, turn: 0 });
    assert.deepEqual(grip.saved, { size: 1, tilt: want, turn: 0 });
  }
  grip.restore({ size: 1.4, tilt: -24, turn: 0 });
  assert.equal(grip['valueOf']('tilt'), '기울기 24도');
  grip.clapped();
  for (let i = 0; i < 90; i++) grip.tick(1 / 72, head);
  assert.deepEqual(grip.saved, { size: 1, tilt: 0, turn: 0 });
  // 판은 예전 그대로
  const flat = new TableGrip({ shape: board(0.5, 0.5, 0.055) });
  flat.restore({ size: 1, tilt: -24, turn: 0 });
  assert.equal(flat.saved.tilt, 0);
  flat.restore({ size: 1, tilt: 24, turn: 0 });
  assert.equal(flat['valueOf']('tilt'), '기울기 24도');
});
