// 단계 깨기의 어려움 재기: 사람 흉내가 화면 없이 여러 판을 둔다. node tools/stages.mjs [판 수] [단계] [아이템 …]
// 단계를 적으면 그 단계만 재고(0 = 모두), 횟수를 바꾸면 깨는 비율이 어떻게 되는지도 보여 준다.
// 아이템을 적으면 안 썼을 때와 견준다. 함께 쓰는 것은 쉼표로, 견줄 것은 띄어서: node tools/stages.mjs 200 0 tiger tiger,dragon,phoenix
//
// 이 놀이는 시간이 없으니 사람의 차이는 둘뿐이다: 몇 곳을 살펴보고 고르나(look), 남은 목표를 얼마나 생각하나(mind).
// 살펴본 것마다 "바로 일어날 일"만 셈해 가장 나은 것을 둔다. 위에서 새로 떨어질 것이나 몇 수 뒤는 내다보지 않는다.
import { availableParallelism } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { STAGES } from '../src/stages.js';
import { BURST, BURST_PAIR, H, N, ROCK, W, beside, createStage, far2, findGroups, isSpecial, moves, pick, ready, step, swap, tagsOf, tap, usual, xOf, yOf } from '../src/sim/index.js';

/** 사람 셋. slip = 백에 몇 번은 아무거나 */
export const WHO = {
  처음: { look: 3, mind: 0.4, slip: 12 },
  느긋: { look: 6, mind: 1, slip: 4 },
  꼼꼼: { look: 16, mind: 1.6, slip: 0 },
};
const MAKES = { tiger: 3, dragon: 5, phoenix: 7, fox: 12 };
/** 횟수가 안 주는 일은 이만큼 낫다 */
const FREE = 20;
const NEAR = Array.from({ length: N }, (_, c) => [c - W, c + W, c - 1, c + 1].filter((q) => beside(c, q)));

/** 할 수 있는 일을 모두: 두 칸 바꾸기, 누르기(b가 -1) @param {import('../src/sim/board.js').Board} b */
function choices(b) {
  const { swaps, taps } = moves(b);
  const list = swaps.map(([x, y]) => [x, y]);
  for (const c of taps) {
    list.push([c, -1]);
    for (const q of NEAR[c]) {
      if (!ready(b.cells[q])) continue;
      if (!isSpecial(b.cells[q].k)) list.push([c, q]);
      else if (q > c) list.push([c, q]);
    }
  }
  return list;
}

/** 신비한 동물 k가 c에서 나오면 닿는 칸 */
function reach(b, k, d, c, animal) {
  const out = [];
  if (k === 'tiger') return out;
  for (let q = 0; q < N; q++) {
    if (k === 'dragon' ? (d === 'h' ? yOf(q) === yOf(c) : xOf(q) === xOf(c)) : k === 'phoenix' ? far2(q, c) <= BURST : b.cells[q]?.k === animal) out.push(q);
  }
  return out;
}

/** 알들이 몇 칸이나 내려가나. 맨 아래에 닿으면 더 */
function eggs(b, gone, x, y) {
  let n = 0;
  b.cells.forEach((p, c) => {
    if (p?.k !== 'egg') return;
    const at = c === x && y >= 0 ? y : c === y ? x : c;
    let to = yOf(at);
    for (let q = at + W; q < N; q += W) if (gone.has(q === x && y >= 0 ? y : q === y ? x : q)) to++;
    n += to - yOf(c) + (to >= H - 1 ? 2 : 0);
  });
  return n;
}

