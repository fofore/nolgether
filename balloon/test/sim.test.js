// 규칙과 풍선이 나는 길
import test from 'node:test';
import assert from 'node:assert/strict';
import { AIR, BALL, COURT, NET, RULES, SERVE, SHOT, SPIN, advance, aim, ballAt, brush, canHit, carry, createMatch, drift, foresee, heavy, hold, landing, launch, makeRng, paceOf, passes, peak, place, play, ready, seems, speed, speedAt, strike, top, tricky } from '../src/sim/index.js';
import { playOut } from './play.js';

const near = (a, b, e, what) => assert.ok(Math.abs(a - b) <= e, `${what}: ${a} ≠ ${b}`);
const TAP = { kind: 'tap', dx: 0, dz: 0, power: 0 };
const go = (power, dx = 0) => ({ kind: 'push', dx, dz: -Math.sqrt(1 - dx * dx), power });
/** 옆(side)이나 위(top)를 친 밀기 */
const cut = (power, side, top = 0, dx = 0) => ({ ...go(power, dx), side, top });
/** 손짓을 마구 만든다. 반은 돌린다 */
const any = (rng) => {
  const a = rng() * 7;
  return { kind: rng() < 0.3 ? 'tap' : 'push', dx: Math.cos(a), dz: Math.sin(a), power: rng(), ...(rng() < 0.5 ? { side: rng() * 2 - 1, top: Math.max(0, rng() * 2 - 1) } : {}) };
};
/** 풍선을 이 자리에 놓고 turn이 칠 차례로 */
function at(x, y, z, turn = 0, touches = 0) {
  const m = createMatch(turn);
  m.flight.hover = 0;
  m.touches = touches;
  m.held = { by: turn, since: 0, x, y, z };
  return m;
}
const until = (m, done, emit) => {
  for (let i = 0; i < 6000 && !done(); i++) advance(m, m.t + 1 / 120, emit);
  assert.ok(done(), '끝나지 않는다');
};

test('식으로 구한 길은 아주 잘게 나눠 셈한 길과 같다 (돌아도)', () => {
  for (const [bend, dive] of [[0, 0], [0.2, 0], [-0.13, 0.6], [0, 1]]) path(launch({ x: 0.1, y: 0.3, z: 0.25 }, -0.2, BALL.r, -0.4, 1.7, drift(bend, 1.7), heavy(dive)));
});
function path(l) {
  const p = { x: l.x, y: l.y, z: l.z, vx: l.vx, vy: l.vy, vz: l.vz };
  const dt = 1e-5;
  const a = { x: 0, y: 0, z: 0 };
  let next = 0;
  for (let t = 0; t < l.time; t += dt) {
    if (t >= next) {
      next += 0.1;
      place(l, t, a);
      for (const k of ['x', 'y', 'z']) near(a[k], p[k], 2e-4, `${t.toFixed(1)}초의 ${k}`);
      speed(l, t, a);
      for (const k of ['x', 'y', 'z']) near(a[k], p['v' + k], 2e-4, `${t.toFixed(1)}초의 v${k}`);
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vx -= AIR.k * (p.vx - l.w) * dt;
    p.vy -= AIR.k * (l.fall + p.vy) * dt;
    p.vz -= AIR.k * p.vz * dt;
  }
}

test('시킨 곳에 시킨 때에 떨어지고, 꼭대기와 지나는 때가 맞다', () => {
  const rng = makeRng(3);
  const a = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 300; i++) {
    const to = [rng() - 0.5, BALL.r, rng() - 0.5];
    const l = launch({ x: rng() - 0.5, y: 0.1 + rng() * 0.6, z: 0.05 + rng() * 0.5 }, ...to, 0.5 + rng() * 2, rng() - 0.5, heavy(rng()));
    place(l, l.time, a);
    [a.x, a.y, a.z].forEach((v, k) => near(v, to[k], 1e-9, '떨어진 곳'));
    const t = peak(l);
    if (t > 0 && t < l.time) {
      near(speed(l, t, a).y, 0, 1e-9, '꼭대기의 빠르기');
      near(place(l, t, a).y, top(l), 1e-9, '꼭대기');
    }
    const c = passes(l, 0);
    if (to[2] < 0) near(place(l, c, a).z, 0, 1e-9, '그물을 지나는 때');
    else assert.equal(c, -1);
  }
});

