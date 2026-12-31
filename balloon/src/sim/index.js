// 규칙과 풍선의 문. three도 화면도 모르는 순수 계산이다: 다음 단계에서 두 사람이 할 때도 그대로 쓴다.
export { AIR, BALL, COURT, LEVELS, NET, RULES, SERVE, SHOT, SPIN } from './numbers.js';
export { makeRng, spread } from './rng.js';
export { FALL, drift, guess, launch, passes, peak, place, speed, timeFor, top } from './air.js';
export { aim, brush, canSmash, heavy } from './shot.js';
export { advance, ballAt, canHit, carry, createMatch, foresee, hold, landing, letGo, paceOf, play, ready, seems, sign, speedAt, strike, tricky } from './match.js';
export { Cpu, REST } from './cpu.js';

/** @typedef {import('./air.js').Vec} Vec */
/** @typedef {import('./air.js').Leg} Leg */
/** @typedef {import('./shot.js').Touch} Touch */
/** @typedef {import('./match.js').Side} Side */
/** @typedef {import('./match.js').Hit} Hit */
/** @typedef {import('./match.js').Match} Match */
/** @typedef {import('./match.js').Event} Event */
/** @typedef {import('./cpu.js').Level} Level */
