// 바늘의 시험
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Needle, beats, bend, stray } from '../src/input/needle.ts';
import { Pull } from '../src/input/pull.ts';
import { NEEDLE, PULL } from '../src/numbers.ts';
import { STONE } from '../src/sim/index.js';

/** 여러 방향: 앞, 뒤, 옆, 비스듬히 */
const WAYS = [[0, -1], [0, 1], [1, 0], [-1, 0], [0.6, -0.8], [-0.8, 0.6]] as const;

test('가운데 칸 안이면 겨눈 그대로', () => {
  for (const [dx, dz] of WAYS) for (const at of [0, 0.1, -NEEDLE.zone, NEEDLE.zone]) assert.deepEqual(bend({ dx, dz, power: 0.7 }, at), { dx, dz, power: 0.7 });
});

test('어느 쪽으로 치든, 바늘이 있던 쪽으로 휘고 조금 약해진다', () => {
  // 앞(-z)으로 치면 오른쪽은 +x, 나를 향해(+z) 치면 -x, 오른쪽(+x)으로 치면 +z
  assert.ok(bend({ dx: 0, dz: -1, power: 1 }, 0.8).dx > 0.1);
  assert.ok(bend({ dx: 0, dz: 1, power: 1 }, 0.8).dx < -0.1);
  assert.ok(bend({ dx: 1, dz: 0, power: 1 }, 0.8).dz > 0.1);
  for (const [dx, dz] of WAYS) {
    for (const at of [-1, -0.5, 0.5, 1]) {
      const b = bend({ dx, dz, power: 0.8 }, at);
      const right = b.dx * -dz + b.dz * dx;
      assert.equal(Math.sign(right), Math.sign(at));
      assert.ok(Math.abs(Math.hypot(b.dx, b.dz) - 1) < 1e-12);
      assert.ok(b.power < 0.8 && b.power >= 0.8 * (1 - NEEDLE.loss) - 1e-12);
    }
  }
});

test('벗어난 만큼 조금씩 커진다', () => {
  const turn = (at: number): number => Math.asin(bend({ dx: 0, dz: -1, power: 1 }, at).dx);
  let [was, weak] = [0, 1];
  for (let at = 0; at <= 1; at += 0.01) {
    const now = turn(at);
    const { power } = bend({ dx: 0, dz: -1, power: 1 }, at);
    assert.ok(now >= was - 1e-12 && now - was < NEEDLE.bend * 0.02, `${at}`);
    assert.ok(power <= weak && weak - power < NEEDLE.loss * 0.02);
    [was, weak] = [now, power];
  }
  assert.ok(Math.abs(turn(1) - NEEDLE.bend) < 1e-9);
});

test('세게: 조금 늦으면 그래도 맞고, 크게 늦으면 건너편 돌을 빗나간다', () => {
  const across = 0.33; // 처음 놓인 돌 사이
  const off = (late: number): number => across * Math.sin(NEEDLE.bend * stray(Math.sin(late * beats(1) * Math.PI * 2)));
  assert.equal(off(0.025), 0);
  assert.ok(off(0.045) < STONE.r * 1.2, `${off(0.045)}`);
  assert.ok(off(0.08) > STONE.r * 2, `${off(0.08)}`);
});

test('세게 당길수록 빨리 흔들린다', () => {
  for (let p = 0; p < 1; p += 0.1) assert.ok(beats(p + 0.1) > beats(p));
  const crossings = (power: number): number => {
    const n = new Needle(0, 0.1);
    let [count, was] = [0, n.move(0, power)];
    for (let t = 1 / 72; t < 10; t += 1 / 72) {
      const now = n.move(t, power);
      if (Math.sign(now) !== Math.sign(was)) count++;
      was = now;
    }
    return count;
  };
  assert.ok(Math.abs(crossings(0) - NEEDLE.slow * 20) <= 1);
  assert.ok(Math.abs(crossings(1) - NEEDLE.fast * 20) <= 1);
});

test('당기는 세기가 갑자기 바뀌어도 바늘은 건너뛰지 않는다', () => {
  const n = new Needle(0, 0.37);
  let was = n.move(0, 0);
  for (let i = 1; i < 720; i++) {
    const now = n.move(i / 72, i % 7 < 3 ? 1 : 0);
    assert.ok(Math.abs(now - was) <= (NEEDLE.fast * Math.PI * 2) / 72 + 1e-9);
    was = now;
  }
});

test('시작하는 자리는 칠 때마다 다르다', () => {
  assert.deepEqual([0, 0.25, 0.75].map((k) => Math.round(new Needle(0, k).at(0))), [0, 1, -1]);
});

test('바늘도 손을 읽은 그 순간의 것: 손을 펴는 동안 더 흔들린 것은 섞이지 않는다', () => {
  for (const kind of ['hand', 'controller', 'mouse'] as const) {
    const [p, n] = [new Pull(kind, 0, 0, 0), new Needle(0, 0.2)];
    const seen: [number, number][] = [];
    let t = 0;
    for (let i = 1; i <= 90; i++) {
      t = i / 72;
      // 마지막 5장면은 손가락이 펴지며 손이 튄다: 당긴 길이와 바늘의 빠르기가 달라진다
      const z = i > 85 ? 0.02 : Math.min(0.12, i * 0.004);
      seen.push([t, n.move(t, p.move(t, 0, z).power)]);
    }
    const then = p.moment(t);
    assert.ok(Math.abs(t - then - PULL[kind].lookback) < 1e-12);
    const [a, b] = [seen.findLast(([s]) => s <= then)!, seen.find(([s]) => s >= then)!];
    const at = n.at(then);
    assert.ok(at >= Math.min(a[1], b[1]) - 1e-3 && at <= Math.max(a[1], b[1]) + 1e-3, `${kind} ${a} ${at} ${b}`);
    if (kind === 'hand') assert.ok(Math.abs(at - seen.at(-1)![1]) > 0.1);
  }
});