test('어디서 어떻게 쳐도 코트 안에 떨어지고, 넘기면 그물에 안 걸린다', () => {
  const rng = makeRng(11);
  const a = { x: 0, y: 0, z: 0 };
  const seen = {};
  for (let i = 0; i < 20000; i++) {
    const from = { x: (rng() - 0.5) * 0.6, y: BALL.r + rng() * 0.62, z: 0.02 + rng() * 0.52 };
    // 낮은 풍선이 그물에 파묻혀 있을 수는 없다
    if (from.y < NET.h + BALL.r) from.z = Math.max(BALL.r, from.z);
    const used = Math.floor(rng() * 3);
    const s = aim(from, used, used === 2, any(rng));
    seen[s.kind] = (seen[s.kind] ?? 0) + 1;
    assert.ok(Math.abs(s.x) <= SHOT.side + 1e-9, `옆으로 나갔다 ${s.x}`);
    const l = launch(from, s.x, BALL.r, s.z, s.time, drift(s.bend, s.time), heavy(s.dive));
    if (s.bend || s.dive) seen.spun = (seen.spun ?? 0) + 1;
    if (s.kind === 'tap' || s.kind === 'keep') {
      assert.ok(s.z >= SHOT.near && s.z <= SHOT.far, `내 쪽이 아니다 ${s.z}`);
      assert.equal(passes(l, 0), -1);
      assert.ok(!s.bend && !s.dive, '내 쪽으로 띄운 것은 안 돈다');
      continue;
    }
    assert.ok(s.z < 0 && s.z >= -COURT.d + BALL.r, `상대 쪽이 아니다 ${s.z}`);
    const b = brush(l);
    const low = place(l, passes(l, 0), a).y - NET.h;
    // 낮게 내리친 것만 흰 띠를 스친다
    assert.ok(low >= (s.kind === 'smash' ? BALL.r * SHOT.smash.graze - 1e-3 : BALL.r), `${s.kind}가 그물에 걸린다 ${low} ${JSON.stringify(from)}`);
    if (b) seen.brush = (seen.brush ?? 0) + 1;
    assert.ok(top(l) < 0.95, `너무 높다 ${top(l)}`);
  }
  assert.ok(seen.brush < 1200, `스친 것 ${seen.brush}`);
  for (const k of ['tap', 'keep', 'over', 'smash', 'spun']) assert.ok(seen[k] > 200, `${k} ${seen[k]}`);
});

test('민 쪽으로 간다', () => {
  for (const dx of [-0.5, -0.2, 0, 0.2, 0.5]) {
    const s = aim({ x: 0, y: 0.35, z: 0.3 }, 0, false, go(0.5, dx));
    assert.equal(s.kind, 'over');
    if (dx) assert.equal(Math.sign(s.x), Math.sign(dx));
    else assert.equal(s.x, 0);
  }
  const deep = [0.1, 0.5, 0.9].map((p) => aim({ x: 0, y: 0.35, z: 0.3 }, 0, false, go(p)).z);
  assert.ok(deep[0] > deep[1] && deep[1] > deep[2], '셀수록 깊다');
  const side = aim({ x: 0, y: 0.35, z: 0.3 }, 0, false, { kind: 'push', dx: 1, dz: 0, power: 0.5 });
  assert.equal(side.kind, 'keep');
  assert.ok(side.x > 0.1);
});

test('내리치기: 띄운 뒤, 그물 가까이, 높을 때만. 넘기기보다 훨씬 빠르다', () => {
  const high = { x: 0, y: 0.6, z: 0.18 };
  assert.equal(aim(high, 0, false, go(1)).kind, 'over', '바로는 안 된다');
  const s = aim(high, 1, false, go(1));
  assert.equal(s.kind, 'smash');
  assert.ok(s.time < 0.8);
  assert.equal(aim(high, 1, false, go(0.2)).kind, 'over', '살살 밀면 넘기기');
  assert.equal(aim({ ...high, y: 0.2 }, 1, false, go(1)).kind, 'over', '낮으면 안 된다');
  assert.equal(aim({ ...high, z: 0.45 }, 1, false, go(1)).kind, 'over', '멀면 안 된다');
  const m = at(0, 0.6, 0.18, 0, 1);
  assert.ok(ready(m), '빛난다');
});

