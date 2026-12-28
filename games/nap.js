'use strict';

// 동물 쌓기의 겨루기: 3분 동안 점수가 가장 높은 사람이 이긴다. 판은 nap/ 폴더의 화면, 심판은 versus.js.
const { versus, count } = require('./versus');

const WHALE = 9; // 가장 큰 동물의 번호 (nap/src/numbers.js의 WHALE)
/** 이보다 빨리 오르는 점수는 없다: 잇달아 합쳐 한꺼번에 받을 수 있는 만큼과, 그 뒤로 1초마다 */
const most = s => (s <= 0 ? 0 : 20000 + 500 * s);

module.exports = versus({
  info: {
    key: 'nap',
    title: '동물 쌓기',
    tagline: '같은 동물끼리 모아 재우고 점수를 겨뤄요!',
    minPlayers: 2,
    maxPlayers: 10,
    recommended: '2~10명',
    minutes: '4분',
    kinds: ['meet', 'online', 'vr'],
    page: '/nap/',
    // VRMR Games에서 보일 영어
    en: { title: 'Animal Stack', tagline: 'Tuck in matching animals and score the most!', recommended: '2–10 players', minutes: '4 min' },
    scores: true, // 자리가 없는 사람은 대기실에서 점수를 본다
  },
  by: 'score',
  last: true,
  rows: {
    first: { score: 0, big: 0, out: false },
    fits: (m, was, s) => count(m.score) && m.score >= was.score && m.score <= most(s)
      && count(m.big) && m.big >= was.big && m.big <= WHALE
      && typeof m.out === 'boolean' && (m.out || !was.out),
  },
});
