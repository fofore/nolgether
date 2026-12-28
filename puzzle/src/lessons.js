// 튜토리얼의 여섯 과. 판의 무늬와 씨앗은 골라 둔 것이다: 배울 모양 말고는 바꿔서 맞는 곳이 없고, 배운 일 뒤에 저절로 이어 맞는 것이 거의 없다.
// 하나라도 고치면 test/lesson.test.js가 다시 살펴 준다.
//
// map   여덟 줄, 한 줄에 일곱 글자. f 개구리, p 펭귄, c 병아리, r 토끼, o 부엉이, D 가로로 나는 용, X 불사조
// seed  새로 떨어질 동물의 차례
// acts  차례로 할 것. a와 b를 바꾸기, b가 -1이면 a를 누르기. say = 할 일, then = 하고 나서 (한 줄, 16자 안쪽, 영어는 26자 안쪽)

import { tr } from '../../shared/lang.js';

/** @typedef {{ a: number, b: number, say: string, then: string }} Act */
/** @typedef {{ map: string[], seed: number, acts: Act[] }} LessonPlan */

/** @type {LessonPlan[]} */
export const LESSONS = [
  // 1. 셋을 이어요
  {
    map: [
      'rpccpof',
      'crforcr',
      'fprpfpo',
      'pfcpcoc',
      'corrfrf',
      'pffopcf',
      'ocprfop',
      'pcfprcc',
    ],
    seed: 1,
    acts: [
      { a: 33, b: 32, say: tr('밀어서 셋을 이어요', 'Slide to match 3'), then: tr('셋이 모이면 떠나요', '3 together fly away') },
    ],
  },
  // 2. 네모로 넷: 백호
  {
    map: [
      'ofrcpoc',
      'crpofcc',
      'opforpf',
      'poccpor',
      'cfcocrf',
      'ofpfpoc',
      'crocrfr',
      'fpoofco',
    ],
    seed: 1,
    acts: [
      { a: 32, b: 31, say: tr('넷을 네모로 모아요', 'Make a 2×2 square'), then: tr('백호가 나왔어요!', 'A White Tiger appears!') },
      { a: 31, b: -1, say: tr('백호를 눌러 봐요', 'Tap the White Tiger'), then: tr('쓸모 있는 곳으로 뛰어요', 'It leaps where it helps') },
    ],
  },
  // 3. 한 줄로 넷: 용
  {
    map: [
      'orpoopp',
      'cffrrfo',
      'cpocopc',
      'ofoprff',
      'fpprpcr',
      'occrfoo',
      'rppoccr',
      'foforfp',
    ],
    seed: 1,
    acts: [
      { a: 24, b: 31, say: tr('한 줄로 넷을 이어요', 'Match 4 in a row'), then: tr('용이 나왔어요!', 'A Dragon appears!') },
      { a: 31, b: -1, say: tr('용을 눌러 봐요', 'Tap the Dragon'), then: tr('한 줄을 모두 데려가요', 'It takes the whole line') },
    ],
  },
  // 4. ㄱ이나 ㅜ로 다섯: 불사조
  {
    map: [
      'fprcpfc',
      'cpcpocr',
      'pffrfro',
      'ropfopc',
      'fccfpfc',
      'prcrorp',
      'ofpofcp',
      'froprfr',
    ],
    seed: 1,
    acts: [
      { a: 18, b: 17, say: tr('ㄱ이나 ㅜ로 다섯을 모아요', 'Match 5 in an L or T'), then: tr('불사조가 나왔어요!', 'A Phoenix appears!') },
      { a: 31, b: -1, say: tr('불사조를 눌러 봐요', 'Tap the Phoenix'), then: tr('둘레를 넓게 데려가요', 'It takes everyone nearby') },
    ],
  },
  // 5. 한 줄로 다섯: 구미호
  {
    map: [
      'roocpff',
      'roffcor',
      'fcprpcf',
      'prcorrc',
      'coofoop',
      'fppcrfc',
      'fpccfro',
      'corrpoo',
    ],
    seed: 7,
    acts: [
      { a: 24, b: 31, say: tr('한 줄로 다섯을 이어요', 'Match 5 in a row'), then: tr('구미호가 나왔어요!', 'A Nine-Tailed Fox appears!') },
      { a: 31, b: 32, say: tr('구미호를 토끼와 바꿔요', 'Swap the Fox and rabbit'), then: tr('토끼를 모두 데려가요', 'It takes every rabbit') },
    ],
  },
  // 6. 둘을 합쳐요: 용과 불사조
  {
    map: [
      'rcforco',
      'ropcfrp',
      'ofcrpfp',
      'fcofcrr',
      'orDXcpc',
      'propfop',
      'pfporrf',
      'rocfpcp',
    ],
    seed: 9,
    acts: [
      { a: 30, b: 31, say: tr('용을 불사조에게 밀어요', 'Slide Dragon onto Phoenix'), then: tr('가로세로 세 줄씩!', '3 lines each way!') },
    ],
  },
];
