// 규칙과 물리의 시험: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLASSIC, LEVELS, PHYS, STONE, Thinker, createMatch, isSupported, left, makeRng, refuse, shoot } from '../src/sim/index.js';

/** 돌을 마음대로 놓은 판. list = [주인, x, z] */
function put(list, over = {}) {
  const map = { ...CLASSIC, ...over };
  return { ...createMatch(map, 0), stones: list.map(([owner, x, z], id) => ({ id, owner, x, z, on: true })) };
}

function playOut(levels, seed, first) {
  const rng = makeRng(seed);
  let m = createMatch(CLASSIC, first);
  while (m.winner === null) {
    assert.ok(m.shots < 400, '끝나지 않는 판');
    const s = new Thinker(m, levels[m.turn], rng).choose();
    const r = shoot(m, s.stone, s.dx, s.dz, s.power);
    assert.ok(r.ok);
    m = r.state;
  }
  return m;
}

test('같은 수는 언제나 똑같은 답', () => {
  const m = createMatch(CLASSIC, 0);
  const a = shoot(m, 1, 0.31, -1, 0.83);
  const b = shoot(JSON.parse(JSON.stringify(m)), 1, 0.31, -1, 0.83);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.deepEqual(m, createMatch(CLASSIC, 0), '원래 상태는 그대로');
  assert.equal(JSON.stringify(playOut(['hard', 'normal'], 5, 0)), JSON.stringify(playOut(['hard', 'normal'], 5, 0)));
});

test('반 바퀴 돌려 놓고 해도 똑같은 답 (온라인의 둘째 사람은 돌려서 본다)', () => {
  const turn = (m) => ({ ...m, stones: m.stones.map((s) => ({ ...s, x: -s.x, z: -s.z })) });
  const rng = makeRng(12);
  for (let n = 0; n < 200; n++) {
    let m = createMatch(CLASSIC, n % 2);
    while (m.winner === null) {
      const mine = m.stones.filter((s) => s.on && s.owner === m.turn);
      const s = mine[Math.floor(rng() * mine.length)];
      const [dx, dz, power] = [rng() - 0.5, (rng() - 0.3) * (m.turn ? 1 : -1), rng()];
      const a = shoot(m, s.id, dx, dz, power);
      const b = shoot(turn(m), s.id, -dx, -dz, power);
      assert.equal(JSON.stringify(turn(b.state)), JSON.stringify(a.state));
      m = a.state;
    }
  }
});

test('기록의 마지막 장면이 새 상태와 같다', () => {
  const r = shoot(createMatch(CLASSIC, 0), 2, 0.05, -1, 0.9);
  const f = r.roll.frames.at(-1);
  r.state.stones.forEach((s, i) => {
    assert.equal(f[i * 2], s.x);
    assert.equal(f[i * 2 + 1], s.z);
  });
});

test('가운데가 판을 벗어난 돌은 떨어지고, 남은 돌은 모두 판 위에 있다', () => {
  const r = shoot(put([[0, 0, 0.1], [0, 0.2, 0.2], [1, 0, -0.2], [1, 0.2, -0.2]]), 0, 0, -1, 1);
  const falls = r.roll.events.filter((e) => e.type === 'fall').map((e) => e.id);
  assert.ok(falls.includes(2));
  assert.equal(r.state.stones[2].on, false);
  for (const s of r.state.stones) if (s.on) assert.ok(isSupported(CLASSIC, s.x, s.z));
});

test('부딪힌 돌끼리 겹치지 않는다', () => {
  const rng = makeRng(9);
  for (let n = 0; n < 200; n++) {
    let m = createMatch(CLASSIC, n % 2);
    for (let k = 0; k < 6 && m.winner === null; k++) {
      const mine = m.stones.filter((s) => s.on && s.owner === m.turn);
      const a = rng() * Math.PI * 2;
      m = shoot(m, mine[Math.floor(rng() * mine.length)].id, Math.cos(a), Math.sin(a), rng()).state;
      const on = m.stones.filter((s) => s.on);
      for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) assert.ok(Math.hypot(on[i].x - on[j].x, on[i].z - on[j].z) > STONE.r * 2 - 1e-6);
    }
  }
});

test('이기기, 지기, 무승부', () => {
  const win = shoot(put([[0, 0, 0.1], [1, 0, -0.2]]), 0, 0, -1, 0.9);
  assert.equal(win.state.winner, 0);
  const lose = shoot(put([[0, 0, 0.2], [1, 0, -0.2]]), 0, 0, 1, 1);
  assert.equal(lose.state.winner, 1);
  // 비스듬히 맞아 둘 다 떨어짐
  const draw = shoot(put([[0, 0, -0.2], [1, 0.03, -0.235]]), 0, 0, -1, 1);
  assert.deepEqual([draw.state.winner, left(draw.state, 0), left(draw.state, 1)], ['draw', 0, 0]);
  assert.equal(shoot(win.state, 0, 0, -1, 0.5).reason, 'over');
});

