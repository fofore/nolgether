// 무엇을 꼬집었는지 고르기의 시험. 특히 판 움직이기가 돌 치기를 가로채지 않는지
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { NONE, pick, type Plate, type Reach, type Scene } from '../src/input/pick.ts';
import { PICK } from '../src/numbers.ts';

const level: Plate = { id: 'level', center: new Vector3(0.37, 0.08, 0), right: new Vector3(1, 0, 0), up: new Vector3(0, 0.7071, -0.7071), w: 0.095, h: 0.018 };
/** touches = 손끝이 테두리에 바짝, reaches = 테두리가 잡힐 만큼 가까움 */
const scene = (touches = false, reaches = touches, over = false): Scene => ({
  stones: [{ id: 0, x: 0.22, y: 0.064, z: 0.235 }, { id: 1, x: 0, y: 0.064, z: 0.165 }],
  r: 0.0225,
  plates: [level],
  over,
  rim: { touches: () => touches, reaches: () => reaches },
});
const hand = (x: number, y: number, z: number, to: number[] = [0, 9, 9]): Reach => ({ p: new Vector3(x, y, z), o: new Vector3(x, y, z), d: new Vector3(to[0]! - x, to[1]! - y, to[2]! - z).normalize(), aims: true, near: PICK.stoneNear });
const RIM = { what: 'rim' } as const;

test('판 끝에 있는 돌 곁에서는 테두리에 닿아도 돌', () => {
  assert.deepEqual(pick(hand(0.23, 0.06, 0.255), scene(true), NONE), { what: 'stone', id: 0 });
});
test('단추에 닿은 손도 테두리보다 단추', () => {
  assert.deepEqual(pick(hand(0.37, 0.09, 0), scene(true), NONE), { what: 'button', id: 'level' });
});
test('손끝이 테두리에 바짝 붙었으면 광선이 돌을 가리켜도 테두리', () => {
  assert.deepEqual(pick(hand(-0.27, 0.03, 0, [0, 0.064, 0.165]), scene(true), NONE), RIM);
});
test('조금 떨어졌으면 광선이 가리키는 돌이 먼저, 아무것도 안 가리키면 테두리', () => {
  assert.deepEqual(pick(hand(-0.29, 0.06, 0, [0, 0.064, 0.165]), scene(false, true), NONE), { what: 'stone', id: 1 });
  assert.deepEqual(pick(hand(-0.29, 0.06, 0), scene(false, true), NONE), RIM);
});
test('손이 판 위에 있으면 광선이 돌을 가리켜도 멀리 있는 돌을 집지 않는다', () => {
  assert.equal(pick(hand(0, 0.12, 0.05, [0, 0.064, 0.165]), scene(false, false, true), NONE).what, 'none');
});
test('멀리서는 광선으로 돌과 단추', () => {
  assert.deepEqual(pick(hand(0.1, 0.35, 0.6, [0, 0.064, 0.165]), scene(), NONE), { what: 'stone', id: 1 });
  assert.deepEqual(pick(hand(0.1, 0.35, 0.6, [0.37, 0.08, 0]), scene(), NONE), { what: 'button', id: 'level' });
});
test('보통 화면에는 테두리가 없다', () => {
  assert.equal(pick(hand(-0.27, 0.03, 0), { ...scene(true), rim: null }, NONE).what, 'none');
});
