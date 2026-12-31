// 회전이 얼마나 먹히는지: 치는 것의 종류마다 상대가 받아 낸 비율. node test/kinds.js [판수] [사람]
import { playOut } from './play.js';
import { SPIN } from '../src/sim/index.js';

const [games = 150, who = '보통'] = process.argv.slice(2);
const name = (h) => (h.kind === 'smash' ? '내리치기 ' : '넘기기 ') + (Math.abs(h.bend) > SPIN.bend * 0.3 ? '옆' : h.dive > 0.3 ? '위' : '곧은');
for (const level of ['easy', 'normal', 'hard']) {
  const seen = [{}, {}];
  let last = null;
  for (let i = 0; i < games; i++)
    playOut([who, level], 1 + i * 7919, i % 2, (e) => {
      if (e.type === 'hit') {
        // 받은 쪽이 한 번이라도 건드렸으면 받아 낸 것
        if (last && e.hit.by !== last.by) seen[last.by][name(last)][1]++, (last = null);
        if (e.hit.kind === 'over' || e.hit.kind === 'smash') (seen[e.hit.by][name(e.hit)] ??= [0, 0])[0]++, (last = e.hit);
      } else if (e.type === 'land') last = null;
    });
  const show = (s) => Object.entries(s).sort().map(([k, [n, ok]]) => `${k} ${((ok / n) * 100).toFixed(0)}%(${n})`).join('  ');
  console.log(`${level}\n  사람이 친 것을 컴퓨터가 받아 냄: ${show(seen[0])}\n  컴퓨터가 친 것을 사람이 받아 냄: ${show(seen[1])}`);
}
