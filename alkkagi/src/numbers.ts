// 손맛과 화면의 숫자. 판, 돌, 물리, 컴퓨터의 숫자는 sim/numbers.js에 있다.
// 길이는 방의 미터, 시간은 초. "임시값"은 진짜 퀘스트로 해 보며 고칠 숫자.

export type InputKind = 'hand' | 'controller' | 'mouse';

export interface PullRules {
  /** 꼬집은 뒤 이 시간 동안 밀린 만큼(settleMax까지)은 시작점도 따라간다: 손가락이 닫히며 손이 움직인다 */
  readonly settleTime: number;
  readonly settleMax: number;
  /** 이보다 짧게 당기고 놓으면 취소 */
  readonly least: number;
  /** 가장 세게 치는 길이. 더 당겨도 세지지 않는다 */
  readonly most: number;
  /** 놓을 때 이만큼 앞의 손 자리를 쓴다: 손가락이 펴지며 손이 튄다 */
  readonly lookback: number;
  /** 손이 안 보여도 이만큼은 기다려 준다 */
  readonly lost: number;
}

export const PULL: Record<InputKind, PullRules> = {
  hand: { settleTime: 0.07, settleMax: 0.012, least: 0.022, most: 0.13, lookback: 0.08, lost: 0.12 }, // 임시값
  controller: { settleTime: 0.03, settleMax: 0.004, least: 0.02, most: 0.13, lookback: 0.035, lost: 0.2 }, // 임시값
  mouse: { settleTime: 0, settleMax: 0, least: 0.022, most: 0.17, lookback: 0, lost: 9 }, // 임시값
};

/** 당기는 동안 흔들리는 바늘. 자리는 -1(왼쪽 끝) ~ 1(오른쪽 끝), 0이 가운데 */
export const NEEDLE = {
  /** 가운데 칸의 절반 너비: 이 안에서 놓으면 겨눈 그대로 */
  zone: 0.22, // 임시값
  /** 1초에 오가는 횟수: 가장 살살 당겼을 때, 가장 세게 당겼을 때 */
  slow: 0.5, // 임시값
  fast: 1.35, // 임시값
  /** 끝에서 놓았을 때 휘는 각도(라디안)와 줄어드는 세기의 비율. 가운데 칸을 벗어난 만큼 조금씩 커진다 */
  bend: 0.35, // 임시값
  loss: 0.2, // 임시값
  /** 놓은 뒤 멈춘 바늘이 보이는 시간 */
  stay: 0.8, // 임시값
} as const;

/** 바늘이 흔들리는 눈금: 돌이 나아갈 쪽을 감싸는 띠. 화살표는 그 바깥에서 시작한다 */
export const GAUGE = {
  /** 돌의 가운데에서 띠의 가운데까지, 띠의 너비 */
  r: 0.066, // 임시값
  w: 0.02, // 임시값
  /** 바늘이 한쪽으로 가장 많이 기우는 각도 (라디안) */
  swing: 1, // 임시값
} as const;

/** 손 떨림 고르기 (one-euro) */
export const SMOOTH = {
  hand: { minCutoff: 3, beta: 36, dCutoff: 4 }, // 임시값
  controller: { minCutoff: 10, beta: 60, dCutoff: 6 }, // 임시값
} as const;

export const PICK = {
  /** 손끝에서 돌의 가운데까지 이만큼이면 집을 수 있음 */
  stoneNear: 0.045, // 임시값
  /** 광선이 돌에서 벗어나도 되는 각도 (도) */
  stoneRay: 2.2, // 임시값
  buttonNear: 0.028, // 임시값
  buttonRay: 0.8, // 임시값
  /** 판의 옆면과 모서리: 손끝에서 이만큼 */
  rimNear: 0.04, // 임시값
  gripNear: 0.035, // 임시값
  gripRay: 1.6, // 임시값
  /** 손이 판 위 이 높이 안에 있으면 광선은 쓰지 않는다 (가까운 돌만 집는다) */
  over: 0.12, // 임시값
  /** 고르고 있던 것은 조금 더 붙잡아 깜빡임을 막는다 */
  stick: 0.8, // 임시값
  /** 꼬집는 순간 살짝 벗어나도, 이 시간 안에 고르고 있던 것을 집는다 */
  memory: 0.14, // 임시값
  /** 손바닥이 얼굴을 보면 메타 메뉴 손짓 */
  palmToFace: 0.72, // 임시값
} as const;

/** 혼합현실에서 판이 처음 놓이는 자리: 눈에서 앞으로, 아래로. 바닥에서 적어도 lowest */
export const PLACE = { ahead: 0.52, below: 0.44, lowest: 0.25, highest: 1.6 } as const; // 임시값

export const TIME = {
  /** 컴퓨터가 생각하는 척하는 시간 (가장 짧게, 더해지는 폭) */
  think: 0.55, // 임시값
  thinkMore: 0.5, // 임시값
  /** 컴퓨터가 당겨 보이는 시간, 다 당기고 멈춘 시간 */
  show: 0.75, // 임시값
  hold: 0.3, // 임시값
  /** 다 멈춘 뒤 차례가 넘어가기까지 */
  rest: 0.25, // 임시값
  /** 한 장면에서 컴퓨터가 생각해도 되는 시간 (밀리초) */
  brain: 3, // 임시값
  /** 다시 하기, 끝내기를 한 번 더 누르기까지 */
  sure: 2.5, // 임시값
  /** 친구가 자리를 비운 지 이만큼이면 끝낼지 묻는다. 심판의 SKIP_MS(games/alkkagi.js)보다 짧으면 빼고 하기가 거절된다 */
  away: 60, // 임시값
} as const;

/** 컨트롤러 떨림: [세기 0~1, 길이 ms] */
export const HAPTIC = {
  hover: [0.15, 12], // 임시값
  grab: [0.3, 20], // 임시값
  notch: [0.12, 8], // 임시값
  shoot: [0.7, 40], // 임시값
  /** 바늘이 가운데일 때 놓음 */
  exact: [1, 90], // 임시값
  cancel: [0.15, 25], // 임시값
  button: [0.35, 18], // 임시값
} as const;
export type Buzz = readonly [number, number];
