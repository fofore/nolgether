// 단계 깨기의 백 단계. 앞에서부터 1단계. 횟수(moves)와 목표의 수는 모두 임시값: tools/stages.mjs로 재어 맞춘다.
//
// moves  옮길 수 있는 횟수
// goals  목표: 동물 다섯(frog penguin chick rabbit owl)은 데려간 수, 신비한 넷(tiger dragon phoenix fox)은 나온 수, leaf box snow egg는 map에 있는 것 모두
// map    여덟 줄, 한 줄에 일곱 글자. '.' 동물, 'l' 낙엽을 덮은 동물, 'b' 상자, 'B' 띠를 두른 상자(두 번), 'C' 자물쇠 상자(세 번), '#' 바위(안 열린다),
//        's' 눈 위의 동물, 'S' 깊은 눈(두 번) 위의 동물, 'c' 눈 위의 상자, 'm' 눈 위에서 낙엽을 덮은 동물, 'e' 알(맨 아랫줄까지 내려야 한다). 없으면 모두 동물
// tip    새것이 처음 나오는 단계에만. 한 줄, 14자 안쪽 (영어는 26자 안쪽)

import { tr } from '../../shared/lang.js';

/** @typedef {import('./sim/kinds.js').Kind | 'leaf' | 'box' | 'snow'} GoalKind */
/** @typedef {{ moves: number, goals: Partial<Record<GoalKind, number>>, map?: string[], tip?: string }} StagePlan */

