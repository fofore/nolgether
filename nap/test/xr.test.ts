import { test } from 'node:test';
import assert from 'node:assert/strict';
import './three-here.mjs';
import { Vector3 } from 'three';
import { ANIMALS, BASKET } from '../src/numbers.js';
import { buildToy } from '../src/view/animals.ts';
import { CARRY, CELL } from '../src/xr/feel.ts';
import { above, beam, Carry, HOME, onBasket, toCell, touches } from '../src/xr/reach.ts';

// ../shared는 three-here가 길을 알려 준 다음에 불러야 three를 찾는다
const { DEG, Table } = await import('../../shared/table/index.ts');
const { Rim, RimSpot } = await import('../../shared/table/rim.ts');
const { gripShape } = await import('../src/xr/grip-shape.ts');

const FPS = 72;

test('떨리는 손: 멈춰서 고르면 놓을 칸이 거의 흔들리지 않는다', () => {
  const c = new Carry('hand', 0, 5, 5, true, false);
  let [lo, hi] = [Infinity, -Infinity];
  for (let i = 1; i <= 3 * FPS; i++) {
    const t = i / FPS;
    // 5Hz와 9Hz로 1.5mm씩 (0.05칸)
    const x = c.move(t, 5 + 0.05 * Math.sin(t * 31) + 0.05 * Math.sin(t * 57));
    if (t > 1) [lo, hi] = [Math.min(lo, x), Math.max(hi, x)];
  }
  assert.ok(hi - lo < 0.09, `흔들림 ${hi - lo}칸`);
});

test('빨리 옮겨도 금방 따라온다', () => {
  const c = new Carry('hand', 0, 2, 2, true, false);
  for (let i = 1; i <= FPS; i++) c.move(i / FPS, 2 + 6 * Math.min(1, i / 22)); // 0.3초 만에 6칸
  assert.ok(Math.abs(c.x - 8) < 0.05, `${c.x}`);
});

test('손가락이 펴지며 튀어도 보던 자리에 놓인다', () => {
  const c = new Carry('hand', 0, 5, 5, true, false);
  let t = 0;
  for (let i = 1; i <= FPS; i++) c.move((t = i / FPS), 5 + 2 * Math.min(1, i / 30));
  const seen = c.x;
  for (let i = 1; i <= 5; i++) c.move((t += 1 / FPS), 7 + i * 0.12); // 0.07초 동안 1.8cm
  assert.ok(Math.abs(c.release(t) - seen) < 0.03, `${c.release(t)} / ${seen}`);
  assert.ok(CARRY.lookback.hand >= 0.07);
});

test('동물을 바로 집으면 튀지 않고, 떨어진 데를 집으면 손으로 온다', () => {
  assert.equal(new Carry('hand', 0, 5.4, 5, true, false).x, 5);
  const c = new Carry('hand', 0, 8, 5, false, false);
  assert.ok(Math.abs(c.x - 5) < 0.01);
  for (let i = 1; i <= FPS / 2; i++) c.move(i / FPS, 8);
  assert.ok(Math.abs(c.x - 8) < 0.05, `${c.x}`);
});

test('어떤 크기와 기울기에서도 방 ↔ 칸이 맞고, 손끝이 동물에 닿는다', () => {
  const p = new Table(gripShape(), 1, [-45, 0]);
  for (const size of [0.5, 1, 2.5]) for (const tilt of [0, -20, -45]) for (const yaw of [-140, 0, 60]) {
    p.bar.set(0.2, 0.7, -0.5);
    p.setSize(size);
    p.setTilt(tilt * DEG);
    p.setSpin(yaw * DEG);
    p.update();
    const local = new Vector3((7 - BASKET.w / 2) * CELL, (HOME.y + 1.9) * CELL, HOME.z * CELL);
    const room = p.toRoom(local.clone());
    const c = toCell(p.toField(room.clone()));
    assert.ok(Math.abs(c.x - 7) < 1e-6 && Math.abs(c.y - HOME.y) < 1e-6 && Math.abs(c.z - HOME.z) < 1e-6);
    // 손끝이 2.5cm 빗나가도 병아리를 집는다
    room.y += 0.025;
    assert.ok(touches(toCell(p.toField(room)), 7, ANIMALS[0]!.r, size) || above(c, size), `${size} ${tilt} ${yaw}`);
  }
});

