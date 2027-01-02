// 단계마다 화면과 함께 끝까지. 오래 걸려서 나누어 함께 돌린다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stages } from './view-kit.mjs';

test('87~100단계: 상자와 눈과 낙엽과 목표의 숫자까지, 보이는 판이 규칙의 판과 같다', () => {
  const r = stages(87, 100);
  assert.ok(r.won >= 2 && r.lost >= 1 && r.lights > 150, JSON.stringify(r));
  assert.ok(r.opened > 20 && r.thawed > 30 && r.hatched > 3, JSON.stringify(r));
});
