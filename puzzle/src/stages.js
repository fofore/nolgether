// 단계 깨기의 서른 단계. 앞에서부터 1단계. 횟수(moves)와 목표의 수는 모두 임시값: tools/stages.mjs로 재어 맞춘다.
//
// moves  옮길 수 있는 횟수
// goals  목표: 동물 다섯(frog penguin chick rabbit owl)은 데려간 수, 신비한 넷(tiger dragon phoenix fox)은 나온 수, leaf와 box는 map에 있는 것 모두
// map    여덟 줄, 한 줄에 일곱 글자. '.' 동물, 'l' 낙엽을 덮은 동물, 'b' 상자, 'B' 띠를 두른 상자(두 번). 없으면 모두 동물
// tip    새것이 처음 나오는 단계에만. 한 줄, 14자 안쪽

/** @typedef {import('./sim/kinds.js').Kind | 'leaf' | 'box'} GoalKind */
/** @typedef {{ moves: number, goals: Partial<Record<GoalKind, number>>, map?: string[], tip?: string }} StagePlan */

/** @type {StagePlan[]} */
export const STAGES = [
  // ── 동물 모으기, 신비한 동물 부르기 (1~10)
  { moves: 12, goals: { rabbit: 12 }, tip: '셋씩 이어요' },
  { moves: 16, goals: { frog: 15, chick: 15 } },
  { moves: 19, goals: { tiger: 2 }, tip: '네모면 백호, 눌러 봐요' },
  { moves: 18, goals: { penguin: 21, tiger: 1 } },
  { moves: 18, goals: { dragon: 2 }, tip: '네 줄이면 용!' },
  { moves: 18, goals: { owl: 24, dragon: 2 } },
  { moves: 26, goals: { phoenix: 1, owl: 30, rabbit: 30 }, tip: 'ㄱ이나 ㅜ면 불사조!' },
  // 8 숨 돌리기
  { moves: 21, goals: { frog: 25, penguin: 25, chick: 25 } },
  // 9 구미호는 목표로 삼지 않는다: 뜻대로 만들기 어렵다. 나오면 한 종류를 모두 데려가 이 목표에 크게 돕는다
  { moves: 28, goals: { chick: 40, rabbit: 40 }, tip: '다섯 줄이면 구미호!' },
  { moves: 19, goals: { tiger: 2, dragon: 3, phoenix: 1 } },
  // ── 낙엽 (11~20)
  // 11 웃는 얼굴
  {
    moves: 14,
    goals: { leaf: 19 },
    tip: '옆에서 맞춰 낙엽을 털어요',
    map: [
      '.......',
      '.ll.ll.',
      '.ll.ll.',
      '.......',
      'l.....l',
      'll...ll',
      '.lllll.',
      '.......',
    ],
  },
  // 12 마름모
  {
    moves: 12,
    goals: { leaf: 25 },
    map: [
      '...l...',
      '..lll..',
      '.lllll.',
      'lllllll',
      '.lllll.',
      '..lll..',
      '...l...',
      '.......',
    ],
  },
  // 13 네 귀퉁이
  {
    moves: 16,
    goals: { leaf: 24 },
    map: [
      'lll.lll',
      'll...ll',
      'l.....l',
      '.......',
      '.......',
      'l.....l',
      'll...ll',
      'lll.lll',
    ],
  },
  // 14 하트
  {
    moves: 16,
    goals: { leaf: 27, rabbit: 25 },
    map: [
      '.......',
      '.ll.ll.',
      'lllllll',
      'lllllll',
      '.lllll.',
      '..lll..',
      '...l...',
      '.......',
    ],
  },
  // 15 부엉이의 나무. 숨 돌리기
  {
    moves: 15,
    goals: { leaf: 26, owl: 20 },
    map: [
      '...l...',
      '..lll..',
      '.lllll.',
      '..lll..',
      '.lllll.',
      'lllllll',
      '...l...',
      '...l...',
    ],
  },
  // 16 나비
  {
    moves: 18,
    goals: { leaf: 27, chick: 30 },
    map: [
      '.......',
      'll...ll',
      'lll.lll',
      '.lllll.',
      '..lll..',
      '.lllll.',
      'll...ll',
      '.......',
    ],
  },
  // 17 창틀
  {
    moves: 17,
    goals: { leaf: 26, tiger: 2 },
    map: [
      'lllllll',
      'l.....l',
      'l.....l',
      'l.....l',
      'l.....l',
      'l.....l',
      'l.....l',
      'lllllll',
    ],
  },
  // 18 펭귄의 바다
  {
    moves: 19,
    goals: { leaf: 29, penguin: 30 },
    map: [
      '.......',
      'l.....l',
      'll...ll',
      '.ll.ll.',
      '..lll..',
      'l..l..l',
      'lll.lll',
      'lllllll',
    ],
  },
  // 19 여우 얼굴
  {
    moves: 18,
    goals: { leaf: 34, dragon: 3 },
    map: [
      'l.....l',
      'll...ll',
      'lllllll',
      'l.lll.l',
      'lllllll',
      '.lllll.',
      '..lll..',
      '...l...',
    ],
  },
  // 20 둥근 창 둘
  {
    moves: 18,
    goals: { leaf: 38, frog: 30, penguin: 30 },
    map: [
      'lllllll',
      'll...ll',
      'l.....l',
      'lll.lll',
      'lll.lll',
      'l.....l',
      'll...ll',
      'lllllll',
    ],
  },
  // ── 나무 상자 (21~30), 띠를 두른 상자는 25부터
  // 21 산
  {
    moves: 12,
    goals: { box: 7 },
    tip: '옆에서 맞춰 상자를 열어요',
    map: [
      '.......',
      '.......',
      '.......',
      '...b...',
      '..b.b..',
      '.b...b.',
      'b.....b',
      '.......',
    ],
  },
  // 22 네 더미
  {
    moves: 13,
    goals: { box: 16 },
    map: [
      '.......',
      '.bb.bb.',
      '.bb.bb.',
      '.......',
      '.......',
      '.bb.bb.',
      '.bb.bb.',
      '.......',
    ],
  },
  // 23 개구리의 연못
  {
    moves: 16,
    goals: { box: 12, frog: 25 },
    map: [
      '.......',
      '..bbb..',
      '.b...b.',
      '.b...b.',
      '.b...b.',
      '..bbb..',
      '.......',
      '.......',
    ],
  },
  // 24 담
  {
    moves: 19,
    goals: { box: 14 },
    map: [
      '.......',
      '.......',
      '.......',
      '.......',
      '.......',
      '.......',
      'bbbbbbb',
      'bbbbbbb',
    ],
  },
  // 25 주사위의 다섯
  {
    moves: 14,
    goals: { box: 5, rabbit: 22 },
    tip: '띠 두른 상자는 두 번!',
    map: [
      '.......',
      '.......',
      '.B...B.',
      '.......',
      '...B...',
      '.......',
      '.B...B.',
      '.......',
    ],
  },
  // 26 리본을 묶은 선물
  {
    moves: 18,
    goals: { box: 20, leaf: 5 },
    map: [
      '.......',
      '.ll.ll.',
      '...l...',
      '.bbBbb.',
      '.bbBbb.',
      '.bbBbb.',
      '.bbBbb.',
      '.......',
    ],
  },
  // 27 세 기둥. 숨 돌리기
  {
    moves: 15,
    goals: { box: 12, dragon: 2 },
    map: [
      '.......',
      'b..b..b',
      '.......',
      'b..b..b',
      '.......',
      'b..b..b',
      '.......',
      'b..b..b',
    ],
  },
  // 28 꽃 한 송이
  {
    moves: 14,
    goals: { box: 12, leaf: 7, owl: 20 },
    map: [
      '...b...',
      '..bBb..',
      '.bB.Bb.',
      '..bBb..',
      '...b...',
      '...l...',
      '.l.l.l.',
      '..lll..',
    ],
  },
  // 29 담과 낙엽
  {
    moves: 20,
    goals: { box: 14, leaf: 13 },
    map: [
      '.......',
      '.......',
      'l.l.l.l',
      'lllllll',
      '.......',
      'bbbbbbb',
      'bBbBbBb',
      'l.....l',
    ],
  },
  // 30 숲속의 성
  {
    moves: 16,
    goals: { box: 23, leaf: 9, dragon: 2 },
    map: [
      '.......',
      'b.b.b.b',
      'bBbbbBb',
      'bl...lb',
      'b.lll.b',
      'Bl...lB',
      'bl...lb',
      'bb...bb',
    ],
  },
];
