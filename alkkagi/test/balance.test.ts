// 컴퓨터 솜씨의 균형: 바늘을 쓰는 사람을 흉내 내어 수백 판을 두게 한다. 더 많이: GAMES=1000 node --test test/balance.test.ts
//
// 사람의 본 (모두 어림잡은 것, 임시값):
// - 놓는 때: 바늘이 가운데를 지나는 순간을 노리고, 버릇처럼 late초 늦고 그 둘레로 sd초만큼 흩어진다.
//   움직이는 것에 맞춰 손을 떼는 일의 흩어짐은 흔히 0.03~0.06초쯤이라고 보았다.
// - 겨누기: 화살표를 보며 끌므로 aim 라디안, 세기는 power만큼 흔들린다.
// - 고르기: 상대 돌을 똑바로 겨눈 수 가운데 가장 좋은 것. careless의 비율로는 아무것이나.
// - 한 번 배운다고 나아지지 않고, 살살 칠지 세게 칠지는 바늘을 생각하지 않고 고른다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beats, bend } from '../src/input/needle.ts';
import { CLASSIC, LEVELS, Thinker, createMatch, makeRng, shoot, spread, type Level } from '../src/sim/index.js';

const PEOPLE = {
  처음: { late: 0.025, sd: 0.07, aim: 0.035, power: 0.08, careless: 0.25 },
  보통: { late: 0.01, sd: 0.045, aim: 0.02, power: 0.05, careless: 0.1 },
  익숙: { late: 0.005, sd: 0.03, aim: 0.015, power: 0.04, careless: 0.05 },
};

/** 사람이 이긴 비율 (무승부는 반) */
function rate(who: keyof typeof PEOPLE, level: Level, games: number, seed = 11): number {
  const p = PEOPLE[who];
  Object.assign(LEVELS, { person: { name: who, tries: [0], powers: [0.5, 0.75, 1], check: 0, ...p } });
  const rng = makeRng(seed);
  let won = 0;
  for (let i = 0; i < games; i++) {
    let m = createMatch(CLASSIC, i % 2);
    while (m.winner === null) {
      let s = new Thinker(m, m.turn === 0 ? ('person' as Level) : level, rng).choose();
      if (m.turn === 0) {
        const off = Math.sin((p.late + spread(rng) * p.sd) * beats(s.power) * Math.PI * 2);
        s = { stone: s.stone, ...bend(s, rng() < 0.5 ? off : -off) };
      }
      const r = shoot(m, s.stone, s.dx, s.dz, s.power);
      assert.ok(r.ok);
      m = r.state;
    }
    won += m.winner === 0 ? 1 : m.winner === 'draw' ? 0.5 : 0;
  }
  delete (LEVELS as Record<string, unknown>)['person'];
  return won / games;
}

const more = Number(process.env['GAMES'] ?? 0);

test('바늘을 쓰는 보통 사람: 쉬움은 대개 이기고, 보통과는 비슷하고, 어려움에는 자주 진다', () => {
  const [easy, normal, hard] = [rate('보통', 'easy', 80), rate('보통', 'normal', 120), rate('보통', 'hard', 40)];
  const all = JSON.stringify({ easy, normal, hard });
  assert.ok(easy >= 0.75, all);
  assert.ok(normal >= 0.35 && normal <= 0.65, all);
  assert.ok(hard >= 0.05 && hard <= 0.4, all);
});

if (more) {
  for (const who of (process.env['WHO']?.split(',') ?? Object.keys(PEOPLE)) as (keyof typeof PEOPLE)[]) {
    test(`${who} 사람 ${more}판씩`, () => {
      for (const l of ['easy', 'normal', 'hard'] as Level[]) console.log(who, LEVELS[l].name, `${(rate(who, l, more, Number(process.env['SEED'] ?? 1)) * 100).toFixed(1)}%`);
    });
  }
}
