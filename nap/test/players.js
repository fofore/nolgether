// 저절로 두는 사람들. 화면 없이 여러 판을 돌려 숫자를 맞출 때 쓴다.
import { ANIMALS, BASKET } from '../src/numbers.js';
import { Game } from '../src/sim/game.js';
import { Rng } from '../src/sim/rng.js';

/** @typedef {(g: Game, rng: Rng) => number} Player 놓을 자리를 고른다 */

/** 아무 데나 @type {Player} */
export const random = (_g, rng) => rng.next() * BASKET.w;

/**
 * 같은 동물에 닿는 자리가 있으면 그리로, 없으면 낮은 곳. 큰 것은 왼쪽, 작은 것은 오른쪽으로 모으고,
 * 큰 것과 작은 것이 붙지 않게, 같은 것끼리는 가깝게 둔다.
 * @type {Player}
 */
export function tidy(g) {
  const kind = g.held;
  const { r } = ANIMALS[kind];
  let best = BASKET.w / 2;
  let most = -1e9;
  for (let i = 0; i <= 48; i++) {
    const x = g.aim(r + ((BASKET.w - 2 * r) * i) / 48);
    const { y, on } = g.landing(x);
    let s = y * 0.9;
    if (on?.kind === kind) s += 9;
    for (const p of g.pieces) {
      const d = Math.hypot(p.x - x, p.y - y) - p.r - r;
      if (p.kind === kind) s += 2.4 / (1 + Math.max(0, d));
      else if (d < 0.3) {
        const by = p.kind - kind;
        // 바로 위 크기 곁이면 좋고, 작은 것을 덮거나 훨씬 큰 것 곁이면 나쁘다
        s += by === 1 ? 1.4 : by > 1 ? -0.25 * by : 0.9 * by * (p.y > y ? 1 : 0.4);
      }
    }
    s -= Math.abs(x / BASKET.w - (0.9 - kind * 0.12)) * 1.2;
    if (s > most) {
      most = s;
      best = x;
    }
  }
  return best;
}

/** 편하게 노는 사람: 대체로 같은 동물을 노리지만 여섯에 하나는 대충 놓고, 겨눔이 조금 흔들린다 @type {Player} */
export function casual(g, rng) {
  if (rng.next() < 1 / 6) return rng.next() * BASKET.w;
  // 정규 분포 비슷하게: 0.35칸쯤 (전화에서 1cm쯤)
  return tidy(g, rng) + (rng.next() + rng.next() + rng.next() - 1.5) * 0.7;
}

/** 판을 그대로 베낀다 @param {Game} g */
function copy(g) {
  const c = new Game(0);
  Object.assign(c, { tick: g.tick, held: g.held, next: g.next, score: g.score, chain: g.chain, chainAt: g.chainAt });
  for (const p of g.pieces) Object.assign(c.put(p.kind, p.x, p.y), p);
  c.world.ids = g.world.ids;
  return c;
}

/**
 * 앞을 내다보는 사람: 여러 자리에 놓아 본 뒤 1초쯤 뒤의 모습이 가장 나은 곳을 고른다. 사람보다 잘하는 쪽의 끝을 보려고 쓴다 (느리다).
 * @type {Player}
 */
export function expert(g) {
  let best = BASKET.w / 2;
  let most = -1e9;
  for (let i = 0; i < 16; i++) {
    const x = g.aim((BASKET.w * (i + 0.5)) / 16);
    const c = copy(g);
    c.drop(x);
    for (let t = 0; t < 280 && !c.over; t++) c.step();
    let s = (c.score - g.score) / 40 + (c.over ? -1e4 : 0) + Math.min(3, c.room()) * 2;
    const l = c.pieces;
    s -= l.length * 1.5;
    for (let a = 0; a < l.length; a++) {
      for (let b = a + 1; b < l.length; b++) {
        const by = Math.abs(l[a].kind - l[b].kind);
        if (by > 1) continue;
        const d = Math.hypot(l[a].x - l[b].x, l[a].y - l[b].y) - l[a].r - l[b].r;
        s += (by ? 0.5 : 1.6) / (1 + Math.max(0, d));
      }
      // 작은 것이 깊이 묻히면 나쁘다
      s += (l[a].kind - 4) * (l[a].y / BASKET.h) * 0.5;
    }
    if (s > most) {
      most = s;
      best = x;
    }
  }
  return best;
}

/**
 * 한 판. every = 한 번 놓는 데 걸리는 시간(초)의 평균. 사람이 고르고 겨누고 놓기까지.
 * @param {Player} player @param {number} seed @param {number} [every] @param {number} [most] 이만큼 놓으면 그만
 */
export function play(player, seed, every = 1.7, most = 2000) {
  const g = new Game(seed);
  const rng = new Rng(seed ^ 0x5bd1e995);
  const made = ANIMALS.map(() => 0);
  let whales = 0;
  let chain = 0;
  while (!g.over && g.drops < most) {
    g.drop(player(g, rng));
    const n = Math.round(every * (0.6 + 0.8 * rng.next()) * 240);
    for (let i = 0; i < n || g.wait > 0; i++) {
      g.step();
      if (g.over) break;
    }
    for (const e of g.events) {
      if (e.type === 'merge') made[e.kind]++;
      if (e.type === 'whales') whales++;
      if (e.type === 'merge' || e.type === 'whales') chain = Math.max(chain, e.chain);
    }
    g.events.length = 0;
  }
  return { seed, score: g.score, seconds: g.seconds, drops: g.drops, biggest: g.biggest, made, whales, chain, ended: g.over, pieces: g.pieces.length };
}
