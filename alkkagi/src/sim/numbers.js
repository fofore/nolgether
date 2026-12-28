// 판, 돌, 물리, 컴퓨터의 숫자. 길이는 미터, 시간은 초.
// 온라인 서버도 이 파일을 그대로 쓰므로, 여기를 바꾸면 모두가 함께 바뀐다.
import { tr } from '../../../shared/lang.js';

/** 돌: 반지름, 두께의 절반. 진짜 바둑돌(지름 2.2cm)보다 크다: 손 추적으로 집으려면 커야 한다 */
export const STONE = { r: 0.0225, half: 0.0088 }; // 임시값

/** 바둑판: 한 변, 두께, 줄 수, 줄 사이, 모서리 둥글기 */
export const BOARD = { size: 0.5, thick: 0.055, lines: 9, gap: 0.055, round: 0.008 }; // 임시값

export const PHYS = {
  /** 1초를 이만큼 잘게 나눠 계산한다 */
  hz: 240,
  /** 다시 보여 줄 때 쓰는 장면은 이만큼마다 하나 (120장/초) */
  every: 2,
  /** 가장 살살, 가장 세게 쳤을 때의 빠르기 */
  slowest: 0.25, // 임시값
  fastest: 1.25, // 임시값
  /** 미끄러지며 느려지는 정도 (1초에 줄어드는 빠르기) */
  drag: 1.2, // 임시값
  /** 부딪힐 때 튀는 정도 (1 = 힘이 하나도 안 줄어듦) */
  bounce: 0.88, // 임시값
  /** 아무리 길어도 여기서 끝낸다 */
  longest: 20,
};

/**
 * 컴퓨터의 솜씨.
 * tries = 겨눠 볼 곳(상대 돌의 어디를 맞힐지), powers = 세기, check = 조금씩 빗나가도 좋은 수인지 다시 따져 볼 수의 개수,
 * aim = 손 떨림(라디안), power = 세기 흔들림, careless = 아무렇게나 두는 비율
 * 사람은 흔들리는 바늘(input/needle.ts)을 맞춰야 하지만 컴퓨터는 이 숫자만큼만 빗나간다. 둘의 균형은 test/balance.test.ts로 잰다
 */
export const LEVELS = {
  easy: { name: tr('쉬움', 'Easy'), tries: [0], powers: [0.45, 0.75], check: 0, aim: 0.13, power: 0.16, careless: 0.35 }, // 임시값
  normal: { name: tr('보통', 'Normal'), tries: [-0.45, 0, 0.45], powers: [0.45, 0.65, 0.9], check: 0, aim: 0.055, power: 0.09, careless: 0.08 }, // 임시값
  hard: { name: tr('어려움', 'Hard'), tries: [-0.7, -0.35, 0, 0.35, 0.7], powers: [0.45, 0.6, 0.8, 1], check: 10, aim: 0.05, power: 0.07, careless: 0 }, // 임시값
};
