// 맵 데이터. 지금은 나무 바둑판 하나.
import { tr } from '../../../shared/lang.js';
import { BOARD } from './numbers.js';

const g = BOARD.gap;
/** 줄이 만나는 자리. 가운데가 0 @param {number} col @param {number} row */
const at = (col, row) => ({ x: col * g, z: row * g });

/** @type {import('./board.js').BoardMap} */
export const CLASSIC = {
  id: 'classic',
  name: tr('나무 바둑판', 'Wooden board'),
  solids: [{ kind: 'rect', x: 0, z: 0, w: BOARD.size, d: BOARD.size }],
  holes: [],
  drag: 1,
  patches: [],
  starts: [
    [-4, -2, 0, 2, 4].map((c) => at(c, 3)),
    [4, 2, 0, -2, -4].map((c) => at(c, -3)),
  ],
};

/** @type {Record<string, import('./board.js').BoardMap>} */
export const MAPS = { classic: CLASSIC };
