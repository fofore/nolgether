// 저절로 두는 사람들로 판의 길이와 솜씨 차이를 지킨다. 자세히 재려면 `npm.cmd run tune`
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { casual, play, random, tidy } from './players.js';

const N = 14;
const mid = (l) => l.sort((a, b) => a - b)[l.length >> 1];
const games = (p) => Array.from({ length: N }, (_, i) => play(p, i * 101 + 3));

test('판은 끝나고, 편하게 놀면 2~4분쯤이고, 잘 둘수록 점수가 높다', () => {
  const r = games(random);
  const c = games(casual);
  const t = games(tidy);
  assert.ok([...r, ...c, ...t].every((g) => g.ended));
  const long = mid(c.map((g) => g.seconds));
  assert.ok(long > 120 && long < 250, `${long}초`);
  const [a, b, d] = [r, c, t].map((l) => mid(l.map((g) => g.score)));
  assert.ok(b > a * 1.4 && d > a * 1.7, `${a} ${b} ${d}`);
});
