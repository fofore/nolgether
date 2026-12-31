// 친구와 한 판: 늦고 흔들리고 멈추고 끊겨도 두 화면과 심판의 판이 언제나 같은지, 받는 사람이 손해를 안 보는지.
import test from 'node:test';
import assert from 'node:assert/strict';
import './three-here.mjs';
import { BALL, advance, ballAt, createMatch, landing, passes, play, strike } from '../src/sim/index.js';
import { Friend, LAG } from '../src/online/friend.ts';
import { turnHit, turnMatch } from '../src/online/turn.ts';
import { meet } from './friends.js';

const quiet = () => {};
const at = (list, k) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * k))];
const look = (m) => JSON.stringify([m.score, m.first, m.winner, m.phase, m.turn, m.touches, m.crossings, m.flights, m.until, m.flight]);

/** 두 화면과 심판이 같고, 받는 쪽이 잃은 것이 없고, 심판이 물리친 것이 없다 */
async function same(way, games, seed) {
  const back = [];
  for (let i = 0; i < games; i++) {
    const r = await meet(seed + i * 613, way, i % 2);
    assert.equal(look(r.a), look(r.referee), `${i}번째 판: 0번 화면`);
    assert.equal(look(r.b), look(r.referee), `${i}번째 판: 1번 화면`);
    assert.deepEqual(r.n, [r.n[2], r.n[2], r.n[2]]);
    assert.equal(r.refused.length, 0);
    assert.ok(r.seen.lost < 1e-6, `잃은 시간 ${r.seen.lost}`);
    assert.ok(r.seen.received > 100);
    back.push(...r.seen.back);
    if (!way.freeze && !way.stall && !way.cut) assert.ok(r.seen.cross < 0.05, `넘어갈 때까지는 제 빠르기: +${r.seen.cross}`);
  }
  return back;
}

for (const lag of [0, 0.12, 0.24, 0.4]) {
  test(`오가는 데 ${lag * 1000}ms, 흔들림 60ms: 세 판이 똑같고 받는 시간을 안 잃는다`, async () => {
    const back = await same({ lag, shake: 0.06 }, 6, 11);
    assert.ok(at(back, 0.9) < (lag > 0.3 ? 0.075 : 0.055), `되감긴 거리 ${at(back, 0.9)}`);
  });
}
test('240ms로 고르게 늦으면 풍선이 거의 안 되감긴다', async () => {
  const back = await same({ lag: 0.24 }, 6, 5);
  assert.ok(at(back, 0.9) < 0.04, `${at(back, 0.9)}`);
  assert.ok(at(back, 0.5) < 0.015, `${at(back, 0.5)}`);
});
test('소식과 화면이 가끔 1초씩 멈춰도 같다', () => same({ lag: 0.24, shake: 0.06, stall: 0.03, freeze: 0.0005 }, 8, 21));
test('오가던 것이 사라지며 끊겼다 이어져도 같다', () => same({ lag: 0.24, shake: 0.06, cut: 0.06 }, 8, 31));
test('손의 자리가 하나도 안 와도, VR처럼 누르는 시간이 없어도 같다', async () => {
  await same({ lag: 0.24, shake: 0.06, hint: false }, 4, 41);
  await same({ lag: 0.24, shake: 0.06, hint: false, press: [0, 0], fps: [72, 90] }, 4, 51);
});

/** 내가 넘기고, 친구의 소식은 아직 없다 */
function sent() {
  const said = [];
  const friend = new Friend(async (m) => (said.push(m), { ok: true }), quiet);
  friend.open = true;
  const m = createMatch(0);
  const emit = (e) => friend.mind(e, m);
  friend.update(m, 0.5, emit);
  strike(m, 0, { kind: 'push', dx: 0, dz: -1, power: 0.8 }, emit);
  return { friend, m, emit, said };
}

test('친구의 소식이 안 오면 바닥 위에서 기다리고, 점수를 먼저 정하지 않는다', () => {
  const { friend, m, emit, said } = sent();
  assert.equal(said.length, 1);
  assert.equal(said[0].n, 0);
  let low = 9;
  for (let i = 0; i < 60 * 40; i++) {
    friend.update(m, 1 / 60, emit);
    low = Math.min(low, ballAt(m, m.t, { x: 0, y: 0, z: 0 }).y);
  }
  assert.deepEqual(m.score, [0, 0]);
  assert.equal(m.phase, 'rally');
  assert.ok(low > BALL.r + 0.015 && low < BALL.r + 0.05, `${low}`);
  assert.ok(friend.late);
  // 떨어졌다는 소식이 오면 그때
  friend.hear({ type: 'land', n: 1, t: landing(m).t });
  friend.update(m, 1 / 60, emit);
  assert.deepEqual(m.score, [1, 0]);
  assert.ok(!friend.late);
});

test('넘어갈 때까지는 제 빠르기, 그 뒤로 조금 느리게', () => {
  const { friend, m, emit } = sent();
  const cross = m.flight.start + passes(m.flight.leg, 0) / m.flight.pace;
  let [before, least] = [1, 1];
  while (landing(m).t - m.t > 0.15) {
    const was = m.t;
    friend.update(m, 1 / 120, emit);
    const k = (m.t - was) * 120;
    if (m.t < cross) before = Math.min(before, k);
    else least = Math.min(least, k);
  }
  assert.ok(before > 0.999, `${before}`);
  assert.ok(least > 0.45 && least < 0.95, `${least}`);
});

