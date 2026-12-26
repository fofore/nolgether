// 튜토리얼의 여섯 과. 판의 무늬와 씨앗은 골라 둔 것이다: 배울 모양 말고는 바꿔서 맞는 곳이 없고, 배운 일 뒤에 저절로 이어 맞는 것이 거의 없다.
// 하나라도 고치면 test/lesson.test.js가 다시 살펴 준다.
//
// map   여덟 줄, 한 줄에 일곱 글자. f 개구리, p 펭귄, c 병아리, r 토끼, o 부엉이, D 가로로 나는 용, X 불사조
// seed  새로 떨어질 동물의 차례
// acts  차례로 할 것. a와 b를 바꾸기, b가 -1이면 a를 누르기. say = 할 일, then = 하고 나서 (한 줄, 16자 안쪽)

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
      { a: 33, b: 32, say: '밀어서 셋을 이어요', then: '셋이 모이면 떠나요' },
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
      { a: 32, b: 31, say: '넷을 네모로 모아요', then: '백호가 나왔어요!' },
      { a: 31, b: -1, say: '백호를 눌러 봐요', then: '쓸모 있는 곳으로 뛰어요' },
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
      { a: 24, b: 31, say: '한 줄로 넷을 이어요', then: '용이 나왔어요!' },
      { a: 31, b: -1, say: '용을 눌러 봐요', then: '한 줄을 모두 데려가요' },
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
      { a: 18, b: 17, say: 'ㄱ이나 ㅜ로 다섯을 모아요', then: '불사조가 나왔어요!' },
      { a: 31, b: -1, say: '불사조를 눌러 봐요', then: '둘레를 넓게 데려가요' },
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
      { a: 24, b: 31, say: '한 줄로 다섯을 이어요', then: '구미호가 나왔어요!' },
      { a: 31, b: 32, say: '구미호를 토끼와 바꿔요', then: '토끼를 모두 데려가요' },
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
      { a: 30, b: 31, say: '용을 불사조에게 밀어요', then: '가로세로 세 줄씩!' },
    ],
  },
];
