// 손과 컨트롤러의 숫자 (알까기에서 옮겨 옴). 길이는 미터, 시간은 초.
export type InputKind = 'hand' | 'controller' | 'mouse';
export type Buzz = readonly [number, number];

/** 손 떨림 고르기 (one-euro) */
export const SMOOTH = {
  hand: { minCutoff: 3, beta: 36, dCutoff: 4 },
  controller: { minCutoff: 10, beta: 60, dCutoff: 6 },
} as const;
export const PICK = {
  /** 손바닥이 얼굴을 보면 메타 메뉴 손짓 */
  palmToFace: 0.72,
  buttonNear: 0.028,
  buttonRay: 0.012,
  /** 판의 가장자리: 손끝에서 이만큼 */
  rimNear: 0.045,
} as const;
/** 판이 처음 놓이는 자리: 눈에서 앞으로, 아래로. 용이 사람 쪽으로 다가오므로 알까기보다 조금 멀리 */
export const PLACE = { ahead: 0.62, below: 0.46, lowest: 0.25, highest: 1.6 } as const; // 임시값
export const BUZZ = { hover: [0.15, 12], grab: [0.3, 20], button: [0.35, 18], burst: [1, 120] } as const satisfies Record<string, Buzz>;
