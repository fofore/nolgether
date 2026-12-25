// 겨루기의 균형 재기: 컴퓨터끼리 화면 없이 여러 판을 둔다. node tools/tune.mjs [판 수] [limit]
// 사람은 이렇게 흉내 낸다: 꼼꼼 = 2초 남짓에 하나씩, 눈에 띄는 것 열 가운데 가장 나은 것. 느긋 = 3초에 하나씩, 셋 가운데.
import { RULES } from '../../shared/room/rules.js';
import { LEVELS } from '../src/numbers.js';
import { blow, createBoard, tick } from '../src/sim/board.js';
import { createRival, play } from '../src/sim/rival.js';

const games = +(process.argv[2] ?? 200);
const limit = +(process.argv[3] ?? RULES.puzzle.limit);
Object.assign(LEVELS, {
  꼼꼼: { name: '', first: 80, pace: 90, spread: 80, look: 10, slip: 3 },
  느긋: { name: '', first: 100, pace: 130, spread: 100, look: 3, slip: 6 },
});
const SHORT = { easy: '쉬움', normal: '보통', hard: '어려움' };
const name = (/** @type {string} */ k) => SHORT[k] ?? k;

/** 한 판. 왼쪽이 이기면 1, 지면 -1, 비기면 0 */
function game(seed, left, right) {
  const b = [createBoard(seed), createBoard(seed)];
  const r = [createRival(seed * 2 + 1, left), createRival(seed * 3 + 2, right)];
  let turns = 0;
  let lead = 0;
  let covered = 0;
  let most = 0;
  const long = RULES.puzzle.seconds * 60;
  for (let t = 1; t <= long; t++) {
    blow(b[0], b[1].sent);
    blow(b[1], b[0].sent);
    for (const i of [0, 1]) {
      play(r[i], b[i]);
      for (const e of tick(b[i])) if (e.e === 'leaf') covered++;
    }
    const gap = b[0].sum - b[1].sum;
    most = Math.max(most, b[0].cells.filter((p) => p?.leaf).length);
    // 매듭이 가운데를 뚜렷이 넘어갔을 때만 (끝까지의 열에 하나)
    if (Math.abs(gap) > limit * 0.1 && Math.sign(gap) !== lead) {
      if (lead) turns++;
      lead = Math.sign(gap);
    }
    if (Math.abs(gap) >= limit || t === long) return { win: Math.sign(gap), pull: Math.abs(gap) >= limit, sec: t / 60, turns, covered, most, sums: [b[0].sum, b[1].sum], sent: [b[0].sent, b[1].sent] };
  }
}
const mid = (list, k = 0.5) => list.sort((x, y) => x - y)[Math.min(list.length - 1, Math.floor(list.length * k))];
const PAIRS = [['꼼꼼', 'easy'], ['꼼꼼', 'normal'], ['꼼꼼', 'hard'], ['느긋', 'easy'], ['느긋', 'normal'], ['느긋', 'hard'], ['꼼꼼', '꼼꼼'], ['느긋', '느긋'], ['꼼꼼', '느긋']];
console.log(`limit ${limit}, ${games}판씩`);
for (const [l, r] of PAIRS) {
  const g = Array.from({ length: games }, (_, i) => game(i * 13 + 5, l, r));
  const p = (n) => `${Math.round((100 * n) / games)}%`;
  console.log(
    `${name(l)} 대 ${name(r)}`.padEnd(10),
    `이김 ${p(g.filter((x) => x.win > 0).length)} 비김 ${p(g.filter((x) => !x.win).length)}`,
    `| 끝까지 당김 ${p(g.filter((x) => x.pull).length)}`,
    `| 길이 ${mid(g.map((x) => x.sec), 0.1).toFixed(0)}·${mid(g.map((x) => x.sec)).toFixed(0)}·${mid(g.map((x) => x.sec), 0.9).toFixed(0)}초`,
    `| 뒤집힘 있는 판 ${p(g.filter((x) => x.turns).length)}`,
    `| 1초에 당긴 힘 ${(g.reduce((n, x) => n + x.sums[0] / x.sec, 0) / games).toFixed(1)} : ${(g.reduce((n, x) => n + x.sums[1] / x.sec, 0) / games).toFixed(1)}`,
    `| 낙엽 ${(g.reduce((n, x) => n + x.sent[0], 0) / games).toFixed(0)} : ${(g.reduce((n, x) => n + x.sent[1], 0) / games).toFixed(0)}, 덮인 것 많을 때 ${mid(g.map((x) => x.most))}`,
  );
}
