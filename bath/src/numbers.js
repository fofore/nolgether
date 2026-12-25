// 손맛과 규칙의 숫자는 모두 여기. 전부 임시값: 진짜 전화로 만져 보고 고친다.
// 길이의 단위는 "욕조 안쪽 너비의 10분의 1", 시간은 초. y는 아래로 커지고 욕조 테두리가 0.
// 물리에 쓰는 숫자를 바꾸면 `npm.cmd run tune`으로 판 길이와 고래가 나오는 비율을 다시 잰다.

/** 임시값. 작은 것부터. r = 반지름, points = 합쳐서 이 동물이 되었을 때의 점수 */
export const ANIMALS = [
  { id: 'chick', name: '병아리', r: 0.52, points: 0 },
  { id: 'hamster', name: '햄스터', r: 0.68, points: 10 },
  { id: 'frog', name: '개구리', r: 0.87, points: 20 },
  { id: 'rabbit', name: '토끼', r: 1.08, points: 40 },
  { id: 'cat', name: '고양이', r: 1.31, points: 70 },
  { id: 'penguin', name: '펭귄', r: 1.54, points: 110 },
  { id: 'panda', name: '판다', r: 1.78, points: 160 },
  { id: 'tiger', name: '호랑이', r: 2.03, points: 230 },
  { id: 'elephant', name: '코끼리', r: 2.3, points: 320 },
  { id: 'whale', name: '고래', r: 2.6, points: 450 },
];
export const WHALE = ANIMALS.length - 1;

/** 임시값. 규칙 */
export const RULES = {
  /** 떨어뜨릴 수 있는 동물이 나오는 비율 (병아리부터) */
  odds: [22, 25, 28, 25],
  /** 고래 둘이 함께 사라질 때 */
  whales: 1500,
  /** 연달아 합쳐지면 한 번에 0.5배씩 더, 많아야 4배 */
  chainMore: 0.5,
  chainMost: 4,
  /** 앞의 합치기에서 이 시간 안이면 연달아 */
  chainWithin: 1.1,
  /** 놓은 뒤 다음 동물을 놓을 수 있을 때까지 */
  wait: 0.42,
  /** 테두리 위로 이만큼 넘게 나온 채로 */
  overBy: 0.12,
  /** 이 시간 동안 있으면 끝 */
  overFor: 2,
  /** 놓는 높이 (테두리에서 위로) */
  dropFrom: 1.75,
};

/** 임시값. 욕조 안쪽: 너비, 깊이, 아래 모서리의 둥글기 */
export const TUB = { w: 10, h: 12, corner: 1.7 };

/** 임시값. 물리 */
export const PHYSICS = {
  /** 1초에 몇 번 계산하나 */
  rate: 240,
  gravity: 82,
  /** 튕김: 0이면 안 튐. 이보다 느린 부딪힘은 튀지 않는다 */
  bounce: 0.2,
  bounceOver: 5,
  friction: 0.32,
  /** 공기, 구르기가 1초에 줄어드는 정도 */
  air: 0.12,
  spin: 2.2,
  /** 거의 멈춘 것을 더 빨리 멈추게: 이보다 느리면 한 번에 이만큼 남긴다 */
  calmUnder: 0.35,
  calmKeep: 0.9,
  /** 겹친 것을 밀어내는 가장 빠른 빠르기 */
  push: 9,
  rounds: 5,
  /** 합쳐진 동물이 제 크기로 부푸는 시간 */
  grow: 0.13,
  /** 막 태어난 동물은 이 시간이 지나야 또 합쳐진다: 연달아 합쳐지는 것이 하나씩 보이게 */
  mergeRest: 0.17,
  /** 합쳐질 때 살짝 뛰어오르는 빠르기, 곁의 동물을 미는 빠르기 */
  hop: 5,
  shove: 2.6,
};

/** 임시값. 화면에서만 쓰는 손맛 */
export const FEEL = {
  /** 말랑함: 부딪힌 빠르기 1마다 눌리는 정도, 가장 많이 눌리는 정도, 되돌아오는 세기와 잦아듦 */
  squash: 0.0085,
  squashMost: 0.24,
  squashSpring: 900,
  squashDamp: 19,
  /** 떨어질 때 길쭉해지는 정도 */
  stretch: 0.0028,
  /** 구르다 멈추면 고개를 바로 세우는 빠르기 */
  upright: 5,
  /** 이보다 세게 부딪히면 눈을 질끈 */
  ouchOver: 15,
  ouchFor: 0.42,
  /** 합쳐진 동물이 웃는 시간, 곁의 동물이 함께 웃는 시간 */
  happyFor: 1.15,
  cheerFor: 0.6,
  /** 쌓인 꼭대기가 테두리까지 이만큼 남으면 모두 겁먹고, 이만큼 내려가면 마음을 놓는다 */
  scaredAt: 1.5,
  relaxAt: 2.3,
  /** 이 세기(합쳐진 동물의 순서)부터 화면이 살짝 흔들린다 */
  shakeFrom: 6,
};
