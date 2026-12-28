'use strict';

// 동물 퍼즐 깨기의 겨루기: 밧줄을 끝까지 당기거나, 2분 뒤에 더 당긴 사람이 이긴다. 판은 puzzle/ 폴더의 화면, 심판은 versus.js.
const { versus, count } = require('./versus');

/** 이보다 빨리 늘어나는 합은 없다: 한꺼번에 one의 열 배와, 그 뒤로 1초에 두 배씩 */
const most = (s, one) => (s <= 0 ? 0 : one * (10 + 2 * s));

module.exports = versus({
  info: {
    key: 'puzzle',
    title: '동물 퍼즐 깨기',
    tagline: '셋씩 모아 밧줄을 내 쪽으로 당겨요!',
    minPlayers: 2,
    maxPlayers: 2,
    watch: true, // 자리보다 사람이 많으면 나머지는 구경한다
    recommended: '2명',
    minutes: '3분',
    kinds: ['meet', 'online', 'vr'],
    page: '/puzzle/',
    // VRMR Games에서 보일 영어
    en: { title: 'Animal Match', tagline: 'Match three and pull the rope to your side!', recommended: '2 players', minutes: '3 min' },
    scores: true, // 자리가 없는 사람은 대기실에서 점수를 본다
  },
  by: 'sum',
  pull: true,
  rows: {
    first: { sum: 0, leaves: 0, board: '' },
    fits: (m, was, s, { limit }) => count(m.sum) && m.sum >= was.sum && m.sum <= most(s, limit)
      && count(m.leaves) && m.leaves >= was.leaves && m.leaves <= most(s, 10)
      && typeof m.board === 'string' && /^[ -~]{56}$/.test(m.board),
  },
});
