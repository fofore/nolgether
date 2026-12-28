// 손맛과 규칙의 숫자는 모두 여기. 전부 임시값: 진짜 전화로 만져 보고 고친다.
// 길이의 단위는 "바구니 안쪽 너비의 10분의 1", 시간은 초. y는 아래로 커지고 바구니 테두리가 0.
// 물리에 쓰는 숫자를 바꾸면 `npm.cmd run tune`으로 판 길이와 고래가 나오는 비율을 다시 잰다.
import { tr } from '../../shared/lang.js';

/** 임시값. 작은 것부터. r = 반지름, points = 합쳐서 이 동물이 되었을 때의 점수 */
export const ANIMALS = [
  { id: 'chick', name: tr('병아리', 'Chick'), r: 0.52, points: 0 },
  { id: 'hamster', name: tr('햄스터', 'Hamster'), r: 0.68, points: 10 },
  { id: 'frog', name: tr('개구리', 'Frog'), r: 0.87, points: 20 },
  { id: 'rabbit', name: tr('토끼', 'Rabbit'), r: 1.08, points: 40 },
  { id: 'cat', name: tr('고양이', 'Cat'), r: 1.31, points: 70 },
  { id: 'penguin', name: tr('펭귄', 'Penguin'), r: 1.54, points: 110 },
  { id: 'panda', name: tr('판다', 'Panda'), r: 1.78, points: 160 },
  { id: 'tiger', name: tr('호랑이', 'Tiger'), r: 2.03, points: 230 },
  { id: 'elephant', name: tr('코끼리', 'Elephant'), r: 2.3, points: 320 },
  { id: 'whale', name: tr('고래', 'Whale'), r: 2.6, points: 450 },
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

/** 임시값. 바구니 안쪽: 너비, 깊이, 아래 모서리의 둥글기 */
export const BASKET = { w: 10, h: 12, corner: 1.7 };

/** 임시값. 물리 */
export const PHYSICS = {
  /** 1초에 몇 번 계산하나 */
  rate: 240,
  gravity: 60,
  /** 내려오는 가장 빠른 빠르기: 솜처럼 내려앉는다 */
  floaty: 21,
  /** 튕김: 0이면 안 튐. 이보다 느린 부딪힘은 튀지 않는다 */
  bounce: 0.06,
  bounceOver: 5,
  friction: 0.4,
  /** 공기, 구르기가 1초에 줄어드는 정도 */
  air: 0.12,
  spin: 3,
  /** 거의 멈춘 것을 더 빨리 멈추게: 이보다 느리면 한 번에 이만큼 남긴다 */
  calmUnder: 0.35,
  calmKeep: 0.9,
  /** 겹친 것을 밀어내는 가장 빠른 빠르기 */
  push: 7,
  rounds: 5,
  /** 합쳐진 동물이 제 크기로 부푸는 시간 */
  grow: 0.18,
  /** 막 태어난 동물은 이 시간이 지나야 또 합쳐진다: 연달아 합쳐지는 것이 하나씩 보이게 */
  mergeRest: 0.22,
  /** 합쳐질 때 살짝 뛰어오르는 빠르기, 곁의 동물을 미는 빠르기 */
  hop: 3,
  shove: 1.8,
};

/** 임시값. 화면에서만 쓰는 손맛 */
export const FEEL = {
  /** 말랑함: 부딪힌 빠르기 1마다 눌리는 정도, 가장 많이 눌리는 정도, 되돌아오는 세기와 잦아듦 */
  squash: 0.0085,
  squashMost: 0.15,
  squashSpring: 420,
  squashDamp: 15,
  /** 내려앉을 때 길쭉해지는 정도 */
  stretch: 0.0028,
  /** 구르다 멈추면 바로 눕는 빠르기 */
  upright: 3.6,
  /** 합쳐진 동물이 웃는 시간 */
  happyFor: 1.35,
  /** 쌓인 꼭대기가 테두리까지 이만큼 남으면 위에 있는 동물부터 뒤척이고, 0에 가까울수록 잦아진다 */
  restlessAt: 3.6,
  /** 테두리의 바늘땀이 보이기 시작하는 때 */
  rimAt: 3.4,
  /** 끝난 뒤 결과가 나올 때까지: 굴러 내려앉고, 모두 깨어 기지개 */
  endFor: 4,
};

/** 임시값. 겨루기. 한 판의 길이(3분)와 자리 수는 ../shared/room/rules.js */
export const DUEL = {
  /** 시간이 끝난 뒤 내려앉는 것을 기다리는 가장 긴 시간. 서버는 4초까지 기다려 준다 */
  settleFor: 2.5,
  /** 내려앉거나 합쳐진 지 이만큼 지났으면 다 끝난 것 */
  quiet: 0.7,
  /** 시간이 얼마 안 남았다고 알려 주기 시작하는 때 */
  lastFor: 10,
  /** "시작!"이 보이는 시간 */
  startFor: 0.8, beatFor: 1.2,
  /** 등수를 다시 세는 사이: 숫자가 눈앞에서 어지럽게 바뀌지 않게 */
  rankEvery: 0.4,
};
