// 화면 맞추기: 바구니 전체가 언제나 다 들어오게 카메라를 놓는다. three를 모르는 셈만 있어서 따로 시험한다.
// 바구니 칸: x 0~10, 바닥 y=0, 테두리 y=12, 앞이 +z.
import { BASKET, RULES } from '../numbers.js';

/** 카메라: 살짝 위에서, 멀리서 (얼굴이 일그러지지 않게) */
export const CAMERA = { far: 50, tilt: 0.19 };
/** 바구니의 바깥 */
export const OUTER = { side: 1, front: 2.6, bottom: -1.9 };
/** 테두리 위로 들고 있는 동물의 귀까지 */
const TOP = BASKET.h + RULES.dropFrom + 1.75;

export interface Layout {
  /** 한 칸이 화면에서 몇 px (z=0에서) */
  unit: number;
  /** 카메라가 바라보는 높이 (x는 늘 5) */
  look: number;
  /** 화면(창) 크기 */
  w: number;
  h: number;
  /** 옆으로 넓은 화면: 점수와 다음 동물을 바구니 옆에 둔다 */
  wide: boolean;
}

/** 바구니 칸 → 화면 px */
export function project(l: Layout, x: number, y: number, z: number): { x: number; y: number } {
  const { far, tilt } = CAMERA;
  const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
  const dy = y - l.look;
  const k = (l.unit * far) / (far - dy * s - z * c);
  return { x: l.w / 2 + (x - BASKET.w / 2) * k, y: l.h / 2 - (dy * c - z * s) * k };
}

/** @param box 바구니가 들어갈 자리 (창 안의 px) @param end 끝날 때: 앞의 방석까지 보이게 물러난다 */
export function fit(w: number, h: number, box: { top: number; height: number }, wide: boolean, end = false): Layout {
  const across = BASKET.w + 2 * OUTER.side + 0.1;
  const front = end ? 8.7 : OUTER.front;
  const down = (end ? BASKET.h + 1.4 : TOP) - OUTER.bottom + front * 0.2 + 0.25;
  const unit = Math.min(w / across, box.height / down, 56);
  const l: Layout = { unit, look: 6, w, h, wide };
  // 남는 자리는 아래에 더 준다: 바닥의 방석이 보이고, 긴 전화에서 들고 있는 동물 위가 휑하지 않다
  const need = down * unit;
  const spare = Math.max(0, box.height - need);
  const bottom = box.top + box.height - spare * (wide || end ? 0.45 : 0.78) - 0.1 * unit;
  for (let i = 0; i < 6; i++) {
    l.look += (project(l, 5, OUTER.bottom, front).y - bottom) / -l.unit;
    // 앞뒤로 깊어서 위가 잘리면 조금 더 물러난다
    const over = box.top - project(l, 5, end ? BASKET.h + 1.4 : TOP, 0).y;
    if (over > 0) l.unit -= over / down;
  }
  return l;
}
