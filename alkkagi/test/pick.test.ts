// 무엇을 꼬집었는지 고르기의 시험. 특히 판 옮기기가 돌 치기를 가로채지 않는지
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { NONE, pick, type Plate, type Reach, type Scene } from '../src/input/pick.ts';
import { PICK } from '../src/numbers.ts';

const grip: Plate = { id: 'grip', center: new Vector3(0, 0.02, 0.305), right: new Vector3(1, 0, 0), up: new Vector3(0, 0.7071, -0.7071), w: 0.095, h: 0.018 };
const scene: Scene = { stones: [{ id: 0, x: 0.22, z: 0.235 }, { id: 1, x: 0, z: 0.165 }], stoneY: 0.064, plates: [{ ...grip, id: 'level', center: new Vector3(0.37, 0.08, 0) }], grip, box: { x: 0, z: 0, w: 0.25, d: 0.25, h: 0.055 } };
const hand = (x: number, y: number, z: number, to: number[] = [0, 9, 9]): Reach => ({ p: new Vector3(x, y, z), o: new Vector3(x, y, z), d: new Vector3(to[0]! - x, to[1]! - y, to[2]! - z).normalize(), aims: true, near: PICK.stoneNear });

test('판 끝에 있는 돌 곁에서는 모서리가 아니라 돌', () => {
  assert.deepEqual(pick(hand(0.23, 0.06, 0.255), scene, NONE, 0.0225), { what: 'stone', id: 0 });
});
test('돌이 없는 모서리와 옆면은 판 잡기, 판 위쪽 안은 아무것도 아님', () => {
  assert.equal(pick(hand(-0.27, 0.03, 0), scene, NONE, 0.0225).what, 'rim');
  assert.equal(pick(hand(-0.1, 0.07, -0.05), scene, NONE, 0.0225).what, 'none');
});
test('손이 판 위에 있으면 광선이 돌을 가리켜도 멀리 있는 돌을 집지 않는다', () => {
  assert.equal(pick(hand(0, 0.1, 0.05, [0, 0.064, 0.165]), scene, NONE, 0.0225).what, 'none');
});
test('멀리서는 광선으로 돌, 단추, 손잡이', () => {
  assert.deepEqual(pick(hand(0.1, 0.35, 0.6, [0, 0.064, 0.165]), scene, NONE, 0.0225), { what: 'stone', id: 1 });
  assert.deepEqual(pick(hand(0.1, 0.35, 0.6, [0.37, 0.08, 0]), scene, NONE, 0.0225), { what: 'button', id: 'level' });
  assert.equal(pick(hand(0.1, 0.35, 0.6, [0, 0.02, 0.305]), scene, NONE, 0.0225).what, 'grip');
});
