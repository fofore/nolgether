// 혼합현실의 손맛 숫자. 길이는 방의 미터, 시간은 초 (칸이라고 쓴 것은 바구니 칸). 전부 임시값: 진짜 퀘스트로 해 보며 고친다.
export type InputKind = 'hand' | 'controller' | 'mouse';
export type Buzz = readonly [number, number];

/** 100%일 때 바구니 한 칸의 길이: 바구니 높이가 42cm, 너비가 34cm. 병아리는 3cm, 고래는 16cm */
export const CELL = 0.03;
/** 바구니가 처음 놓이는 자리: 눈에서 앞으로, 아래로 (알까기와 같은 방식). 바닥에서 적어도 lowest */
export const PLACE = { ahead: 0.56, below: 0.46, lowest: 0.25, highest: 1.6 } as const;

/** 손 떨림 고르기 (one-euro). 알까기와 같다 */
export const SMOOTH = {
  hand: { minCutoff: 3, beta: 36, dCutoff: 4 },
  controller: { minCutoff: 10, beta: 60, dCutoff: 6 },
} as const;
/** 놓을 자리를 한 번 더 고른다 (칸): 멈춰서 고를 때는 떨림이 거의 사라지고, 빨리 옮길 때는 바로 따라온다 */
export const STEADY = { minCutoff: 1.7, beta: 0.7, dCutoff: 2 } as const;

export const CARRY = {
  /** 동물에서 떨어진 데를 꼬집으면 동물이 손으로 다가오는 빠르기 */
  glide: 11,
  /** 놓을 때 이만큼 앞의 자리를 쓴다: 손가락이 펴지며 손이 튄다 (알까기와 같다) */
  lookback: { hand: 0.08, controller: 0.035, mouse: 0 },
  /** 손이 안 보여도 이만큼은 기다려 준다. 넘으면 놓지 않고 구름 위로 돌아간다 */
  lost: 0.3,
  /** 들고 있는 동물이 손을 따라 제자리에서 벗어날 수 있는 만큼 (칸): 아래, 위, 뒤, 앞 */
  y: [-0.7, 1.4],
  z: [-1.2, 2],
  /** 쥔 손끝에서 인형의 가운데까지 위로, 앞으로 (인형의 반지름) */
  over: 0.75,
  before: 0.35,
} as const;

export const PICK = {
  /** 손바닥이 얼굴을 보면 메타 메뉴 손짓 */
  palmToFace: 0.72,
  buttonNear: 0.028,
  buttonRay: 0.012,
  /** 꼬집는 순간 살짝 벗어나도, 이 시간 안에 고르고 있던 것을 집는다 */
  memory: 0.14,
} as const;

/** 다시 하기, 나가기를 한 번 더 누르기까지 */
export const SURE = 2.5;

/** 컨트롤러 떨림: [세기 0~1, 길이 ms] */
export const BUZZ = {
  hover: [0.15, 12],
  grab: [0.3, 20],
  drop: [0.35, 24],
  cancel: [0.15, 25],
  button: [0.35, 18],
  /** 동물이 합쳐질 때: 클수록 길게 */
  merge: [0.25, 30],
} as const satisfies Record<string, Buzz>;
