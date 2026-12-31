// VR의 손: 지나온 길로 닿기, 손놀림을 손짓으로
import test from 'node:test';
import assert from 'node:assert/strict';
import './three-here.mjs';
const { PAD, Paddle, swing } = await import('../src/input/paddles.ts');
const { HAND } = await import('../src/numbers.ts');
const { BALL, aim, makeRng } = await import('../src/sim/index.js');

const same = (v: { x: number; y: number; z: number }) => v;
/** 손잡이를 (x, y, z)에. 손가락은 -z */
const grip = (x: number, y: number, z: number): Float32Array => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
const V = (x: number, y: number, z: number) => ({ x, y, z });
const meet = () => ({ k: 0, i: 0, n: V(0, 0, 0) });

test('아무리 빠른 손도, 어느 쪽에서 와도 뚫고 지나가지 않는다', () => {
  const rng = makeRng(4);
  const ball = V(0, 0.3, 0.3);
  for (const speed of [0.3, 1, 3, 8, 15])
    for (const fps of [72, 90])
      for (let k = 0; k < 60; k++) {
        // 풍선 가운데를 지나는 아무 방향
        const u = V(rng() - 0.5, rng() - 0.5, rng() - 0.5);
        const len = Math.hypot(u.x, u.y, u.z);
        const p = new Paddle(1);
        const out = meet();
        let hits = 0;
        let far = 1;
        const step = speed / fps;
        for (let i = 0; i < 2000 && far > -1; i++, far -= step) {
          const q = V(ball.x + (u.x / len) * far, ball.y + (u.y / len) * far, ball.z + (u.z / len) * far + 0.036);
          p.pad(grip(q.x, q.y, q.z), i / fps, same, 1);
          if (p.free && p.meets(ball, ball, out)) {
            hits++;
            p.free = false;
            // 닿은 순간의 거리는 두 반지름의 합
            const r = PAD[out.i]![3] + BALL.r;
            const at = [0, 1, 2].map((j) => p.was[out.i * 3 + j]! + (p.now[out.i * 3 + j]! - p.was[out.i * 3 + j]!) * out.k);
            const d = Math.hypot(ball.x - at[0]!, ball.y - at[1]!, ball.z - at[2]!);
            assert.ok(Math.abs(d - r) < 1e-4, `${d} ${r}`);
            // 손에서 풍선 쪽은 손이 가는 쪽과 얼추 같다
            assert.ok(-(out.n.x * u.x + out.n.y * u.y + out.n.z * u.z) / len > 0.2);
          }
        }
        assert.equal(hits, 1, `${speed}m/s ${fps}장`);
      }
});

test('스쳐 비껴가는 손은 치지 않고, 풍선이 멈춘 손으로 날아와도 닿는다', () => {
  const p = new Paddle(0);
  const out = meet();
  for (let i = 0; i < 90; i++) {
    p.pad(grip(-0.5 + i / 60, 0.3 + BALL.r + 0.06, 0.3), i / 90, same, 1);
    assert.equal(p.meets(V(0, 0.3, 0.3), V(0, 0.3, 0.3), out), false);
  }
  p.pad(grip(0, 0.1, 0.33), 2, same, 1);
  p.pad(grip(0, 0.1, 0.33), 2.01, same, 1);
  assert.equal(p.meets(V(0, 0.5, 0.3), V(0, 0.02, 0.3), out), true);
  assert.ok(out.k > 0.4 && out.k < 0.9 && out.n.y > 0.9);
});

test('빠르기는 방의 m/s: 코트를 2.5배로 키워도 같은 손놀림은 같은 세기', () => {
  for (const scale of [0.5, 1, 2.5]) {
    const p = new Paddle(1);
    const small = (v: { x: number; y: number; z: number }) => ((v.x /= scale), (v.y /= scale), (v.z /= scale), v);
    for (let i = 0; i < 10; i++) p.pad(grip(0, 1, 1 - (i / 90) * 2), i / 90, small, scale);
    const v = V(0, 0, 0);
    assert.ok(Math.abs(p.speed(0, scale, v) - 2) < 0.01, `${p.speed(0, scale, v)}`);
    assert.ok(v.z < -1.99);
  }
});

test('손놀림: 위로 올려 치면 톡, 앞으로 치면 그쪽으로, 빠를수록 세게', () => {
  const up = swing(V(0, 1, 0), V(0, 1, 0), 1);
  assert.equal(up.kind, 'tap');
  const on = swing(V(0, 0, -1.5), V(0, 0, -1), 1.5);
  assert.equal(on.kind, 'push');
  assert.ok(on.dz < -0.99);
  const right = swing(V(1, 0, -1), V(0.6, 0, -0.8), Math.SQRT2);
  assert.ok(right.kind === 'push' && right.dx > 0.4 && right.dz < -0.5);
  // 넘기려고 앞으로 올려 친 손
  const lift = swing(V(0, 1, -1), V(0, 0.7, -0.7), Math.SQRT2);
  assert.equal(lift.kind, 'push');
  assert.equal(aim({ x: 0, y: 0.3, z: 0.3 }, 0, false, lift).kind, 'over');
  // 위에서 내려찍으면 앞으로
  const chop = swing(V(0, -2, 0), V(0, -1, 0), 2);
  assert.ok(chop.kind === 'push' && chop.dz < -0.99);
  // 가만히 있던 손에 떨어진 풍선
  assert.equal(swing(V(0, 0, 0), V(0, 1, 0), 0).kind, 'tap');
  let last = -1;
  for (const v of [0.6, 1.2, 1.8, 2.4]) {
    const { power } = swing(V(0, 0, -v), V(0, 0, -1), v);
    assert.ok(power > last);
    last = power;
  }
  assert.equal(swing(V(0, 0, -9), V(0, 0, -1), 9).power, 1, '가장 센 힘은 정해져 있다');
  assert.ok(HAND.fast < 4);
});

test('손이 사라졌다가 나타나면 그사이의 길로는 치지 않는다', () => {
  const p = new Paddle(1);
  p.pad(grip(0, 0.3, 0.9), 0, same, 1);
  p.forget();
  p.pad(grip(0, 0.3, -0.3), 0.1, same, 1);
  assert.equal(p.meets(V(0, 0.3, 0.3), V(0, 0.3, 0.3), meet()), false);
});
