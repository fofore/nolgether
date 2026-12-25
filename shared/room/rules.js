// 겨루기 방의 숫자. 서버(games/versus.js)와 화면이 같은 것을 읽는다: 고치면 서버를 다시 켜고 화면도 다시 만든다.
export const RULES = {
  nap: { seats: 10, seconds: 180 },
  puzzle: { seats: 2, seconds: 120, limit: 240 }, // limit = 매듭을 끝까지 당기는 힘. 동물 퍼즐 깨기에서 재어 고친다
  /** 이만큼 지나면 준비된 사람들끼리 시작한다 */
  gatherMs: 30000,
  /** 시작이 정해지고 3·2·1을 세는 동안 */
  countMs: 3500,
};