test('두 손으로 잡는 테두리는 눈에 보이는 밧줄: 양옆에서 잡히고, 바구니 안이나 동물 자리에서는 안 잡힌다', () => {
  const p = new Table(gripShape(), 1, [-45, 0]);
  p.update();
  const rim = new Rim();
  rim.lay(p);
  const spot = new RimSpot();
  const far = (x: number, y: number, z: number): number => rim.near(...p.toRoom(new Vector3(x, y, z)).toArray(), spot);
  for (const k of [-1, 1]) for (const y of [0.15, 0.25, 0.38]) assert.ok(far(k * 0.16, y, 0.057) < 0.006, `${k} ${y}`);
  assert.ok(far(0, 0.057 + 13 * CELL, -0.09) < 0.03, '뒤쪽 위');
  assert.ok(far(0, 0.25, 0) > 0.1, '바구니 안');
  assert.ok(far(0, (HOME.y + 1.9) * CELL, HOME.z * CELL) > 0.05, '기다리는 동물');
});

test('뒤로 누우면 바닥의 뒤 끝이 책상에 그대로 있고, 어디도 책상 밑으로 내려가지 않는다', () => {
  const shape = gripShape();
  const p = new Table(shape, 1, [-45, 0]);
  p.bar.set(0.1, 0.7, -0.4);
  p.update();
  const heel = (): Vector3 => p.toRoom(new Vector3(0, 0, -0.1026));
  const was = heel();
  for (const tilt of [-5, -15, -30, -45]) {
    p.setTilt(tilt * DEG);
    p.update();
    assert.ok(heel().distanceTo(was) < 0.004, `${tilt}: ${heel().distanceTo(was)}`);
    let low = Infinity;
    for (let i = 0; i < shape.body.length; i += 3) low = Math.min(low, p.toRoom(new Vector3(...shape.body.slice(i, i + 3))).y);
    assert.ok(Math.abs(low - 0.7) < 0.002, `${tilt}: 가장 낮은 데 ${low}`);
  }
});

test('광선: 앞에서도 위에서도 기울어도 바구니의 칸을 고르고, 딴 데를 가리키면 아니다', () => {
  const from = { x: 9, y: 16, z: 20 };
  const to = (x: number, y: number) => beam(from, { x: x - from.x, y: y - from.y, z: HOME.z - from.z })!;
  for (const y of [1, 7, HOME.y]) assert.ok(Math.abs(to(3, y).x - 3) < 1e-9 && onBasket(to(3, y)));
  // 곧장 위에서 내려다보며
  const down = beam({ x: 4, y: 40, z: 0.6 }, { x: 0, y: -1, z: 0 })!;
  assert.ok(Math.abs(down.x - 4) < 1e-9 && onBasket(down));
  const out = beam(from, { x: 0.9, y: 0, z: -0.4 });
  assert.ok(!out || !onBasket(out));
  assert.ok(!onBasket(beam(from, { x: 0, y: 1, z: -0.3 })!));
  assert.equal(beam(from, { x: 1, y: 0, z: 0 }), null);
});

test('혼합현실의 동물은 화면용보다 훨씬 가볍다', () => {
  const sum = (how: number): number => ANIMALS.reduce((n, _, kind) => n + buildToy(kind, how).mesh.idx.length / 3, 0);
  assert.ok(sum(0.5) < sum(1) * 0.45, `${sum(0.5)} / ${sum(1)}`);
});