test('세 번째는 어떻게 쳐도 넘어간다', () => {
  const rng = makeRng(5);
  for (let i = 0; i < 400; i++) {
    const m = at((rng() - 0.5) * 0.5, 0.12 + rng() * 0.5, 0.1 + rng() * 0.4, i % 2, 2);
    m.held.z *= i % 2 ? -1 : 1;
    const hit = strike(m, i % 2, any(rng));
    assert.ok(hit.kind === 'over' || hit.kind === 'smash', hit.kind);
    assert.equal(m.turn, 1 - (i % 2));
    assert.equal(m.touches, 0);
  }
});

test('번수를 세고, 넘기면 상대의 차례. 방금 친 것과 남의 풍선은 못 친다', () => {
  const m = createMatch(0);
  assert.equal(strike(m, 1, TAP), null, '남의 풍선');
  assert.ok(strike(m, 0, TAP));
  assert.equal(m.touches, 1);
  assert.equal(strike(m, 0, TAP), null, '두 번 맞지 않는다');
  advance(m, m.t + 0.2);
  assert.ok(strike(m, 0, TAP));
  assert.equal(m.touches, 2);
  assert.equal(m.turn, 0);
  advance(m, m.t + 0.2);
  assert.ok(strike(m, 0, go(0.5)));
  assert.deepEqual([m.turn, m.touches, m.crossings], [1, 0, 1]);
  assert.equal(canHit(m, 1), false, '아직 넘어오지 않았다');
  const seen = [];
  until(m, () => canHit(m, 1), (e) => seen.push(e.type));
  assert.deepEqual(seen, ['cross']);
});

test('첫 풍선은 칠 때까지 떠서 기다리고, 그다음 풍선은 떨어진다', () => {
  const m = createMatch(0);
  advance(m, 60);
  assert.equal(m.phase, 'rally');
  const b = ballAt(m, m.t, { x: 0, y: 0, z: 0 });
  assert.ok(b.y >= SERVE.hover && b.y < SERVE.hover + 0.1, `높이 ${b.y}`);
  strike(m, 0, go(0.4));
  until(m, () => m.phase === 'point');
  assert.deepEqual(m.score, [1, 0]);
  assert.equal(m.turn, 1, '잃은 쪽이 다음에 친다');
  until(m, () => m.phase === 'rally');
  assert.equal(m.flight.hover, 0);
  until(m, () => m.phase === 'point');
  assert.deepEqual(m.score, [2, 0]);
});

test('7점을 먼저 내면 끝나고, 그 뒤에는 아무 일도 없다', () => {
  const m = createMatch(0);
  let over = null;
  strike(m, 0, TAP);
  until(m, () => m.phase === 'over', (e) => {
    if (e.type === 'over') over = e.winner;
  });
  assert.deepEqual(m.score, [0, RULES.goal]);
  assert.deepEqual([m.winner, over], [1, 1]);
  const was = JSON.stringify({ ...m, t: 0 });
  advance(m, m.t + 100);
  assert.equal(JSON.stringify({ ...m, t: 0 }), was);
  assert.equal(strike(m, 0, TAP), null);
});

test('랠리는 넘길 때마다 4%씩 빨라지고 1.7배에서 멈춘다. 점수가 나면 처음으로', () => {
  assert.equal(paceOf(0), 1);
  near(paceOf(1), 1.04, 1e-9, '한 번');
  assert.ok(paceOf(13) < 1.7);
  assert.equal(paceOf(14), 1.7);
  assert.equal(paceOf(300), 1.7);
  const m = createMatch(0);
  for (let i = 0; i < 20; i++) {
    until(m, () => canHit(m, m.turn));
    strike(m, m.turn, { kind: 'push', dx: 0, dz: m.turn ? 1 : -1, power: 0.3 });
    near(m.flight.pace, paceOf(i), 1e-9, `${i}번 넘긴 뒤`);
  }
  until(m, () => m.phase === 'point');
  until(m, () => m.phase === 'rally');
  assert.equal(m.crossings, 0);
});

