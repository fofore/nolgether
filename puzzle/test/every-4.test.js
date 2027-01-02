// 단계마다 끝까지 여러 판. 오래 걸려서 넷으로 나누어 함께 돌린다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { every } from './stage-kit.mjs';

test('78~100단계: 아무렇게나 둬도, 떨어지는 중에 마구 만져도, 사람처럼 둬도 잠기거나 어긋나지 않는다', () => {
  const rate = every(78, 100);
  assert.ok(rate > 0.4 && rate < 0.9, String(rate));
});