/** 이 일이 얼마나 나은가 */
function value(s, goals, who, x, y) {
  const b = s.board;
  const p = b.cells[x];
  const q = y < 0 ? null : b.cells[y];
  const need = (k) => goals.get(k) ?? 0;
  let good = 0;
  let aim = 0;
  /** 데려갈 칸과 맞을 상자 */
  const gone = new Set();
  const boxes = new Set();
  const bare = new Set();
  /** 눈이 녹을 칸 */
  const wet = new Set();
  const born = [];
  const out = [];
  let hop = 0;
  if (!isSpecial(p.k) && !(q && isSpecial(q.k))) {
    const t = tagsOf(b);
    [t[x], t[y]] = [t[y], t[x]];
    const where = (c) => (c === x ? y : c === y ? x : c);
    for (const g of findGroups(t)) {
      if (!g.cells.includes(x) && !g.cells.includes(y)) continue;
      if (g.makes) born.push(g.makes);
      for (const c of g.cells) {
        gone.add(where(c));
        if (b.snow[c]) wet.add(c);
        for (const o of NEAR[c]) {
          if (b.box[o] && b.box[o] !== ROCK) boxes.add(o);
          else if (b.cells[o]?.leaf) bare.add(o);
        }
      }
    }
    good += Math.max(yOf(x), yOf(y)) * 0.2;
  } else {
    const both = q && isSpecial(p.k) && isSpecial(q.k);
    const sweep = (cells) => cells.forEach((c) => (b.box[c] === ROCK || b.cells[c]?.k === 'egg' ? 0 : b.box[c] ? boxes.add(c) : gone.add(c)));
    if (both) {
      const pair = [p.k, q.k];
      out.push(...pair);
      const has = (k) => pair.includes(k);
      if (p.k === 'fox' && q.k === 'fox') sweep(Array.from({ length: N }, (_, c) => c));
      else if (has('fox')) {
        const animal = usual(b);
        const k = pair.find((o) => o !== 'fox');
        for (const c of reach(b, 'fox', 'h', y, animal)) {
          out.push(k);
          gone.add(c);
          if (k === 'tiger') hop++;
          else sweep(reach(b, k, c % 2 ? 'h' : 'v', c));
        }
      } else if (has('tiger')) {
        if (p.k === q.k) hop += 4;
        else good += p.k === 'phoenix' || q.k === 'phoenix' ? 16 : 9;
        hop++;
      } else if (p.k === 'phoenix' && q.k === 'phoenix') sweep(Array.from({ length: N }, (_, c) => c).filter((c) => far2(c, y) <= BURST_PAIR));
      else {
        const side = has('phoenix') ? 1 : 0;
        const [i, j] = side ? [Math.max(1, Math.min(W - 2, xOf(y))), Math.max(1, Math.min(H - 2, yOf(y)))] : [xOf(y), yOf(y)];
        for (let c = 0; c < N; c++) if (Math.abs(xOf(c) - i) <= side || Math.abs(yOf(c) - j) <= side) sweep([c]);
      }
    } else {
      const one = isSpecial(p.k) ? p : q;
      const where = q ? (one === p ? y : x) : x;
      out.push(one.k);
      if (one.k === 'tiger') hop++;
      else sweep(reach(b, one.k, one.d, where, q ? (one === p ? q.k : p.k) : usual(b)));
      if (one.k === 'fox') for (const c of [...gone]) for (const o of NEAR[c]) if (b.box[o] && b.box[o] !== ROCK) boxes.add(o);
    }
  }
  if (out.length) for (const c of gone) if (b.snow[c]) wet.add(c);
  const left = new Map(goals);
  const take = (k) => {
    if (!(left.get(k) > 0)) return false;
    left.set(k, left.get(k) - 1);
    return true;
  };
  for (const c of gone) {
    const o = b.cells[c];
    if (!o) continue;
    good += isSpecial(o.k) ? 3 : 1;
    if (o.leaf) bare.add(c);
    if (take(o.k)) aim += isSpecial(o.k) ? 6 : 1.5;
  }
  for (const k of born) {
    good += MAKES[k];
    if (need(k)) aim += 12;
  }
  for (const k of out) if (take(k)) aim += 9;
  aim += bare.size * 3 + boxes.size * 4 + wet.size * 3;
  if (need('egg')) aim += eggs(b, gone, x, y) * 2.5;
  // 백호는 남은 것 하나를 찾아간다
  if (hop) aim += hop * (need('box') || need('leaf') || need('snow') || need('egg') ? 4 : 1.5);
  // 아이템은 횟수가 안 준다: 보이는 대로 쓴다. 어디에 쓸지만 고른다
  if (p.item || q?.item) return good + aim * who.mind + FREE;
  // 쓸데없이 터뜨리지는 않는다: 모아 두면 합칠 수 있다
  if (out.length && !out.some((k) => need(k))) good -= out.length === 1 ? 3 : 0;
  return good + aim * who.mind;
}

