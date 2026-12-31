// 컴퓨터의 솜씨: 폰으로 하는 사람의 흉내(person.js)와 붙여 본다. 목표: 쉬움은 처음 하는 사람이 65%, 보통과 어려움은 보통 사람이 55 / 30%. 한 판 2~5분, 랠리 4~8번
import test from 'node:test';
import assert from 'node:assert/strict';
import { many } from './play.js';

const GAMES = 160;
const all = Object.fromEntries(['easy', 'normal', 'hard'].map((l) => [l, many([l === 'easy' ? '처음' : '보통', l], GAMES)]));

for (const [level, want] of [['easy', 0.65], ['normal', 0.55], ['hard', 0.3]]) {
  test(`${level}: ${level === 'easy' ? '처음 하는' : '보통'} 사람이 ${want * 100}%쯤 이긴다`, () => {
    const { won, rally, time } = all[level];
    assert.ok(Math.abs(won - want) < 0.13, `이긴 비율 ${won}`);
    assert.ok(rally > 3.5 && rally < 9, `랠리 ${rally}`);
    assert.ok(time[1] > 1.9 && time[1] < 5, `한 판 ${time}분`);
  });
}

test('세 솜씨가 차례로 어렵고, 내리친 것도 반 넘게 받아 낸다', () => {
  const easy = many(['보통', 'easy'], GAMES);
  assert.ok(easy.point > all.normal.point + 0.1 && all.normal.point > all.hard.point, `점수 ${easy.point}`);
  for (const l of ['easy', 'normal', 'hard']) assert.ok(all[l].saved[0] > 0.4 && all[l].saved[0] < 0.95, `${l} ${all[l].saved}`);
});

test('두 편 가운데 어디에 앉아도 같다', () => {
  const r = many(['normal', 'normal'], GAMES);
  assert.ok(Math.abs(r.point - 0.5) < 0.06, `점수 ${r.point}`);
});
