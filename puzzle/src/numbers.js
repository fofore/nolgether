// 손맛의 숫자는 모두 여기 하나에. "임시값"은 진짜 전화로 만져 보며 고칠 숫자.
//
// PACE는 규칙(sim)이 쓰는 시간. 1박 = 1/60초. 둘이 겨룰 때 서버도 같은 숫자로 계산하므로 정수만 쓴다.
// FEEL은 화면만 쓰는 숫자. 규칙의 결과에는 닿지 않는다.

/** 1초에 몇 박 */
export const TICKS = 60;
/** 한 칸의 높이를 몇으로 나누어 세는지 (떨어지는 자리를 정수로) */
export const UNIT = 256;

export const PACE = {
  /** 자리 바꾸기 */
  swap: 8, // 임시값
  /** 안 맞아서 갔다가 돌아오기 (모두) */
  back: 15, // 임시값
  /** 떨어진 뒤 맞는지 보기까지 */
  settle: 3, // 임시값
  /** 셋이 맞아 터지는 동안. 끝나면 위의 것이 떨어진다 */
  pop: 11, // 임시값
  /** 특수 동물이 될 때 한곳으로 모이는 동안 */
  merge: 13, // 임시값
  /** 갓 태어난 특수 동물이 떨어지기 전에 머무는 동안 */
  bornWait: 7, // 임시값
  /** 더는 움직일 곳이 없어 섞는 동안 */
  shuffle: 40, // 임시값

  /** 떨어지기: 처음 빠르기, 한 박마다 더해지는 빠르기, 가장 빠를 때 (한 칸 = 256) */
  fallStart: 14, // 임시값
  gravity: 5, // 임시값
  fallMost: 84, // 임시값
  /** 위의 것일수록 이만큼 늦게 출발한다: 주르륵 */
  stagger: 1, // 임시값

  // 신비한 동물의 장면이 읽히도록 저마다 붙든 칸만 조금 더 기다린다. 바꾸고 맞추고 떨어지는 빠르기는 그대로다 (제안)
  /** 용: 날아들기까지, 한 칸 지나는 시간, 다 지난 뒤 줄이 비어 있는 시간 */
  dragonLead: 26, // 임시값 (제안)
  dragonStep: 5, // 임시값 (제안)
  dragonLinger: 10, // 임시값 (제안)
  /** 불사조: 날개를 펴기까지, 빛의 물결이 한 칸 번지는 시간, 빈 자리로 있는 시간 */
  phoenixWindup: 30, // 임시값 (제안)
  phoenixSpread: 4, // 임시값 (제안)
  phoenixLinger: 10, // 임시값
  /** 불사조 둘 */
  phoenixPairWindup: 42, // 임시값 (제안)
  /** 백호: 뛰어올라 내려앉기까지, 빈 자리로 있는 시간, 여럿일 때 사이 */
  tigerLeap: 38, // 임시값 (제안)
  tigerLinger: 9, // 임시값
  tigerGap: 5, // 임시값
  /** 구미호: 변신하기까지, 여우불이 날아가는 시간, 다음 여우불까지, 모두 붙은 뒤 터지기까지 */
  foxWindup: 32, // 임시값 (제안)
  foxFlight: 15, // 임시값
  foxGap: 2, // 임시값
  foxHold: 14, // 임시값 (제안)
  foxLinger: 8, // 임시값
  /** 구미호가 다른 특수 동물로 바꿔 놓은 것들이 차례로 터지는 사이 */
  foxTurnGap: 5, // 임시값
  /** 구미호 둘: 판을 쓸기까지, 한 칸 번지는 시간, 빈 판으로 있는 시간 */
  foxPairWindup: 48, // 임시값 (제안)
  foxPairSpread: 4, // 임시값 (제안)
  foxPairLinger: 18, // 임시값 (제안)
};

/** 겨루기: 밧줄을 당기는 힘. 끝까지 당기는 힘(limit)은 서버와 함께 읽는 ../../shared/room/rules.js에 있다. tools/tune.mjs로 재어 맞춘다 */
export const PULL = {
  /** 맞춘 동물 하나 */
  animal: 2, // 임시값
  /** 신비한 동물을 만들면 더 */
  makes: { tiger: 1, dragon: 2, phoenix: 3, fox: 5 }, // 임시값
  /** 연쇄가 하나 이어질 때마다 더, 많아야 몇 번까지 */
  chain: 1, // 임시값
  chainMost: 6, // 임시값
  /** 신비한 동물이 데려간 동물 하나 */
  hit: 1, // 임시값
  /** 신비한 동물이 나올 때 */
  fire: { tiger: 2, dragon: 3, phoenix: 4, fox: 6 }, // 임시값
};

/** 겨루기: 낙엽 (박) */
export const LEAF = {
  /** 신비한 동물이 나올 때 보내는 장수, 둘을 합치면 더 */
  from: { tiger: 1, dragon: 2, phoenix: 3, fox: 4 }, // 임시값
  pair: 2, // 임시값
  /** 한 판에 덮일 수 있는 동물, 기다릴 수 있는 낙엽 (넘치면 흩어진다) */
  most: 14, // 임시값
  wait: 8, // 임시값
  /** 날아오는 시간, 다음 것까지의 사이, 덮고 있는 시간 */
  fly: 54, // 임시값
  gap: 7, // 임시값
  stay: 720, // 임시값
};

/**
 * 컴퓨터의 솜씨 (박). first = 처음 두기까지, pace + 0~spread = 다음에 두기까지, look = 살펴보는 곳의 수(그 가운데 가장 나은 것을 둔다), slip = 헛손질 (백에 몇 번)
 */
export const LEVELS = {
  easy: { name: '쉬움', first: 150, pace: 190, spread: 140, look: 2, slip: 10 }, // 임시값
  normal: { name: '보통', first: 110, pace: 132, spread: 104, look: 3, slip: 5 }, // 임시값
  hard: { name: '어려움', first: 60, pace: 91, spread: 67, look: 12, slip: 1 }, // 임시값
};

export const FEEL = {
  /** 손가락이 칸의 이만큼 움직이면 바꾸기 */
  swipe: 0.32, // 임시값
  /** 아직 떨어지는 중인 것을 밀었을 때 이만큼(초)은 기억했다가 자리에 닿는 대로 바꾼다 */
  remember: 0.45, // 임시값
  /** 이만큼(초) 가만히 있으면 바꿀 수 있는 곳을 살짝 알려 준다. 그다음은 again초마다 */
  hintAfter: 5, // 임시값
  hintAgain: 3.2, // 임시값
  /** 떨어져 닿을 때 눌리는 정도와 되튀는 빠르기 */
  squashSpring: 420, // 임시값
  squashDamp: 17, // 임시값
  /** 터질 때 둘레 동물이 밀려나는 정도와 돌아오는 빠르기 */
  shoveSpring: 300, // 임시값
  shoveDamp: 15, // 임시값
};

/** 진동 (밀리초) */
export const BUZZ = {
  born: 12, // 임시값
  tiger: 18, // 임시값
  dragon: 25, // 임시값
  phoenix: 40, // 임시값
  fox: 35, // 임시값
  pair: 70, // 임시값
};
