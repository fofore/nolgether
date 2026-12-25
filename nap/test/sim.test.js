import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ANIMALS, PHYSICS, RULES, BASKET, WHALE } from '../src/numbers.js';
import { Game, Order } from '../src/sim/game.js';
import { Rng } from '../src/sim/rng.js';

const R = (k) => ANIMALS[k].r;
const run = (g, seconds) => {
  for (let i = 0; i < seconds * PHYSICS.rate; i++) g.step();
  return g.events;
};
const merges = (g) => g.events.filter((e) => e.type === 'merge');
const kinds = (g) => g.pieces.map((p) => p.kind).sort((a, b) => a - b);

/** 가장 많이 겹친 길이 */
function overlap(g) {
  let most = 0;
  const l = g.pieces;
  for (let i = 0; i < l.length; i++) {
    for (let j = i + 1; j < l.length; j++) most = Math.max(most, l[i].r + l[j].r - Math.hypot(l[i].x - l[j].x, l[i].y - l[j].y));
  }
  return most;
}
/** 바구니 밖으로 나간 길이 (벽, 바닥, 둥근 모서리) */
function outside(p) {
  const { w, h, corner: c } = BASKET;
  let out = Math.max(p.r - p.x, p.x + p.r - w, p.y + p.r - h);
  if (p.y > h - c && (p.x < c || p.x > w - c)) out = Math.max(out, Math.hypot(p.x - (p.x < c ? c : w - c), p.y - (h - c)) + p.r - c);
  return out;
}
/** 서로 다른 동물로 채운다 (합쳐지지 않게 해 두고) */
function packed(seed, top = 2) {
  const g = new Game(seed);
  const rng = new Rng(seed + 5);
  g.merge = () => {};
  g.rim = () => {};
  while (g.room() > top && g.pieces.length < 90) {
    const k = Math.floor(rng.next() * rng.next() * 8);
    g.put(k, g.aim(rng.next() * BASKET.w, k), -RULES.dropFrom);
    run(g, 0.45);
  }
  return g;
}

test('같은 동물 둘이 닿으면 다음 동물 하나가 되고 점수가 오른다', () => {
  for (let k = 0; k < WHALE; k++) {
    const g = new Game(1);
    g.put(k, 5, BASKET.h - R(k));
    g.put(k, 5.05, BASKET.h - 3 * R(k) - 2);
    run(g, 1);
    assert.deepEqual(kinds(g), [k + 1], ANIMALS[k].name);
    assert.equal(g.score, ANIMALS[k + 1].points);
    assert.equal(g.biggest, k + 1);
  }
});

test('다른 동물은 닿아도 그대로', () => {
  const g = new Game(1);
  g.put(1, 4, 11);
  g.put(2, 5.5, 10);
  run(g, 2);
  assert.deepEqual(kinds(g), [1, 2]);
  assert.equal(g.score, 0);
});

test('셋이 한꺼번에 닿으면 둘만 합쳐지고 하나는 남는다', () => {
  const g = new Game(1);
  const r = R(2);
  const y = BASKET.h - r;
  // 정삼각형으로 서로 닿아 있다
  g.put(2, 5 - r, y);
  g.put(2, 5 + r, y);
  g.put(2, 5, y - r * Math.sqrt(3));
  // 막 태어난 동물은 조금 뒤부터 합쳐진다
  run(g, PHYSICS.mergeRest);
  assert.equal(merges(g).length, 1);
  assert.deepEqual(kinds(g), [2, 3]);
  run(g, 2);
  assert.deepEqual(kinds(g), [2, 3]);
});

test('넷이 한꺼번에 닿으면 두 쌍', () => {
  const g = new Game(1);
  const r = R(1);
  for (const x of [2, 2 + 2 * r, 7, 7 + 2 * r]) g.put(1, x, BASKET.h - r);
  run(g, PHYSICS.mergeRest);
  assert.equal(merges(g).length, 2);
  assert.deepEqual(kinds(g), [2, 2]);
});

