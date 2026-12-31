// 숫자를 바꾼 뒤 솜씨를 다시 잰다: node test/tune.js [판수] [사람]
import { many } from './play.js';

const [games = 200, who = '보통'] = process.argv.slice(2);
for (const l of ['easy', 'normal', 'hard']) {
  const r = many([who, l], Number(games));
  console.log(l.padEnd(7), `사람이 이김 ${(r.won * 100).toFixed(0)}%  점수 ${(r.point * 100).toFixed(0)}%  넘긴 번 ${r.rally.toFixed(1)}  한 판 ${r.time.join(' / ')}분  받은 강타(사람, 컴퓨터) ${r.smashes.map((v) => v.toFixed(1))}/점, 받아 냄 ${r.saved.map((v) => (v * 100).toFixed(0))}%  친 번 ${r.hits.toFixed(1)}/점`, JSON.stringify(r.kinds));
}
