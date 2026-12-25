// 그림의 이름표. 규칙도 움직임도 이름만 쓴다.
// 진짜 그림으로 바꿀 때: PAINTED에 이름과 주소를 적으면 코드로 그린 임시 그림 대신 그것을 쓴다.
//   그림은 정사각형, 가운데 80%가 판의 한 칸이고 둘레 10%씩은 귀나 날개가 삐져나오는 자리.
//   -happy(맞았을 때)와 -shock(맞기 직전)은 없어도 된다: 보통 얼굴을 대신 쓴다.
//   dragon은 오른쪽을 보고 누운 모습 (세로로 나는 용은 돌려서 쓴다), phoenixWing은 오른쪽 날개, foxTail은 위로 선 꼬리.
import { ANIMALS, type Animal, type Kind } from '../sim/kinds.js';
import { ANIMAL_ART } from './animals.ts';
import type { Draw, Face } from './brush.ts';
import { BIT_ART, MYTHIC_ART } from './mythic.ts';

export type FaceName = `${Animal}-${'happy' | 'shock'}`;
export type PictureName = Kind | FaceName | keyof typeof MYTHIC_ART | keyof typeof BIT_ART;

/** 예: { frog: '/puzzle/art/frog.webp' } */
export const PAINTED: Partial<Record<PictureName, string>> = {};

export const DRAWN = {
  ...Object.fromEntries(ANIMALS.flatMap((a) => (['', 'happy', 'shock'] as Face[]).map((f) => [f ? `${a}-${f}` : a, ((c) => ANIMAL_ART[a](c, f)) as Draw]))),
  ...MYTHIC_ART,
  ...BIT_ART,
} as Record<PictureName, Draw>;

/** 동물마다의 빛깔 (조각, 빛): 0~1 */
export const COLOR: Record<Kind, readonly [number, number, number]> = {
  frog: [0.55, 0.92, 0.36],
  penguin: [0.36, 0.67, 1],
  chick: [1, 0.85, 0.3],
  rabbit: [1, 0.6, 0.77],
  owl: [0.68, 0.51, 1],
  tiger: [0.55, 0.83, 1],
  dragon: [0.32, 1, 0.8],
  phoenix: [1, 0.5, 0.16],
  fox: [0.78, 0.62, 1],
};
