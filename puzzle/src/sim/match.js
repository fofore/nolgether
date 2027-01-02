// 어디가 맞았나, 무엇이 되나, 어디를 바꿀 수 있나. "이름표"(칸마다 동물 이름 또는 null)만 보고 답한다.
import { H, N, W, at, inside, xOf, yOf } from './kinds.js';

/** @typedef {import('./kinds.js').Animal} Animal */
/** @typedef {import('./kinds.js').Special} Special */
/** @typedef {import('./kinds.js').Dir} Dir */
/** @typedef {(Animal | null)[]} Tags */
/**
 * @typedef {object} Group 맞은 한 덩어리
 * @property {Animal} animal
 * @property {number[]} cells
 * @property {Special | null} makes 이 모양이 만드는 특수 동물
 * @property {Dir} dir 용일 때 나는 쪽 (줄이 놓인 쪽)
 * @property {number} seat 저절로 맞았을 때 특수 동물이 앉는 칸
 */

/**
 * 맞은 덩어리를 모두 찾는다. 같은 동물의 줄(셋 이상)과 네모(2x2)가 한 칸이라도 겹치면 한 덩어리.
 * 한 덩어리에서는 가장 귀한 것 하나만 나온다: 다섯 줄 > ㄱ·ㅜ 모양 > 네 줄 > 네모.
 * @param {Tags} tags @returns {Group[]}
 */
export function findGroups(tags) {
  /** @type {{ shape: 'h' | 'v' | 'sq', cells: number[] }[]} */
  const parts = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0, n; x < W; x += n) {
      const a = tags[at(x, y)];
      for (n = 1; x + n < W && tags[at(x + n, y)] === a; ) n++;
      if (a && n >= 3) parts.push({ shape: 'h', cells: Array.from({ length: n }, (_, i) => at(x + i, y)) });
    }
  }
  for (let x = 0; x < W; x++) {
    for (let y = 0, n; y < H; y += n) {
      const a = tags[at(x, y)];
      for (n = 1; y + n < H && tags[at(x, y + n)] === a; ) n++;
      if (a && n >= 3) parts.push({ shape: 'v', cells: Array.from({ length: n }, (_, i) => at(x, y + i)) });
    }
  }
  for (let y = 0; y + 1 < H; y++) {
    for (let x = 0; x + 1 < W; x++) {
      const a = tags[at(x, y)];
      if (a && tags[at(x + 1, y)] === a && tags[at(x, y + 1)] === a && tags[at(x + 1, y + 1)] === a) {
        parts.push({ shape: 'sq', cells: [at(x, y + 1), at(x + 1, y + 1), at(x, y), at(x + 1, y)] });
      }
    }
  }
  if (!parts.length) return [];

  // 겹치는 것끼리 묶기
  const root = parts.map((_, i) => i);
  const top = (/** @type {number} */ i) => {
    while (root[i] !== i) i = root[i];
    return i;
  };
  /** @type {number[]} */
  const owner = new Array(N).fill(-1);
  parts.forEach((p, i) => {
    for (const c of p.cells) {
      if (owner[c] < 0) owner[c] = i;
      else root[top(i)] = top(owner[c]);
    }
  });
  /** @type {Map<number, typeof parts>} */
  const bundles = new Map();
  parts.forEach((p, i) => {
    const r = top(i);
    const list = bundles.get(r);
    if (list) list.push(p);
    else bundles.set(r, [p]);
  });

  return [...bundles.values()].map((list) => {
    const cells = [...new Set(list.flatMap((p) => p.cells))].sort((a, b) => a - b);
    const animal = /** @type {Animal} */ (tags[cells[0]]);
    const lines = list.filter((p) => p.shape !== 'sq').sort((a, b) => b.cells.length - a.cells.length);
    const long = lines[0];
    /** @type {Group} */
    const g = { animal, cells, makes: null, dir: long?.shape === 'v' ? 'v' : 'h', seat: cells[0] };
    if (long && long.cells.length >= 5) {
      g.makes = 'fox';
      g.seat = long.cells[long.cells.length >> 1];
      return g;
    }
    for (const h of lines) {
      if (h.shape !== 'h') continue;
      for (const v of lines) {
        if (v.shape !== 'v') continue;
        const cross = h.cells.find((c) => v.cells.includes(c));
        if (cross !== undefined) return { ...g, makes: 'phoenix', seat: cross };
      }
    }
    if (long && long.cells.length === 4) return { ...g, makes: 'dragon', seat: long.cells[long.shape === 'v' ? 2 : 1] };
    const square = list.find((p) => p.shape === 'sq');
    if (square) return { ...g, makes: 'tiger', seat: square.cells[0] };
    return g;
  });
}

/** 이 칸의 동물이 줄이나 네모에 들어 있나 @param {Tags} tags @param {number} c */
export function matched(tags, c) {
  const a = tags[c];
  if (!a) return false;
  const x = xOf(c);
  const y = yOf(c);
  const same = (/** @type {number} */ i, /** @type {number} */ j) => inside(i, j) && tags[at(i, j)] === a;
  const run = (/** @type {number} */ dx, /** @type {number} */ dy) => {
    let n = 0;
    while (same(x + dx * (n + 1), y + dy * (n + 1))) n++;
    return n;
  };
  if (run(1, 0) + run(-1, 0) >= 2 || run(0, 1) + run(0, -1) >= 2) return true;
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) if (same(x + dx, y) && same(x, y + dy) && same(x + dx, y + dy)) return true;
  return false;
}

/** 두 칸을 바꾸면 맞나 @param {Tags} tags @param {number} a @param {number} b */
export function swapMakes(tags, a, b) {
  if (tags[a] === tags[b]) return false;
  const t = tags.slice();
  t[a] = tags[b];
  t[b] = tags[a];
  return matched(t, a) || matched(t, b);
}

/** 바꾸면 맞는 곳을 모두. egg = 이름표는 없지만 옮길 수는 있는 칸 (알) @param {Tags} tags @param {(c: number) => boolean} [egg] @returns {[number, number][]} */
export function findSwaps(tags, egg = () => false) {
  /** @type {[number, number][]} */
  const out = [];
  for (let c = 0; c < N; c++) {
    if (!tags[c] && !egg(c)) continue;
    if (xOf(c) + 1 < W && (tags[c + 1] || egg(c + 1)) && swapMakes(tags, c, c + 1)) out.push([c, c + 1]);
    if (yOf(c) + 1 < H && (tags[c + W] || egg(c + W)) && swapMakes(tags, c, c + W)) out.push([c, c + W]);
  }
  return out;
}
