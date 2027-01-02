// 상대에게 보이는 내 판: 칸 56개를 한 글자씩. 낙엽을 덮은 동물은 큰 글자.
import { N, isSpecial } from './kinds.js';

const LETTER = /** @type {const} */ ({ frog: 'f', penguin: 'p', chick: 'c', rabbit: 'r', owl: 'o', tiger: 't', dragon: 'h', phoenix: 'x', fox: 'k', egg: '.' });
const KIND = /** @type {Record<string, import('./kinds.js').Kind>} */ (Object.fromEntries(Object.entries(LETTER).map(([k, l]) => [l, k])));
delete KIND['.'];
KIND.v = 'dragon';

/** @param {import('./board.js').Board} b */
export const pictureOf = (b) => b.cells.map((p) => (!p || p.st === 'gone' ? '.' : p.k === 'dragon' ? (p.d === 'h' ? 'h' : 'v') : p.leaf ? LETTER[p.k].toUpperCase() : LETTER[p.k])).join('');

/** 한 글자를 읽는다. 모르는 글자는 빈칸 @param {string} s @param {number} c @returns {{ k: import('./kinds.js').Kind, leaf: boolean, up: boolean } | null} */
export function readPicture(s, c) {
  const l = c < N ? (s[c] ?? '.') : '.';
  const k = KIND[l.toLowerCase()];
  return k ? { k, leaf: l !== l.toLowerCase() && !isSpecial(k), up: l === 'v' } : null;
}