/** @type {StagePlan[]} */
export const STAGES = [
  // ── 동물 모으기, 신비한 동물 부르기 (1~5). 아이템이 없다
  { moves: 12, goals: { rabbit: 12 }, tip: tr('셋씩 이어요', 'Match 3 in a row') },
  { moves: 16, goals: { frog: 15, chick: 15 } },
  { moves: 19, goals: { tiger: 2 }, tip: tr('네모면 백호, 눌러 봐요', '2×2 makes a Tiger, tap it') },
  { moves: 18, goals: { penguin: 21, tiger: 1 } },
  { moves: 18, goals: { dragon: 2 }, tip: tr('네 줄이면 용!', '4 in a row makes a Dragon!') },
  // ── 낙엽 (6~12)
  // 6 웃는 얼굴
  {
    moves: 15,
    goals: { leaf: 19 },
    tip: tr('옆에서 맞춰 낙엽을 털어요', 'Match next to leaves'),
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
  // 7 마름모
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
  // 8 불사조를 배운다
  { moves: 27, goals: { phoenix: 1, owl: 30, rabbit: 30 }, tip: tr('ㄱ이나 ㅜ면 불사조!', 'L or T makes a Phoenix!') },
  // 9 네 귀퉁이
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
  // 10 하트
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
  // 11 숨 돌리기. 구미호는 목표로 삼지 않는다: 뜻대로 만들기 어렵다. 나오면 한 종류를 모두 데려가 이 목표에 크게 돕는다
  { moves: 28, goals: { chick: 40, rabbit: 40 }, tip: tr('다섯 줄이면 구미호!', '5 in a row makes a Fox!') },
  // 12 나비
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
  // ── 나무 상자 (13~20), 띠를 두른 상자는 17부터
  // 13 산
  {
    moves: 13,
    goals: { box: 7 },
    tip: tr('옆에서 맞춰 상자를 열어요', 'Match next to crates'),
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
  // 14 네 더미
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
  // 15 개구리의 연못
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
  // 16 부엉이의 나무. 숨 돌리기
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
  // 17 주사위의 다섯
  {
    moves: 15,
    goals: { box: 5, rabbit: 22 },
    tip: tr('띠 두른 상자는 두 번!', 'Match ribbon crates twice!'),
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
  // 18 세 기둥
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
  // 19 펭귄의 바다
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
  // 20 리본을 묶은 선물
  {
    moves: 16,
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
  // ── 낙엽과 상자를 섞어서 (21~30)
  // 21 담. 숨 돌리기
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
  // 22 창틀
  {
    moves: 14,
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
  // 23 꽃 한 송이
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
  // 24 여우 얼굴. 숨 돌리기
  {
    moves: 17,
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
  // 25 담과 낙엽
  {
    moves: 19,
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
  // 26 비 오는 날의 우산
  {
    moves: 14,
    goals: { box: 8, leaf: 15, frog: 25 },
    map: [
      '...b...',
      '..lll..',
      '.lllll.',
      'lllllll',
      'b..b..b',
      '...B...',
      '.b.B...',
      '..b....',
    ],
  },
  // 27 둥근 창 둘. 숨 돌리기
  {
    moves: 20,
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
  // 28 무지개
  {
    moves: 14,
    goals: { box: 11, leaf: 14, chick: 25 },
    map: [
      '.......',
      '.lllll.',
      'lbbbbbl',
      'lb...bl',
      'lb.l.bl',
      'lb...bl',
      '.......',
      '.......',
    ],
  },
  // 29 버섯
  {
    moves: 16,
    goals: { box: 13, leaf: 18, phoenix: 1 },
    map: [
      '..lll..',
      '.lblbl.',
      'lllllll',
      'lblllbl',
      '.......',
      '..bbb..',
      '..bBb..',
      '..bBb..',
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
  // ── 이끼 바위 (31~40): 무엇으로도 안 열린다. 판의 모양이 달라진다
  // 31 징검돌
  {
    moves: 23,
    goals: { frog: 24, owl: 24 },
    tip: tr('바위는 꿈쩍도 안 해요', 'Rocks never move'),
    map: [
      '.......',
      '.......',
      '.#...#.',
      '.......',
      '.......',
      '.#...#.',
      '.......',
      '.......',
    ],
  },
  // 32 모래시계
  {
    moves: 22,
    goals: { leaf: 24 },
    map: [
      'lllllll',
      '#lllll#',
      '##...##',
      '##...##',
      '##...##',
      '##...##',
      '#lllll#',
      'lllllll',
    ],
  },
  // 33 돌기둥 사이
  {
    moves: 22,
    goals: { box: 6, rabbit: 26 },
    map: [
      '.......',
      'b.#.#.b',
      '.......',
      'b.#.#.b',
      '.......',
      'b.#.#.b',
      '.......',
      '.......',
    ],
  },
  // 34 십자 마당
  {
    moves: 16,
    goals: { leaf: 10, penguin: 24 },
    map: [
      '##...##',
      '##...##',
      '.......',
      '.lllll.',
      '.lllll.',
      '.......',
      '##...##',
      '##...##',
    ],
  },
  // 35 물고기. 숨 돌리기
  {
    moves: 14,
    goals: { leaf: 35 },
    map: [
      '#..l..#',
      '..lll.l',
      '.llllll',
      'l#lllll',
      'lllllll',
      '.llllll',
      '..lll.l',
      '#..l..#',
    ],
  },
  // 36 두 방
  {
    moves: 24,
    goals: { box: 12, dragon: 2 },
    map: [
      '...#...',
      '...#...',
      '...#...',
      '.......',
      '.......',
      'bbb#bbb',
      'bbb#bbb',
      '...#...',
    ],
  },
  // 37 돌계단
  {
    moves: 16,
    goals: { leaf: 15, chick: 22 },
    map: [
      '.......',
      '#......',
      '##..l..',
      '###.ll.',
      '###.lll',
      '##..lll',
      '#...lll',
      '....lll',
    ],
  },
  // 38 성문
  {
    moves: 11,
    goals: { box: 8, tiger: 2 },
    map: [
      '#.#.#.#',
      '.......',
      '.b###b.',
      '.b...b.',
      '.b...b.',
      '.B...B.',
      '.......',
      '.......',
    ],
  },
  // 39 토끼 얼굴. 숨 돌리기
  {
    moves: 14,
    goals: { leaf: 34, rabbit: 16 },
    map: [
      '.l###l.',
      '.l###l.',
      '.lllll.',
      'lllllll',
      'l.lll.l',
      'lllllll',
      '.lllll.',
      '#..l..#',
    ],
  },
  // 40 바위 정원
  {
    moves: 17,
    goals: { box: 6, leaf: 11 },
    map: [
      '.......',
      '.#.B.#.',
      '.......',
      'l.b#b.l',
      'l.b#b.l',
      '.......',
      '.#.B.#.',
      'lllllll',
    ],
  },
  // ── 눈 (41~52): 그 칸에서 맞출 때마다 한 겹 녹는다. 깊은 눈은 47부터
  // 41 첫눈
  {
    moves: 11,
    goals: { snow: 12 },
    tip: tr('눈 위에서 맞춰 녹여요', 'Match on snow to melt it'),
    map: [
      '.......',
      '.......',
      '..sss..',
      '..sss..',
      '..sss..',
      '..sss..',
      '.......',
      '.......',
    ],
  },
  // 42 눈사람
  {
    moves: 14,
    goals: { snow: 21 },
    map: [
      '..sss..',
      '..sss..',
      '.......',
      '.sssss.',
      '.sssss.',
      '.sssss.',
      '.......',
      '.......',
    ],
  },
  // 43 눈길
  {
    moves: 19,
    goals: { snow: 21, penguin: 18 },
    map: [
      'ss.....',
      '.ss....',
      '..ss...',
      '...ss..',
      '..ss...',
      '.ss....',
      'ss.....',
      'sssssss',
    ],
  },
  // 44 눈꽃
  {
    moves: 18,
    goals: { snow: 25 },
    map: [
      's..s..s',
      '.s.s.s.',
      '..sss..',
      'sssssss',
      '..sss..',
      '.s.s.s.',
      's..s..s',
      '.......',
    ],
  },
  // 45 얼어붙은 연못. 숨 돌리기
  {
    moves: 16,
    goals: { snow: 21, frog: 18 },
    map: [
      '.......',
      '.#sss#.',
      '.sssss.',
      '.sssss.',
      '.sssss.',
      '.#sss#.',
      '.......',
      '.......',
    ],
  },
  // 46 눈 쌓인 마당
  {
    moves: 16,
    goals: { snow: 14, leaf: 7 },
    map: [
      '.......',
      '.......',
      '..l.l..',
      '.lllll.',
      '.......',
      '.......',
      'sssssss',
      'sssssss',
    ],
  },
  // 47 깊은 눈
  {
    moves: 15,
    goals: { snow: 6, rabbit: 18 },
    tip: tr('깊은 눈은 두 번!', 'Deep snow melts in 2!'),
    map: [
      '.......',
      '.......',
      '..SSS..',
      '..SSS..',
      '.......',
      '.......',
      '.......',
      '.......',
    ],
  },
  // 48 눈집
  {
    moves: 18,
    goals: { snow: 22 },
    map: [
      '.......',
      '..sss..',
      '.sSSSs.',
      'sSS.SSs',
      'sS...Ss',
      'sS...Ss',
      '.......',
      '.......',
    ],
  },
  // 49 눈 위의 상자
  {
    moves: 13,
    goals: { box: 12, snow: 12 },
    tip: tr('상자 밑에도 눈이 있어요', 'Snow hides under crates'),
    map: [
      '.......',
      '..ccc..',
      '..ccc..',
      '.......',
      '.......',
      '..ccc..',
      '..ccc..',
      '.......',
    ],
  },
  // 50 눈 덮인 산
  {
    moves: 18,
    goals: { snow: 21 },
    map: [
      '...S...',
      '..SsS..',
      '.SsssS.',
      'SsssssS',
      '#sssss#',
      '.......',
      '.......',
      '.......',
    ],
  },
  // 51 겨울 숲. 숨 돌리기
  {
    moves: 25,
    goals: { snow: 12, leaf: 16 },
    map: [
      '.l...l.',
      'lll.lll',
      '.#...#.',
      'sssssss',
      '.......',
      '.l...l.',
      'lll.lll',
      's#sss#s',
    ],
  },
  // 52 눈보라
  {
    moves: 15,
    goals: { snow: 18, owl: 20 },
    map: [
      's.s.s.s',
      '.S.S.S.',
      's.s.s.s',
      '.S.S.S.',
      's.s.s.s',
      '.......',
      '.......',
      '.......',
    ],
  },
  // ── 자물쇠 상자 (53~64): 세 번
  // 53 자물쇠 상자
  {
    moves: 14,
    goals: { box: 4, chick: 18 },
    tip: tr('자물쇠 상자는 세 번!', 'Match by locks 3 times!'),
    map: [
      '.......',
      '.......',
      '..C.C..',
      '.......',
      '.......',
      '..C.C..',
      '.......',
      '.......',
    ],
  },
  // 54 금고
  {
    moves: 9,
    goals: { box: 17 },
    map: [
      '.......',
      '.bbbbb.',
      '.b...b.',
      '.b.C.b.',
      '.b...b.',
      '.bbbbb.',
      '.......',
      '.......',
    ],
  },
  // 55 담과 문
  {
    moves: 15,
    goals: { box: 5, owl: 26 },
    map: [
      '.......',
      '.......',
      '.......',
      '#CbbbC#',
      '.......',
      '.......',
      '.......',
      '.......',
    ],
  },
  // 56 종탑
  {
    moves: 14,
    goals: { box: 17 },
    map: [
      '.......',
      '..#.#..',
      '..bbb..',
      '..bCb..',
      '..bCb..',
      '..bCb..',
      '.bbbbb.',
      '.......',
    ],
  },
  // 57 보물섬. 숨 돌리기
  {
    moves: 14,
    goals: { box: 9, leaf: 18 },
    map: [
      '.......',
      '...C...',
      '..bCb..',
      '.bbbbb.',
      'lllllll',
      'l.l.l.l',
      'lllllll',
      '.......',
    ],
  },
  // 58 눈밭의 보물
  {
    moves: 12,
    goals: { box: 4, snow: 21 },
    map: [
      '.......',
      '.sssss.',
      '.sCsCs.',
      '.sssss.',
      '.sCsCs.',
      '.sssss.',
      '.......',
      '.......',
    ],
  },
  // 59 아홉 기둥
  {
    moves: 19,
    goals: { box: 6, leaf: 7 },
    map: [
      'C..C..C',
      '.......',
      '.......',
      'C..C..C',
      '.......',
      '.......',
      '.......',
      'lllllll',
    ],
  },
  // 60 용의 굴
  {
    moves: 16,
    goals: { box: 13, dragon: 2 },
    map: [
      '##...##',
      '#..b..#',
      '..bBb..',
      '.bBCBb.',
      '..bBb..',
      '#..b..#',
      '##...##',
      '.......',
    ],
  },
  // 61 하트 상자. 숨 돌리기
  {
    moves: 23,
    goals: { box: 27 },
    map: [
      '.......',
      '.bb.bb.',
      'bBBbBBb',
      'bBBBBBb',
      '.bBBBb.',
      '..bBb..',
      '...b...',
      '.......',
    ],
  },
  // 62 두 기둥
  {
    moves: 18,
    goals: { box: 10, snow: 7 },
    map: [
      '.......',
      '.C...C.',
      '.C...C.',
      '.B...B.',
      '.B...B.',
      '.b...b.',
      '.......',
      'sssssss',
    ],
  },
  // 63 눈 속의 금고
  {
    moves: 16,
    goals: { box: 3, snow: 12 },
    map: [
      '.......',
      '..SSS..',
      '.SCCCS.',
      '.S...S.',
      '.SSSSS.',
      '.......',
      '.......',
      '.......',
    ],
  },
  // 64 큰 금고
  {
    moves: 20,
    goals: { box: 25, snow: 8 },
    map: [
      '#.....#',
      '.BBBBB.',
      '.BcccB.',
      '.BcCcB.',
      '.BcccB.',
      '.BBBBB.',
      '.......',
      '#.....#',
    ],
  },
  // ── 둥지의 알 (65~76): 맨 아랫줄에 닿으면 부화한다
  // 65 알 두 개
  {
    moves: 23,
    goals: { egg: 2 },
    tip: tr('알을 맨 아래로 내려요', 'Bring eggs to the bottom'),
    map: [
      '.......',
      '..e.e..',
      '.......',
      '.......',
      '.......',
      '.......',
      '.......',
      '.......',
    ],
  },
  // 66 세 둥지
  {
    moves: 29,
    goals: { egg: 3, rabbit: 40 },
    map: [
      '.e.e.e.',
      '.......',
      '.......',
      '.......',
      '.......',
      '.......',
      '.......',
      '.......',
    ],
  },
  // 67 알과 담
  {
    moves: 25,
    goals: { egg: 3, box: 7 },
    map: [
      'e..e..e',
      '.......',
      '.......',
      'bbbbbbb',
      '.......',
      '.......',
      '.......',
      '.......',
    ],
  },
  // 68 언덕 위의 둥지
  {
    moves: 18,
    goals: { egg: 2, leaf: 14 },
    map: [
      '..e.e..',
      '.......',
      '.#...#.',
      '.......',
      '.#...#.',
      'lllllll',
      'lllllll',
      '.......',
    ],
  },
  // 69 나뭇가지의 둥지. 숨 돌리기
  {
    moves: 21,
    goals: { egg: 2, leaf: 12 },
    map: [
      '#e...e#',
      '.......',
      '.lllll.',
      '.l...l.',
      '.lllll.',
      '.......',
      '.......',
      '.......',
    ],
  },
  // 70 펭귄의 알
  {
    moves: 20,
    goals: { egg: 3, snow: 15 },
    map: [
      '.e.e.e.',
      '.......',
      '.......',
      '.sssss.',
      '.sssss.',
      '.sssss.',
      '.......',
      '.......',
    ],
  },
  // 71 구불구불 바윗길
  {
    moves: 36,
    goals: { egg: 3 },
    map: [
      'e..e..e',
      '.......',
      '.#...#.',
      '.......',
      '...#...',
      '.......',
      '.#...#.',
      '.......',
    ],
  },
  // 72 알을 지키는 상자
  {
    moves: 17,
    goals: { egg: 2, box: 5 },
    map: [
      '..e.e..',
      '.......',
      '.C.C.C.',
      '.......',
      '.......',
      '.C...C.',
      '.......',
      '.......',
    ],
  },
  // 73 알 일곱 개. 숨 돌리기
  {
    moves: 37,
    goals: { egg: 7 },
    map: [
      '.......',
      '.......',
      'eeeeeee',
      '.......',
      '.......',
      '.......',
      '.......',
      '.......',
    ],
  },
  // 74 알 계단
  {
    moves: 28,
    goals: { egg: 7, owl: 36 },
    map: [
      'e......',
      '.e.....',
      '..e....',
      '...e...',
      '....e..',
      '.....e.',
      '......e',
      '.......',
    ],
  },
  // 75 눈 덮인 둥지
  {
    moves: 18,
    goals: { egg: 2, box: 5, snow: 8 },
    map: [
      '.e...e.',
      '..#.#..',
      '.SS.SS.',
      '.SS.SS.',
      '.......',
      '..bbb..',
      '.b...b.',
      '.......',
    ],
  },
  // 76 큰 둥지
  {
    moves: 21,
    goals: { egg: 5, box: 15 },
    map: [
      '.......',
      '.eeeee.',
      'bbbbbbb',
      '.bBbBb.',
      '..bCb..',
      '.......',
      '.......',
      '.......',
    ],
  },
  // ── 모두 섞어서 (77~100)
  // 77 별. 숨 돌리기
  {
    moves: 14,
    goals: { leaf: 27, dragon: 2 },
    map: [
      '...l...',
      '..lll..',
      'lllllll',
      '.lllll.',
      '.lllll.',
      'll...ll',
      'l.....l',
      '.......',
    ],
  },
  // 78 돛단배
  {
    moves: 25,
    goals: { box: 12, snow: 7, leaf: 9 },
    map: [
      '...#...',
      '..ll...',
      '..lll..',
      '..llll.',
      '...#...',
      'bBbbbBb',
      '.bBBBb.',
      'sssssss',
    ],
  },
  // 79 지붕 아래 둥지
  {
    moves: 16,
    goals: { egg: 2, box: 9 },
    map: [
      '...b...',
      '..bbb..',
      '.bbbbb.',
      '#e...e#',
      '#.....#',
      '#.....#',
      '#.....#',
      '.......',
    ],
  },
  // 80 돌다리
  {
    moves: 21,
    goals: { box: 7, snow: 14, leaf: 7 },
    map: [
      '.......',
      'lllllll',
      '.......',
      'BBBBBBB',
      '.#...#.',
      '.#...#.',
      'sssssss',
      'sssssss',
    ],
  },
  // 81 눈 속의 알
  {
    moves: 24,
    goals: { egg: 3, snow: 14 },
    map: [
      '.e.e.e.',
      'SSSSSSS',
      '.......',
      'SSSSSSS',
      '.......',
      '.......',
      '.......',
      '.......',
    ],
  },
  // 82 거북이. 숨 돌리기
  {
    moves: 13,
    goals: { box: 4, leaf: 21 },
    map: [
      '.......',
      '..lll..',
      '.lClCl.',
      'lllllll',
      '.lClCl.',
      '..lll..',
      '.l...l.',
      '.......',
    ],
  },
  // 83 꽃밭
  {
    moves: 14,
    goals: { snow: 5, leaf: 18, rabbit: 20 },
    map: [
      '.l...l.',
      'lsl.lsl',
      '.l...l.',
      '...l...',
      '..lsl..',
      '...l...',
      '.l...l.',
      'lsl.lsl',
    ],
  },
  // 84 바위 미로
  {
    moves: 21,
    goals: { tiger: 3, owl: 24 },
    map: [
      '.#...#.',
      '.#...#.',
      '.......',
      '...#...',
      '...#...',
      '.......',
      '.#...#.',
      '.#...#.',
    ],
  },
  // 85 왕관
  {
    moves: 21,
    goals: { box: 22 },
    map: [
      '.......',
      'B..B..B',
      'BB.B.BB',
      'BBBBBBB',
      'bCbCbCb',
      '.......',
      '.......',
      '.......',
    ],
  },
  // 86 부엉이 얼굴
  {
    moves: 10,
    goals: { box: 2, snow: 10, leaf: 25 },
    map: [
      'll...ll',
      'lllllll',
      'lCsssCl',
      'lsssssl',
      '.lslsl.',
      '.lllll.',
      '..l.l..',
      '.......',
    ],
  },
  // 87 알 배달. 숨 돌리기
  {
    moves: 29,
    goals: { egg: 4, box: 7, leaf: 7 },
    map: [
      '.......',
      'e#e.e#e',
      '.......',
      'bBbBbBb',
      '.......',
      '.......',
      'lllllll',
      '.......',
    ],
  },
  // 88 눈 내린 성
  {
    moves: 19,
    goals: { box: 21, snow: 9 },
    map: [
      '#.#.#.#',
      'B.BBB.B',
      'BcccccB',
      'Bc.C.cB',
      'Bc...cB',
      '.......',
      '.......',
      '.......',
    ],
  },
  // 89 네잎 클로버. 숨 돌리기
  {
    moves: 12,
    goals: { snow: 7, leaf: 35 },
    map: [
      '.ll.ll.',
      'lllslll',
      'lllslll',
      '.lsssl.',
      'lllslll',
      'lllslll',
      '.ll.ll.',
      '...l...',
    ],
  },
  // 90 폭포
  {
    moves: 12,
    goals: { egg: 1, snow: 15 },
    map: [
      '#..e..#',
      '##.s.##',
      '##sSs##',
      '##sSs##',
      '#.sSs.#',
      '.sSSSs.',
      '.......',
      '.......',
    ],
  },
  // 91 나무 위의 집
  {
    moves: 24,
    goals: { egg: 2, box: 6, leaf: 24 },
    map: [
      'e.bbb.e',
      '..bCb..',
      '.lllll.',
      'lllllll',
      'lllllll',
      '.lllll.',
      '...#...',
      '.......',
    ],
  },
  // 92 고래
  {
    moves: 19,
    goals: { snow: 28 },
    map: [
      '.s...s.',
      '..s.s..',
      '...s...',
      '.sssss.',
      'sSSSSSs',
      'sS#SSSs',
      '.sssss.',
      '.......',
    ],
  },
  // 93 보물 지도
  {
    moves: 14,
    goals: { box: 3, leaf: 14, phoenix: 1 },
    map: [
      'l......',
      'll.C...',
      '.l.....',
      '.ll.C..',
      '..l....',
      '..lllll',
      '.C....l',
      '......l',
    ],
  },
  // 94 눈길의 기차. 숨 돌리기
  {
    moves: 25,
    goals: { box: 13, snow: 11 },
    map: [
      '.......',
      '.......',
      'BB.BB..',
      'BBsBBs.',
      'CCsCCsB',
      '.......',
      'sssssss',
      '.......',
    ],
  },
  // 95 알 요새
  {
    moves: 21,
    goals: { egg: 3, box: 12 },
    map: [
      '.e.e.e.',
      '.......',
      'CbbbbbC',
      '#.....#',
      '.bbbbb.',
      '.......',
      '.......',
      '.......',
    ],
  },
  // 96 눈 무지개
  {
    moves: 11,
    goals: { snow: 11, leaf: 14, chick: 20 },
    map: [
      '.lllll.',
      'lsssssl',
      'ls...sl',
      'ls.l.sl',
      'ls...sl',
      '.......',
      '.......',
      '.......',
    ],
  },
  // 97 용의 둥근 담. 숨 돌리기
  {
    moves: 20,
    goals: { box: 12, dragon: 3 },
    map: [
      '#.....#',
      '..BBB..',
      '.B...B.',
      '.B.#.B.',
      '.B...B.',
      '..BBB..',
      '#.....#',
      '.......',
    ],
  },
  // 98 커다란 눈사람
  {
    moves: 20,
    goals: { box: 2, snow: 28 },
    map: [
      '..SSS..',
      '..SSS..',
      '.SSSSS.',
      'SSSCSSS',
      'SSSCSSS',
      '.SSSSS.',
      '.......',
      '.......',
    ],
  },
  // 99 마지막 둥지
  {
    moves: 26,
    goals: { egg: 4, box: 7, leaf: 18 },
    map: [
      'e.e.e.e',
      'b.b.b.b',
      '.......',
      'lllllll',
      'lBlBlBl',
      'lllllll',
      '.......',
      '.......',
    ],
  },
  // 100 숲속의 왕궁
  {
    moves: 22,
    goals: { egg: 2, box: 18, snow: 12 },
    map: [
      'e#.C.#e',
      'bbBBBbb',
      'b.cCc.b',
      '..SSS..',
      '.ccCcc.',
      '..SSS..',
      '.......',
      '.......',
    ],
  },
];