test('두 편은 똑같다: 반 바퀴 돌려도 같은 일이 일어난다', () => {
  const rng = makeRng(21);
  const [a, b] = [createMatch(0), createMatch(1)];
  const [p, q] = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }];
  for (let i = 0; i < 6000 && a.phase !== 'over'; i++) {
    if (rng() < 0.03) {
      const t = any(rng);
      const [x, y] = [strike(a, a.turn, t), strike(b, b.turn, { ...t, dx: -t.dx, dz: -t.dz })];
      assert.equal(x?.kind, y?.kind);
    }
    advance(a, a.t + 1 / 60);
    advance(b, b.t + 1 / 60);
    ballAt(a, a.t, p);
    ballAt(b, b.t, q);
    near(p.x, -q.x, 1e-9, 'x');
    near(p.y, q.y, 1e-9, 'y');
    near(p.z, -q.z, 1e-9, 'z');
  }
  assert.deepEqual(a.score, [b.score[1], b.score[0]]);
});

test('Hit 하나만 보내면 다른 화면에서도 같은 판이 된다', () => {
  const rng = makeRng(8);
  const [a, b] = [createMatch(0), createMatch(0)];
  let sent = 0;
  for (let i = 0; i < 20000 && a.phase !== 'over'; i++) {
    if (rng() < 0.025) {
      const hit = strike(a, a.turn, any(rng));
      if (hit) {
        const wire = JSON.stringify(hit);
        assert.ok(wire.length < 400, `작은 것이어야 한다 ${wire.length}`);
        advance(b, hit.t);
        play(b, JSON.parse(wire));
        sent++;
      }
    }
    advance(a, a.t + 1 / 60);
  }
  advance(b, a.t);
  assert.ok(sent > 10);
  assert.deepEqual(b.score, a.score);
  assert.equal(JSON.stringify(b.flight), JSON.stringify(a.flight));
});

test('장면의 길이가 달라도 같은 판이다 (60, 90, 7장면)', () => {
  const run = (fps) => {
    const m = createMatch(0);
    const log = [];
    strike(m, 0, go(0.5, 0.3));
    for (let t = 0; t < 12; t += 1 / fps) advance(m, t, (e) => log.push(e.type + JSON.stringify([e.side, e.x?.toFixed(6), e.z?.toFixed(6)])));
    return log.join();
  };
  assert.equal(run(60), run(90));
  assert.equal(run(60), run(7));
});

test('떨어질 곳을 미리 알려 준 대로 떨어진다 (그물을 스쳐도)', () => {
  const rng = makeRng(77);
  let brushed = 0;
  for (let i = 0; i < 600; i++) {
    const m = at((rng() - 0.5) * 0.5, 0.35 + rng() * 0.35, 0.09 + rng() * 0.2, 0, 1);
    strike(m, 0, go(0.5 + rng() * 0.5, (rng() - 0.5) * 0.8));
    const l = { ...landing(m) };
    if (m.flight.graze) brushed++;
    let end = null;
    until(m, () => m.phase !== 'rally', (e) => {
      if (e.type === 'land') end = e;
    });
    near(end.x, l.x, 1e-9, 'x');
    near(end.z, l.z, 1e-9, 'z');
    near(m.t, l.t, 1 / 100, '때');
    assert.ok(Math.abs(end.x) <= COURT.w - BALL.r + 1e-9 && Math.abs(end.z) <= COURT.d - BALL.r + 1e-9, `${end.x} ${end.z}`);
  }
  assert.ok(brushed > 5 && brushed < 400, `스친 것 ${brushed}`);
});

test('손에 얹힌 풍선: 따라다니다가 저절로 톡 뜨고, 그물을 넘어가지는 못한다', () => {
  const m = createMatch(0);
  strike(m, 0, TAP);
  advance(m, 0.5);
  assert.ok(hold(m, 0));
  assert.equal(hold(m, 0), false);
  assert.equal(hold(m, 1), false);
  carry(m, 0.1, -3, -0.4);
  const b = ballAt(m, m.t, { x: 0, y: 0, z: 0 });
  assert.ok(b.z > 0 && b.y >= BALL.r);
  const w = speedAt(m, m.t, { x: 1, y: 1, z: 1 });
  assert.ok(Math.hypot(w.x, w.y, w.z) === 0, '멈춰 있다');
  carry(m, 0.1, 0.3, 0.3);
  const seen = [];
  for (let i = 0; i < 60; i++) advance(m, m.t + 1 / 90, (e) => seen.push(e));
  assert.equal(m.held, null);
  assert.deepEqual(seen.map((e) => e.hit?.kind), ['tap']);
  assert.equal(m.touches, 2);
});

