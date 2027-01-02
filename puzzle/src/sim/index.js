// 규칙의 문. 화면도 진짜 시계도 모른다: 노드 서버에서도 import('.../puzzle/src/sim/index.js')로 그대로 쓴다.
export { ANIMALS, H, N, SPECIALS, W, at, beside, far2, inside, isAnimal, isSpecial, xOf, yOf } from './kinds.js';
export { pick, rand } from './rng.js';
export { findGroups, findSwaps, matched, swapMakes } from './match.js';
export { BURST, BURST_PAIR, TIGERS, pathOf, usual } from './effects.js';
export { blow, canMove, createBoard, finish, moves, place, ready, swap, tagsOf, tap, tick } from './board.js';
export { ROCK } from './box.js';
export { createStage, step } from './stage.js';
export { LESSONS, createLesson, stepLesson } from './lesson.js';
export { worth } from './power.js';
export { pictureOf, readPicture } from './picture.js';