test('어긋난 자리는 0.15초에 걸쳐 잇는다: 순간 이동이 없다', () => {
  const { friend, m, emit } = sent();
  for (let i = 0; i < 60; i++) friend.update(m, 1 / 60, emit);
  // 친구는 조금 전 자리에서 쳤다
  const t = m.t - 0.12;
  const p = ballAt(m, t, { x: 0, y: 0, z: 0 });
  const was = ballAt(m, m.t, { x: 0, y: 0, z: 0 });
  friend.hear({ type: 'hit', n: 1, hit: { by: 1, t, kind: 'tap', power: 0, ...p, lx: 0, lz: -0.3, time: 1.3 } });
  friend.update(m, 0, emit);
  const now = ballAt(m, m.t, { x: 0, y: 0, z: 0 });
  assert.ok(Math.hypot(now.x + friend.off.x - was.x, now.y + friend.off.y - was.y, now.z + friend.off.z - was.z) < 1e-9);
  for (let i = 0; i < 12; i++) friend.update(m, 1 / 60, emit);
  assert.equal(Math.hypot(friend.off.x, friend.off.y, friend.off.z), 0);
});

test('친구가 넘긴 풍선은 소식이 온 때가 처음이다', () => {
  const { friend, m, emit } = sent();
  for (let i = 0; i < 70; i++) friend.update(m, 1 / 60, emit);
  const p = ballAt(m, m.t, { x: 0, y: 0, z: 0 });
  const hit = { by: 1, t: m.t + 0.3, kind: 'over', power: 0.5, ...p, lx: 0.1, lz: 0.3, time: 1.8 };
  friend.hear({ type: 'hit', n: 1, hit });
  friend.update(m, 1 / 60, emit);
  assert.equal(m.turn, 0);
  assert.equal(m.t, hit.t);
});

test('답을 못 받은 것은 다시 보내고, 심판이 물리치면 심판의 판으로 돌아간다', async () => {
  const said = [];
  let answer = { ok: false, silent: true };
  let asked = 0;
  const friend = new Friend(async (m) => (said.push(m), answer), () => asked++);
  const m = createMatch(0);
  const judge = structuredClone(m);
  friend.take('1.1', judge, 0);
  friend.open = true;
  const emit = (e) => friend.mind(e, m);
  friend.update(m, 0.5, emit);
  strike(m, 0, { kind: 'tap', dx: 0, dz: 0, power: 0 }, emit);
  await null;
  await null;
  assert.ok(friend.owing);
  // 심판이 아직 모르는 판이 와도 내 것을 지킨다
  assert.equal(friend.take('1.1', judge, 0), null);
  friend.resend();
  assert.equal(said.length, 2);
  assert.equal(said[0], said[1]);
  // 심판이 벌써 받았다고 하면 더 안 보낸다
  assert.equal(friend.take('1.1', m, 1), null);
  assert.ok(!friend.owing);
  // 물리치면 다시 달라고 하고, 온 판으로 바꾼다
  answer = { ok: false };
  advance(m, m.t + 0.3);
  strike(m, 0, { kind: 'tap', dx: 0, dz: 0, power: 0 }, emit);
  await null;
  await null;
  await null;
  assert.equal(asked, 1);
  const back = friend.take('1.1', judge, 1);
  assert.equal(look(back), look(judge));
  assert.equal(friend.n, 1);
});

test('빠진 소식이 있으면 다시 맞추고, 두 번 온 것은 한 번만 센다', () => {
  let asked = 0;
  const friend = new Friend(async () => ({ ok: true }), () => asked++);
  const m = createMatch(1);
  friend.take('1.1', m, 0);
  friend.open = true;
  const p = ballAt(m, 1, { x: 0, y: 0, z: 0 });
  const hit = { by: 1, t: 1, kind: 'tap', power: 0, ...p, lx: 0, lz: -0.3, time: 1.3 };
  friend.hear({ type: 'hit', n: 0, hit });
  friend.hear({ type: 'hit', n: 0, hit });
  friend.update(m, 1 / 60, quiet);
  assert.equal(m.touches, 1);
  assert.equal(asked, 0);
  friend.hear({ type: 'hit', n: 2, hit });
  assert.equal(asked, 1);
});

test('반 바퀴 돌려도 같은 판이다', () => {
  const m = createMatch(1);
  play(m, { by: 1, t: 1, kind: 'over', power: 0.7, x: 0.05, y: 0.3, z: -0.3, lx: -0.1, lz: 0.4, time: 1.7, bend: 0.12, dive: 0.3 });
  const t = turnMatch(m);
  assert.deepEqual(turnMatch(t), m);
  const hit = { by: 1, t: 1, kind: 'over', power: 0.7, x: 0.05, y: 0.3, z: -0.3, lx: -0.1, lz: 0.4, time: 1.7, bend: 0.12, dive: 0.3 };
  const n = createMatch(0);
  play(n, turnHit(hit));
  assert.deepEqual(JSON.parse(JSON.stringify(n)), JSON.parse(JSON.stringify(t)));
  assert.ok(LAG.blend === 0.15);
});