test('컴퓨터끼리 한 판: 같은 씨앗이면 똑같고, 씨앗이 다르면 다르다', () => {
  const a = playOut(['normal', 'hard'], 42);
  const b = playOut(['normal', 'hard'], 42);
  assert.deepEqual(a, b);
  assert.notDeepEqual(playOut(['normal', 'hard'], 43), a);
  assert.equal(Math.max(...a.score), RULES.goal);
});

// ── 회전 ──
const HIGH = { x: 0, y: 0.6, z: 0.2 };

test('가운데를 치면 곧고, 오른쪽을 치면 왼쪽으로 20cm쯤 휘며 조금 느리다', () => {
  const [still, right, left] = [0, 1, -1].map((side) => aim(HIGH, 1, false, cut(1, side)));
  assert.deepEqual([still.x, still.bend, still.dive, still.time], [0, 0, 0, SHOT.smash.fast]);
  near(right.x, -SPIN.bend, 1e-9, '오른쪽을 친 것');
  near(left.x, SPIN.bend, 1e-9, '왼쪽을 친 것');
  assert.ok(SPIN.bend > 0.17 && SPIN.bend < 0.24);
  assert.ok(right.time > still.time + 0.1 && right.time < 1.05, `${right.time}`);
  // 두 편 모두 제 눈으로 오른쪽을 치면 제 왼쪽으로
  for (const turn of [0, 1]) {
    const s = turn ? -1 : 1;
    const m = at(0, 0.6, 0.2 * s, turn, 1);
    const hit = strike(m, turn, { ...cut(1, 1), dz: -s });
    near(hit.lx * s, -SPIN.bend, 1e-9, `${turn}번 편`);
  }
});

test('어떻게 쳐도 0.72초보다 빠른 것은 없다', () => {
  const rng = makeRng(31);
  let least = 9;
  for (let i = 0; i < 20000; i++) {
    const from = { x: (rng() - 0.5) * 0.5, y: 0.2 + rng() * 0.5, z: 0.05 + rng() * 0.4 };
    least = Math.min(least, aim(from, 1 + (i % 2), i % 2 === 1, any(rng)).time);
  }
  assert.ok(least >= SHOT.smash.fast - 1e-9, `${least}`);
});

test('위를 치면 조금 멀어도 내리치고, 멀리 갈 듯하다가 얕게 뚝 떨어진다', () => {
  const far = { x: 0, y: 0.6, z: 0.38 };
  assert.equal(aim(far, 1, false, cut(1, 0)).kind, 'over');
  const s = aim(far, 1, false, cut(1, 0, 1));
  assert.equal(s.kind, 'smash');
  assert.equal(aim({ ...far, z: 0.5 }, 1, false, cut(1, 0, 1)).kind, 'over', '아주 멀면 안 된다');
  const m = at(0, 0.6, 0.38, 0, 1);
  assert.deepEqual([ready(m), ready(m, 1)], [false, true]);
  strike(m, 0, cut(1, 0, 1));
  const deep = -seems(m, m.t).z;
  assert.ok(deep > -s.z + 0.1, `처음 보이는 자리 ${deep}, 진짜 ${-s.z}`);
  // 가장 세게 떨어질 때는 곧은 것보다 두 배 넘게 빠르다
  const [a, b] = [speed(launch(HIGH, 0, BALL.r, -0.5, 0.72), 0.72, {}), speed(m.flight.leg, m.flight.leg.time, {})];
  assert.ok(b.y < a.y * 1.6, `${a.y} ${b.y}`);
});

test('살살 민 것과 톡은 안 돈다', () => {
  assert.equal(aim(HIGH, 0, false, cut(0.1, 1)).bend, 0);
  const t = aim(HIGH, 0, false, { ...TAP, side: 1, top: 1 });
  assert.deepEqual([t.kind, t.bend, t.dive], ['tap', 0, 0]);
});