test('차례는 번갈아, 규칙에 없는 수는 거절', () => {
  const m = createMatch(CLASSIC, 0);
  const no = (...a) => {
    const r = shoot(m, ...a);
    assert.equal(r.ok, false);
    return r.reason;
  };
  assert.equal(no(5, 0, 1, 0.5), 'turn');
  assert.equal(no(0, 0, -1, 0.5, 1), 'turn');
  assert.equal(no(99, 0, 1, 0.5), 'stone');
  assert.equal(no(-1, 0, 1, 0.5), 'stone');
  assert.equal(no('0', 0, 1, 0.5), 'stone');
  assert.equal(no(0.5, 0, 1, 0.5), 'stone');
  assert.equal(no(0, 0, 0, 0.5), 'aim');
  assert.equal(no(0, NaN, 1, 0.5), 'aim');
  assert.equal(no(0, Infinity, 1, 0.5), 'aim');
  assert.equal(no(0, '1', 1, 0.5), 'aim');
  assert.equal(no(0, 0, -1, 1.01), 'power');
  assert.equal(no(0, 0, -1, -0.1), 'power');
  assert.equal(no(0, 0, -1, NaN), 'power');
  const next = shoot(m, 0, 0, -1, 0.1).state;
  assert.equal(next.turn, 1);
  assert.equal(refuse(next, 0, 0, -1, 0.5), 'turn');
  const gone = { ...m, stones: m.stones.map((s) => (s.id === 0 ? { ...s, on: false } : s)) };
  assert.equal(shoot(gone, 0, 0, -1, 0.5).reason, 'gone');
});

test('끝없이 도는 계산은 없다', () => {
  // 하나도 안 느려지는 판이라도 정해진 시간에 끝난다
  const slick = put([[0, 0, 0], [1, 0.2, 0.2]], { drag: 0, solids: [{ kind: 'rect', x: 0, z: 0, w: 1e6, d: 1e6 }] });
  const r = shoot(slick, 0, 1, 0, 1);
  assert.ok(r.roll.time <= PHYS.longest + 0.1);
  let longest = 0;
  const rng = makeRng(3);
  for (let i = 0; i < 300; i++) longest = Math.max(longest, shoot(createMatch(CLASSIC, 0), i % 5, rng() - 0.5, -rng(), rng() || 1).roll.time);
  assert.ok(longest < 4, `${longest}`);
});

test('다음 맵과 네 사람: 구멍, 섬, 얼음, 여러 사람도 데이터만으로', () => {
  const hole = put([[0, 0, 0.2], [1, 0.2, -0.2]], { holes: [{ kind: 'circle', x: 0, z: 0, r: 0.06 }] });
  assert.equal(shoot(hole, 0, 0, -1, 0.7).state.stones[0].on, false);
  const wood = shoot(put([[0, -0.2, 0], [1, 0.2, 0.2]]), 0, 1, 0, 0.1).state.stones[0].x;
  const ice = shoot(put([[0, -0.2, 0], [1, 0.2, 0.2]], { drag: 0.3 }), 0, 1, 0, 0.1).state.stones[0].x;
  assert.ok(ice > wood + 0.03);
  const four = createMatch({ ...CLASSIC, starts: [[{ x: 0, z: 0.2 }], [{ x: 0.2, z: 0 }], [{ x: 0, z: -0.2 }], [{ x: -0.2, z: 0 }]] }, 0);
  // 1번 사람이 떨어지면 다음은 2번 사람
  const r = shoot({ ...four, stones: four.stones.map((s) => (s.id === 1 ? { ...s, on: false } : s)) }, 0, 0, -1, 0.05);
  assert.equal(r.state.turn, 2);
});

test('어려움은 쉬움을, 보통도 쉬움을 뚜렷이 이긴다', () => {
  const rate = (a, b, n) => {
    let w = 0;
    for (let i = 0; i < n; i++) if (playOut([a, b], 100 + i, i % 2).winner === 0) w++;
    return w / n;
  };
  const hard = rate('hard', 'easy', 60);
  const normal = rate('normal', 'easy', 60);
  assert.ok(hard >= 0.85, `어려움 ${hard}`);
  assert.ok(normal >= 0.6, `보통 ${normal}`);
  assert.deepEqual(Object.keys(LEVELS), ['easy', 'normal', 'hard']);
});
