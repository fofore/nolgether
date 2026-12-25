import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Euler, Vector3 } from 'three';
import { ANIMALS, BASKET } from '../src/numbers.js';
import { buildToy } from '../src/view/animals.ts';
import { CARRY, CELL } from '../src/xr/feel.ts';
import { Place } from '../src/xr/place.ts';
import { above, beam, Carry, HOME, onBasket, toCell, touches } from '../src/xr/reach.ts';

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
  const p = new Place();
  for (const size of [0.5, 1, 2.5]) for (const tilt of [0, 45]) for (const yaw of [-140, 0, 60]) {
    p.at.set(0.2, 0.7, -0.5);
    p.size = size;
    p.turn.setFromEuler(new Euler((tilt * Math.PI) / 180, (yaw * Math.PI) / 180, 0, 'YXZ'));
    p.changed();
    const local = new Vector3((7 - BASKET.w / 2) * CELL, (HOME.y + 1.9) * CELL, HOME.z * CELL);
    const room = p.toRoom(local.clone());
    const c = toCell(p.toLocal(room.clone()));
    assert.ok(Math.abs(c.x - 7) < 1e-6 && Math.abs(c.y - HOME.y) < 1e-6 && Math.abs(c.z - HOME.z) < 1e-6);
    // 손끝이 2.5cm 빗나가도 병아리를 집는다
    room.y += 0.025;
    assert.ok(touches(toCell(p.toLocal(room)), 7, ANIMALS[0]!.r, size) || above(c, size), `${size} ${tilt} ${yaw}`);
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