test('합쳐진 것이 또 합쳐지면 연달아: 하나씩 보이게 사이를 두고, 점수는 더 크게', () => {
  const g = new Game(1);
  // 토끼 곁에 개구리, 그 틈 위에 햄스터 둘
  g.put(3, R(3), BASKET.h - R(3) - 0.1);
  g.put(2, R(3) * 2 + R(2) * 0.96, BASKET.h - R(2));
  g.put(1, 2.75, 9.2);
  g.put(1, 2.8, 7.2);
  run(g, 2);
  const m = merges(g);
  assert.deepEqual(m.map((e) => e.kind), [2, 3, 4]);
  assert.deepEqual(m.map((e) => e.chain), [1, 2, 3]);
  assert.deepEqual(m.map((e) => e.points), [ANIMALS[2].points, ANIMALS[3].points * 1.5, ANIMALS[4].points * 2]);
  assert.equal(g.score, m.reduce((s, e) => s + e.points, 0));
  assert.deepEqual(kinds(g), [4]);
});

test('점수는 큰 동물일수록 크고, 연달아의 배수에는 끝이 있다', () => {
  for (let k = 2; k < ANIMALS.length; k++) assert.ok(ANIMALS[k].points > ANIMALS[k - 1].points && ANIMALS[k].r > ANIMALS[k - 1].r);
  assert.ok(RULES.whales > ANIMALS[WHALE].points * 2);
  const g = new Game(1);
  g.chain = 40;
  g.chainAt = 0;
  g.put(4, 4, BASKET.h - R(4));
  g.put(4, 4 + 2 * R(4), BASKET.h - R(4));
  run(g, PHYSICS.mergeRest);
  assert.equal(g.score, ANIMALS[5].points * RULES.chainMost);
});

test('고래 둘은 함께 사라지고 큰 점수', () => {
  const g = new Game(1);
  g.put(WHALE, R(WHALE), BASKET.h - R(WHALE) - 0.05);
  g.put(WHALE, BASKET.w - R(WHALE), 5);
  g.put(0, 9.3, 11);
  run(g, 1.5);
  assert.deepEqual(kinds(g), [0]);
  assert.equal(g.score, RULES.whales);
  assert.ok(g.events.some((e) => e.type === 'whales'));
});

test('테두리 위에 계속 있으면 끝나고, 끝난 뒤에는 놓을 수 없다', () => {
  const g = packed(3, -0.6);
  g.over = false;
  delete g.rim;
  delete g.merge;
  g.merge = () => {};
  for (const p of g.pieces) p.over = 0;
  const from = g.seconds;
  while (!g.over && g.seconds - from < 6) g.step();
  assert.ok(g.over);
  assert.ok(g.seconds - from >= RULES.overFor - 0.01);
  assert.equal(g.events.at(-1).type, 'end');
  const { tick } = g;
  g.wait = 0;
  assert.equal(g.drop(5), null);
  g.step();
  assert.equal(g.tick, tick);
});

test('지나가거나 잠깐 튀어 오른 것으로는 끝나지 않는다', () => {
  const g = new Game(1);
  // 계속 떨어뜨려도 (모두 테두리 위에서 태어난다) 안 끝난다
  for (let i = 0; i < 8; i++) {
    g.drop(1 + i);
    run(g, 0.5);
  }
  assert.ok(!g.over);
  // 이미 닿은 동물이 위로 튀어 올랐다가 내려온다
  const p = g.pieces[0];
  let above = 0;
  for (let n = 0; n < 4; n++) {
    p.y = 1.5;
    p.vy = -24;
    for (let i = 0; i < 1.5 * PHYSICS.rate; i++) {
      g.step();
      if (p.y - p.r < -RULES.overBy) above++;
    }
  }
  assert.ok(above > 60, `테두리 위에 있던 걸음 ${above}`);
  assert.ok(!g.over);
});

test('씨앗과 놓은 자리가 같으면 끝자리까지 같은 판', () => {
  const play = (seed, shift = 0) => {
    const g = new Game(seed);
    const rng = new Rng(9);
    for (let i = 0; i < 70 && !g.over; i++) {
      g.drop(rng.next() * 10 + shift);
      const n = 110 + Math.floor(rng.next() * 200);
      for (let t = 0; t < n; t++) g.step();
    }
    return JSON.stringify([g.score, g.tick, g.held, g.next, g.pieces.map((p) => [p.id, p.kind, p.x, p.y, p.vx, p.vy, p.w])]);
  };
  assert.equal(play(77), play(77));
  assert.notEqual(play(77), play(78));
  assert.notEqual(play(77), play(77, 0.01));
});

