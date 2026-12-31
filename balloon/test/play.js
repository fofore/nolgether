// 두 쪽이 끝까지 하게 하고 수를 센다. 시험(balance.test.js)과 숫자 맞추기(tune.js)가 함께 쓴다.
import { Cpu, advance, createMatch, makeRng, strike } from '../src/sim/index.js';
import { Person } from './person.js';

/** @param {[string, string]} who 'easy' | 'normal' | 'hard' 또는 사람의 이름 */
export function playOut(who, seed, first = 0, watch = () => {}) {
  const rng = makeRng(seed);
  const m = createMatch(first);
  const sides = who.map((w, i) => (w in { easy: 1, normal: 1, hard: 1 } ? new Cpu(i, w, rng) : new Person(i, w, rng)));
  const seen = { time: 0, points: 0, crossings: [], hits: 0, by: [[0, 0], [0, 0]], kinds: {}, winner: null, score: null };
  let hard = false;
  let hitter = -1;
  let n = 0;
  const emit = (e) => {
    if (e.type === 'hit') {
      seen.hits++;
      seen.kinds[e.hit.kind] = (seen.kinds[e.hit.kind] ?? 0) + 1;
      // 내리친 것을 받아 냈는지 (쪽마다)
      if (hard && e.hit.by !== hitter) seen.by[e.hit.by][1]++;
      if (e.hit.by !== hitter || e.hit.kind === 'smash') hard = e.hit.kind === 'smash';
      hitter = e.hit.by;
      if (hard) seen.by[1 - hitter][0]++;
      if (e.hit.kind === 'over' || hard) n++;
    } else if (e.type === 'land') {
      seen.points++;
      seen.crossings.push(n);
      n = 0;
      hard = false;
    }
    watch(e, m);
  };
  const dt = 1 / 60;
  while (m.phase !== 'over') {
    if (m.t > 1800) throw new Error('끝나지 않는 판');
    for (const s of sides) {
      const touch = s.update(m, dt);
      if (touch) strike(m, s.side, touch, emit);
    }
    advance(m, m.t + dt, emit);
  }
  return { ...seen, time: m.t, winner: m.winner, score: [...m.score], rng: rng() };
}

export function many(who, games, seed = 1) {
  const sum = { won: 0, time: [], crossings: 0, points: 0, by: [[0, 0], [0, 0]], hits: 0, mine: 0, kinds: {} };
  for (let i = 0; i < games; i++) {
    const r = playOut(who, seed + i * 7919, i % 2);
    sum.won += r.winner === 0 ? 1 : 0;
    sum.time.push(r.time);
    sum.points += r.points;
    sum.mine += r.score[0];
    sum.crossings += r.crossings.reduce((a, b) => a + b, 0);
    for (const k of [0, 1]) for (const j of [0, 1]) sum.by[k][j] += r.by[k][j];
    sum.hits += r.hits;
    for (const k in r.kinds) sum.kinds[k] = (sum.kinds[k] ?? 0) + r.kinds[k];
  }
  sum.time.sort((a, b) => a - b);
  const at = (k) => sum.time[Math.min(games - 1, Math.floor(k * games))];
  return { won: sum.won / games, point: sum.mine / sum.points, rally: sum.crossings / sum.points, time: [at(0.1), at(0.5), at(0.9)].map((t) => +(t / 60).toFixed(1)), saved: sum.by.map(([n, k]) => k / n), smashes: sum.by.map(([n]) => n / sum.points), hits: sum.hits / sum.points, kinds: sum.kinds };
}