/** 하나를 고른다 @param {import('../src/sim/stage.js').Stage} s @param {{ look: number, mind: number, slip: number }} who @param {{ rng: number }} h @returns {[number, number] | null} */
export function think(s, who, h) {
  const all = choices(s.board);
  if (!all.length) return null;
  if (who.slip && pick(h, 100) < who.slip) return all[pick(h, all.length)];
  const goals = new Map(s.goals.map((g) => [g.k, g.need - g.got]));
  let best = null;
  let most = -Infinity;
  for (let i = 0; i < who.look && all.length; i++) {
    const [[x, y]] = all.splice(pick(h, all.length), 1);
    const v = value(s, goals, who, x, y);
    if (v > most) [most, best] = [v, [x, y]];
  }
  return best;
}
/** 고른 것을 둔다 @param {import('../src/sim/board.js').Board} b @param {[number, number]} m */
export const act = (b, [x, y]) => (y < 0 ? tap(b, x) : swap(b, x, y));

/** 한 판. 몇 번 만에 깼나(못 깨면 Infinity. 아이템만으로 깨면 0), 정해진 횟수를 다 썼을 때 모자란 것 @param {number} no @param {number} seed @param {keyof typeof WHO} name @param {number} more 정해진 횟수보다 몇 번 더 둬 보나 @param {import('../src/sim/kinds.js').Special[]} items 끼워 넣은 아이템 */
function game(no, seed, name, more, items) {
  const s = createStage(no, seed, false, items);
  const h = { rng: (seed * 31 + 7) >>> 0 };
  const limit = STAGES[no - 1].moves;
  s.board.left = limit + more;
  const fired = { tiger: 0, dragon: 0, phoenix: 0, fox: 0 };
  let short = null;
  let shuffles = 0;
  while (!s.over) {
    if (s.board.still) {
      if (!short && limit + more - s.board.left >= limit) short = s.goals.filter((g) => g.got < g.need).map((g) => [g.k, g.need - g.got]);
      const m = think(s, WHO[name], h);
      if (!m || !act(s.board, m)) throw new Error(`둘 곳이 없다: ${no}단계 씨앗 ${seed}`);
    }
    for (const e of step(s)) {
      if (e.e === 'shuffle') shuffles++;
      if (e.e === 'fire' && !short) for (const k of e.pair ?? [e.k]) fired[k]++;
    }
    if (s.board.tick > 400000) throw new Error(`안 끝난다: ${no}단계 씨앗 ${seed}`);
  }
  const used = limit + more - s.board.left;
  if (s.over === 'lost') short ??= s.goals.filter((g) => g.got < g.need).map((g) => [g.k, g.need - g.got]);
  return { used: s.over === 'won' ? used : Infinity, short: s.over === 'won' && used <= limit ? null : short, shuffles, fired, sec: s.board.tick / 60 };
}

const LABEL = { frog: '개구리', penguin: '펭귄', chick: '병아리', rabbit: '토끼', owl: '부엉이', tiger: '백호', dragon: '용', phoenix: '불사조', fox: '구미호', leaf: '낙엽', box: '상자', snow: '눈', egg: '알' };
const mid = (list, k = 0.5) => (list.length ? list.sort((x, y) => x - y)[Math.min(list.length - 1, Math.floor(list.length * k))] : NaN);

if (!isMainThread && workerData?.stages) {
  parentPort.on('message', ({ i, no, name, from, to, more, items }) => {
    const list = [];
    for (let g = from; g < to; g++) list.push(game(no, g * 7919 + 13, name, more, items));
    parentPort.postMessage({ i, list });
  });
} else if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();