test('동물의 차례는 씨앗에만 달렸고 작은 동물만 나온다', () => {
  const list = (o, n) => Array.from({ length: n }, () => o.next());
  const all = list(new Order(5), 4000);
  assert.deepEqual(list(new Order(5), 300), all.slice(0, 300));
  assert.notDeepEqual(list(new Order(6), 300), all.slice(0, 300));
  const sum = RULES.odds.reduce((a, b) => a + b, 0);
  RULES.odds.forEach((o, k) => assert.ok(Math.abs(all.filter((x) => x === k).length / 4000 - o / sum) < 0.03));
  assert.equal(Math.max(...all), RULES.odds.length - 1);
  // 어디에 놓든 같은 차례
  const a = new Game(5);
  const b = new Game(5);
  for (let i = 0; i < 20; i++) {
    assert.equal(a.drop(1).kind, b.drop(9).kind);
    run(a, 0.5);
    run(b, 0.5);
  }
});

test('빠르게 놓아도 기다림이 있고, 바구니 밖을 겨눠도 안에 떨어진다', () => {
  const g = new Game(2);
  assert.ok(g.drop(-50));
  assert.equal(g.drop(3), null);
  run(g, RULES.wait + 0.01);
  assert.ok(g.drop(99));
  run(g, RULES.wait + 0.01);
  assert.equal(g.drop(NaN), null);
  run(g, 2);
  for (const p of g.pieces) assert.ok(outside(p) < 0.02);
});

test('마구 놓는 동안에도 바구니를 벗어나거나 쏘아져 나가지 않는다', () => {
  for (let seed = 0; seed < 6; seed++) {
    const g = new Game(seed);
    const rng = new Rng(seed * 31 + 1);
    let out = 0;
    let fast = 0;
    let high = 0;
    for (let i = 0; i < 90 * PHYSICS.rate && !g.over; i++) {
      if (g.wait === 0) g.drop(rng.next() * 12 - 1);
      g.step();
      for (const p of g.pieces) {
        out = Math.max(out, outside(p));
        if (p.landed >= 0) {
          fast = Math.max(fast, Math.hypot(p.vx, p.vy));
          high = Math.min(high, p.y + p.r);
        }
      }
    }
    assert.ok(out < 0.2, `벗어남 ${out}`);
    assert.ok(fast < 60, `빠르기 ${fast}`);
    assert.ok(high > -3.5, `높이 ${high}`);
  }
});

test('가득 찬 바구니는 멈추고, 눈에 띄게 겹치지 않고, 그대로 있는다', () => {
  for (let seed = 0; seed < 6; seed++) {
    const g = packed(seed);
    assert.ok(g.pieces.length > 15);
    run(g, 6);
    assert.ok(g.world.asleep, `씨앗 ${seed}`);
    assert.ok(overlap(g) < 0.12, `겹침 ${overlap(g)}`);
    for (const p of g.pieces) assert.ok(outside(p) < 0.08);
    const at = g.pieces.map((p) => [p.x, p.y]);
    // 다시 깨워도 거의 움직이지 않는다: 멈춘 척이 아니라 정말 멈춘 것
    g.world.wake();
    run(g, 5);
    g.pieces.forEach((p, i) => assert.ok(Math.hypot(p.x - at[i][0], p.y - at[i][1]) < 0.12, `씨앗 ${seed} 움직임 ${Math.hypot(p.x - at[i][0], p.y - at[i][1])}`));
  }
});

test('같은 자리에만 놓아도 탑처럼 서 있지 않는다', () => {
  for (let seed = 0; seed < 4; seed++) {
    const g = new Game(seed);
    g.merge = () => {};
    for (let i = 0; i < 12; i++) {
      g.drop(5);
      run(g, 1.2);
    }
    assert.ok(!g.over);
    assert.ok(g.room() > 3, `꼭대기까지 ${g.room()}`);
  }
});

test('안내 동그라미의 자리와 처음 닿는 자리가 같다', () => {
  const g = packed(4, 5);
  run(g, 3);
  g.events.length = 0;
  for (const x of [1.2, 3.3, 5, 6.7, 8.8]) {
    const k = 1;
    const { y } = g.landing(x, k);
    const p = g.put(k, x, -RULES.dropFrom);
    while (p.landed < 0) g.step();
    assert.ok(Math.abs(p.y - y) < 0.35, `${x}: ${p.y} ${y}`);
    g.world.remove(p);
    run(g, 0.2);
  }
});