test('떨어질 곳의 표시: 곧게 갈 자리에서 시작해 진짜 자리로 옮겨 가고, 남은 시간은 언제나 정직하다', () => {
  for (const [power, side, top] of [[1, 1, 0], [1, -0.6, 0], [1, 0, 1], [0.5, 1, 0], [0.5, 0, 1]]) {
    const m = at(0.05, 0.6, 0.2, 0, 1);
    strike(m, 0, cut(power, side, top));
    const { start, leg } = m.flight;
    const end = { ...landing(m) };
    const off = (t) => {
      const l = seems(m, t);
      assert.equal(l.t, end.t, '떨어지는 때');
      return Math.hypot(l.x - end.x, l.z - end.z);
    };
    // 처음에 보이는 옆자리 = 민 쪽으로 곧게 갔을 자리
    near(seems(m, start).x, 0.05, 1e-6, '처음 보이는 자리');
    let last = Infinity;
    for (let t = start; t <= start + leg.time; t += 0.02) {
      const d = off(t);
      assert.ok(d <= last + 1e-6, '진짜 자리로 다가가기만 한다');
      last = d;
    }
    assert.ok(last < 0.004, `끝 ${last}`);
    // 5cm 안으로 알아챈 다음에 받으러 갈 시간
    let late = 0;
    while (off(start + late) > 0.05) late += 0.005;
    assert.ok(leg.time - late > 0.34, `${power} ${side} ${top}: 남은 ${(leg.time - late).toFixed(2)}초`);
  }
});

test('짐작(foresee)은 본 때가 늦을수록 맞고, 안 도는 풍선은 처음부터 맞다', () => {
  const [p, q] = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }];
  const m = at(0, 0.6, 0.2, 0, 1);
  strike(m, 0, cut(1, 1));
  assert.ok(tricky(m));
  const to = m.t + 0.7;
  ballAt(m, to, q);
  const miss = [0, 0.2, 0.4, 0.6].map((s) => Math.abs(foresee(m, m.t + s, to, p).x - q.x));
  assert.ok(miss[0] > 0.08 && miss[1] < miss[0] && miss[2] < miss[1] && miss[3] < 0.01, `${miss}`);
  near(foresee(m, m.t + 0.2, m.t + 0.2, p).x, ballAt(m, m.t + 0.2, q).x, 1e-9, '지금 자리');
  const s = at(0, 0.6, 0.2, 0, 1);
  strike(s, 0, cut(1, 0));
  assert.equal(tricky(s), false);
  assert.deepEqual(foresee(s, s.t, s.t + 0.5, p), ballAt(s, s.t + 0.5, q));
});

test('도는 풍선을 받으면 도는 쪽으로 튀고, 반대쪽을 눌러 받으면 상쇄된다. 두 번째부터는 안 튄다', () => {
  const from = { x: 0, y: 0.25, z: 0.3 };
  const got = { bend: SPIN.bend, dive: 0 };
  const plain = aim(from, 0, false, TAP);
  const kicked = aim(from, 0, false, TAP, got);
  near(kicked.x - plain.x, SPIN.kick, 1e-9, '튄 만큼');
  // 누른 곳의 반대쪽으로 가므로, 도는 쪽을 눌러 되돌린다
  assert.ok(Math.abs(aim(from, 0, false, { ...TAP, dx: -0.83 }, got).x) < 0.01);
  assert.ok(aim(from, 0, false, TAP, { bend: 0, dive: 1 }).time < plain.time - 0.05, '떨어지던 것은 낮게 뜬다');
  const m = at(0, 0.6, 0.2, 0, 1);
  strike(m, 0, cut(1, 1));
  until(m, () => canHit(m, 1));
  const { x } = ballAt(m, m.t, { x: 0, y: 0, z: 0 });
  assert.ok(strike(m, 1, TAP).lx < x - 0.09, '1번 편이 받은 것도 도는 쪽(-x)으로');
  advance(m, m.t + 0.2);
  const now = ballAt(m, m.t, { x: 0, y: 0, z: 0 }).x;
  near(strike(m, 1, TAP).lx, now, 1e-9, '두 번째');
});

test('회전 값이 없는 옛 Hit과 적어 둔 옛 판도 그대로 이어진다', () => {
  const m = createMatch(0);
  const old = { by: 0, t: 0.5, kind: 'over', power: 0.5, x: 0, y: 0.3, z: 0.3, lx: 0.1, lz: -0.3, time: 1.8 };
  advance(m, 0.5);
  play(m, old);
  const now = JSON.parse(JSON.stringify(m));
  for (const k of ['w', 'fall']) delete now.flight.leg[k];
  for (const k of ['bend', 'dive']) delete now.flight[k];
  const land = [m, now].map((q) => {
    let end = null;
    until(q, () => q.phase !== 'rally', (e) => {
      if (e.type === 'land') end = [e.x, e.z, q.t];
    });
    return end;
  });
  assert.deepEqual(land[0], land[1]);
  near(land[0][0], 0.1, 1e-9, 'x');
});
