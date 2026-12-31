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

// ── 회전: 손 전체가 풍선의 어디에 닿았는지 ──
/** 편 오른손의 마디 스물다섯: 가운뎃손가락 뿌리에서 본 자리와 반지름 (cm). 손가락은 앞(-z)의 조금 위 */
const HAND_CM = [[2.7, -4.4, 8.1, 2.1], [-1.1, -4.5, 5.1, 1.9], [-3.7, -4.6, 3.2, 1.2], [-6.5, -4.2, 1.3, 1], [-8.4, -4.2, -0.3, 0.9], [-0.2, -3.7, 5.1, 2.1], [-2.1, -0.7, 0.3, 1], [-3.8, 0.9, -2.7, 0.9], [-4.8, 1.4, -4.9, 0.8], [-5.5, 1.8, -7, 0.7], [1.5, -3.4, 4.9, 2.1], [0, 0, 0, 1.1], [-0.7, 2.2, -3.6, 0.8], [-1.1, 2.8, -6.2, 0.8], [-1.5, 3.4, -8.6, 0.7], [3.2, -3, 4.5, 1.9], [2, -0.4, 0, 1], [1.8, 1.9, -3.2, 0.8], [1.6, 2.8, -5.7, 0.7], [1.3, 3.4, -8, 0.6], [4, -3.2, 4.2, 1.8], [4, -1.3, 0.1, 0.8], [4.4, 0.4, -2.4, 0.7], [4.7, 0.9, -4.4, 0.6], [4.8, 1.6, -6.5, 0.5]] as const; // prettier-ignore
type How = '편 손' | '손바닥' | '컨트롤러';
/** 손 가운데가 풍선 가운데에서 (dx, dy) 비켜서 앞으로 speed로 지나갈 때의 손짓 */
function whack(how: How, hand: 0 | 1, dx: number, dy: number, speed: number, fps = 72) {
  const ball = V(0, 0.3, 0.3);
  const p = new Paddle(hand);
  const out = meet();
  const mats = new Float32Array(25 * 16);
  const radii = new Float32Array(HAND_CM.map((j) => j[3] / 100));
  const mirror = hand ? 1 : -1;
  // 손바닥: 손을 세워서 손바닥이 앞을 보게 (손가락이 위)
  const c = Math.cos(how === '손바닥' ? 1.15 : 0);
  const s = Math.sin(how === '손바닥' ? 1.15 : 0);
  for (let i = 0; i < 400; i++) {
    const z = ball.z + 0.35 - (speed / fps) * i;
    if (how === '컨트롤러') p.pad(grip(ball.x + dx, ball.y + dy, z), i / fps, same, 1);
    else {
      HAND_CM.forEach(([x, y, w], j) => {
        mats[j * 16 + 12] = ball.x + dx + (x * mirror) / 100;
        mats[j * 16 + 13] = ball.y + dy + (y * c - w * s) / 100;
        mats[j * 16 + 14] = z + (y * s + w * c) / 100;
      });
      p.joints({ valid: true, mats, radii } as never, i / fps, same, 1);
    }
    if (!p.meets(ball, ball, out)) continue;
    const v = V(0, 0, 0);
    const fast = p.speed(out.i, 1, v);
    const face = V(0, 0, 0);
    p.faces(out.k, ball, 1, face);
    return swing(v, out.n, fast, face);
  }
  return null;
}
const HOWS: readonly How[] = ['편 손', '손바닥', '컨트롤러'];

test('손바닥이나 장갑의 가운데로 똑바로 치면 언제나 곧다: 양손, 맨손과 컨트롤러, 3cm쯤 비켜도', () => {
  for (const how of HOWS)
    for (const hand of [0, 1] as const)
      for (const speed of [1, 1.8, 3, 6])
        for (const dx of [-0.03, -0.015, 0, 0.015, 0.03])
          for (const dy of [-0.02, 0, 0.02]) {
            const t = whack(how, hand, dx, dy, speed)!;
            assert.ok(t && t.kind === 'push');
            assert.deepEqual([Math.abs(t.side ?? 0), t.top ?? 0], [0, 0], `${how} ${hand} ${speed}m/s (${dx}, ${dy})`);
          }
});

test('일부러 옆을 치면 언제나 돈다: 양손, 맨손과 컨트롤러', () => {
  for (const how of HOWS)
    for (const hand of [0, 1] as const)
      for (const speed of [1.2, 2.4, 4])
        for (const s of [-1, 1]) {
          const got: number[] = [];
          for (let off = 0.04; off < 0.25; off += 0.01) {
            const t = whack(how, hand, off * s, 0, speed);
            if (!t) break;
            got.push((t.side ?? 0) * s);
          }
          const what = `${how} ${hand ? '오른손' : '왼손'} ${s > 0 ? '오른쪽' : '왼쪽'} ${speed}m/s: ${got.map((v) => v.toFixed(2))}`;
          assert.ok(got.every((v) => v >= 0), what);
          // 닿는 끝자리 3cm는 언제나 절반 넘게
          assert.ok(got.slice(-3).every((v) => v > 0.5), what);
        }
});

test('풍선의 위를 앞으로 치면 윗 회전, 양손이 같다', () => {
  for (const how of HOWS)
    for (const hand of [0, 1] as const) {
      const got: number[] = [];
      for (let off = 0.04; off < 0.3; off += 0.01) {
        const t = whack(how, hand, 0, off, 3);
        if (!t) break;
        assert.equal(Math.abs(t.side ?? 0), 0);
        got.push(t.top ?? 0);
      }
      assert.ok(got.slice(-3).every((v) => v > 0.5), `${how} ${hand}: ${got.map((v) => v.toFixed(2))}`);
    }
});
