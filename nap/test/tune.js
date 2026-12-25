// 숫자를 바꾼 뒤 판 길이, 점수, 고래가 나오는 비율을 잰다: node test/tune.js [판 수]
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { ANIMALS, RULES } from '../src/numbers.js';
import { casual, expert, play, random, tidy } from './players.js';

// R=0.5,0.7,… 로 반지름을, O=30,28,… 로 나오는 비율을 바꿔 재 본다
if (process.env.O) RULES.odds = process.env.O.split(',').map(Number);
if (process.env.R) process.env.R.split(',').forEach((r, i) => (ANIMALS[i].r = Number(r)));

const PLAYERS = { random, casual, tidy, expert };
const NAMES = { random: '아무 데나', casual: '편하게', tidy: '꼼꼼히', expert: '앞을 내다보며' };

if (!isMainThread) {
  const { name, from, to, every } = workerData;
  const out = [];
  for (let s = from; s < to; s++) out.push(play(PLAYERS[name], s * 7919 + 13, every));
  parentPort.postMessage(out);
} else {
  const games = Number(process.argv[2]) || 200;
  const cores = Math.max(1, Math.min(8, availableParallelism() - 1));
  const at = (list, q) => list[Math.min(list.length - 1, Math.floor(list.length * q))];
  const size = Math.ceil(games / cores);
  for (const name of (process.env.P?.split(',') ?? ['random', 'casual', 'tidy'])) {
    const parts = [];
    for (let i = 0; i < games; i += size) {
      parts.push(new Promise((done, fail) => {
        const w = new Worker(new URL(import.meta.url), { workerData: { name, from: i, to: Math.min(games, i + size), every: 1.7 } });
        w.on('message', done).on('error', fail);
      }));
    }
    const all = (await Promise.all(parts)).flat();
    const line = (f) => {
      const l = all.map(f).sort((a, b) => a - b);
      return [0.1, 0.5, 0.9].map((q) => Math.round(at(l, q))).join(' / ');
    };
    const got = (k) => `${((all.filter((g) => g.biggest >= k).length / all.length) * 100).toFixed(1)}%`;
    console.log(`\n${NAMES[name]} ${all.length}판  (낮은 10% / 가운데 / 높은 10%)  끝난 판 ${all.filter((g) => g.ended).length}`);
    console.log(`  점수 ${line((g) => g.score)}   초 ${line((g) => g.seconds)}   놓은 수 ${line((g) => g.drops)}   연달아 ${line((g) => g.chain)}`);
    console.log(`  만든 판: ${[5, 6, 7, 8, 9].map((k) => `${ANIMALS[k].name} ${got(k)}`).join('  ')}   고래 둘 ${all.reduce((s, g) => s + g.whales, 0)}번`);
  }
}
