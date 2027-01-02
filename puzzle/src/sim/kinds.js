// 판의 크기와 동물의 이름, 칸의 셈. 화면은 모른다.

/** 판: 가로 7칸, 세로 8칸 (제안). 칸은 왼쪽 위부터 오른쪽으로, 아래로 센다 */
export const W = 7;
export const H = 8;
export const N = W * H;

/** @typedef {'frog' | 'penguin' | 'chick' | 'rabbit' | 'owl'} Animal */
/** @typedef {'tiger' | 'dragon' | 'phoenix' | 'fox'} Special */
/** egg = 둥지의 알 (단계 깨기): 맞지도 터지지도 않고, 맨 아랫줄에 닿으면 부화한다 @typedef {Animal | Special | 'egg'} Kind */
/** @typedef {'h' | 'v'} Dir 용이 나는 쪽: 가로, 세로 */

/** @type {readonly Animal[]} */
export const ANIMALS = ['frog', 'penguin', 'chick', 'rabbit', 'owl'];
/** @type {readonly Special[]} */
export const SPECIALS = ['tiger', 'dragon', 'phoenix', 'fox'];

/** @param {Kind} k @returns {k is Special} */
export const isSpecial = (k) => k === 'tiger' || k === 'dragon' || k === 'phoenix' || k === 'fox';

/** 맞출 수 있는 동물 다섯인가 @param {Kind} k @returns {k is Animal} */
export const isAnimal = (k) => !isSpecial(k) && k !== 'egg';

/** @param {number} c */
export const xOf = (c) => c % W;
/** @param {number} c */
export const yOf = (c) => (c / W) | 0;
/** @param {number} x @param {number} y */
export const at = (x, y) => y * W + x;
/** @param {number} x @param {number} y */
export const inside = (x, y) => x >= 0 && x < W && y >= 0 && y < H;
/** 위아래나 옆으로 붙은 칸인가 @param {number} a @param {number} b */
export const beside = (a, b) =>
  Number.isInteger(a) && Number.isInteger(b) && a >= 0 && b >= 0 && a < N && b < N && Math.abs(xOf(a) - xOf(b)) + Math.abs(yOf(a) - yOf(b)) === 1;
/** 두 칸 사이의 거리의 제곱 @param {number} a @param {number} b */
export const far2 = (a, b) => (xOf(a) - xOf(b)) ** 2 + (yOf(a) - yOf(b)) ** 2;
