// 판 잡기의 손맛. 방구석 헌터에서 진짜 퀘스트 3으로 사용자와 맞춘 숫자 그대로다 (room-hunter/src/stats.ts의 TABLE, PICK, GESTURE, HAPTIC).
// 길이는 방의 미터, 시간은 초, 각도는 도. 여기를 바꾸면 세 놀이의 손맛이 함께 바뀐다.

export type InputKind = 'hand' | 'controller' | 'mouse';
/** 컨트롤러 떨림: [세기 0~1, 길이 ms] */
export type Buzz = readonly [number, number];

export const TABLE = {
  sizeMin: 0.5,
  sizeMax: 2.5,
  /** 놀이가 따로 정하지 않으면 0도에서 여기까지 */
  tiltMax: 45,
  /** 테두리를 잡고 이만큼까지는 안 움직인 것. 두 손으로 함께 톡톡 할 때는 손이 더 흔들리므로 clap까지 */
  clap: 0.03,
  /** 떨림으로 보고 봐준 몫을 따라잡는 빠르기 */
  catchUp: 12,
  /** 손으로 둘째까지 잡은 뒤 이만큼은 판이 가만히 있는다: 손가락이 마저 오므라들며 1cm쯤 흐른다. hurry 미터 넘게 움직이면 바로 따라간다 */
  still: 0.08, // 임시값
  hurry: 0.02, // 임시값
  /** 같은 곳을 두 번 톡 했다고 볼 거리 */
  same: 0.04,
  /** 놓으며 이만큼까지 움직인 것은 손가락이 벌어진 것으로 보고 되돌린다 */
  letGo: 0.025,
  /** 두 손: 이만큼 돌리거나 벌리거나 들어야 돌고 커지고 기운다 (도, 비율, 도) */
  twoTurn: 3,
  twoSize: 0.03,
  twoTilt: 6,
  /** 두 손이 앞뒤로 이만큼 벌어졌으면 먼 쪽을 든 각도로 기울이기 시작해서, 두 배면 그것만으로. 옆으로 나란하면 한 손을 1m 들 때 몇 도 */
  deep: 0.06,
  liftTilt: 200,
  /** 서 있는 테두리를 위아래로 포개어 잡았다고 볼 수평 거리 (두 배까지 서서히 풀린다) */
  stack: 0.06,
  /** 두 손 사이가 좁아도 이만큼은 떨어진 것으로 쳐서 크기가 휙휙 바뀌지 않게 */
  twoApart: 0.2,
  /** 100%, 0도 가까이에서 살짝 걸리는 폭 (비율, 도, 도) */
  snapSize: 0.03,
  snapTilt: 1.5,
  snapTurn: 4,
  /** 판을 이만큼 옮기는 동안 서서히 플레이어를 바라본다. 기울인 판은 잡은 곳이 손에서 slip 미터 넘게 어긋날 만큼은 돌아보지 않는다 */
  settle: 0.3,
  slip: 0.004,
  /** 처음으로 돌아가는 빠르기 */
  home: 11,
  /** 스틱: 안 움직이는 폭, 1초에 바뀌는 크기(2.7배가 1), 기울기, 돌리기, 100%와 0도에서 쉬는 시간 */
  stickDead: 0.25,
  stickSize: 0.8,
  stickTilt: 32,
  stickTurn: 80,
  stickRest: 0.2,
} as const;

/** 처음 놓이는 자리: 눈에서 판 가운데까지 앞으로, 판 바닥까지 아래로, 방바닥에서 적어도. 놀이마다 바꿀 수 있다 */
export interface Place {
  readonly ahead: number;
  readonly below: number;
  readonly lowest: number;
}
export const PLACE: Place = { ahead: 0.55, below: 0.45, lowest: 0.15 };

export const RIM = {
  /** 테두리: 손끝에서, 광선으로는 이만큼(도) 벗어나도 (가까워도 least 미터는 봐준다) */
  near: 0.05,
  ray: 2,
  least: 0.014,
  /** 손끝이 테두리에 near의 이만큼 안으로 바짝 붙었으면, 광선이 다른 것을 가리켜도 테두리 */
  sure: 0.6,
  /** 이미 고른 것은 조금 더 붙잡아 깜빡임을 막는다 */
  stick: 0.85,
  /** 판의 안쪽은 광선이 이만큼 들어온 곳부터. 손끝은 finger만큼 더 들어와도 가장자리를 잡으려는 것 (미터) */
  lip: 0.012,
  finger: 0.02,
  /** 손끝이 판의 안쪽 위에서 이 높이 사이에 있으면 판 위를 짚은 것 (미터) */
  low: -0.05,
  high: 0.15,
} as const;

export const SHOW = {
  /** 손이 테두리에 이만큼 다가오면 빛나기 시작한다 (미터). 광선은 잡힐 만큼의 beam배 바깥에서부터 */
  close: 0.1,
  beam: 2.5,
  /** 이만큼 가리키고 있어야 글이 뜬다: 스쳐 지나갈 때는 조용히 */
  dwell: 0.12,
  /** 스틱으로 바꾼 값이 떠 있는 시간 */
  value: 0.9,
  /** 글이 뜨는 자리: 잡은 곳에서 위로, 눈에서 먼 쪽으로 (미터) */
  up: 0.05,
  away: 0.03,
  /** 허공을 쥐었을 때 빛과 글이 뜨는 곳: 판 앞의 가운데에서 양옆으로 (미터) */
  apart: 0.16,
  /** 한 손만 허공을 쥐고 있으면 이만큼만 알려 주고 만다 */
  ask: 2.5,
} as const;

/** 톡으로 치는 가장 긴 시간, 톡과 톡 사이, 놓을 때 이만큼 앞의 손 자리를 쓴다 (손가락이 펴지며 손이 튄다) */
export const TAP = {
  hand: { hold: 0.4, gap: 0.45, lookback: 0.08 },
  controller: { hold: 0.35, gap: 0.4, lookback: 0.035 },
} as const;

export const BUZZ = {
  /** 허공을 한 손만 쥠 */
  soft: [0.15, 12],
  grab: [0.3, 20],
  /** 100%와 0도에 딱 걸릴 때 */
  notch: [0.25, 10],
  home: [0.7, 40],
} as const satisfies Record<string, Buzz>;
