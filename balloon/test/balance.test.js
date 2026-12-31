// 컴퓨터의 솜씨: 폰으로 하는 사람의 흉내(person.js)와 붙여 본다. 목표: 쉬움은 처음 하는 사람이 65%, 보통과 어려움은 보통 사람이 55 / 30%. 한 판 2~5분, 랠리 4~8번
import test from 'node:test';
import assert from 'node:assert/strict';
import { SPIN } from '../src/sim/index.js';
import { many, playOut } from './play.js';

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

test('회전: 섞어 쓰면 곧은 것만 칠 때만큼은 이기고, 돌리기만 하는 것이 더 낫지는 않다', () => {
  for (const level of ['normal', 'hard']) {
    const [straight, wise, only] = ['보통-곧게', '보통-때맞춰', '보통-회전만'].map((who) => many([who, level], GAMES).point);
    assert.ok(wise > straight - 0.015, `${level}: 섞어서 ${wise}, 곧게 ${straight}`);
    assert.ok(only < wise + 0.025, `${level}: 회전만 ${only}, 섞어서 ${wise}`);
  }
});

test('컴퓨터도 회전에 속지만, 내리친 것은 종류마다 반 넘게 받아 낸다. 쉬움은 회전을 안 쓴다', () => {
  const seen = {};
  let last = null;
  for (let i = 0; i < 90; i++)
    playOut(['보통', 'normal'], 5 + i * 7919, i % 2, (e) => {
      if (e.type === 'land') last = null;
      if (e.type !== 'hit') return;
      if (last && e.hit.by === 1) last[1]++, (last = null);
      if (e.hit.by || e.hit.kind !== 'smash') return;
      const name = Math.abs(e.hit.bend) > SPIN.bend * 0.3 ? '옆' : e.hit.dive > 0.3 ? '위' : '곧은';
      last = seen[name] ??= [0, 0];
      last[0]++;
    });
  for (const k of ['곧은', '옆', '위']) assert.ok(seen[k][0] > 60 && seen[k][1] / seen[k][0] > 0.5 && seen[k][1] / seen[k][0] < 0.95, `${k} ${seen[k]}`);
  for (const [level, spun] of [['easy', false], ['normal', true], ['hard', true]]) {
    let n = 0;
    playOut([level, level], 9, 0, (e) => e.type === 'hit' && (e.hit.bend || e.hit.dive) && n++);
    assert.equal(n > 0, spun, `${level} ${n}`);
  }
});