async function main() {
  const games = +(process.argv[2] ?? 200);
  const only = +(process.argv[3] ?? 0);
  const sets = [[], ...process.argv.slice(4).map((o) => o.split(','))];
  const versus = sets.length > 1;
  const more = only && !versus ? 12 : 0;
  const jobs = [];
  const chunk = Math.max(5, Math.ceil(games / 6));
  for (let no = 1; no <= STAGES.length; no++) {
    if (only && no !== only) continue;
    for (const items of sets) for (const name of Object.keys(WHO)) for (let from = 0; from < games; from += chunk) jobs.push({ i: jobs.length, no, name, from, to: Math.min(games, from + chunk), more, items });
  }
  const done = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.max(1, availableParallelism() >> 1) }, () => new Promise((ok, no) => {
      const w = new Worker(new URL(import.meta.url), { workerData: { stages: true } });
      const give = () => (next < jobs.length ? w.postMessage(jobs[next++]) : ok(w.terminate()));
      w.on('message', ({ i, list }) => {
        done[i] = list;
        give();
      });
      w.on('error', no);
      give();
    })),
  );
  const of = (no, name, items = sets[0]) => jobs.flatMap((j) => (j.no === no && j.name === name && j.items === items ? done[j.i] : []));
  if (versus) {
    console.log(`${games}판씩. 깨는 비율: ${sets.map((o) => o.map((k) => LABEL[k]).join('+') || '아이템 없이').join(' / ')}`);
    for (let no = 1; no <= STAGES.length; no++) {
      if (only && no !== only) continue;
      const rate = (name, items) => `${Math.round((100 * of(no, name, items).filter((x) => x.used <= STAGES[no - 1].moves).length) / games)}%`.padStart(4);
      console.log(`${String(no).padStart(2)}단계 | ${Object.keys(WHO).map((name) => `${name} ${sets.map((o) => rate(name, o)).join(' ')}`).join(' | ')}`);
    }
    return;
  }
  console.log(`${games}판씩. 깨는 비율 | 깼을 때 남은 횟수 (적은 쪽 10%·가운데·많은 쪽 10%) | 느긋한 사람이 못 깼을 때 모자란 것의 평균`);
  for (let no = 1; no <= STAGES.length; no++) {
    if (only && no !== only) continue;
    const plan = STAGES[no - 1];
    const cols = Object.keys(WHO).map((name) => {
      const g = of(no, name);
      const won = g.filter((x) => x.used <= plan.moves);
      const left = won.map((x) => plan.moves - x.used);
      return { name, g, rate: `${Math.round((100 * won.length) / g.length)}%`.padStart(4), left: `${mid(left, 0.1)}·${mid(left)}·${mid(left, 0.9)}` };
    });
    const lost = cols[1].g.filter((x) => x.short);
    const sum = new Map();
    for (const x of lost) for (const [k, n] of x.short) sum.set(k, (sum.get(k) ?? 0) + n);
    const goals = Object.entries(plan.goals).map(([k, n]) => `${LABEL[k]} ${n}`).join(', ');
    console.log(
      `${String(no).padStart(2)}단계 ${String(plan.moves).padStart(2)}번`,
      `| ${cols.map((c) => `${c.name} ${c.rate} (${c.left})`).join(' | ')}`,
      `| ${goals}`,
      `| ${[...sum].map(([k, n]) => `${LABEL[k]} ${(n / lost.length).toFixed(1)}`).join(', ') || '-'}`,
      `| 섞기 ${(cols.reduce((n, c) => n + c.g.reduce((m, x) => m + x.shuffles, 0), 0) / games / 3).toFixed(2)}, 움직인 시간 ${mid(cols[1].g.map((x) => x.sec)).toFixed(0)}초`,
    );
    if (only) {
      for (let m = Math.max(3, plan.moves - 12); m <= plan.moves + more; m++) console.log(`   ${m === plan.moves ? '→' : ' '} ${m}번이면`, cols.map((c) => `${c.name} ${`${Math.round((100 * c.g.filter((x) => x.used <= m).length) / c.g.length)}%`.padStart(4)}`).join('  '));
      for (const c of cols) console.log(`   ${c.name}: 한 판에 나온 백호 ${avg(c.g, 'tiger')}, 용 ${avg(c.g, 'dragon')}, 불사조 ${avg(c.g, 'phoenix')}, 구미호 ${avg(c.g, 'fox')}`);
    }
  }
}
function avg(g, k) {
  return (g.reduce((n, x) => n + x.fired[k], 0) / g.length).toFixed(1);
}
