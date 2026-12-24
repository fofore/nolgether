// 당겨 놓기의 시험
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pull } from '../src/input/pull.ts';
import { PULL, type InputKind } from '../src/numbers.ts';

/** 처음 자리에서 (x, z)까지 sec 동안 당긴다 */
function drag(p: Pull, t: number, from: number[], to: number[], sec: number): number {
  const n = Math.round(sec * 72);
  for (let i = 1; i <= n; i++) p.move(t + i / 72, from[0]! + ((to[0]! - from[0]!) * i) / n, from[1]! + ((to[1]! - from[1]!) * i) / n);
  return t + sec;
}

for (const kind of ['hand', 'controller', 'mouse'] as InputKind[]) {
  test(`${kind}: 당긴 반대쪽으로, 길수록 세게, 끝은 100%`, () => {
    const p = new Pull(kind, 0, 0.1, 0.1);
    let t = drag(p, 0.1, [0.1, 0.1], [0.1, 0.1 + PULL[kind].most * 0.6], 0.4);
    for (let i = 0; i < 20; i++) p.move((t += 1 / 72), 0.1, 0.1 + PULL[kind].most * 0.6);
    const half = p.release(t)!;
    assert.ok(half.dz < -0.999 && half.power > 0.4 && half.power < 0.65, JSON.stringify(half));
    const q = new Pull(kind, 0, 0, 0);
    t = drag(q, 0.1, [0, 0], [-0.4, 0], 0.4);
    const full = q.release(t)!;
    assert.equal(full.power, 1);
    assert.ok(full.dx > 0.999);
  });
  test(`${kind}: 조금만 당기거나 되돌아와서 놓으면 취소`, () => {
    const p = new Pull(kind, 0, 0, 0);
    assert.equal(p.release(drag(p, 0.1, [0, 0], [0, 0.015], 0.2)), null);
    const q = new Pull(kind, 0, 0, 0);
    let t = drag(q, 0.1, [0, 0], [0, 0.1], 0.3);
    t = drag(q, t, [0, 0.1], [0, 0], 0.2);
    assert.equal(q.release(t), null);
  });
}

test('손: 손가락을 펴며 튄 자리는 조준에 섞이지 않는다', () => {
  const p = new Pull('hand', 0, 0, 0);
  let t = drag(p, 0.1, [0, 0], [0, 0.08], 0.4);
  for (let i = 0; i < 20; i++) p.move((t += 1 / 72), 0, 0.08);
  t = drag(p, t, [0, 0.08], [0.02, 0.07], 0.05);
  const a = p.release(t)!;
  assert.ok(Math.abs(a.dx) < 0.02, `${a.dx}`);
});

test('손이 잠깐 안 보이는 것은 봐주고 길면 취소', () => {
  const p = new Pull('hand', 0, 0, 0);
  p.move(0.5, 0, 0.05);
  assert.equal(p.unseen(0.55), false);
  assert.equal(p.unseen(0.7), true);
});
